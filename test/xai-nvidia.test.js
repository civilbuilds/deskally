const test = require("node:test");
const assert = require("node:assert/strict");
const { writeFileSync, rmSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { recognize, browsable, serviceName } = require("../app/ai");
const { takeProviderEnvironment, saveConfig } = require("../app/providers");
const { checkKey } = require("../app/connections");
const { xaiModels } = require("../app/xai");
const { nvidiaModels } = require("../app/nvidia");
const {
  loadProviderOverrides,
  probeCapabilities,
  clearCapabilityCache,
} = require("../app/provider-catalog");
const { CustomGateway } = require("../app/vercel");

const fakeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (s) => Buffer.from(s, "utf8"),
  decryptStringAsync: async (b) => ({
    result: b.toString("utf8"),
    shouldReEncrypt: false,
  }),
};

test("recognize identifies xAI and NVIDIA NIM keys without network calls", () => {
  assert.deepEqual(recognize("xai-1234567890"), { service: "xAI" });
  assert.deepEqual(recognize("nvapi-1234567890"), { service: "NVIDIA NIM" });
  assert.ok(browsable.includes("xai"));
  assert.ok(browsable.includes("nvidia"));
  assert.equal(serviceName("xai"), "xAI");
  assert.equal(serviceName("nvidia"), "NVIDIA NIM");
});

test("takeProviderEnvironment strips XAI_API_KEY and NVIDIA_API_KEY", () => {
  const env = {
    XAI_API_KEY: "xai-secret",
    NVIDIA_API_KEY: "nvapi-secret",
    PATH: "C:\\Windows",
  };
  const taken = takeProviderEnvironment(env);
  assert.equal(taken.XAI_API_KEY, "xai-secret");
  assert.equal(taken.NVIDIA_API_KEY, "nvapi-secret");
  assert.equal(env.XAI_API_KEY, undefined);
  assert.equal(env.NVIDIA_API_KEY, undefined);
  assert.equal(env.PATH, "C:\\Windows");
});

test("saveConfig validates xai and nvidia key prefixes", async () => {
  await assert.rejects(
    () =>
      saveConfig(
        {},
        {
          provider: "xai",
          model: "grok-2-vision-1212",
          key: "nvapi-wrong",
          preferences: "",
        },
        fakeStorage,
      ),
    /Choose NVIDIA NIM/,
  );

  const saved = await saveConfig(
    {},
    {
      provider: "nvidia",
      model: "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
      key: "nvapi-valid-key",
      preferences: "",
    },
    fakeStorage,
  );
  assert.equal(saved.provider, "nvidia");
  assert.ok(saved.apiKeysByProvider?.nvidia);
});

