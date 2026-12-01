//! `icy agent run`: runs another coding agent CLI headless and reads its final answer.
//! Argument parsing, invocation vectors and result extraction live here; process spawning is in the app.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};

pub const DEPTH_ENV: &str = "ICY_AGENT_DEPTH";
/// A delegated agent may delegate once more; deeper chains are refused to stop loops.
pub const MAX_DEPTH: u32 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Agent {
    Claude,
    Codex,
    Gemini,
    Opencode,
    Pi,
}

impl Agent {
    const ALL: [Agent; 5] = [
        Agent::Claude,
        Agent::Codex,
        Agent::Gemini,
        Agent::Opencode,
        Agent::Pi,
    ];

    pub fn parse(name: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|agent| agent.program().eq_ignore_ascii_case(name))
    }

    pub fn program(self) -> &'static str {
        match self {
            Agent::Claude => "claude",
            Agent::Codex => "codex",
            Agent::Gemini => "gemini",
            Agent::Opencode => "opencode",
            Agent::Pi => "pi",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct AgentArgs {
    pub agent: Agent,
    pub prompt: String,
    pub cwd: Option<PathBuf>,
    pub timeout: Option<Duration>,
    pub visible: bool,
    pub extra: Vec<String>,
}

/// `<agent> [--visible] [--cwd DIR] [--timeout SECS] PROMPT [-- EXTRA...]`. Flags may come before or after PROMPT.
pub fn parse_agent_args(args: &[String]) -> Result<AgentArgs, String> {
    let (name, rest) = args.split_first().ok_or("missing agent name")?;
    let agent = Agent::parse(name).ok_or_else(|| format!("unknown agent `{name}`"))?;
    let mut prompt = None;
    let mut cwd = None;
    let mut timeout = None;
    let mut visible = false;
    let mut extra = Vec::new();
    let mut iter = rest.iter();
    while let Some(arg) = iter.next() {
        match arg.as_str() {
            "--" => {
                extra = iter.cloned().collect();
                break;
            }
            "--cwd" => cwd = Some(PathBuf::from(flag_value(&mut iter, arg)?)),
            "--visible" => visible = true,
            "--timeout" => {
                let value = flag_value(&mut iter, arg)?;
                let secs = value
                    .parse::<u64>()
                    .ok()
                    .filter(|&secs| secs > 0)
                    .ok_or_else(|| {
                        format!("--timeout expects a positive number of seconds, got `{value}`")
                    })?;
                timeout = Some(Duration::from_secs(secs));
            }
            flag if flag.starts_with("--") => return Err(format!("unknown option `{flag}`")),
            text if prompt.is_some() => return Err(format!("unexpected extra argument `{text}`")),
            text => prompt = Some(text.to_string()),
        }
    }
    let prompt = prompt
        .filter(|p| !p.trim().is_empty())
        .ok_or("missing PROMPT")?;
    // The window runs the CLI with only the prompt, so extra CLI arguments cannot be forwarded.
    if visible && !extra.is_empty() {
        return Err("--visible does not take extra arguments after `--`".into());
    }
    Ok(AgentArgs {
        agent,
        prompt,
        cwd,
        timeout,
        visible,
        extra,
    })
}

fn flag_value(iter: &mut std::slice::Iter<'_, String>, flag: &str) -> Result<String, String> {
    iter.next()
        .cloned()
        .ok_or_else(|| format!("{flag} expects a value"))
}

/// The depth for the child from the caller's DEPTH_ENV value (absent or unparsable = 0).
pub fn next_depth(current: Option<&str>) -> Result<u32, String> {
    let next = current
        .and_then(|v| v.trim().parse::<u32>().ok())
        .unwrap_or(0)
        + 1;
    if next > MAX_DEPTH {
        return Err(format!(
            "agent delegation depth limit ({MAX_DEPTH}) reached"
        ));
    }
    Ok(next)
}

/// Arguments (after the program) for a headless run. `last_message` is where codex writes its answer.
pub fn headless_args(
    agent: Agent,
    prompt: &str,
    last_message: &Path,
    extra: &[String],
) -> Vec<String> {
    let last = last_message.to_string_lossy();
    // A leading space keeps `-x…` from parsing as a flag in every CLI; the model ignores it.
    let spaced;
    let prompt = if prompt.starts_with('-') {
        spaced = format!(" {prompt}");
        spaced.as_str()
    } else {
        prompt
    };
    let head = match agent {
        Agent::Claude => vec![
            "-p",
            prompt,
            "--output-format",
            "json",
            "--permission-mode",
            "acceptEdits",
        ],
        Agent::Codex => vec![
            "exec",
            "--skip-git-repo-check",
            "--sandbox",
            "workspace-write",
            "-o",
            &*last,
        ],
        Agent::Gemini => vec!["-p", prompt, "--output-format", "json"],
        Agent::Opencode => vec!["run"],
        Agent::Pi => vec!["--print"],
    };
    let mut args: Vec<String> = head.into_iter().map(String::from).collect();
    args.extend(extra.iter().cloned());
    // The CLIs that take the prompt positionally expect it last.
    if matches!(agent, Agent::Codex | Agent::Opencode | Agent::Pi) {
        args.push(prompt.to_string());
    }
    args
}

/// The final answer of a finished run, or Err with the reason.
pub fn extract_result(
    agent: Agent,
    stdout: &str,
    last_message: Option<&str>,
) -> Result<String, String> {
    match agent {
        Agent::Claude => {
            let value: serde_json::Value = serde_json::from_str(stdout)
                .map_err(|_| "could not read claude's JSON output".to_string())?;
            let text = value.get("result").and_then(|r| r.as_str());
            if value.get("is_error").and_then(|e| e.as_bool()) == Some(true) {
                return Err(text.unwrap_or("claude reported an error").to_string());
            }
            text.map(str::to_string)
                .ok_or_else(|| "could not read claude's JSON output".to_string())
        }
        Agent::Gemini => {
            let value: serde_json::Value = serde_json::from_str(stdout)
                .map_err(|_| "could not read gemini's JSON output".to_string())?;
            match value.get("error") {
                Some(serde_json::Value::Null) | None => {}
                Some(serde_json::Value::String(text)) => return Err(text.clone()),
                Some(error) => {
                    return Err(match error.get("message").and_then(|m| m.as_str()) {
                        Some(message) => message.to_string(),
                        None => error.to_string(),
                    });
                }
            }
            value
                .get("response")
                .and_then(|r| r.as_str())
                .map(str::to_string)
                .ok_or_else(|| "could not read gemini's JSON output".to_string())
        }
        Agent::Codex => last_message
            .map(str::trim)
            .filter(|text| !text.is_empty())
            .map(str::to_string)
            .ok_or_else(|| "codex wrote no final message".to_string()),
        Agent::Opencode | Agent::Pi => {
            let text = strip_ansi(stdout);
            let text = text.trim();
            if text.is_empty() {
                return Err(format!("{} printed no answer", agent.program()));
            }
            Ok(text.to_string())
        }
    }
}

/// Removes CSI and OSC sequences; other escapes lose only the byte after ESC.
fn strip_ansi(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars();
    while let Some(c) = chars.next() {
        if c != '\u{1b}' {
            out.push(c);
            continue;
        }
        match chars.next() {
            Some('[') => {
                for c in chars.by_ref() {
                    if ('\u{40}'..='\u{7e}').contains(&c) {
                        break;
                    }
                }
            }
            Some(']') => {
                let mut prev = '\0';
                for c in chars.by_ref() {
                    if c == '\u{7}' || (prev == '\u{1b}' && c == '\\') {
                        break;
                    }
                    prev = c;
                }
            }
            _ => {}
        }
    }
    out
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AgentRunStatus {
    Done,
    Failed,
    Timeout,
    /// The visible pane was closed before the agent finished its turn.
    Cancelled,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentReport {
    pub status: AgentRunStatus,
    pub agent: Agent,
    pub result: String,
    pub exit_code: Option<i32>,
}

impl AgentReport {
    /// Done is 0; Failed mirrors the CLI's code clamped to 1..=255 (1 if none); Timeout is 124 (like `timeout(1)`);
    /// Cancelled is 130 (like Ctrl+C).
    pub fn process_exit_code(&self) -> u8 {
        match self.status {
            AgentRunStatus::Done => 0,
            AgentRunStatus::Failed => self.exit_code.map_or(1, |code| code.clamp(1, 255) as u8),
            AgentRunStatus::Timeout => 124,
            AgentRunStatus::Cancelled => 130,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(items: &[&str]) -> Vec<String> {
        items.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn parse_minimal_and_full() {
        let minimal = parse_agent_args(&args(&["codex", "hello"])).unwrap();
        assert_eq!(minimal.agent, Agent::Codex);
        assert_eq!(minimal.prompt, "hello");
        assert_eq!(minimal.cwd, None);
        assert_eq!(minimal.timeout, None);
        assert!(minimal.extra.is_empty());

        let full = parse_agent_args(&args(&[
            "Claude",
            "--cwd",
            "/tmp/x",
            "--timeout",
            "30",
            "do it",
            "--",
            "--model",
            "opus",
        ]))
        .unwrap();
        assert_eq!(full.agent, Agent::Claude);
        assert_eq!(full.prompt, "do it");
        assert_eq!(full.cwd, Some(PathBuf::from("/tmp/x")));
        assert_eq!(full.timeout, Some(Duration::from_secs(30)));
        assert_eq!(full.extra, args(&["--model", "opus"]));
    }

    #[test]
    fn parse_flags_after_prompt() {
        let parsed = parse_agent_args(&args(&["pi", "hi", "--timeout", "5"])).unwrap();
        assert_eq!(parsed.prompt, "hi");
        assert_eq!(parsed.timeout, Some(Duration::from_secs(5)));
    }

    #[test]
    fn parse_visible() {
        let parsed = parse_agent_args(&args(&["codex", "--visible", "hi"])).unwrap();
        assert!(parsed.visible);
        assert_eq!(parsed.prompt, "hi");
        assert!(parse_agent_args(&args(&["codex", "hi", "--visible", "--", "--x"])).is_err());
        assert!(parse_agent_args(&args(&["codex", "hi", "--visible", "--"])).is_ok());
    }

    #[test]
    fn parse_errors() {
        let cases: &[&[&str]] = &[
            &[],
            &["nope", "hi"],
            &["codex", "hi", "--bogus"],
            &["codex", "hi", "--cwd"],
            &["codex", "hi", "--timeout", "0"],
            &["codex", "hi", "--timeout", "soon"],
            &["codex"],
            &["codex", "   "],
            &["codex", "a", "b"],
        ];
        for case in cases {
            assert!(
                parse_agent_args(&args(case)).is_err(),
                "{case:?} should fail"
            );
        }
    }

    #[test]
    fn depth_rules() {
        assert_eq!(next_depth(None), Ok(1));
        assert_eq!(next_depth(Some("1")), Ok(2));
        assert!(next_depth(Some("2")).is_err());
        assert_eq!(next_depth(Some("x")), Ok(1));
    }

    #[test]
    fn headless_args_per_agent() {
        let last = Path::new("/tmp/last.md");
        let extra = args(&["--model", "m"]);
        assert_eq!(
            headless_args(Agent::Claude, "p", last, &extra),
            args(&[
                "-p",
                "p",
                "--output-format",
                "json",
                "--permission-mode",
                "acceptEdits",
                "--model",
                "m"
            ])
        );
        let codex = headless_args(Agent::Codex, "p", last, &extra);
        assert_eq!(
            codex,
            args(&[
                "exec",
                "--skip-git-repo-check",
                "--sandbox",
                "workspace-write",
                "-o",
                "/tmp/last.md",
                "--model",
                "m",
                "p",
            ])
        );
        assert!(codex.contains(&last.to_string_lossy().into_owned()));
        assert_eq!(
            headless_args(Agent::Gemini, "p", last, &extra),
            args(&["-p", "p", "--output-format", "json", "--model", "m"])
        );
        assert_eq!(
            headless_args(Agent::Opencode, "p", last, &extra),
            args(&["run", "--model", "m", "p"])
        );
        assert_eq!(
            headless_args(Agent::Pi, "p", last, &extra),
            args(&["--print", "--model", "m", "p"])
        );
    }

    #[test]
    fn extract_claude() {
        let ok = r#"{"result":"hi","is_error":false}"#;
        assert_eq!(extract_result(Agent::Claude, ok, None), Ok("hi".into()));
        let failed = r#"{"result":"quota gone","is_error":true}"#;
        assert_eq!(
            extract_result(Agent::Claude, failed, None),
            Err("quota gone".into())
        );
        assert!(extract_result(Agent::Claude, "not json", None).is_err());
    }

    #[test]
    fn extract_gemini() {
        assert_eq!(
            extract_result(Agent::Gemini, r#"{"response":"yo"}"#, None),
            Ok("yo".into())
        );
        assert_eq!(
            extract_result(Agent::Gemini, r#"{"error":{"message":"bad key"}}"#, None),
            Err("bad key".into())
        );
        assert_eq!(
            extract_result(Agent::Gemini, r#"{"error":"plain"}"#, None),
            Err("plain".into())
        );
    }

    #[test]
    fn extract_codex() {
        assert_eq!(
            extract_result(Agent::Codex, "", Some("  done \n")),
            Ok("done".into())
        );
        assert_eq!(
            extract_result(Agent::Codex, "", Some("  \n")),
            Err("codex wrote no final message".into())
        );
        assert!(extract_result(Agent::Codex, "", None).is_err());
    }

    #[test]
    fn extract_plain_text_strips_ansi() {
        let raw = "\u{1b}[1;32mhello\u{1b}[0m \u{1b}]0;title\u{7}world\u{1b}]8;;x\u{1b}\\\n";
        assert_eq!(
            extract_result(Agent::Pi, raw, None),
            Ok("hello world".into())
        );
        assert_eq!(
            extract_result(Agent::Opencode, " \n\u{1b}[0m", None),
            Err("opencode printed no answer".into())
        );
    }

    #[test]
    fn exit_codes() {
        let report = |status, exit_code| AgentReport {
            status,
            agent: Agent::Pi,
            result: String::new(),
            exit_code,
        };
        assert_eq!(report(AgentRunStatus::Done, Some(7)).process_exit_code(), 0);
        assert_eq!(
            report(AgentRunStatus::Failed, Some(3)).process_exit_code(),
            3
        );
        assert_eq!(
            report(AgentRunStatus::Failed, Some(0)).process_exit_code(),
            1
        );
        assert_eq!(
            report(AgentRunStatus::Failed, Some(300)).process_exit_code(),
            255
        );
        assert_eq!(report(AgentRunStatus::Failed, None).process_exit_code(), 1);
        assert_eq!(
            report(AgentRunStatus::Timeout, None).process_exit_code(),
            124
        );
        assert_eq!(
            report(AgentRunStatus::Cancelled, None).process_exit_code(),
            130
        );
    }

    #[test]
    fn report_serializes_lowercase_and_reads_back() {
        let report = AgentReport {
            status: AgentRunStatus::Cancelled,
            agent: Agent::Opencode,
            result: "x".into(),
            exit_code: None,
        };
        let json = serde_json::to_string(&report).unwrap();
        assert!(json.contains(r#""status":"cancelled""#), "{json}");
        assert!(json.contains(r#""agent":"opencode""#), "{json}");
        assert_eq!(serde_json::from_str::<AgentReport>(&json).unwrap(), report);
    }

    #[test]
    fn a_prompt_starting_with_a_dash_is_not_a_flag() {
        let path = Path::new("/tmp/last.md");
        for agent in [
            Agent::Claude,
            Agent::Codex,
            Agent::Gemini,
            Agent::Opencode,
            Agent::Pi,
        ] {
            let args = headless_args(agent, "-v explain", path, &[]);
            assert!(
                args.contains(&" -v explain".to_string()),
                "{agent:?}: {args:?}"
            );
            assert!(!args.contains(&"-v explain".to_string()), "{agent:?}");
        }
    }
}
