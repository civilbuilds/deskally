# DeskAlly HUD — Heads-Up / Always-On Display

*26 December 2026. Yasir's idea: "the HUD, the head up display or the always on display. I want it to stay small unless there is interaction required." Design only; nothing in the repo changed.*

## One-page summary (for Yasir)

**Small unless needed.** The HUD lives as a tiny frosted-glass pill at the top edge of the screen — two cursors and a state dot, dimmed, click-through, covering almost nothing. It earns your attention only when something requires you, and it gives the space back automatically when it doesn't.

- **L0 Resting pill** (~120 × 36 px): two-cursor glyph + state dot + DRY-RUN/OFFLINE micro-badges when active. Dimmed to 55% after 10 s idle. This is the always-on presence — proof the ally is there and what mode it's in, at a glance, forever. This directly fixes the QA finding that dry-run/offline state was invisible.
- **L1 Status strip** (~420 × 48 px): appears when the ally is acting or listening — what it's doing in plain words, step x of y, and the solid Stop button. Collapses back to the pill a few seconds after the task ends.
- **L2 Interaction card** (~440 px wide): appears only when *you* are required — approval (exact action, what will be sent/moved/paid, Allow / Not now), error with a way out, or a question. Amber edge, because this is your moment. **Never auto-collapses while waiting for you.**
- **L3 Full bar/sheet:** the existing 240 × 42 bar and settings, summoned by hotkey (Ctrl+Space) or clicking the pill. Dismissing returns to L0, not to nothing.
- **Stop is present at every level above resting**, always the same solid white circle with red square, same place. At rest, double-Esc and tray Stop still work; hovering the pill reveals Stop in one move.
- **Never steals focus** except for an approval — and even then the keyboard path (Esc = don't allow + pause) works without touching the mouse.

Mockups: `hud-resting.png` · `hud-acting.png` · `hud-approval.png` · `hud-listening.png` (text in mockups is placeholder).

---

## 1. Resting state (L0) — the always-on pill

**Form:** horizontal glass pill, radius = half height (true pill; on Windows the `.win` tighter-corner rule is relaxed for the HUD only — a pill reads as a presence, not a window). Gradient `surface-top` → `surface-bottom`, backdrop blur 24–32 px, 1 px `line` edge, one soft `shadow`.

**Size:** 120 × 36 px at 100% DPI, scaling with display DPI (see §7). Contents, left to right:
1. Two-cursor glyph, 20 px (amber solid front, cyan outline behind — the logo without its tile).
2. State dot, 8 px, with shape coding (§3): filled = idle/acting, ring = listening, dash = paused/waiting, square = stopped.
3. Safety micro-badges when active: **DRY** (solid amber chip, dashed border, 11 px bold text — the one allowed exception to the 13 px floor is *not* taken; chip text is 13 px caption, pill widens to ~150 px) and **OFFLINE** (solid grey chip, plug glyph + text; pill widens to ~190 px). Both together ~220 px. Badges never shrink to icon-only and never hide — a safety state you cannot see does not exist (QA finding 1).

**Position:** default **top-center**, 8 px below the work-area top edge — centered like a car's HUD, equidistant from both hands, never over the tray or window controls. Options in Settings: top-center (default), top-right (current bar position), top-left, bottom-center (above taskbar), or free-dragged with edge snap (§4). Position persists per monitor.

**Opacity:** 100% on hover, on state change, and for 10 s after any activity; then eases to **55%** over 400 ms (`move`). Never below 55% — the state dot and badges must stay legible; dimming is politeness, not disappearance. While acting/listening/waiting, opacity is locked at 100%.

**Click-through:** the pill is click-through everywhere except its own glyph area (a 36 × 36 px hit target) and badges are non-interactive. Clicks pass to the window beneath; the pill never eats a click meant for your work. Hover detection uses mouse-move forwarding (§7), so hover still wakes it.

**Never covering content:**
- The pill sits in the 8 px margin band; maximized windows keep their title bar reachable (pill overlaps at most the top 36 px, centered, where title text rarely is — and it is click-through there).
- **Auto-nudge:** if the ally's own overlay mark or the user's text cursor/selection is under the pill, the pill slides horizontally to the nearest clear spot and returns after 5 s.
- **Fullscreen / game / movie:** when a fullscreen-exclusive app or presentation is detected, the pill hides completely; tray icon remains the presence. Approvals during fullscreen queue and surface on exit — except Stop, which still works via double-Esc/tray. A setting ("Show HUD over fullscreen") can override, default off.
- **Multi-monitor:** HUD lives on the primary monitor by default, or follows the active window's monitor (setting, default: follow active window, moving only at task start, never mid-task). One HUD total — never one per screen.
- **DPI:** all sizes in DIP; physical size scales 100/125/150/175%. Glyph and dot are vector; badges keep 13 px caption at every scale. At 175% the resting pill is ~210 × 63 physical px — same visual size as 100%.

## 2. Expansion levels and triggers

| Level | Form | Size (DIP) | Triggered by | Collapses when |
|---|---|---|---|---|
| **L0** Resting pill | glyph + dot + badges | 120–220 × 36 | Default; task end; dismiss | — (this is home) |
| **L1** Status strip | intent text + step badge + Stop | ~420 × 48 | Ally acting, listening, thinking > 1.5 s | 4 s after task ends/stops; immediately on takeover → paused strip variant |
| **L2** Interaction card | exact action + choices + Stop | ~440 × auto (≤ 320) | Approval required, error/blocked, question needing answer | Only by your choice, Esc, or Stop — **never by timeout** |
| **L3** Full bar / sheet | Ask field, settings, ledger | 240 × 42 bar; sheets as today | Ctrl+Space, click pill, tray click | Esc / Ctrl+Space / click elsewhere → back to L0 (or L1 if a task is running) |

**Trigger details:**
- **Hover** (300 ms dwell on pill): L0 brightens and shows a one-line tooltip strip — "DeskAlly is idle · Ctrl+Space to ask" — plus Stop if a task is running. Hover never expands to L2/L3 by itself; expansion requires intent.
- **Hotkey Ctrl+Space:** toggles L3 ask bar. Ctrl+Space again, or Esc, returns to L0/L1.
- **Voice wake / push-to-talk:** L1 listening strip with voice shape (§3). Release/end → thinking → acting or reply, staying at L1.
- **Ally acting:** L1 for the whole task. Intent text updates per step ("Clicking **Save**", "Typing the address"), step badge "3 of 4" when the plan is known, spinner-free (motion is the ally cursor on screen, not in the HUD).
- **Approval required:** L2, amber edge glow, gentle 200 ms arrive — no sound by default, no flashing. If the user is mid-typing in another app, the card appears but does not take focus until 800 ms of no keystrokes, or immediately on click/hotkey (§6).
- **Error/blocked:** L2 with the brand voice rule — name the thing, then the way out ("Google didn't accept your key" + "Open Settings" / "Use another AI"). Never a dead end.
- **Completion:** L1 shows the result line ("Done — saved the file", or the honest "Marked nothing — no mark was drawn" per QA rule) for 4 s, then collapses to L0. Result also lands in the ledger.
- **Takeover (mouse move / Alt+Tab):** L1 flips amber instantly: "Paused — you're in control", with Resume / Stop. No timeout resume, ever.

**Collapse discipline:** the HUD only shrinks when nothing needs you. Pending approval, unanswered question, and unacknowledged error pin L2. Acting/listening pin L1. Everything else returns to the pill on its own — the user never has to tidy the HUD away.

## 3. State language

Color + glyph/shape + words, never color alone. Amber = you, cyan = ally, red = stop only (BRAND.md §7).

| State | Level | Color | Glyph in HUD | Words |
|---|---|---|---|---|
| Idle | L0 | navy/grey dot | two cursors at rest | (hover) "DeskAlly is idle" |
| Listening | L1 | cyan, pulsing ring | orb + voice shape bars | "Listening… release to send" |
| Thinking | L1 | cyan, slow breathing dot | ally cursor, small | "Working out the next step" (≤ 1.5 s: stays L0) |
| Acting | L1 | cyan solid | ally cursor + step badge | "Clicking **Save** — move mouse to take over" |
| Waiting for you | L2 | amber edge | user cursor in front | exact action + Allow / Not now |
| Paused / you took over | L1 | amber | user cursor in front | "Paused — you're in control" + Resume / Stop |
| Stopped | L1 → L0 | red flash, then grey | square | "Stopped. Nothing further will run." |
| Error / blocked | L2 | amber edge, `warn` dash | dash in circle | what happened + the way out |
| Dry-run (modifier) | all | amber dashed | DRY badge + dashed marks | "would click **Save**" |
| Offline (modifier) | all | grey | OFFLINE badge, plug glyph | (hover) "Offline — nothing leaves this PC" |

Dry-run and offline are **modifiers, not states**: their badges ride along at every level, and dry-run changes verbs ("would click") and mark style (amber dashed) everywhere, including L1 intent text. The HUD may only claim marks the renderer confirmed were drawn (QA finding 4) — if no mark was drawn, L1 says so.

## 4. Interaction

- **Mouse:** hover wakes (300 ms), click glyph opens L3, click Stop stops, drag pill to reposition (drag starts after 4 px movement so clicks stay clicks; edges snap within 16 px; double-click pill = reset to top-center). Right-click pill = HUD menu (position, size, opacity, hide until next task, Settings).
- **Keyboard:** Ctrl+Space summon/dismiss L3. Esc closes the top layer; during a task Esc pauses, **double-Esc stops totally** (consistent with the existing brake). In L2, focus starts on the safe choice (Not now); Enter never approves; Tab order: safe choice → Allow → Stop. Arrow keys + Enter work in every card.
- **Voice:** wake/push-to-talk opens L1 listening; "stop" spoken during acting stops (same as Stop button); "allow" / "not now" answer an L2 card (except payment/deletion approvals, which require a click or key — BRAND rule 5).
- **Touch:** tap pill = L3, tap Stop = stop, long-press pill = drag. Targets ≥ 36 px at L0 glyph, ≥ 30 px in strips, ≥ 38 px in cards.
- **Stop:** solid white circle, red square, right end of L1/L2, same place every time, one step away in every level above rest; at rest it is one hover or one double-Esc away. Stopping clears marks instantly, no exit animation.

## 5. Motion

Tokens only: `quick` 200 ms, `move` 400 ms, `arrive` 700 ms, ease-out, no bounce.

- **Expand/collapse is a glass morph:** the pill stretches and grows from its anchored edge (top-center anchor: grows downward and outward symmetrically), contents cross-fade at 60% of the morph. 400 ms L0↔L1, 700 ms to L2 (arrive), collapse 400 ms. The pill never teleports; the eye can always follow where it went.
- **State changes** (acting → paused → stopped) flip color/glyph within a frame; takeover yield is instant, per brand.
- **Listening ring** pulses 1.2 s; voice shape bars follow level.
- **Reduce Motion:** morphs become cross-fades in place, ring static, voice shape shows level without travelling. Nothing about safety timing changes.

## 6. Accessibility

- Contrast: all text on glass uses token pairs already verified (worst 5.36:1); badges are solid fills with ≥ 4.5:1 text; dimmed L0 at 55% is exempt from text rules only because it carries no text — badges force 100% opacity while present. *(Design decision: if DRY/OFFLINE badge is showing, the pill does not dim below 85%.)*
- Minimum text 13 px caption everywhere, including badges; tabular figures for step counts.
- Screen reader: HUD is a polite live region — state changes announced ("DeskAlly is acting, step 3 of 4", "Approval needed: send this email?"), completion and errors assertive. The resting pill is reachable and labelled ("DeskAlly, idle, dry-run on").
- Focus: HUD never steals focus for L1 or completion. L2 approval requests focus only after 800 ms without keystrokes in the foreground app, or on user click/hotkey; Esc always returns focus to the previous window. A setting ("Never take focus for approvals") makes L2 purely visual + hotkey-answered.
- High contrast / reduced transparency: `surface-solid`, no blur, monochrome glyph, badges keep solid fills; state still carried by glyph + words.

## 7. Implementation notes (Electron)

- **Window:** one frameless, transparent, always-on-top (`setAlwaysOnTop(true, 'screen-saver')` level only if needed; default `'floating'`) BrowserWindow, `skipTaskbar: true`, `focusable: false` at L0/L1, toggled focusable only for L2/L3. Resize/reposition the single window for morphs; animate bounds + CSS together, or keep window at max L2 size and morph the glass inside with click-through outside the glass shape.
- **Click-through:** `setIgnoreMouseEvents(true, { forward: true })` at L0 so hover still arrives; disable ignore only over interactive regions (glyph, Stop, buttons) via mousemove hit-testing in renderer → IPC toggle. This is the standard pattern; test that forwarded moves don't wake the pill during fullscreen.
- **Positioning:** `screen.getDisplayMatching` / work area per monitor; store position as anchor + offset per display id; re-clamp on display change, resolution change, taskbar move. DIP coordinates throughout; verify at 100/125/150/175% and mixed-DPI monitor pairs (window must not jump size when crossing).
- **Fullscreen detection:** foreground window bounds == display bounds + no taskbar → hide HUD (unless setting overrides); re-check on foreground change, not polling.
- **Tray relationship:** tray icon mirrors HUD state (glyph + color) and remains when HUD is hidden (fullscreen, user hid HUD, always-on-top off). Tray menu and HUD right-click menu share items. Hiding the HUD never hides state: tray + badges in L3 still show dry-run/offline.
- **Settings (new HUD section):** Show HUD (on/off), Position (top-center/top-right/top-left/bottom-center/custom), Resting size (small 120 px / medium 150 px with "DeskAlly" wordmark), Idle opacity (55/75/100%), Auto-hide over fullscreen (on), Follow active monitor (on), Always on top (on), Never take focus for approvals (off).
- **Performance:** HUD renderer is tiny and mostly static; blur is the only GPU cost — pause backdrop blur animation when dimmed/idle, resume on wake. No polling loops; state arrives by IPC from main.

## 8. Do / Don't

**Do:** stay small and dim until needed · grow only for interaction or evidence · keep badges visible at every level · morph, never teleport · return to the pill on your own · keep Stop solid, same place, one step away · say what the ally is doing in plain words with the exact target.

**Don't:** cover content or eat clicks · steal focus for status · collapse a pending approval · flash, bounce, or play sounds to get attention · shrink badges to icons · claim a mark that was not drawn · show two HUDs on two monitors · let "always on" become "always in the way".

## 9. Open choices for Yasir

1. **Default position:** top-center (recommended, HUD-like) or top-right (where the bar lives today)?
2. **Resting size:** pure glyph pill (~120 px, recommended) or glyph + "DeskAlly" wordmark (~150 px)?
3. **Idle dimming:** 55% after 10 s (recommended), or always full opacity?
4. **Approval focus:** gentle focus after 800 ms idle typing (recommended), or never take focus?

---

## Approved defaults — Yasir, 2026-12-26

Yasir approved all recommended defaults:
1. **Position:** top-center.
2. **Resting size:** glyph-only, ~120 px.
3. **Idle dimming:** dim to 55% after 10 s idle.
4. **Approval focus:** gentle focus after 800 ms without typing.
