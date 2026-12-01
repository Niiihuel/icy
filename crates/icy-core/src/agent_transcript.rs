//! Reads a finished agent turn from each CLI's own transcript, for `icy agent run --visible`.

use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use chrono::{DateTime, TimeDelta, Utc};
use serde_json::Value;

/// Where a turn started by a launch may begin: a little before now, so clock granularity cannot drop it.
pub fn launch_since() -> DateTime<Utc> {
    DateTime::<Utc>::from(SystemTime::now()) - TimeDelta::seconds(2)
}

/// Claude Code's project folder name for `cwd`: every non-ASCII-alphanumeric char becomes `-`.
pub fn claude_project_slug(cwd: &Path) -> String {
    cwd.to_string_lossy()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

/// The answer of the first Claude turn finished at or after `since` in a session that started at or after
/// `since`, in `projects/<slug>/*.jsonl`.
pub fn claude_turn(projects: &Path, cwd: &Path, since: DateTime<Utc>) -> Option<String> {
    recent_jsonl(&projects.join(claude_project_slug(cwd)), since, false)
        .into_iter()
        .find_map(|path| claude_file_turn(&path, since))
}

fn claude_file_turn(path: &Path, since: DateTime<Utc>) -> Option<String> {
    let mut started = false;
    let mut last_text = None;
    for record in jsonl_records(path) {
        let Some(at) = time_of(&record) else { continue };
        if !started {
            if at < since {
                return None;
            }
            started = true;
        }
        match record["type"].as_str() {
            Some("assistant") => {
                if let Some(text) = text_of(&record["message"]["content"]) {
                    last_text = Some(text);
                }
            }
            Some("system") if record["subtype"] == "turn_duration" && at >= since => {
                return Some(last_text.unwrap_or_default());
            }
            _ => {}
        }
    }
    None
}

/// The answer of the first `task_complete` event in the first Codex rollout whose `session_meta` matches `cwd`
/// and started at or after `since`. Rollouts live under `sessions/YYYY/MM/DD/`.
pub fn codex_turn(sessions: &Path, cwd: &Path, since: DateTime<Utc>) -> Option<String> {
    recent_jsonl(sessions, since, true)
        .into_iter()
        .filter(|path| {
            path.file_name()
                .is_some_and(|name| name.to_string_lossy().starts_with("rollout-"))
        })
        .find_map(|path| codex_file_turn(&path, cwd, since))
}

fn codex_file_turn(path: &Path, cwd: &Path, since: DateTime<Utc>) -> Option<String> {
    let mut matched = false;
    for record in jsonl_records(path) {
        if !matched {
            if record["type"] == "session_meta" {
                matched = record["payload"]["cwd"].as_str() == cwd.to_str()
                    && time_of(&record).is_some_and(|at| at >= since);
                if !matched {
                    return None;
                }
            }
            continue;
        }
        if record["type"] == "event_msg" && record["payload"]["type"] == "task_complete" {
            let answer = record["payload"]["last_agent_message"]
                .as_str()
                .unwrap_or_default();
            return Some(answer.to_string());
        }
    }
    None
}

/// pi has no end-of-turn record: the last assistant text in the newest session file modified at or after `since`.
pub fn pi_last_answer(sessions: &Path, since: DateTime<Utc>) -> Option<String> {
    let newest = recent_jsonl(sessions, since, true).into_iter().next()?;
    jsonl_records(&newest)
        .filter(|record| record["type"] == "message" && record["message"]["role"] == "assistant")
        .filter_map(|record| text_of(&record["message"]["content"]))
        .last()
}

/// pi's session folder: `PI_CODING_AGENT_SESSION_DIR`, else `PI_CODING_AGENT_DIR/sessions`, else `~/.pi/agent/sessions`.
pub fn pi_sessions_dir(home: Option<&Path>) -> Option<PathBuf> {
    let pi_path = |variable| {
        let value = std::env::var_os(variable).filter(|value| !value.is_empty())?;
        let path = PathBuf::from(value);
        match path.strip_prefix("~") {
            Ok(rest) => Some(home?.join(rest)),
            Err(_) => Some(path),
        }
    };
    pi_path("PI_CODING_AGENT_SESSION_DIR").or_else(|| {
        pi_path("PI_CODING_AGENT_DIR")
            .or_else(|| home.map(|home| home.join(".pi/agent")))
            .map(|agent| agent.join("sessions"))
    })
}

/// Text of a message `content`: a plain string, or the `text` parts joined by newlines; None when there is none.
fn text_of(content: &Value) -> Option<String> {
    match content {
        Value::String(text) => Some(text.clone()),
        Value::Array(parts) => {
            let texts: Vec<&str> = parts
                .iter()
                .filter(|part| part["type"] == "text")
                .filter_map(|part| part["text"].as_str())
                .collect();
            (!texts.is_empty()).then(|| texts.join("\n"))
        }
        _ => None,
    }
}

fn time_of(record: &Value) -> Option<DateTime<Utc>> {
    let text = record["timestamp"].as_str()?;
    DateTime::parse_from_rfc3339(text)
        .ok()
        .map(|at| at.to_utc())
}

/// Parsed records of a JSONL file; unreadable and unparsable lines are skipped.
fn jsonl_records(path: &Path) -> impl Iterator<Item = Value> {
    fs::File::open(path)
        .into_iter()
        .flat_map(|file| BufReader::new(file).lines().map_while(Result::ok))
        .filter_map(|line| serde_json::from_str(&line).ok())
}

/// `.jsonl` files under `root` (recursively when asked) modified at or after `since`, newest first.
fn recent_jsonl(root: &Path, since: DateTime<Utc>, recursive: bool) -> Vec<PathBuf> {
    let mut found: Vec<(SystemTime, PathBuf)> = Vec::new();
    let mut pending = vec![root.to_path_buf()];
    while let Some(dir) = pending.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if recursive {
                    pending.push(path);
                }
            } else if path.extension().is_some_and(|ext| ext == "jsonl")
                && let Ok(modified) = entry.metadata().and_then(|meta| meta.modified())
                && DateTime::<Utc>::from(modified) >= since
            {
                found.push((modified, path));
            }
        }
    }
    found.sort_by_key(|(modified, _)| std::cmp::Reverse(*modified));
    found.into_iter().map(|(_, path)| path).collect()
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use super::*;

    // Old enough that freshly written files pass the modification-time filter.
    fn long_ago() -> DateTime<Utc> {
        DateTime::parse_from_rfc3339("2020-01-01T00:00:00Z")
            .unwrap()
            .to_utc()
    }

    fn write_lines(path: &Path, lines: &[&str]) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let mut file = fs::File::create(path).unwrap();
        for line in lines {
            writeln!(file, "{line}").unwrap();
        }
    }

    #[test]
    fn slug_replaces_every_non_alphanumeric_char() {
        assert_eq!(
            claude_project_slug(Path::new("/home/me/my.proj")),
            "-home-me-my-proj"
        );
    }

    #[test]
    fn claude_returns_the_answer_before_turn_duration() {
        let root = tempfile::tempdir().unwrap();
        let cwd = Path::new("/home/me/proj");
        let file = root
            .path()
            .join(claude_project_slug(cwd))
            .join("session.jsonl");
        write_lines(
            &file,
            &[
                r#"{"type":"user","timestamp":"2026-12-01T00:25:50.000Z","message":{"role":"user","content":"hi"}}"#,
                r#"{"type":"assistant","timestamp":"2026-12-01T00:25:51.052Z","message":{"role":"assistant","content":[{"type":"text","text":"first"},{"type":"tool_use","name":"Bash"}]}}"#,
                r#"{"type":"assistant","timestamp":"2026-12-01T00:25:52.000Z","message":{"role":"assistant","content":[{"type":"text","text":"final"},{"type":"text","text":"answer"}]}}"#,
                r#"not json"#,
                r#"{"type":"system","subtype":"turn_duration","timestamp":"2026-12-01T00:25:53.000Z"}"#,
                r#"{"type":"assistant","timestamp":"2026-12-01T00:26:00.000Z","message":{"role":"assistant","content":[{"type":"text","text":"later"}]}}"#,
            ],
        );
        assert_eq!(
            claude_turn(root.path(), cwd, long_ago()),
            Some("final\nanswer".to_string())
        );
    }

    #[test]
    fn claude_ignores_a_session_started_before_since() {
        let root = tempfile::tempdir().unwrap();
        let cwd = Path::new("/home/me/proj");
        let file = root.path().join(claude_project_slug(cwd)).join("old.jsonl");
        write_lines(
            &file,
            &[
                r#"{"type":"assistant","timestamp":"2019-06-01T00:00:00.000Z","message":{"role":"assistant","content":[{"type":"text","text":"old"}]}}"#,
                r#"{"type":"system","subtype":"turn_duration","timestamp":"2019-06-01T00:00:01.000Z"}"#,
            ],
        );
        let since = DateTime::parse_from_rfc3339("2019-06-01T00:00:00.500Z")
            .unwrap()
            .to_utc();
        assert_eq!(claude_turn(root.path(), cwd, since), None);
    }

    #[test]
    fn claude_is_none_before_the_turn_ends() {
        let root = tempfile::tempdir().unwrap();
        let cwd = Path::new("/home/me/proj");
        let file = root
            .path()
            .join(claude_project_slug(cwd))
            .join("open.jsonl");
        write_lines(
            &file,
            &[
                r#"{"type":"assistant","timestamp":"2026-12-01T00:25:51.052Z","message":{"role":"assistant","content":[{"type":"text","text":"partial"}]}}"#,
            ],
        );
        assert_eq!(claude_turn(root.path(), cwd, long_ago()), None);
    }

    #[test]
    fn codex_matches_cwd_and_reads_last_agent_message() {
        let root = tempfile::tempdir().unwrap();
        let mine = root.path().join("2026/12/01/rollout-mine.jsonl");
        write_lines(
            &mine,
            &[
                r#"{"timestamp":"2026-12-01T00:00:00.000Z","type":"session_meta","payload":{"cwd":"/home/me/proj"}}"#,
                r#"{"timestamp":"2026-12-01T00:00:05.000Z","type":"event_msg","payload":{"type":"task_started"}}"#,
                r#"{"timestamp":"2026-12-01T00:00:09.000Z","type":"event_msg","payload":{"type":"task_complete","last_agent_message":"codex done"}}"#,
            ],
        );
        let other = root.path().join("2026/12/01/rollout-other.jsonl");
        write_lines(
            &other,
            &[
                r#"{"timestamp":"2026-12-01T00:00:00.000Z","type":"session_meta","payload":{"cwd":"/home/me/elsewhere"}}"#,
                r#"{"timestamp":"2026-12-01T00:00:09.000Z","type":"event_msg","payload":{"type":"task_complete","last_agent_message":"wrong"}}"#,
            ],
        );
        assert_eq!(
            codex_turn(root.path(), Path::new("/home/me/proj"), long_ago()),
            Some("codex done".to_string())
        );
        assert_eq!(
            codex_turn(root.path(), Path::new("/home/me/missing"), long_ago()),
            None
        );
    }

    #[test]
    fn pi_picks_the_last_assistant_text() {
        let root = tempfile::tempdir().unwrap();
        write_lines(
            &root.path().join("encoded/session.jsonl"),
            &[
                r#"{"type":"session","timestamp":"2026-12-01T00:00:00.000Z"}"#,
                r#"{"type":"message","message":{"role":"user","content":"hi"}}"#,
                r#"{"type":"message","message":{"role":"assistant","content":[{"type":"text","text":"early"}]}}"#,
                r#"{"type":"message","message":{"role":"assistant","content":[{"type":"text","text":"pi says"}]}}"#,
                r#"{"type":"message","message":{"role":"assistant","content":"plain string"}}"#,
            ],
        );
        assert_eq!(
            pi_last_answer(root.path(), long_ago()),
            Some("plain string".to_string())
        );
        let future = DateTime::<Utc>::from(SystemTime::now()) + TimeDelta::hours(1);
        assert_eq!(pi_last_answer(root.path(), future), None);
    }
}
