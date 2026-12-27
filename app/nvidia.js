const { WhisperGateway } = require("./vercel");
const { validModel } = require("./providers");
const { mergeModelCatalog } = require("./provider-catalog");

const base = "https://integrate.api.nvidia.com/v1";

const likelyVision = (id) =>
  /vl|vision|nemotron.*vl|llava|pixtral|phi.*vision|llama-?3\.2.*vision|llama-?4/i.test(
    id,
  );
const nonChat = (id) =>
  /embed|rerank|bge|e5|guard|safety|tts|whisper|asr|riva|nvclip/i.test(id);

async function nvidiaModels(key, request = fetch, overrides = {}) {
  if (!key) return [];
  const root = overrides?.nvidia?.baseUrl || base;
  const response = await request(root + "/models", {
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) throw Error("NVIDIA NIM model list unavailable.");
  const { data } = await response.json();
  const remote = (Array.isArray(data) ? data : [])
    .filter((m) => validModel("nvidia", m?.id) && !nonChat(m.id))
    .map(({ id }) => ({ id }))
    .sort(
      (a, b) =>
        Number(likelyVision(b.id)) - Number(likelyVision(a.id)) ||
        a.id.localeCompare(b.id),
    );
  return mergeModelCatalog(remote, overrides?.nvidia?.models);
}

class Nvidia extends WhisperGateway {
  static probe = true;
  static stream = true;
  static label = "NVIDIA NIM";
  static endpoint = base + "/chat/completions";
}

module.exports = { Nvidia, nvidiaModels, base };
