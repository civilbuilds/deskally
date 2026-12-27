const assert = require("node:assert/strict");

// Measure the rendered edge of the SVG stroke, including the tap animation.
// Checking the parent element misses errors in the tip and transform origin.
async function checkOverlayPixels(page) {
  for (const scale of [1.25, 1.5]) await verifyScale(page, scale);
}
async function verifyScale(page, scale) {
  const width = Math.ceil(2560 / scale),
    height = Math.ceil(1440 / scale);
  const run = (source) => page.executeJavaScript(source);
  page.enableDeviceEmulation({
    screenPosition: "desktop",
    viewSize: { width, height },
    deviceScaleFactor: scale,
    scale: 1,
  });
  try {
    assert.deepEqual(
      await run("[innerWidth, innerHeight, +devicePixelRatio.toFixed(6)]"),
      [width, height, scale],
    );
    for (const [x, y, px, py] of [
      [790, 10, 2022, 14],
      [500, 500, 1280, 720],
      [1000, 1000, 2559, 1439],
    ]) {
      const pixel = { x: px, y: py };
      page.send("clear");
      page.send("mark", { action: "pointer", active: true, x, y }, pixel);
      const text = "Point " + px;
      page.send("mark", { action: "label", text, x, y }, pixel);
      const positions = await run(`(async () => {
        await new Promise((resolve, reject) => {
          const observer = new MutationObserver(check);
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(Error("Missing pointer or label"));
          }, 2000);
          function check() {
            if (!document.querySelector(".pointer path") ||
                document.querySelector(".label span")?.textContent !== ${JSON.stringify(text)}) return;
            observer.disconnect();
            clearTimeout(timeout);
            resolve();
          }
          observer.observe(document.body, {childList: true, subtree: true});
          check();
        });
        if (document.querySelector(".pointer.active .cursor-badge")) throw Error("Unexpected AI badge");
        const arrow = document.querySelector(".pointer path");
        const label = document.querySelector(".label path");
        // The curved peak of M18 87 65 29q4-5 7 1 is at t = 5/11.
        const t = 5 / 11;
        function tip(path) {
          if (path === arrow) {
            const at = new DOMPoint(0, 0).matrixTransform(path.getScreenCTM());
            return [at.x * devicePixelRatio, at.y * devicePixelRatio];
          }
          const radius = parseFloat(getComputedStyle(path).strokeWidth) / 2;
          const point = new DOMPoint(65 + 8*t - t*t, 29 - 10*t + 11*t*t - radius);
          const at = point.matrixTransform(path.getScreenCTM());
          return [at.x * devicePixelRatio, at.y * devicePixelRatio];
        }
        for (const a of document.getAnimations()) a.finish();
        const points = [tip(arrow), tip(label)];
        tapPointer();
        const press = arrow.ownerSVGElement.getAnimations();
        if (!press.length && !matchMedia("(prefers-reduced-motion: reduce)").matches)
          throw Error("Missing tap animation");
        for (const a of press) {
          a.pause();
          a.currentTime = a.effect.getComputedTiming().duration / 2;
        }
        points.push(tip(arrow));
        return points;
      })()`);
      for (const [x, y] of positions)
        assert.deepEqual([Math.round(x), Math.round(y)], [px, py]);
    }
    page.send("clear");
    page.send("mark", {
      action: "ring",
      x: 900,
      y: 900,
      w: 100,
      h: 100,
      text: "Target",
    });
    const ring = await run(`new Promise((resolve,reject)=>{
const timer=setTimeout(()=>reject(Error("Missing guidance ring")),2000);
function check(){const node=document.querySelector(".mark.ring");if(!node)return setTimeout(check,20);
clearTimeout(timer);
const rect=node.getBoundingClientRect();
resolve(rect.width>0&&rect.height>0&&rect.right<=innerWidth&&rect.bottom<=innerHeight&&node.textContent==="Target")}
check()})`);
    assert(ring);
    console.log(
      "Verified rendered cursor, badge, guidance ring and label at",
      scale,
    );
  } finally {
    page.send("clear");
    page.disableDeviceEmulation();
  }
}
module.exports = { checkOverlayPixels };
