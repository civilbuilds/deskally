const { createHash } = require("node:crypto");

function hashFrame(frame) {
  if (!frame) return "";
  const raw =
    typeof frame === "string"
      ? frame.replace(/^data:image\/[^;]+;base64,/, "")
      : frame;
  if (!raw || !raw.length) return "";
  return createHash("sha256").update(raw).digest("hex");
}

class AdaptiveFramePacer {
  constructor({
    idleFps = 1,
    activeFps = 6,
    maxFps = 8,
    liveFpsCap = 1,
    activeHoldMs = 1500,
    mode = "local",
    ledger = null,
  } = {}) {
    this.idleFps = Math.max(0.5, Number(idleFps) || 1);
    this.maxFps = Math.max(this.idleFps, Number(maxFps) || 8);
    this.activeFps = Math.min(
      this.maxFps,
      Math.max(this.idleFps, Number(activeFps) || 6),
    );
    this.liveFpsCap = Math.min(1, Math.max(0.5, Number(liveFpsCap) || 1));
    this.activeHoldMs = Math.max(0, Number(activeHoldMs) || 1500);
    this.mode = mode;
    this.ledger = ledger;
    this.reset();
  }

  reset() {
    this.lastHash = "";
    this.lastDisplayVersion = -1;
    this.lastEmittedAt = -Infinity;
    this.lastActivityAt = -Infinity;
  }

  markActivity(now = performance.now()) {
    this.lastActivityAt = now;
  }

  isActive(now = performance.now()) {
    return now - this.lastActivityAt < this.activeHoldMs;
  }

  targetFps(now = performance.now()) {
    if (this.mode === "live") return this.liveFpsCap;
    return this.isActive(now) ? this.activeFps : this.idleFps;
  }

  intervalMs(now = performance.now()) {
    return Math.round(1000 / this.targetFps(now));
  }

  shouldEmit(
    frame,
    { displayVersion = 0, dirtyRect = null, now = performance.now() } = {},
  ) {
    const hash = hashFrame(frame);
    if (!hash) return { emit: false, reason: "empty", hash: "" };
    if (
      hash === this.lastHash &&
      displayVersion === this.lastDisplayVersion &&
      !dirtyRect
    ) {
      return { emit: false, reason: "unchanged", hash };
    }
    const intervalMs = this.intervalMs(now);
    if (now - this.lastEmittedAt < intervalMs) {
      return { emit: false, reason: "throttled", hash };
    }
    this.lastHash = hash;
    this.lastDisplayVersion = displayVersion;
    this.lastEmittedAt = now;
    this.ledger?.recordFrameHash?.(frame);
    return { emit: true, hash, intervalMs };
  }
}

function cropRegionPayload(frame, roi) {
  const { x, y, w, h } = roi ?? {};
  const valid =
    [x, y, w, h].every(Number.isInteger) &&
    x >= 0 &&
    y >= 0 &&
    w >= 10 &&
    h >= 10 &&
    w <= 500 &&
    h <= 500 &&
    x + w <= 1000 &&
    y + h <= 1000;
  if (!valid) throw Error("Invalid ROI region.");
  return {
    image: frame,
    roi: { x, y, w, h },
    hash: hashFrame(frame),
  };
}

module.exports = {
  hashFrame,
  AdaptiveFramePacer,
  cropRegionPayload,
};
