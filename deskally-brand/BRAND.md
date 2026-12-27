# DeskAlly — Brand Book

*26 December 2026. Full new brand, replacing the upstream Opensky sky/peaks/climb identity entirely. Nothing published.*

## One-page summary (for Yasir)

**The idea: two cursors, one desk.** You are the solid amber cursor, in front. DeskAlly is the cyan outline cursor beside and behind you — present, capable, never replacing you. Everything sits on frosted deep-navy **glass** over your desktop: light, layered, removable — never a solid block that takes over the screen. Safety controls (Stop, approvals) stay solid, because safety must never be hard to see.

- **Amber = you** (your cursor, approvals, dry-run). **Cyan = the ally** (its cursor, acting, listening). **Red = stop only.** Navy glass = the desk.
- **Logo:** amber cursor overlapping cyan outline cursor on a glass tile (`icon-primary.png`, vector in `logo.svg`). Two alternates included.
- **Tokens:** `tokens.deskally.json` is a drop-in replacement for `design/tokens.json` — same keys, same structure, new values. All 14 contrast pairs verified computationally (`check-contrast.py`, all pass, worst pair 5.36:1).
- **Answers the QA findings:** dry-run and offline become always-visible badges on the bar (amber dashed = dry-run, grey plug = offline); overlay marks get a strict visual language with pre-click intent labels, and the brand rule is *never claim a mark that was not drawn*.
- **Setup metaphor:** no climb, no peaks, no clouds. Setup is *arriving at the desk*: evening desk-light, two cursors side by side, ending in warm light with your ally ready.
- **Voice:** keeps upstream's good rules (one main button, never a dead end, stop one step away, say where things go, no meaning by color alone, 13 px minimum, 4.5:1), renamed and re-voiced for DeskAlly.

Files: `BRAND.md` (this book) · `tokens.deskally.json` · `check-contrast.py` · `logo.svg` · `icon-primary.png` · `icon-alt-companion-dot.png` · `icon-alt-desk-line.png` · `mockup-bar-settings.png` · `mockup-setup-welcome.png` · `mockup-overlay-dry-run.png`

---

## 1. Brand idea and story

DeskAlly is the agent you can always take over. The brand must prove that in half a second, at tray size, mid-task.

Upstream's identity said: *AI in the sky, acting on you* — peaks, clouds, a climb. DeskAlly says the opposite: **a second pair of hands on your own desk, under your hand.** The desk is where work happens, where a colleague sits beside you, where a lamp makes a warm pool of light in the evening. Concrete by day, code by night — the same family as the Civil Builder identity, without copying the bridge: the avatar is the person, this is the product.

Three brand commitments, each visible in the design:

1. **Beside, never instead.** The ally cursor is an outline, smaller, behind. The user's cursor is solid and in front — in the logo, in the overlay, everywhere.
2. **Glass, not walls.** Surfaces are frosted glass over the user's own desktop. The ally's presence feels light and removable. What must never be missed — Stop, approvals, state badges — is solid.
3. **Honest evidence.** States are always visible (dry-run/offline badges), marks are drawn before they are claimed, the ledger reads like a log. No sparkle, no robot face, no magic language. Calm competence is the brand.

## 2. Logo system

**Primary mark:** two cursors on a glass tile. Solid amber user cursor (front-left, larger) overlapping a cyan outline ally cursor (behind-right, smaller). Both point north-west, classic cursor orientation. Tile: deep desk-navy gradient (`#16283d` → `#0b1626`), 1–2 px light glass edge, corner radius ≈ 22% of size. Assets: `icon-primary.png` (generated), `logo.svg` (hand-written geometric vector master for a developer to refine).

**Alternates:** `icon-alt-companion-dot.png` (cyan cursor + amber companion dot/ring — reserve for listening/presence glyphs), `icon-alt-desk-line.png` (two cursors standing on a desk line — reserve for setup/README hero).

**Wordmark:** "DeskAlly" in Segoe UI Variable, weight 640, sentence case with capital D and A, letter-spacing −0.01 em. "Desk" in `text`, "Ally" may take ally cyan `#22d3ee` on navy only; on light backgrounds the whole wordmark is desk ink `#0a1f33`. Never set the wordmark in amber. Tagline under it in `text-2`, never smaller than caption size.

**Clear space:** height of the ally cursor tip on all sides. **Minimum sizes:** tile 16 px (tray/taskbar, hand-tuned layer), wordmark lockup 96 px wide. Below 24 px, use the tray glyph, not the tile.

**Tray variant:** simplified two-cursor glyph, transparent background, state-colored (see §7). No tile, no glass, no glow — glass dies at 16 px.

