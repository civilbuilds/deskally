const childProcess = require("node:child_process");
const path = require("node:path");

let utilityProcess;
try {
  ({ utilityProcess } = require("electron"));
} catch {
  utilityProcess = undefined;
}

function wavToPcm16(wavDataUrl) {
  const b64 = String(wavDataUrl || "").includes(",")
    ? String(wavDataUrl).split(",")[1]
    : String(wavDataUrl || "");
  const buf = Buffer.from(b64, "base64");
  if (buf.length <= 44)
    return { pcm16Base64: "", sampleRate: 16000, samples: 0 };
  const sampleRate = buf.readUInt32LE(24) || 16000;
  const data = buf.subarray(44);
  return {
    pcm16Base64: data.toString("base64"),
    sampleRate,
    samples: Math.floor(data.length / 2),
  };
}

function wavToFloat32(wavDataUrl) {
  const { pcm16Base64, sampleRate, samples: count } = wavToPcm16(wavDataUrl);
  if (!count) return { samples: new Float32Array(0), sampleRate };
  const buf = Buffer.from(pcm16Base64, "base64");
  const samples = new Float32Array(count);
  for (let i = 0; i < count; i++) samples[i] = buf.readInt16LE(i * 2) / 32768;
  return { samples, sampleRate };
}

class ParakeetServer {
  constructor(
    getModelDir,
    {
      numThreads = 4,
      idleMs = 5 * 60 * 1000,
      workerPath = path.join(__dirname, "parakeet-worker.js"),
      forkFn,
    } = {},
  ) {
    this.getModelDir =
      typeof getModelDir === "function" ? getModelDir : () => getModelDir;
    this.numThreads = numThreads;
    this.idleMs = idleMs;
    this.workerPath = workerPath;
    this.forkFn = forkFn;
    this.worker = null;
    this.ready = false;
    this.starting = null;
    this.closed = false;
    this.nextId = 1;
    this.activeSessionId = 0;
    this.activeDecode = null;
    this.pendingPreview = null;
    this.finalQueue = [];
    this.idleTimer = null;
  }

  _scheduleIdle() {
    clearTimeout(this.idleTimer);
    if (!this.idleMs || this.idleMs <= 0) return;
    this.idleTimer = setTimeout(() => {
      if (!this.activeDecode && !this.pendingPreview && !this.finalQueue.length)
        this.unload();
    }, this.idleMs);
    this.idleTimer.unref?.();
  }

  _spawnWorker() {
    if (this.forkFn) return this.forkFn(this.workerPath);
    if (utilityProcess?.fork) {
      return utilityProcess.fork(this.workerPath, [], {
        serviceName: "DeskAlly Speech",
      });
    }
    return childProcess.fork(this.workerPath, [], {
      stdio: ["ignore", "ignore", "ignore", "ipc"],
    });
  }

  _post(msg) {
    if (!this.worker) return;
    if (typeof this.worker.postMessage === "function")
      this.worker.postMessage(msg);
    else if (typeof this.worker.send === "function") this.worker.send(msg);
  }

