use std::collections::HashMap;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::{Mutex, OnceLock};

fn svg_cache() -> &'static Mutex<HashMap<u64, String>> {
    static CACHE: OnceLock<Mutex<HashMap<u64, String>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn hash_source(source: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    source.hash(&mut hasher);
    hasher.finish()
}

pub fn render_svg(source: &str) -> Result<String, String> {
    let trimmed = source.trim();
    if trimmed.is_empty() {
        return Err("mermaid source is empty".to_owned());
    }
    let key = hash_source(trimmed);
    if let Ok(guard) = svg_cache().lock()
        && let Some(cached) = guard.get(&key)
    {
        return Ok(cached.clone());
    }

    let svg = mermaid_rs_renderer::render(trimmed)
        .map_err(|err| format!("mermaid render failed: {err}"))?;

    if let Ok(mut guard) = svg_cache().lock() {
        if guard.len() > 256 {
            guard.clear();
        }
        guard.insert(key, svg.clone());
    }
    Ok(svg)
}

pub fn svg_to_data_uri(svg: &str) -> String {
    let mut encoded = String::with_capacity(svg.len() + 32);
    for byte in svg.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                encoded.push(*byte as char);
            }
            _ => {
                encoded.push('%');
                const HEX: &[u8; 16] = b"0123456789ABCDEF";
                encoded.push(HEX[(byte >> 4) as usize] as char);
                encoded.push(HEX[(byte & 0x0f) as usize] as char);
            }
        }
    }
    format!("data:image/svg+xml;charset=utf-8,{encoded}")
}
