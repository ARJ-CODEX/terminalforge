'use strict';
/* TerminalForge preload by A.R.J. Narrow, explicit bridge only. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('terminalForge', {
  detect: () => ipcRenderer.invoke('tf:detect'),
  profileView: file => ipcRenderer.invoke('tf:profile-view', { file }),
  planEdit: (file, edit) => ipcRenderer.invoke('tf:plan-edit', { file, edit }),
  applyEdit: (token, confirm) => ipcRenderer.invoke('tf:apply-edit', { token, confirm }),
  history: () => ipcRenderer.invoke('tf:history'),
  planClearHistory: file => ipcRenderer.invoke('tf:plan-clear-history', { file }),
  applyClearHistory: (token, confirm) =>
    ipcRenderer.invoke('tf:apply-clear-history', { token, confirm }),
  catalog: () => ipcRenderer.invoke('tf:catalog'),
  copy: text => ipcRenderer.invoke('tf:copy', { text }),
  settingsGet: () => ipcRenderer.invoke('tf:settings-get'),
  settingsSet: s => ipcRenderer.invoke('tf:settings-set', s),
  openGithub: () => ipcRenderer.invoke('tf:open-github'),
});