**Monochrome variant:** single-color silhouette — solid user cursor + ally cursor as negative-space outline. Pure white on dark taskbar, pure black on light, and Windows high-contrast themes. Must remain two distinguishable cursors in one color.

**Never:** recolor the cursors (amber/cyan are meaning, not decoration), put the tile on amber or cyan backgrounds, add sky/cloud/peak/sparkle elements, rotate the cursors, or place text inside the tile.

## 3. Color palette and token mapping

Amber = the human / concrete / day / your actions and approvals. Cyan = the ally / code / night / DeskAlly's presence and actions. Navy = the desk. Red is reserved exclusively for Stop/destructive. Bright cyan/amber are graphic colors; text on or in them uses the deep variants (`accent` cyan-deep, amber-deep `#b45309` where a fill is needed).

`tokens.deskally.json` keeps every upstream key so it drops into `design/tokens.json` and `npm run design` unchanged. Two legacy key names (`sky`, `indigo`) are retained for compatibility and redefined — rename them in code only in a dedicated refactor commit.

| Token key | Opensky value | DeskAlly value | Rationale |
|---|---|---|---|
| `text` | `#ffffff` | `#ffffff` | Unchanged |
| `text-2` | `#d3e3fad9` | `#d8e2f2e6` | Less sky-blue, more neutral desk light |
| `text-3` | `#c9dcf8b8` | `#c2cfe6cc` | Same, slightly stronger for glass |
| `on-light` | `#0a2350` | `#0a1f33` | Desk ink instead of sky navy |
| `surface-top` | `#22365ff7` | `#16283df2` | Glass top: deeper, graphite-navy |
| `surface-bottom` | `#101c3afa` | `#0b1626fa` | Glass bottom |
| `surface-solid` | `#1a2a4d` | `#122236` | Reduced-transparency fallback |
| `well` | `#04102c99` | `#060d18a6` | Fields set into glass |
| `line` | `#ffffff1f` | `#ffffff24` | Glass edge, slightly stronger |
| `fill` | `#ffffff1c` | `#ffffff1a` | Quiet buttons/chips |
| `fill-hover` | `#ffffff30` | `#ffffff2e` | Hover/pressed |
| `primary` | `#ffffff` | `#ffffff` | The one main button stays white |
| `accent` | `#1763e6` | `#0e7490` | Ally deep cyan: switches, marks, selected items |
| `sky` | `#268bff` | `#22d3ee` | **Redefined: ally cyan** (graphic only) |
| `ice` | `#66d7ff` | `#7deffc` | Listening/focus, brighter cyan |
| `indigo` | `#3844df` | `#f5a623` | **Redefined: user amber**; brand gradient now cyan → amber |
| `ok` | `#4fe0b0` | `#3ed598` | Done / nothing sent |
| `warn` | `#ffc861` | `#ffc24d` | Needs you (with dash, never color alone) |
| `stop` | `#ff8d85` | `#ff8a80` | Stop/destructive only |
| `shadow` | `#020715a6` | `#02060da6` | One soft shadow |
| `glow` | `#7cc4ff80` | `#22d3ee66` | Ally light, not sky light |
| `outline` | `#ffffff80` | `#ffffff80` | Unpicked choices |
| `off` | `#59637a` | `#5b6b82` | Off switches |
| `key-face` | `#d7e7fa` | `#e8eef6` | Key caps, neutral |
| `key-side` | `#7f9fc6` | `#8fa3bc` | Key cap side |
| `daylight` | `#eef6ff` | `#fff4e0` | Warm desk-light, final setup scene |
| `on-light-2` | `#2b4a76` | `#3d4e66` | Supporting text on warm scenes |

Size, space, radius, and motion tokens are unchanged in structure and values (they were good); `climb` is redefined as the desk-light sweep between setup steps. Contrast pairs are unchanged in membership and minimums.

**Verified contrast** (`check-contrast.py`, translucent glass composited over white = worst case): text/surface-top 12.87, text-2/surface-top 8.34, text-3/surface-top 5.85, text-2/surface-bottom 11.00, text/accent 5.36, on-light/primary 16.71, ok/surface-top 6.85, warn/surface-top 8.02, stop/surface-top 5.64, ice/surface-top 9.58, on-light/key-face 14.32, on-light/daylight 15.33, on-light-2/daylight 7.77, primary/off 5.43. **All 14 pass.**

## 4. Typography

System font, as upstream: Segoe UI Variable on Windows (primary target), San Francisco on Mac, desktop's own on Linux. Mono for ledger, model names, env vars, paths: Cascadia Code / Consolas — the ledger must read as a log, evidence not marketing.

