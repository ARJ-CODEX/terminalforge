'use strict';
/* TerminalForge core by A.R.J. Pure parsing and validation: no filesystem,
   no process execution, no network. Everything here is unit-testable and
   fails closed on hostile input. */

const PROFILE_FILES = ['.bashrc', '.zshrc', '.profile', '.bash_profile', '.zprofile'];
const HISTORY_FILES = ['.bash_history', '.zsh_history'];
const SHELLS = ['bash', 'zsh', 'fish', 'sh', 'dash', 'ksh', 'mksh', 'tcsh', 'csh', 'nu', 'elvish', 'xonsh'];
const TERMINALS = [
  { name: 'gnome-terminal', label: 'GNOME Terminal', versionArgs: ['--version'] },
  { name: 'ptyxis', label: 'Ptyxis', versionArgs: ['--version'] },
  { name: 'konsole', label: 'Konsole', versionArgs: ['--version'] },
  { name: 'xfce4-terminal', label: 'Xfce Terminal', versionArgs: ['--version'] },
  { name: 'mate-terminal', label: 'MATE Terminal', versionArgs: ['--version'] },
  { name: 'lxterminal', label: 'LXTerminal', versionArgs: ['--version'] },
  { name: 'tilix', label: 'Tilix', versionArgs: ['--version'] },
  { name: 'terminator', label: 'Terminator', versionArgs: ['--version'] },
  { name: 'alacritty', label: 'Alacritty', versionArgs: ['--version'] },
  { name: 'kitty', label: 'kitty', versionArgs: ['--version'] },
  { name: 'wezterm', label: 'WezTerm', versionArgs: ['--version'] },
  { name: 'foot', label: 'foot', versionArgs: ['--version'] },
  { name: 'blackbox', label: 'Black Box', versionArgs: null },
  { name: 'xterm', label: 'xterm', versionArgs: ['-version'] },
  { name: 'urxvt', label: 'rxvt-unicode', versionArgs: null },
  { name: 'st', label: 'st', versionArgs: null },
];
const SHELL_VERSION_ARGS = {
  bash: ['--version'], zsh: ['--version'], fish: ['--version'], sh: null,
  dash: null, ksh: null, mksh: null, tcsh: ['--version'], csh: null,
  nu: ['--version'], elvish: ['--version'], xonsh: ['--version'],
};
const MAX_PROFILE_BYTES = 1024 * 1024;
const MAX_HISTORY_BYTES = 8 * 1024 * 1024;
const MAX_HISTORY_LINES = 200000;
const SECRET_KEY_RE = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|AUTH|CREDENTIAL|PRIVATE|SESSION|COOKIE|API)/i;
const ENV_ALLOWLIST = ['SHELL', 'TERM', 'COLORTERM', 'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE',
  'EDITOR', 'VISUAL', 'PAGER', 'USER', 'LOGNAME', 'HOME', 'XDG_SESSION_TYPE',
  'XDG_CURRENT_DESKTOP', 'DESKTOP_SESSION', 'WINDOWID', 'COLUMNS', 'LINES', 'HISTFILE',
  'HISTSIZE', 'HISTFILESIZE', 'ZDOTDIR'];

function hasControl(s) {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 32 || c === 127) return true;
  }
  return false;
}

function validateAliasName(name) {
  if (typeof name !== 'string') return { ok: false, error: 'Alias name must be text.' };
  const n = name.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_-]{0,31}$/.test(n)) {
    return { ok: false, error: 'Alias name must start with a letter or underscore and contain only letters, digits, "-" or "_" (maximum 32 characters).' };
  }
  return { ok: true, value: n };
}

function validateAliasCommand(command) {
  if (typeof command !== 'string') return { ok: false, error: 'Alias command must be text.' };
  const c = command.trim();
  if (!c) return { ok: false, error: 'Alias command must not be empty.' };
  if (c.length > 500) return { ok: false, error: 'Alias command is too long (maximum 500 characters).' };
  if (/[\r\n\0]/.test(command) || hasControl(c)) {
    return { ok: false, error: 'Alias command must be a single line without control characters.' };
  }
  return { ok: true, value: c };
}

function validateEnvName(name) {
  if (typeof name !== 'string') return { ok: false, error: 'Variable name must be text.' };
  const n = name.trim();
  if (!/^[A-Z_][A-Z0-9_]{0,63}$/.test(n)) {
    return { ok: false, error: 'Variable name must be uppercase letters, digits and underscores, starting with a letter or underscore.' };
  }
  if (SECRET_KEY_RE.test(n)) {
    return { ok: false, error: 'TerminalForge will not write secret-looking variables into a profile file.' };
  }
  return { ok: true, value: n };
}

