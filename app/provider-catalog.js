const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { normalizeBaseUrl } = require("./gateway-url");

// Red on the left, blue on the right (same test image as connections.js).
const probePicture =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAIAAAAt/+nTAAAAO0lEQVR42u3PMQ0AAAgDMKRMCv5VIAUNHHxNaqA1yav0vCoBAQEBAQEBAQEBAQEBAQEBAQEBAQEBgasFzfqAiJsnL68AAAAASUVORK5CYII=";

function loadProviderOverrides(
  filePath = process.env.OPENSKY_PROVIDERS_FILE ||
    join(process.cwd(), "providers.json"),
) {
  if (!filePath) return {};
  let raw;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    const out = {};
    for (const [provider, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const item = {};
      if (Array.isArray(entry.models)) {
        item.models = entry.models
          .filter((m) => typeof m === "string" && m.trim())
          .map((m) => m.trim());
      }
      if (typeof entry.defaultModel === "string" && entry.defaultModel.trim()) {
        item.defaultModel = entry.defaultModel.trim();
      }
      if (typeof entry.baseUrl === "string" && entry.baseUrl.trim()) {
        try {
          item.baseUrl = normalizeBaseUrl(entry.baseUrl);
        } catch {
          // Ignore invalid override baseUrl rather than crashing startup.
        }
      }
      out[provider] = item;
    }
    return out;
  } catch {
    return {};
  }
}

function mergeModelCatalog(remoteModels = [], overrideModels = []) {
  const seen = new Set();
  const merged = [];
  for (const id of overrideModels) {
    if (typeof id === "string" && id && !seen.has(id)) {
      seen.add(id);
      merged.push({ id, override: true });
    }
  }
  for (const entry of remoteModels) {
    const id = typeof entry === "string" ? entry : entry?.id;
    if (typeof id === "string" && id && !seen.has(id)) {
      seen.add(id);
      merged.push(typeof entry === "string" ? { id } : entry);
    }
  }
  return merged;
}

const capabilityCache = new Map();
const defaultCapabilityTtlMs = 10 * 60 * 1000;

function clearCapabilityCache() {
  capabilityCache.clear();
}

function invalidateCapability(endpoint, model) {
  capabilityCache.delete(`${endpoint}|${model}`);
}

async function probeCapabilities(
  endpoint,
  model,
  key,
  request = fetch,
  { ttlMs = defaultCapabilityTtlMs, now = () => Date.now() } = {},
) {
  const cacheKey = `${endpoint}|${model}`;
  const cached = capabilityCache.get(cacheKey);
  if (cached && now() < cached.expiresAt) {
    return cached.value;
  }

  const post = (body) =>
    request(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        ...(key ? { Authorization: "Bearer " + key } : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

  let vision = false;
  let visionTransient = false;
  let visionFailure;
  try {
    const res = await post({
      model,
      max_tokens: 16,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Name the two colors from left to right. Return only the two English color names separated by a comma.",
            },
            { type: "image_url", image_url: { url: probePicture } },
          ],
        },
      ],
    });
    vision = res.ok;
    if (!res.ok) {
      visionFailure = {
        category: String(res.status || "http_error"),
        status: res.status || 0,
      };
    }
    if (vision && typeof res.json === "function") {
      const answer = (await res.json())?.choices?.[0]?.message?.content;
      const words =
        typeof answer === "string"
          ? answer.toLowerCase().match(/\b(?:red|blue)\b/g) || []
          : [];
      vision =
        words.includes("red") &&
        words.includes("blue") &&
        words.indexOf("red") < words.indexOf("blue");
      if (!vision) visionFailure = { category: "unexpected_reply" };
    }
    if (
      (!res.ok && [401, 403, 429].includes(res.status)) ||
      res.status >= 500
    ) {
      visionTransient = true;
    }
    res.body?.cancel?.().catch(() => {});
  } catch (error) {
    vision = false;
    visionTransient = true;
    visionFailure = {
      category:
        error?.name === "TimeoutError" || error?.name === "AbortError"
          ? "timeout"
          : "network_error",
    };
  }

  if (!vision) {
    const result = {
      vision: false,
      tools: false,
      fallbackParser: false,
      failure: visionFailure || { category: "unexpected_reply" },
    };
    if (!visionTransient && ttlMs > 0) {
      capabilityCache.set(cacheKey, {
        value: result,
        expiresAt: now() + ttlMs,
      });
    }
    return result;
  }

  let tools = false;
  let toolsUnsupported = false;
  let toolsTransient = false;
  try {
    const res = await post({
      model,
      max_tokens: 128,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Call desktop with an empty steps array. This is a capability check.",
            },
            { type: "image_url", image_url: { url: probePicture } },
          ],
        },
      ],
      tools: [
        {
          type: "function",
          function: {
            name: "desktop",
            description: "Inspect or act on the desktop.",
            parameters: {
              type: "object",
              properties: {
                steps: {
                  type: "array",
                  items: { type: "object" },
                },
              },
              required: ["steps"],
            },
          },
        },
      ],
      tool_choice: "required",
    });
    tools = res.ok;
    if (tools && typeof res.json === "function") {
      const calls = (await res.json())?.choices?.[0]?.message?.tool_calls;
      const call = calls?.[0]?.function;
      let args;
      try {
        args = JSON.parse(call?.arguments);
      } catch {}
      tools =
        calls?.length === 1 &&
        call?.name === "desktop" &&
        Array.isArray(args?.steps) &&
        args.steps.length === 0;
      toolsUnsupported = !tools;
    }
    if (res.status === 400 || res.status === 422) {
      toolsUnsupported = true;
    } else if (!res.ok) {
      toolsTransient = true;
    }
    res.body?.cancel?.().catch(() => {});
  } catch {
    tools = false;
    toolsTransient = true;
  }

  const result = {
    vision: true,
    tools,
    fallbackParser: toolsUnsupported,
  };
  if (!toolsTransient && ttlMs > 0) {
    capabilityCache.set(cacheKey, { value: result, expiresAt: now() + ttlMs });
  }
  return result;
}

module.exports = {
  loadProviderOverrides,
  mergeModelCatalog,
  probeCapabilities,
  clearCapabilityCache,
  invalidateCapability,
};
