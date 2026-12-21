//! The native side stays small: a transactional SQLite bridge and file dialogs.
//! All recipe and shopping logic lives in the TypeScript domain layer.

mod ocr;
mod speech;

use rusqlite::{params_from_iter, types::Value as Sql, types::ValueRef, Connection};
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

struct Store {
    conn: Mutex<Connection>,
    dir: PathBuf,
}

#[derive(Deserialize)]
struct Statement {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

fn to_sql(value: &Value) -> Sql {
    match value {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(*b as i64),
        Value::Number(n) => n
            .as_i64()
            .map(Sql::Integer)
            .unwrap_or_else(|| Sql::Real(n.as_f64().unwrap_or(0.0))),
        Value::String(s) => Sql::Text(s.clone()),
        other => Sql::Text(other.to_string()),
    }
}

fn query(conn: &Connection, sql: &str, params: &[Value]) -> rusqlite::Result<Vec<Map<String, Value>>> {
    let mut statement = conn.prepare(sql)?;
    let names: Vec<String> = statement.column_names().into_iter().map(|n| n.to_string()).collect();
    let mut rows = statement.query(params_from_iter(params.iter().map(to_sql)))?;
    let mut out = Vec::new();
    while let Some(row) = rows.next()? {
        let mut object = Map::new();
        for (i, name) in names.iter().enumerate() {
            let value = match row.get_ref(i)? {
                ValueRef::Null => Value::Null,
                ValueRef::Integer(n) => n.into(),
                ValueRef::Real(n) => n.into(),
                ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned().into(),
                ValueRef::Blob(_) => Value::Null,
            };
            object.insert(name.clone(), value);
        }
        out.push(object);
    }
    Ok(out)
}

/// Runs every statement or none of them.
fn run_batch(conn: &mut Connection, statements: &[Statement]) -> rusqlite::Result<()> {
    let tx = conn.transaction()?;
    for statement in statements {
        let mut prepared = tx.prepare(&statement.sql)?;
        let mut rows = prepared.query(params_from_iter(statement.params.iter().map(to_sql)))?;
        while rows.next()?.is_some() {}
    }
    tx.commit()
}

#[tauri::command(async)]
fn db_all(store: State<Store>, sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    let conn = store.conn.lock().map_err(|e| e.to_string())?;
    query(&conn, &sql, &params).map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn db_batch(store: State<Store>, statements: Vec<Statement>) -> Result<(), String> {
    let mut conn = store.conn.lock().map_err(|e| e.to_string())?;
    run_batch(&mut conn, &statements).map_err(|e| e.to_string())
}

/// Asks where to save, then writes. Returns false when the user cancels.
#[tauri::command(async)]
fn save_text_file(app: AppHandle, window: WebviewWindow, default_name: String, extension: String, contents: String) -> Result<bool, String> {
    let picked = app
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(&default_name)
        .add_filter(extension.to_uppercase(), &[&extension])
        .blocking_save_file();
    match picked {
        Some(path) => {
            let path = path.into_path().map_err(|e| e.to_string())?;
            fs::write(path, contents).map_err(|e| e.to_string())?;
            Ok(true)
        }
        None => Ok(false),
    }
}

#[tauri::command(async)]
fn open_text_file(app: AppHandle, window: WebviewWindow, extension: String) -> Result<Option<String>, String> {
    let picked = app
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter(extension.to_uppercase(), &[&extension])
        .blocking_pick_file();
    match picked {
        Some(path) => {
            let path = path.into_path().map_err(|e| e.to_string())?;
            let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
            Ok(Some(text.trim_start_matches('\u{feff}').to_string()))
        }
        None => Ok(None),
    }
}

/// Keeps a copy of the current data before something replaces it.
#[tauri::command(async)]
fn write_safety_backup(store: State<Store>, contents: String, prefix: Option<String>) -> Result<(), String> {
    let prefix = prefix.unwrap_or_else(|| "before-restore".into());
    if prefix.is_empty() || !prefix.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
        return Err("Invalid backup name.".into());
    }
    let folder = store.dir.join("backups");
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_secs();
    fs::write(folder.join(format!("{prefix}-{stamp}.json")), contents).map_err(|e| e.to_string())
}

/// Text recognition for a picture sent as raw bytes.
#[tauri::command(async)]
fn recognize_text(request: Request) -> Result<Vec<ocr::Line>, String> {
    match request.body() {
        InvokeBody::Raw(bytes) => ocr::recognize(bytes),
        _ => Err("No picture was received.".into()),
    }
}

/// Hands a web address to the default browser. Anything that is not http or https is refused.
#[tauri::command]
fn open_link(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only web links can be opened.".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn speech_status(store: State<Store>) -> speech::Status {
    speech::status(&store.dir)
}

/// Downloads the speech model; progress arrives as "speech-download" events.
#[tauri::command(async)]
fn speech_download(app: AppHandle, store: State<Store>) -> Result<(), String> {
    speech::download(&app, &store.dir)
}

#[tauri::command(async)]
fn speech_remove(store: State<Store>) -> Result<(), String> {
    speech::remove(&store.dir)
}

/// Speech to text for audio sent as raw bytes; the language code travels in a header.
#[tauri::command(async)]
fn transcribe_audio(app: AppHandle, store: State<Store>, request: Request) -> Result<String, String> {
    let language = request.headers().get("language").and_then(|v| v.to_str().ok()).unwrap_or("en").to_string();
    match request.body() {
        InvokeBody::Raw(bytes) => speech::transcribe(&app, &store.dir, bytes, &language),
        _ => Err("No audio was received.".into()),
    }
}

#[tauri::command]
fn data_dir(store: State<Store>) -> String {
    store.dir.display().to_string()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let dir = match std::env::var_os("RECIPE_MANAGER_DATA_DIR") {
                Some(custom) => PathBuf::from(custom),
                None => app.path().app_data_dir()?,
            };
            fs::create_dir_all(&dir)?;
            let conn = Connection::open(dir.join("recipes.db"))?;
            conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")?;
            app.manage(Store { conn: Mutex::new(conn), dir });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_all,
            db_batch,
            save_text_file,
            open_text_file,
            write_safety_backup,
            data_dir,
            open_link,
            speech_status,
            speech_download,
            speech_remove,
            transcribe_audio,
            recognize_text
        ])
        .run(tauri::generate_context!())
        .expect("error while running Recipe Manager");
}
