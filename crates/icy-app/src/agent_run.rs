//! App glue for `icy agent run`: spawns the agent CLI headless, waits for it, and prints one JSON report.
//! Argument parsing and result extraction live in `icy_core::agent_run`.

use std::io::{BufReader, Read};
use std::path::PathBuf;
use std::process::{Command, ExitCode, ExitStatus, Stdio};
use std::sync::{Arc, Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use icy_core::agent_run::{
    Agent, AgentReport, AgentRunStatus, DEPTH_ENV, extract_result, headless_args, next_depth,
    parse_agent_args,
};
use icy_core::platform;
use icy_core::term_control::{ControlRequest, connect, output_tail, read_line, write_line};

use crate::term_control;

pub const USAGE: &str = "usage: icy agent run <claude|codex|gemini|opencode|pi> [--visible] [--cwd DIR] [--timeout SECS] PROMPT [-- EXTRA_ARGS...]";
const STDERR_TAIL_LINES: usize = 20;
const POLL_INTERVAL: Duration = Duration::from_millis(100);
// A grandchild (an MCP server, a shell) can keep the pipe open after the agent exits.
const PIPE_GRACE: Duration = Duration::from_secs(2);

enum Outcome {
    Exited(ExitStatus),
    TimedOut,
}

pub fn run(args: &[String]) -> ExitCode {
    let parsed = match parse_agent_args(args) {
        Ok(parsed) => parsed,
        Err(err) => {
            eprintln!("icy agent run: {err}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    let agent = parsed.agent;
    let base = match std::env::current_dir() {
        Ok(dir) => dir,
        Err(err) => {
            return emit(failed(
                agent,
                format!("could not read the current directory: {err}"),
                None,
            ));
        }
    };
    let cwd = match parsed.cwd {
        Some(dir) => base.join(dir),
        None => base,
    };
    if parsed.visible {
        // Not depth-limited: a visible run has a human watching the pane.
        return run_visible(agent, parsed.prompt, cwd, parsed.timeout);
    }
    let depth = match next_depth(std::env::var(DEPTH_ENV).ok().as_deref()) {
        Ok(depth) => depth,
        Err(err) => return emit(failed(agent, err, None)),
    };
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |elapsed| elapsed.as_nanos());
    let last_message =
        std::env::temp_dir().join(format!("icy-agent-{}-{nanos}.md", std::process::id()));
    let cli_args = headless_args(agent, &parsed.prompt, &last_message, &parsed.extra);
    let (program, argv) = if agent == Agent::Pi {
        let (program, argv) = platform::pi_launch_command(agent.program().into(), cli_args, &cwd);
        (PathBuf::from(program), argv)
    } else {
        (platform::resolve_program(agent.program()), cli_args)
    };

    let mut command = Command::new(&program);
    command
        .args(&argv)
        .current_dir(&cwd)
        .env(DEPTH_ENV, depth.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    eprintln!(
        "icy agent: running {} in {}…",
        agent.program(),
        cwd.display()
    );
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(err) => {
            let message = format!("could not start {}: {err}", program.display());
            return emit(failed(agent, message, Some(127)));
        }
    };
    let stdout_reader = drain(child.stdout.take());
    let stderr_reader = drain(child.stderr.take());

    let started = Instant::now();
    let outcome = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Outcome::Exited(status),
            Ok(None) => {}
            Err(err) => {
                let _ = child.kill();
                let message = format!("could not wait for {}: {err}", agent.program());
                return emit(failed(agent, message, None));
            }
        }
        if parsed
            .timeout
            .is_some_and(|limit| started.elapsed() >= limit)
        {
            let _ = child.kill();
            let _ = child.wait();
            break Outcome::TimedOut;
        }
        thread::sleep(POLL_INTERVAL);
    };

    let stdout = stdout_reader.collect();
    let stderr_tail = output_tail(&stderr_reader.collect(), STDERR_TAIL_LINES);
    let last_text = std::fs::read_to_string(&last_message).ok();
    let _ = std::fs::remove_file(&last_message);

    let report = match outcome {
        Outcome::TimedOut => AgentReport {
            status: AgentRunStatus::Timeout,
            agent,
            result: stderr_tail,
            exit_code: None,
        },
        Outcome::Exited(status) => {
            let extracted = extract_result(agent, &stdout, last_text.as_deref());
            match (status.success(), extracted) {
                (true, Ok(text)) => AgentReport {
                    status: AgentRunStatus::Done,
                    agent,
                    result: text,
                    exit_code: Some(0),
                },
                (_, extracted) => {
                    let reason = extracted.err().unwrap_or_else(|| {
                        let code = status.code().map_or("none".to_string(), |c| c.to_string());
                        format!("{} exited with code {code}", agent.program())
                    });
                    let result = if stderr_tail.is_empty() {
                        reason
                    } else {
                        format!("{reason}\n{stderr_tail}")
                    };
                    AgentReport {
                        status: AgentRunStatus::Failed,
                        agent,
                        result,
                        exit_code: status.code(),
                    }
                }
            }
        }
    };
    emit(report)
}

/// A child pipe read on its own thread, so the wait loop never blocks on a full pipe.
struct Drain {
    bytes: Arc<Mutex<Vec<u8>>>,
    done: mpsc::Receiver<()>,
}

impl Drain {
    /// What was read, waiting at most `PIPE_GRACE` for the pipe to close; never joins the thread.
    fn collect(self) -> String {
        let _ = self.done.recv_timeout(PIPE_GRACE);
        String::from_utf8_lossy(&self.bytes.lock().unwrap()).into_owned()
    }
}

fn drain(pipe: Option<impl Read + Send + 'static>) -> Drain {
    let bytes = Arc::new(Mutex::new(Vec::new()));
    let (tx, done) = mpsc::channel();
    let sink = Arc::clone(&bytes);
    thread::spawn(move || {
        if let Some(mut pipe) = pipe {
            let mut chunk = [0u8; 8192];
            while let Ok(read @ 1..) = pipe.read(&mut chunk) {
                sink.lock().unwrap().extend_from_slice(&chunk[..read]);
            }
        }
        let _ = tx.send(());
    });
    Drain { bytes, done }
}

/// Asks the icy window to run the agent in a visible pane (over its control socket) and waits for the report.
fn run_visible(agent: Agent, prompt: String, cwd: PathBuf, timeout: Option<Duration>) -> ExitCode {
    let needs_window = |err: std::io::Error| {
        eprintln!("icy agent run --visible needs the icy window open: {err}");
        ExitCode::from(2)
    };
    let mut stream = match connect(&term_control::socket_path()) {
        Ok(stream) => stream,
        Err(err) => return needs_window(err),
    };
    let request = ControlRequest::Agent {
        agent,
        prompt,
        cwd: Some(cwd),
    };
    if let Err(err) = write_line(&mut stream, &request) {
        return needs_window(err);
    }

    // The reader thread lets the timeout run without blocking on the socket.
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(read_line::<AgentReport>(&mut BufReader::new(stream)));
    });
    let received = match timeout {
        Some(timeout) => rx.recv_timeout(timeout),
        None => rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected),
    };
    let report = match received {
        Ok(Ok(report)) => report,
        Ok(Err(err)) => {
            eprintln!("icy agent run: icy closed the connection before replying: {err}");
            return ExitCode::from(2);
        }
        // The pane stays open after a timeout; the caller only stops waiting.
        Err(mpsc::RecvTimeoutError::Timeout) => AgentReport {
            status: AgentRunStatus::Timeout,
            agent,
            result: "the pane is still open in icy".into(),
            exit_code: None,
        },
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            eprintln!("icy agent run: no reply from icy");
            return ExitCode::from(2);
        }
    };
    emit(report)
}

fn failed(agent: Agent, result: String, exit_code: Option<i32>) -> AgentReport {
    AgentReport {
        status: AgentRunStatus::Failed,
        agent,
        result,
        exit_code,
    }
}

fn emit(report: AgentReport) -> ExitCode {
    match serde_json::to_string(&report) {
        Ok(line) => println!("{line}"),
        Err(err) => eprintln!("icy agent run: {err}"),
    }
    ExitCode::from(report.process_exit_code())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collect_returns_without_waiting_for_a_pipe_that_stays_open() {
        let (reader, mut writer) = std::io::pipe().unwrap();
        std::io::Write::write_all(&mut writer, b"partial").unwrap();
        let started = Instant::now();
        // `writer` stays open, like a grandchild holding the agent's stdout.
        assert_eq!(drain(Some(reader)).collect(), "partial");
        assert!(started.elapsed() < PIPE_GRACE + Duration::from_secs(1));
        drop(writer);
    }
}
