const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");
const Live = require("../app/realtime");
const { google } = require("../app/gemini-wire");
const { BargeInGate, SpeechOut } = require("../app/speech-out");
const { isDryRun, isOfflineOnly } = require("../app/audit");

class MockSocket extends EventEmitter {
  constructor(url) {
    super();
    this.url = url;
    this.readyState = 1;
    this.sent = [];
    queueMicrotask(() => this.emit("open"));
  }
  send(data) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
}

async function runVoiceHarness({
  durationSec = 60,
  fast = false,
  mock = true,
} = {}) {
  const dry = mock || isDryRun() || isOfflineOnly();
  if (!dry) {
    throw Error(
      "Live network mode requires explicit --live flag; use --mock or DRY_RUN=1.",
    );
  }

  // 1. Verify OpenAI Realtime output_modalities + audio delta + barge-in flush.
  const audioChunks = [];
  let flushed = 0;
  let cancelled = 0;
  const socketRef = { current: null };
  class HarnessSocket extends MockSocket {
    constructor(url) {
      super(url);
      socketRef.current = this;
    }
  }
  const live = new Live(
    "sk-test",
    {
      model: "gpt-realtime-2.1",
      speakReplies: true,
      preferences: "",
      frame: async () => "data:image/jpeg;base64,AAAA",
      act: async () => "ok",
      done: () => {},
      error: (e) => {
        throw Error("Unexpected Live error: " + e);
      },
      status: () => {},
      cancel: () => cancelled++,
      audioOut: (delta) => audioChunks.push(delta),
      flushAudio: () => flushed++,
    },
    HarnessSocket,
  );
  await delay(10);
  const update = socketRef.current.sent.find(
    (m) => m.type === "session.update",
  );
  assert.ok(update, "Expected session.update");
  assert.deepEqual(update.session.output_modalities, ["audio"]);

  // Simulate response audio + transcript + barge-in abort.
  await live.ask("hello");
  const turn = String(live.generation);
  socketRef.current.emit(
    "message",
    JSON.stringify({
      type: "response.created",
      response: { id: "resp_1", metadata: { turn } },
    }),
  );
  socketRef.current.emit(
    "message",
    JSON.stringify({
      type: "response.output_audio.delta",
      response_id: "resp_1",
      delta: "AQID",
    }),
  );
  socketRef.current.emit(
    "message",
    JSON.stringify({
      type: "response.output_audio_transcript.delta",
      response_id: "resp_1",
      delta: "Opening ",
    }),
  );
  await delay(5);
  assert.deepEqual(audioChunks, ["AQID"]);

  // Simulate barge-in via speech_started.
  socketRef.current.emit(
    "message",
    JSON.stringify({ type: "input_audio_buffer.speech_started" }),
  );
  await delay(5);
  assert.ok(flushed >= 1, "Barge-in must flush audio playback");
  assert.ok(cancelled >= 1, "Barge-in must cancel active turn");
  live.close();

  // 2. Verify Gemini Live audio/transcription flags + audioDelta extraction.
  const gem = google("AIza-test", "gemini-4-live", "");
  const gemSetup = gem.setup();
  assert.deepEqual(gemSetup.setup.generationConfig.responseModalities, [
    "AUDIO",
  ]);
  assert.ok(gemSetup.setup.inputAudioTranscription);
  assert.ok(gemSetup.setup.outputAudioTranscription);
  const readGem = gem.read({
    serverContent: {
      modelTurn: {
        parts: [{ inlineData: { mimeType: "audio/pcm", data: "BAUG" } }],
      },
      outputTranscription: { text: "Done." },
    },
  });
  assert.equal(readGem.audioDelta, "BAUG");
  assert.equal(readGem.delta, "Done.");

  // 3. Verify BargeInGate grace window & SpeechOut flush over cycle.
  const gate = new BargeInGate({ graceMs: 350, pushToTalk: false });
  const speech = new SpeechOut({ dryRun: true, gate });
  const cycles = fast ? 3 : Math.max(3, Math.min(60, durationSec));
  for (let i = 0; i < cycles; i++) {
    speech.enqueue("First sentence. Second sentence.");
    // Dry-run enqueue is synchronous. Anchor the grace checks to its actual end.
    const stopped = gate.lastStoppedAt;
    assert.equal(gate.shouldAcceptVad(true, stopped + 100), false);
    assert.equal(gate.shouldAcceptVad(true, stopped + 400), true);
    if (!fast) await delay((durationSec * 1000) / cycles);
  }

  return {
    ok: true,
    cycles,
    audioChunks: audioChunks.length,
    flushed,
    cancelled,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const fast = args.includes("--fast");
  const mock = args.includes("--mock") || !args.includes("--live");
  const durArg = args.find((a) => a.startsWith("--duration="));
  const durationSec = durArg ? Number(durArg.split("=")[1]) : 60;
  runVoiceHarness({ durationSec, fast, mock })
    .then((res) => {
      console.log("Voice harness passed:", JSON.stringify(res));
    })
    .catch((err) => {
      console.error("Voice harness failed:", err.message);
      process.exitCode = 1;
    });
}

module.exports = { runVoiceHarness };
