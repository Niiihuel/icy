//! App glue for `icy term run`: the client command, the wrapper that runs inside the pane,
//! and the window's control server. Wire format and exit codes live in `icy_core::term_control`.

use std::collections::HashMap;
use std::io::{self, BufReader, Write};
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock, mpsc};
use std::thread;
use std::time::Duration;

use icy_core::agent_run::{Agent, AgentReport, AgentRunStatus};
use icy_core::agent_status::AgentStatus;
use icy_core::agent_transcript::{self, claude_turn, codex_turn, pi_last_answer, pi_sessions_dir};
use icy_core::platform;
use icy_core::session_server;
use icy_core::term_control::{
    CONTROL_ENV, ControlListener, ControlRequest, ControlStream, OUTPUT_LINES, RunReport,
    RunStatus, connect, control_socket_path, output_tail, parse_run_args, read_line, write_line,
};

use crate::{BridgeEvent, SessionManager};

const USAGE: &str =
    "usage: icy term run [--cwd DIR] [--title TEXT] [--timeout SECS] -- COMMAND [ARGS...]";
const POLL_INTERVAL: Duration = Duration::from_millis(200);
const AGENT_POLL_INTERVAL: Duration = Duration::from_millis(500);
const IDLE_POLLS_TO_SETTLE: u32 = 3;

/// Token -> exit reported by the pane's wrapper: None while the command runs.
type Pending = HashMap<String, Option<Option<i32>>>;

static PENDING: OnceLock<Mutex<Pending>> = OnceLock::new();
static NEXT_TOKEN: AtomicU64 = AtomicU64::new(1);

fn pending() -> &'static Mutex<Pending> {
    PENDING.get_or_init(Default::default)
}

/// The exit code the wrapper reported for `token`, once it has.
fn reported(token: &str) -> Option<Option<i32>> {
    pending().lock().unwrap().get(token).copied().flatten()
}

/// `ICY_CONTROL` overrides the window's socket; panes and other terminals find it by default.
pub(crate) fn socket_path() -> PathBuf {
    std::env::var_os(CONTROL_ENV).map_or_else(
        || control_socket_path(&session_server::default_directory()),
        PathBuf::from,
    )
}

/// `icy term run [flags] -- CMD...`, run by the agent's shell.
pub fn client_run(args: &[String]) -> ExitCode {
    let run = match parse_run_args(args) {
        Ok(run) => run,
        Err(error) => {
            eprintln!("icy term run: {error}");
            eprintln!("{USAGE}");
            return ExitCode::from(2);
        }
    };
    let mut stream = match connect(&socket_path()) {
        Ok(stream) => stream,
        Err(error) => {
            eprintln!("icy term run: cannot reach the icy window (is it open?): {error}");
            return ExitCode::from(2);
        }
    };
    let cwd = match run.cwd {
        Some(cwd) => std::env::current_dir().map(|dir| dir.join(cwd)),
        None => std::env::current_dir(),
    };
    let cwd = match cwd {
        Ok(cwd) => cwd,
        Err(error) => {
            eprintln!("icy term run: cannot resolve the working directory: {error}");
            return ExitCode::from(2);
        }
    };
    let request = ControlRequest::Run {
        argv: run.argv,
        cwd: Some(cwd),
        title: run.title,
    };
    if let Err(error) = write_line(&mut stream, &request) {
        eprintln!("icy term run: cannot reach icy: {error}");
        return ExitCode::from(2);
    }

    // The reader thread lets the timeout run without blocking on the socket.
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(read_line::<RunReport>(&mut BufReader::new(stream)));
    });
    let received = match run.timeout {
        Some(timeout) => rx.recv_timeout(timeout),
        None => rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected),
    };
    let report = match received {
        Ok(Ok(report)) => report,
        Ok(Err(error)) => {
            eprintln!("icy term run: icy closed the connection before replying: {error}");
            return ExitCode::from(2);
        }
        // The pane keeps running after a timeout; the caller only stops waiting.
        Err(mpsc::RecvTimeoutError::Timeout) => RunReport {
            status: RunStatus::Timeout,
            exit_code: None,
            output: String::new(),
        },
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            eprintln!("icy term run: no reply from icy");
            return ExitCode::from(2);
        }
    };
    println!(
        "{}",
        serde_json::to_string(&report).expect("RunReport serializes")
    );
    ExitCode::from(report.process_exit_code())
}

