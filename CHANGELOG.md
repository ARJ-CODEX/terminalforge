# Changelog

## 1.0.2 — 2026-12-18

- Scrollability fix (2026-12-18 audit): the fixed-height navigation
  drawer now scrolls internally (`overflow-y:auto`), so navigation
  items below the window height are reachable at short window heights
  and larger font sizes instead of being clipped with no scroller.
- Confirmation modal scroll fix: the modal now caps its height at
  88vh and scrolls internally (`max-height:88vh;overflow-y:auto`), so a
  tall confirmation dialog no longer clips its buttons off-screen.
- Unsigned Linux x86_64 AppImage and .deb; verify the SHA-256 checksums.

## 1.0.1 — December 17, 2026

- Similar-bug audit hardening: process-group runner with exit-settle and group kill, serialized profile/history applies, full-file read-back SHA-256 verification, relative PATH entries ignored, and unique settings temporary files.
- Permanent-test audit: history/PATH/environment/shell-list caps now report when a list is truncated instead of silently sampling.

- Back/close law: closing the window now asks Stay/Exit first (Stay is the default), with stronger wording naming anything unsaved or still running (unsaved alias or environment-line text, or a previewed change that has not been applied). Cleanup runs only after Exit is confirmed, leaving no zombie or orphaned processes.
- Internal navigation stays immediate unless unsaved data or a running operation would be affected.
- Guide updated in the app and in GUIDE.md. Native Linux AppImage and `.deb` rebuilt, unsigned, with SHA256SUMS.


## 1.0.0 — December 16, 2026

Initial release by A.R.J.

- Shell and terminal emulator detection with versions and `/etc/shells`.
- Read-only profile viewer for `.bashrc`, `.zshrc`, `.profile`,
  `.bash_profile` and `.zprofile`.
- Alias manager and environment line editing with exact preview, typed
  confirmation, single-use plan token and backup before write.
- Prompt presets for bash and zsh (copy only).
- Local history statistics and backup-first history clearing.
- Environment summary with secret-looking variables hidden.
- Font and colour scheme previews.
- Complete in-app Guide and GUIDE.md.
- Native Linux AppImage and `.deb` packages, unsigned, with SHA256SUMS.
