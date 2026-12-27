const test = require("node:test");
const assert = require("node:assert/strict");
const {
  HUD_DEFAULTS,
  hudSize,
  hudBounds,
  HudController,
} = require("../app/hud-state");
const { saveConfig } = require("../app/providers");

const fakeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (s) => Buffer.from(s, "utf8"),
  decryptStringAsync: async (b) => ({
    result: b.toString("utf8"),
    shouldReEncrypt: false,
  }),
};

test("HUD defaults match the release settings", () => {
  assert.equal(HUD_DEFAULTS.position, "top-center");
  assert.equal(HUD_DEFAULTS.restingSize, "small");
  assert.equal(HUD_DEFAULTS.idleDimOpacity, 0.55);
  assert.equal(HUD_DEFAULTS.idleDimDelayMs, 10000);
  assert.equal(HUD_DEFAULTS.approvalFocusDelayMs, 800);
  assert.deepEqual(hudSize("L0"), { width: 120, height: 36 });
});

test("HUD widens L0 when DRY-RUN or OFFLINE badges are active and keeps opacity >= 0.85", () => {
  assert.ok(hudSize("L0", { dryRun: true }).width > 120);
  assert.ok(hudSize("L0", { offlineOnly: true }).width > 120);
  assert.ok(hudSize("L0", { dryRun: true, offlineOnly: true }).width >= 240);

  let now = 0;
  const plain = new HudController({ now: () => now });
  assert.equal(plain.opacity(0), 1);
  assert.equal(plain.opacity(10000), 0.55);

  const dry = new HudController({ dryRun: true, now: () => now });
  assert.ok(dry.opacity(15000) >= 0.85);
});

test("HUD L2 approval never auto-collapses and respects 800ms gentle focus delay", () => {
  let now = 1000;
  const hud = new HudController({ now: () => now });
  hud.recordUserKey(900);
  hud.transition("approval", {
    action: "Send email to Sam?",
    reason: "Step 3 of 4",
  });
  assert.equal(hud.level, "L2");
  assert.equal(hud.canAutoCollapse(), false);
  // Trying to transition to idle/done while approval pending keeps L2 pinned.
  hud.transition("idle");
  assert.equal(hud.level, "L2");
  // User typed at 900; at 1000 (100ms elapsed), do not steal focus.
  assert.equal(hud.shouldFocusApproval(1000), false);
  // After 800ms without typing (900 + 800 = 1700), gentle focus is allowed.
  assert.equal(hud.shouldFocusApproval(1700), true);

  hud.transition("resolveApproval");
  assert.equal(hud.level, "L0");
  assert.equal(hud.isClickThrough(), true);
});

test("hudBounds places top-center and clamps within workArea", () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const l0 = hudBounds(area, "L0");
  assert.equal(l0.x, Math.round((1920 - 120) / 2));
  assert.equal(l0.y, 8);
  assert.equal(l0.width, 120);
  assert.equal(l0.height, 36);

  const smallArea = { x: 100, y: 50, width: 320, height: 200 };
  const l2 = hudBounds(smallArea, "L2");
  assert.ok(l2.x >= smallArea.x);
  assert.ok(l2.x + l2.width <= smallArea.x + smallArea.width);
});

test("saveConfig persists HUD preferences", async () => {
  const saved = await saveConfig(
    {},
    {
      provider: "xai",
      model: "grok-2-vision-1212",
      key: "xai-test-key",
      preferences: "",
      hud: { position: "top-right", idleDimOpacity: 0.75 },
    },
    fakeStorage,
  );
  assert.deepEqual(saved.hud, {
    position: "top-right",
    idleDimOpacity: 0.75,
  });
});

test("Ask stays exclusive while HUD activity changes and restores the current level", () => {
  const hud = new HudController({ dryRun: true, offlineOnly: true });
  for (const [event, level] of [
    ["listen", "L1"],
    ["act", "L1"],
    ["approval", "L2"],
    ["resolveApproval", "L0"],
    ["stop", "L1"],
    ["idle", "L0"],
  ]) {
    assert.equal(hud.transition("openBar").level, "L3");
    const snap = hud.transition(event);
    assert.equal(snap.level, "L3");
    assert.equal(snap.compactLevel, level);
    assert.equal(hud.transition("dismissBar").level, level);
  }
});
