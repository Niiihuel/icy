//! `icy mcp`: the pure JSON-RPC side of a stdio MCP server. Each tool maps to the matching
//! `icy term run` / `icy agent run` arguments; the app runs them and returns their output.

use std::path::Path;

use serde_json::{Value, json};

use crate::agent_run::Agent;

const PROTOCOL_VERSION: &str = "2025-06-18";

/// What to do with one incoming JSON-RPC message.
#[derive(Debug, PartialEq)]
pub enum McpAction {
    /// Write this response line now.
    Reply(Value),
    /// Run a tool; the response for `id` is built later with `tool_result`.
    Call { id: Value, args: Vec<String> },
    /// A notification or a response: nothing to write.
    Ignore,
}

/// Handles one line. `cwd` is the server's working directory, the default for tools.
pub fn handle_line(line: &str, cwd: &Path) -> McpAction {
    let Ok(message) = serde_json::from_str::<Value>(line) else {
        return McpAction::Reply(json!({
            "jsonrpc": "2.0",
            "id": null,
            "error": {"code": -32700, "message": "Parse error"},
        }));
    };
    let (Some(id), Some(method)) = (
        message.get("id").cloned(),
        message.get("method").and_then(Value::as_str),
    ) else {
        return McpAction::Ignore;
    };
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    match method {
        "initialize" => McpAction::Reply(response(id, initialize(&params))),
        "ping" => McpAction::Reply(response(id, json!({}))),
        "tools/list" => McpAction::Reply(response(
            id,
            json!({"tools": [term_run_tool(), agent_run_tool()]}),
        )),
        "tools/call" => tool_call(id, &params, cwd),
        _ => McpAction::Reply(json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": {"code": -32601, "message": "Method not found"},
        })),
    }
}

/// The `tools/call` response for `id`.
pub fn tool_result(id: Value, text: String, is_error: bool) -> Value {
    response(
        id,
        json!({"content": [{"type": "text", "text": text}], "isError": is_error}),
    )
}

fn response(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

fn initialize(params: &Value) -> Value {
    let version = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .unwrap_or(PROTOCOL_VERSION);
    json!({
        "protocolVersion": version,
        "capabilities": {"tools": {}},
        "serverInfo": {"name": "icy", "version": env!("CARGO_PKG_VERSION")},
    })
}

fn term_run_tool() -> Value {
    json!({
        "name": "term_run",
        "description": "Run a command in a new visible icy terminal pane, where the user can type (for example a sudo password), and wait until it exits or the user closes the pane. Returns {status: exited|cancelled|timeout, exit_code, output}.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "command": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Program and arguments, e.g. [\"sudo\",\"pacman\",\"-Syu\"]",
                },
                "cwd": {"type": "string"},
                "title": {"type": "string"},
                "timeout_secs": {"type": "integer", "minimum": 1},
            },
            "required": ["command"],
        },
    })
}

fn agent_run_tool() -> Value {
    json!({
        "name": "agent_run",
        "description": "Delegate a task to another coding agent CLI and wait for its final answer. Headless by default; visible opens an icy pane the user can watch and steer. Returns {status: done|failed|timeout|cancelled, agent, result, exit_code}.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "agent": {
                    "type": "string",
                    "enum": ["claude", "codex", "gemini", "opencode", "pi"],
                },
                "prompt": {"type": "string"},
                "visible": {"type": "boolean"},
                "cwd": {"type": "string"},
                "timeout_secs": {"type": "integer", "minimum": 1},
            },
            "required": ["agent", "prompt"],
        },
    })
}

fn tool_call(id: Value, params: &Value, cwd: &Path) -> McpAction {
    let arguments = params.get("arguments").cloned().unwrap_or(Value::Null);
    let built = match params.get("name").and_then(Value::as_str) {
        Some("term_run") => term_run_args(&arguments, cwd),
        Some("agent_run") => agent_run_args(&arguments, cwd),
        Some(other) => Err(format!("unknown tool `{other}`")),
        None => Err("missing tool name".to_string()),
    };
    match built {
        Ok(args) => McpAction::Call { id, args },
        Err(reason) => McpAction::Reply(tool_result(id, reason, true)),
    }
}

fn term_run_args(arguments: &Value, cwd: &Path) -> Result<Vec<String>, String> {
    let command = arguments
        .get("command")
        .and_then(Value::as_array)
        .filter(|items| !items.is_empty())
        .and_then(|items| {
            items
                .iter()
                .map(|item| item.as_str().map(str::to_string))
                .collect::<Option<Vec<_>>>()
        })
        .ok_or("`command` must be a non-empty array of strings")?;
    let mut args = vec![
        "term".to_string(),
        "run".to_string(),
        "--cwd".to_string(),
        cwd_arg(arguments, cwd)?,
    ];
    if let Some(title) = str_arg(arguments, "title")? {
        args.extend(["--title".to_string(), title.to_string()]);
    }
    if let Some(secs) = timeout_arg(arguments)? {
        args.extend(["--timeout".to_string(), secs.to_string()]);
    }
    args.push("--".to_string());
    args.extend(command);
    Ok(args)
}

