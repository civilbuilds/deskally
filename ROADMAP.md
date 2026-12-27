# DeskAlly roadmap

**First, make everyday commands dependable on Windows.** You should be able to install DeskAlly, open an app or document, dictate in accented English offline, click accurately, and stop the moment you take over. A missed command is frustrating. A command that reaches the wrong window or leaks data can do harm. We fix safety and reliability first.

The [latest release](https://github.com/civilbuilds/deskally/releases/latest) tells you what you can download. A change merged into `main` can still be waiting for a release.

## Now · v0.1.0-beta.8 (Windows x64)

**[DeskAlly v0.1.0-beta.8](https://github.com/civilbuilds/deskally/releases/tag/v0.1.0-beta.8)** is the current Windows x64 pre-release (`DeskAlly-0.1.0-beta.8-win-x64-Setup.exe` and portable `.zip`):

- **Offline voice dictation:** Built-in local Whisper plus an optional one-click download for NVIDIA Parakeet TDT 0.6B v3 (INT8, SHA-256 verified, isolated process) with rolling live partials.
- **Smooth black ally pointer:** Eased glide and subtle click bounce without flicker or a badge covering your work.
- **Word & Excel assistant:** Reads the active Word document or Excel workbook (saved or unsaved) without a file chooser, keeps follow-up context, replies by voice or text, switches Excel sheets, and wraps Word edits so `Ctrl+Z` undoes them.
- **Privacy & provider hardening:** Skips credential-like files, keeps diagnostics metadata-only, isolates per-provider API keys, and asks before any document text leaves your machine.
- **HUD & vision:** Top-center pill HUD that expands only when acting, listening, or awaiting approval, plus NVIDIA NIM vision probe support.

## Next · Verification & polish

- **Live Office & clean-install QA:** Verify active Word/Excel switching, edits, `Ctrl+Z`, spoken follow-ups, and Smart App Control behavior on clean Windows 11 installs.
- **Live-provider end-to-end checks:** Complete live verification across ChatGPT via Codex, Google AI Studio, NVIDIA NIM, and local models.
- **Multi-monitor & DPI accuracy:** Confirm pointer and click precision across mixed-DPI Windows displays and UAC/dialog overlays.
- **macOS & Linux parity:** Verify inherited upstream macOS and Linux paths (`docs/linux.md`) before declaring support outside Windows.

## Later · Larger changes

We’ll revisit new providers, wider platform support, and longer automation plans once the affected commands have repeatable tests and a clear consent model, a reliable Stop path, and failure tests. A timer expiring is never consent.

## How to contribute

Pick an item above, test with sample data, and open an issue or pull request on GitHub. [Report vulnerabilities privately](SECURITY.md). If you want to write a fix, check [CONTRIBUTING.md](CONTRIBUTING.md) and run `npm run check` before submitting.
