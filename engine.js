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
const { execFile } = require('child_process');
const core = require('./core');

const children = new Set();
const plans = new Map();
const PLAN_TTL_MS = 5 * 60 * 1000;

function killAllChildren() {
  for (const child of children) {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  }
  children.clear();
  plans.clear();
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

/* ---- Detection (read-only) ---- */

function findOnPath(name, pathValue) {
  const dirs = String(pathValue || '').split(':').filter(Boolean);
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
  return new Promise(resolve => {
    let done = false;
    const child = execFile(executable, args, {
      timeout: 2000, maxBuffer: 64 * 1024, windowsHide: true,
      env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'C', LC_ALL: 'C' },
    }, (error, stdout, stderr) => {
      if (done) return;
      done = true;
      children.delete(child);
      const text = String(stdout || stderr || '').split('\n').map(s => s.trim()).filter(Boolean)[0] || '';
      resolve(text.slice(0, 160));
    });
    children.add(child);
    child.on('error', () => {
      if (done) return;
      done = true;
      children.delete(child);
      resolve('');
    });
  });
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
  let etcShells = [];
  try {
    etcShells = core.parseEtcShells(await fsp.readFile('/etc/shells', 'utf8'));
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
    shells, terminals, etcShells, profiles, histories,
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
  return { ok: true, file: plan.file, backupPath, created: !read.exists };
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
  return { ok: true, file: plan.file, backupPath };
}

module.exports = {
  detect, viewProfile, planEdit, applyEdit, historyReport,
  planClearHistory, applyClearHistory, killAllChildren, homeDir,
  resolveHomeFile, findOnPath, _plans: plans, _children: children,
};