fn agent_run_args(arguments: &Value, cwd: &Path) -> Result<Vec<String>, String> {
    let name = str_arg(arguments, "agent")?.ok_or("`agent` is required")?;
    let agent = Agent::parse(name).ok_or_else(|| format!("unknown agent `{name}`"))?;
    let prompt = str_arg(arguments, "prompt")?
        .filter(|prompt| !prompt.trim().is_empty())
        .ok_or("`prompt` must be a non-empty string")?;
    let mut args = vec![
        "agent".to_string(),
        "run".to_string(),
        agent.program().to_string(),
    ];
    if bool_arg(arguments, "visible")? {
        args.push("--visible".to_string());
    }
    args.extend(["--cwd".to_string(), cwd_arg(arguments, cwd)?]);
    if let Some(secs) = timeout_arg(arguments)? {
        args.extend(["--timeout".to_string(), secs.to_string()]);
    }
    // The CLI parser reads a leading `--` as an option; a space keeps it a prompt.
    args.push(if prompt.starts_with('-') {
        format!(" {prompt}")
    } else {
        prompt.to_string()
    });
    Ok(args)
}

fn cwd_arg(arguments: &Value, cwd: &Path) -> Result<String, String> {
    Ok(str_arg(arguments, "cwd")?
        .map_or_else(|| cwd.to_string_lossy().into_owned(), str::to_string))
}

fn str_arg<'a>(arguments: &'a Value, key: &str) -> Result<Option<&'a str>, String> {
    match arguments.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_str()
            .map(Some)
            .ok_or_else(|| format!("`{key}` must be a string")),
    }
}

fn bool_arg(arguments: &Value, key: &str) -> Result<bool, String> {
    match arguments.get(key) {
        None | Some(Value::Null) => Ok(false),
        Some(value) => value
            .as_bool()
            .ok_or_else(|| format!("`{key}` must be a boolean")),
    }
}

