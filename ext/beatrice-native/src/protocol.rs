use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Detects Beatrice node's post-accept 4401 / auth_required JSON payload.
pub fn is_unauthorized_ws_payload(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return false;
    }
    let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
        return false;
    };
    let code = val.get("code").and_then(|v| v.as_str()).unwrap_or("");
    let error = val.get("error").and_then(|v| v.as_str()).unwrap_or("");
    code == "auth_required" || error == "unauthorized"
}

fn has_traversal(segments: &[&str]) -> bool {
    segments.iter().any(|s| *s == ".." || s.contains('\0'))
}

/// Translates desktop `awb://<workspace>[/<rel>]` or `ssh://<host>/<abs-path>`
/// working directories into server absolute paths, rejecting path traversal.
pub fn translate_codex_cwd(cwd: &str, workspace_root: &str) -> Result<String, String> {
    let trimmed = cwd.trim();
    if trimmed.is_empty() {
        return Err("cwd cannot be empty".to_owned());
    }
    if let Some(rest) = trimmed.strip_prefix("awb://") {
        let parts: Vec<&str> = rest.split('/').filter(|s| !s.is_empty() && *s != ".").collect();
        if parts.is_empty() {
            return Err("awb:// workspace name is missing".to_owned());
        }
        if has_traversal(&parts) {
            return Err("path traversal is not allowed in awb:// cwd".to_owned());
        }
        let root = workspace_root.trim_end_matches('/');
        if root.is_empty() {
            return Err("workspace_root cannot be empty".to_owned());
        }
        return Ok(format!("{root}/{}", parts.join("/")));
    }
    if let Some(rest) = trimmed.strip_prefix("ssh://") {
        let Some(slash_idx) = rest.find('/') else {
            return Err("ssh:// cwd missing remote path".to_owned());
        };
        let host = &rest[..slash_idx];
        if host.is_empty() {
            return Err("ssh:// host is missing".to_owned());
        }
        let path_part = &rest[slash_idx..];
        let parts: Vec<&str> = path_part.split('/').filter(|s| !s.is_empty() && *s != ".").collect();
        if has_traversal(&parts) {
            return Err("path traversal is not allowed in ssh:// cwd".to_owned());
        }
        if parts.is_empty() {
            return Ok("/".to_owned());
        }
        return Ok(format!("/{}", parts.join("/")));
    }
    if trimmed.starts_with('/') {
        let parts: Vec<&str> = trimmed.split('/').filter(|s| !s.is_empty()).collect();
        if has_traversal(&parts) {
            return Err("path traversal is not allowed in cwd".to_owned());
        }
        return Ok(trimmed.to_owned());
    }
    Err(format!("unsupported cwd scheme: {trimmed}"))
}

/// Incremental UTF-8 decoder that retains incomplete multi-byte CJK sequences
/// across WebSocket binary frames.
#[derive(Debug, Default)]
pub struct Utf8StreamDecoder {
    pending: Vec<u8>,
}

impl Utf8StreamDecoder {
    pub fn new() -> Self {
        Self { pending: Vec::new() }
    }

    pub fn push(&mut self, bytes: &[u8]) -> String {
        if bytes.is_empty() {
            return String::new();
        }
        self.pending.extend_from_slice(bytes);
        let mut out = String::new();
        loop {
            match std::str::from_utf8(&self.pending) {
                Ok(valid) => {
                    out.push_str(valid);
                    self.pending.clear();
                    break;
                }
                Err(err) => {
                    let valid_up_to = err.valid_up_to();
                    if valid_up_to > 0 {
                        let valid_str = std::str::from_utf8(&self.pending[..valid_up_to])
                            .expect("valid_up_to guaranteed valid UTF-8");
                        out.push_str(valid_str);
                    }
                    match err.error_len() {
                        Some(bad_len) => {
                            out.push('\u{FFFD}');
                            let drain_end = valid_up_to + bad_len;
                            self.pending.drain(..drain_end);
                        }
                        None => {
                            if valid_up_to > 0 {
                                self.pending.drain(..valid_up_to);
                            }
                            break;
                        }
                    }
                }
            }
        }
        out
    }

    pub fn flush(&mut self) -> String {
        if self.pending.is_empty() {
            return String::new();
        }
        let lossy = String::from_utf8_lossy(&self.pending).into_owned();
        self.pending.clear();
        lossy
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TermControlFrame {
    Ready { pid: u32 },
    Exit { code: i32, reason: Option<String> },
    Error { code: String, message: String },
}

pub fn build_term_resize_frame(cols: u16, rows: u16) -> String {
    let safe_cols = cols.max(1);
    let safe_rows = rows.max(1);
    serde_json::json!({
        "type": "resize",
        "cols": safe_cols,
        "rows": safe_rows,
    })
    .to_string()
}

pub fn parse_term_control_frame(text: &str) -> Option<TermControlFrame> {
    let trimmed = text.trim();
    if !trimmed.starts_with('{') {
        return None;
    }
    let val: Value = serde_json::from_str(trimmed).ok()?;
    if let Some(err_msg) = val.get("error").and_then(|v| v.as_str()) {
        let code = if is_unauthorized_ws_payload(trimmed) {
            "node_unauthorized".to_owned()
        } else {
            val.get("code")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or("term_error")
                .to_owned()
        };
        return Some(TermControlFrame::Error {
            code,
            message: err_msg.to_owned(),
        });
    }
    match val.get("type").and_then(|v| v.as_str())? {
        "ready" => {
            let pid = val.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            Some(TermControlFrame::Ready { pid })
        }
        "exit" => {
            let code = val.get("code").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
            let reason = val
                .get("reason")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            Some(TermControlFrame::Exit { code, reason })
        }
        _ => None,
    }
}

pub fn build_jsonrpc_request(id: &str, method: &str, params_json: &str) -> Result<String, String> {
    let params: Value = if params_json.trim().is_empty() {
        Value::Object(Default::default())
    } else {
        serde_json::from_str(params_json).map_err(|e| format!("invalid params JSON: {e}"))?
    };
    let frame = serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params,
    });
    Ok(format!("{frame}\n"))
}

pub fn build_jsonrpc_response(id: &str, result_json: &str) -> Result<String, String> {
    let result: Value = if result_json.trim().is_empty() {
        Value::Null
    } else {
        serde_json::from_str(result_json).map_err(|e| format!("invalid result JSON: {e}"))?
    };
    let frame = serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "result": result,
    });
    Ok(format!("{frame}\n"))
}

#[derive(Debug, Default)]
pub struct NdjsonLineBuffer {
    buf: String,
}

impl NdjsonLineBuffer {
    pub fn push(&mut self, chunk: &str) -> Vec<String> {
        self.buf.push_str(chunk);
        let mut lines = Vec::new();
        while let Some(idx) = self.buf.find('\n') {
            let line = self.buf[..idx].trim_end_matches('\r').to_owned();
            self.buf.drain(..=idx);
            if !line.trim().is_empty() {
                lines.push(line);
            }
        }
        lines
    }
}
