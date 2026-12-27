const { WhisperGateway } = require("./vercel");
const { validModel } = require("./providers");
const { mergeModelCatalog } = require("./provider-catalog");

const base = "https://api.x.ai/v1";

async function xaiModels(key, request = fetch, overrides = {}) {
  if (!key) return [];
  const root = overrides?.xai?.baseUrl || base;
  const response = await request(root + "/models", {
    headers: { Authorization: "Bearer " + key },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) throw Error("xAI model list unavailable.");
  const { data } = await response.json();
  const remote = (Array.isArray(data) ? data : [])
    .filter((m) => validModel("xai", m?.id))
    .map(({ id }) => ({ id }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return mergeModelCatalog(remote, overrides?.xai?.models);
}

class Xai extends WhisperGateway {
  static probe = true;
  static stream = true;
  static label = "xAI";
  static endpoint = base + "/chat/completions";
}

module.exports = { Xai, xaiModels, base };
