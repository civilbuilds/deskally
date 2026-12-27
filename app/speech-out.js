const { spawn } = require("node:child_process");
const { isDryRun } = require("./audit");

function splitSentences(text) {
  if (typeof text !== "string") return [];
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/(?<=[.!?。！？])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

class BargeInGate {
  constructor({ graceMs = 350, pushToTalk = false } = {}) {
    this.graceMs = Math.max(0, Number(graceMs) || 0);
    this.pushToTalk = Boolean(pushToTalk);
    this.speaking = false;
    this.lastStoppedAt = -Infinity;
  }

  beginSpeaking(now = performance.now()) {
    this.speaking = true;
    this.startedAt = now;
    this.quiet = this.echo = 0;
    this.armed = false;
    this.frames = [];
    this.previous = now;
  }

  // Chromium AEC handles the speaker signal. Learn residual energy during
  // startup and require a quiet gap before accepting a new speech onset.
  confirmSpeech(bytes, now = performance.now()) {
    if (!this.speaking || this.pushToTalk) return false;
    const samples = ArrayBuffer.isView(bytes)
      ? new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
      : new Int16Array(bytes);
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    const rms = Math.sqrt(energy / (samples.length || 1));
    if (now - this.previous > 100) {
      this.frames = [];
      this.quiet = 0;
      this.armed = false;
    }
    this.previous = now;
    if (now - this.startedAt < Math.max(600, this.graceMs)) {
      this.echo = Math.max(this.echo * 0.97, rms);
      return false;
    }
    if (rms < 900) {
      if (++this.quiet >= 5) this.armed = true;
    } else this.quiet = 0;
    if (!this.armed || rms < Math.max(2200, this.echo * 1.8)) {
      this.frames = [];
      return false;
    }
    // 20 ms PCM blocks. Keep the onset for the recognizer after confirmation.
    if (!this.frames.length) this.onset = now;
    this.frames.push(bytes);
    if (this.frames.length > 20) this.frames.shift();
    return this.frames.length >= 15 && now - this.onset >= 260;
  }
  endSpeaking(now = performance.now()) {
    this.speaking = false;
    this.frames = [];
    this.lastStoppedAt = now;
  }

  inGrace(now = performance.now()) {
    return !this.speaking && now - this.lastStoppedAt < this.graceMs;
  }

  shouldAcceptVad(vadActive, now = performance.now(), pttPressed = false) {
    if (this.pushToTalk) return Boolean(pttPressed);
    if (!vadActive) return false;
    if (this.speaking || this.inGrace(now)) return false;
    return true;
  }

  vadState({
    vadActive = false,
    pttPressed = false,
    now = performance.now(),
  } = {}) {
    if (this.pushToTalk) {
      return pttPressed
        ? { state: "ptt", label: "Push-to-talk active" }
        : { state: "idle", label: "Hold to talk" };
    }
    if (this.speaking) return { state: "speaking", label: "Speaking…" };
    if (this.inGrace(now)) return { state: "grace", label: "Echo guard…" };
    if (vadActive) return { state: "listening", label: "Listening…" };
    return { state: "idle", label: "Ready" };
  }
}

class SpeechOut {
  constructor({
    dryRun = isDryRun(),
    spawnProcess = spawn,
    gate = new BargeInGate(),
    onStateChange,
    onStop,
    platform = process.platform,
  } = {}) {
    this.dryRun = Boolean(dryRun);
    this.spawnProcess = spawnProcess;
    this.gate = gate;
    this.onStateChange = onStateChange;
    this.onStop = onStop;
    this.platform = platform;
    this.queue = [];
    this.activeChild = null;
    this.running = false;
    this.spokenLog = [];
    this.flushedCount = 0;
  }

  enqueue(text) {
    const chunks = splitSentences(text);
    if (!chunks.length) return;
    this.queue.push(...chunks);
    if (!this.running) this._drain();
  }

  flush(now = performance.now(), reason = "abort") {
    const wasRunning = this.running;
    this.generation = null;
    this.queue = [];
    this.flushedCount++;
    if (this.activeChild && this.activeChild.exitCode === null) {
      try {
        this.activeChild.kill();
      } catch {
        // Ignore already exited child.
      }
    }
    this.activeChild = null;
    this.running = false;
    if (!wasRunning) return;
    this.gate.endSpeaking(now);
    this.onStop?.(reason);
    this.onStateChange?.(this.gate.vadState({ now }));
  }

  async _drain() {
    const generation = (this.generation = Symbol());
    this.running = true;
    this.gate.beginSpeaking();
    this.onStateChange?.(this.gate.vadState());
    try {
      while (
        generation === this.generation &&
        this.queue.length &&
        this.running
      ) {
        const sentence = this.queue.shift();
        if (this.dryRun) {
          this.spokenLog.push(sentence);
          continue;
        }
        // PowerShell startup can take longer than the echo guard. Start the
        // clock when the synthesizer has actually opened the output device.
        this.gate.beginSpeaking(Infinity);
        await this._speakSentence(sentence);
      }
    } catch {
      if (generation === this.generation)
        this.flush(performance.now(), "error");
      return;
    } finally {
      if (generation === this.generation) {
        this.running = false;
        this.activeChild = null;
        this.gate.endSpeaking();
        this.onStateChange?.(this.gate.vadState());
        if (!this.dryRun) this.onStop?.("natural_end");
      }
    }
  }

  _speakSentence(sentence) {
    if (this.platform !== "win32") {
      this.spokenLog.push(sentence);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const child = this.spawnProcess(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; try { $s.SetOutputToDefaultAudioDevice(); [Console]::Out.WriteLine('ready'); $s.Speak($env:OPENSKY_TTS_TEXT) } finally { $s.Dispose() }",
        ],
        {
          shell: false,
          windowsHide: true,
          stdio: ["ignore", "pipe", "ignore"],
          env: {
            SystemRoot: process.env.SystemRoot || "C:\\Windows",
            WINDIR: process.env.WINDIR || "C:\\Windows",
            OPENSKY_TTS_TEXT: sentence,
          },
        },
      );
      this.activeChild = child;
      child.stdout?.once("data", () => {
        if (this.activeChild === child) this.gate.beginSpeaking();
      });
      child.once("error", reject);
      child.once("close", (code) =>
        code === 0 ? resolve() : reject(Error("Speech process failed")),
      );
    });
  }
}

module.exports = {
  splitSentences,
  BargeInGate,
  SpeechOut,
};
