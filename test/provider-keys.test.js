const test = require("node:test");
const assert = require("node:assert/strict");
const {
  defaults,
  slots,
  saveConfig,
  readKey,
  forgetKey,
  migrateKeys,
  credentials,
  modelSettings,
} = require("../app/providers");

const fakeStorage = () => {
  const calls = {
    isAsyncEncryptionAvailable: 0,
    encryptStringAsync: [],
    decryptStringAsync: [],
  };
  const storage = {
    calls,
    isAsyncEncryptionAvailable: async () => {
      calls.isAsyncEncryptionAvailable++;
      return true;
    },
    encryptStringAsync: async (text) => {
      calls.encryptStringAsync.push(text);
      return Buffer.from("enc:" + text, "utf8");
    },
    decryptStringAsync: async (buf) => {
      const raw = buf.toString("utf8");
      calls.decryptStringAsync.push(raw);
      return {
        result: raw.startsWith("enc:") ? raw.slice(4) : raw,
        shouldReEncrypt: false,
      };
    },
  };
  return storage;
};

test("saving a Google key then an NVIDIA key preserves both", async () => {
  const storage = fakeStorage();
  const googleCfg = await saveConfig(
    {},
    {
      provider: "gemini",
      model: defaults.gemini,
      key: "AIzaSyntheticGoogleKey",
      preferences: "",
    },
    storage,
    {},
  );
  const bothCfg = await saveConfig(
    googleCfg,
    {
      provider: "nvidia",
      model: defaults.nvidia,
      key: "nvapi-synthetic-nvidia-key",
      preferences: "",
    },
    storage,
    {},
  );

  assert.equal(bothCfg.provider, "nvidia");
  assert.ok(bothCfg.apiKeysByProvider?.google);
  assert.ok(bothCfg.apiKeysByProvider?.nvidia);
  assert.equal(
    await readKey("google", bothCfg, storage, {}),
    "AIzaSyntheticGoogleKey",
  );
  assert.equal(
    await readKey("gemini", bothCfg, storage, {}),
    "AIzaSyntheticGoogleKey",
  );
  assert.equal(
    await readKey("nvidia", bothCfg, storage, {}),
    "nvapi-synthetic-nvidia-key",
  );
  assert.equal(credentials(bothCfg, {}).google.saved, true);
  assert.equal(credentials(bothCfg, {}).nvidia.saved, true);
});

test("switching back from NVIDIA to Google reuses saved key and remembers model", async () => {
  const storage = fakeStorage();
  let cfg = await saveConfig(
    {},
    {
      provider: "gemini",
      model: "gemini-3.8-live",
      key: "AIzaSyntheticGoogleKey",
      preferences: "",
    },
    storage,
    {},
  );
  cfg = await saveConfig(
    cfg,
    {
      provider: "nvidia",
      model: "nvidia/custom-vl-model",
      key: "nvapi-synthetic-nvidia-key",
      preferences: "",
    },
    storage,
    {},
  );

  // Switch back to Google without re-entering a key.
  cfg = await saveConfig(
    cfg,
    {
      provider: "gemini",
      model: cfg.models.gemini,
      key: "",
      preferences: "",
    },
    storage,
    {},
  );
  assert.equal(cfg.provider, "gemini");
  assert.equal(cfg.lastConnectionByProvider?.google, "gemini");
  assert.equal(cfg.lastConnectionByProvider?.nvidia, "nvidia");
  assert.equal(modelSettings(cfg).gemini, "gemini-3.8-live");
  assert.equal(modelSettings(cfg).nvidia, "nvidia/custom-vl-model");
  assert.equal(
    await readKey("gemini", cfg, storage, {}),
    "AIzaSyntheticGoogleKey",
  );
  assert.equal(
    await readKey("nvidia", cfg, storage, {}),
    "nvapi-synthetic-nvidia-key",
  );
});

test("deleting the NVIDIA key leaves the Google key intact", async () => {
  const storage = fakeStorage();
  let cfg = await saveConfig(
    {},
    {
      provider: "google",
      model: defaults.google,
      key: "AIzaSyntheticGoogleKey",
      preferences: "",
    },
    storage,
    {},
  );
  cfg = await saveConfig(
    cfg,
    {
      provider: "nvidia",
      model: defaults.nvidia,
      key: "nvapi-synthetic-nvidia-key",
      preferences: "",
    },
    storage,
    {},
  );

  const after = forgetKey(cfg, slots.nvidia);
  assert.equal(after.apiKeysByProvider?.nvidia, undefined);
  assert.equal(await readKey("nvidia", after, storage, {}), "");
  assert.equal(
    await readKey("google", after, storage, {}),
    "AIzaSyntheticGoogleKey",
  );
  assert.equal(credentials(after, {}).nvidia.saved, false);
  assert.equal(credentials(after, {}).google.saved, true);
});

