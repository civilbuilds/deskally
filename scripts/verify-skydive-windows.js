const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { splitSentences, BargeInGate, SpeechOut } = require("../app/speech-out");
const { runVoiceHarness } = require("./voice-harness");
const {
  AdaptiveFramePacer,
  cropRegionPayload,
} = require("../app/frame-stream");
const { watchTakeover, PAUSED_USER_INPUT } = require("../app/input-guard");
const {
  PrivacyLedger,
  guardFetch,
  isDryRun,
  isOfflineOnly,
} = require("../app/audit");

async function main() {
  const started = performance.now();

  // 1. Local voice & TTS gate check (DRY_RUN-safe).
  const tVoice = performance.now();
  const sentences = splitSentences("Opening settings. Checking display.");
  assert.equal(sentences.length, 2);
  const gate = new BargeInGate({ graceMs: 350, pushToTalk: false });
  const tts = new SpeechOut({ dryRun: true, gate });
  tts.enqueue("Opening settings. Checking display.");
  assert.equal(tts.spokenLog.length, 2);
  const stopped = gate.lastStoppedAt;
  assert.equal(gate.shouldAcceptVad(true, stopped + 100), false);
  assert.equal(gate.shouldAcceptVad(true, stopped + 400), true);
  const localVoiceMs = Math.round(performance.now() - tVoice);

  // 2. Gemini Live & OpenAI Realtime audio/text round-trip (mocked).
  const tLive = performance.now();
  const live = await runVoiceHarness({ fast: true, mock: true });
  assert.equal(live.ok, true);
  assert.ok(live.flushed >= 1);
  assert.ok(live.cancelled >= 1);
  const liveRoundTripMs = Math.round(performance.now() - tLive);

  // 3. REST vision adaptive pacing + ROI + DPI takeover + OFFLINE_ONLY gate.
  const tRest = performance.now();
  const ledger = new PrivacyLedger({ enabled: true });
  const pacer = new AdaptiveFramePacer({
    idleFps: 1,
    activeFps: 6,
    maxFps: 8,
    mode: "local",
    ledger,
  });
  pacer.markActivity(100);
  assert.equal(pacer.targetFps(150), 6);
  assert.equal(
    pacer.shouldEmit("data:image/jpeg;base64,AAAA", { now: 200 }).emit,
    true,
  );
  assert.equal(
    pacer.shouldEmit("data:image/jpeg;base64,AAAA", { now: 500 }).reason,
    "unchanged",
  );
  const livePacer = new AdaptiveFramePacer({ mode: "live", liveFpsCap: 1 });
  livePacer.markActivity(100);
  assert.equal(livePacer.targetFps(150), 1);

  const roi = cropRegionPayload("data:image/jpeg;base64,AAAA", {
    x: 100,
    y: 100,
    w: 200,
    h: 150,
  });
  assert.equal(roi.roi.w, 200);

  for (const scaleFactor of [1.25, 1.5]) {
    const check = watchTakeover({
      mode: "standard",
      scaleFactor,
      debounceMs: 120,
      minPixels: 16,
    });
    assert.equal(check({ x: 100, y: 100, clicks: 0 }, 0).tripped, false);
    assert.equal(check({ x: 118, y: 100, clicks: 0 }, 200).tripped, false);
    assert.deepEqual(check({ x: 100, y: 100, clicks: 1 }, 210), {
      tripped: true,
      reason: PAUSED_USER_INPUT,
    });
  }

  const guarded = guardFetch(async () => ({ ok: true, status: 200 }), {
    env: { OFFLINE_ONLY: "1" },
    ledger,
  });
  await assert.rejects(
    () => guarded("https://api.x.ai/v1/models"),
    /Blocked outbound request/,
  );
  const localRes = await guarded("http://127.0.0.1:11434/v1/models");
  assert.equal(localRes.ok, true);
  const restChecksMs = Math.round(performance.now() - tRest);

  const summary = {
    ok: true,
    dryRun: isDryRun(),
    offlineOnly: isOfflineOnly(),
    localVoiceMs,
    liveRoundTripMs,
    restChecksMs,
    totalMs: Math.round(performance.now() - started),
    ledgerEntries: ledger.entries().length,
  };
  console.log("Windows Skydive verification passed:", JSON.stringify(summary));
}

main().catch((err) => {
  console.error("Windows Skydive verification failed:", err.message);
  process.exitCode = 1;
});
