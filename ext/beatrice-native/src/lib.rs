//! Beatrice native extension (`nshm`) exporting protocol helpers, Mermaid SVG
//! rendering, and minimal SQLite persistence to TSX.

pub mod mermaid;
pub mod protocol;
pub mod store;

use nsh_core::prelude::*;
use std::path::PathBuf;

/// What `beatrice-native` exports to TSX.
#[native_module("beatrice-native")]
fn native(registry: &mut Registry) {
    registry
        .module::<Protocol>()
        .module::<Mermaid>()
        .class::<Utf8FrameDecoder>()
        .class::<BeatriceStore>();
}

/// Wire-protocol helpers matching Beatrice Control Plane and Execution Node.
#[module]
pub struct Protocol;

#[module]
impl Protocol {
    /// Returns true if a WebSocket message payload is a Beatrice node 4401 / auth_required kick.
    pub fn is_unauthorized_ws_payload(raw: String) -> bool {
        protocol::is_unauthorized_ws_payload(&raw)
    }

    /// Translates `awb://<workspace>` or `ssh://<host>/<dir>` into a server absolute path.
    pub fn translate_codex_cwd(cwd: String, workspace_root: String) -> Result<String, String> {
        protocol::translate_codex_cwd(&cwd, &workspace_root)
    }

    /// Encodes a `/term` resize control frame JSON string.
    pub fn build_term_resize_frame(cols: u16, rows: u16) -> String {
        protocol::build_term_resize_frame(cols, rows)
    }

    /// Parses a `/term` JSON control frame (`ready`, `exit`, `error`) into JSON or null for PTY text.
    pub fn parse_term_control_frame(text: String) -> Option<String> {
        protocol::parse_term_control_frame(&text)
            .and_then(|frame| serde_json::to_string(&frame).ok())
    }

    /// Encodes a JSON-RPC 2.0 NDJSON request line for `/cc-mgr`.
    pub fn build_jsonrpc_request(
        id: String,
        method: String,
        params_json: String,
    ) -> Result<String, String> {
        protocol::build_jsonrpc_request(&id, &method, &params_json)
    }

    /// Encodes a JSON-RPC 2.0 NDJSON response line for `/cc-mgr` reverse RPCs.
    pub fn build_jsonrpc_response(id: String, result_json: String) -> Result<String, String> {
        protocol::build_jsonrpc_response(&id, &result_json)
    }
}

/// Pure-Rust Mermaid diagram renderer returning SVG markup and data URIs.
#[module]
pub struct Mermaid;

#[module]
impl Mermaid {
    /// Renders Mermaid diagram source into an SVG string (cached in memory).
    pub fn render_svg(source: String) -> Result<String, String> {
        mermaid::render_svg(&source)
    }

    /// Renders Mermaid diagram source directly into an SVG `data:image/svg+xml` URI.
    pub fn render_data_uri(source: String) -> Result<String, String> {
        let svg = mermaid::render_svg(&source)?;
        Ok(mermaid::svg_to_data_uri(&svg))
    }
}

/// Stateful UTF-8 stream decoder retaining partial multi-byte CJK codepoints across frames.
#[class]
pub struct Utf8FrameDecoder {
    inner: protocol::Utf8StreamDecoder,
}

#[class]
impl Utf8FrameDecoder {
    /// Creates an empty UTF-8 stream decoder.
    pub fn new() -> Self {
        Self {
            inner: protocol::Utf8StreamDecoder::new(),
        }
    }

    /// Feeds raw bytes from a WebSocket binary frame and returns complete UTF-8 text.
    pub fn push(&mut self, bytes: Vec<u8>) -> String {
        self.inner.push(&bytes)
    }

    /// Flushes any trailing incomplete bytes at stream end with replacement chars.
    pub fn flush(&mut self) -> String {
        self.inner.flush()
    }
}

/// Minimal 4-table Beatrice local store (SQLite on native desktop, in-memory fallback on web/headless).
#[class]
pub struct BeatriceStore {
    inner: store::NativeStore,
}

#[class]
impl BeatriceStore {
    /// Opens the store at `<data_dir>/beatrice.sqlite` when available, else in-memory.
    pub fn open_default() -> Result<Self, String> {
        let db_path = nsh_core::data_dir().map(|d| d.join("beatrice.sqlite"));
        let inner = store::NativeStore::open(db_path.as_deref())?;
        Ok(Self { inner })
    }

    /// Opens the store at an explicit file path (or `:memory:` for in-memory SQLite).
    pub fn open_path(path: String) -> Result<Self, String> {
        let p = if path == ":memory:" || path.trim().is_empty() {
            None
        } else {
            Some(PathBuf::from(path))
        };
        let inner = store::NativeStore::open(p.as_deref())?;
        Ok(Self { inner })
    }

