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