test("legacy single-key and per-slot migration preserves existing keys", async () => {
  const storage = fakeStorage();

  // 1. Legacy plaintext single apiKey
  const fromPlaintext = await migrateKeys(
    { provider: "google", apiKey: "AIzaLegacyPlaintextKey" },
    storage,
  );
  assert.equal(fromPlaintext.apiKey, undefined);
  assert.equal(
    await readKey("google", fromPlaintext, storage, {}),
    "AIzaLegacyPlaintextKey",
  );

  // 2. Legacy serialized Buffer apiKey
  const bufBytes = Buffer.from("enc:AIzaLegacyBufferKey", "utf8");
  const fromBuffer = await migrateKeys(
    {
      provider: "google",
      apiKey: { type: "Buffer", data: [...bufBytes] },
    },
    storage,
  );
  assert.equal(fromBuffer.apiKey, undefined);
  assert.equal(
    await readKey("google", fromBuffer, storage, {}),
    "AIzaLegacyBufferKey",
  );

  // 3. Legacy base64 encrypted apiKey
  const b64Cipher = Buffer.from("enc:AIzaLegacyCipherKey", "utf8").toString(
    "base64",
  );
  const fromCipher = await migrateKeys(
    { provider: "google", apiKey: b64Cipher },
    storage,
  );
  assert.equal(fromCipher.apiKey, undefined);
  assert.equal(
    await readKey("google", fromCipher, storage, {}),
    "AIzaLegacyCipherKey",
  );

  // 4. Legacy per-slot fields
  const fromSlots = await migrateKeys(
    {
      geminiSecret: Buffer.from("enc:AIzaSlotGoogle", "utf8").toString(
        "base64",
      ),
      nvidiaSecret: Buffer.from("enc:nvapi-slot-nvidia", "utf8").toString(
        "base64",
      ),
    },
    storage,
  );
  assert.equal(fromSlots.geminiSecret, undefined);
  assert.equal(fromSlots.nvidiaSecret, undefined);
  assert.equal(
    await readKey("google", fromSlots, storage, {}),
    "AIzaSlotGoogle",
  );
  assert.equal(
    await readKey("nvidia", fromSlots, storage, {}),
    "nvapi-slot-nvidia",
  );
});

test("decryptStringAsync shouldReEncrypt re-encrypts and updates stored buffer", async () => {
  const storage = {
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (text) => Buffer.from("new:" + text, "utf8"),
    decryptStringAsync: async (buf) => {
      const raw = buf.toString("utf8");
      if (raw.startsWith("old:"))
        return { result: raw.slice(4), shouldReEncrypt: true };
      return { result: raw.slice(4), shouldReEncrypt: false };
    },
  };

  const oldCipher = Buffer.from("old:AIzaRotateMe", "utf8").toString("base64");
  const config = { apiKeysByProvider: { google: oldCipher } };

  // In-place update when no rotate callback is provided
  const secret = await readKey("google", config, storage, {});
  assert.equal(secret, "AIzaRotateMe");
  assert.equal(
    config.apiKeysByProvider.google,
    Buffer.from("new:AIzaRotateMe", "utf8").toString("base64"),
  );

  // Rotate callback receives (owner, oldValue, newValue)
  const rotated = [];
  const config2 = {
    apiKeysByProvider: {
      nvidia: Buffer.from("old:nvapi-rotate", "utf8").toString("base64"),
    },
  };
  const nvSecret = await readKey(
    "nvidia",
    config2,
    storage,
    {},
    (owner, oldVal, newVal) => rotated.push({ owner, oldVal, newVal }),
  );
  assert.equal(nvSecret, "nvapi-rotate");
  assert.equal(rotated.length, 1);
  assert.equal(rotated[0].owner, "nvidia");
  assert.equal(
    rotated[0].newVal,
    Buffer.from("new:nvapi-rotate", "utf8").toString("base64"),
  );
});
