# DeskAlly Identity Implementation Brief

For: Google Antigravity (coding agent) working in `D:\opensky-repo`
From: Muse, on Yasir's instruction, 2026-12-26
Status: Yasir approved the brand and HUD defaults. The invisible-marks bug is already resolved by Yasir — do not re-investigate it.

## Goal

Implement the DeskAlly identity and styling in this repo: full rebrand from Opensky (sky/peaks/climb) to DeskAlly (two cursors, one desk; frosted navy glass; amber = user, cyan = ally, red = stop only), including the small-unless-needed HUD.

## Source documents (in `D:\opensky-repo\deskally-brand\`)

- `BRAND.md` — brand book: idea, logo system, palette with token mapping old → new, glass material, state colors, voice, rename checklist.
- `tokens.deskally.json` — drop-in replacement for `design/tokens.json` (same structure/keys; legacy `sky`/`indigo` keys redefined). All 14 contrast pairs verified.
- `HUD.md` — HUD spec; approved defaults at the end (top-center, glyph-only ~120 px resting pill, dim 55% after 10 s, gentle approval focus).
- `logo.svg`, `icon-primary.png` — new mark and app icon.

## Work order

1. **Tokens first.** Replace `design/tokens.json` with `tokens.deskally.json`, run `npm run design`, run design/contrast tests. Fix failures in tokens, never by hand-editing `tokens.css`.
2. **Assets.** Replace `assets/icon.svg`, `assets/icon.png`, `assets/tray.png` with the two-cursor mark (tray: flat/solid glyph, readable at 16 px, state variants if supported). Regenerate `.ico` sizes.
3. **Surfaces.** Apply glass material per BRAND.md to bar, sheets, menus, setup: frosted navy glass, 1 px light edge, one soft shadow, solid fallback for reduced transparency. Safety controls and badges stay solid.
4. **Setup scenes.** Replace climb/sky/peaks scenes with desk/desk-light arrival per BRAND.md. No mountains, clouds, or sky imagery anywhere.
5. **Overlay language.** Ally pointer = cyan outline cursor; marks cyan; dry-run preview marks amber-dashed with DRY-RUN badge; intent label + step badge per HUD.md. Rule: never claim a mark that was not drawn.
6. **State badges.** DRY-RUN and OFFLINE badges always visible on bar/HUD whenever those modes are active (QA finding 2026-12-26).
7. **HUD.** Implement per HUD.md: L0 resting pill (top-center, ~120 px glyph-only, dim 55% after 10 s, click-through except own controls) → L1 status strip while acting/listening → L2 amber approval card (never auto-collapse while pending) → L3 full bar on Ctrl+Space/click. Stop solid, same place, one step away at every level. Never steal focus except gentle approval focus after 800 ms without typing.
8. **Rename.** Follow the rename checklist in BRAND.md: productName, appId, window titles, tray tooltip, strings via `tr()` + i18n, README. Keep MIT license and "Originally forked from Opensky" attribution. Do not rename internal identifiers that would break saved settings/keys without a migration.
9. **Voice strings.** Update user-facing copy to DeskAlly per BRAND.md voice section (sentence case, no exclamation/emoji, name where data goes).

## Guardrails

- Preserve all safety behavior: DRY_RUN stubbing, OFFLINE_ONLY enforcement, takeover, double-Esc, tray Stop, approval gates, credential scoping. This is identity/styling work only.
- Keep the 12 design rules in DESIGN.md (update the file to DeskAlly as part of rename); 13 px minimum, 4.5:1 contrast, no meaning by color alone.
- Run the full test suite (`npm run check`) after each stage; report results. Do not commit or push unless Yasir says so.
- Work in small reviewable stages and pause after stage 1 (tokens) and stage 7 (HUD) for Yasir/Muse review with screenshots.

## Acceptance

- App launches branded DeskAlly everywhere a user can see; no sky/peaks imagery remains.
- HUD rests as small top-center pill, expands only on interaction/acting/approval, collapses back alone.
- DRY-RUN/OFFLINE state visible at rest.
- Tests pass; contrast pairs pass.