  _onWorkerMessage(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "ready") {
      this._initResolve?.();
      this._initResolve = this._initReject = null;
      return;
    }
    if (msg.type === "error") {
      this._initReject?.(Error(msg.message || "Parakeet failed to start."));
      this._initResolve = this._initReject = null;
      return;
    }
    if (msg.type === "result" || msg.type === "decodeError") {
      const current = this.activeDecode;
      if (!current || current.id !== msg.id) return;
      this.activeDecode = null;
      if (msg.type === "decodeError") {
        current.reject(Error(msg.message || "Parakeet decoding failed."));
      } else {
        const stale =
          current.sessionId !== undefined &&
          current.sessionId !== this.activeSessionId;
        current.resolve(stale ? "" : msg.text);
      }
      this._pump();
    }
  }

  _handleWorkerExit(reason) {
    this.ready = false;
    this.worker = null;
    const err = Error(reason || "Parakeet worker exited unexpectedly.");
    if (this._initReject) {
      this._initReject(err);
      this._initResolve = this._initReject = null;
    }
    if (this.activeDecode) {
      this.activeDecode.reject(err);
      this.activeDecode = null;
    }
    if (this.pendingPreview) {
      this.pendingPreview.resolve("");
      this.pendingPreview = null;
    }
    while (this.finalQueue.length) {
      this.finalQueue.shift().reject(err);
    }
  }

  async start() {
    if (this.closed) throw Error("DeskAlly is closing.");
    if (this.ready && this.worker) return;
    this.starting ??= this._launch().finally(() => (this.starting = null));
    return this.starting;
  }

  async _launch() {
    const modelDir = this.getModelDir();
    const worker = this._spawnWorker();
    this.worker = worker;
    const initDone = new Promise((resolve, reject) => {
      this._initResolve = resolve;
      this._initReject = reject;
    });
    if (typeof worker.on === "function") {
      worker.on("message", (msg) => this._onWorkerMessage(msg));
      worker.on("exit", (code) =>
        this._handleWorkerExit("Parakeet worker exited with code " + code),
      );
    }
    this._post({ type: "init", modelDir, numThreads: this.numThreads });
    await initDone;
    this.ready = true;
    this._scheduleIdle();
  }

  cancelSession(sessionId) {
    if (sessionId === undefined || sessionId === this.activeSessionId) {
      this.activeSessionId++;
    }
    if (this.pendingPreview) {
      this.pendingPreview.resolve("");
      this.pendingPreview = null;
    }
    const kept = [];
    for (const item of this.finalQueue) {
      if (
        item.sessionId !== undefined &&
        item.sessionId !== this.activeSessionId
      )
        item.resolve("");
      else kept.push(item);
    }
    this.finalQueue = kept;
  }

  _pump() {
    if (this.activeDecode || !this.worker || !this.ready) return;
    // Always prioritize finalized transcripts over rolling previews.
    const next = this.finalQueue.shift() || this.pendingPreview;
    if (!next) return this._scheduleIdle();
    if (next === this.pendingPreview) this.pendingPreview = null;
    if (next.signal?.aborted) {
      next.resolve("");
      return this._pump();
    }
    this.activeDecode = next;
    this._post({
      type: "decode",
      id: next.id,
      sessionId: next.sessionId,
      pcm16Base64: next.pcm16Base64,
      sampleRate: next.sampleRate,
    });
  }

  async transcribe(
    wavDataUrl,
    signal,
    { sessionId = this.activeSessionId, isPartial = false } = {},
  ) {
    signal?.throwIfAborted?.();
    await this.start();
    signal?.throwIfAborted?.();
    clearTimeout(this.idleTimer);
    if (sessionId > this.activeSessionId) this.activeSessionId = sessionId;
    const { pcm16Base64, sampleRate, samples } = wavToPcm16(wavDataUrl);
    if (samples < 160) return "";
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const task = {
        id,
        sessionId,
        pcm16Base64,
        sampleRate,
        signal,
        resolve,
        reject,
      };
      if (isPartial) {
        // Bounded rolling preview: replace any superseded pending preview.
        if (this.pendingPreview) this.pendingPreview.resolve("");
        this.pendingPreview = task;
      } else {
        // Final decode always supersedes any queued preview.
        if (this.pendingPreview) {
          this.pendingPreview.resolve("");
          this.pendingPreview = null;
        }
        this.finalQueue.push(task);
      }
      this._pump();
    });
  }

  unload() {
    clearTimeout(this.idleTimer);
    const worker = this.worker;
    this.ready = false;
    this.worker = null;
    if (!worker) return;
    try {
      this._post({ type: "unload" });
    } catch {}
    try {
      worker.kill?.();
    } catch {}
  }

  close() {
    this.closed = true;
    this.cancelSession();
    this.unload();
  }
}

module.exports = { ParakeetServer, wavToFloat32 };
