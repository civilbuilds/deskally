const { execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const MODEL_ID = "parakeet-tdt-0.6b-v3-int8";
const MODEL_VERSION = "0.6b-v3-int8";
const ARCHIVE_NAME = "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2";
const ARCHIVE_URL =
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/" +
  ARCHIVE_NAME;
const ARCHIVE_SHA256 =
  "45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d";
const REQUIRED_FILES = [
  "encoder.int8.onnx",
  "encoder.int8.weights",
  "decoder.int8.onnx",
  "joiner.int8.onnx",
  "tokens.txt",
];
// Archive (~488 MB) + extracted model (~641 MB) with safety margin.
const REQUIRED_FREE_BYTES = 1_200_000_000;
const PARAKEET_LANGUAGES = new Set([
  "en",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "pl",
  "ru",
  "uk",
  "bg",
  "hr",
  "cs",
  "da",
  "et",
  "fi",
  "el",
  "hu",
  "lv",
  "lt",
  "mt",
  "ro",
  "sk",
  "sl",
  "sv",
]);

function supportsLanguage(language = "auto") {
  if (!language || language === "auto") return true;
  const code = String(language).split(/[-_]/)[0].toLowerCase();
  return PARAKEET_LANGUAGES.has(code);
}

function isArchSupported(platform = process.platform, arch = process.arch) {
  if (platform === "win32") return arch === "x64";
  return (
    ["darwin", "linux"].includes(platform) && ["x64", "arm64"].includes(arch)
  );
}

function modelsRoot(userDataDir) {
  return path.join(userDataDir, "models");
}

function modelDir(userDataDir) {
  return path.join(modelsRoot(userDataDir), MODEL_ID);
}

function validateFiles(dir) {
  const missingFiles = [];
  let sizeBytes = 0;
  for (const name of REQUIRED_FILES) {
    const file = path.join(dir, name);
    try {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size <= 0) missingFiles.push(name);
      else sizeBytes += stat.size;
    } catch {
      missingFiles.push(name);
    }
  }
  return { missingFiles, sizeBytes };
}

function status(
  userDataDir,
  { platform = process.platform, arch = process.arch } = {},
) {
  const dir = modelDir(userDataDir);
  const { missingFiles, sizeBytes } = validateFiles(dir);
  const supported = isArchSupported(platform, arch);
  return {
    id: MODEL_ID,
    version: MODEL_VERSION,
    installed: missingFiles.length === 0,
    supported,
    sizeBytes,
    dir,
    missingFiles,
  };
}

function validateArchiveEntries(entries) {
  for (const raw of entries) {
    const entry = String(raw || "").replace(/\r$/, "");
    if (!entry) continue;
    if (entry.includes("\0"))
      throw Error("Archive contains an invalid null-byte entry.");
    if (entry.startsWith("/") || entry.startsWith("\\"))
      throw Error("Archive contains an absolute path entry: " + entry);
    if (/^[a-zA-Z]:/.test(entry))
      throw Error("Archive contains a drive-qualified path entry: " + entry);
    const parts = entry.split(/[\\/]+/);
    if (parts.includes(".."))
      throw Error("Archive contains a path traversal entry: " + entry);
  }
}

function tarExecutable() {
  if (process.platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows";
    const winTar = path.join(root, "System32", "tar.exe");
    if (fs.existsSync(winTar)) return winTar;
  }
  return "tar";
}

async function defaultExtract(archivePath, destDir, signal) {
  const tar = tarExecutable();
  const { stdout } = await execFileAsync(tar, ["-tjf", archivePath], {
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
    signal,
  });
  validateArchiveEntries(stdout.split(/\r?\n/));
  fs.mkdirSync(destDir, { recursive: true });
  await execFileAsync(tar, ["-xjf", archivePath, "-C", destDir], {
    windowsHide: true,
    maxBuffer: 4 * 1024 * 1024,
    signal,
  });
}

