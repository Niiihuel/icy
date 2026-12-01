//! `icy mcp`: a stdio MCP server. Each tool call runs this binary's `term run` or `agent run`
//! subcommand and returns its JSON line. Protocol handling lives in `icy_core::mcp`.

use std::io::{BufRead, Write};
use std::path::Path;
use std::process::{Command, ExitCode, Stdio};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;

use icy_core::mcp::{McpAction, handle_line, tool_result};
use serde_json::Value;

const STDERR_TAIL_LINES: usize = 20;

type Stdout = Arc<Mutex<std::io::Stdout>>;

/// Serves MCP over stdin/stdout until stdin closes. Tool calls still running then are abandoned.
pub fn serve() -> ExitCode {
    let cwd = match std::env::current_dir() {
        Ok(cwd) => cwd,
        Err(err) => {
            eprintln!("icy mcp: cannot read the current directory: {err}");
            return ExitCode::FAILURE;
        }
    };
    let exe = match std::env::current_exe() {
        Ok(exe) => exe,
        Err(err) => {
            eprintln!("icy mcp: cannot find the icy executable: {err}");
            return ExitCode::FAILURE;
        }
    };
    let stdout: Stdout = Arc::new(Mutex::new(std::io::stdout()));
    for line in std::io::stdin().lock().lines() {
        let line = match line {
            Ok(line) => line,
            Err(err) => {
                eprintln!("icy mcp: cannot read stdin: {err}");
                return ExitCode::FAILURE;
            }
        };
        if line.trim().is_empty() {
            continue;
        }
        match handle_line(&line, &cwd) {
            McpAction::Reply(value) => write_line(&stdout, &value),
            McpAction::Ignore => {}
            McpAction::Call { id, args } => {
                let (stdout, exe) = (Arc::clone(&stdout), exe.clone());
                thread::spawn(move || write_line(&stdout, &run_tool(&exe, id, &args)));
            }
        }
    }
    ExitCode::SUCCESS
}

/// Runs `icy <args>` and turns its output into the tool result for `id`.
fn run_tool(exe: &Path, id: Value, args: &[String]) -> Value {
    let output = match Command::new(exe).args(args).stdin(Stdio::null()).output() {
        Ok(output) => output,
        Err(err) => return tool_result(id, format!("could not start icy: {err}"), true),
    };
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if stdout.is_empty() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return tool_result(id, tail_lines(&stderr, STDERR_TAIL_LINES), true);
    }
    tool_result(id, stdout, !output.status.success())
}

fn tail_lines(text: &str, count: usize) -> String {
    let lines: Vec<&str> = text.lines().collect();
    lines[lines.len().saturating_sub(count)..].join("\n")
}

fn write_line(stdout: &Stdout, value: &Value) {
    let Ok(line) = serde_json::to_string(value) else {
        return;
    };
    // One lock per message keeps concurrent tool results from interleaving.
    let mut stdout = stdout.lock().unwrap_or_else(PoisonError::into_inner);
    let _ = writeln!(stdout, "{line}");
    let _ = stdout.flush();
}

#[cfg(test)]
mod tests {
    use super::tail_lines;

    #[test]
    fn tail_keeps_the_last_lines() {
        assert_eq!(tail_lines("a\nb\nc", 2), "b\nc");
        assert_eq!(tail_lines("a\nb", 20), "a\nb");
        assert_eq!(tail_lines("", 20), "");
    }
}
