//! The desktop shell: owns the open library and database and exposes a
//! deliberately small set of commands to the UI. Everything the commands
//! touch is confined to the artist's library folder.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use easelkeep_core::{
    imaging, sync, BatchResult, Database, ImportedImage, InboxFile, Library, Row, Statement,
    SyncReport, SyncStatus,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, State};

const VERSION: &str = env!("CARGO_PKG_VERSION");
const BUILD: &str = env!("EASELKEEP_BUILD_NUMBER");
const COMMIT: &str = env!("EASELKEEP_COMMIT");
const DEFAULT_LIBRARY_NAME: &str = "Easelkeep Library";

type CmdResult<T> = Result<T, String>;

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppConfig {
    library_path: Option<String>,
    device_name: Option<String>,
}

#[derive(Default)]
struct Inner {
    library: Option<Library>,
    db: Option<Database>,
    config: AppConfig,
}

#[derive(Default)]
struct AppState(Mutex<Inner>);

impl AppState {
    fn with<T>(&self, f: impl FnOnce(&mut Inner) -> CmdResult<T>) -> CmdResult<T> {
        let mut inner = self
            .0
            .lock()
            .map_err(|_| "internal lock poisoned".to_string())?;
        f(&mut inner)
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppInfo {
    version: &'static str,
    build: &'static str,
    commit: &'static str,
    platform: &'static str,
    library_path: Option<String>,
    device_name: String,
    path_separator: &'static str,
}

fn config_path(app: &AppHandle) -> CmdResult<PathBuf> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(err)?
        .join("config.json"))
}

fn load_config(app: &AppHandle) -> AppConfig {
    config_path(app)
        .ok()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save_config(app: &AppHandle, config: &AppConfig) -> CmdResult<()> {
    let path = config_path(app)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(err)?;
    }
    std::fs::write(path, serde_json::to_vec_pretty(config).map_err(err)?).map_err(err)
}

fn default_device_name() -> String {
    if let Ok(name) = std::env::var("COMPUTERNAME") {
        return name;
    }
    #[cfg(target_os = "macos")]
    if let Ok(out) = std::process::Command::new("scutil")
        .args(["--get", "ComputerName"])
        .output()
    {
        let name = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if out.status.success() && !name.is_empty() {
            return name;
        }
    }
    std::process::Command::new("hostname")
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "This computer".into())
}

fn info(inner: &Inner) -> AppInfo {
    AppInfo {
        version: VERSION,
        build: BUILD,
        commit: COMMIT,
        platform: std::env::consts::OS,
        library_path: inner
            .library
            .as_ref()
            .map(|l| l.root().to_string_lossy().to_string()),
        device_name: inner
            .config
            .device_name
            .clone()
            .unwrap_or_else(default_device_name),
        path_separator: std::path::MAIN_SEPARATOR_STR,
    }
}

fn library(inner: &Inner) -> CmdResult<&Library> {
    inner
        .library
        .as_ref()
        .ok_or_else(|| err(easelkeep_core::Error::NoLibrary))
}

fn db(inner: &mut Inner) -> CmdResult<&mut Database> {
    inner
        .db
        .as_mut()
        .ok_or_else(|| err(easelkeep_core::Error::NoLibrary))
}

#[tauri::command]
fn app_info(state: State<'_, AppState>) -> CmdResult<AppInfo> {
    state.with(|inner| Ok(info(inner)))
}

/// Opens the library at `path`, or the last-used / default one when `path`
/// is not given, creating it if needed.
#[tauri::command]
fn open_library(
    app: AppHandle,
    state: State<'_, AppState>,
    path: Option<String>,
) -> CmdResult<AppInfo> {
    state.with(|inner| {
        inner.config = load_config(&app);
        let root = match path.or_else(|| inner.config.library_path.clone()) {
            Some(p) => PathBuf::from(p),
            None => app
                .path()
                .document_dir()
                .or_else(|_| app.path().home_dir())
                .map_err(err)?
                .join(DEFAULT_LIBRARY_NAME),
        };
        // Close any previous library before opening the next one.
        inner.db = None;
        inner.library = None;
        let lib = Library::open_or_create(&root).map_err(err)?;
        let database = Database::open(&lib.db_path()).map_err(err)?;
        // Best effort: a failed backup must not stop the artist working.
        let _ = lib.daily_backup(&database);
        app.asset_protocol_scope()
            .allow_directory(lib.root(), true)
            .map_err(err)?;
        inner.config.library_path = Some(lib.root().to_string_lossy().to_string());
        save_config(&app, &inner.config)?;
        inner.library = Some(lib);
        inner.db = Some(database);
        Ok(info(inner))
    })
}

#[tauri::command]
fn set_device_name(app: AppHandle, state: State<'_, AppState>, name: String) -> CmdResult<AppInfo> {
    state.with(|inner| {
        let trimmed = name.trim();
        inner.config.device_name = (!trimmed.is_empty()).then(|| trimmed.to_string());
        save_config(&app, &inner.config)?;
        Ok(info(inner))
    })
}

#[tauri::command]
fn db_query(state: State<'_, AppState>, sql: String, params: Vec<Value>) -> CmdResult<Vec<Row>> {
    state.with(|inner| db(inner)?.query(&sql, &params).map_err(err))
}