fn timeout_arg(arguments: &Value) -> Result<Option<u64>, String> {
    match arguments.get("timeout_secs") {
        None | Some(Value::Null) => Ok(None),
        Some(value) => value
            .as_u64()
            .filter(|&secs| secs >= 1)
            .map(Some)
            .ok_or_else(|| "`timeout_secs` must be a positive integer".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn handle(message: Value) -> McpAction {
        handle_line(&message.to_string(), Path::new("/work"))
    }

    fn call(name: &str, arguments: Value) -> McpAction {
        handle(json!({
            "jsonrpc": "2.0", "id": 7, "method": "tools/call",
            "params": {"name": name, "arguments": arguments},
        }))
    }

    fn error_text(action: McpAction) -> String {
        let McpAction::Reply(value) = action else {
            panic!("expected a reply");
        };
        assert_eq!(value["result"]["isError"], json!(true));
        value["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .to_string()
    }

    #[test]
    fn initialize_echoes_version_and_reports_server_info() {
        let action = handle(json!({
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {"protocolVersion": "2024-11-05"},
        }));
        let McpAction::Reply(value) = action else {
            panic!("expected a reply");
        };
        assert_eq!(value["id"], json!(1));
        assert_eq!(value["result"]["protocolVersion"], "2024-11-05");
        assert_eq!(value["result"]["serverInfo"]["name"], "icy");
        assert_eq!(value["result"]["capabilities"]["tools"], json!({}));

        let default = handle(json!({"jsonrpc": "2.0", "id": 1, "method": "initialize"}));
        let McpAction::Reply(value) = default else {
            panic!("expected a reply");
        };
        assert_eq!(value["result"]["protocolVersion"], PROTOCOL_VERSION);
    }

    #[test]
    fn notifications_and_responses_are_ignored() {
        let notification = json!({"jsonrpc": "2.0", "method": "notifications/initialized"});
        assert_eq!(handle(notification), McpAction::Ignore);
        let response = json!({"jsonrpc": "2.0", "id": 3, "result": {}});
        assert_eq!(handle(response), McpAction::Ignore);
    }

    #[test]
    fn tools_list_declares_both_tools_with_required_fields() {
        let McpAction::Reply(value) =
            handle(json!({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}))
        else {
            panic!("expected a reply");
        };
        let tools = value["result"]["tools"].as_array().unwrap();
        assert_eq!(tools.len(), 2);
        assert_eq!(tools[0]["name"], "term_run");
        assert_eq!(tools[0]["inputSchema"]["required"], json!(["command"]));
        assert_eq!(tools[1]["name"], "agent_run");
        assert_eq!(
            tools[1]["inputSchema"]["required"],
            json!(["agent", "prompt"])
        );
        assert_eq!(
            tools[1]["inputSchema"]["properties"]["agent"]["enum"],
            json!(["claude", "codex", "gemini", "opencode", "pi"])
        );
    }

    #[test]
    fn term_run_builds_exact_arguments() {
        let action = call("term_run", json!({"command": ["sudo", "pacman", "-Syu"]}));
        assert_eq!(
            action,
            McpAction::Call {
                id: json!(7),
                args: [
                    "term", "run", "--cwd", "/work", "--", "sudo", "pacman", "-Syu"
                ]
                .map(String::from)
                .to_vec(),
            }
        );

        let action = call(
            "term_run",
            json!({"command": ["make"], "cwd": "sub", "title": "Build", "timeout_secs": 30}),
        );
        assert_eq!(
            action,
            McpAction::Call {
                id: json!(7),
                args: [
                    "term",
                    "run",
                    "--cwd",
                    "sub",
                    "--title",
                    "Build",
                    "--timeout",
                    "30",
                    "--",
                    "make",
                ]
                .map(String::from)
                .to_vec(),
            }
        );
    }

    #[test]
    fn agent_run_builds_exact_arguments() {
        let action = call("agent_run", json!({"agent": "codex", "prompt": "fix it"}));
        assert_eq!(
            action,
            McpAction::Call {
                id: json!(7),
                args: ["agent", "run", "codex", "--cwd", "/work", "fix it"]
                    .map(String::from)
                    .to_vec(),
            }
        );

        let action = call(
            "agent_run",
            json!({"agent": "claude", "prompt": "review", "visible": true, "cwd": "repo", "timeout_secs": 60}),
        );
        assert_eq!(
            action,
            McpAction::Call {
                id: json!(7),
                args: [
                    "agent",
                    "run",
                    "claude",
                    "--visible",
                    "--cwd",
                    "repo",
                    "--timeout",
                    "60",
                    "review",
                ]
                .map(String::from)
                .to_vec(),
            }
        );
    }

    #[test]
    fn invalid_inputs_become_error_results() {
        assert!(error_text(call("term_run", json!({}))).contains("`command`"));
        assert!(error_text(call("term_run", json!({"command": []}))).contains("`command`"));
        assert!(error_text(call("term_run", json!({"command": [1]}))).contains("`command`"));
        assert!(
            error_text(call(
                "term_run",
                json!({"command": ["ls"], "timeout_secs": 0})
            ))
            .contains("timeout_secs")
        );
        assert!(
            error_text(call("agent_run", json!({"agent": "vim", "prompt": "x"})))
                .contains("unknown agent")
        );
        assert!(
            error_text(call("agent_run", json!({"agent": "pi", "prompt": "  "})))
                .contains("`prompt`")
        );
        assert!(
            error_text(call(
                "agent_run",
                json!({"agent": "pi", "prompt": "x", "visible": "yes"})
            ))
            .contains("visible")
        );
        assert!(error_text(call("nope", json!({}))).contains("unknown tool `nope`"));
    }

    #[test]
    fn unknown_method_and_parse_error_use_json_rpc_codes() {
        let McpAction::Reply(value) =
            handle(json!({"jsonrpc": "2.0", "id": 4, "method": "resources/list"}))
        else {
            panic!("expected a reply");
        };
        assert_eq!(value["error"]["code"], -32601);
        assert_eq!(value["id"], json!(4));

        let McpAction::Reply(value) = handle_line("{not json", Path::new("/work")) else {
            panic!("expected a reply");
        };
        assert_eq!(value["error"]["code"], -32700);
        assert_eq!(value["id"], Value::Null);
    }

    #[test]
    fn tool_result_has_text_content() {
        let value = tool_result(json!(9), "ok".to_string(), false);
        assert_eq!(
            value,
            json!({"jsonrpc": "2.0", "id": 9, "result": {"content": [{"type": "text", "text": "ok"}], "isError": false}})
        );
    }

    #[test]
    fn a_prompt_starting_with_dashes_reaches_the_cli_as_a_prompt() {
        let McpAction::Call { args, .. } = call(
            "agent_run",
            json!({"agent": "codex", "prompt": "--help me"}),
        ) else {
            panic!("expected a call");
        };
        assert_eq!(args.last().map(String::as_str), Some(" --help me"));
        let parsed = crate::agent_run::parse_agent_args(&args[2..]).unwrap();
        assert_eq!(parsed.prompt.trim(), "--help me");
    }
}
