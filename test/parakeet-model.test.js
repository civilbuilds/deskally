const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  REQUIRED_FILES,
  downloadAndInstall,
  isArchSupported,
  modelDir,
  remove,
  status,
  supportsLanguage,
  validateArchiveEntries,
} = require("../app/parakeet-model");

function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deskally-parakeet-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeModelFiles(dir, marker = "model-data") {
  fs.mkdirSync(dir, { recursive: true });
  for (const name of REQUIRED_FILES) {
    fs.writeFileSync(path.join(dir, name), marker + ":" + name);
  }
}

test("supportsLanguage routes supported languages to Parakeet and Arabic-script/CJK to Whisper", () => {
  assert.equal(supportsLanguage("auto"), true);
  assert.equal(supportsLanguage("en"), true);
  assert.equal(supportsLanguage("en-US"), true);
  assert.equal(supportsLanguage("es"), true);
  assert.equal(supportsLanguage("fr-FR"), true);
  assert.equal(supportsLanguage("ar"), false);
  assert.equal(supportsLanguage("zh"), false);
  assert.equal(supportsLanguage("ja"), false);
  assert.equal(supportsLanguage("ko"), false);
});

test("isArchSupported gates Windows ARM64 until native binary is available", () => {
  assert.equal(isArchSupported("win32", "x64"), true);
  assert.equal(isArchSupported("win32", "arm64"), false);
  assert.equal(isArchSupported("darwin", "arm64"), true);
  assert.equal(isArchSupported("linux", "x64"), true);
});

test("validateArchiveEntries rejects path traversal, absolute paths, and null bytes", () => {
  assert.doesNotThrow(() =>
    validateArchiveEntries([
      "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/encoder.int8.onnx",
      "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/tokens.txt",
    ]),
  );
  assert.throws(() => validateArchiveEntries(["../evil.dll"]), /traversal/i);
  assert.throws(() => validateArchiveEntries(["/etc/passwd"]), /absolute/i);
  assert.throws(
    () => validateArchiveEntries(["C:\\Windows\\System32\\x.dll"]),
    /drive/i,
  );
  assert.throws(() => validateArchiveEntries(["ok\0bad"]), /null-byte/i);
});

test("downloadAndInstall blocks OFFLINE_ONLY and unsupported architectures without network access", async (t) => {
  const dir = makeTempDir(t);
  let called = false;
  const fetchFn = async () => {
    called = true;
    throw Error("should not call fetch");
  };
  await assert.rejects(
    downloadAndInstall({ userDataDir: dir, offlineOnly: true, fetchFn }),
    /Offline mode/i,
  );
  await assert.rejects(
    downloadAndInstall({
      userDataDir: dir,
      platform: "win32",
      arch: "arm64",
      fetchFn,
    }),
    /architecture/i,
  );
  assert.equal(called, false);
});

test("downloadAndInstall rejects SHA-256 mismatch and preserves existing model", async (t) => {
  const dir = makeTempDir(t);
  writeModelFiles(modelDir(dir), "v1-good");
  const badPayload = Buffer.from("corrupted archive");
  const fetchFn = async () => ({
    ok: true,
    headers: { get: () => String(badPayload.length) },
    arrayBuffer: async () => badPayload,
  });
  await assert.rejects(
    downloadAndInstall({
      userDataDir: dir,
      fetchFn,
      checkDiskSpaceFn: () => 5_000_000_000,
      platform: "win32",
      arch: "x64",
    }),
    /SHA-256/i,
  );
  assert.equal(status(dir, { platform: "win32", arch: "x64" }).installed, true);
  assert.match(
    fs.readFileSync(path.join(modelDir(dir), "tokens.txt"), "utf8"),
    /^v1-good:/,
  );
});

test("downloadAndInstall performs atomic swap, reports status, and removes cleanly", async (t) => {
  const dir = makeTempDir(t);
  const payload = Buffer.from("fake-tar-bz2-payload");
  const sha = createHash("sha256").update(payload).digest("hex");
  const progress = [];
  const fetchFn = async () => ({
    ok: true,
    headers: { get: () => String(payload.length) },
    arrayBuffer: async () => payload,
  });
  const installed = await downloadAndInstall({
    userDataDir: dir,
    fetchFn,
    expectedSha256: sha,
    checkDiskSpaceFn: () => 5_000_000_000,
    platform: "win32",
    arch: "x64",
    onProgress: (p) => progress.push(p.stage),
    extractFn: async (_archive, dest) => {
      writeModelFiles(path.join(dest, "nested-model"), "v2-fresh");
    },
  });
  assert.equal(installed.installed, true);
  assert.ok(installed.sizeBytes > 0);
  assert.deepEqual(progress, ["downloading", "extracting", "ready"]);
  assert.match(
    fs.readFileSync(path.join(modelDir(dir), "tokens.txt"), "utf8"),
    /^v2-fresh:/,
  );
  const removed = remove(dir);
  assert.equal(removed.installed, false);
});
