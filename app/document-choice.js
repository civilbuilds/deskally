const { local } = require("./commands");

// This recognizer cannot grant permission to send a document. Only a
// deliberate selection in the native question can return button 1.
function documentChoice(input) {
  const words = String(input)
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:can|could|would) you |please )+/, "")
    .replace(/,? please$/, "");
  if (/^(?:choose |select |click )?read (?:it )?locally$/.test(words))
    return "local";
  if (/^(?:cancel|stop|no|never mind|nevermind)$/.test(words)) return "cancel";
  const step = local(words, "en", "win32");
  return step?.action === "open" && ["notepad", "gemini"].includes(step.text)
    ? step.text
    : null;
}

async function askDocumentChoice({ dialog, options, signal, listen }) {
  signal.throwIfAborted();
  const close = new AbortController();
  const pending = AbortSignal.any([signal, close.signal]);
  let choice, dispose;
  try {
    const question = dialog.showMessageBox({ ...options, signal: pending });
    dispose = listen?.((result) => {
      if (
        pending.aborted ||
        !["cancel", "local", "gemini", "notepad"].includes(result)
      )
        return;
      choice = result;
      close.abort();
    });
    const { response } = await question;
    if (signal.aborted) return { response: 0 };
    if (choice === "local") return { response: 2 };
    if (choice === "cancel") return { response: 0 };
    if (choice) return { response: 0, launch: choice };
    return { response };
  } finally {
    close.abort();
    dispose?.();
  }
}
module.exports = { documentChoice, askDocumentChoice };
