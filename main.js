'use strict';
/* TerminalForge main process by A.R.J. Sandboxed renderer, narrow validated
   IPC, no shell execution, single instance, children and plans cleaned up
   on quit. Fully offline. */
const { app, BrowserWindow, ipcMain, shell, clipboard } = require('electron');
const fsp = require('fs/promises');
const path = require('path');
const core = require('./core');
const engine = require('./engine');

let win = null;
let settings = core.validateSettings(null);

function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
async function loadSettings() {
  try { settings = core.validateSettings(JSON.parse(await fsp.readFile(settingsPath(), 'utf8'))); }
  catch { settings = core.validateSettings(null); }
  return settings;
}
async function saveSettings(next) {
  settings = core.validateSettings(next);
  await fsp.mkdir(path.dirname(settingsPath()), { recursive: true });
  const tmp = settingsPath() + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(settings, null, 2), { mode: 0o600 });
  await fsp.rename(tmp, settingsPath());
  return settings;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1220, height: 860, minWidth: 380, minHeight: 560,
    backgroundColor: '#0a0a0c', title: 'TerminalForge',
    icon: path.join(__dirname, 'icon-512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('closed', () => { win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(async () => {
    await loadSettings();
    const home = () => engine.homeDir();
    ipcMain.handle('tf:detect', () => engine.detect(home()));
    ipcMain.handle('tf:profile-view', (_e, input) =>
      engine.viewProfile(home(), input && input.file));
    ipcMain.handle('tf:plan-edit', (_e, input) => engine.planEdit(home(), input));
    ipcMain.handle('tf:apply-edit', (_e, input) => engine.applyEdit(home(), input));
    ipcMain.handle('tf:history', () => engine.historyReport(home()));
    ipcMain.handle('tf:plan-clear-history', (_e, input) => engine.planClearHistory(home(), input));
    ipcMain.handle('tf:apply-clear-history', (_e, input) => engine.applyClearHistory(home(), input));
    ipcMain.handle('tf:catalog', () => ({
      prompts: core.PROMPT_PRESETS, schemes: core.COLOR_SCHEMES, fonts: core.MONO_FONTS,
      profileFiles: core.PROFILE_FILES,
    }));
    ipcMain.handle('tf:copy', (_e, input) => {
      const checked = core.validateCopyText(input && input.text);
      if (!checked.ok) return checked;
      clipboard.writeText(checked.value);
      return { ok: true };
    });
    ipcMain.handle('tf:settings-get', () => settings);
    ipcMain.handle('tf:settings-set', (_e, input) => saveSettings(input));
    ipcMain.handle('tf:open-github', () => shell.openExternal('https://github.com/ARJ-CODEX'));
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}
app.on('before-quit', () => engine.killAllChildren());
app.on('window-all-closed', () => {
  engine.killAllChildren();
  if (process.platform !== 'darwin') app.quit();
});
