# AGENTS.md

## Working Rules
- Act directly: no preambles, filler, or restating the prompt.
- Output only minimal diffs or brief 1-2 line status updates; never paste full unchanged files.
- Keep final responses to 3 concise bullets max: changed file paths, test status, next action.
- Do not open files outside the Working Set in `.codex/STATE.md` unless strictly required.

## Automatic Handoff Maintenance (Chat-Only)
- At the end of every completed task, bug fix, or before a provider/thread switch, update only the changed lines in `.codex/STATE.md`:
  - Update checkboxes (`[x]` / `[ ]`).
  - Update `Last Verification Output` with the exact command, exit code, and 1-line pass/fail summary.
  - Set `Immediate Next Action` to the single next edit or verification step.
- If an approach fails or a schema/contract is locked, append 1 bullet to `.codex/DECISIONS.md`.
- Keep `.codex/STATE.md` under 35 lines and avoid rewriting unchanged sections.
