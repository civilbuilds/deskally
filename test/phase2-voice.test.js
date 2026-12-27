const test = require("node:test");
const assert = require("node:assert/strict");
const { splitSentences, BargeInGate, SpeechOut } = require("../app/speech-out");
const { saveConfig } = require("../app/providers");
const { google, router } = require("../app/gemini-wire");
const { runVoiceHarness } = require("../scripts/voice-harness");
const { CustomGateway } = require("../app/vercel");

const fakeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (s) => Buffer.from(s, "utf8"),
  decryptStringAsync: async (b) => ({
    result: b.toString("utf8"),
    shouldReEncrypt: false,
  }),
};

test("splitSentences chunks replies cleanly for low-latency TTS", () => {
  assert.deepEqual(splitSentences("Done. Check the tab! Ready?"), [
    "Done.",
    "Check the tab!",
    "Ready?",
  ]);
  assert.deepEqual(splitSentences("   "), []);
});

test("BargeInGate enforces post-TTS grace window and push-to-talk fallback", () => {
  const gate = new BargeInGate({ graceMs: 350, pushToTalk: false });
  gate.beginSpeaking();
  assert.equal(gate.shouldAcceptVad(true, 1000), false);
  assert.equal(gate.vadState({ vadActive: true, now: 1000 }).state, "speaking");

  gate.endSpeaking(1000);
  assert.equal(gate.shouldAcceptVad(true, 1200), false);
  assert.equal(gate.vadState({ vadActive: true, now: 1200 }).state, "grace");
  assert.equal(gate.shouldAcceptVad(true, 1400), true);
  assert.equal(
    gate.vadState({ vadActive: true, now: 1400 }).state,
    "listening",
  );

  const ptt = new BargeInGate({ pushToTalk: true });
  assert.equal(ptt.shouldAcceptVad(true, 0, false), false);
  assert.equal(ptt.shouldAcceptVad(false, 0, true), true);
  assert.equal(ptt.vadState({ pttPressed: true }).state, "ptt");
});

test("SpeechOut stubs TTS under DRY_RUN and flushes cleanly on barge-in", () => {
  const states = [];
  const speech = new SpeechOut({
    dryRun: true,
    onStateChange: (s) => states.push(s.state),
  });
  speech.enqueue("Opening browser. Done.");
  assert.deepEqual(speech.spokenLog, ["Opening browser.", "Done."]);
  speech.flush();
  assert.equal(speech.queue.length, 0);
  assert.equal(speech.flushedCount, 1);
  assert.ok(states.includes("grace") || states.includes("idle"));
});

test("gemini-wire extracts audioDelta for both Google Live and OpenRouter", () => {
  const g = google("AIza-test", "gemini-4-live", "");
  assert.equal(
    g.read({
      serverContent: {
        modelTurn: {
          parts: [{ inlineData: { mimeType: "audio/pcm", data: "QUJD" } }],
        },
      },
    }).audioDelta,
    "QUJD",
  );

  const r = router("sk-or-test", "google/gemini-3.8-live", "");
  assert.equal(
    r.read({ type: "response.output_audio.delta", delta: "WFla" }).audioDelta,
    "WFla",
  );
});

test("saveConfig persists speakReplies, pushToTalk, and ttsGraceMs", async () => {
  const saved = await saveConfig(
    {},
    {
      provider: "xai",
      model: "grok-2-vision-1212",
      key: "xai-test-key",
      preferences: "",
      speakReplies: false,
      pushToTalk: true,
      ttsGraceMs: 500,
    },
    fakeStorage,
  );
  assert.equal(saved.speakReplies, false);
  assert.equal(saved.pushToTalk, true);
  assert.equal(saved.ttsGraceMs, 500);
});

test("60s voice harness passes in fast mock mode", async () => {
  const res = await runVoiceHarness({ fast: true, mock: true });
  assert.equal(res.ok, true);
  assert.ok(res.flushed >= 1);
  assert.ok(res.cancelled >= 1);
});

