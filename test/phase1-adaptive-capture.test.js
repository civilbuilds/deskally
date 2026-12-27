const test = require("node:test");
const assert = require("node:assert/strict");
const {
  hashFrame,
  AdaptiveFramePacer,
  cropRegionPayload,
} = require("../app/frame-stream");
const { PrivacyLedger } = require("../app/audit");
const { CustomGateway } = require("../app/vercel");

test("AdaptiveFramePacer ramps 1 fps idle to 6 fps active, skips unchanged frames, and logs hashes", () => {
  const ledger = new PrivacyLedger({ enabled: true });
  const pacer = new AdaptiveFramePacer({
    idleFps: 1,
    activeFps: 6,
    maxFps: 8,
    activeHoldMs: 1000,
    mode: "local",
    ledger,
  });

  // Idle at t=0: 1 fps (1000ms).
  assert.equal(pacer.targetFps(0), 1);
  const first = pacer.shouldEmit("data:image/jpeg;base64,AAAA", { now: 0 });
  assert.equal(first.emit, true);
  assert.equal(first.intervalMs, 1000);
  assert.equal(ledger.entries().length, 1);

  // Unchanged frame is skipped even after interval passes.
  const dup = pacer.shouldEmit("data:image/jpeg;base64,AAAA", { now: 1200 });
  assert.equal(dup.emit, false);
  assert.equal(dup.reason, "unchanged");

  // Changed displayVersion or dirtyRect forces emit check.
  const switched = pacer.shouldEmit("data:image/jpeg;base64,AAAA", {
    displayVersion: 1,
    now: 1200,
  });
  assert.equal(switched.emit, true);

  // Mark activity: ramps to 6 fps (~167ms interval).
  pacer.markActivity(1300);
  assert.equal(pacer.targetFps(1350), 6);
  const throttled = pacer.shouldEmit("data:image/jpeg;base64,BBBB", {
    now: 1310,
  });
  assert.equal(throttled.emit, false);
  assert.equal(throttled.reason, "throttled");

  const activeEmit = pacer.shouldEmit("data:image/jpeg;base64,BBBB", {
    now: 1400,
  });
  assert.equal(activeEmit.emit, true);
  assert.equal(activeEmit.intervalMs, 167);

  // Decays back to 1 fps after activeHoldMs.
  assert.equal(pacer.targetFps(2400), 1);
});

test("AdaptiveFramePacer caps Gemini Live mode to ~1 fps even during activity", () => {
  const live = new AdaptiveFramePacer({
    idleFps: 1,
    activeFps: 8,
    liveFpsCap: 1,
    mode: "live",
  });
  live.markActivity(100);
  assert.equal(live.targetFps(150), 1);
  assert.equal(live.intervalMs(150), 1000);
  assert.equal(
    live.shouldEmit("data:image/jpeg;base64,AAAA", { now: 0 }).emit,
    true,
  );
  assert.equal(
    live.shouldEmit("data:image/jpeg;base64,BBBB", { now: 500 }).reason,
    "throttled",
  );
  assert.equal(
    live.shouldEmit("data:image/jpeg;base64,BBBB", { now: 1000 }).emit,
    true,
  );
});

test("cropRegionPayload validates ROI bounds and computes hash", () => {
  const valid = cropRegionPayload("data:image/jpeg;base64,CCCC", {
    x: 100,
    y: 200,
    w: 250,
    h: 150,
  });
  assert.deepEqual(valid.roi, { x: 100, y: 200, w: 250, h: 150 });
  assert.equal(valid.hash, hashFrame("data:image/jpeg;base64,CCCC"));

  assert.throws(
    () =>
      cropRegionPayload("data:image/jpeg;base64,CCCC", {
        x: 900,
        y: 200,
        w: 200,
        h: 100,
      }),
    /Invalid ROI region/,
  );
  assert.throws(
    () =>
      cropRegionPayload("data:image/jpeg;base64,CCCC", {
        x: 0,
        y: 0,
        w: 5,
        h: 50,
      }),
    /Invalid ROI region/,
  );
});

