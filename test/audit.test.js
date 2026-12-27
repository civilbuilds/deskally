const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isDryRun,
  isOfflineOnly,
  isLedgerEnabled,
  PrivacyLedger,
  guardFetch,
  guardDispatch,
} = require("../app/audit");

test("DRY_RUN and OFFLINE_ONLY flags parse 1 and true", () => {
  assert.equal(isDryRun({ DRY_RUN: "1" }), true);
  assert.equal(isDryRun({ DRY_RUN: "true" }), true);
  assert.equal(isDryRun({ DRY_RUN: "0" }), false);
  assert.equal(isOfflineOnly({ OFFLINE_ONLY: "1" }), true);
  assert.equal(isOfflineOnly({}), false);
  assert.equal(isLedgerEnabled({}), false);
  assert.equal(isLedgerEnabled({ OPENSKY_PRIVACY_LEDGER: "1" }), true);
});

test("PrivacyLedger stays disabled by default and hashes frames when enabled", () => {
  const disabled = new PrivacyLedger({ enabled: false });
  disabled.recordHost("https://api.x.ai/v1/models");
  disabled.recordFrameHash("data:image/png;base64,AAAA");
  assert.deepEqual(disabled.entries(), []);

  const enabled = new PrivacyLedger({ enabled: true });
  enabled.recordHost("https://api.x.ai/v1/models?token=secret", "fetch");
  enabled.recordSkippedWindow("1Password - Vault");
  const digest = enabled.recordFrameHash("data:image/png;base64,AAAA");

  const entries = enabled.entries();
  assert.equal(entries.length, 3);
  assert.equal(entries[0].host, "api.x.ai");
  assert.equal(entries[0].protocol, "https:");
  assert.equal(JSON.stringify(entries[0]).includes("secret"), false);
  assert.equal(entries[1].kind, "skipped_window");
  assert.equal(entries[1].detail, "1Password - Vault");
  assert.equal(entries[2].kind, "frame_hash");
  assert.equal(entries[2].detail, digest);
  assert.match(digest, /^[a-f0-9]{64}$/);
});

test("guardFetch blocks non-loopback hosts in OFFLINE_ONLY mode and allows localhost", async () => {
  const ledger = new PrivacyLedger({ enabled: true });
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    return { ok: true, status: 200 };
  };
  const guarded = guardFetch(fakeFetch, {
    env: { OFFLINE_ONLY: "1" },
    ledger,
  });

  await assert.rejects(
    () => guarded("https://api.x.ai/v1/models"),
    /Blocked outbound request in OFFLINE_ONLY mode: api\.x\.ai/,
  );
  assert.equal(calls.length, 0);

  const localRes = await guarded("http://127.0.0.1:11434/v1/models");
  assert.equal(localRes.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(ledger.entries().length, 2);
});

test("guardFetch normalizes IPv6/loopback aliases, blocks localhost.evil.com, and forces redirect error", async () => {
  const seen = [];
  const fakeFetch = async (url, init) => {
    seen.push({ url, redirect: init?.redirect });
    return { ok: true, status: 200 };
  };
  const guarded = guardFetch(fakeFetch, { env: { OFFLINE_ONLY: "1" } });

  await guarded("http://[::1]:8080/v1/models", { redirect: "follow" });
  await guarded("http://127.0.0.2:11434/v1/models");
  assert.equal(seen[0].redirect, "error");
  assert.equal(seen.length, 2);

  await assert.rejects(
    () => guarded("https://localhost.evil.com/v1/models"),
    /Blocked outbound request in OFFLINE_ONLY mode/,
  );
  await assert.rejects(
    () => guarded("http://user:pass@127.0.0.1:8080/v1/models"),
    /Blocked outbound request in OFFLINE_ONLY mode/,
  );
});

test("guardDispatch stubs execution when DRY_RUN=1", () => {
  const ledger = new PrivacyLedger({ enabled: true });
  let ran = false;
  const dry = guardDispatch(
    "click",
    () => {
      ran = true;
      return "executed";
    },
    { env: { DRY_RUN: "1" }, ledger, detail: { x: 100, y: 200 } },
  );
  assert.equal(ran, false);
  assert.deepEqual(dry, { dryRun: true, action: "click" });
  assert.equal(ledger.entries()[0].kind, "dry_run_dispatch");

  const live = guardDispatch(
    "click",
    () => {
      ran = true;
      return "executed";
    },
    { env: {}, ledger },
  );
  assert.equal(ran, true);
  assert.equal(live, "executed");
});
