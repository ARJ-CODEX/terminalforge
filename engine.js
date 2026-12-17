'use strict';
/* TerminalForge engine by A.R.J. All filesystem and process work lives here,
   in the main process. Rules: writes stay inside the user's home directory,
   symlinks that escape home are refused, every edit is planned first with an
   exact preview and a single-use plan token, a backup is written before any
   change, profiles are never executed, and child processes are tracked and
   killed on quit. No shell string execution anywhere: execFile with fixed
   argument arrays only. */
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const core = require('./core');

const children = new Set();
let applying = false; // one profile/history mutation at a time
const plans = new Map();
const PLAN_TTL_MS = 5 * 60 * 1000;

/* Process runner (GameBoostForge similar-bug audit, 2026-12-17).
   A wrapper that settles only on 'close' hangs forever when a grandchild
   inherits the stdout/stderr pipes, and killing only the direct child
   orphans that grandchild. This runner spawns the child in its own
   process group, settles on 'exit' after a short pipe-drain grace (or on
   'close', whichever comes first), group-kills any pipe-holding
   grandchild, and on timeout escalates SIGTERM -> SIGKILL to the whole
   group and always settles. */
function killProcessGroup(child, signal) {
  if (!child) return false;
  if (child.pid != null) {
    try { process.kill(-child.pid, signal); return true; } catch {}
  }
  try { return child.kill(signal); } catch { return false; }
}
function runProcess(cmd, args, opts = {}) {
  const { spawn } = require('child_process');
  const timeoutMs = opts.timeoutMs == null ? 30000 : opts.timeoutMs;
  const maxBuffer = opts.maxBuffer || 4_000_000;
  return new Promise(resolve => {
    let out = '', err = '', done = false, timedOut = false;
    let exitCode = null, exitSignal = null, spawnError = null;
    let child = null;
    const timers = [];
    const later = (ms, fn) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
    function settle() {
      if (done) return; done = true;
      for (const t of timers) clearTimeout(t);
      if (child) {
        try { if (child.stdout) child.stdout.destroy(); } catch {}
        try { if (child.stderr) child.stderr.destroy(); } catch {}
      }
      if (opts.onSettle && child) { try { opts.onSettle(child); } catch {} }
      resolve({ code: spawnError ? -1 : (exitCode == null ? -1 : exitCode),
        signal: exitSignal, out, err: spawnError || err, timedOut,
        maxBufferExceeded: !!settle.maxBufferExceeded });
    }
    try {
      child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'],
        shell: false, detached: true, env: opts.env || process.env,
        windowsHide: true });
    } catch (e) { spawnError = String(e && e.message || e); return settle(); }
    if (opts.onSpawn) { try { opts.onSpawn(child); } catch {} }
    if (child.stdout) child.stdout.on('data', d => {
      if (opts.onStdout) { try { opts.onStdout(d); } catch {} }
      else if (out.length < maxBuffer) out += d;
      if (!opts.onStdout && out.length >= maxBuffer && !settle.maxBufferExceeded) {
        settle.maxBufferExceeded = true;
        killProcessGroup(child, 'SIGTERM');
        later(500, () => killProcessGroup(child, 'SIGKILL'));
        later(1200, settle);
      }
    });
    if (child.stderr) child.stderr.on('data', d => {
      const text = d.toString();
      if (err.length < 400_000) err += text;
      if (opts.onStderr) { try { opts.onStderr(text); } catch {} }
    });
    child.on('error', e => { spawnError = String(e && e.message || e); settle(); });
    child.on('exit', (code, signal) => {
      exitCode = code; exitSignal = signal;
      /* 'close' normally follows at once (pipes drained). If it does not,
         a grandchild is holding the pipes: kill the whole group so it is
         not orphaned, then settle without waiting for 'close'. */
      later(200, () => {
        killProcessGroup(child, 'SIGTERM');
        later(300, () => { killProcessGroup(child, 'SIGKILL'); settle(); });
      });
    });
    child.on('close', (code, signal) => {
      if (exitCode == null) exitCode = code;
      if (!exitSignal) exitSignal = signal;
      settle();
    });
    if (timeoutMs > 0) {
      later(timeoutMs, () => {
        timedOut = true;
        killProcessGroup(child, 'SIGTERM');
        later(700, () => killProcessGroup(child, 'SIGKILL'));
        later(1600, settle); // never hang, even if exit never arrives
      });
    }
  });
}
/* Bounded group kill for quit paths: SIGTERM every group, wait briefly,
   SIGKILL survivors, wait briefly again. Always resolves. */
