# TerminalForge Guide

Complete user guide for TerminalForge 1.0.2 by A.R.J. The same guide is available inside the app (Guide view).

## What TerminalForge does

TerminalForge is a Linux desktop tool for inspecting and safely adjusting your terminal setup: installed shells and terminal emulators, shell profile files, aliases, prompt presets, command history statistics, environment variables, and font and colour scheme previews. It works fully offline and never sends your data anywhere.

## Setup

Install the .deb package with your package manager, or make the AppImage executable (chmod +x) and run it. No account, no network connection, and no administrator rights are needed. TerminalForge only reads and writes files inside your own home directory.

## Overview

The Overview shows your current shell and terminal type, how many known shells and terminals were found, which profile and history files exist, and headline history numbers. Use Refresh after installing a new shell or terminal.

## Terminals and Shells

Detection looks for known shells (bash, zsh, fish, sh and others) and terminal emulators (GNOME Terminal, Konsole, xterm and others) on your PATH and in standard system locations. Where a program supports a safe version flag, its version line is shown. Detection is read-only: nothing is launched as a terminal session and no profile file is executed. The list of login shells from /etc/shells is shown when that file is readable.

## Profiles

The Profiles view shows the exact contents of ~/.bashrc, ~/.zshrc, ~/.profile, ~/.bash_profile and ~/.zprofile, read-only, together with the aliases and environment assignments TerminalForge can parse. Viewing never executes the file. If a profile is a symbolic link pointing outside your home directory, TerminalForge refuses to use it.

## Editing aliases and environment lines safely

Every edit follows the same path: you enter the change, TerminalForge shows an exact preview of the lines that will be added or removed, you type APPLY to confirm, and only then is the file written. Before writing, a timestamped backup copy (for example .bashrc.terminalforge-backup-20261216-143005) is created next to the original. If the file changes between preview and confirmation, the edit is refused and nothing is written. To undo, copy the backup back over the profile in your file manager or terminal. Changes take effect in new shell sessions; existing terminals keep their current settings until you open a new one or reload the profile yourself.

## Aliases

The Aliases view lists aliases parsed from the selected profile. You can add a new alias or remove an existing one, always through the preview, backup and confirmation flow. Alias names may contain letters, digits, "-" and "_". Commands must be a single line. TerminalForge writes the command in single quotes so it is stored exactly as typed.

## Environment lines

In the Profiles view you can set an environment variable line such as export EDITOR. Names must be uppercase. Values containing command substitution ("$(", "${" or backticks) are refused, and secret-looking variable names (containing KEY, TOKEN, SECRET and similar words) are never written into a profile.

## Prompt presets

Prompt presets are ready-made PS1 strings for bash and zsh with a visual preview. TerminalForge only copies the string to your clipboard; it never installs it for you. Paste it into your profile yourself, or set it for one session by typing PS1= followed by the quoted string in a terminal, to try it safely first.

## History statistics and privacy

History statistics are counted locally from ~/.bash_history and ~/.zsh_history: total entries, unique commands, average length, and your most used commands. Nothing leaves this device. Clearing history also uses the preview, backup and typed-confirmation flow (type CLEAR HISTORY). Be aware that a shell that is currently running may write its in-memory history back to the file when it exits, so close terminals first if you want the file to stay empty.

## Environment summary

The Environment view shows a fixed allowlist of terminal-related variables (SHELL, TERM, LANG, EDITOR and similar) plus your PATH entries. Variables whose names look secret are counted but never displayed.

## Fonts and colour schemes

The Appearance view previews common monospace fonts (marking which ones your system reports as available), a font size slider, and colour schemes with swatches and a sample terminal. You can copy a scheme as text to apply in your terminal settings yourself. TerminalForge does not modify any terminal emulator configuration files.

## Data safety

All writes stay inside your home directory and only touch the allowlisted profile and history files. Symbolic links that escape your home are refused. Every change creates a backup first and is written atomically, so a crash cannot leave a half-written profile. Settings are stored locally in the application data folder. There is no telemetry, no account, and no network access: the app content security policy blocks all connections.

## Troubleshooting

A shell or terminal shows as not found: it may be installed outside PATH; TerminalForge also checks /usr/local/bin, /usr/bin, /bin and /snap/bin. A profile shows as blocked: it is probably a symbolic link to outside your home directory, which TerminalForge refuses for safety. An edit was refused because the file changed: preview again and confirm the fresh preview. An alias does not work in an open terminal: open a new terminal, or reload the profile yourself with the source command. History numbers look low: some shells only write history when they exit.

## Platform notes

TerminalForge 1.0.2 is a native Linux application distributed as an AppImage and a .deb package for x86-64. The packages are unsigned; verify the SHA256SUMS file that accompanies the release before installing. Dates and numbers are always shown in en-US format. Reduced motion can be enabled in Settings and is also honoured from your system preference.

## Pro and Support

This release is fully usable. A Pro tier and sponsorship path are planned architecture only: there is no checkout, no wallet address, and nothing to pay inside the app. Official details, if published, will appear in an update and in the project repository.

## Restoring a backup

Every change writes a backup next to the original file, named like `.bashrc.terminalforge-backup-20261216-143005`. To undo a change, copy that backup back over the profile or history file in your file manager, or in a terminal with `cp ~/.bashrc.terminalforge-backup-20261216-143005 ~/.bashrc` (adjust the timestamp to your backup). Open a new terminal afterwards so the restored settings take effect.

Owner and author: A.R.J — https://github.com/ARJ-CODEX

## Closing the app

Closing TerminalForge always asks first: choose Stay to keep using the app, or Exit to close it. If something could be lost or interrupted — for example unsaved alias or environment-line text, or a previewed change that has not been applied — the dialog says exactly what will happen before you decide. Stay is the safe default. Cleanup runs only after you confirm Exit, so no helper processes, timers, or half-finished operations are left behind. Moving between views inside the app stays immediate unless unsaved data or a running operation would be affected.