    /// Returns the active schema version string.
    pub fn schema_version(&self) -> Result<String, String> {
        self.inner.schema_version()
    }

    /// Inserts or updates a workspace record encoded as JSON.
    pub fn upsert_workspace_json(&self, json: String) -> Result<(), String> {
        let ws: store::StoredWorkspace =
            serde_json::from_str(&json).map_err(|e| format!("invalid workspace json: {e}"))?;
        self.inner.upsert_workspace(&ws)
    }

    /// Lists workspaces ordered by updated_at descending as a JSON array string.
    pub fn list_workspaces_json(&self) -> Result<String, String> {
        let list = self.inner.list_workspaces()?;
        serde_json::to_string(&list).map_err(|e| e.to_string())
    }

    /// Inserts or updates a session record encoded as JSON.
    pub fn upsert_session_json(&self, json: String) -> Result<(), String> {
        let sess: store::StoredSession =
            serde_json::from_str(&json).map_err(|e| format!("invalid session json: {e}"))?;
        self.inner.upsert_session(&sess)
    }

    /// Lists sessions ordered by updated_at descending as a JSON array string.
    pub fn list_sessions_json(&self) -> Result<String, String> {
        let list = self.inner.list_sessions()?;
        serde_json::to_string(&list).map_err(|e| e.to_string())
    }

    /// Deletes a session and all of its stored messages.
    pub fn delete_session(&self, id: String) -> Result<(), String> {
        self.inner.delete_session(&id)
    }

    /// Appends or updates a message record encoded as JSON.
    pub fn append_message_json(&self, json: String) -> Result<(), String> {
        let msg: store::StoredMessage =
            serde_json::from_str(&json).map_err(|e| format!("invalid message json: {e}"))?;
        self.inner.append_message(&msg)
    }

    /// Lists messages for `session_id` ordered chronologically as a JSON array string.
    pub fn list_messages_json(&self, session_id: String) -> Result<String, String> {
        let list = self.inner.list_messages(&session_id)?;
        serde_json::to_string(&list).map_err(|e| e.to_string())
    }

    /// Reads a preference value by key.
    pub fn get_preference(&self, key: String) -> Result<Option<String>, String> {
        self.inner.get_preference(&key)
    }