async function killGroupsAndWait(children, { termMs = 700, killMs = 500 } = {}) {
  const list = [...children].filter(c => c && c.exitCode == null && !c.__arjExited);
  if (!list.length) return;
  const exited = list.map(c => new Promise(res => {
    if (c.exitCode != null) return res();
    const done = () => { c.__arjExited = true; res(); };
    c.once('exit', done); c.once('error', done);
  }));
  for (const c of list) killProcessGroup(c, 'SIGTERM');
  await Promise.race([Promise.all(exited), new Promise(r => setTimeout(r, termMs))]);
  const survivors = list.filter(c => !c.__arjExited && c.exitCode == null);
  for (const c of survivors) killProcessGroup(c, 'SIGKILL');
  if (survivors.length) {
    await Promise.race([Promise.all(exited), new Promise(r => setTimeout(r, killMs))]);
  }
}

/* Bounded quit cleanup: group SIGTERM, wait, group SIGKILL survivors.
   Returns a promise the back-law close guard awaits; never hangs. */
async function killAllChildren() {
  plans.clear();
  const list = [...children];
  await killGroupsAndWait(list);
  children.clear();
}

function homeDir() {
  return process.env.TERMINALFORGE_HOME || os.homedir();
}

function isInside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}

/* Resolve an allowlisted file inside home. Refuses symlinks whose real target
   escapes home, directories, and anything not on the allowlist. */
async function resolveHomeFile(home, name, allowlist) {
  if (!allowlist.includes(name)) return { ok: false, error: 'File is not on the allowed list.' };
  let realHome;
  try { realHome = await fsp.realpath(home); }
  catch { return { ok: false, error: 'Home directory is not accessible.' }; }
  const target = path.join(realHome, name);
  let stat;
  try { stat = await fsp.lstat(target); }
  catch (e) {
    if (e && e.code === 'ENOENT') return { ok: true, exists: false, path: target, realHome };
    return { ok: false, error: 'Cannot access ' + name + '.' };
  }
  if (stat.isSymbolicLink()) {
    let real;
    try { real = await fsp.realpath(target); }
    catch { return { ok: false, error: name + ' is a broken symbolic link; refusing to use it.' }; }
    if (!isInside(realHome, real)) {
      return { ok: false, error: name + ' is a symbolic link pointing outside your home directory; refusing to use it.' };
    }
    const realStat = await fsp.stat(real).catch(() => null);
    if (!realStat || !realStat.isFile()) return { ok: false, error: name + ' is not a regular file.' };
    return { ok: true, exists: true, path: real, linkPath: target, realHome, size: realStat.size, mode: realStat.mode };
  }
  if (!stat.isFile()) return { ok: false, error: name + ' is not a regular file.' };
  return { ok: true, exists: true, path: target, realHome, size: stat.size, mode: stat.mode };
}

async function readHomeFile(home, name, allowlist, maxBytes) {
  const resolved = await resolveHomeFile(home, name, allowlist);
  if (!resolved.ok) return resolved;
  if (!resolved.exists) return { ok: true, exists: false, name, text: '', size: 0 };
  if (resolved.size > maxBytes) {
    return { ok: false, error: name + ' is larger than the safety limit (' +
      core.formatNumber(maxBytes) + ' bytes); refusing to load it.' };
  }
  const text = await fsp.readFile(resolved.path, 'utf8');
  return { ok: true, exists: true, name, text, size: resolved.size, path: resolved.path, mode: resolved.mode };
}