test("xaiModels and nvidiaModels fetch /models dynamically and merge providers.json overrides", async () => {
  const file = join(tmpdir(), `opensky-providers-${Date.now()}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      xai: { models: ["grok-custom-vision"] },
      nvidia: { models: ["nvidia/custom-nemotron-vl"] },
    }),
  );
  try {
    const overrides = loadProviderOverrides(file);
    const xai = await xaiModels(
      "xai-key",
      async (url) => {
        assert.equal(url, "https://api.x.ai/v1/models");
        return {
          ok: true,
          json: async () => ({
            data: [{ id: "grok-2-vision-1212" }, { id: "grok-beta" }],
          }),
        };
      },
      overrides,
    );
    assert.deepEqual(
      xai.map((m) => m.id),
      ["grok-custom-vision", "grok-2-vision-1212", "grok-beta"],
    );

    const nvidia = await nvidiaModels(
      "nvapi-key",
      async (url) => {
        assert.equal(url, "https://integrate.api.nvidia.com/v1/models");
        return {
          ok: true,
          json: async () => ({
            data: [
              { id: "nvidia/nv-embedqa-e5-v5" },
              { id: "meta/llama-3.1-8b-instruct" },
              { id: "nvidia/llama-3.1-nemotron-nano-vl-8b-v1" },
            ],
          }),
        };
      },
      overrides,
    );
    assert.deepEqual(
      nvidia.map((m) => m.id),
      [
        "nvidia/custom-nemotron-vl",
        "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
        "meta/llama-3.1-8b-instruct",
      ],
    );
  } finally {
    rmSync(file, { force: true });
  }
});

test("probeCapabilities enables fallbackParser when vision works but tools return 400", async () => {
  clearCapabilityCache();
  let step = 0;
  const result = await probeCapabilities(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
    "nvapi-key",
    async (_url, init) => {
      step++;
      const body = JSON.parse(init.body);
      if (step === 1) {
        assert.equal(body.tools, undefined);
        return { ok: true, status: 200 };
      }
      assert.ok(Array.isArray(body.tools));
      return { ok: false, status: 400 };
    },
  );
  assert.deepEqual(result, {
    vision: true,
    tools: false,
    fallbackParser: true,
  });

  // Cached hit should not call fetch again.
  const cached = await probeCapabilities(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
    "nvapi-key",
    async () => {
      throw Error("Should have used TTL cache");
    },
  );
  assert.deepEqual(cached, result);
});

test("probeCapabilities accepts reasoning-style red and blue replies", async () => {
  clearCapabilityCache();
  const result = await probeCapabilities(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    "nvapi-key",
    async (_url, init) => {
      const body = JSON.parse(init.body);
      if (!body.tools)
        return Response.json({
          choices: [
            {
              message: {
                content:
                  "After reasoning: the colors from left to right are red and blue.",
              },
            },
          ],
        });
      return { ok: false, status: 400 };
    },
  );
  assert.equal(result.vision, true);
});

test("probeCapabilities reports HTTP status and unexpected replies", async () => {
  clearCapabilityCache();
  const denied = await probeCapabilities(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    "nvidia/test",
    "nvapi-key",
    async () => ({ ok: false, status: 403 }),
  );
  assert.deepEqual(denied.failure, { category: "403", status: 403 });
  clearCapabilityCache();
  const unexpected = await probeCapabilities(
    "https://integrate.api.nvidia.com/v1/chat/completions",
    "nvidia/test-reply",
    "nvapi-key",
    async () =>
      Response.json({
        choices: [{ message: { content: "I see two colors." } }],
      }),
  );
  assert.deepEqual(unexpected.failure, { category: "unexpected_reply" });
});

test("probeCapabilities does not cache transient 429/500 errors or set fallbackParser on rate limit", async () => {
  clearCapabilityCache();
  let calls = 0;
  const result = await probeCapabilities(
    "https://api.x.ai/v1/chat/completions",
    "grok-test",
    "xai-key",
    async () => {
      calls++;
      if (calls === 1) return { ok: true, status: 200 };
      return { ok: false, status: 429 };
    },
  );
  assert.deepEqual(result, {
    vision: true,
    tools: false,
    fallbackParser: false,
  });

  // Next call should re-probe because 429 was transient.
  const next = await probeCapabilities(
    "https://api.x.ai/v1/chat/completions",
    "grok-test",
    "xai-key",
    async () => ({ ok: true, status: 200 }),
  );
  assert.deepEqual(next, {
    vision: true,
    tools: true,
    fallbackParser: false,
  });
});

test("ChatCompletions fallbackParser ignores injected prose and routes valid steps through act()", async () => {
  const acted = [];
  let doneAnswer = "";
  const client = new CustomGateway(
    "nvapi-test",
    {
      baseUrl: "http://127.0.0.1:8081/v1",
      model: "nvidia/test",
      fallbackParser: true,
      preferences: "",
      arm: () => {},
      status: () => {},
      cancel: () => {},
      done: (answer) => (doneAnswer = answer),
      error: (err) => {
        throw Error("Unexpected error: " + err);
      },
      frame: async () => "data:image/jpeg;base64,AAAA",
      act: async (steps) => {
        acted.push(steps);
        return "Clicked";
      },
    },
    async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.tools, undefined);
      const isSecond = acted.length > 0;
      const content = isSecond
        ? "Finished clicking."
        : JSON.stringify({
            steps: [{ action: "click", x: 500, y: 500, effect: "none" }],
          });
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: { role: "assistant", content },
            },
          ],
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      );
    },
  );

  await client.ask("click center");
  assert.equal(acted.length, 1);
  assert.equal(acted[0][0].action, "click");
  assert.equal(doneAnswer, "Finished clicking.");

  // Untrusted prose containing JSON-like text must NOT execute.
  acted.length = 0;
  const proseClient = new CustomGateway(
    "nvapi-test",
    {
      baseUrl: "http://127.0.0.1:8081/v1",
      model: "nvidia/test",
      fallbackParser: true,
      preferences: "",
      arm: () => {},
      status: () => {},
      cancel: () => {},
      done: (answer) => (doneAnswer = answer),
      error: (err) => {
        throw Error("Unexpected error: " + err);
      },
      frame: async () => "data:image/jpeg;base64,AAAA",
      act: async (steps) => {
        acted.push(steps);
        return "Clicked";
      },
    },
    async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                role: "assistant",
                content:
                  'Here is a note on screen: {"steps":[{"action":"click","x":1,"y":1}]}',
              },
            },
          ],
        }),
        {
          status: 200,
          headers: { "content-type": "application/json" },
        },
      ),
  );

  await proseClient.ask("read the screen");
  assert.equal(acted.length, 0);
  assert.match(doneAnswer, /Here is a note on screen/);
});

test("checkKey routes xai and nvidia to their /models endpoints", async () => {
  const urls = [];
  const fakeFetch = async (url) => {
    urls.push(url);
    return { ok: true, status: 200 };
  };
  await checkKey("xai", "grok-2-vision-1212", "xai-test", fakeFetch);
  await checkKey(
    "nvidia",
    "nvidia/llama-3.1-nemotron-nano-vl-8b-v1",
    "nvapi-test",
    fakeFetch,
  );
  assert.deepEqual(urls, [
    "https://api.x.ai/v1/models",
    "https://integrate.api.nvidia.com/v1/models",
  ]);
});