    /// Stores a preference key-value pair.
    pub fn set_preference(&self, key: String, value: String) -> Result<(), String> {
        self.inner.set_preference(&key, &value)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unauthorized_ws_payload_matches_node_4401() {
        assert!(protocol::is_unauthorized_ws_payload(
            r#"{"code":"auth_required","error":"ticket expired"}"#
        ));
        assert!(protocol::is_unauthorized_ws_payload(
            r#"{"error":"unauthorized"}"#
        ));
        assert!(!protocol::is_unauthorized_ws_payload(
            r#"{"type":"ready","pid":123}"#
        ));
        assert!(!protocol::is_unauthorized_ws_payload("not json"));
    }

    #[test]
    fn codex_cwd_translation_and_traversal_guard() {
        assert_eq!(
            protocol::translate_codex_cwd("awb://demo-ws", "/data/operators/alice/workspaces")
                .unwrap(),
            "/data/operators/alice/workspaces/demo-ws"
        );
        assert_eq!(
            protocol::translate_codex_cwd(
                "awb://demo-ws/src/app",
                "/data/operators/alice/workspaces/"
            )
            .unwrap(),
            "/data/operators/alice/workspaces/demo-ws/src/app"
        );
        assert_eq!(
            protocol::translate_codex_cwd("ssh://prod-box/srv/repo", "/ignored").unwrap(),
            "/srv/repo"
        );
        assert!(
            protocol::translate_codex_cwd("awb://demo-ws/../../etc", "/data/ws").is_err()
        );
        assert!(
            protocol::translate_codex_cwd("ssh://prod-box/srv/../etc", "/data/ws").is_err()
        );
    }

    #[test]
    fn utf8_stream_decoder_reassembles_split_cjk_frames() {
        let mut dec = protocol::Utf8StreamDecoder::new();
        let text = "你好，Beatrice 中文流式输出🚀";
        let bytes = text.as_bytes();
        // Split right in the middle of a 3-byte Chinese character and 4-byte emoji
        let part1 = &bytes[..4];
        let part2 = &bytes[4..bytes.len() - 2];
        let part3 = &bytes[bytes.len() - 2..];
        let mut out = String::new();
        out.push_str(&dec.push(part1));
        out.push_str(&dec.push(part2));
        out.push_str(&dec.push(part3));
        out.push_str(&dec.flush());
        assert_eq!(out, text);
    }

    #[test]
    fn ndjson_and_jsonrpc_framing_roundtrip() {
        let req = protocol::build_jsonrpc_request(
            "req-1",
            "query/send",
            r#"{"sessionId":"s1","text":"hi"}"#,
        )
        .unwrap();
        assert!(req.ends_with('\n'));
        let mut buf = protocol::NdjsonLineBuffer::default();
        let half = req.len() / 2;
        assert!(buf.push(&req[..half]).is_empty());
        let lines = buf.push(&req[half..]);
        assert_eq!(lines.len(), 1);
        let parsed: serde_json::Value = serde_json::from_str(&lines[0]).unwrap();
        assert_eq!(parsed["method"], "query/send");
        assert_eq!(parsed["params"]["sessionId"], "s1");
    }

    #[test]
    fn term_control_frame_parsing() {
        let resize = protocol::build_term_resize_frame(120, 40);
        let val: serde_json::Value = serde_json::from_str(&resize).unwrap();
        assert_eq!(val["type"], "resize");
        assert_eq!(val["cols"], 120);
        assert_eq!(val["rows"], 40);

        assert_eq!(
            protocol::parse_term_control_frame(r#"{"type":"ready","pid":42}"#),
            Some(protocol::TermControlFrame::Ready { pid: 42 })
        );
        assert_eq!(
            protocol::parse_term_control_frame(r#"{"code":"auth_required","error":"expired"}"#),
            Some(protocol::TermControlFrame::Error {
                code: "node_unauthorized".to_owned(),
                message: "expired".to_owned(),
            })
        );
        assert_eq!(protocol::parse_term_control_frame("plain shell output"), None);
    }

    #[test]
    fn sqlite_store_schema_and_crud_roundtrip() {
        let store = store::NativeStore::open(None).unwrap();
        assert_eq!(store.schema_version().unwrap(), "1");

        let ws = store::StoredWorkspace {
            id: "ws-1".to_owned(),
            name: "beatrice-demo".to_owned(),
            kind: "awb".to_owned(),
            root_uri: "awb://beatrice-demo".to_owned(),
            updated_at: 100,
        };
        store.upsert_workspace(&ws).unwrap();
        assert_eq!(store.list_workspaces().unwrap(), vec![ws]);

        let sess = store::StoredSession {
            id: "sess-1".to_owned(),
            workspace_id: "ws-1".to_owned(),
            title: "First Task".to_owned(),
            engine: "claude-code".to_owned(),
            model: "claude-sonnet-4-6".to_owned(),
            permission_mode: "default".to_owned(),
            updated_at: 200,
        };
        store.upsert_session(&sess).unwrap();
        assert_eq!(store.list_sessions().unwrap(), vec![sess]);

        let msg = store::StoredMessage {
            id: "m-1".to_owned(),
            session_id: "sess-1".to_owned(),
            role: "assistant".to_owned(),
            content: "Hello Beatrice".to_owned(),
            created_at: 201,
        };
        store.append_message(&msg).unwrap();
        assert_eq!(store.list_messages("sess-1").unwrap(), vec![msg]);

        store.set_preference("theme_id", "cindy-dark").unwrap();
        assert_eq!(
            store.get_preference("theme_id").unwrap().as_deref(),
            Some("cindy-dark")
        );

        store.delete_session("sess-1").unwrap();
        assert!(store.list_sessions().unwrap().is_empty());
        assert!(store.list_messages("sess-1").unwrap().is_empty());
    }

    #[test]
    fn mermaid_renders_flowchart_svg() {
        let svg = mermaid::render_svg("flowchart LR\n  A[Control Plane] --> B[Node]\n  B --> C[Beatrice]")
            .unwrap();
        assert!(svg.contains("<svg"), "expected <svg in output, got: {svg}");
        assert!(svg.contains("</svg>"));
        let uri = mermaid::svg_to_data_uri(&svg);
        assert!(uri.starts_with("data:image/svg+xml;charset=utf-8,"));
    }

    #[test]
    fn mermaid_fallback_svg_renders_nodes_and_edges_without_instant() {
        let svg = mermaid::render_fallback_svg(
            "flowchart LR\n  A[Beatrice NSH] --> B[Control Plane HTTP/SSE]\n  A --> C[Execution Node WS]",
        )
        .unwrap();
        assert!(svg.contains("<svg"), "expected <svg, got: {svg}");
        assert!(svg.contains("Beatrice NSH"));
        assert!(svg.contains("Control Plane HTTP/SSE"));
        assert!(svg.contains("Execution Node WS"));
        assert!(svg.contains("<line "), "expected arrow edge lines");
        assert!(svg.contains("</svg>"));
    }
}
