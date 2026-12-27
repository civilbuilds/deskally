const fs = require("node:fs");
const path = require("node:path");
// Closed vocabulary only. Never serialize exceptions, paths, prompts or results.
const codes = new Set([
  "start",
  "ready",
  "cancel",
  "timeout",
  "engine",
  "grammar",
  "microphone",
  "recognition",
  "helper",
  "empty",
  "success",
  "choose",
  "consent_local",
  "consent_wait",
  "switch_app",
  "local_highlights",
  "read",
  "unsupported",
  "large",
  "invalid",
  "permission",
  "send",
  "network",
  "provider",
  "retry",
  "stopped",
  "target",
  "error",
  "word_error",
  "word_unavailable",
  "latest_open",
  "latest_missing",
  "latest_tie",
  "folder_refresh",
  "explorer_focus",
  "button_center",
  "source_active",
  "source_chooser",
  "explorer_mismatch",
  "explorer_late",
  "step_limit",
  "request_limit",
]);
function diagnostics(directory) {
  const file = path.join(directory, "diagnostics.log");
  return (area, code, detail = "") => {
    if (
      !["app", "speech", "document", "desktop"].includes(area) ||
      !codes.has(code)
    )
      return;
    const suffix = /^(?:[0-9A-F]{8}|[1-5][0-9]{2})$/.test(detail)
      ? " " + detail
      : "";
    try {
      if ((fs.statSync(file, { throwIfNoEntry: false })?.size || 0) > 262144)
        fs.renameSync(file, file + ".1");
      fs.appendFileSync(
        file,
        new Date().toISOString() + " " + area + " " + code + suffix + "\n",
        { mode: 0o600 },
      );
    } catch {
      /* Diagnostics must never block a command. */
    }
  };
}
module.exports = { diagnostics };
