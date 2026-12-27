const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const outDir = process.env.OUT_DIR || path.join(os.tmpdir(), "deskally-shots");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "deskally-shots-"));
app.setPath("userData", profile);
app.commandLine.appendSwitch("force-device-scale-factor", "2");
app.commandLine.appendSwitch("force-color-profile", "srgb");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.on("window-all-closed", () => {});

async function snap(file, { width, height, query = "", script = "" }, outFile) {
  const win = new BrowserWindow({
    width,
    height,
    useContentSize: true,
    transparent: true,
    frame: false,
    show: false,
    webPreferences: { offscreen: true, sandbox: true },
  });
  try {
    const target = path.join(__dirname, "..", "app", file);
    await win.loadFile(target, query ? { search: query } : undefined);
    if (script) await win.webContents.executeJavaScript(script, true);
    await wait(350);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, outFile), img.toPNG());
  } finally {
    win.destroy();
  }
}

app.whenReady().then(async () => {
  try {
    await snap(
      "hud.html",
      { width: 160, height: 60, query: "preview=resting" },
      "stage7-hud-resting.png",
    );
    await snap(
      "hud.html",
      { width: 460, height: 76, query: "preview=acting" },
      "stage7-hud-acting.png",
    );
    await snap(
      "hud.html",
      { width: 460, height: 76, query: "preview=listening" },
      "stage7-hud-listening.png",
    );
    await snap(
      "hud.html",
      { width: 480, height: 190, query: "preview=approval" },
      "stage7-hud-approval.png",
    );
    await snap(
      "hud.html",
      { width: 200, height: 60, query: "preview=dry-run" },
      "stage7-hud-dry-run.png",
    );
    await snap(
      "hud.html",
      { width: 220, height: 60, query: "preview=offline" },
      "stage7-hud-offline.png",
    );
    await snap(
      "bar.html",
      {
        width: 340,
        height: 76,
        script: `(() => {
          const s = document.getElementById("safety-mode");
          s.textContent = "DRY-RUN\\nOFFLINE";
          s.dataset.mode = "both";
          s.hidden = false;
          document.getElementById("bar").style.width = "320px";
        })()`,
      },
      "stage7-bar-badges.png",
    );
    await snap(
      "setup.html",
      {
        width: 720,
        height: 596,
        script: `(() => {
          if (typeof Sky === "function") {
            const c = document.getElementById("sky");
            const s = new Sky(c);
            s.height = 0.85;
            s.draw(52000);
          }
        })()`,
      },
      "stage7-setup-desk.png",
    );
    await snap(
      "hud.html",
      { width: 160, height: 60, query: "preview=resting" },
      "final-hud-resting.png",
    );
    await snap(
      "hud.html",
      { width: 480, height: 190, query: "preview=approval" },
      "final-approval.png",
    );
    await snap(
      "bar.html",
      {
        width: 340,
        height: 76,
        script: `(() => {
          const s = document.getElementById("safety-mode");
          s.textContent = "DRY-RUN\\nOFFLINE";
          s.dataset.mode = "both";
          s.hidden = false;
          document.getElementById("bar").style.width = "320px";
        })()`,
      },
      "final-bar.png",
    );
    await snap(
      "bar.html",
      {
        width: 340,
        height: 440,
        script: `(() => {
          window.sky = window.sky || { on() {}, send() {}, invoke: async () => ({}) };
          if (typeof applyPrefs === "function") {
            applyPrefs({
              provider: "xai",
              model: "grok-2-vision-1212",
              voice: true,
              speakReplies: true,
              pushToTalk: false,
              takeoverMode: true,
              backgroundPointer: false,
              reviewMode: "matters",
              language: "auto",
              languages: [{ code: "auto", name: "Automatic" }],
              shortcut: "Control+Space",
              shortcutKeys: ["Ctrl", "Space"],
              platform: "win32",
              permissions: {},
              credentials: {},
            });
          }
          if (typeof openSettings === "function") openSettings("voice");
        })()`,
      },
      "final-settings.png",
    );
    await snap(
      "setup.html",
      {
        width: 720,
        height: 596,
        script: `(() => {
          if (typeof Sky === "function") {
            const c = document.getElementById("sky");
            const s = new Sky(c);
            s.height = 0.85;
            s.draw(52000);
          }
          const v = document.getElementById("view");
          if (v) {
            v.innerHTML = '<div style="padding:72px 72px 0;color:#fff;font-family:system-ui,sans-serif"><h1 style="font-size:36px;font-weight:640;margin:0 0 12px">Your ally is ready</h1><p style="font-size:16px;color:#d8e2f2e6;margin:0">DeskAlly works beside you on this PC.</p></div>';
          }
        })()`,
      },
      "final-setup.png",
    );
    console.log("Final screenshots saved to", outDir);
  } finally {
    app.quit();
  }
});
