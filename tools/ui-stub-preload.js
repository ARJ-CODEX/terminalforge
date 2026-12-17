'use strict';
/* TerminalForge UI smoke stub by A.R.J. Seeded hostile data, no filesystem.
   Long unbroken shell/terminal names, paths, versions, environment values
   and huge counts double as the visual-overflow audit seed (2026-12-17). */
const { contextBridge } = require('electron');
const LONG = 'extremely-long-unbroken-hostile-label-that-must-never-overflow-its-frame-0123456789';

const detect = {
  home: '/home/user', currentShell: '/opt/' + LONG + '/bash-' + LONG,
  currentTerm: 'xterm-256color-' + LONG,
  shells: [
    { name: 'bash-' + LONG, path: '/usr/bin/' + LONG + '/bash', installed: true,
      version: 'GNU bash, version 5.2.21(1)-release ' + LONG },
    { name: 'zsh', path: '/usr/bin/zsh', installed: true, version: 'zsh 5.9 ' + LONG },
    { name: 'fish', path: null, installed: false, version: '' },
  ],
  terminals: [
    { name: 'gnome-terminal-' + LONG, label: 'GNOME Terminal ' + LONG,
      path: '/usr/bin/' + LONG + '/gnome-terminal', installed: true,
      version: 'GNOME Terminal 3.52.0 ' + LONG },
    { name: 'xterm', label: 'xterm', path: null, installed: false, version: '' },
  ],
  etcShells: ['/bin/bash', '/opt/' + LONG + '/bin/' + LONG],
  profiles: [
    { name: '.bashrc', exists: true, size: 123456789012, blocked: '' },
    { name: '.zshrc', exists: true, size: 987654321098, blocked: '' },
    { name: '.profile', exists: false, size: 0, blocked: '' },
    { name: '.bash_profile', exists: false, size: 0, blocked: '' },
    { name: '.zprofile', exists: false, size: 0, blocked: LONG + ' ' + LONG },
  ],
  histories: [
    { name: '.bash_history', exists: true, size: 123456789012, blocked: '' },
    { name: '.zsh_history', exists: false, size: 0, blocked: '' },
  ],
  environment: {
    shown: [
      { name: 'SHELL', value: '/bin/bash-' + LONG },
      { name: 'TERM', value: 'xterm-256color-' + LONG },
      { name: LONG, value: LONG + '/' + LONG },
    ],
    pathEntries: ['/usr/local/bin', '/opt/' + LONG + '/bin/' + LONG, '/bin'],
    totalVariables: 123456789, hiddenSecretLike: 1234567,
  },
};

contextBridge.exposeInMainWorld('terminalForge', {
  detect: async () => detect,
  profileView: async file => ({
    ok: true, name: file, exists: true, size: 123456789012, lineCount: 987654321,
    truncated: false,
    text: "# profile\nexport EDITOR=nano\nalias ll='ls -la'\n" +
      "alias evil='<script>alert(1)</script>'\n" +
      'export PATH=/opt/' + LONG + '/bin:$PATH # ' + LONG + '\n',
    aliases: [
      { name: 'll', command: 'ls -la --color=auto ' + LONG, lineNumber: 3, raw: "alias ll='ls -la'" },
      { name: 'evil', command: '<script>alert(1)</script>', lineNumber: 4, raw: "alias evil='<script>alert(1)</script>'" },
      { name: LONG, command: LONG + ' ' + LONG, lineNumber: 123456789, raw: 'alias long' },
    ],
    envLines: [
      { name: 'EDITOR', value: 'nano', secret: false, lineNumber: 2 },
      { name: LONG, value: LONG + '/' + LONG, secret: false, lineNumber: 987654321 },
    ],
  }),
  planEdit: async (file, edit) => {
    if (edit.kind === 'alias-add' && /[;\s]/.test(edit.name)) {
      return { ok: false, error: 'Alias name is not allowed.' };
    }
    return {
      ok: true, token: 'a'.repeat(48), file, existed: true,
      added: edit.kind === 'alias-remove' ? [] : ["alias ll='ls -la' # " + LONG],
      removed: edit.kind === 'alias-remove' ? ["alias ll='ls -la'"] : [],
      confirmPhrase: 'APPLY',
      note: 'A backup copy of ' + file + ' will be written next to it before this change. ' + LONG,
    };
  },
  applyEdit: async (_token, confirm) => confirm === 'APPLY'
    ? { ok: true, file: '.bashrc', backupPath: '/home/user/.bashrc.terminalforge-backup-' + LONG, created: false }
    : { ok: false, error: 'Type APPLY exactly to confirm this change.' },
  history: async () => ({
    ok: true,
    reports: [
      { name: '.bash_history', exists: true, size: 123456789012,
        stats: { total: 123456789, unique: 98765432, distinctCommands: 7654321,
          averageLength: 1234567.5, longestLength: 987654,
          top: [{ command: 'git', count: 123456789 }, { command: 'ls', count: 98765432 },
                { command: LONG, count: 7654321 },
                { command: '<script>alert(1)</script>', count: 5 }] } },
      { name: '.zsh_history', exists: false, size: 0, stats: null },
    ],
  }),
  planClearHistory: async file => ({
    ok: true, token: 'b'.repeat(48), file, size: 123456789012, entries: 123456789,
    confirmPhrase: 'CLEAR HISTORY', note: 'A backup copy will be written first. ' + LONG,
  }),
  applyClearHistory: async (_token, confirm) => confirm === 'CLEAR HISTORY'
    ? { ok: true, file: '.bash_history', backupPath: '/home/user/.bash_history.terminalforge-backup-' + LONG }
    : { ok: false, error: 'Type CLEAR HISTORY exactly to confirm.' },
  catalog: async () => ({
    prompts: [
      { id: 'forge-gold', name: 'Forge Gold ' + LONG, shell: 'bash',
        ps1: '\\u@\\h:' + LONG + '\\$ ', preview: 'user@host:~/' + LONG + '$ ' },
      { id: 'zsh-forge', name: 'Forge Gold (zsh)', shell: 'zsh',
        ps1: '%n@%m:%~%# ', preview: 'user@host:~/projects% ' },
    ],
    schemes: [
      { id: 'forge-black', name: 'Forge Black ' + LONG, background: '#0a0a0c',
        foreground: '#f2e9d8', cursor: '#e8b33c',
        ansi: ['#1c1c22', '#e0232e', '#7fc96b', '#e8b33c', '#4d7dd1', '#b45fd1', '#3fb8b2', '#d8cdb4'] },
      { id: 'forge-ember', name: 'Forge Ember', background: '#140a08',
        foreground: '#f5e3c8', cursor: '#ff4d55',
        ansi: ['#2a1712', '#ff4d55', '#a8c66c', '#f0c04a', '#6d8fd1', '#d16da8', '#5fc4b8', '#e8d8bc'] },
    ],
    fonts: ['JetBrains Mono ' + LONG, 'DejaVu Sans Mono', 'Ubuntu Mono'],
    profileFiles: ['.bashrc', '.zshrc', '.profile', '.bash_profile', '.zprofile'],
  }),
  copy: async () => ({ ok: true }),
  settingsGet: async () => ({ reducedMotion: false, defaultProfile: '.bashrc', fontSize: 15 }),
  settingsSet: async s => s,
  openGithub: async () => {},
});
