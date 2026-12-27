const root = document.getElementById("hud");
const glyphBtn = document.getElementById("hud-glyph");
const intentWrap = document.getElementById("hud-intent-wrap");
const intentEl = document.getElementById("hud-intent");
const stepEl = document.getElementById("hud-step");
const badgesEl = document.getElementById("hud-badges");
const dryEl = document.getElementById("hud-dry");
const offlineEl = document.getElementById("hud-offline");
const stopBtn = document.getElementById("hud-stop");
const approvalEl = document.getElementById("hud-approval");
const approvalAction = document.getElementById("hud-approval-action");
const approvalDetail = document.getElementById("hud-approval-detail");
const denyBtn = document.getElementById("hud-deny");
const allowBtn = document.getElementById("hud-allow");
const liveEl = document.getElementById("hud-live");

let currentLevel = "L0";

function renderState(s) {
  if (!s) return;
  currentLevel = s.level || "L0";
  root.dataset.level = currentLevel;
  root.dataset.state = s.state || "idle";
  root.style.opacity = String(s.opacity ?? 1);

  const showIntent = currentLevel !== "L0" && Boolean(s.intent);
  intentWrap.hidden = !showIntent;
  intentEl.textContent = s.intent || "";

  if (s.stepIndex > 0 && s.stepTotal > 0 && currentLevel === "L1") {
    stepEl.hidden = false;
    stepEl.textContent = `${s.stepIndex} of ${s.stepTotal}`;
  } else {
    stepEl.hidden = true;
  }

  dryEl.hidden = !s.dryRun;
  offlineEl.hidden = !s.offlineOnly;
  badgesEl.hidden = !s.dryRun && !s.offlineOnly;

  stopBtn.hidden = currentLevel === "L0" && !s.hovered;

  if (currentLevel === "L2" && s.pendingApproval) {
    approvalEl.hidden = false;
    approvalAction.textContent = s.pendingApproval.action || "";
    approvalDetail.textContent =
      s.pendingApproval.reason || s.pendingApproval.target || "";
    if (s.focusApproval) denyBtn.focus();
  } else {
    approvalEl.hidden = true;
  }

  const parts = [`DeskAlly ${s.state}`];
  if (s.dryRun) parts.push("dry-run on");
  if (s.offlineOnly) parts.push("offline on");
  if (s.intent) parts.push(s.intent);
  liveEl.textContent = parts.join(", ");
}

glyphBtn.addEventListener("click", () => window.hud?.action("openBar"));
stopBtn.addEventListener("click", () => window.hud?.action("stop"));
denyBtn.addEventListener("click", () => window.hud?.action("deny"));
allowBtn.addEventListener("click", () => window.hud?.action("review"));

root.addEventListener("mouseenter", () => window.hud?.action("hover", true));
root.addEventListener("mouseleave", () => window.hud?.action("hover", false));

document.addEventListener("mousemove", (event) => {
  if (currentLevel !== "L0") return window.hud?.setClickThrough(false);
  const hit = event.target?.closest?.("[data-interactive='true']");
  window.hud?.setClickThrough(!hit);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    window.hud?.action("escape");
  }
});

const preview = new URLSearchParams(location.search).get("preview");
const presets = {
  resting: { level: "L0", state: "idle", opacity: 0.55 },
  acting: {
    level: "L1",
    state: "acting",
    intent: "Clicking Save",
    stepIndex: 3,
    stepTotal: 4,
    opacity: 1,
  },
  listening: {
    level: "L1",
    state: "listening",
    intent: "Listening… release to send",
    opacity: 1,
  },
  approval: {
    level: "L2",
    state: "approval",
    opacity: 1,
    pendingApproval: {
      action: "Send email to Sam?",
      reason: "Step 3 of 4 · Uses Mail",
    },
  },
  "dry-run": { level: "L0", state: "idle", dryRun: true, opacity: 0.9 },
  offline: { level: "L0", state: "idle", offlineOnly: true, opacity: 0.9 },
};
if (preview && presets[preview]) {
  renderState(presets[preview]);
} else {
  window.hud?.onState(renderState);
}
