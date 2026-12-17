# TerminalForge Lessons

Owner: A.R.J. Recorded during the 1.0.0 build and heavy-testing pass.

## Safety design

- Editing shell profiles is editing code that runs at every login. The
  preview, typed confirmation, single-use plan token, stale-file hash check
  and backup-before-write flow exists so a misclick or a concurrent edit can
  never silently change a profile. The simulation proves each refusal path
  leaves the file byte-identical.
- Single-quote escaping (`'\''`) stores alias commands exactly as typed.
  Environment values additionally refuse command substitution, because an
  `export` line is evaluated when the profile is sourced.
- Symbolic links are the classic home-directory escape: a profile linked to
  outside home must be refused for both reading and writing, not just
  writing. The simulation covers view, edit and outside-file-untouched.
- Secret-looking names are hidden everywhere, including parsed profile
  environment lines, not only the live environment summary. A profile can
  contain a token even when the app never writes one.

## Testing

- Card labels use CSS `text-transform: uppercase`, so `innerText` returns
  the transformed text and a smoke check for the literal label fails.
  Assert on `textContent` for label presence.
- A sandboxed preload cannot `require` local modules. The UI smoke stub
  inlines its catalogue data instead of importing `core.js`.
- History statistics must handle zsh extended history (`: epoch:elapsed;cmd`)
  and bash timestamp comments (`#epoch`), or counts inflate and top commands
  fill with numbers.
- The plan token is consumed even when the confirmation phrase is wrong, so
  a failed attempt cannot be retried against the same preview; the user
  previews again. This is deliberate and covered by the simulation.

## Packaging

- Build with `TMPDIR` on disk, not the small `/tmp` tmpfs, or
  electron-builder runs out of space while assembling the AppImage.
- Packages are unsigned and say so in the release notes; `SHA256SUMS` in
  `release/` is verified with `sha256sum -c` after copying the artifacts.

## Reused from earlier FORGE apps

- Sandboxed renderer, narrow IPC, hamburger drawer with Back/Close,
  reduced-motion handling, icon framing at about 75% of canvas with mask
  tests at 96/64/48/32 px, and the measured Rust-deferral pattern.

## Back/close law (2026-12-17, 1.0.1)

- Root window close previously exited silently. The main process now intercepts `close` (`preventDefault`), asks the renderer for unsaved/running state via `window.__arjCloseState()`, merges main-process state, and shows a native Stay/Exit dialog with Stay as default/cancel. At-risk state for TerminalForge: unsaved alias or environment-line text, or a previewed change that has not been applied.
- Cleanup (child processes, timers, auto-revert/restore where applicable) runs only after Exit is confirmed; a second close attempt while the dialog is open is ignored, and a renderer that does not answer within 1.5 s still gets the plain Stay/Exit prompt.
- Lesson: never let `before-quit` cleanup double as the exit prompt — by then the window is already gone and the user had no choice. Prompt first, clean up second.

## Similar-bug audit (2026-12-17, GameBoostForge patterns)

- **Spawn wrapper:** `execFile` version probes killed only the direct
  child on timeout; a pipe-holding grandchild could delay settlement and
  be orphaned, and quit cleanup was fire-and-forget SIGKILL. Fix:
  `runProcess` in `engine.js` — own process group, settle on `exit`
  after a pipe-drain grace, group SIGTERM→SIGKILL, bounded awaited quit
  cleanup.
- **Concurrent overwrite:** two profile/history applies could both pass
  the stale-hash check and silently overwrite each other; settings saves
  shared one fixed `.tmp` name. Fix: apply mutex (second apply refused,
  token preserved), unique settings temp names. Backups already used
  `wx` unique names and plan tokens are random-keyed — no journal record
  existed to overwrite.
- **CSP:** absent — no `style="..."` attributes; history bars and
  previews use CSSOM, which `style-src 'self'` allows. Regression test
  locks this in.
- **Path guard:** already correct (allowlist + realpath inside home);
  added traversal/symlink-escape tests and made tool lookup ignore
  relative PATH entries.
- **Read-back:** applies had no verification. Fix: full-file read-back
  SHA-256 comparison after every profile/history write.
- **Auto-restore timer:** not applicable (no auto-revert); backups are
  the recovery path and are never overwritten.

## Visual overflow audit (2026-12-17)

- `tools/ui-smoke.js` extended with the hostile-seed overflow audit:
  every view at 800x600, 1024x768, 1280x800, each also at 22px root font
  (plus the retained 420px document check and the alias plan modal at
  800x600/22px); stub now seeds long unbroken shell/terminal names,
  paths, versions, environment values and huge counts. Found: history
  bar-row count column was fixed at 64px, so counts like 123,456,789
  spilled out of the panel at every size; the appearance font `<select>`
  sized to its longest option and overflowed at 420px. Fix: count column
  `minmax(64px,auto)` (52px floor on small screens), controls cap at
  `max-width:100%`/`min-width:0`, search input and grid tracks use
  `min(...,100%)`. Lesson: fixed-width number columns and uncapped
  selects break first under hostile data. Re-audit: 103/103 smoke checks.

- **Permanent-test audit group D 2026-12-17:** claim + whole-file read-back
  already existed; silent caps did not flag truncation (history 200k lines,
  PATH 64, env values 300 chars, /etc/shells 64). Fix: `truncated`/`total`
  flags in core + UI notes. Busy-refusal wording corrected: the plan token
  is kept (claim is taken before the token), but a kept plan whose file
  changed is refused as stale, never overwritten. Regression:
  `tests/permanent-audit.test.mjs`. E1/E2 only; no real shell profile of a
  real Ubuntu user was edited.
