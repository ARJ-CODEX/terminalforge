// Similar-bug audit regression tests by A.R.J (2026-12-17).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../core.js');
const engine = require('../engine.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const GRANDCHILD = "const {spawn}=require('child_process');" +
  "const g=spawn(process.execPath,['-e','setTimeout(()=>{},30000)'],{stdio:'inherit'});" +
  "g.unref(); console.log('GPID '+g.pid);";
async function assertDead(pid) {
  for (let i = 0; i < 30; i++) {
    try { process.kill(pid, 0); } catch { return; }
    await sleep(100);
  }
  assert.fail('grandchild ' + pid + ' still alive (orphaned)');
}
function gpid(out) { const m = String(out).match(/GPID (\d+)/); assert.ok(m, out); return Number(m[1]); }

test('runner settles on exit and group-kills pipe-holding grandchild', async () => {
  const started = Date.now();
  const r = await engine.runProcess(process.execPath, ['-e', GRANDCHILD], { timeoutMs: 10000 });
  assert.ok(Date.now() - started < 5000);
  assert.equal(r.code, 0);
  await assertDead(gpid(r.out));
});
test('path guard: traversal and symlink escape from home refused', async () => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'tf-guard-'));
  const home = path.join(root, 'home'); const outside = path.join(root, 'outside');
  await fsp.mkdir(home); await fsp.mkdir(outside);
  await fsp.writeFile(path.join(outside, 'secret'), 'x');
  await fsp.symlink(path.join(outside, 'secret'), path.join(home, '.bashrc'));
  const escaped = await engine.resolveHomeFile(home, '.bashrc', core.PROFILE_FILES);
  assert.equal(escaped.ok, false, 'symlink to outside home refused');
  for (const name of ['../.bashrc', '/proc/version', '.ssh/id_rsa', '..\\.bashrc']) {
    const r = await engine.resolveHomeFile(home, name, core.PROFILE_FILES);
    assert.equal(r.ok, false, name);
  }
});
test('concurrent applies: one wins, other refused, read-back verified', async () => {
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'tf-apply-'));
  await fsp.writeFile(path.join(home, '.bashrc'), '# base\n');
  const p1 = await engine.planEdit(home, { file: '.bashrc', edit: { kind: 'alias-add', name: 'aa', command: 'ls' } });
  const p2 = await engine.planEdit(home, { file: '.bashrc', edit: { kind: 'alias-add', name: 'bb', command: 'ls' } });
  assert.ok(p1.ok && p2.ok);
  const [r1, r2] = await Promise.all([
    engine.applyEdit(home, { token: p1.token, confirm: 'APPLY' }),
    engine.applyEdit(home, { token: p2.token, confirm: 'APPLY' }),
  ]);
  assert.equal([r1, r2].filter(r => r.ok).length, 1, 'exactly one concurrent apply succeeds');
  const winner = r1.ok ? r1 : r2;
  assert.equal(winner.verified, true, 'full read-back verification ran');
  const text = await fsp.readFile(path.join(home, '.bashrc'), 'utf8');
  assert.ok(text.includes(r1.ok ? "alias aa=" : "alias bb="));
  assert.ok(!text.includes(r1.ok ? "alias bb=" : "alias aa="), 'loser did not overwrite');
});
test('CSP: style-src self kept, no inline style attributes, CSSOM bars', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(html, /style-src 'self'/);
  assert.doesNotMatch(app + html, /style="/);
  assert.match(app, /fill\.style\.width/, 'history bars sized via CSSOM');
});
