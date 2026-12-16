// TerminalForge history-statistics benchmark core by A.R.J.
// Mirrors core.js historyStats counting (total, unique, distinct programs,
// top command) so the Rust-vs-JavaScript decision is measured, not assumed.
use std::collections::{HashMap, HashSet};
use std::io::{self, Read};

fn history_command(line: &str) -> &str {
    let s = line.trim();
    if s.is_empty() {
        return "";
    }
    if let Some(rest) = s.strip_prefix(':') {
        if let Some(semi) = rest.find(';') {
            let head = &rest[..semi];
            let parts: Vec<&str> = head.trim().split(':').collect();
            if parts.len() == 2
                && parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit()))
            {
                return rest[semi + 1..].trim();
            }
        }
    }
    if s.starts_with('#') && s.len() > 1 && s[1..].chars().all(|c| c.is_ascii_digit()) {
        return "";
    }
    s
}

fn top_word(command: &str) -> String {
    let mut parts: Vec<&str> = command.split_whitespace().collect();
    while !parts.is_empty() {
        let first = parts[0];
        let is_assignment = first.contains('=')
            && first
                .split('=')
                .next()
                .map(|name| {
                    !name.is_empty()
                        && name
                            .chars()
                            .all(|c| c.is_ascii_alphanumeric() || c == '_')
                        && !name.chars().next().unwrap().is_ascii_digit()
                })
                .unwrap_or(false);
        if is_assignment
            || ["sudo", "command", "builtin", "time", "nice", "nohup"].contains(&first)
        {
            parts.remove(0);
        } else {
            break;
        }
    }
    if parts.is_empty() {
        return String::new();
    }
    let word = parts[0].rsplit('/').next().unwrap_or(parts[0]);
    word.chars().take(64).collect()
}

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).expect("read stdin");
    let mut total: u64 = 0;
    let mut unique: HashSet<&str> = HashSet::new();
    let mut counts: HashMap<String, u64> = HashMap::new();
    for line in input.lines().take(200_000) {
        let cmd = history_command(line);
        if cmd.is_empty() {
            continue;
        }
        total += 1;
        unique.insert(cmd);
        let word = top_word(cmd);
        if !word.is_empty() {
            *counts.entry(word).or_insert(0) += 1;
        }
    }
    let mut top: Vec<(&String, &u64)> = counts.iter().collect();
    top.sort_by(|a, b| b.1.cmp(a.1).then(a.0.cmp(b.0)));
    let (top_name, top_count) = top
        .first()
        .map(|(n, c)| (n.as_str(), **c))
        .unwrap_or(("", 0));
    println!(
        "{} {} {} {} {}",
        total,
        unique.len(),
        counts.len(),
        top_name,
        top_count
    );
}