function backupStamp(date) {
  const d = date || new Date();
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
    p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
}

/* Write a backup next to the original, inside home only, never overwriting. */
async function writeBackup(filePath, content) {
  const base = filePath + '.terminalforge-backup-' + backupStamp();
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : base + '-' + i;
    try {
      await fsp.writeFile(candidate, content, { flag: 'wx', mode: 0o600 });
      return candidate;
    } catch (e) {
      if (e && e.code === 'EEXIST') continue;
      throw e;
    }
  }
  throw new Error('Could not create a unique backup file name.');
}

async function atomicWrite(filePath, content, mode) {
  const tmp = filePath + '.terminalforge-tmp-' + crypto.randomBytes(6).toString('hex');
  try {
    await fsp.writeFile(tmp, content, { flag: 'wx', mode: mode ? (mode & 0o777) : 0o600 });
    await fsp.rename(tmp, filePath);
  } catch (e) {
    await fsp.unlink(tmp).catch(() => {});
    throw e;
  }
}

function prunePlans() {
  const now = Date.now();
  for (const [token, plan] of plans) {
    if (plan.expiresAt < now) plans.delete(token);
  }
}

function storePlan(plan) {
  prunePlans();
  const token = crypto.randomBytes(24).toString('hex');
  plans.set(token, { ...plan, expiresAt: Date.now() + PLAN_TTL_MS });
  return token;
}

function takePlan(token, kind) {
  prunePlans();
  if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) {
    return { ok: false, error: 'Invalid plan token. Preview the change again.' };
  }
  const plan = plans.get(token);
  if (!plan || plan.kind !== kind) {
    return { ok: false, error: 'This preview has expired or was already used. Preview the change again.' };
  }
  plans.delete(token); // single use, even if applying fails
  return { ok: true, plan };
}

/* Read back the WHOLE written file and compare its hash with the intended
   content (never a first-line/first-bytes sample). */
async function verifyWritten(home, name, allowlist, expectedText) {
  const resolved = await resolveHomeFile(home, name, allowlist);
  if (!resolved.ok || !resolved.exists) return false;
  try {
    const text = await fsp.readFile(resolved.path, 'utf8');
    return crypto.createHash('sha256').update(text).digest('hex') ===
      crypto.createHash('sha256').update(expectedText).digest('hex');
  } catch { return false; }
}

/* ---- Detection (read-only) ---- */

function findOnPath(name, pathValue) {
  const dirs = String(pathValue || '').split(':').filter(d => path.isAbsolute(d));
  for (const extra of ['/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin', '/snap/bin']) {
    if (!dirs.includes(extra)) dirs.push(extra);
  }
  for (const dir of dirs.slice(0, 64)) {
    const candidate = path.join(dir, name);
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      }
    } catch { /* keep looking */ }
  }
  return null;
}

function runVersion(executable, args) {
  return runProcess(executable, args, {
    timeoutMs: 2000, maxBuffer: 64 * 1024,
    env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C' },
    onSpawn: child => children.add(child),
    onSettle: child => children.delete(child),
  }).then(r => String(r.out || r.err || '').split('\n')
    .map(x => x.trim()).filter(Boolean)[0]?.slice(0, 160) || '');
}

