# Rust Assessment — TerminalForge

Owner: A.R.J. Rule: Rust first, but ship a Rust helper only where a measured
benefit exists, with a safe JavaScript fallback.

## Hot path assessed

Command-history statistics parsing (`core.js` `historyStats`): turning
`~/.bash_history` / `~/.zsh_history` text into totals, unique counts,
distinct programs and top commands. This is the heaviest pure computation in
TerminalForge. The other candidate paths are not hot: profile parsing is
bounded by the 1 MB profile cap and typically a few hundred lines, alias and
environment validation is single-line work, and shell/terminal detection cost
is process spawn for version flags, not parsing.

## Measurement

`cargo build --release --manifest-path rust/Cargo.toml`, then
`node tools/bench.mjs`. Identical input for both implementations, identical
output required (the benchmark fails on any mismatch). Rust timing includes
process spawn and stdin transfer, because that is how a helper would
actually be used. Best of 20 runs (5 at the largest size), two sessions:

| Workload | JavaScript | Rust helper (incl. spawn) | Speedup |
|---|---|---|---|
| 1,000 history entries (typical HISTSIZE) | 0.689 ms / 0.679 ms | 3.612 ms / 5.447 ms | 0.19x / 0.12x |
| 10,000 history entries (large history) | 7.097 ms / 9.249 ms | 7.698 ms / 5.987 ms | 0.92x / 1.54x |
| 100,000 history entries (synthetic extreme) | 275.495 ms / 244.971 ms | 103.422 ms / 183.183 ms | 2.66x / 1.34x |

## Decision

Defer Rust; do not ship a helper. At realistic history sizes (1,000–10,000
entries, matching common HISTSIZE settings) the JavaScript parser finishes
in under 10 ms, and process spawn alone costs as much as or more than the
entire parse, so a Rust helper would make the common case slower or no
faster. Rust only wins clearly on a synthetic 100,000-entry history that
real configurations do not produce and that the 200,000-line safety cap
already bounds. The JavaScript parser in `core.js` is therefore the shipped
path, with file-size and line caps as its safety bounds.

The benchmark source is kept in `rust/` so the decision can be re-measured
if a future feature parses sustained high-volume data, where a long-lived
Rust process could amortise spawn cost.
