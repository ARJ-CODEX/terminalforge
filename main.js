'use strict';
/* TerminalForge main process by A.R.J. Sandboxed renderer, narrow validated
   IPC, no shell execution, single instance, children and plans cleaned up
   on quit. Fully offline. */
const { app, BrowserWindow, ipcMain, shell, clipboard, dialog } = require('electron');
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
  const tmp = settingsPath() + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 10); // unique: concurrent saves never overwrite each other
  await fsp.writeFile(tmp, JSON.stringify(settings, null, 2), { mode: 0o600 });
  await fsp.rename(tmp, settingsPath());
  return settings;
}


/* ---------- Back/close law (2026-12-17) ----------
   Closing the window from the root screen always asks Stay/Exit first
   (Stay is the default). Unsaved data or a running operation gets
   stronger wording naming exactly what would be lost or stopped.
   Cleanup (child processes, timers, auto-revert/restore) runs only
   after Exit is confirmed, so a confirmed exit leaves no zombie or
   orphaned processes behind. Internal navigation stays immediate
   unless unsaved data or a running operation is involved. */
let arjAllowClose = false;
let arjClosePromptOpen = false;
const arjMainCloseState = () => engine._children && engine._children.size
    ? { running: true, detail: 'A detection command is still running and will be stopped.' } : null;
const arjCleanupBeforeExit = () => { engine.killAllChildren(); };
async function arjRendererCloseState(target) {
  try {
    if (!target || target.isDestroyed() || target.webContents.isDestroyed()) return null;
    return await Promise.race([
      target.webContents.executeJavaScript(
        'window.__arjCloseState ? window.__arjCloseState() : null'),
      new Promise(resolve => setTimeout(() => resolve(null), 1500)),
    ]);
  } catch { return null; }
}
function installCloseGuard(target) {
  target.on('close', event => {
    if (arjAllowClose) return;
    event.preventDefault();
    if (arjClosePromptOpen) return;
    arjClosePromptOpen = true;
    void (async () => {
      try {
        const states = [await arjRendererCloseState(target)];
        try { states.push(arjMainCloseState ? arjMainCloseState() : null); } catch {}
        const details = [];
        let dirty = false;
        let running = false;
        for (const state of states) {
          if (!state || typeof state !== 'object') continue;
          if (state.dirty) dirty = true;
          if (state.running) running = true;
          if (typeof state.detail === 'string' && state.detail.trim() &&
              !details.includes(state.detail.trim())) details.push(state.detail.trim());
        }
        const atRisk = dirty || running || details.length > 0;
        const { response } = await dialog.showMessageBox(target, {
          type: atRisk ? 'warning' : 'question',
          title: 'Exit TerminalForge?',
          message: atRisk
            ? 'Exit TerminalForge and discard or stop what is in progress?'
            : 'Exit TerminalForge?',
          detail: details.length ? details.join('\n\n')
            : 'Choose Stay to keep using TerminalForge, or Exit to close it.',
          buttons: ['Stay', 'Exit'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (response !== 1) return;
        try { await arjCleanupBeforeExit(); } catch {}
        arjAllowClose = true;
        if (!target.isDestroyed()) target.close();
      } finally {
        arjClosePromptOpen = false;
      }
    })();
  });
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
  installCloseGuard(win);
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