/// Runs inside the new pane: the command inherits the PTY, then the exit is reported and the
/// pane waits for Enter so the human can read the output.
pub fn child(token: &str, argv: &[String]) -> ExitCode {
    let (exit_code, message) = match std::process::Command::new(&argv[0])
        .args(&argv[1..])
        .status()
    {
        Ok(status) => match status.code() {
            Some(code) => (Some(code), format!("exited with code {code}")),
            None => (None, "was killed by a signal".to_string()),
        },
        Err(error) => {
            eprintln!("icy: {}: {error}", argv[0]);
            (Some(127), "could not start".to_string())
        }
    };
    if let Ok(mut stream) = connect(&socket_path()) {
        let exited = ControlRequest::Exited {
            token: token.to_string(),
            exit_code,
        };
        if write_line(&mut stream, &exited).is_ok() {
            let _ = read_line::<RunReport>(&mut BufReader::new(stream));
        }
    }
    print!("\r\n[icy] Process {message}. Press Enter to close.");
    let _ = io::stdout().flush();
    let mut line = String::new();
    let _ = io::stdin().read_line(&mut line);
    ExitCode::from(exit_code.map_or(1, |code| code.clamp(0, 255) as u8))
}

/// Binds the control socket and serves `icy term run` requests until the process exits.
pub fn serve(manager: Arc<Mutex<SessionManager>>, tx: mpsc::Sender<BridgeEvent>) {
    let path = control_socket_path(&session_server::default_directory());
    let listener = match ControlListener::bind(&path) {
        Ok(listener) => listener,
        Err(error) => {
            // icy keeps working without the control socket; only `icy term run` is unavailable.
            eprintln!("icy: term control socket unavailable: {error}");
            return;
        }
    };
    let spawned = thread::Builder::new()
        .name("icy-term-control".into())
        .spawn(move || {
            while let Ok(stream) = listener.accept() {
                let manager = Arc::clone(&manager);
                let tx = tx.clone();
                thread::spawn(move || handle(stream, &manager, &tx));
            }
        });
    if let Err(error) = spawned {
        eprintln!("icy: term control thread failed to start: {error}");
    }
}

fn handle(stream: ControlStream, manager: &Mutex<SessionManager>, tx: &mpsc::Sender<BridgeEvent>) {
    let mut reader = BufReader::new(stream);
    let Ok(request) = read_line::<ControlRequest>(&mut reader) else {
        return;
    };
    let _ = match request {
        ControlRequest::Run { argv, cwd, title } => {
            write_line(reader.get_mut(), &run(&argv, cwd, title, manager, tx))
        }
        ControlRequest::Exited { token, exit_code } => {
            if let Some(slot) = pending().lock().unwrap().get_mut(&token) {
                *slot = Some(exit_code);
            }
            write_line(
                reader.get_mut(),
                &RunReport {
                    status: RunStatus::Exited,
                    exit_code,
                    output: String::new(),
                },
            )
        }
        ControlRequest::Agent { agent, prompt, cwd } => write_line(
            reader.get_mut(),
            &run_agent(agent, &prompt, cwd, manager, tx),
        ),
    };
}

fn agent_failed(agent: Agent, result: String) -> AgentReport {
    AgentReport {
        status: AgentRunStatus::Failed,
        agent,
        result,
        exit_code: None,
    }
}

/// The pane's status, or None once it is closed or its process has ended.
fn pane_status(manager: &Mutex<SessionManager>, id: u64) -> Option<AgentStatus> {
    manager
        .lock()
        .unwrap()
        .sessions
        .iter()
        .find(|s| s.id == id && s.is_alive())
        .map(|session| session.info().status)
}

/// The last lines of the pane's screen as plain text.
fn pane_screen(manager: &Mutex<SessionManager>, id: u64) -> String {
    manager
        .lock()
        .unwrap()
        .sessions
        .iter()
        .find(|s| s.id == id)
        .map(|session| {
            let text: Vec<String> = session
                .frame()
                .0
                .rows
                .iter()
                .map(|row| row.plain_text())
                .collect();
            output_tail(&text.join("\n"), OUTPUT_LINES)
        })
        .unwrap_or_default()
}

