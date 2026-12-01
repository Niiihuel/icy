//! `icy term run`: a visible pane the caller waits on. One JSON object per line over the
//! window's control socket.

use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use interprocess::local_socket::traits::Listener as _;
use serde::{Deserialize, Serialize, de::DeserializeOwned};

use crate::agent_run::Agent;
use crate::platform;

pub const CONTROL_ENV: &str = "ICY_CONTROL";
/// argv[1] of the wrapper that runs the command inside the pane and reports its exit code.
pub const CHILD_ARG: &str = "__term-child";
/// Lines of the pane's screen returned to the caller.
pub const OUTPUT_LINES: usize = 40;

pub fn control_socket_path(dir: &Path) -> PathBuf {
    dir.join("control.sock")
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ControlRequest {
    Run {
        argv: Vec<String>,
        cwd: Option<PathBuf>,
        title: Option<String>,
    },
    Exited {
        token: String,
        exit_code: Option<i32>,
    },
    /// `icy agent run --visible`: the window opens the CLI in a pane and replies with an `AgentReport`.
    Agent {
        agent: Agent,
        prompt: String,
        cwd: Option<PathBuf>,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RunStatus {
    Exited,
    Cancelled,
    Timeout,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct RunReport {
    pub status: RunStatus,
    pub exit_code: Option<i32>,
    pub output: String,
}

impl RunReport {
    /// Exited mirrors the command's code (clamped to 0..=255; a missing code, e.g. killed by a signal, is 1);
    /// Cancelled is 130 (like Ctrl+C); Timeout is 124 (like `timeout(1)`).
    pub fn process_exit_code(&self) -> u8 {
        match self.status {
            RunStatus::Exited => self.exit_code.map_or(1, |code| code.clamp(0, 255) as u8),
            RunStatus::Cancelled => 130,
            RunStatus::Timeout => 124,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunArgs {
    pub argv: Vec<String>,
    pub cwd: Option<PathBuf>,
    pub title: Option<String>,
    pub timeout: Option<Duration>,
}

/// Parses the arguments after `icy term run`: `[--cwd DIR] [--title TEXT] [--timeout SECS] -- CMD [ARGS...]`.
/// Flags may come in any order before `--`; `--` and a non-empty command are required;
/// unknown flags, a flag missing its value, or a non-numeric/zero timeout are errors (Err with a short message).
pub fn parse_run_args(args: &[String]) -> Result<RunArgs, String> {
    let mut parsed = RunArgs {
        argv: Vec::new(),
        cwd: None,
        title: None,
        timeout: None,
    };
    let mut iter = args.iter();
    loop {
        let Some(arg) = iter.next() else {
            return Err("missing `--` before the command".into());
        };
        match arg.as_str() {
            "--" => break,
            "--cwd" => parsed.cwd = Some(PathBuf::from(flag_value(&mut iter, arg)?)),
            "--title" => parsed.title = Some(flag_value(&mut iter, arg)?),
            "--timeout" => {
                let value = flag_value(&mut iter, arg)?;
                let secs = value
                    .parse::<u64>()
                    .ok()
                    .filter(|&secs| secs > 0)
                    .ok_or_else(|| {
                        format!("--timeout expects a positive number of seconds, got `{value}`")
                    })?;
                parsed.timeout = Some(Duration::from_secs(secs));
            }
            other => return Err(format!("unknown option `{other}`")),
        }
    }
    parsed.argv = iter.cloned().collect();
    if parsed.argv.is_empty() {
        return Err("expected a command after `--`".into());
    }
    Ok(parsed)
}

fn flag_value(iter: &mut std::slice::Iter<'_, String>, flag: &str) -> Result<String, String> {
    iter.next()
        .cloned()
        .ok_or_else(|| format!("{flag} expects a value"))
}

/// The last `lines` lines of a screen dump: trailing whitespace trimmed per line, trailing blank lines dropped.
pub fn output_tail(text: &str, lines: usize) -> String {
    let all: Vec<&str> = text.lines().map(str::trim_end).collect();
    let end = all
        .iter()
        .rposition(|line| !line.is_empty())
        .map_or(0, |i| i + 1);
    let start = end.saturating_sub(lines);
    all[start..end].join("\n")
}

/// Writes `value` as one JSON line and flushes.
pub fn write_line<T: Serialize>(writer: &mut impl Write, value: &T) -> io::Result<()> {
    serde_json::to_writer(&mut *writer, value)?;
    writer.write_all(b"\n")?;
    writer.flush()
}

/// Reads one JSON line; EOF before a line is `io::ErrorKind::UnexpectedEof`; bad JSON is `io::ErrorKind::InvalidData`.
pub fn read_line<T: DeserializeOwned>(reader: &mut impl BufRead) -> io::Result<T> {
    let mut line = String::new();
    if reader.read_line(&mut line)? == 0 {
        return Err(io::Error::new(
            io::ErrorKind::UnexpectedEof,
            "control connection closed before a message",
        ));
    }
    serde_json::from_str(line.trim_end())
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

pub type ControlStream = interprocess::local_socket::Stream;

pub struct ControlListener(interprocess::local_socket::Listener);

impl ControlListener {
    pub fn bind(path: &Path) -> io::Result<Self> {
        platform::listen_session_socket(path).map(Self)
    }

    pub fn accept(&self) -> io::Result<ControlStream> {
        self.0.accept()
    }
}

pub fn connect(path: &Path) -> io::Result<ControlStream> {
    platform::connect_session_socket(path)
}

#[cfg(test)]
mod tests {
    use std::io::BufReader;

    use super::*;

    fn args(items: &[&str]) -> Vec<String> {
        items.iter().map(|item| (*item).to_string()).collect()
    }

    #[test]
    fn parses_full_and_minimal_run_args() {
        assert_eq!(
            parse_run_args(&args(&[
                "--cwd",
                "/tmp",
                "--title",
                "Update",
                "--timeout",
                "30",
                "--",
                "sudo",
                "pacman",
                "-Syu",
            ])),
            Ok(RunArgs {
                argv: args(&["sudo", "pacman", "-Syu"]),
                cwd: Some(PathBuf::from("/tmp")),
                title: Some("Update".into()),
                timeout: Some(Duration::from_secs(30)),
            })
        );
        assert_eq!(
            parse_run_args(&args(&["--", "ls"])),
            Ok(RunArgs {
                argv: args(&["ls"]),
                cwd: None,
                title: None,
                timeout: None,
            })
        );
    }

    #[test]
    fn rejects_invalid_run_args() {
        assert!(parse_run_args(&args(&["ls"])).is_err());
        assert!(parse_run_args(&args(&["--"])).is_err());
        assert!(parse_run_args(&args(&["--x", "--", "ls"])).is_err());
        assert!(parse_run_args(&args(&["--timeout", "0", "--", "ls"])).is_err());
        assert!(parse_run_args(&args(&["--timeout", "abc", "--", "ls"])).is_err());
        assert!(parse_run_args(&args(&["--cwd"])).is_err());
    }

    #[test]
    fn output_tail_trims_and_keeps_last_lines() {
        assert_eq!(output_tail("a  \nb\t\n\n  \n", 10), "a\nb");
        assert_eq!(output_tail("1\n2\n3\n4\n", 2), "3\n4");
        assert_eq!(output_tail("", 5), "");
    }

    #[test]
    fn serde_shapes_match_protocol() {
        let run = ControlRequest::Run {
            argv: args(&["ls"]),
            cwd: None,
            title: None,
        };
        let json = serde_json::to_value(&run).unwrap();
        assert_eq!(json["type"], "run");

        let exited = ControlRequest::Exited {
            token: "t".into(),
            exit_code: Some(0),
        };
        let text = serde_json::to_string(&exited).unwrap();
        assert_eq!(
            serde_json::from_str::<ControlRequest>(&text).unwrap(),
            exited
        );

        let report = RunReport {
            status: RunStatus::Cancelled,
            exit_code: None,
            output: String::new(),
        };
        let json = serde_json::to_value(&report).unwrap();
        assert_eq!(json["status"], "cancelled");

        let agent = ControlRequest::Agent {
            agent: Agent::Pi,
            prompt: "hi".into(),
            cwd: Some(PathBuf::from("/tmp")),
        };
        let json = serde_json::to_value(&agent).unwrap();
        assert_eq!(json["type"], "agent");
        assert_eq!(json["agent"], "pi");
        assert_eq!(
            serde_json::from_value::<ControlRequest>(json).unwrap(),
            agent
        );
    }

    #[test]
    fn process_exit_codes() {
        let report = |status, exit_code| RunReport {
            status,
            exit_code,
            output: String::new(),
        };
        assert_eq!(report(RunStatus::Exited, Some(3)).process_exit_code(), 3);
        assert_eq!(
            report(RunStatus::Exited, Some(300)).process_exit_code(),
            255
        );
        assert_eq!(report(RunStatus::Exited, Some(-1)).process_exit_code(), 0);
        assert_eq!(report(RunStatus::Exited, None).process_exit_code(), 1);
        assert_eq!(report(RunStatus::Cancelled, None).process_exit_code(), 130);
        assert_eq!(report(RunStatus::Timeout, None).process_exit_code(), 124);
    }

    #[test]
    fn socket_round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let path = control_socket_path(dir.path());
        let listener = ControlListener::bind(&path).unwrap();

        let server = std::thread::spawn(move || {
            let stream = listener.accept().unwrap();
            let mut reader = BufReader::new(stream);
            let request: ControlRequest = read_line(&mut reader).unwrap();
            let report = RunReport {
                status: RunStatus::Exited,
                exit_code: Some(0),
                output: "done".into(),
            };
            write_line(reader.get_mut(), &report).unwrap();
            request
        });

        let request = ControlRequest::Run {
            argv: args(&["ls"]),
            cwd: None,
            title: Some("t".into()),
        };
        let mut stream = connect(&path).unwrap();
        write_line(&mut stream, &request).unwrap();
        let report: RunReport = read_line(&mut BufReader::new(stream)).unwrap();

        assert_eq!(server.join().unwrap(), request);
        assert_eq!(report.status, RunStatus::Exited);
        assert_eq!(report.output, "done");
    }
}
