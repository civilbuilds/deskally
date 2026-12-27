const { Speech } = require("./speech");
const { isLive } = require("./ai");
const { supportsLanguage } = require("./parakeet-model");

// Changing the connected model never implicitly opts into streaming mic audio.
// Fresh Windows users with no API key immediately get local neural STT (Whisper
// out of the box, or Parakeet v3 once installed) instead of legacy SAPI 5.3.
function speechInput(
  config,
  provider,
  platform,
  configured,
  offline,
  { parakeetInstalled = false, language = "auto" } = {},
) {
  const direct =
    isLive(provider) ||
    provider === "chatgpt" ||
    (provider === "openrouter" && !!config.routerAudio);
  const cloudAvailable = !!(
    configured &&
    direct &&
    (!offline || provider === "minicpm")
  );
  const parakeetUsable = !!(
    parakeetInstalled &&
    supportsLanguage(language) &&
    provider !== "minicpm"
  );
  let selected;
  if (platform === "win32") {
    if (config.sttProvider === "windows") selected = "windows";
    else if (config.sttProvider === "cloud" && cloudAvailable)
      selected = "cloud";
    else if (config.sttProvider === "parakeet" && parakeetUsable)
      selected = "parakeet";
    else if (config.sttProvider === "whisper" && provider !== "minicpm")
      selected = "whisper";
    else if (parakeetUsable) selected = "parakeet";
    else if (provider !== "minicpm") selected = "whisper";
    else selected = "windows";
  } else {
    selected =
      direct && !(provider === "chatgpt" && config.localVoice)
        ? "cloud"
        : "whisper";
  }
  return { selected, cloudAvailable, parakeetUsable };
}

// Local neural STT input adapter with session ID gating and rolling partials.
// Finalized text enters the caller's request/Ask path only while the session is
// still active.
function whisperInput(
  client,
  recognize,
  {
    onPartial = (text) => client.partial?.(text),
    sessionId = 0,
    continuousPreviews = false,
  } = {},
) {
  let current;
  let activeSession = sessionId;
  const cancel = () => {
    activeSession++;
    current?.abort();
    current = null;
  };
  const speech = new Speech(
    () => {
      cancel();
      client.interrupt();
      client.status("Listening…");
    },
    async (audio) => {
      cancel();
      const mySession = activeSession;
      const request = (current = new AbortController());
      try {
        const text = await recognize(audio, request.signal, {
          sessionId: mySession,
          isPartial: false,
        });
        if (request.signal.aborted || mySession !== activeSession) return;
        if (!text?.trim()) return client.missed(true);
        onPartial?.(text);
        await client.ask(text);
      } catch (error) {
        if (!request.signal.aborted && mySession === activeSession)
          client.error(error.message);
      } finally {
        if (current === request) current = null;
      }
    },
    null,
    16000,
  );
  if (typeof onPartial === "function") {
    speech.continuousPreviews = !!continuousPreviews;
    speech.useLocalTranscription(
      (audio, signal) =>
        recognize(audio, signal, {
          sessionId: activeSession,
          isPartial: true,
        }),
      (text) => {
        if (text) onPartial(text);
      },
    );
  }
  return {
    audio: (bytes) => speech.push(bytes),
    flush() {
      if (speech.active && speech.parts.length) speech.end();
    },
    reset() {
      cancel();
      speech.reset();
    },
    get sessionId() {
      return activeSession;
    },
  };
}
module.exports = { speechInput, whisperInput };
