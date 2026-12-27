const { execFile } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

// Only the bundled script crosses the command line. Speech returns via stdout.
function dictate(signal, run = execFile, report = () => {}) {
  const root = process.env.SystemRoot || "C:\\Windows";
  const exe = join(
    root,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const script = readFileSync(join(__dirname, "windows-dictation.ps1"), "utf8");
  return new Promise((resolve) => {
    run(
      exe,
      [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(script, "utf16le").toString("base64"),
      ],
      {
        windowsHide: true,
        timeout: 45000,
        maxBuffer: 65536,
        signal,
        env: {
          SystemRoot: root,
          windir: root,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
          USERPROFILE: process.env.USERPROFILE,
          LOCALAPPDATA: process.env.LOCALAPPDATA,
          APPDATA: process.env.APPDATA,
        },
      },
      (error, stdout, stderr = "") => {
        if (signal.aborted) return resolve(null);
        if (error) {
          const match =
            /DESKALLY (engine|grammar|microphone|recognition) ([A-F0-9]{8})/.exec(
              stderr,
            );
          report(
            match?.[1] || (error.killed ? "timeout" : "helper"),
            match?.[2],
          );
          return resolve(null);
        }
        resolve(stdout.trim());
      },
    );
  });
}
module.exports = { dictate };