async function detect(home) {
  const pathValue = process.env.PATH || '';
  const shells = [];
  for (const name of core.SHELLS) {
    const found = findOnPath(name, pathValue);
    let version = '';
    if (found && core.SHELL_VERSION_ARGS[name]) {
      version = await runVersion(found, core.SHELL_VERSION_ARGS[name]);
    }
    shells.push({ name, path: found, installed: !!found, version });
  }
  const terminals = [];
  for (const term of core.TERMINALS) {
    const found = findOnPath(term.name, pathValue);
    let version = '';
    if (found && term.versionArgs) version = await runVersion(found, term.versionArgs);
    terminals.push({ name: term.name, label: term.label, path: found, installed: !!found, version });
  }
  let etcShells = [], etcShellsTruncated = false, etcShellsTotal = 0;
  try {
    const meta = core.parseEtcShellsMeta(await fsp.readFile('/etc/shells', 'utf8'));
    etcShells = meta.shells; etcShellsTruncated = meta.truncated; etcShellsTotal = meta.total;
  } catch { etcShells = []; }
  const profiles = [];
  for (const name of core.PROFILE_FILES) {
    const resolved = await resolveHomeFile(home, name, core.PROFILE_FILES);
    profiles.push({
      name,
      exists: !!(resolved.ok && resolved.exists),
      size: resolved.ok && resolved.exists ? resolved.size : 0,
      blocked: resolved.ok ? '' : resolved.error,
    });
  }
  const histories = [];
  for (const name of core.HISTORY_FILES) {
    const resolved = await resolveHomeFile(home, name, core.HISTORY_FILES);
    histories.push({
      name,
      exists: !!(resolved.ok && resolved.exists),
      size: resolved.ok && resolved.exists ? resolved.size : 0,
      blocked: resolved.ok ? '' : resolved.error,
    });
  }
  return {
    home, currentShell: process.env.SHELL || '', currentTerm: process.env.TERM || '',
    shells, terminals, etcShells, etcShellsTruncated, etcShellsTotal, profiles, histories,
    environment: core.environmentSummary(process.env),
  };
}

/* ---- Profiles ---- */

async function viewProfile(home, name) {
  const read = await readHomeFile(home, name, core.PROFILE_FILES, core.MAX_PROFILE_BYTES);
  if (!read.ok) return read;
  const lines = read.exists ? read.text.split('\n') : [];
  return {
    ok: true, name, exists: read.exists, size: read.size,
    lineCount: read.exists ? lines.length : 0,
    text: read.text.slice(0, 200000),
    truncated: read.text.length > 200000,
    aliases: core.parseAliases(read.text),
    envLines: core.parseEnvLines(read.text),
  };
}

async function planEdit(home, input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid request.' };
  const { file, edit } = input;
  const read = await readHomeFile(home, file, core.PROFILE_FILES, core.MAX_PROFILE_BYTES);
  if (!read.ok) return read;
  const planned = core.planProfileEdit(read.text, edit);
  if (!planned.ok) return planned;
  const token = storePlan({
    kind: 'profile-edit', file, edit,
    originalHash: crypto.createHash('sha256').update(read.text).digest('hex'),
    newText: planned.newText, existed: read.exists,
  });
  return {
    ok: true, token, file, existed: read.exists,
    added: planned.added, removed: planned.removed,
    confirmPhrase: 'APPLY',
    note: read.exists
      ? 'A backup copy of ' + file + ' will be written next to it before this change.'
      : file + ' does not exist yet and will be created.',
  };
}

async function applyEdit(home, input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid request.' };
  if (input.confirm !== 'APPLY') {
    return { ok: false, error: 'Type APPLY exactly to confirm this change.' };
  }
  if (applying) return { ok: false, error: 'Another change is being applied. Wait for it to finish, then confirm again (your preview is kept).' };
  applying = true;
  try { return await applyEditInner(home, input); }
  finally { applying = false; }
}
async function applyEditInner(home, input) {
  const taken = takePlan(input.token, 'profile-edit');
  if (!taken.ok) return taken;
  const plan = taken.plan;
  const read = await readHomeFile(home, plan.file, core.PROFILE_FILES, core.MAX_PROFILE_BYTES);
  if (!read.ok) return read;
  const nowHash = crypto.createHash('sha256').update(read.text).digest('hex');
  if (nowHash !== plan.originalHash || read.exists !== plan.existed) {
    return { ok: false, error: plan.file + ' changed since the preview. Preview the change again; nothing was written.' };
  }
  const resolved = await resolveHomeFile(home, plan.file, core.PROFILE_FILES);
  if (!resolved.ok) return resolved;
  let backupPath = '';
  if (read.exists) backupPath = await writeBackup(resolved.path, read.text);
  await atomicWrite(resolved.path, plan.newText, read.mode);
  const verified = await verifyWritten(home, plan.file, core.PROFILE_FILES, plan.newText);
  if (!verified) {
    return { ok: false, backupPath, error: plan.file +
      ' was written but read-back verification failed; check the file and its backup before relying on it.' };
  }
  return { ok: true, file: plan.file, backupPath, created: !read.exists, verified: true };
}