Scale unchanged from tokens: display 36 / title 26 / heading 17 / lead 16 / body 15 / label 14 / caption 13. **Nothing below 13 px, nothing below 4.5:1 for words, no meaning by color alone.** Headings tighten −0.012 to −0.026 em; tabular figures for changing numbers.

## 5. Glass material spec

Glass is the brand material — and a readability risk managed by rule, not taste.

- **Surface:** vertical gradient `surface-top` → `surface-bottom` (both ≥ 95% opaque), backdrop blur 24–32 px with saturation ≈ 140%, 1 px `line` edge, one soft `shadow` below. Nothing inside a surface has its own shadow except the main button and key caps.
- **Edge light:** a faint top-edge highlight (white at ~12% over the first 1 px) sells the glass; amber/cyan tints may appear in the edge glow of state surfaces (amber for approvals/paused, cyan for acting/listening) — tint in the edge, never as a fill behind text.
- **Text safety floor:** blur + the near-opaque gradient must keep every contrast pair in §3 passing over the brightest wallpaper. If a surface cannot guarantee that (e.g. over video), it goes solid.
- **Solid exceptions:** Stop button, approval buttons, state badges (dry-run/offline), and overlay label chips are always solid fills. Safety is never translucent.
- **Fallbacks:** Reduce Transparency / Increase Contrast → `surface-solid`, no blur, edge becomes 1 px solid `outline`. Windows transparency off → same. High-contrast themes → monochrome glyphs, system colors.
- **Corners:** token radii unchanged; Windows tighter corners via the existing `.win` class. Glass does not change geometry.

## 6. Iconography

24 px grid, 1.8 px rounded line, no fill (upstream rule kept). Always paired with words except microphone, stop, back, close, settings — those still need accessible names. State glyphs are the exception that carries brand meaning: two-cursors (idle), ring/orb (listening), ally cursor + badge (acting), user cursor in front (paused), square (stopped), shield (safety/privacy settings only — never the app icon; shield language promises protection from threats, DeskAlly promises control over your own agent). Provider icons: neutral chips, small colored dot at most; local models get a green "on-device" dot, the only provider distinction celebrated, because it is a privacy fact.

## 7. Overlay, marks, pointer, and states

**Ally pointer:** cyan outline cursor matching the logo, tip = exact point, glides (never teleports — a visible path is a safety feature), dips on press, numbered step badge (white numeral on `accent` disc): "step 3 of 4".

**Marks:** target highlight = 2 px cyan rounded rectangle + label chip naming the exact control ("Click **Save**") shown *before* the click, with a 300–500 ms pre-action dwell. Marks never cover the target's own label; offset with a leader line. **Brand rule from QA: never claim a mark that was not drawn** — completion text may only describe marks the renderer confirmed.

**Dry-run:** same marks in **amber dashed** style with "would click" wording, plus the badge below. A preview must never be mistakable for a real action.

**State system — one language in tray, bar, overlay, panel.** Color + glyph + words, never color alone:

| State | Color | Glyph | Bar words |
|---|---|---|---|
| Idle | navy/grey | two cursors at rest | "DeskAlly is idle" |
| Listening | cyan, pulsing ring | orb + ring | "Listening… release to send" |
| Acting | cyan solid | ally cursor + step badge | "Acting — move mouse to take over" |
| Paused / you took over | amber | user cursor in front | "Paused — you're in control" |
| Stopped | red, brief then grey | square | "Stopped. Nothing further will run." |

**Safety badges (QA fix, always visible on the bar when active):**
- **Dry-run:** solid amber chip, dashed border, text "DRY-RUN — preview only". Present whenever `DRY_RUN=1`, in every state.
- **Offline:** solid grey chip, plug glyph, text "Offline — nothing leaves this PC". Present whenever `OFFLINE_ONLY=1`.
- Badges never hide behind hover, never shrink to icon-only, and appear in screenshots/ledger exports. A safety state the user cannot see does not exist.

**Approvals:** amber, because approval is the user's moment. Order: what will happen (verb + exact target), why (which step), what it touches, then **Allow** (solid) / **Don't allow** (neutral). Default focus on Don't allow; Enter never approves; Esc = don't allow + pause. No "always allow" for destructive or credential-touching actions.

**Privacy ledger:** mono, timestamped, append-only look; typed passwords masked ("typed ••••"); network as host + bytes, or the green line: **"No data sent — local only · 0 bytes out."**

## 8. Voice and tone

Adapted from upstream's Words rules, renamed. Write as if helping a friend who is good at their job and has no interest in computers.

