'use strict';
/* TerminalForge UI smoke stub by A.R.J. Seeded hostile data, no filesystem. */
const { contextBridge } = require('electron');

const detect = {
  home: '/home/user', currentShell: '/bin/bash', currentTerm: 'xterm-256color',
  shells: [
    { name: 'bash', path: '/usr/bin/bash', installed: true, version: 'GNU bash, version 5.2.21(1)-release' },
    { name: 'zsh', path: '/usr/bin/zsh', installed: true, version: 'zsh 5.9' },
    { name: 'fish', path: null, installed: false, version: '' },
  ],
  terminals: [
    { name: 'gnome-terminal', label: 'GNOME Terminal', path: '/usr/bin/gnome-terminal', installed: true, version: 'GNOME Terminal 3.52.0' },
    { name: 'xterm', label: 'xterm', path: null, installed: false, version: '' },
  ],
  etcShells: ['/bin/bash', '/bin/zsh'],
  profiles: [
    { name: '.bashrc', exists: true, size: 2048, blocked: '' },
    { name: '.zshrc', exists: true, size: 512, blocked: '' },
    { name: '.profile', exists: false, size: 0, blocked: '' },
    { name: '.bash_profile', exists: false, size: 0, blocked: '' },
    { name: '.zprofile', exists: false, size: 0, blocked: '' },
  ],
  histories: [
    { name: '.bash_history', exists: true, size: 8192, blocked: '' },
    { name: '.zsh_history', exists: false, size: 0, blocked: '' },
  ],
  environment: {
    shown: [
      { name: 'SHELL', value: '/bin/bash' },
      { name: 'TERM', value: 'xterm-256color' },
      { name: 'LANG', value: 'en_US.UTF-8' },
    ],
    pathEntries: ['/usr/local/bin', '/usr/bin', '/bin'],
    totalVariables: 42, hiddenSecretLike: 3,
  },
};

contextBridge.exposeInMainWorld('terminalForge', {
  detect: async () => detect,
  profileView: async file => ({
    ok: true, name: file, exists: true, size: 2048, lineCount: 42, truncated: false,
    text: "# profile\nexport EDITOR=nano\nalias ll='ls -la'\nalias evil='<script>alert(1)</script>'\n",
    aliases: [
      { name: 'll', command: 'ls -la', lineNumber: 3, raw: "alias ll='ls -la'" },
      { name: 'evil', command: '<script>alert(1)</script>', lineNumber: 4, raw: "alias evil='<script>alert(1)</script>'" },
    ],
    envLines: [{ name: 'EDITOR', value: 'nano', secret: false, lineNumber: 2 }],
  }),
  planEdit: async (file, edit) => {
    if (edit.kind === 'alias-add' && /[;\s]/.test(edit.name)) {
      return { ok: false, error: 'Alias name is not allowed.' };
    }
    return {
      ok: true, token: 'a'.repeat(48), file, existed: true,
      added: edit.kind === 'alias-remove' ? [] : ["alias ll='ls -la'"],
      removed: edit.kind === 'alias-remove' ? ["alias ll='ls -la'"] : [],
      confirmPhrase: 'APPLY',
      note: 'A backup copy of ' + file + ' will be written next to it before this change.',
    };
  },
  applyEdit: async (_token, confirm) => confirm === 'APPLY'
    ? { ok: true, file: '.bashrc', backupPath: '/home/user/.bashrc.terminalforge-backup-20261216-143005', created: false }
    : { ok: false, error: 'Type APPLY exactly to confirm this change.' },
  history: async () => ({
    ok: true,
    reports: [
      { name: '.bash_history', exists: true, size: 8192,
        stats: { total: 1234, unique: 456, distinctCommands: 78, averageLength: 18.5,
          longestLength: 120,
          top: [{ command: 'git', count: 300 }, { command: 'ls', count: 210 },
                { command: '<script>alert(1)</script>', count: 5 }] } },
      { name: '.zsh_history', exists: false, size: 0, stats: null },
    ],
  }),
  planClearHistory: async file => ({
    ok: true, token: 'b'.repeat(48), file, size: 8192, entries: 1234,
    confirmPhrase: 'CLEAR HISTORY', note: 'A backup copy will be written first.',
  }),
  applyClearHistory: async (_token, confirm) => confirm === 'CLEAR HISTORY'
    ? { ok: true, file: '.bash_history', backupPath: '/home/user/.bash_history.terminalforge-backup-20261216-143005' }
    : { ok: false, error: 'Type CLEAR HISTORY exactly to confirm.' },
  catalog: async () => ({
    prompts: [
      { id: 'forge-gold', name: 'Forge Gold', shell: 'bash',
        ps1: '\\u@\\h:\\w\\$ ', preview: 'user@host:~/projects$ ' },
      { id: 'zsh-forge', name: 'Forge Gold (zsh)', shell: 'zsh',
        ps1: '%n@%m:%~%# ', preview: 'user@host:~/projects% ' },
    ],
    schemes: [
      { id: 'forge-black', name: 'Forge Black', background: '#0a0a0c',
        foreground: '#f2e9d8', cursor: '#e8b33c',
        ansi: ['#1c1c22', '#e0232e', '#7fc96b', '#e8b33c', '#4d7dd1', '#b45fd1', '#3fb8b2', '#d8cdb4'] },
      { id: 'forge-ember', name: 'Forge Ember', background: '#140a08',
        foreground: '#f5e3c8', cursor: '#ff4d55',
        ansi: ['#2a1712', '#ff4d55', '#a8c66c', '#f0c04a', '#6d8fd1', '#d16da8', '#5fc4b8', '#e8d8bc'] },
    ],
    fonts: ['JetBrains Mono', 'DejaVu Sans Mono', 'Ubuntu Mono'],
    profileFiles: ['.bashrc', '.zshrc', '.profile', '.bash_profile', '.zprofile'],
  }),
  copy: async () => ({ ok: true }),
  settingsGet: async () => ({ reducedMotion: false, defaultProfile: '.bashrc', fontSize: 15 }),
  settingsSet: async s => s,
  openGithub: async () => {},
});
