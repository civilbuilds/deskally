// Exercise the isolated approval surface without reading the desktop, sending
// input to a real app, or contacting a model.
const { BrowserWindow, ipcMain, nativeImage, screen } = require("electron");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { setTimeout: wait } = require("node:timers/promises");
const { approve, patchMatches, reviewing } = require("../app/controls/review");
const { translate } = require("../app/i18n");
const { portalDisplay } = require("../app/gnome");

module.exports = async function checkControls(bar, until) {
  let hud;
  await until(
    () =>
      (hud = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().endsWith("/hud.html"),
      )),
    "the production HUD window",
  );
  assert(hud, "Production HUD window is required");
  const runHud = (code) => hud.webContents.executeJavaScript(code, true);
  const atLevel = (level, extra = "true") =>
    until(
      () => runHud(`root.dataset.level === "${level}" && (${extra})`),
      "HUD " + level,
    );

  function assertNoOverlap() {
    if (
      bar.isDestroyed() ||
      hud.isDestroyed() ||
      !bar.isVisible() ||
      !hud.isVisible()
    )
      return;
    const a = bar.getBounds(),
      b = hud.getBounds();
    assert(
      a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y,
      "Ask and HUD overlap: " + JSON.stringify({ ask: a, hud: b }),
    );
  }
  for (const win of [bar, hud])
    for (const event of ["show", "move", "resize"])
      win.on(event, assertNoOverlap);
  assertNoOverlap();
  await atLevel("L3");
  assert(!hud.isVisible() && bar.isVisible());
  bar.hide();
  await until(() => hud.isVisible(), "compact HUD after hiding Ask");
  await atLevel("L0");
  const isolated = (window) =>
    window.webContents.executeJavaScript(
      "typeof require === 'undefined' && typeof process === 'undefined' && typeof ipcRenderer === 'undefined'",
    );
  assert(await isolated(bar), "The bar must not expose Node or raw IPC");
  const step = { action: "click", x: 500, y: 500 };
  const image = (value) =>
    nativeImage
      .createFromBitmap(Buffer.alloc(320 * 140 * 4, value), {
        width: 320,
        height: 140,
      })
      .toDataURL();
  const frame = image(255);
  assert.equal(patchMatches(frame, frame, step), true);
  assert.equal(patchMatches(frame, image(0), step), false);
  assert.equal(patchMatches("", "", step), false);
  const request = { frame, step, item: { name: "Test button", number: 2 } };
  // Put the fake secondary work area inside the real one so window managers
  // don't move the panel back on screen during this test.
  const primary = screen.getPrimaryDisplay();
  const selected = {
    bounds: { ...primary.bounds, x: primary.bounds.x + primary.bounds.width },
    workArea: { ...primary.workArea, width: primary.workArea.width - 80 },
  };
  const display = portalDisplay([primary, selected], selected.bounds);
  for (const allow of [false, true]) {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(10000),
    ]);
    const painted = once(ipcMain, "opensky:painted", { signal });
    const press = ({ sender }) =>
      ipcMain.emit(
        "opensky:review",
        { sender, senderFrame: sender.mainFrame },
        true,
      );
    // A click already on its way when the question appeared doesn't count. Send
    // it as soon as the question can be answered. A slow machine can take longer
    // than that to get to the end of these checks.
    const early =
      allow &&
      once(ipcMain, "opensky:read", { signal }).then(([event]) => press(event));
    const visibility = [];
    const approval = approve(
      { ...request, signal: controller.signal },
      (text, values) => translate(allow ? "zh-Hans" : "en", text, values),
      {
        ...(allow ? { display, globalKeys: false, locale: "zh-Hans" } : {}),
        onVisible: (visible) => visibility.push(visible),
        // What the app passes while it isn't listening.
        listen: false,
      },
    );
    try {
      // Wait for the same ready message as the app. A closed panel should
      // fail immediately, even when the renderer never sent that message.
      const result = await Promise.race([
        painted,
        approval.then(() => null),
      ]).catch((error) => {
        throw Error("Approval preview did not finish rendering", {
          cause: error,
        });
      });
      assert(result, "Approval panel closed before rendering");
      const panel = BrowserWindow.fromWebContents(result[0].sender);
      assert(panel?.webContents.getURL().endsWith("/review.html"));
      assert(
        await isolated(panel),
        "The review must not expose Node or raw IPC",
      );
      if (!panel.isVisible()) {
        await once(panel, "show", { signal }).catch((error) => {
          throw Error("Approval panel rendered but stayed hidden", {
            cause: error,
          });
        });
      }
      assert(panel.isVisible());
      assert.deepEqual(visibility, [true]);
      if (allow) {
        const area = selected.workArea;
        assert(
          Math.abs(panel.getBounds().x - (area.x + area.width / 2 - 176)) <= 1,
        );
        assert.equal(
          await panel.webContents.executeJavaScript(
            'document.documentElement.lang === "zh-Hans" && document.getElementById("title").textContent.startsWith("点按")',
          ),
          true,
        );
        assert.equal(
          await panel.webContents.executeJavaScript(
            '!document.getElementById("how").textContent.includes("Esc")',
          ),
          true,
        );
      }
      assert.equal(
        await panel.webContents.executeJavaScript(
          '!!(document.getElementById("preview").naturalWidth && document.getElementById("details").textContent !== undefined && document.getElementById("title").textContent.includes("2 · Test button") && !window.sky)',
        ),
        true,
      );
      assert.equal(
        await approve(
          { ...request, signal: controller.signal },
          (text) => text,
        ),
        false,
      );
      // Renderer script clicks and IPC from a different window cannot approve.
      await panel.webContents.executeJavaScript(
        'document.getElementById("allow").click()',
      );
      ipcMain.emit(
        "opensky:review",
        { sender: bar.webContents, senderFrame: bar.webContents.mainFrame },
        true,
      );
      ipcMain.emit(
        "opensky:review",
        { sender: panel.webContents, senderFrame: bar.webContents.mainFrame },
        true,
      );
      await wait(30);
      assert(reviewing());
      await atLevel("L2", "!approvalEl.hidden && !!approvalAction.textContent");
      if (allow) {
        await early;
        assert(reviewing());
        await wait(400);
        press({ sender: panel.webContents });
      } else controller.abort();
      assert.equal(await approval, allow);
      assert.equal(reviewing(), false);
      assert.deepEqual(visibility, [true, false]);
      await atLevel("L0", "approvalEl.hidden");
    } finally {
      controller.abort();
    }
  }
  await runHud("glyphBtn.click()");
  await atLevel("L3");
  await until(() => !hud.isVisible() && bar.isVisible(), "HUD handoff to bar");
  await bar.webContents.executeJavaScript('sky.send("stop")');
  await atLevel("L3", 'root.dataset.state==="stopped"');
  assert(!hud.isVisible(), "Stop must not reopen the pill over Ask");
  bar.hide();
  await atLevel("L1", 'root.dataset.state==="stopped" && !stopBtn.hidden');
  assert(hud.isVisible());
  bar.show();
  await atLevel("L3");
  assert(!hud.isVisible());
  console.log(
    "Ask and HUD remain mutually exclusive across open, Stop and restore",
  );
  console.log("Electron HUD approval, idle, expanded bar and Stop passed");
  console.log("Action review isolation, approval and cancellation passed");
  return { runHud, atLevel };
};
