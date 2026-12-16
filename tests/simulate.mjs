/* TerminalForge seeded fake-home simulation by A.R.J. Exercises real usage
   against a throwaway home directory: detection, profile viewing, alias
   add/remove, environment edits, history statistics and clearing, backups,
   restore, hostile input, symlink escape, stale plans, and cancel paths.
   Run: node tests/simulate.mjs */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../engine.js');

let checks = 0;
let failures = 0;
function check(name, cond, detail = '') {
  checks++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failures++;
}

const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'terminalforge-sim-'));
const outside = await fsp.mkdtemp(path.join(os.tmpdir(), 'terminalforge-out-'));
try {
  // Seed a realistic home.
  await fsp.writeFile(path.join(home, '.bashrc'),
    "# user profile\nexport EDITOR=nano\nalias gs='git status'\n");
  await fsp.writeFile(path.join(home, '.zshrc'),
    "alias ll='ls -la'\nexport MY_TOKEN=secret-value-123\n");
  const historyLines = [];
  for (let i = 0; i < 40; i++) historyLines.push('git status');
  for (let i = 0; i < 25; i++) historyLines.push('ls -la');
  for (let i = 0; i < 10; i++) historyLines.push('sudo apt update');
  historyLines.push('<script>alert(1)</script>');
  await fsp.writeFile(path.join(home, '.bash_history'), historyLines.join('\n') + '\n');
  await fsp.writeFile(path.join(home, '.zsh_history'),
    ': 1700000000:0;vim notes.txt\n: 1700000060:0;vim notes.txt\n: 1700000120:0;cd projects\n');

  // Detection against the fake home (real PATH for shells/terminals).
  const detected = await engine.detect(home);
  check('detect finds bash on this machine',
    detected.shells.find(s => s.name === 'bash').installed === true);
  check('detect reports seeded profiles',
    detected.profiles.find(p => p.name === '.bashrc').exists &&
    detected.profiles.find(p => p.name === '.profile').exists === false);
  check('detect environment hides secrets',
    !JSON.stringify(detected.environment).includes('secret-value-123'));

  // Profile viewing is read-only and parses aliases/env.
  const view = await engine.viewProfile(home, '.zshrc');
  check('profile view parses alias', view.ok && view.aliases[0].name === 'll');
  check('profile view hides secret env value',
    view.ok && !JSON.stringify(view.envLines).includes('secret-value-123'));
  check('profile view rejects non-allowlisted file',
    (await engine.viewProfile(home, '.ssh/id_rsa')).ok === false);
  check('profile view rejects traversal',
    (await engine.viewProfile(home, '../.bashrc')).ok === false);

  // Alias add: plan -> wrong confirm -> cancel path (token consumed) -> replan -> apply.
  const plan1 = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-add', name: 'll', command: 'ls -la' } });
  check('alias add plan shows exact line',
    plan1.ok && plan1.added[0] === "alias ll='ls -la'" && /^[a-f0-9]{48}$/.test(plan1.token));
  const wrongConfirm = await engine.applyEdit(home, { token: plan1.token, confirm: 'yes' });
  check('wrong confirmation phrase refused', wrongConfirm.ok === false);
  check('file unchanged after refused confirm',
    !(await fsp.readFile(path.join(home, '.bashrc'), 'utf8')).includes('alias ll'));
  const plan2 = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-add', name: 'll', command: 'ls -la' } });
  const applied = await engine.applyEdit(home, { token: plan2.token, confirm: 'APPLY' });
  check('alias add applied with backup', applied.ok && fs.existsSync(applied.backupPath),
    applied.backupPath ? path.basename(applied.backupPath) : '');
  const bashrc = await fsp.readFile(path.join(home, '.bashrc'), 'utf8');
  check('alias line written exactly', bashrc.endsWith("alias ll='ls -la'\n"));
  const backupText = await fsp.readFile(applied.backupPath, 'utf8');
  check('backup holds original content', backupText.includes('EDITOR=nano') && !backupText.includes('alias ll'));
  check('plan token is single-use',
    (await engine.applyEdit(home, { token: plan2.token, confirm: 'APPLY' })).ok === false);
  check('duplicate alias refused at plan time',
    (await engine.planEdit(home,
      { file: '.bashrc', edit: { kind: 'alias-add', name: 'll', command: 'ls' } })).ok === false);

  // Restore from backup, then redo the add to continue the journey.
  await fsp.copyFile(applied.backupPath, path.join(home, '.bashrc'));
  check('restore from backup works',
    !(await fsp.readFile(path.join(home, '.bashrc'), 'utf8')).includes('alias ll'));
  const plan3 = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-add', name: 'll', command: 'ls -la' } });
  await engine.applyEdit(home, { token: plan3.token, confirm: 'APPLY' });

  // Alias remove.
  const planRemove = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-remove', name: 'gs' } });
  check('alias remove preview lists removed line',
    planRemove.ok && planRemove.removed[0] === "alias gs='git status'");
  const removed = await engine.applyEdit(home, { token: planRemove.token, confirm: 'APPLY' });
  check('alias remove applied',
    removed.ok && !(await fsp.readFile(path.join(home, '.bashrc'), 'utf8')).includes('alias gs'));

  // Environment line edit in place.
  const planEnv = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'env-set', name: 'EDITOR', value: 'vim' } });
  check('env edit preview shows old and new',
    planEnv.ok && planEnv.removed[0] === 'export EDITOR=nano' &&
    planEnv.added[0] === "export EDITOR='vim'");
  await engine.applyEdit(home, { token: planEnv.token, confirm: 'APPLY' });
  check('env line replaced',
    (await fsp.readFile(path.join(home, '.bashrc'), 'utf8')).includes("export EDITOR='vim'"));

  // Creating a missing profile.
  const planCreate = await engine.planEdit(home,
    { file: '.profile', edit: { kind: 'env-set', name: 'PAGER', value: 'less' } });
  const created = await engine.applyEdit(home, { token: planCreate.token, confirm: 'APPLY' });
  check('missing profile created without backup',
    created.ok && created.created === true && !created.backupPath &&
    (await fsp.readFile(path.join(home, '.profile'), 'utf8')) === "export PAGER='less'\n");

  // Hostile input is rejected and writes nothing.
  const before = await fsp.readFile(path.join(home, '.bashrc'), 'utf8');
  for (const [label, edit] of [
    ['alias name injection', { kind: 'alias-add', name: 'x; rm -rf ~', command: 'ls' }],
    ['alias command newline', { kind: 'alias-add', name: 'ok', command: 'ls\nrm -rf ~' }],
    ['env substitution', { kind: 'env-set', name: 'X', value: '$(rm -rf ~)' }],
    ['env secret name', { kind: 'env-set', name: 'API_KEY', value: 'abc' }],
    ['unknown edit kind', { kind: 'write-anything', name: 'x' }],
  ]) {
    const plan = await engine.planEdit(home, { file: '.bashrc', edit });
    check('hostile rejected: ' + label, plan.ok === false);
  }
  check('hostile attempts wrote nothing',
    (await fsp.readFile(path.join(home, '.bashrc'), 'utf8')) === before);
  check('edit to non-allowlisted file rejected',
    (await engine.planEdit(home,
      { file: '.config/evil', edit: { kind: 'alias-add', name: 'x', command: 'ls' } })).ok === false);

  // Stale plan: file changes between preview and apply.
  const planStale = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-add', name: 'gp', command: 'git pull' } });
  await fsp.appendFile(path.join(home, '.bashrc'), '# edited elsewhere\n');
  const stale = await engine.applyEdit(home, { token: planStale.token, confirm: 'APPLY' });
  check('stale plan refused, nothing written', stale.ok === false &&
    !(await fsp.readFile(path.join(home, '.bashrc'), 'utf8')).includes('alias gp'));

  // Symlink escape is refused for view and edit.
  const outsideFile = path.join(outside, 'evilrc');
  await fsp.writeFile(outsideFile, "alias evil='id'\n");
  await fsp.symlink(outsideFile, path.join(home, '.bash_profile'));
  check('symlink escaping home refused on view',
    (await engine.viewProfile(home, '.bash_profile')).ok === false);
  check('symlink escaping home refused on edit',
    (await engine.planEdit(home,
      { file: '.bash_profile', edit: { kind: 'alias-add', name: 'x', command: 'ls' } })).ok === false);
  check('outside file untouched',
    (await fsp.readFile(outsideFile, 'utf8')) === "alias evil='id'\n");

  // History statistics and clearing.
  const report = await engine.historyReport(home);
  const bashHist = report.reports.find(r => r.name === '.bash_history');
  check('history stats count seeded entries',
    bashHist.stats.total === 76 && bashHist.stats.top[0].command === 'git' &&
    bashHist.stats.top[0].count === 40);
  const zshHist = report.reports.find(r => r.name === '.zsh_history');
  check('zsh extended history parsed',
    zshHist.stats.total === 3 && zshHist.stats.top[0].command === 'vim');
  const planClear = await engine.planClearHistory(home, { file: '.bash_history' });
  check('clear history plan reports entries',
    planClear.ok && planClear.entries === 76 && planClear.confirmPhrase === 'CLEAR HISTORY');
  check('clear with wrong phrase refused',
    (await engine.applyClearHistory(home, { token: planClear.token, confirm: 'clear' })).ok === false);
  const planClear2 = await engine.planClearHistory(home, { file: '.bash_history' });
  const cleared = await engine.applyClearHistory(home,
    { token: planClear2.token, confirm: 'CLEAR HISTORY' });
  check('history cleared with backup',
    cleared.ok && fs.existsSync(cleared.backupPath) &&
    (await fsp.readFile(path.join(home, '.bash_history'), 'utf8')) === '' &&
    (await fsp.readFile(cleared.backupPath, 'utf8')).includes('git status'));

  // No leftover temp files, no tracked children.
  const leftovers = (await fsp.readdir(home)).filter(f => f.includes('terminalforge-tmp'));
  check('no temporary files left behind', leftovers.length === 0);
  check('no child processes left running', engine._children.size === 0);
} finally {
  engine.killAllChildren();
  await fsp.rm(home, { recursive: true, force: true });
  await fsp.rm(outside, { recursive: true, force: true });
}

console.log(`\nSimulation: ${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
