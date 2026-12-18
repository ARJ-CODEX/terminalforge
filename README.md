# TerminalForge

FORGE brand. Owner and author: A.R.J. Official GitHub: https://github.com/ARJ-CODEX — repository: https://github.com/ARJ-CODEX/terminalforge

TerminalForge by A.R.J is a native Linux desktop toolkit for inspecting and
safely adjusting your terminal setup. It works fully offline, needs no
account and no administrator rights, and changes nothing without an exact
preview, a typed confirmation, and a timestamped backup written first.

## Features

- **Terminals and shells detection** — known shells (bash, zsh, fish, sh and
  others) and terminal emulators (GNOME Terminal, Konsole, xterm and others)
  found on your PATH and in standard locations, with version lines where a
  safe version flag exists, plus the login shells listed in `/etc/shells`.
  Detection is read-only.
- **Shell profile viewer** — exact read-only contents of `~/.bashrc`,
  `~/.zshrc`, `~/.profile`, `~/.bash_profile` and `~/.zprofile`, with parsed
  aliases and environment lines. Profiles are never executed.
- **Alias manager** — list, search, add and remove aliases through the
  preview, backup and confirmation flow.
- **Environment line editing** — set `export NAME=value` lines with the same
  safety flow. Command substitution and secret-looking names are refused.
- **Prompt presets** — ready-made PS1 strings for bash and zsh with visual
  previews, copied to the clipboard only.
- **History statistics** — local counts from `~/.bash_history` and
  `~/.zsh_history`: totals, unique commands, most used programs. Clearing a
  history file requires a backup and typing `CLEAR HISTORY`.
- **Environment summary** — an allowlist of terminal-related variables and
  your PATH entries. Secret-looking variables are counted, never shown.
- **Fonts and colour schemes** — monospace font previews with availability
  hints, a size slider, and colour schemes with swatches and a sample
  terminal, copyable as text.
- **Complete in-app Guide**, reduced-motion support, and a Pro and Support
  section that is placeholder architecture only (no checkout, no wallet, no
  prices).

## Safety model

- Writes stay inside your home directory and only touch the allowlisted
  profile and history files. Symbolic links that escape your home are
  refused.
- Every edit is planned first: you see the exact lines added or removed,
  type the confirmation phrase, and a single-use plan token binds the
  confirmation to that exact preview. If the file changed in between, the
  edit is refused and nothing is written.
- A timestamped backup (for example
  `.bashrc.terminalforge-backup-20261216-143005`) is written before any
  change, and the new content is written atomically.
- Sandboxed renderer with context isolation, no Node integration, a narrow
  validated IPC bridge, a content security policy with `connect-src 'none'`,
  and no shell string execution anywhere.
- No telemetry, no network access, no zombie processes: child processes and
  pending plans are cleaned up on quit.

## Install

TerminalForge 1.0.2 is distributed for Linux x86-64 as an AppImage and a
`.deb` package. The packages are **unsigned**; verify them against the
accompanying `SHA256SUMS` file before installing.

- AppImage: `chmod +x TerminalForge-1.0.2-linux-x86_64.AppImage`, then run it.
- Debian/Ubuntu: `sudo apt install ./TerminalForge-1.0.2-linux-amd64.deb`.

## Documentation

See [GUIDE.md](GUIDE.md) for the complete user guide, including setup, every
feature, data safety, troubleshooting and platform notes. The same guide is
available inside the app.

## License

Proprietary. Copyright (c) A.R.J. All rights reserved. See [LICENSE](LICENSE).

Owner and author: A.R.J — https://github.com/ARJ-CODEX

## Download

TerminalForge 1.0.2 for Linux x86-64 (AppImage and `.deb`, unsigned) is published by
A.R.J at https://github.com/ARJ-CODEX/terminalforge/releases — download the
`TerminalForge-1.0.2-linux-x86_64.AppImage` or `TerminalForge-1.0.2-linux-amd64.deb` asset
and verify it against the release `SHA256SUMS` file before running.

## Closing the app

Closing the TerminalForge window always asks first: choose **Stay** to keep using
the app, or **Exit** to close it. Stay is the safe default. If unsaved data
or a running operation could be affected, the dialog says exactly what will
happen before you decide, and cleanup runs only after you confirm Exit, so
no helper processes or timers are left behind.
