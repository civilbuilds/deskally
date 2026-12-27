const test = require("node:test");
test("opening audio, steady echo and short bumps cannot interrupt a spoken reply", () => {
  const { BargeInGate } = require("../app/speech-out");
  const gate = new BargeInGate();
  const echo = new Int16Array(320).fill(3200).buffer;
  const loud = new Int16Array(320).fill(8500).buffer;
  const quiet = new ArrayBuffer(640);
  gate.beginSpeaking(0);
  let now = 0;
  const feed = (b) => gate.confirmSpeech(b, (now += 20));
  for (let i = 0; i < 50; i++) assert.equal(feed(echo), false);
  for (let i = 0; i < 6; i++) assert.equal(feed(quiet), false);
  for (let i = 0; i < 22; i++) assert.equal(feed(echo), false);
  assert.equal(feed(loud), false);
  assert.equal(feed(quiet), false);
  for (let i = 0; i < 14; i++) assert.equal(feed(loud), false);
  assert.equal(feed(loud), true);
  gate.beginSpeaking(now);
  for (let i = 0; i < 20; i++) assert.equal(feed(loud), false);
});
test("fractional scaling trims extra horizontal pixels on Windows", () => {
  const { trim } = require("../app/bar-bounds");
  let size;
  trim(
    {
      getBounds: () => ({ width: 353, height: 296 }),
      getNativeWindowHandle: () => 1,
    },
    { width: 352, height: 296 },
    1.75,
    (_, w, h) => (size = [w, h]),
  );
  assert.deepEqual(size, [616, 518]);
});

const assert = require("node:assert/strict");
const { Xai } = require("../app/xai");
const { Nvidia } = require("../app/nvidia");
const { clearCapabilityCache } = require("../app/provider-catalog");
const { setOption } = require("../app/options");
const response = (content, tool_calls) =>
  Response.json({
    choices: [
      {
        finish_reason: tool_calls ? "tool_calls" : "stop",
        message: { role: "assistant", content, tool_calls },
      },
    ],
  });
test("voice and takeover settings only accept booleans", () => {
  for (const key of [
    "speakReplies",
    "pushToTalk",
    "takeoverMode",
    "backgroundPointer",
  ]) {
    assert.equal(setOption({}, key, true)[key], true);
    assert.throws(() => setOption({}, key, "true"));
  }
});
for (const Client of [Xai, Nvidia]) {
  test(
    Client.label + " checks vision and tool shape before any desktop frame",
    async () => {
      clearCapabilityCache();
      const events = [],
        sent = [];
      let done;
      const client = new Client(
        "fixture",
        {
          model: "fixture-vl",
          preferences: "",
          speculativeCapture: true,
          arm() {},
          status() {},
          cancel() {},
          done: (value) => (done = value),
          error: assert.fail,
          frame: async () => {
            events.push("frame");
            return "data:image/jpeg;base64,AAAA";
          },
          act: async (steps) => {
            events.push("act");
            sent.push(steps);
            return "Done";
          },
        },
        async (url, init) => {
          assert.equal(url, Client.endpoint);
          assert.equal(init.redirect, "error");
          assert.equal(init.headers.Authorization, "Bearer fixture");
          const body = JSON.parse(init.body);
          if (!events.length) {
            events.push("vision");
            return response("red, blue");
          }
          if (events.length === 1) {
            events.push("tools");
            assert.equal(body.tool_choice, "required");
            return response("not a tool call");
          }
          assert.equal(body.tools, undefined);
          events.push("plan");
          return response(
            sent.length
              ? "Finished"
              : JSON.stringify({
                  steps: [{ action: "click", x: 200, y: 400, effect: "none" }],
                }),
          );
        },
      );
      await client.ask("click center");
      assert.deepEqual(events, [
        "vision",
        "tools",
        "frame",
        "plan",
        "act",
        "frame",
        "plan",
      ]);
      assert.equal(sent.length, 1);
      assert.equal(done, "Finished");
    },
  );
  test(
    Client.label + " refuses a failed vision check before capture",
    async () => {
      clearCapabilityCache();
      let error;
      const client = new Client(
        "fixture",
        {
          model: "fixture-vl",
          arm() {},
          status() {},
          cancel() {},
          error: (value) => (error = value),
          frame: assert.fail,
          act: assert.fail,
        },
        async () => response("green, yellow"),
      );
      await client.ask("click center");
      assert.match(error, /verify image input/);
    },
  );
}

test("offline provider validation rejects before any request", async (t) => {
  const before = process.env.OFFLINE_ONLY;
  t.after(() => {
    if (before === undefined) delete process.env.OFFLINE_ONLY;
    else process.env.OFFLINE_ONLY = before;
  });
  process.env.OFFLINE_ONLY = "1";
  const { checkKey } = require("../app/connections");
  for (const name of ["gemini", "google", "xai", "nvidia"])
    await assert.rejects(checkKey(name, "fixture", "fixture", assert.fail), {
      message: "Key validation is disabled in offline mode",
    });
});
test("Google REST refuses a claimed overlay without a new dispatch and retries only once", async () => {
  const { Google } = require("../app/openai");
  let answer,
    calls = 0;
  const client = new Google(
    "fixture",
    {
      provider: "google",
      markCount: () => 2,
      model: "fixture",
      arm() {},
      cancel() {},
      status() {},
      error: assert.fail,
      act: assert.fail,
      done: (text) => (answer = text),
      frame: async () => "data:image/jpeg;base64,AAAA",
    },
    async () => {
      calls++;
      return response(
        "I have marked the bottom-left corner, and the dry-run marking sequence is now complete.",
      );
    },
  );
  await client.ask("Mark the bottom-left corner");
  assert.equal(calls, 2);
  assert.match(answer, /^No overlay was drawn/);
});
