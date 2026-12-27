const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ParakeetServer } = require("../app/parakeet");
const { status } = require("../app/parakeet-model");

// Opt-in real-model WER regression test. Keeps ordinary CI fast and model-free.
const runIntegration = process.env.DESKALLY_STT_INTEGRATION === "1";

function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wer(ref, hyp) {
  const r = normalize(ref).split(" ").filter(Boolean);
  const h = normalize(hyp).split(" ").filter(Boolean);
  if (!r.length) return 0;
  const dp = Array.from(
    { length: r.length + 1 },
    () => new Int32Array(h.length + 1),
  );
  for (let i = 0; i <= r.length; i++) dp[i][0] = i;
  for (let j = 0; j <= h.length; j++) dp[0][j] = j;
  for (let i = 1; i <= r.length; i++) {
    for (let j = 1; j <= h.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1),
      );
    }
  }
  return (dp[r.length][h.length] / r.length) * 100;
}

test(
  "Parakeet v3 meets WER ceiling on local accented-English manifest",
  { skip: !runIntegration && "Set DESKALLY_STT_INTEGRATION=1 to run" },
  async (t) => {
    const userDataDir = process.env.DESKALLY_STT_USER_DATA || "";
    const manifestPath = process.env.DESKALLY_STT_MANIFEST || "";
    assert.ok(userDataDir, "DESKALLY_STT_USER_DATA must be set");
    assert.ok(
      manifestPath && fs.existsSync(manifestPath),
      "DESKALLY_STT_MANIFEST must point to an existing JSON manifest",
    );
    const info = status(userDataDir);
    assert.equal(info.installed, true, "Parakeet model missing in " + info.dir);
    const clips = JSON.parse(fs.readFileSync(manifestPath, "utf8")).filter(
      (c) => c.referenceText && fs.existsSync(c.file),
    );
    assert.ok(
      clips.length > 0,
      "Manifest contains no clips with referenceText",
    );
    const server = new ParakeetServer(() => info.dir, { numThreads: 4 });
    t.after(() => server.close());
    await server.start();
    let totalErr = 0;
    let totalWords = 0;
    for (const c of clips) {
      const wav =
        "data:audio/wav;base64," +
        fs.readFileSync(path.resolve(c.file)).toString("base64");
      const text = await server.transcribe(wav, undefined, {
        sessionId: 1,
        isPartial: false,
      });
      const words = normalize(c.referenceText)
        .split(" ")
        .filter(Boolean).length;
      const rate = wer(c.referenceText, text);
      totalErr += Math.round((rate / 100) * words);
      totalWords += words;
    }
    const aggregate = totalWords ? (totalErr / totalWords) * 100 : 0;
    assert.ok(
      aggregate <= 18,
      `Aggregate WER ${aggregate.toFixed(1)}% exceeded 18% ceiling`,
    );
  },
);
