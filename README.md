<p align="center">
  <img src="assets/icon.png" width="128" alt="DeskAlly — two cursors, one desk">
</p>

<h1 align="center">DeskAlly</h1>

<p align="center"><strong>Your ally on the desktop. Any model, always under your control.</strong></p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-1767d6" alt="MIT license">
  <img src="https://img.shields.io/badge/release-v0.1.0--beta.8-orange" alt="Release: v0.1.0-beta.8">
  <img src="https://img.shields.io/badge/platform-Windows%20primary-blue" alt="Platform: Windows primary">
</p>

DeskAlly is an open-source AI desktop agent. You tell it what to do by voice or
text, and it works on your screen beside you — pointing, clicking, scrolling,
and typing across windows — while you stay in control. Two cursors, one desk:
**amber is you, cyan is your ally**, and red means stop, always one step away.

> **Status:** DeskAlly is in active development. A Windows x64 pre-release
> (**[v0.1.0-beta.8](https://github.com/civilbuilds/deskally/releases/tag/v0.1.0-beta.8)**)
> is available on GitHub Releases (`DeskAlly-0.1.0-beta.8-win-x64-Setup.exe` and
> portable `.zip`), or you can build from source below. Windows is the
> primary, tested platform; macOS and Linux support is inherited from upstream
> and not yet verified by the maintainer.

<p align="center">
  <img src="docs/demo/deskally-demo.gif" alt="DeskAlly demo" width="720">
</p>



https://github.com/user-attachments/assets/b6fb2108-dee4-4245-8453-6edb9d8b7b14



## Why DeskAlly

Most desktop agents ask you to trust a cloud model with your screen, your
files, and your mouse. DeskAlly is built the other way around:

- **Any model.** Sign in with ChatGPT, bring your own API key (OpenAI, Google
  Gemini, xAI Grok, NVIDIA NIM, OpenRouter, DeepSeek, and others), or run a
  local model. Keys are stored encrypted, per provider, on your machine.
- **Always under your control.** A small HUD pill rests at the top-center of
  your screen and stays small unless interaction is required. Approvals are
  explicit, Stop is always visible, and moving your own mouse takes over.
- **Honest safety modes.** `DRY-RUN` and `OFFLINE` badges are always visible
  when active — the ally never pretends to have clicked, and never sends your
  screen anywhere without saying where it goes.
- **Voice that works without a subscription.** Offline dictation is built in,
  so a fresh user with no API key still gets accurate speech recognition.

## Features

### Offline voice dictation — no API key required

Local Whisper works out of the box on Windows. An optional one-click download
adds **NVIDIA Parakeet TDT 0.6B v3** (INT8, SHA-256 verified, running in an
isolated process) with rolling live partials. On our accented-English
benchmark it measured **6.8% word error rate at ~116 ms CPU latency** — built
because the built-in Windows recognizer handled accented English poorly, and
not every user has a cloud subscription. Works under `OFFLINE_ONLY=1`.

### A cursor you can follow

A small black ally pointer with smooth, eased glide and a subtle click
bounce — no flicker, no teleporting, no badge covering your work.

### Word & Excel assistant

Ask about the document already open in front of you. DeskAlly reads the
active Word document or Excel workbook — saved or unsaved — without a file
chooser, keeps follow-up context, and replies by voice or text. It can switch
Excel sheets, read ranges, and write cells only after your confirmation;
Word edits are wrapped so `Ctrl+Z` always undoes them. Long documents are
summarized in chunks, with retry/backoff on rate limits (HTTP 429) and an
honest local fallback instead of a raw text dump. Before any document text
leaves your machine, DeskAlly asks — and you can answer by voice:
_"Read locally."_

### Privacy safeguards

- Credential-like files (`recovery-codes`, `password`, `secret`, `.pem`,
  `.env`, …) are flagged and skipped as candidates, never opened by mistake.
- Diagnostics logs are metadata-only: no secrets, no document contents.
- No API keys are stored in this repository, ever.

## Screenshots

| Setup                                                        | Ask bar (DRY-RUN / OFFLINE badges)                           | Settings                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------ |
| ![DeskAlly setup](docs/screenshots/deskally/final-setup.png) | ![DeskAlly ask bar](docs/screenshots/deskally/final-bar.png) | ![DeskAlly settings](docs/screenshots/deskally/final-settings.png) |

| HUD — listening                                                      | HUD — acting                                                   | HUD — approval                                                     |
| -------------------------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------ |
| ![HUD listening](docs/screenshots/deskally/stage7-hud-listening.png) | ![HUD acting](docs/screenshots/deskally/stage7-hud-acting.png) | ![HUD approval](docs/screenshots/deskally/stage7-hud-approval.png) |

The HUD rests as a small pill at the top-center of the screen, grows only
while the ally acts or listens, and expands to an approval card only when
your decision is required. It never auto-collapses while waiting for you.

## Quick start

Say **"Hey DeskAlly"** or press **Ctrl+Space**, then ask naturally:

- _"Open the Documents folder inside Downloads."_
- _"Open the most recent Word file and summarize it. Read locally."_
- _"Go to the first sheet and tell me the totals."_
- _"Open Notepad from the taskbar."_

Move your mouse, press **Esc** twice, or click **Stop** at any time to take
back control.

## Build from source

```bash
git clone https://github.com/civilbuilds/deskally.git
cd deskally
npm install
npm start
```

Safe test modes:

```bash
# Dry run: the ally plans and marks, but never clicks or types
DRY_RUN=1 npm start

# Offline only: no outbound network except loopback
OFFLINE_ONLY=1 npm start
```

Run the test suite with `npm run check`.

> **Testing honesty:** automated tests and harnesses run against simulated
> responses under `DRY_RUN=1` / `OFFLINE_ONLY=1`. Live-provider behavior,
> physical-device checks, and clean-install verification are tracked in the
> QA checklist before any release. DeskAlly is a candidate in testing, not a
> finished product — please treat it that way.

## Privacy & security

DeskAlly is designed so you can verify what leaves your machine:

- Screen captures and document text are sent only to the provider **you**
  configured, and document analysis asks for your consent first, naming the
  destination.
- API keys are encrypted at rest with Electron `safeStorage`, scoped per
  provider so keys never bleed across fallback retries.
- `OFFLINE_ONLY=1` blocks outbound access for verification runs.

See [SECURITY.md](SECURITY.md) for the full model and how to report issues.

## Contributing

Issues and pull requests are welcome. Please keep changes safety-first:
approval gates, dry-run behavior, and the Stop path must never be weakened.
Run `npm run check` before submitting.

## License & attribution

MIT — see [LICENSE](LICENSE).

DeskAlly is originally forked from Opensky by Saad Kamal and
contributors, under the MIT license. The DeskAlly identity, HUD, offline
dictation, Office assistant, and safety additions are developed in this
repository.
