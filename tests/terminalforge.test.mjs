/* TerminalForge unit and static tests by A.R.J. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const core = require('../core.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('alias name validation accepts safe names, rejects injection', () => {
  assert.equal(core.validateAliasName('ll').ok, true);
  assert.equal(core.validateAliasName('gs-2').ok, true);
  for (const bad of ['x; rm -rf ~', 'a b', '$(id)', 'a|b', '1abc', '', 'a'.repeat(40), 'a\nb', '../x']) {
    assert.equal(core.validateAliasName(bad).ok, false, bad);
  }
});

test('alias command validation rejects multiline and control characters', () => {
  assert.equal(core.validateAliasCommand('ls -la | head').ok, true);
  assert.equal(core.validateAliasCommand('ls\nrm -rf ~').ok, false);
  assert.equal(core.validateAliasCommand('ls\rrm').ok, false);
  assert.equal(core.validateAliasCommand('').ok, false);
  assert.equal(core.validateAliasCommand('x'.repeat(501)).ok, false);
});

test('env validation rejects substitution and secret names', () => {
  assert.equal(core.validateEnvName('EDITOR').ok, true);
  assert.equal(core.validateEnvName('editor').ok, false);
  assert.equal(core.validateEnvName('MY_API_KEY').ok, false);
  assert.equal(core.validateEnvName('AUTH_TOKEN').ok, false);
  assert.equal(core.validateEnvValue('vim').ok, true);
  assert.equal(core.validateEnvValue('$(id)').ok, false);
  assert.equal(core.validateEnvValue('`id`').ok, false);
  assert.equal(core.validateEnvValue('${HOME}/bin').ok, false);
  assert.equal(core.validateEnvValue('a\nb').ok, false);
});

test('single quoting escapes embedded quotes exactly', () => {
  assert.equal(core.aliasLine('ll', 'ls -la'), "alias ll='ls -la'");
  assert.equal(core.aliasLine('q', "echo it's"), "alias q='echo it'\\''s'");
  assert.equal(core.envLine('EDITOR', 'vim'), "export EDITOR='vim'");
});

test('parseAliases reads quoted and unquoted forms with line numbers', () => {
  const text = "# comment\nalias ll='ls -la'\nalias gs=\"git status\"\nalias x=ls\nexport EDITOR=vim\n";
  const aliases = core.parseAliases(text);
  assert.equal(aliases.length, 3);
  assert.deepEqual(aliases[0], { name: 'll', command: 'ls -la', lineNumber: 2, raw: "alias ll='ls -la'" });
  assert.equal(aliases[1].command, 'git status');
  assert.equal(aliases[2].command, 'ls');
});

test('parseEnvLines hides secret-looking values', () => {
  const lines = core.parseEnvLines("export EDITOR='vim'\nexport MY_TOKEN=abc123\nPATH=/usr/bin\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0].value, 'vim');
  assert.equal(lines[1].secret, true);
  assert.ok(!lines[1].value.includes('abc123'));
});

test('planProfileEdit alias-add appends exact line and refuses duplicates', () => {
  const plan = core.planProfileEdit("export EDITOR=vim\n", { kind: 'alias-add', name: 'll', command: 'ls -la' });
  assert.equal(plan.ok, true);
  assert.equal(plan.newText, "export EDITOR=vim\nalias ll='ls -la'\n");
  assert.deepEqual(plan.added, ["alias ll='ls -la'"]);
  const dup = core.planProfileEdit(plan.newText, { kind: 'alias-add', name: 'll', command: 'ls' });
  assert.equal(dup.ok, false);
  const noNewline = core.planProfileEdit('export A=1', { kind: 'alias-add', name: 'x', command: 'ls' });
  assert.equal(noNewline.newText, "export A=1\nalias x='ls'\n");
  const empty = core.planProfileEdit('', { kind: 'alias-add', name: 'x', command: 'ls' });
  assert.equal(empty.newText, "alias x='ls'\n");
});

test('planProfileEdit alias-remove removes only matching lines', () => {
  const text = "alias ll='ls -la'\nalias gs='git status'\n# keep me\n";
  const plan = core.planProfileEdit(text, { kind: 'alias-remove', name: 'll' });
  assert.equal(plan.ok, true);
  assert.equal(plan.newText, "alias gs='git status'\n# keep me\n");
  assert.deepEqual(plan.removed, ["alias ll='ls -la'"]);
  assert.equal(core.planProfileEdit(text, { kind: 'alias-remove', name: 'nope' }).ok, false);
});

test('planProfileEdit env-set replaces in place or appends', () => {
  const text = "export EDITOR=nano\nalias ll='ls'\n";
  const plan = core.planProfileEdit(text, { kind: 'env-set', name: 'EDITOR', value: 'vim' });
  assert.equal(plan.newText, "export EDITOR='vim'\nalias ll='ls'\n");
  assert.deepEqual(plan.removed, ['export EDITOR=nano']);
  const appended = core.planProfileEdit(text, { kind: 'env-set', name: 'PAGER', value: 'less' });
  assert.ok(appended.newText.endsWith("export PAGER='less'\n"));
  assert.equal(core.planProfileEdit(text, { kind: 'env-set', name: 'X', value: '$(id)' }).ok, false);
  assert.equal(core.planProfileEdit(text, { kind: 'bogus' }).ok, false);
});

test('historyStats counts bash and zsh extended history', () => {
  const text = [
    'ls -la', 'git status', 'ls -la', '#1700000000', 'sudo apt update',
    ': 1700000001:0;git commit -m "x"', ': 1700000002:0;ls /tmp',
    'FOO=bar make test', '/usr/bin/vim file.txt', '',
  ].join('\n');
  const stats = core.historyStats(text, 15);
  assert.equal(stats.total, 8);
  assert.equal(stats.unique, 7);
  assert.equal(stats.top[0].command, 'ls');
  assert.equal(stats.top[0].count, 3);
  const byName = Object.fromEntries(stats.top.map(t => [t.command, t.count]));
  assert.equal(byName.git, 2);
  assert.equal(byName.apt, 1);
  assert.equal(byName.make, 1);
  assert.equal(byName.vim, 1);
  assert.ok(stats.averageLength > 0);
});

test('historyStats handles empty and hostile input', () => {
  assert.equal(core.historyStats('', 15).total, 0);
  assert.equal(core.historyStats(null, 15).total, 0);
  const stats = core.historyStats('<script>alert(1)</script>\n'.repeat(5), 15);
  assert.equal(stats.total, 5);
  assert.ok(stats.top[0].command.length <= 64);
});

test('environmentSummary shows allowlist only and hides secrets', () => {
  const summary = core.environmentSummary({
    SHELL: '/bin/bash', TERM: 'xterm-256color', PATH: '/usr/bin:/bin',
    MY_API_KEY: 'should-not-appear', RANDOM_THING: 'x',
  });
  const names = summary.shown.map(s => s.name);
  assert.ok(names.includes('SHELL') && names.includes('TERM'));
  assert.ok(!JSON.stringify(summary).includes('should-not-appear'));
  assert.ok(!names.includes('RANDOM_THING'));
  assert.equal(summary.hiddenSecretLike, 1);
  assert.deepEqual(summary.pathEntries, ['/usr/bin', '/bin']);
});

test('parseEtcShells filters comments and relative paths', () => {
  assert.deepEqual(core.parseEtcShells('# comment\n/bin/bash\n/bin/zsh\nrelative\n\n'),
    ['/bin/bash', '/bin/zsh']);
});

test('catalogues are complete and well-formed', () => {
  assert.ok(core.PROMPT_PRESETS.length >= 8);
  for (const p of core.PROMPT_PRESETS) {
    assert.ok(p.ps1.length > 0 && p.preview.length > 0 && ['bash', 'zsh'].includes(p.shell));
  }
  assert.ok(core.COLOR_SCHEMES.length >= 6);
  for (const s of core.COLOR_SCHEMES) {
    assert.match(s.background, /^#[0-9a-f]{6}$/i);
    assert.equal(s.ansi.length, 8);
  }
  assert.ok(core.MONO_FONTS.length >= 10);
});

test('settings validation clamps and defaults', () => {
  assert.deepEqual(core.validateSettings(null),
    { reducedMotion: false, defaultProfile: '.bashrc', fontSize: 15 });
  assert.equal(core.validateSettings({ fontSize: 99 }).fontSize, 28);
  assert.equal(core.validateSettings({ defaultProfile: '../../etc/passwd' }).defaultProfile, '.bashrc');
  assert.equal(core.validateSettings({ reducedMotion: 'yes' }).reducedMotion, false);
});

test('copy validation bounds text', () => {
  assert.equal(core.validateCopyText('PS1=x').ok, true);
  assert.equal(core.validateCopyText('').ok, false);
  assert.equal(core.validateCopyText('x'.repeat(4001)).ok, false);
});

test('static security: sandboxed renderer, CSP, no shell execution', () => {
  const main = read('main.js');
  assert.ok(main.includes('contextIsolation: true'));
  assert.ok(main.includes('nodeIntegration: false'));
  assert.ok(main.includes('sandbox: true'));
  assert.ok(main.includes('requestSingleInstanceLock'));
  const html = read('index.html');
  assert.ok(html.includes("connect-src 'none'"));
  assert.ok(html.includes('lang="en"'));
  for (const file of ['main.js', 'engine.js', 'core.js', 'app.js', 'preload.js']) {
    const src = read(file);
    assert.ok(!/\bexec\s*\(/.test(src), file + ' must not use exec()');
    assert.ok(!src.includes('shell: true'), file + ' must not use shell:true');
    assert.ok(!src.includes('child_process').valueOf() || file === 'engine.js');
  }
  assert.ok(read('engine.js').includes('execFile'));
  assert.ok(!read('app.js').includes('innerHTML'), 'renderer must not use innerHTML');
});

test('static: English UI, guide, docs and license present', () => {
  for (const file of ['README.md', 'GUIDE.md', 'RELEASE_NOTES.md', 'LICENSE',
                      'docs/LESSONS.md', 'docs/RUST_ASSESSMENT.md']) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), file + ' exists');
  }
  assert.ok(read('LICENSE').includes('A.R.J Proprietary License'));
  assert.ok(read('guide.js').includes('Troubleshooting'));
  assert.ok(read('index.html').includes('Pro &amp; Support'));
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '1.0.2');
  assert.equal(pkg.author, 'A.R.J');
  const targets = pkg.build.linux.target.map(t => t.target);
  assert.deepEqual(targets.sort(), ['AppImage', 'deb']);
});
