/* TerminalForge Rust-vs-JavaScript benchmark by A.R.J.
   Workload: command-history statistics, the heaviest pure parsing in the app.
   Identical input, identical output required. Rust timing includes process
   spawn and stdin transfer, because that is how a helper would be used.
   Run: ~/.cargo/bin/cargo build --release --manifest-path rust/Cargo.toml
        node tools/bench.mjs */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const core = require('../core.js');
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const RUST_BIN = path.join(ROOT, 'rust/target/release/terminalforge-bench');

const COMMANDS = ['git status', 'ls -la', 'sudo apt update', 'vim notes.txt',
  'cd ~/projects', 'npm test', 'docker ps', 'ssh server', 'grep -r TODO src',
  'FOO=bar make build', '/usr/bin/python3 script.py', 'curl -I https://example.com'];

function makeHistory(entries) {
  const lines = [];
  for (let i = 0; i < entries; i++) {
    const cmd = COMMANDS[i % COMMANDS.length];
    lines.push(i % 3 === 0 ? `: ${1700000000 + i}:0;${cmd}` : cmd);
  }
  return lines.join('\n') + '\n';
}

function jsResult(text) {
  const s = core.historyStats(text, 15);
  return `${s.total} ${s.unique} ${s.distinctCommands} ${s.top[0].command} ${s.top[0].count}`;
}
function rustResult(text) {
  return execFileSync(RUST_BIN, [], { input: text, encoding: 'utf8' }).trim();
}
function time(fn, runs) {
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const start = process.hrtime.bigint();
    fn();
    best = Math.min(best, Number(process.hrtime.bigint() - start) / 1e6);
  }
  return best;
}

for (const entries of [1000, 10000, 100000]) {
  const text = makeHistory(entries);
  const js = jsResult(text);
  const rust = rustResult(text);
  if (js !== rust) {
    console.error(`MISMATCH at ${entries}: JS "${js}" vs Rust "${rust}"`);
    process.exit(1);
  }
  const jsMs = time(() => jsResult(text), entries >= 100000 ? 5 : 20);
  const rustMs = time(() => rustResult(text), entries >= 100000 ? 5 : 20);
  console.log(
    `${entries.toLocaleString('en-US')} entries: JS ${jsMs.toFixed(3)} ms, ` +
    `Rust helper (incl. spawn) ${rustMs.toFixed(3)} ms, speedup ${(jsMs / rustMs).toFixed(2)}x, ` +
    `output "${js}"`);
}
console.log('Outputs identical for all workloads.');