| Do | Don't |
|---|---|
| "Let DeskAlly hear you" | "Grant microphone permission" |
| "Click and type" | "Accessibility" (unless naming that exact system label) |
| "Google didn't accept your key" | "Error 401: invalid credentials" |
| "Keys can't be checked while DeskAlly is offline. Turn offline off, or use a local model." | "Couldn't reach Google. Check your internet connection" (when offline mode caused it) |
| "Not sent. Your message to Sam is still here." | "Operation cancelled" |
| "Allow" | "Allow once", "Confirm", "OK" |
| "DeskAlly will click **Save**" | "The AI is thinking…" |

Headings ≤ six words, no full stop; questions keep their mark. One support sentence, two at most. Name the thing, then the way out. "This PC" / "tray" / "taskbar" on Windows. Buttons are verbs; the quiet choice says what happens too. Sentence case, curly quotes, no exclamation marks, no emoji, no "please", no "oops". Say "DeskAlly", not "we" or "I" — only an AI reply says "I", and it may only claim actions the renderer confirmed. Every string through `tr()` with translations; leave room for 40% longer text; `dir="auto"` for names and typed text.

Setup copy replaces the climb: "Meet your ally" → "DeskAlly works beside you" → "You're always in charge" → warm desk-light finish, "Your ally is ready".

## 9. Motion

Tokens unchanged: quick 200 ms, move 400 ms, arrive 700 ms, climb 1400 ms (now the desk-light sweep). Ease-out only; nothing bounces, spins for decoration, or delays a click. Motion explains: where the bar went, what DeskAlly pressed, how the light changed between setup steps.

- Ally cursor glides at human-plausible speed; takeover yield is instant (ally fades to 40%, bar flips amber within a frame); resuming needs an explicit user action, never a timeout.
- Double-Esc / tray Stop: marks clear immediately, no exit animation. Stopping feels instant and total — it is the brake pedal.
- Listening ring pulses gently (1.2 s); Reduce Motion → static ring, scenes appear in place, voice shape shows level without travelling.

## 10. Do / Don't

**Do:** keep amber = you, cyan = ally, red = stop, everywhere, always · show state badges without being asked · draw the mark before claiming it · keep glass near-opaque with solid safety controls · pair every color with glyph + words · credit upstream honestly.

**Don't:** sky, clouds, peaks, climb, altimeter, sparkle, robot face, or orb-as-logo · translucent Stop/approval/badge · bright cyan or amber behind small text · teleporting ally cursor · "the AI is thinking" · fake screenshots in README (icon + tagline until real UI exists — honest evidence is the brand).

## 11. Rename checklist (Opensky → DeskAlly)

- [ ] `package.json`: name `deskally`, productName `DeskAlly`, appId (new, e.g. `app.deskally.desktop`), description, artifactName, nsis names, publish URL
- [ ] `design/tokens.json` ← replace with `tokens.deskally.json`; run `npm run design`; update `test/design.test.js` expectations if any hardcode values
- [ ] `assets/icon.png` / `icon.svg` ← new two-cursor mark; `.ico` layers 16–256, hand-tuned 16/20; tray + monochrome variants
- [ ] Setup scenes: replace climb/peaks/clouds/altimeter artwork and copy with desk/desk-light scenes (§8); `daylight` chips become warm desk-light
- [ ] Window titles, tray tooltip, floating bar ("Ask DeskAlly…"), About dialog, installer/shortcuts/uninstall entry
- [ ] All user strings via `tr()`: "Opensky" → "DeskAlly" in `app/i18n.js` and every locale; voice-shape "peaks" imagery → listening ring
- [ ] Env vars `OPENSKY_*` → `DESKALLY_*` (keep old as deprecated fallback one release); `DRY_RUN`/`OFFLINE_ONLY` unchanged, now with visible badges
- [ ] userData migration from Opensky path (settings, providers, saved keys) with one-time import + ledger note
- [ ] Docs: README, DESIGN.md (rewrite idea/foundations from this book), SECURITY.md, FLOWS/SCREENS/COMPONENTS names, screenshots/GIFs
- [ ] GitHub: repo `civilbuilds/deskally` (already reserved, private), topics `desktop-agent`, `computer-use`, `windows`, `voice-agent`, `open-source`, `byom`; verify npm name + domain before announcing
- [ ] **Keep upstream MIT license headers and attribution; add "Originally forked from Opensky" credit** in README and About
- [ ] Strip personal paths/debug logs; fresh-clone `npm run check`; retest QA steps 1–6 plus takeover/double-Esc/Alt+Tab with marks rendering