function locateExtractedModelDir(stagingDir) {
  if (validateFiles(stagingDir).missingFiles.length === 0) return stagingDir;
  for (const entry of fs.readdirSync(stagingDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(stagingDir, entry.name);
    if (validateFiles(candidate).missingFiles.length === 0) return candidate;
  }
  return stagingDir;
}

function defaultFreeBytes(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const stat = fs.statfsSync(dir);
  return Number(stat.bavail) * Number(stat.bsize);
}

async function downloadAndInstall({
  userDataDir,
  offlineOnly = false,
  fetchFn = fetch,
  signal,
  onProgress = () => {},
  extractFn = defaultExtract,
  checkDiskSpaceFn = defaultFreeBytes,
  platform = process.platform,
  arch = process.arch,
  expectedSha256 = ARCHIVE_SHA256,
  archiveUrl = ARCHIVE_URL,
}) {
  if (offlineOnly)
    throw Error(
      "Offline mode is on. Disable OFFLINE_ONLY to download Parakeet, or use bundled Local Whisper.",
    );
  if (!isArchSupported(platform, arch))
    throw Error(
      "Parakeet is not supported on this CPU architecture. Use Local Whisper instead.",
    );

  const root = modelsRoot(userDataDir);
  fs.mkdirSync(root, { recursive: true });
  const freeBytes = await checkDiskSpaceFn(root);
  if (Number.isFinite(freeBytes) && freeBytes < REQUIRED_FREE_BYTES) {
    throw Error(
      "Not enough free disk space to install Parakeet. At least 1.2 GB free is required.",
    );
  }

  const targetDir = modelDir(userDataDir);
  const stagingArchive = path.join(root, `.staging-${MODEL_ID}.tar.bz2`);
  const stagingDir = path.join(root, `.staging-${MODEL_ID}`);
  const backupDir = path.join(root, `.backup-${MODEL_ID}`);

  fs.rmSync(stagingArchive, { force: true });
  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.rmSync(backupDir, { recursive: true, force: true });

  let swapped = false;
  try {
    onProgress({
      stage: "downloading",
      receivedBytes: 0,
      totalBytes: 0,
      percent: 0,
    });
    const res = await fetchFn(archiveUrl, { signal, redirect: "follow" });
    if (!res?.ok) throw Error(`Model download returned HTTP ${res?.status}.`);
    const totalBytes = Number(res.headers?.get?.("content-length") || 0);
    const hash = createHash("sha256");
    const out = fs.createWriteStream(stagingArchive);
    let receivedBytes = 0;

    try {
      const reader = res.body?.getReader?.();
      if (reader) {
        for (;;) {
          signal?.throwIfAborted();
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          hash.update(chunk);
          receivedBytes += chunk.length;
          if (!out.write(chunk))
            await new Promise((resolve) => out.once("drain", resolve));
          onProgress({
            stage: "downloading",
            receivedBytes,
            totalBytes,
            percent: totalBytes
              ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100))
              : 0,
          });
        }
      } else {
        const buf = Buffer.from(await res.arrayBuffer());
        signal?.throwIfAborted();
        hash.update(buf);
        receivedBytes = buf.length;
        out.write(buf);
      }
      await new Promise((resolve, reject) => {
        out.once("error", reject);
        out.end(resolve);
      });
    } catch (err) {
      out.destroy();
      throw err;
    }

    const digest = hash.digest("hex").toLowerCase();
    if (digest !== expectedSha256.toLowerCase()) {
      throw Error("Downloaded Parakeet model failed SHA-256 verification.");
    }

    signal?.throwIfAborted();
    onProgress({
      stage: "extracting",
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      percent: 100,
    });
    fs.mkdirSync(stagingDir, { recursive: true });
    await extractFn(stagingArchive, stagingDir, signal);
    signal?.throwIfAborted();

    const extracted = locateExtractedModelDir(stagingDir);
    const check = validateFiles(extracted);
    if (check.missingFiles.length > 0) {
      throw Error(
        "Parakeet archive is missing required files: " +
          check.missingFiles.join(", "),
      );
    }

    // Atomic activation preserving the previous working model on failure.
    if (fs.existsSync(targetDir)) fs.renameSync(targetDir, backupDir);
    fs.renameSync(extracted, targetDir);
    swapped = true;
    fs.rmSync(backupDir, { recursive: true, force: true });
    onProgress({
      stage: "ready",
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      percent: 100,
    });
    return status(userDataDir, { platform, arch });
  } catch (error) {
    if (!swapped && !fs.existsSync(targetDir) && fs.existsSync(backupDir)) {
      try {
        fs.renameSync(backupDir, targetDir);
      } catch {
        // Leave backup on disk if restore fails rather than deleting it.
      }
    }
    throw error;
  } finally {
    fs.rmSync(stagingArchive, { force: true });
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

function remove(userDataDir) {
  const dir = modelDir(userDataDir);
  fs.rmSync(dir, { recursive: true, force: true });
  return status(userDataDir);
}

module.exports = {
  MODEL_ID,
  MODEL_VERSION,
  ARCHIVE_NAME,
  ARCHIVE_URL,
  ARCHIVE_SHA256,
  REQUIRED_FILES,
  REQUIRED_FREE_BYTES,
  PARAKEET_LANGUAGES,
  supportsLanguage,
  isArchSupported,
  modelsRoot,
  modelDir,
  status,
  validateArchiveEntries,
  downloadAndInstall,
  remove,
};
