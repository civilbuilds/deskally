# DeskAlly v0.1.0-preview

Windows-focused Skydive-parity release built on top of Opensky (`MIT License`, Copyright (c) 2026 Saad Kamal and Opensky contributors).

## What’s Included

- **Phase 0 — Dry-Run & Privacy Audit Gate (`app/audit.js`, `app/proxy.js`, `app/controls/windows.js`, `app/bar.js`):**
  - `DRY_RUN=1` and `OFFLINE_ONLY=1` process gates, loopback-normalized outbound URL checks, debug-only SHA-256 `PrivacyLedger`, `DRY-RUN` / `OFFLINE` bar badges, and offline key-validation messaging.
- **Phase 4 — Config-Driven Providers (`app/xai.js`, `app/nvidia.js`, `app/provider-catalog.js`, `app/ai.js`, `app/providers.js`, `app/chat-completions.js`):**
  - First-class **xAI (Grok)** and **NVIDIA NIM (Nemotron)** presets, dynamic `/models` discovery + `providers.json` overrides, TTL-cached first-use capability probing, and a `validate()`-gated fallback JSON parser.
- **Phase 3 — Windows Skydive Overlays & Takeover (`app/label.js`, `app/label.css`, `app/overlay.js`, `app/overlay-actions.js`, `app/input-guard.js`, `app/main.js`):**
  - Distinct **Active AI Cursor** + badge, **Highlight Ring** with viewport clamping and overlay mark guards, DPI-aware debounced mouse-move/click takeover (`Paused (user input)`), and optional `backgroundPointer` opt-in.
- **Phase 2 — Two-Way Voice & Barge-In (`app/speech-out.js`, `app/realtime.js`, `app/gemini-wire.js`, `app/gemini.js`, `app/settings.js`, `scripts/voice-harness.js`):**
  - 60-second mockable voice harness, Realtime/Gemini Live `audioDelta` extraction, local Windows TTS (`System.Speech`) with sentence chunking, post-TTS grace window, push-to-talk fallback, and Voice settings visibility fixes.
- **Phase 1 — Adaptive Perception (`app/frame-stream.js`, `app/chat-completions.js`, `app/gemini.js`):**
  - `AdaptiveFramePacer` (1 fps idle, 4–8 fps active for local/REST planners, ~1 fps cap for Gemini Live), frame-hash/dirty-rect skipping, ROI validation, and speculative post-action pre-capture.

## Known Caveats

- **Live-Gemini Dry-Run Caveat:** Automated regression tests and harnesses (`npm run check`, `scripts/voice-harness.js --mock`, `scripts/verify-skydive-windows.js`) used simulated/mocked responses under `DRY_RUN=1` / `OFFLINE_ONLY=1`. End-to-end live Gemini Live voice and screen streaming requires manual verification with a real API key on Windows 11.
- **PowerShell 7+ (`pwsh`) for Upstream Fixture:** Running the upstream `test/verify-windows.ps1` signature fixture requires `pwsh` (PowerShell 7+); use `DRY_RUN=1 OFFLINE_ONLY=1 node scripts/verify-skydive-windows.js` for the local dry-run gate.
- **Node.js v26.15.1 `test/proxy.test.js`:** Upstream targets Node 24; on Node v26.15.1, `fetch("http://studio.invalid:1234/v1/models")` in `test/proxy.test.js:185` can return `403` under `http.setGlobalProxyFromEnv` instead of rejecting.

## Windows preview and provider costs

- The Windows preview is unsigned. Microsoft Defender SmartScreen may warn that the publisher is unknown. Verify the download against the published checksum before running it.
- Hosted API requests may incur separate charges from the provider, including during an online dry run. A consumer chat subscription does not automatically include API credits. Check the provider’s API pricing and spending limits before live testing.
