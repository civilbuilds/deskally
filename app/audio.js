class PCM extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const targetRate =
      Number(options?.processorOptions?.targetRate) || sampleRate;
    this.targetRate = targetRate;
    this.ratio = sampleRate / targetRate;
    this.pos = 0;
    this.prev = 0;
    this.lp = 0;
    // Single-pole low-pass filter coefficient for anti-aliasing when downsampling.
    const cutoff = Math.min(targetRate * 0.42, sampleRate * 0.45);
    this.alpha =
      this.ratio > 1 ? 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate) : 1;
    // Send 20 ms blocks at the target sample rate (e.g. 16 kHz = 320 samples).
    this.chunk = new Int16Array(Math.round(targetRate / 50));
    this.offset = 0;
  }
  _push(sample) {
    const clamped = Math.max(-1, Math.min(1, sample));
    this.chunk[this.offset++] =
      clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    if (this.offset === this.chunk.length) {
      this.port.postMessage(this.chunk.buffer.slice(0));
      this.offset = 0;
    }
  }
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel || !channel.length) return true;
    if (this.ratio === 1) {
      for (let i = 0; i < channel.length; i++) this._push(channel[i]);
      return true;
    }
    // Apply anti-aliasing low-pass filter then linearly resample to targetRate.
    const filtered = new Float32Array(channel.length);
    let lp = this.lp;
    const alpha = this.alpha;
    for (let i = 0; i < channel.length; i++) {
      lp += alpha * (channel[i] - lp);
      filtered[i] = lp;
    }
    this.lp = lp;
    while (this.pos < filtered.length) {
      const idx = Math.floor(this.pos);
      const frac = this.pos - idx;
      const a =
        idx === 0 && this.pos < 1 ? this.prev : filtered[Math.max(0, idx - 1)];
      const b = filtered[idx];
      this._push(a + (b - a) * frac);
      this.pos += this.ratio;
    }
    this.pos -= filtered.length;
    this.prev = filtered[filtered.length - 1];
    return true;
  }
}
registerProcessor("pcm", PCM);
