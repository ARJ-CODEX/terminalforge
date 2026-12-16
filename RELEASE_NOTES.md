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