function validateEnvValue(value) {
  if (typeof value !== 'string') return { ok: false, error: 'Variable value must be text.' };
  const v = value.trim();
  if (v.length > 500) return { ok: false, error: 'Variable value is too long (maximum 500 characters).' };
  if (/[\r\n\0]/.test(value) || hasControl(v)) {
    return { ok: false, error: 'Variable value must be a single line without control characters.' };
  }
  if (v.includes('$(') || v.includes('`') || v.includes('${')) {
    return { ok: false, error: 'Variable value must not contain command substitution ("$(", "${" or backticks).' };
  }
  return { ok: true, value: v };
}

function shellSingleQuote(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

function aliasLine(name, command) {
  return 'alias ' + name + '=' + shellSingleQuote(command);
}
function envLine(name, value) {
  return 'export ' + name + '=' + shellSingleQuote(value);
}

/* Parse alias definitions. Only plain `alias name=value` lines are reported;
   anything else in the profile is left untouched and never executed. */
function parseAliases(text) {
  const out = [];
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const m = line.match(/^\s*alias\s+([A-Za-z_][A-Za-z0-9_-]*)=(.*)$/);
    if (!m) continue;
    let raw = m[2].trim();
    let value = raw;
    if ((raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) ||
        (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2)) {
      value = raw.slice(1, -1);
      if (raw[0] === "'") value = value.replace(/'\\''/g, "'");
    } else {
      value = raw.split(/\s+#/)[0].trim();
    }
    out.push({ name: m[1], command: value, lineNumber: i + 1, raw: line.trim() });
  }
  return out;
}

function parseEnvLines(text) {
  const out = [];
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (!m) continue;
    let raw = m[2].trim();
    let value = raw;
    if ((raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) ||
        (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2)) {
      value = raw.slice(1, -1);
    }
    out.push({
      name: m[1],
      value: SECRET_KEY_RE.test(m[1]) ? '(hidden: secret-looking name)' : value,
      secret: SECRET_KEY_RE.test(m[1]),
      lineNumber: i + 1,
    });
  }
  return out;
}

/* Build the exact new profile content for an edit, plus the human preview.
   kind: alias-add | alias-remove | env-set. Returns {ok, newText, added,
   removed} or {ok:false,error}. Pure: the caller backs up and writes. */
function planProfileEdit(text, edit) {
  const original = String(text || '');
  const lines = original.split('\n');
  if (!edit || typeof edit !== 'object') return { ok: false, error: 'Invalid edit.' };

  if (edit.kind === 'alias-add') {
    const n = validateAliasName(edit.name);
    if (!n.ok) return n;
    const c = validateAliasCommand(edit.command);
    if (!c.ok) return c;
    const existing = parseAliases(original).find(a => a.name === n.value);
    if (existing) {
      return { ok: false, error: 'Alias "' + n.value + '" already exists on line ' +
        existing.lineNumber + '. Remove it first, then add the new definition.' };
    }
    const line = aliasLine(n.value, c.value);
    const base = original === '' || original.endsWith('\n') ? original : original + '\n';
    return { ok: true, newText: base + line + '\n', added: [line], removed: [] };
  }

  if (edit.kind === 'alias-remove') {
    const n = validateAliasName(edit.name);
    if (!n.ok) return n;
    const existing = parseAliases(original).filter(a => a.name === n.value);
    if (!existing.length) return { ok: false, error: 'Alias "' + n.value + '" was not found in this file.' };
    const drop = new Set(existing.map(a => a.lineNumber - 1));
    const kept = lines.filter((_l, i) => !drop.has(i));
    return {
      ok: true, newText: kept.join('\n'),
      added: [], removed: existing.map(a => a.raw),
    };
  }

  if (edit.kind === 'env-set') {
    const n = validateEnvName(edit.name);
    if (!n.ok) return n;
    const v = validateEnvValue(edit.value);
    if (!v.ok) return v;
    const line = envLine(n.value, v.value);
    const idx = lines.findIndex(l =>
      new RegExp('^\\s*(?:export\\s+)?' + n.value + '=').test(l));
    if (idx >= 0) {
      const removed = [lines[idx].trim()];
      const next = lines.slice();
      next[idx] = line;
      return { ok: true, newText: next.join('\n'), added: [line], removed };
    }
    const base = original === '' || original.endsWith('\n') ? original : original + '\n';
    return { ok: true, newText: base + line + '\n', added: [line], removed: [] };
  }

  return { ok: false, error: 'Unknown edit kind.' };
}

/* History statistics. Handles plain bash history and zsh extended history
   (": <epoch>:<elapsed>;<command>"). Local counting only. */
function historyCommand(line) {
  let s = String(line || '').trim();
  if (!s) return '';
  const ext = s.match(/^:\s*\d+:\d+;(.*)$/);
  if (ext) s = ext[1].trim();
  if (s.startsWith('#') && /^#\d+$/.test(s)) return ''; // bash timestamp comment
  return s;
}

function topWord(command) {
  let parts = command.split(/\s+/).filter(Boolean);
  while (parts.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(parts[0]) ||
         ['sudo', 'command', 'builtin', 'time', 'nice', 'nohup'].includes(parts[0]))) {
    parts = parts.slice(1);
  }
  if (!parts.length) return '';
  let w = parts[0];
  const slash = w.lastIndexOf('/');
  if (slash >= 0) w = w.slice(slash + 1);
  return w.slice(0, 64);
}

function historyStats(text, topN) {
  const limit = Math.min(Math.max(Number(topN) || 15, 1), 50);
  const allLines = String(text || '').split('\n');
  const lines = allLines.slice(0, MAX_HISTORY_LINES);
  const counts = new Map();
  const unique = new Set();
  let total = 0;
  let lengthSum = 0;
  let longest = '';
  for (const raw of lines) {
    const cmd = historyCommand(raw);
    if (!cmd) continue;
    total++;
    unique.add(cmd);
    lengthSum += cmd.length;
    if (cmd.length > longest.length) longest = cmd;
    const w = topWord(cmd);
    if (w) counts.set(w, (counts.get(w) || 0) + 1);
  }
  const top = [...counts.entries()]
    .map(([command, count]) => ({ command, count }))
    .sort((a, b) => b.count - a.count || a.command.localeCompare(b.command, 'en-US'))
    .slice(0, limit);
  return {
    truncated: allLines.length > MAX_HISTORY_LINES,
    totalLines: allLines.length,
    total,
    unique: unique.size,
    distinctCommands: counts.size,
    averageLength: total ? Math.round((lengthSum / total) * 10) / 10 : 0,
    longestLength: longest.length,
    top,
  };
}

/* Environment summary: allowlisted variables only. Secret-looking variable
   names are counted, never shown. */
function environmentSummary(env) {
  const source = env && typeof env === 'object' ? env : {};
  const shown = [];
  for (const key of ENV_ALLOWLIST) {
    if (typeof source[key] === 'string' && source[key] !== '') {
      shown.push({ name: key, value: source[key].slice(0, 300),
        truncated: source[key].length > 300 });
    }
  }
  const allPathEntries = typeof source.PATH === 'string'
    ? source.PATH.split(':').filter(Boolean) : [];
  const pathEntries = allPathEntries.slice(0, 64);
  let secretCount = 0;
  let total = 0;
  for (const key of Object.keys(source)) {
    total++;
    if (SECRET_KEY_RE.test(key)) secretCount++;
  }
  return { shown, pathEntries, pathTruncated: allPathEntries.length > 64,
    pathTotal: allPathEntries.length,
    totalVariables: total, hiddenSecretLike: secretCount };
}

function parseEtcShells(text) {
  return parseEtcShellsMeta(text).shells;
}
function parseEtcShellsMeta(text) {
  const all = String(text || '').split('\n')
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#') && l.startsWith('/') && !hasControl(l));
  return { shells: all.slice(0, 64), truncated: all.length > 64, total: all.length };
}

const PROMPT_PRESETS = [
  { id: 'forge-gold', name: 'Forge Gold', shell: 'bash',
    ps1: "\\[\\e[38;5;220m\\]\\u@\\h\\[\\e[0m\\]:\\[\\e[38;5;196m\\]\\w\\[\\e[0m\\]\\$ ",
    preview: 'user@host:~/projects$ ' },
  { id: 'forge-minimal', name: 'Forge Minimal', shell: 'bash',
    ps1: "\\[\\e[38;5;220m\\]\\W\\[\\e[0m\\] \\[\\e[38;5;196m\\]❯\\[\\e[0m\\] ",
    preview: 'projects ❯ ' },
  { id: 'classic', name: 'Classic Path', shell: 'bash',
    ps1: '\\u@\\h:\\w\\$ ', preview: 'user@host:~/projects$ ' },
  { id: 'two-line', name: 'Two Line', shell: 'bash',
    ps1: "\\[\\e[38;5;220m\\]\\u@\\h\\[\\e[0m\\] \\[\\e[38;5;250m\\]\\w\\[\\e[0m\\]\\n\\[\\e[38;5;196m\\]\\$\\[\\e[0m\\] ",
    preview: 'user@host ~/projects\n$ ' },
  { id: 'time-stamp', name: 'With Clock', shell: 'bash',
    ps1: "[\\t] \\[\\e[38;5;220m\\]\\u\\[\\e[0m\\]:\\W\\$ ",
    preview: '[14:05:09] user:projects$ ' },
  { id: 'exit-status', name: 'Exit Status Aware', shell: 'bash',
    ps1: "\\[\\e[38;5;220m\\]\\W\\[\\e[0m\\] [\\$?] \\$ ",
    preview: 'projects [0] $ ' },
  { id: 'zsh-forge', name: 'Forge Gold (zsh)', shell: 'zsh',
    ps1: '%F{220}%n@%m%f:%F{196}%~%f%# ',
    preview: 'user@host:~/projects% ' },
  { id: 'zsh-minimal', name: 'Forge Minimal (zsh)', shell: 'zsh',
    ps1: '%F{220}%1~%f %F{196}❯%f ',
    preview: 'projects ❯ ' },
];

const COLOR_SCHEMES = [
  { id: 'forge-black', name: 'Forge Black', background: '#0a0a0c', foreground: '#f2e9d8',
    cursor: '#e8b33c', ansi: ['#1c1c22', '#e0232e', '#7fc96b', '#e8b33c', '#4d7dd1', '#b45fd1', '#3fb8b2', '#d8cdb4'] },
  { id: 'forge-ember', name: 'Forge Ember', background: '#140a08', foreground: '#f5e3c8',
    cursor: '#ff4d55', ansi: ['#2a1712', '#ff4d55', '#a8c66c', '#f0c04a', '#6d8fd1', '#d16da8', '#5fc4b8', '#e8d8bc'] },
  { id: 'golden-hour', name: 'Golden Hour', background: '#171207', foreground: '#f6e8c8',
    cursor: '#f6d27a', ansi: ['#2c2110', '#e0232e', '#8fc96b', '#f6d27a', '#5d8fd6', '#c47fd6', '#4fc4bc', '#efe0bc'] },
  { id: 'graphite', name: 'Graphite', background: '#101014', foreground: '#e6e2d8',
    cursor: '#e8b33c', ansi: ['#26262e', '#d64550', '#7fb069', '#e0b34c', '#5b84c4', '#a06bc4', '#4fa8a0', '#cfc9ba'] },
  { id: 'deep-red', name: 'Deep Red', background: '#120608', foreground: '#f2e0d8',
    cursor: '#e0232e', ansi: ['#2a1014', '#ff4d55', '#8fc96b', '#e8b33c', '#6d8fd1', '#c45f8f', '#4fb8b2', '#e0ccc0'] },
  { id: 'midnight-gold', name: 'Midnight Gold', background: '#080a12', foreground: '#ece4d0',
    cursor: '#f6d27a', ansi: ['#161a2a', '#e0232e', '#7fc96b', '#f0c04a', '#5d7dd6', '#9a6bd6', '#3fb8c4', '#d8d2c0'] },
];

const MONO_FONTS = [
  'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'DejaVu Sans Mono',
  'Ubuntu Mono', 'Liberation Mono', 'Noto Sans Mono', 'Hack',
  'Source Code Pro', 'IBM Plex Mono', 'Roboto Mono', 'Inconsolata',
];

function validateSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  return {
    reducedMotion: s.reducedMotion === true,
    defaultProfile: PROFILE_FILES.includes(s.defaultProfile) ? s.defaultProfile : '.bashrc',
    fontSize: Number.isFinite(s.fontSize)
      ? Math.min(28, Math.max(11, Math.round(s.fontSize))) : 15,
  };
}

function validateCopyText(input) {
  if (typeof input !== 'string' || !input || input.length > 4000) {
    return { ok: false, error: 'Nothing to copy.' };
  }
  if (/[\0]/.test(input)) return { ok: false, error: 'Text contains invalid characters.' };
  return { ok: true, value: input };
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

module.exports = {
  PROFILE_FILES, HISTORY_FILES, SHELLS, TERMINALS, SHELL_VERSION_ARGS,
  MAX_PROFILE_BYTES, MAX_HISTORY_BYTES, MAX_HISTORY_LINES,
  PROMPT_PRESETS, COLOR_SCHEMES, MONO_FONTS,
  hasControl, validateAliasName, validateAliasCommand, validateEnvName,
  validateEnvValue, shellSingleQuote, aliasLine, envLine, parseAliases,
  parseEnvLines, planProfileEdit, historyCommand, topWord, historyStats,
  environmentSummary, parseEtcShells, parseEtcShellsMeta, validateSettings, validateCopyText,
  formatNumber,
};
