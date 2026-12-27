const path = require("node:path");

const isUtility = typeof process.parentPort?.on === "function";

function send(msg) {
  if (isUtility) process.parentPort.postMessage(msg);
  else if (typeof process.send === "function") process.send(msg);
}

function onMessage(handler) {
  if (isUtility)
    process.parentPort.on("message", (event) => handler(event.data));
  else process.on("message", handler);
}

let recognizer = null;
let sherpa = null;
let loadedDir = "";

function toFloat32(msg) {
  if (typeof msg.pcm16Base64 === "string" && msg.pcm16Base64) {
    const buf = Buffer.from(msg.pcm16Base64, "base64");
    const count = Math.floor(buf.length / 2);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i++) out[i] = buf.readInt16LE(i * 2) / 32768;
    return out;
  }
  const samples = msg.samples;
  if (samples instanceof Float32Array) return samples;
  if (ArrayBuffer.isView(samples)) {
    return new Float32Array(
      samples.buffer,
      samples.byteOffset,
      Math.floor(samples.byteLength / 4),
    );
  }
  if (Array.isArray(samples)) return Float32Array.from(samples);
  return new Float32Array(0);
}

onMessage((msg) => {
  if (!msg || typeof msg !== "object") return;
  if (msg.type === "init") {
    try {
      const dir = String(msg.modelDir || "");
      const numThreads =
        Number(msg.numThreads) > 0 ? Number(msg.numThreads) : 4;
      if (recognizer && loadedDir === dir) {
        return send({ type: "ready" });
      }
      sherpa ??= require("sherpa-onnx-node");
      recognizer = new sherpa.OfflineRecognizer({
        featConfig: { sampleRate: 16000, featureDim: 128 },
        modelConfig: {
          transducer: {
            encoder: path.join(dir, "encoder.int8.onnx"),
            decoder: path.join(dir, "decoder.int8.onnx"),
            joiner: path.join(dir, "joiner.int8.onnx"),
          },
          tokens: path.join(dir, "tokens.txt"),
          modelType: "nemo_transducer",
          numThreads,
          provider: "cpu",
          debug: 0,
        },
      });
      loadedDir = dir;
      send({ type: "ready" });
    } catch (error) {
      send({ type: "error", message: error?.message || String(error) });
    }
    return;
  }

  if (msg.type === "unload") {
    recognizer = null;
    loadedDir = "";
    send({ type: "unloaded" });
    return;
  }

  if (msg.type === "decode") {
    const { id, sessionId, sampleRate = 16000 } = msg;
    try {
      if (!recognizer) throw Error("Parakeet model is not loaded.");
      const samples = toFloat32(msg);
      if (samples.length < 160) {
        return send({ type: "result", id, sessionId, text: "", decodeMs: 0 });
      }
      const t0 = performance.now();
      const stream = recognizer.createStream();
      stream.acceptWaveform({ samples, sampleRate });
      recognizer.decode(stream);
      const result = recognizer.getResult(stream);
      const decodeMs = performance.now() - t0;
      const text = String(result?.text || "")
        .replace(/\s+/g, " ")
        .trim();
      send({ type: "result", id, sessionId, text, decodeMs });
    } catch (error) {
      send({
        type: "decodeError",
        id,
        sessionId,
        message: error?.message || String(error),
      });
    }
  }
});
