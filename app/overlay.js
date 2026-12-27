// Corner shapes follow the system, as in DeskAlly's other windows.
if (!/Mac/.test(navigator.platform))
  document.documentElement.classList.add("win");
if (navigator.platform.startsWith("Win"))
  document.documentElement.classList.add("windows");
// The full-screen window can be a fraction of a DIP wider than the monitor.
// Position its marks from the native pixel offset when supplied.
function overlayPoint({ x, y }, pixel) {
  if (pixel)
    return { x: pixel.x / devicePixelRatio, y: pixel.y / devicePixelRatio };
  return { x: (x * innerWidth) / 1000, y: (y * innerHeight) / 1000 };
}
const place = (el, left, top, width, height) =>
  Object.assign(el.style, {
    left: left + "px",
    top: top + "px",
    width: width + "px",
    height: height + "px",
  });
function add(action) {
  const el = document.createElement("div");
  el.className = "mark " + action;
  document.body.append(el);
  return el;
}
// A box stands a little outside its target, but never off the screen.
function drawBox(el, x, y, w, h) {
  const edge = 4;
  const left = Math.max(edge, x - 10);
  const top = Math.max(edge, y - 10);
  const right = Math.min(innerWidth - edge, x + w + 10);
  const bottom = Math.min(innerHeight - edge, y + h + 10);
  place(el, left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}
function drawLine(el, x, y, w, h) {
  place(el, x, y, w, h);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.innerHTML = '<line x2="100%" y2="100%"/>';
  el.append(svg);
}
// The pointer tip lands on the exact native pixel after its entrance glide.
let peak;
function movePointer(step, pixel) {
  const { x, y } = overlayPoint(step, pixel);
  const at = `translate(${x}px, ${y}px)`;
  if (!peak?.isConnected) {
    peak = document.createElement("div");
    peak.innerHTML =
      '<svg viewBox="0 0 36 52"><path d="M0 0 L0 44 L12 33 L19 50 L27 46 L20 30 L34 30 Z"/></svg>';
    peak.className = "pointer";
    peak.style.willChange = "transform";
    document.body.append(peak);
    peak.style.transform = at + " translate(40px, 60px)";
    void peak.offsetWidth;
  }
  const { className, badge } = cursorState(step);
  if (peak.className !== className) peak.className = className;
  peak.style.transform = at;
  let pill = peak._badge;
  if (badge) {
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "cursor-badge";
      peak.append(pill);
      peak._badge = pill;
    }
    pill.textContent = badge;
  } else if (pill) {
    pill.remove?.();
    peak._badge = null;
  }
}
function tapPointer() {
  if (!peak) return;
  peak.classList.remove("tap");
  void peak.offsetWidth;
  peak.classList.add("tap");
}
sky.on("clear", () => document.body.replaceChildren());
sky.on("mark", (s, pixel) => {
  if (s.action === "pointer") return movePointer(s, pixel);
  if (s.action === "tap") return tapPointer();
  if (s.action === "numbers") {
    document.body.replaceChildren();
    for (const [i, { x, y }] of s.points.entries()) {
      const badge = add("number");
      badge.style.left = x + "px";
      badge.style.top = y + "px";
      badge.textContent = String(i + 1);
    }
    return;
  }
  const el = add(s.action);
  if (s.dryRun) el.classList.add("dry-run");
  const { x, y } = overlayPoint(s, pixel);
  const caption = s.dryRun
    ? s.text
      ? `DRY-RUN · ${s.text}`
      : "DRY-RUN"
    : s.text;
  if (s.action === "label") {
    place(el, x, y, 0, 0);
    return placeLabel(el, { ...s, text: caption }, x, y);
  }
  const w = ((s.w || 0) * innerWidth) / 1000;
  const h = ((s.h || 0) * innerHeight) / 1000;
  if (s.action === "line") drawLine(el, x, y, w, h);
  else if (s.action === "ring") {
    const b = ringBounds(
      { x, y, w, h },
      { width: innerWidth, height: innerHeight },
    );
    place(el, b.left, b.top, b.width, b.height);
  } else drawBox(el, x, y, w, h);
  if (caption) placeCaption(el, caption);
});
