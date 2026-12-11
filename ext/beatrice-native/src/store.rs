use serde::{Deserialize, Serialize};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StoredSession {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub engine: String,
    pub model: String,
    pub permission_mode: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StoredMessage {
    pub id: String,
    pub session_id: String,
    pub role: String,
    pub content: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct StoredWorkspace {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub root_uri: String,
    pub updated_at: i64,
}

#[cfg(not(target_arch = "wasm32"))]
mod backend {
    use super::*;
    use rusqlite::{Connection, OptionalExtension, params};
    use std::path::Path;

    pub struct NativeStore {
        conn: Mutex<Connection>,
    }

    impl NativeStore {
        pub fn open(path: Option<&Path>) -> Result<Self, String> {
            let conn = match path {
                Some(p) => {
                    if let Some(parent) = p.parent() {
                        std::fs::create_dir_all(parent)
                            .map_err(|e| format!("failed to create db dir: {e}"))?;
                    }
                    Connection::open(p).map_err(|e| format!("sqlite open error: {e}"))?
                }
                None => Connection::open_in_memory()
                    .map_err(|e| format!("sqlite memory open error: {e}"))?,
            };
            let store = Self {
                conn: Mutex::new(conn),
            };
            store.migrate()?;
            Ok(store)
        }

        fn migrate(&self) -> Result<(), String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.execute_batch(
                r#"
                PRAGMA journal_mode = WAL;
                PRAGMA foreign_keys = ON;
                CREATE TABLE IF NOT EXISTS schema_meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS workspaces (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    root_uri TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    workspace_id TEXT NOT NULL,
                    title TEXT NOT NULL,
                    engine TEXT NOT NULL,
                    model TEXT NOT NULL,
                    permission_mode TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS messages (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_messages_session_created
                    ON messages (session_id, created_at);
                CREATE TABLE IF NOT EXISTS preferences (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                INSERT OR IGNORE INTO schema_meta (key, value) VALUES ('version', '1');
                "#,
            )
            .map_err(|e| format!("sqlite migration failed: {e}"))?;
            Ok(())
        }

        pub fn schema_version(&self) -> Result<String, String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.query_row(
                "SELECT value FROM schema_meta WHERE key = 'version'",
                [],
                |row| row.get(0),
            )
            .map_err(|e| format!("schema_version query error: {e}"))
        }

        pub fn upsert_workspace(&self, w: &StoredWorkspace) -> Result<(), String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.execute(
                "INSERT INTO workspaces (id, name, kind, root_uri, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   kind = excluded.kind,
                   root_uri = excluded.root_uri,
                   updated_at = excluded.updated_at",
                params![w.id, w.name, w.kind, w.root_uri, w.updated_at],
            )
            .map_err(|e| format!("upsert_workspace error: {e}"))?;
            Ok(())
        }

        pub fn list_workspaces(&self) -> Result<Vec<StoredWorkspace>, String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            let mut stmt = conn
                .prepare("SELECT id, name, kind, root_uri, updated_at FROM workspaces ORDER BY updated_at DESC")
                .map_err(|e| format!("prepare error: {e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(StoredWorkspace {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        kind: r.get(2)?,
                        root_uri: r.get(3)?,
                        updated_at: r.get(4)?,
                    })
                })
                .map_err(|e| format!("query error: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("row error: {e}"))
        }

        pub fn upsert_session(&self, s: &StoredSession) -> Result<(), String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.execute(
                "INSERT INTO sessions (id, workspace_id, title, engine, model, permission_mode, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                   workspace_id = excluded.workspace_id,
                   title = excluded.title,
                   engine = excluded.engine,
                   model = excluded.model,
                   permission_mode = excluded.permission_mode,
                   updated_at = excluded.updated_at",
                params![
                    s.id,
                    s.workspace_id,
                    s.title,
                    s.engine,
                    s.model,
                    s.permission_mode,
                    s.updated_at
                ],
            )
            .map_err(|e| format!("upsert_session error: {e}"))?;
            Ok(())
        }

        pub fn list_sessions(&self) -> Result<Vec<StoredSession>, String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            let mut stmt = conn
                .prepare("SELECT id, workspace_id, title, engine, model, permission_mode, updated_at FROM sessions ORDER BY updated_at DESC")
                .map_err(|e| format!("prepare error: {e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(StoredSession {
                        id: r.get(0)?,
                        workspace_id: r.get(1)?,
                        title: r.get(2)?,
                        engine: r.get(3)?,
                        model: r.get(4)?,
                        permission_mode: r.get(5)?,
                        updated_at: r.get(6)?,
                    })
                })
                .map_err(|e| format!("query error: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("row error: {e}"))
        }

        pub fn delete_session(&self, id: &str) -> Result<(), String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.execute("DELETE FROM messages WHERE session_id = ?1", params![id])
                .map_err(|e| format!("delete messages error: {e}"))?;
            conn.execute("DELETE FROM sessions WHERE id = ?1", params![id])
                .map_err(|e| format!("delete session error: {e}"))?;
            Ok(())
        }

        pub fn append_message(&self, m: &StoredMessage) -> Result<(), String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.execute(
                "INSERT INTO messages (id, session_id, role, content, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT(id) DO UPDATE SET
                   role = excluded.role,
                   content = excluded.content,
                   created_at = excluded.created_at",
                params![m.id, m.session_id, m.role, m.content, m.created_at],
            )
            .map_err(|e| format!("append_message error: {e}"))?;
            Ok(())
        }

        pub fn list_messages(&self, session_id: &str) -> Result<Vec<StoredMessage>, String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            let mut stmt = conn
                .prepare("SELECT id, session_id, role, content, created_at FROM messages WHERE session_id = ?1 ORDER BY created_at ASC")
                .map_err(|e| format!("prepare error: {e}"))?;
            let rows = stmt
                .query_map(params![session_id], |r| {
                    Ok(StoredMessage {
                        id: r.get(0)?,
                        session_id: r.get(1)?,
                        role: r.get(2)?,
                        content: r.get(3)?,
                        created_at: r.get(4)?,
                    })
                })
                .map_err(|e| format!("query error: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("row error: {e}"))
        }

        pub fn get_preference(&self, key: &str) -> Result<Option<String>, String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.query_row(
                "SELECT value FROM preferences WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| format!("get_preference error: {e}"))
        }

        pub fn set_preference(&self, key: &str, value: &str) -> Result<(), String> {
            let conn = self.conn.lock().map_err(|e| format!("lock error: {e}"))?;
            conn.execute(
                "INSERT INTO preferences (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )
            .map_err(|e| format!("set_preference error: {e}"))?;
            Ok(())
        }
    }
}