test("ChatCompletions speculativeCapture pre-captures post-action frame and reuses it on next round", async () => {
  let framesCaptured = 0;
  let acted = 0;
  let doneAnswer = "";
  const client = new CustomGateway(
    "nvapi-test",
    {
      baseUrl: "http://127.0.0.1:8081/v1",
      model: "nvidia/test",
      speculativeCapture: true,
      preferences: "",
      arm: () => {},
      status: () => {},
      cancel: () => {},
      done: (ans) => (doneAnswer = ans),
      error: (err) => {
        throw Error("Unexpected error: " + err);
      },
      frame: async () => {
        framesCaptured++;
        return `data:image/jpeg;base64,AAAA`;
      },
      act: async () => {
        acted++;
        return "Clicked";
      },
    },
    async () => {
      if (acted === 0) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: "tool_calls",
                message: {
                  role: "assistant",
                  tool_calls: [
                    {
                      id: "call_1",
                      type: "function",
                      function: {
                        name: "desktop",
                        arguments: JSON.stringify({
                          steps: [
                            { action: "click", x: 500, y: 500, effect: "none" },
                          ],
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: { role: "assistant", content: "All done." },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  );

  await client.ask("click once");
  assert.equal(acted, 1);
  // Turn 1 initial frame + 1 speculative post-action frame reused by Turn 2 = 2 total.
  assert.equal(framesCaptured, 2);
  assert.equal(doneAnswer, "All done.");
});

test("ChatCompletions speculativeCapture discards pre-captured frame on interrupt()", async () => {
  let framesCaptured = 0;
  let acted = 0;
  let client;
  client = new CustomGateway(
    "nvapi-test",
    {
      baseUrl: "http://127.0.0.1:8081/v1",
      model: "nvidia/test",
      speculativeCapture: true,
      preferences: "",
      arm: () => {},
      status: () => {},
      cancel: () => {},
      done: assert.fail,
      error: (err) => {
        throw Error("Unexpected error: " + err);
      },
      frame: async () => {
        framesCaptured++;
        return "data:image/jpeg;base64,AAAA";
      },
      act: async () => {
        acted++;
        // Simulate user takeover / barge-in right after action.
        queueMicrotask(() => client.interrupt());
        return "Clicked";
      },
    },
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                tool_calls: [
                  {
                    id: "call_1",
                    type: "function",
                    function: {
                      name: "desktop",
                      arguments: JSON.stringify({
                        steps: [
                          { action: "click", x: 500, y: 500, effect: "none" },
                        ],
                      }),
                    },
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  await client.ask("click once");
  assert.equal(acted, 1);
  // Only the initial frame was used; no second turn ran after interrupt().
  assert.equal(framesCaptured, 1);
});

test("cropRegionPayload matches zoom.js 0-1000 grid and 10-500 size bounds", () => {
  const min = cropRegionPayload("data:image/jpeg;base64,AAAA", {
    x: 0,
    y: 0,
    w: 10,
    h: 10,
  });
  assert.deepEqual(min.roi, { x: 0, y: 0, w: 10, h: 10 });

  const max = cropRegionPayload("data:image/jpeg;base64,AAAA", {
    x: 500,
    y: 500,
    w: 500,
    h: 500,
  });
  assert.deepEqual(max.roi, { x: 500, y: 500, w: 500, h: 500 });

  assert.throws(
    () =>
      cropRegionPayload("data:image/jpeg;base64,AAAA", {
        x: 0,
        y: 0,
        w: 501,
        h: 100,
      }),
    /Invalid ROI region/,
  );
  assert.throws(
    () =>
      cropRegionPayload("data:image/jpeg;base64,AAAA", {
        x: 501,
        y: 0,
        w: 500,
        h: 100,
      }),
    /Invalid ROI region/,
  );
});
