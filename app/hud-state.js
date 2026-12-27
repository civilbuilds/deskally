const HUD_DEFAULTS = {
  enabled: true,
  position: "top-center",
  restingSize: "small",
  idleDimOpacity: 0.55,
  idleDimDelayMs: 10000,
  approvalFocusDelayMs: 800,
  collapseDelayMs: 4000,
  hideFullscreen: true,
  followActiveMonitor: true,
  alwaysOnTop: true,
  neverFocusApproval: false,
};

function hudSize(
  level,
  { dryRun = false, offlineOnly = false, restingSize = "small" } = {},
) {
  if (level === "L1") {
    const extra = (dryRun ? 56 : 0) + (offlineOnly ? 68 : 0);
    return { width: 420 + extra, height: 48 };
  }
  if (level === "L2") {
    return { width: 440, height: 220 };
  }
  if (level === "L3") {
    return { width: 240, height: 42 };
  }
  const base = restingSize === "medium" ? 150 : 120;
  let width = base;
  if (dryRun && offlineOnly) width = 240;
  else if (offlineOnly) width = 192;
  else if (dryRun) width = 168;
  return { width, height: 36 };
}

function hudBounds(
  workArea,
  level = "L0",
  {
    position = HUD_DEFAULTS.position,
    dryRun = false,
    offlineOnly = false,
    restingSize = HUD_DEFAULTS.restingSize,
  } = {},
) {
  const area = workArea || { x: 0, y: 0, width: 1280, height: 800 };
  const size = hudSize(level, { dryRun, offlineOnly, restingSize });
  const width = Math.min(size.width, Math.max(120, area.width - 16));
  const height = Math.min(size.height, Math.max(36, area.height - 16));
  const margin = 8;
  let x = area.x + Math.round((area.width - width) / 2);
  let y = area.y + margin;

  if (position === "top-left") {
    x = area.x + margin;
  } else if (position === "top-right") {
    x = area.x + area.width - width - margin;
  } else if (position === "bottom-center") {
    y = area.y + area.height - height - margin;
  }

  x = Math.max(area.x, Math.min(x, area.x + area.width - width));
  y = Math.max(area.y, Math.min(y, area.y + area.height - height));
  return { x, y, width, height };
}

class HudController {
  constructor({
    dryRun = false,
    offlineOnly = false,
    prefs = {},
    now = () => performance.now(),
  } = {}) {
    this.now = now;
    this.prefs = { ...HUD_DEFAULTS, ...prefs };
    this.barVisible = false;
    this.compactLevel = "L0";
    this.state = "idle";
    this.dryRun = Boolean(dryRun);
    this.offlineOnly = Boolean(offlineOnly);
    this.hovered = false;
    this.pendingApproval = null;
    this.intent = "";
    this.stepIndex = 0;
    this.stepTotal = 0;
    this.lastActivityAt = this.now();
    this.lastUserKeyAt = -Infinity;
    this.approvalStartedAt = -Infinity;
  }

  recordUserKey(now = this.now()) {
    this.lastUserKeyAt = now;
  }

  setHovered(hovered, now = this.now()) {
    this.hovered = Boolean(hovered);
    if (this.hovered) this.lastActivityAt = now;
  }

  transition(event, payload = {}, now = this.now()) {
    this.lastActivityAt = now;
    switch (event) {
      case "listen":
        if (this.pendingApproval) return this.snapshot(now);
        this.compactLevel = "L1";
        this.state = "listening";
        this.intent = payload.intent || "Listening…";
        break;
      case "act":
        if (this.pendingApproval) return this.snapshot(now);
        this.compactLevel = "L1";
        this.state = "acting";
        this.intent = payload.intent || "Acting…";
        this.stepIndex = Number(payload.stepIndex) || 0;
        this.stepTotal = Number(payload.stepTotal) || 0;
        break;
      case "pause":
        if (this.pendingApproval) return this.snapshot(now);
        this.compactLevel = "L1";
        this.state = "paused";
        this.intent = payload.intent || "Paused — you're in control";
        break;
      case "stop":
        this.pendingApproval = null;
        this.compactLevel = "L1";
        this.state = "stopped";
        this.intent = "Stopped. Nothing further will run.";
        this.stepIndex = 0;
        this.stepTotal = 0;
        break;
      case "done":
        if (this.pendingApproval) return this.snapshot(now);
        this.compactLevel = "L1";
        this.state = "idle";
        this.intent = payload.intent || "Done";
        this.stepIndex = 0;
        this.stepTotal = 0;
        break;
      case "idle":
        if (this.pendingApproval) return this.snapshot(now);
        this.compactLevel = "L0";
        this.state = "idle";
        this.intent = "";
        this.stepIndex = 0;
        this.stepTotal = 0;
        break;
      case "approval":
        this.pendingApproval = {
          action: payload.action || "Approve action",
          reason: payload.reason || "",
          target: payload.target || "",
        };
        this.approvalStartedAt = now;
        this.compactLevel = "L2";
        this.state = "approval";
        break;
      case "resolveApproval":
        this.pendingApproval = null;
        this.compactLevel = payload.nextLevel || "L0";
        this.state = payload.nextState || "idle";
        this.intent = payload.intent || "";
        break;
      case "openBar":
        this.barVisible = true;
        this.hovered = false;
        break;
      case "dismissBar":
        this.barVisible = false;
        break;
    }
    return this.snapshot(now);
  }

  // Opening Ask only changes which window is visible. Activity and approvals
  // keep updating behind it, including a Stop or a delayed return to idle.
  get level() {
    return this.barVisible ? "L3" : this.compactLevel;
  }

  canAutoCollapse() {
    return !this.pendingApproval && this.level === "L1";
  }

  isClickThrough() {
    return this.level === "L0";
  }

  opacity(now = this.now()) {
    if (
      this.level !== "L0" ||
      this.hovered ||
      ["listening", "acting", "approval", "paused"].includes(this.state)
    ) {
      return 1;
    }
    if (now - this.lastActivityAt >= this.prefs.idleDimDelayMs) {
      if (this.dryRun || this.offlineOnly) {
        return Math.max(0.85, this.prefs.idleDimOpacity);
      }
      return this.prefs.idleDimOpacity;
    }
    return 1;
  }

  shouldFocusApproval(now = this.now()) {
    if (!this.pendingApproval || this.prefs.neverFocusApproval) return false;
    return now - this.lastUserKeyAt >= this.prefs.approvalFocusDelayMs;
  }

  snapshot(now = this.now()) {
    return {
      level: this.level,
      compactLevel: this.compactLevel,
      state: this.state,
      dryRun: this.dryRun,
      offlineOnly: this.offlineOnly,
      hovered: this.hovered,
      intent: this.intent,
      stepIndex: this.stepIndex,
      stepTotal: this.stepTotal,
      pendingApproval: this.pendingApproval,
      opacity: this.opacity(now),
      clickThrough: this.isClickThrough(),
      focusApproval: this.shouldFocusApproval(now),
    };
  }
}

module.exports = {
  HUD_DEFAULTS,
  hudSize,
  hudBounds,
  HudController,
};