test("fallbackParser rejects malformed/over-scoped tool payloads before act()", async () => {
  let acted = false;
  const errors = [];
  const client = new CustomGateway(
    "nvapi-test",
    {
      baseUrl: "http://127.0.0.1:8081/v1",
      model: "nvidia/test",
      fallbackParser: true,
      preferences: "",
      arm: () => {},
      status: () => {},
      cancel: () => {},
      done: assert.fail,
      error: (msg) => errors.push(msg),
      frame: async () => "data:image/jpeg;base64,AAAA",
      act: async () => {
        acted = true;
        return "Should never run";
      },
    },
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                role: "assistant",
                // Missing required `effect` and invalid out-of-bounds coordinate.
                content: JSON.stringify({
                  steps: [{ action: "click", x: 99999, y: -50 }],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  await client.ask("click something");
  assert.equal(acted, false);
  assert.equal(errors.length, 1);
});

test("Windows defaults to local neural STT (Whisper/Parakeet) and respects OFFLINE_ONLY and language routing", () => {
  const { speechInput } = require("../app/voice-input");
  const { setOption } = require("../app/options");
  const route = (
    config,
    provider = "gemini",
    connected = true,
    offline = false,
    opts = {},
  ) =>
    speechInput(config, provider, "win32", connected, offline, opts).selected;
  // Fresh no-key Windows user immediately gets bundled Whisper, never legacy SAPI 5.3.
  assert.equal(route({}, "gemini", false, false), "whisper");
  assert.equal(route({}, "gemini", false, true), "whisper");
  // Once Parakeet v3 is installed, English/auto promotes to Parakeet; Arabic routes to Whisper.
  assert.equal(
    route({}, "gemini", false, true, {
      parakeetInstalled: true,
      language: "en",
    }),
    "parakeet",
  );
  assert.equal(
    route({}, "gemini", false, true, {
      parakeetInstalled: true,
      language: "ar",
    }),
    "whisper",
  );
  const parakeetPref = setOption({}, "sttProvider", "parakeet");
  assert.equal(
    route(parakeetPref, "gemini", true, false, { parakeetInstalled: false }),
    "whisper",
  );
  assert.equal(
    route(parakeetPref, "gemini", true, false, { parakeetInstalled: true }),
    "parakeet",
  );
  const local = setOption({}, "sttProvider", "whisper");
  assert.equal(route(local), "whisper");
  assert.equal(route(local, "chatgpt"), "whisper");
  const cloud = setOption(local, "sttProvider", "cloud");
  assert.equal(route(cloud), "cloud");
  assert.equal(route(cloud, "google"), "whisper");
  assert.equal(route(cloud, "gemini", false), "whisper");
  assert.equal(route(cloud, "gemini", true, true), "whisper");
  // Legacy Windows speech remains opt-in only.
  assert.equal(route(setOption(cloud, "sttProvider", "windows")), "windows");
  assert.throws(() => setOption({}, "sttProvider", "other"));
  assert.equal(
    speechInput({}, "google", "linux", true, false).selected,
    "whisper",
  );
});
test("SAPI waits for close and reports exactly one stop reason per playback", async () => {
  const { EventEmitter } = require("node:events");
  const reasons = [],
    children = [];
  const speech = new SpeechOut({
    dryRun: false,
    platform: "win32",
    onStop: (reason) => reasons.push(reason),
    spawnProcess: () => {
      const child = Object.assign(new EventEmitter(), {
        exitCode: null,
        kill() {
          this.killed = true;
        },
      });
      children.push(child);
      return child;
    },
  });
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  speech.enqueue("First sentence. Second sentence.");
  children[0].emit("exit", 0);
  await tick();
  assert.equal(speech.running, true);
  assert.equal(children.length, 1);
  children[0].emit("close", 0);
  await tick();
  assert.equal(children.length, 2);
  assert.deepEqual(reasons, []);
  children[1].emit("close", 0);
  await tick();
  speech.enqueue("Interrupted");
  speech.flush(100, "barge_in");
  assert(children[2].killed);
  speech.enqueue("Next");
  children[2].emit("close", 1);
  await tick();
  assert(speech.running);
  speech.flush();
  speech.enqueue("Failed");
  children[4].emit("close", 1);
  await tick();
  assert.deepEqual(reasons, ["natural_end", "barge_in", "abort", "error"]);
});

test("Whisper on a live connection forwards text only and discards a transcript after Stop", async () => {
  const { whisperInput } = require("../app/voice-input");
  const sent = [];
  let finish;
  let lastOptions;
  const input = whisperInput(
    {
      interrupt() {},
      status() {},
      ask: (text) => sent.push(text),
      error: assert.fail,
    },
    (audio, _signal, options) => {
      assert.match(audio, /^data:audio\/wav;base64,/);
      lastOptions = options;
      if (options?.isPartial) return Promise.resolve("");
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  );
  for (const cancel of [false, true]) {
    finish = null;
    for (let i = 0; i < 18; i++)
      input.audio(new Int16Array(320).fill(7500).buffer);
    for (let i = 0; i < 65; i++) input.audio(new ArrayBuffer(640));
    assert.equal(typeof finish, "function");
    assert.equal(lastOptions?.isPartial, false);
    if (cancel) input.reset();
    finish("Show the time");
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(sent, ["Show the time"]);
  }
});
