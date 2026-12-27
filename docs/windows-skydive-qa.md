# Windows 11 Manual QA Checklist (Skydive Parity)

Run these checks on a real Windows 11 desktop before publishing a release build.

## 1. DPI Scaling & Multi-Monitor Overlays (125% / 150%)
- [ ] Set primary display to **125%** and secondary display to **150%** scaling.
- [ ] Trigger an active click: verify the **Active AI Cursor** (`.pointer.active` + badge) glides to the exact target without DPI offset.
- [ ] Ask *"Where is the Settings button?"*: verify the **Highlight Ring** (`.ring`) frames the target bounds cleanly and clamps inside the screen edge.
- [ ] Move the target window to the secondary monitor and repeat both checks.

## 2. Mouse-Move Takeover & Recovery
- [ ] With **Takeover Mode** enabled (default), start a multi-step task and intentionally sweep the mouse: confirm execution pauses immediately and the bar displays **`Paused (user input)`**.
- [ ] Verify minor desk vibration / sub-threshold cursor drift does **not** trigger a false pause.
- [ ] Submit a fresh prompt after pausing: confirm the previous takeover state clears cleanly and does not stick on the next turn.
- [ ] Enable **Background pointer** (`backgroundPointer: true`) and confirm you can move your mouse freely without pausing Opensky.

## 3. Crash, Stop & Sensitive Focus Recovery
- [ ] Press **`Esc`** twice quickly during an active task: confirm execution halts, audio flushes, and all overlays clear.
- [ ] Click **Stop** in the system tray during an active task: confirm immediate halt and overlay cleanup.
- [ ] Press **`Alt+Tab`** into a password manager, UAC prompt, or browser login dialog mid-task: confirm execution halts/blocks rather than typing into the sensitive window.

## 4. Audio Output vs. Local TTS Non-Overlap
- [ ] With **Speak replies aloud** enabled on **Gemini Live** / **OpenAI Realtime**, confirm `audioDelta` playback does **not** double-speak alongside `SpeechOut` local TTS.
- [ ] Speak over an active reply (barge-in): confirm audio playback flushes immediately and aborts the active turn.
- [ ] Verify the **post-TTS grace window** (`350 ms` default) prevents speaker echo or mechanical key clicks from triggering false `speech_started` aborts.
- [ ] Toggle **Push-to-talk** on and confirm VAD ignores background speech unless the talk key is held.

## 5. Privacy & Offline Audit Gate
- [ ] Launch with `DRY_RUN=1`, `OFFLINE_ONLY=1`, and `OPENSKY_PRIVACY_LEDGER=1`.
- [ ] Confirm mouse/keyboard dispatch is stubbed, non-loopback outbound requests are blocked, and no raw frames or API keys appear in logs.

## Live-Gemini Dry-Run Caveat
- Automated regression tests (`npm run check`, `scripts/voice-harness.js --mock`, and `scripts/verify-skydive-windows.js`) run against simulated/mocked Gemini Live and OpenAI Realtime responses under `DRY_RUN=1` and `OFFLINE_ONLY=1`.
- Before promoting out of preview, run a live manual check with a real Gemini API key on Windows 11 to verify end-to-end audio streaming, ~1 fps frame pacing, and barge-in cancellation against the live WebSocket endpoint.

## Windows preview and provider costs

- [ ] Verify the signature status and checksum of the release artifact. The Windows preview is unsigned. Microsoft Defender SmartScreen may warn that the publisher is unknown. Verify the download against the published checksum before running it.
- [ ] Confirm setup guidance explains provider costs. Hosted API requests may incur separate charges from the provider, including during an online dry run. A consumer chat subscription does not automatically include API credits. Check the provider’s API pricing and spending limits before live testing.
- [ ] For live Gemini testing, keep `DRY_RUN=1` and unset `OFFLINE_ONLY`. Use a test screen without sensitive information. Restore offline mode after testing.
