// The view in setup: arriving at the desk. At 0 it is evening desk-navy with
// a quiet cyan rim; at 1 warm amber desk-light fills the workspace.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const css = (c, a = 1) => `rgba(${c.map(Math.round)},${a})`;
const smooth = (from, to, x) => {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

// Backdrop top, middle, desk surface, and warm desk-light accent across 3 stages.
const light = [
  ["#0b1626", "#122236", "#16283d", "#22d3ee"],
  ["#0f1e32", "#16283d", "#1d3550", "#22d3ee"],
  ["#16283d", "#243b55", "#fff4e0", "#f5a623"],
].map((row) => row.map(hex));

class Sky {
  constructor(canvas) {
    this.canvas = canvas;
    this.height = this.target = 0;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
    this.last = 0;
    document.addEventListener("visibilitychange", () => this.run());
  }
  climb(to) {
    this.from = this.height;
    this.target = to;
    this.began = performance.now();
    this.run();
  }
  run() {
    if (this.frame || document.hidden) return;
    const step = (time) => {
      this.frame = null;
      if (document.hidden) return;
      if (time - this.last > 30) {
        this.last = time;
        const t = this.still.matches
          ? 1
          : Math.min(1, (time - (this.began ?? 0)) / 1400);
        const ease = 1 - (1 - t) ** 3;
        this.height =
          (this.from ?? 0) + (this.target - (this.from ?? 0)) * ease;
        this.draw(this.still.matches ? 52000 : time);
        if (this.still.matches) return;
        if (t >= 1 && Math.abs(this.height - this.target) < 0.001) return;
      }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  draw(time) {
    const { canvas, height: up } = this;
    const ratio = Math.min(2, devicePixelRatio) || 1;
    const width = Math.round(720 * ratio);
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(596 * ratio);
    }
    const c = canvas.getContext("2d");
    const half = up < 0.5 ? 0 : 1;
    const t = (up - half * 0.5) / 0.5;
    const [top, middle, desk, rim] = light[half].map((color, i) =>
      mix(color, light[half + 1][i], t),
    );
    c.setTransform(ratio, 0, 0, ratio, 0, 0);

    // Desk backdrop gradient.
    let g = c.createLinearGradient(0, 0, 0, 596);
    g.addColorStop(0, css(top));
    g.addColorStop(0.68, css(middle));
    g.addColorStop(1, css(desk, up > 0.7 ? 0.92 : 1));
    c.fillStyle = g;
    c.fillRect(0, 0, 720, 600);

    // Soft cyan ally presence pool on the right.
    const pulse = 0.04 * Math.sin(time / 1200);
    g = c.createRadialGradient(540, 260, 0, 540, 260, 340);
    g.addColorStop(0, css(hex("#22d3ee"), 0.14 + pulse));
    g.addColorStop(1, css(hex("#22d3ee"), 0));
    c.fillStyle = g;
    c.fillRect(0, 0, 720, 600);

    // Warm amber desk-lamp sweep as setup arrives at the final step.
    const warmth = smooth(0.35, 1, up);
    if (warmth > 0) {
      g = c.createRadialGradient(480, 140, 10, 460, 240, 460);
      g.addColorStop(0, css(hex("#fff4e0"), 0.36 * warmth));
      g.addColorStop(0.45, css(hex("#f5a623"), 0.2 * warmth));
      g.addColorStop(1, css(hex("#f5a623"), 0));
      c.fillStyle = g;
      c.fillRect(0, 0, 720, 600);
    }

    // Horizontal desk plane and edge highlight.
    const deskY = 472;
    g = c.createLinearGradient(0, deskY, 720, deskY);
    g.addColorStop(0, css(rim, 0.08));
    g.addColorStop(0.5, css(rim, 0.35));
    g.addColorStop(1, css(rim, 0.12));
    c.fillStyle = g;
    c.fillRect(0, deskY, 720, 1.5);

    g = c.createLinearGradient(0, deskY, 0, 596);
    g.addColorStop(0, css(mix(middle, desk, 0.4), 0.72));
    g.addColorStop(1, css(desk, 0.96));
    c.fillStyle = g;
    c.fillRect(0, deskY + 1.5, 720, 128);
  }
}