#[tauri::command]
fn db_batch(state: State<'_, AppState>, statements: Vec<Statement>) -> CmdResult<BatchResult> {
    state.with(|inner| db(inner)?.batch(&statements).map_err(err))
}

#[tauri::command]
async fn import_image(
    state: State<'_, AppState>,
    path: String,
    key: String,
) -> CmdResult<ImportedImage> {
    let lib = state.with(|inner| Ok(library(inner)?.clone()))?;
    tauri::async_runtime::spawn_blocking(move || imaging::import_file(&lib, Path::new(&path), &key))
        .await
        .map_err(err)?
        .map_err(err)
}

/// Writes the raw request body to a library-relative path given in the
/// `x-path` header (PDFs, exports). Returns the absolute path.
#[tauri::command]
fn write_library_file(
    state: State<'_, AppState>,
    request: tauri::ipc::Request<'_>,
) -> CmdResult<String> {
    let relative = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
        .ok_or("missing x-path header")?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected a binary body".into());
    };
    state.with(|inner| {
        library(inner)?
            .write_file(&relative, bytes)
            .map(|p| p.to_string_lossy().to_string())
            .map_err(err)
    })
}

/// Decodes the `encodeURIComponent` form used for non-ASCII header values.
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Some(byte) = input
                .get(i + 1..i + 3)
                .and_then(|hex| u8::from_str_radix(hex, 16).ok())
            {
                out.push(byte);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[tauri::command]
fn remove_library_path(state: State<'_, AppState>, path: String) -> CmdResult<()> {
    state.with(|inner| library(inner)?.remove(&path).map_err(err))
}

#[tauri::command]
fn open_library_file(state: State<'_, AppState>, path: String) -> CmdResult<()> {
    let abs = state.with(|inner| library(inner)?.resolve(&path).map_err(err))?;
    tauri_plugin_opener::open_path(abs, None::<&str>).map_err(err)
}

#[tauri::command]
fn reveal_library_path(state: State<'_, AppState>, path: Option<String>) -> CmdResult<()> {
    let abs = state.with(|inner| {
        let lib = library(inner)?;
        match path {
            Some(p) => lib.resolve(&p).map_err(err),
            None => Ok(lib.root().to_path_buf()),
        }
    })?;
    if abs.is_dir() {
        tauri_plugin_opener::open_path(abs, None::<&str>).map_err(err)
    } else {
        tauri_plugin_opener::reveal_item_in_dir(abs).map_err(err)
    }
}

/// Opens `mailto:` links (payment reminders) and the project's web pages.
#[tauri::command]
fn open_external(url: String) -> CmdResult<()> {
    let allowed =
        url.starts_with("mailto:") || url.starts_with("https://github.com/lobojoel2003/Easelkeep");
    if !allowed {
        return Err("only mailto: links can be opened".into());
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(err)
}

#[tauri::command]
fn inbox_list(state: State<'_, AppState>) -> CmdResult<Vec<InboxFile>> {
    state.with(|inner| library(inner)?.inbox().map_err(err))
}

#[tauri::command]
fn inbox_archive(state: State<'_, AppState>, path: String) -> CmdResult<()> {
    state.with(|inner| {
        library(inner)?
            .archive_inbox_file(Path::new(&path))
            .map_err(err)
    })
}

#[tauri::command]
fn sync_status(state: State<'_, AppState>, folder: String, revision: i64) -> CmdResult<SyncStatus> {
    state.with(|inner| sync::status(library(inner)?, Path::new(&folder), revision).map_err(err))
}

#[tauri::command]
fn sync_push(
    state: State<'_, AppState>,
    folder: String,
    revision: i64,
    force: bool,
) -> CmdResult<SyncReport> {
    state.with(|inner| {
        let device = info(inner).device_name;
        let lib = library(inner)?.clone();
        let database = db(inner)?;
        sync::push(
            &lib,
            database,
            Path::new(&folder),
            revision,
            &device,
            VERSION,
            force,
        )
        .map_err(err)
    })
}

#[tauri::command]
fn sync_pull(
    state: State<'_, AppState>,
    folder: String,
    revision: i64,
    force: bool,
) -> CmdResult<SyncReport> {
    state.with(|inner| {
        let lib = library(inner)?.clone();
        if let Some(database) = inner.db.as_ref() {
            database.checkpoint().map_err(err)?;
        }
        // Close the connection so the file can be replaced, then reopen
        // whatever is on disk afterwards, even if the pull failed.
        inner.db = None;
        let result = sync::pull(&lib, Path::new(&folder), revision, force).map_err(err);
        inner.db = Some(Database::open(&lib.db_path()).map_err(err)?);
        result
    })
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            app_info,
            open_library,
            set_device_name,
            db_query,
            db_batch,
            import_image,
            write_library_file,
            remove_library_path,
            open_library_file,
            reveal_library_path,
            open_external,
            inbox_list,
            inbox_archive,
            sync_status,
            sync_push,
            sync_pull,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Easelkeep");
}

#[cfg(test)]
mod tests {
    #[test]
    fn decodes_percent_encoding() {
        assert_eq!(
            super::percent_decode("documents/Caf%C3%A9%20Study.pdf"),
            "documents/Café Study.pdf"
        );
        assert_eq!(super::percent_decode("plain/path.pdf"), "plain/path.pdf");
        assert_eq!(super::percent_decode("bad%zzend%"), "bad%zzend%");
    }
}
