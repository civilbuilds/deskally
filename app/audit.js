const { createHash } = require("node:crypto");
const { isLoopback } = require("./gateway-url");

const isDryRun = (env = process.env) =>
  env.DRY_RUN === "1" || env.DRY_RUN === "true";

const isOfflineOnly = (env = process.env) =>
  env.OFFLINE_ONLY === "1" || env.OFFLINE_ONLY === "true";

const isLedgerEnabled = (env = process.env) =>
  env.OPENSKY_PRIVACY_LEDGER === "1" || isDryRun(env) || isOfflineOnly(env);

class PrivacyLedger {
  constructor({ enabled = false, maxEntries = 500 } = {}) {
    this.enabled = Boolean(enabled);
    this.maxEntries = maxEntries;
    this._entries = [];
  }

  _push(entry) {
    if (!this.enabled) return;
    if (this._entries.length >= this.maxEntries) this._entries.shift();
    this._entries.push({ ts: Date.now(), ...entry });
  }

  recordHost(input, kind = "http") {
    if (!this.enabled) return;
    let url;
    try {
      url = input instanceof URL ? input : new URL(String(input));
    } catch {
      return;
    }
    this._push({
      kind,
      host: url.hostname,
      protocol: url.protocol,
    });
  }

  recordSkippedWindow(title) {
    if (!this.enabled) return;
    this._push({
      kind: "skipped_window",
      detail: String(title ?? "").slice(0, 120),
    });
  }

  recordFrameHash(frame) {
    if (!this.enabled || !frame) return;
    const raw =
      typeof frame === "string"
        ? frame.replace(/^data:image\/[^;]+;base64,/, "")
        : frame;
    const hash = createHash("sha256").update(raw).digest("hex");
    this._push({ kind: "frame_hash", detail: hash });
    return hash;
  }

  recordDispatch(action, detail) {
    if (!this.enabled) return;
    this._push({ kind: "dry_run_dispatch", action, detail });
  }

  entries() {
    return this._entries.slice();
  }

  clear() {
    this._entries = [];
  }
}

const defaultLedger = new PrivacyLedger({ enabled: isLedgerEnabled() });

const isLoopbackHost = (hostname) => {
  const host = String(hostname ?? "").toLowerCase();
  if (host === "localhost" || host === "[::1]" || host === "::1") return true;
  if (isLoopback(host)) return true;
  const ipv4 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return (
    !!ipv4 &&
    ipv4.slice(1).every((octet) => Number(octet) >= 0 && Number(octet) <= 255)
  );
};

function checkOutboundUrl(
  input,
  { env = process.env, ledger = defaultLedger, kind = "http" } = {},
) {
  let url;
  try {
    url = input instanceof URL ? input : new URL(String(input));
  } catch {
    return null;
  }
  ledger?.recordHost?.(url, kind);
  if (isOfflineOnly(env)) {
    if (url.username || url.password || !isLoopbackHost(url.hostname)) {
      throw Error(
        "Blocked outbound request in OFFLINE_ONLY mode: " + url.hostname,
      );
    }
  }
  return url;
}

function guardFetch(
  request = fetch,
  { env = process.env, ledger = defaultLedger } = {},
) {
  return async (input, init) => {
    checkOutboundUrl(input?.url ?? input, { env, ledger, kind: "fetch" });
    const nextInit = isOfflineOnly(env) ? { ...init, redirect: "error" } : init;
    return request(input, nextInit);
  };
}

function guardDispatch(
  action,
  fn,
  { env = process.env, ledger = defaultLedger, detail } = {},
) {
  if (isDryRun(env)) {
    ledger?.recordDispatch?.(action, detail);
    return { dryRun: true, action };
  }
  return fn();
}

module.exports = {
  isDryRun,
  isOfflineOnly,
  isLedgerEnabled,
  isLoopbackHost,
  PrivacyLedger,
  defaultLedger,
  checkOutboundUrl,
  guardFetch,
  guardDispatch,
};