/// Opens the agent in a visible pane and waits for its turn to end. Claude and Codex are read from their
/// transcripts; the others by the pane's status (pi's answer from its history, the rest from the screen).
/// Waits without a timeout: the client gives up on its own.
fn run_agent(
    agent: Agent,
    prompt: &str,
    cwd: Option<PathBuf>,
    manager: &Mutex<SessionManager>,
    tx: &mpsc::Sender<BridgeEvent>,
) -> AgentReport {
    let since = agent_transcript::launch_since();
    let Some(cwd) = cwd else {
        return agent_failed(agent, "expected a working directory".into());
    };
    let launched = manager
        .lock()
        .unwrap()
        .launch_cli(agent.program(), cwd.clone(), Some(prompt));
    let id = match launched {
        Ok(id) => id,
        Err(error) => return agent_failed(agent, error),
    };
    let _ = tx.send(BridgeEvent::SessionsDirty);
    let _ = tx.send(BridgeEvent::TilingDirty);
    let _ = tx.send(BridgeEvent::PtyDirty);

    let home = platform::home_dir();
    let claude_projects = home.as_ref().map(|home| home.join(".claude/projects"));
    let codex_sessions = std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| home.as_ref().map(|home| home.join(".codex")))
        .map(|codex| codex.join("sessions"));
    let pi_sessions = pi_sessions_dir(home.as_deref());

    let closed = || AgentReport {
        status: AgentRunStatus::Cancelled,
        agent,
        result: "the pane was closed before the turn ended".into(),
        exit_code: None,
    };
    let done = |result: String| AgentReport {
        status: AgentRunStatus::Done,
        agent,
        result,
        exit_code: Some(0),
    };
    let mut worked = false;
    let mut settled = 0;
    loop {
        thread::sleep(AGENT_POLL_INTERVAL);
        let Some(status) = pane_status(manager, id) else {
            return closed();
        };
        let transcript = match agent {
            Agent::Claude => claude_projects
                .as_deref()
                .and_then(|projects| claude_turn(projects, &cwd, since)),
            Agent::Codex => codex_sessions
                .as_deref()
                .and_then(|sessions| codex_turn(sessions, &cwd, since)),
            _ => None,
        };
        if let Some(answer) = transcript {
            return done(answer);
        }
        // Status can read idle for a moment between tool calls: require it to hold.
        settled = match status {
            AgentStatus::Idle | AgentStatus::Done => settled + 1,
            _ => 0,
        };
        match status {
            AgentStatus::Working => worked = true,
            AgentStatus::Failed => {
                return AgentReport {
                    status: AgentRunStatus::Failed,
                    agent,
                    result: pane_screen(manager, id),
                    exit_code: None,
                };
            }
            // A human has to answer in the pane, so keep waiting.
            // Claude and Codex end only by their history, which holds the real answer.
            AgentStatus::Idle | AgentStatus::Done
                if worked
                    && settled >= IDLE_POLLS_TO_SETTLE
                    && !matches!(agent, Agent::Claude | Agent::Codex) =>
            {
                let answer = match agent {
                    Agent::Pi => pi_sessions
                        .as_deref()
                        .and_then(|sessions| pi_last_answer(sessions, since)),
                    _ => None,
                };
                return done(answer.unwrap_or_else(|| pane_screen(manager, id)));
            }
            AgentStatus::Idle | AgentStatus::Done | AgentStatus::Blocked => {}
        }
    }
}

fn cancelled(output: String) -> RunReport {
    RunReport {
        status: RunStatus::Cancelled,
        exit_code: None,
        output,
    }
}

fn run(
    argv: &[String],
    cwd: Option<PathBuf>,
    title: Option<String>,
    manager: &Mutex<SessionManager>,
    tx: &mpsc::Sender<BridgeEvent>,
) -> RunReport {
    if argv.is_empty() {
        return cancelled("expected a command".into());
    }
    let token = format!(
        "{}-{}",
        std::process::id(),
        NEXT_TOKEN.fetch_add(1, Ordering::Relaxed)
    );
    pending().lock().unwrap().insert(token.clone(), None);
    let launched = manager
        .lock()
        .unwrap()
        .launch_term_child(&token, argv, cwd, title);
    let id = match launched {
        Ok(id) => id,
        Err(error) => {
            pending().lock().unwrap().remove(&token);
            return cancelled(error);
        }
    };
    let _ = tx.send(BridgeEvent::SessionsDirty);
    let _ = tx.send(BridgeEvent::TilingDirty);
    let _ = tx.send(BridgeEvent::PtyDirty);

    let (status, exit_code) = loop {
        thread::sleep(POLL_INTERVAL);
        if let Some(exit_code) = reported(&token) {
            break (RunStatus::Exited, exit_code);
        }
        let alive = manager
            .lock()
            .unwrap()
            .sessions
            .iter()
            .any(|s| s.id == id && s.is_alive());
        if !alive {
            // The pane may have reported its exit right before the human closed it.
            break match reported(&token) {
                Some(exit_code) => (RunStatus::Exited, exit_code),
                None => (RunStatus::Cancelled, None),
            };
        }
    };
    let output = pane_screen(manager, id);
    pending().lock().unwrap().remove(&token);
    RunReport {
        status,
        exit_code,
        output,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn term_child_pane_is_placed_and_titled_from_argv() {
        let root = tempfile::tempdir().unwrap();
        let mut manager = SessionManager::new(root.path().into(), Arc::new(|| {}));
        let argv: Vec<String> = ["sudo", "pacman", "-Syu", "--noconfirm", "--overwrite", "*"]
            .into_iter()
            .map(String::from)
            .collect();
        let id = manager
            .launch_term_child("test-token", &argv, None, None)
            .unwrap();

        let session = manager.sessions.iter().find(|s| s.id == id).unwrap();
        assert_eq!(session.info().title.chars().count(), 40);
        assert!(argv.join(" ").starts_with(&session.info().title));
        assert_eq!(manager.tiling.pane_order(), [id]);
    }
}
