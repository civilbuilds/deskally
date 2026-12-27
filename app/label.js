const inside = (value, max) => Math.max(8, Math.min(value, max - 8));
function bubble(text) {
  const label = document.createElement("span");
  label.dir = "auto";
  label.textContent = text;
  return label;
}
// The logo's peak points at the exact coordinate. Its label stays off it.
function pointer() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  // Center the outer edge of the stroked peak on the Windows target.
  svg.setAttribute(
    "viewBox",
    navigator.platform.startsWith("Win")
      ? "14.43 22.727 108 84"
      : "14.500 22 108 84",
  );
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = '<path d="M18 87 65 29q4-5 7 1l37 57-38-24z"/>';
  return svg;
}
function placeLabel(
  el,
  step,
  x = (step.x * innerWidth) / 1000,
  y = (step.y * innerHeight) / 1000,
) {
  const label = bubble(step.text);
  el.replaceChildren(label, pointer());
  const w = label.offsetWidth;
  const h = label.offsetHeight;
  const offset = 38;
  const below = y < h + offset + 8 && y < innerHeight / 2;
  el.classList.toggle("below", below);
  label.style.left = inside(x - w / 2, innerWidth - w) - x + "px";
  label.style.top =
    inside(below ? y + offset : y - offset - h, innerHeight - h) - y + "px";
}
// Under a box or a line, or above it near the bottom of the screen.
function placeCaption(el, text) {
  const label = bubble(text);
  el.append(label);
  // Layout sizes, not what's on screen. The mark is still growing into place.
  const { offsetLeft: x, offsetTop: y, offsetWidth, offsetHeight } = el;
  const w = label.offsetWidth;
  const h = label.offsetHeight;
  const gap = 12;
  const under = y + offsetHeight + gap;
  const top = under + h <= innerHeight - 8 ? under : y - gap - h;
  const left = x + (offsetWidth - w) / 2;
  label.style.left = inside(left, innerWidth - w) - x - el.clientLeft + "px";
  label.style.top = inside(top, innerHeight - h) - y - el.clientTop + "px";
}
// Highlight Ring bounds clamped inside the viewport with outer padding.
function ringBounds(
  { x = 0, y = 0, w = 0, h = 0 },
  viewport = { width: 1000, height: 1000 },
  pad = 8,
) {
  const edge = 4;
  const maxW = Math.max(edge * 2, Number(viewport?.width) || 1000);
  const maxH = Math.max(edge * 2, Number(viewport?.height) || 1000);
  const left = Math.max(edge, x - pad);
  const top = Math.max(edge, y - pad);
  const right = Math.min(maxW - edge, x + w + pad);
  const bottom = Math.min(maxH - edge, y + h + pad);
  return {
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}
// Distinct visual state for Active AI Cursor vs. normal/slow pointer.
function cursorState(step = {}) {
  const classes = ["pointer"];
  if (step.slow) classes.push("slow");
  if (step.dryRun) classes.push("dry-run");
  let badge =
    typeof step.badge === "string" && step.badge.trim()
      ? step.badge.trim()
      : "";
  if (
    !badge &&
    Number.isInteger(step.stepIndex) &&
    Number.isInteger(step.stepTotal) &&
    step.stepTotal > 0
  ) {
    badge = `Step ${step.stepIndex} of ${step.stepTotal}`;
  }
  if (step.dryRun && badge && !badge.startsWith("DRY-RUN")) {
    badge = `DRY-RUN · ${badge}`;
  } else if (step.dryRun && !badge) {
    badge = "DRY-RUN";
  }
  if (step.active || badge) classes.push("active");
  return { className: classes.join(" "), badge };
}
if (typeof module !== "undefined") module.exports = { ringBounds, cursorState };