/* ---- History ---- */

async function historyReport(home) {
  const reports = [];
  for (const name of core.HISTORY_FILES) {
    const read = await readHomeFile(home, name, core.HISTORY_FILES, core.MAX_HISTORY_BYTES);
    if (!read.ok) { reports.push({ name, exists: false, error: read.error }); continue; }
    reports.push({
      name, exists: read.exists, size: read.size,
      stats: read.exists ? core.historyStats(read.text, 15) : null,
    });
  }
  return { ok: true, reports };
}

async function planClearHistory(home, input) {
  const name = input && input.file;
  const read = await readHomeFile(home, name, core.HISTORY_FILES, core.MAX_HISTORY_BYTES);
  if (!read.ok) return read;
  if (!read.exists) return { ok: false, error: name + ' does not exist; there is nothing to clear.' };
  const stats = core.historyStats(read.text, 5);
  const token = storePlan({
    kind: 'clear-history', file: name,
    originalHash: crypto.createHash('sha256').update(read.text).digest('hex'),
  });
  return {
    ok: true, token, file: name, size: read.size, entries: stats.total,
    confirmPhrase: 'CLEAR HISTORY',
    note: 'A backup copy will be written next to ' + name + ' before it is emptied. ' +
      'Note: a shell that is currently running may write its in-memory history back when it exits.',
  };
}

async function applyClearHistory(home, input) {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Invalid request.' };
  if (input.confirm !== 'CLEAR HISTORY') {
    return { ok: false, error: 'Type CLEAR HISTORY exactly to confirm.' };
  }
  if (applying) return { ok: false, error: 'Another change is being applied. Wait for it to finish, then confirm again (your preview is kept).' };
  applying = true;
  try { return await applyClearHistoryInner(home, input); }
  finally { applying = false; }
}
async function applyClearHistoryInner(home, input) {
  const taken = takePlan(input.token, 'clear-history');
  if (!taken.ok) return taken;
  const plan = taken.plan;
  const read = await readHomeFile(home, plan.file, core.HISTORY_FILES, core.MAX_HISTORY_BYTES);
  if (!read.ok) return read;
  if (!read.exists) return { ok: false, error: plan.file + ' no longer exists; nothing was written.' };
  const nowHash = crypto.createHash('sha256').update(read.text).digest('hex');
  if (nowHash !== plan.originalHash) {
    return { ok: false, error: plan.file + ' changed since the preview. Preview again; nothing was written.' };
  }
  const resolved = await resolveHomeFile(home, plan.file, core.HISTORY_FILES);
  if (!resolved.ok) return resolved;
  const backupPath = await writeBackup(resolved.path, read.text);
  await atomicWrite(resolved.path, '', read.mode);
  const verified = await verifyWritten(home, plan.file, core.HISTORY_FILES, '');
  if (!verified) {
    return { ok: false, backupPath, error: plan.file +
      ' was emptied but read-back verification failed; check the file and its backup.' };
  }
  return { ok: true, file: plan.file, backupPath, verified: true };
}

module.exports = {
  detect, viewProfile, planEdit, applyEdit, historyReport,
  planClearHistory, applyClearHistory, killAllChildren, homeDir,
  resolveHomeFile, findOnPath, runProcess, killProcessGroup, verifyWritten,
  _plans: plans, _children: children,
};
