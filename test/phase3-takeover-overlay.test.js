const test = require("node:test");
const assert = require("node:assert/strict");
const { PAUSED_USER_INPUT, watchTakeover } = require("../app/input-guard");
const { ringBounds, cursorState } = require("../app/label");
const { saveConfig } = require("../app/providers");

const fakeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (s) => Buffer.from(s, "utf8"),
  decryptStringAsync: async (b) => ({
    result: b.toString("utf8"),
    shouldReEncrypt: false,
  }),
};

test("watchTakeover ignores jitter and brief bumps, trips on sustained movement", () => {
  const check = watchTakeover({
    mode: "standard",
    scaleFactor: 1,
    debounceMs: 120,
    minPixels: 15,
  });

  // Baseline sample never trips.
  assert.deepEqual(check({ x: 500, y: 500, clicks: 0 }, 0), { tripped: false });
  // Small jitter <= 15px ignored.
  assert.deepEqual(check({ x: 510, y: 505, clicks: 0 }, 50), {
    tripped: false,
  });
  // Above threshold (20px) but < 120ms debounce: armed, not yet tripped.
  assert.deepEqual(check({ x: 520, y: 500, clicks: 0 }, 100), {
    tripped: false,
  });
  // Settled back within threshold resets debounce.
  assert.deepEqual(check({ x: 505, y: 500, clicks: 0 }, 150), {
    tripped: false,
  });
  // Sustained movement >= 120ms trips with Paused (user input).
  assert.deepEqual(check({ x: 520, y: 500, clicks: 0 }, 200), {
    tripped: false,
  });
  assert.deepEqual(check({ x: 522, y: 500, clicks: 0 }, 325), {
    tripped: true,
    reason: PAUSED_USER_INPUT,
  });
});

test("watchTakeover scales threshold with DPI and trips immediately on click", () => {
  const scaled = watchTakeover({
    mode: "standard",
    scaleFactor: 1.5,
    debounceMs: 120,
    minPixels: 16,
  });
  // Threshold = 16 * 1.5 = 24px. A 20px move should not trip even after 200ms.
  assert.equal(scaled({ x: 100, y: 100, clicks: 0 }, 0).tripped, false);
  assert.equal(scaled({ x: 120, y: 100, clicks: 0 }, 100).tripped, false);
  assert.equal(scaled({ x: 120, y: 100, clicks: 0 }, 300).tripped, false);

  // User click trips immediately.
  assert.deepEqual(scaled({ x: 100, y: 100, clicks: 1 }, 310), {
    tripped: true,
    reason: PAUSED_USER_INPUT,
  });
});

test("ringBounds clamps Highlight Ring inside viewport and cursorState distinguishes Active AI Cursor", () => {
  assert.deepEqual(
    ringBounds({ x: 2, y: 2, w: 80, h: 40 }, { width: 1920, height: 1080 }, 8),
    { left: 4, top: 4, width: 86, height: 46 },
  );
  assert.deepEqual(
    ringBounds(
      { x: 1200, y: 780, w: 100, h: 50 },
      { width: 1280, height: 800 },
      8,
    ),
    { left: 1192, top: 772, width: 84, height: 24 },
  );

  assert.deepEqual(cursorState({}), { className: "pointer", badge: "" });
  assert.deepEqual(cursorState({ slow: true }), {
    className: "pointer slow",
    badge: "",
  });
  assert.deepEqual(cursorState({ active: true }), {
    className: "pointer active",
    badge: "",
  });
  assert.deepEqual(cursorState({ active: true, badge: "Clicking" }), {
    className: "pointer active",
    badge: "Clicking",
  });
});

test("saveConfig defaults takeoverMode to true and backgroundPointer to false", async () => {
  const saved = await saveConfig(
    {},
    {
      provider: "xai",
      model: "grok-2-vision-1212",
      key: "xai-test-key",
      preferences: "",
    },
    fakeStorage,
  );
  assert.equal(saved.takeoverMode, true);
  assert.equal(saved.backgroundPointer, false);

  const bg = await saveConfig(
    saved,
    {
      provider: "xai",
      model: "grok-2-vision-1212",
      preferences: "",
      takeoverMode: false,
      backgroundPointer: true,
    },
    fakeStorage,
  );
  assert.equal(bg.takeoverMode, false);
  assert.equal(bg.backgroundPointer, true);
});