#[cfg(target_arch = "wasm32")]
mod backend {
    use super::*;
    use std::collections::HashMap;
    use std::path::Path;

    #[derive(Default)]
    struct MemState {
        workspaces: HashMap<String, StoredWorkspace>,
        sessions: HashMap<String, StoredSession>,
        messages: HashMap<String, StoredMessage>,
        preferences: HashMap<String, String>,
    }

    pub struct NativeStore {
        state: Mutex<MemState>,
    }

    impl NativeStore {
        pub fn open(_path: Option<&Path>) -> Result<Self, String> {
            Ok(Self {
                state: Mutex::new(MemState::default()),
            })
        }

        pub fn schema_version(&self) -> Result<String, String> {
            Ok("1".to_owned())
        }

        pub fn upsert_workspace(&self, w: &StoredWorkspace) -> Result<(), String> {
            let mut g = self.state.lock().map_err(|e| e.to_string())?;
            g.workspaces.insert(w.id.clone(), w.clone());
            Ok(())
        }

        pub fn list_workspaces(&self) -> Result<Vec<StoredWorkspace>, String> {
            let g = self.state.lock().map_err(|e| e.to_string())?;
            let mut list: Vec<_> = g.workspaces.values().cloned().collect();
            list.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
            Ok(list)
        }

        pub fn upsert_session(&self, s: &StoredSession) -> Result<(), String> {
            let mut g = self.state.lock().map_err(|e| e.to_string())?;
            g.sessions.insert(s.id.clone(), s.clone());
            Ok(())
        }

        pub fn list_sessions(&self) -> Result<Vec<StoredSession>, String> {
            let g = self.state.lock().map_err(|e| e.to_string())?;
            let mut list: Vec<_> = g.sessions.values().cloned().collect();
            list.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
            Ok(list)
        }

        pub fn delete_session(&self, id: &str) -> Result<(), String> {
            let mut g = self.state.lock().map_err(|e| e.to_string())?;
            g.sessions.remove(id);
            g.messages.retain(|_, m| m.session_id != id);
            Ok(())
        }

        pub fn append_message(&self, m: &StoredMessage) -> Result<(), String> {
            let mut g = self.state.lock().map_err(|e| e.to_string())?;
            g.messages.insert(m.id.clone(), m.clone());
            Ok(())
        }

        pub fn list_messages(&self, session_id: &str) -> Result<Vec<StoredMessage>, String> {
            let g = self.state.lock().map_err(|e| e.to_string())?;
            let mut list: Vec<_> = g
                .messages
                .values()
                .filter(|m| m.session_id == session_id)
                .cloned()
                .collect();
            list.sort_by(|a, b| a.created_at.cmp(&b.created_at));
            Ok(list)
        }

        pub fn get_preference(&self, key: &str) -> Result<Option<String>, String> {
            let g = self.state.lock().map_err(|e| e.to_string())?;
            Ok(g.preferences.get(key).cloned())
        }

        pub fn set_preference(&self, key: &str, value: &str) -> Result<(), String> {
            let mut g = self.state.lock().map_err(|e| e.to_string())?;
            g.preferences.insert(key.to_owned(), value.to_owned());
            Ok(())
        }
    }
}

pub use backend::NativeStore;
