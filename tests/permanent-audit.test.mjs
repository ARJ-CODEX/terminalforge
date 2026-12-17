// Permanent-test audit regression tests by A.R.J (2026-12-17, group D):
// silent caps must carry truncated flags; busy refusal keeps the plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const core = require('../core.js');
const engine = require('../engine.js');

test('history stats cap is flagged truncated with total lines', () => {
  const text = Array.from({ length: core.MAX_HISTORY_LINES + 5 }, (_, i) => 'cmd' + i).join('\n');
  const s = core.historyStats(text, 5);
  assert.equal(s.truncated, true);
  assert.equal(s.totalLines, core.MAX_HISTORY_LINES + 5);
  assert.equal(core.historyStats('ls\npwd\n', 5).truncated, false);
});

test('environment summary caps are flagged truncated', () => {
  const env = { PATH: Array.from({ length: 70 }, (_, i) => '/p' + i).join(':'),
    HOME: '/' + 'x'.repeat(400) };
  const s = core.environmentSummary(env);
  assert.equal(s.pathTruncated, true);
  assert.equal(s.pathTotal, 70);
  assert.equal(s.pathEntries.length, 64);
  assert.equal(s.shown.find(i => i.name === 'HOME').truncated, true);
});

test('etc shells cap is flagged truncated', () => {
  const text = Array.from({ length: 70 }, (_, i) => '/bin/sh' + i).join('\n');
  const meta = core.parseEtcShellsMeta(text);
  assert.equal(meta.truncated, true);
  assert.equal(meta.total, 70);
  assert.equal(meta.shells.length, 64);
  assert.equal(core.parseEtcShells(text).length, 64);
});

test('concurrent apply: busy refusal does not consume the second plan', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-home-'));
  fs.writeFileSync(path.join(home, '.bashrc'), '# base\n');
  const p1 = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-add', name: 'aa', command: 'ls' } });
  const p2 = await engine.planEdit(home,
    { file: '.bashrc', edit: { kind: 'alias-add', name: 'bb', command: 'pwd' } });
  assert.equal(p1.ok, true); assert.equal(p2.ok, true);
  const [r1, r2] = await Promise.all([
    engine.applyEdit(home, { token: p1.token, confirm: 'APPLY' }),
    engine.applyEdit(home, { token: p2.token, confirm: 'APPLY' }),
  ]);
  const oks = [r1, r2].filter(r => r.ok);
  const busy = [r1, r2].filter(r => !r.ok && /being applied/.test(r.error));
  assert.equal(oks.length, 1, JSON.stringify([r1, r2]));
  assert.equal(busy.length, 1, JSON.stringify([r1, r2]));
  // The busy-refused plan is kept, but its hash is now stale: applying it
  // must refuse honestly (changed since preview), never overwrite.
  const loserToken = r1.ok ? p2.token : p1.token;
  const retry = await engine.applyEdit(home, { token: loserToken, confirm: 'APPLY' });
  assert.equal(retry.ok, false);
  assert.match(retry.error, /changed since the preview/);
  const text = fs.readFileSync(path.join(home, '.bashrc'), 'utf8');
  assert.ok(text.includes('alias aa=') !== text.includes('alias bb='));
});
