# TerminalForge 1.0.2

Release date: 2026-12-18. Owner and author: A.R.J.

Scrollability fix release. Native Linux desktop application: AppImage and
.deb (x86_64), **unsigned**; verify downloads against SHA256SUMS before
installing or running.

- Navigation drawer scroll fix: the fixed-height drawer now scrolls
  internally (`overflow-y:auto`), so navigation items below the window
  height are reachable at short window heights and larger font sizes
  instead of being clipped with no scroller.
- Confirmation modal scroll fix: the modal now caps its height at 88vh
  and scrolls internally, so a tall confirmation dialog no longer clips
  its buttons off-screen.
- Assets: `TerminalForge-1.0.2-linux-x86_64.AppImage`, `TerminalForge-1.0.2-linux-amd64.deb`, and `SHA256SUMS`.
- Existing settings and user data are preserved.

## Honest testing status

- Automated test suite: 29 tests, 29 pass, 0 fail (run 2026-12-18 before building).
- Scroll fix verified in the built app.asar of the packaged build.
- Real Ubuntu desktop hardware was **not** tested for this build;
  verification used the automated suite and packaged-file inspection
  in the build environment. The packages are unsigned (no code-signing
  certificate).

---

# TerminalForge 1.0.1 — Release Notes

Release date: December 17, 2026

Permanent-test audit: history/PATH/environment/shell-list caps now report when a list is truncated instead of silently sampling.
Owner and author: A.R.J

Back/close law update: closing the window now asks Stay/Exit first (Stay is the default), with stronger wording naming anything unsaved or still running (unsaved alias or environment-line text, or a previewed change that has not been applied). Cleanup runs only after Exit is confirmed, so no zombie or orphaned processes are left behind. Internal navigation stays immediate unless unsaved data or a running operation would be affected.

Assets: `TerminalForge-1.0.1-linux-x86_64.AppImage`, `TerminalForge-1.0.1-linux-amd64.deb`, and `SHA256SUMS`. Builds are **unsigned**; verify the checksums before running. Existing settings and user data are preserved.

Similar-bug audit hardening: detection commands run in their own process group and are group-killed on timeout/quit (no pipe-holding grandchild can hang or outlive detection), profile/history applies are serialized so concurrent applies cannot overwrite each other, every write is verified by full read-back hash, tool lookup ignores relative PATH entries, and settings saves use unique temporary files.

---

# TerminalForge 1.0.0 — Release Notes

Release date: December 16, 2026
Owner and author: A.R.J

TerminalForge 1.0.0 is the first release of the FORGE terminal toolkit for
Linux. It is a native desktop application distributed as an AppImage and a
`.deb` package for x86-64. There is no web or PWA release.

## What is included

- Detection of installed shells and terminal emulators with paths and
  version lines, plus login shells from `/etc/shells` (read-only).
- Read-only viewer for `~/.bashrc`, `~/.zshrc`, `~/.profile`,
  `~/.bash_profile` and `~/.zprofile`, with parsed aliases and environment
  lines. Profiles are never executed.
- Alias manager (list, search, add, remove) and environment line editing,
  always with an exact preview, a typed confirmation bound to a single-use
  plan token, and a timestamped backup written before any change.
- Prompt presets for bash and zsh with previews, copied to the clipboard
  only.
- Local command history statistics for `~/.bash_history` and
  `~/.zsh_history`, with backup-first history clearing behind a typed
  confirmation.
- Environment summary from a fixed allowlist; secret-looking variables are
  counted, never displayed.
- Monospace font previews with availability hints and colour schemes with
  swatches and a sample terminal.
- Complete in-app Guide (also shipped as GUIDE.md), reduced-motion support,
  hamburger navigation with Back and Close, and a Pro and Support section
  that is placeholder architecture only: no checkout, no wallet address, no
  prices.

## Safety and privacy

Fully offline. Sandboxed renderer, context isolation, no Node integration,
narrow validated IPC, content security policy with `connect-src 'none'`, no
shell string execution, single instance, and no leftover child processes or
timers on quit. Writes stay inside the user's home directory; symbolic links
that escape home are refused.

## Signing status

The AppImage and `.deb` packages are **unsigned**. Verify downloads against
the accompanying `SHA256SUMS` file (`sha256sum -c SHA256SUMS`) before
installing.

## Known limits

- Font availability detection is approximate and depends on the fonts your
  system reports.
- A shell that is still running may write its in-memory history back after
  TerminalForge clears the history file.
- Terminal emulator configuration files are not modified; colour schemes and
  prompts are copy-only by design.
