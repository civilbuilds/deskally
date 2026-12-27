const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { execFile } = require("node:child_process");

// A follow-up can refer to the folder that Explorer has just opened. The
// probe only returns a discriminator, never a path to launch.
async function downloadsFolder(
  root,
  handle,
  signal,
  run = promisify(execFile),
) {
  if (!/^[1-9]\d*$/.test(String(handle))) return null;
  const system = process.env.SystemRoot || "C:\\Windows";
  const script = [
    "$ErrorActionPreference='Stop'",
    "$shell=New-Object -ComObject Shell.Application",
    "$views=@($shell.Windows() | Where-Object { $_.HWND -eq [long]$env:DESKALLY_WINDOW })",
    "if($views.Count -ne 1){exit 1}",
    "$folder=$views[0].Document.Folder.Self.Path",
    "if($folder -eq $env:DESKALLY_DOWNLOADS){'root'} elseif($folder -eq (Join-Path $env:DESKALLY_DOWNLOADS 'Documents')){'child'}",
  ].join("\n");
  try {
    const { stdout } = await run(
      path.win32.join(
        system,
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-STA",
        "-EncodedCommand",
        Buffer.from(script, "utf16le").toString("base64"),
      ],
      {
        signal,
        windowsHide: true,
        timeout: 3500,
        maxBuffer: 4096,
        env: {
          SystemRoot: system,
          windir: system,
          DESKALLY_DOWNLOADS: root,
          DESKALLY_WINDOW: String(handle),
        },
      },
    );
    return stdout.trim() === "root"
      ? false
      : stdout.trim() === "child"
        ? true
        : null;
  } catch {
    return null;
  }
}

// Only a complete, explicit local command may launch a file. No model-supplied
// filenames, arbitrary paths or desktop actions enter this route.
function latestRequest(input) {
  let text = input
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/[.,;]+(?=\s)/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^(?:can you |could you )?(?:please )?/, "");
  const local =
    / (?:and |then |and then )?(?:choose |select )?read (?:it )?locally$/;
  const readLocally = local.test(text);
  text = text.replace(local, "");
  const summary =
    / (?:and |then |and then )summari[sz]e (?:it|that|the document)$/.test(
      text,
    );
  if (summary)
    text = text.replace(
      / (?:and |then |and then )summari[sz]e (?:it|that|the document)$/,
      "",
    );
  const seq =
    /^(?:go to|open|navigate to) (?:the |my )?downloads(?: folder)? (?:and )?(?:then )?(?:(?:open|go to) (?:the )?(?:sub ?folder (?:called |named )?)?documents(?: folder)? (?:and )?(?:then )?)?/;
  const prefix = text.match(seq)?.[0] || "";
  const file = text
    .slice(prefix.length)
    .match(
      /^open (?:the |my )?(?:latest|newest|most recent|most recently downloaded|last)(?: downloaded)? (?:word (?:document|file)|docx(?: file)?)(?: (?:in|from) (?:my |the )?downloads(?: folder)?(?:[\\/]documents| documents (?:folder|subfolder))?)?$/,
    );
  if (!file || (prefix && / (in|from) /.test(file[0]))) return null;
  return { child: /\bdocuments\b/.test(text), summary, local: readLocally };
}

async function latestWord(root, { child }) {
  const folder = child ? path.join(root, "Documents") : root;
  if (child && (await fs.lstat(folder)).isSymbolicLink()) throw Error("linked");
  const candidates = [];
  for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
    if (
      !entry.isFile() ||
      entry.name.startsWith("~$") ||
      /(?:^|[^a-z])(?:recovery[ _-]*codes?|backup[ _-]*codes?|passwords?|passcodes?|private[ _-]*keys?|credentials?|secrets?|2fa|seeds?|wallets?|\.env)(?=[^a-z]|$)/i.test(
        entry.name,
      ) ||
      !/\.docx$/i.test(entry.name)
    )
      continue;
    const file = path.join(folder, entry.name);
    const info = await fs.lstat(file);
    if (info.isFile())
      candidates.push({ path: file, time: info.mtimeMs, ino: info.ino });
  }
  candidates.sort((a, b) => b.time - a.time);
  if (!candidates.length) throw Error("missing");
  if (candidates[0].time === candidates[1]?.time) throw Error("same");
  return candidates[0];
}
async function openLatest(root, request, signal, open) {
  const file = await latestWord(root, request);
  signal.throwIfAborted();
  const current = await fs.lstat(file.path);
  if (
    !current.isFile() ||
    current.ino !== file.ino ||
    current.mtimeMs !== file.time ||
    (request.child &&
      (await fs.lstat(path.dirname(file.path))).isSymbolicLink())
  )
    throw Error("changed");
  signal.throwIfAborted();
  if (await open(file.path)) throw Error("failed");
  return file;
}
module.exports = { latestRequest, latestWord, openLatest, downloadsFolder };
