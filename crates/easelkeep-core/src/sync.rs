//! Optional sync through a folder the artist already syncs: Dropbox,
//! iCloud Drive, OneDrive, Google Drive, Syncthing, a USB stick…
//!
//! A live SQLite file must never be shared through a cloud client (two
//! machines writing the same file corrupts it), so Easelkeep never does
//! that. Instead it *pushes* a consistent snapshot of the database plus any
//! new photos and documents into `<sync folder>/Easelkeep Library/`, and
//! *pulls* that snapshot on another computer. A small manifest records who
//! wrote it last, so both sides can tell when the other has changed and
//! refuse to silently overwrite work.

use std::fs;
use std::path::{Path, PathBuf};

use chrono::{SecondsFormat, Utc};
use serde::{Deserialize, Serialize};

use crate::db::Database;
use crate::error::{Error, Result};
use crate::library::{write_atomic, Library, BACKUPS, DB_FILE, DOCUMENTS, IMAGES};

pub const REMOTE_DIR: &str = "Easelkeep Library";
const MANIFEST: &str = "easelkeep-sync.json";
const STATE: &str = "sync-state.json";
const FORMAT: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub format: u32,
    pub updated_at: String,
    pub device: String,
    pub app_version: String,
    pub revision: i64,
}

impl Manifest {
    fn stamp(&self) -> String {
        format!("{}|{}", self.updated_at, self.device)
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct SyncState {
    folder: Option<String>,
    last_local_revision: Option<i64>,
    last_remote_stamp: Option<String>,
    last_sync_at: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SyncPhase {
    /// Nothing has been pushed to this folder yet.
    Empty,
    InSync,
    /// Only this computer has changes: push.
    LocalAhead,
    /// Only the sync folder has changes: pull.
    RemoteAhead,
    /// Both changed since the last sync: the artist has to choose.
    Conflict,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncStatus {
    pub folder: String,
    pub state: SyncPhase,
    pub remote: Option<Manifest>,
    pub last_sync_at: Option<String>,
    pub local_changed: bool,
    pub remote_changed: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    pub direction: String,
    pub files_copied: usize,
    pub bytes_copied: u64,
    pub at: String,
    pub backup: Option<String>,
}

fn remote_root(sync_folder: &Path) -> PathBuf {
    sync_folder.join(REMOTE_DIR)
}

fn read_manifest(sync_folder: &Path) -> Result<Option<Manifest>> {
    let path = remote_root(sync_folder).join(MANIFEST);
    if !path.is_file() || !remote_root(sync_folder).join(DB_FILE).is_file() {
        return Ok(None);
    }
    Ok(Some(serde_json::from_slice(&fs::read(path)?)?))
}

fn read_state(library: &Library, sync_folder: &Path) -> SyncState {
    let state: SyncState = fs::read(library.state_dir().join(STATE))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    // A state recorded for a different folder says nothing about this one.
    if state.folder.as_deref() == Some(&*sync_folder.to_string_lossy()) {
        state
    } else {
        SyncState::default()
    }
}

fn write_state(library: &Library, state: &SyncState) -> Result<()> {
    fs::create_dir_all(library.state_dir())?;
    write_atomic(
        &library.state_dir().join(STATE),
        &serde_json::to_vec_pretty(state)?,
    )
}

pub fn status(library: &Library, sync_folder: &Path, local_revision: i64) -> Result<SyncStatus> {
    let remote = read_manifest(sync_folder)?;
    let state = read_state(library, sync_folder);
    let local_changed = state.last_local_revision != Some(local_revision);
    let remote_changed = match &remote {
        Some(m) => state.last_remote_stamp.as_deref() != Some(&*m.stamp()),
        None => false,
    };
    let sync_state = match (&remote, local_changed, remote_changed) {
        (None, _, _) => SyncPhase::Empty,
        (Some(_), false, false) => SyncPhase::InSync,
        (Some(_), true, false) => SyncPhase::LocalAhead,
        (Some(_), false, true) => SyncPhase::RemoteAhead,
        (Some(_), true, true) => SyncPhase::Conflict,
    };
    Ok(SyncStatus {
        folder: sync_folder.to_string_lossy().to_string(),
        state: sync_state,
        remote,
        last_sync_at: state.last_sync_at,
        local_changed,
        remote_changed,
    })
}

/// Copies this computer's library into the sync folder.
pub fn push(
    library: &Library,
    db: &Database,
    sync_folder: &Path,
    local_revision: i64,
    device: &str,
    app_version: &str,
    force: bool,
) -> Result<SyncReport> {
    let current = status(library, sync_folder, local_revision)?;
    if current.remote_changed && !force {
        return Err(Error::Conflict(
            "The sync folder has changes from another computer. Pull them first, or choose to keep this computer's version.".into(),
        ));
    }
    let remote = remote_root(sync_folder);
    fs::create_dir_all(&remote)?;

    let part = remote.join(format!(".{DB_FILE}.part"));
    db.snapshot_to(&part)?;
    let db_bytes = fs::metadata(&part)?.len();
    fs::rename(&part, remote.join(DB_FILE))?;

    let mut files = 1usize;
    let mut bytes = db_bytes;
    for dir in [IMAGES, DOCUMENTS] {
        let (n, b) = mirror(&library.root().join(dir), &remote.join(dir))?;
        files += n;
        bytes += b;
    }

    let at = now();
    let manifest = Manifest {
        format: FORMAT,
        updated_at: at.clone(),
        device: device.to_string(),
        app_version: app_version.to_string(),
        revision: local_revision,
    };
    write_atomic(
        &remote.join(MANIFEST),
        &serde_json::to_vec_pretty(&manifest)?,
    )?;
    write_state(
        library,
        &SyncState {
            folder: Some(sync_folder.to_string_lossy().to_string()),
            last_local_revision: Some(local_revision),
            last_remote_stamp: Some(manifest.stamp()),
            last_sync_at: Some(at.clone()),
        },
    )?;
    Ok(SyncReport {
        direction: "push".into(),
        files_copied: files,
        bytes_copied: bytes,
        at,
        backup: None,
    })
}

/// Replaces this computer's library with the copy in the sync folder.
///
/// The caller must close its database connection first and reopen it
/// afterwards. The local database is backed up before it is replaced.
pub fn pull(
    library: &Library,
    sync_folder: &Path,
    local_revision: i64,
    force: bool,
) -> Result<SyncReport> {
    let current = status(library, sync_folder, local_revision)?;
    let Some(manifest) = current.remote.clone() else {
        return Err(Error::NothingToPull(sync_folder.to_path_buf()));
    };
    if manifest.format > FORMAT {
        return Err(Error::Unsupported(
            "The sync folder was written by a newer version of Easelkeep. Update this computer first.".into(),
        ));
    }
    if current.local_changed && !force {
        return Err(Error::Conflict(
            "This computer has changes that are not in the sync folder yet. Push them first, or choose to use the sync folder's version.".into(),
        ));
    }
    let remote = remote_root(sync_folder);
    let at = now();

    let local_db = library.db_path();
    let mut backup = None;
    if local_db.is_file() {
        let dir = library.root().join(BACKUPS);
        fs::create_dir_all(&dir)?;
        let stamp = at.replace([':', '.'], "-");
        let target = dir.join(format!("before-pull-{stamp}.sqlite"));
        fs::copy(&local_db, &target)?;
        backup = Some(target.to_string_lossy().to_string());
    }

    let incoming = fs::read(remote.join(DB_FILE))?;
    let mut bytes = incoming.len() as u64;
    write_atomic(&local_db, &incoming)?;
    for suffix in ["-wal", "-shm"] {
        let stale = PathBuf::from(format!("{}{suffix}", local_db.display()));
        if stale.exists() {
            fs::remove_file(stale)?;
        }
    }

    let mut files = 1usize;
    for dir in [IMAGES, DOCUMENTS] {
        let (n, b) = mirror(&remote.join(dir), &library.root().join(dir))?;
        files += n;
        bytes += b;
    }

    write_state(
        library,
        &SyncState {
            folder: Some(sync_folder.to_string_lossy().to_string()),
            last_local_revision: Some(manifest.revision),
            last_remote_stamp: Some(manifest.stamp()),
            last_sync_at: Some(at.clone()),
        },
    )?;
    Ok(SyncReport {
        direction: "pull".into(),
        files_copied: files,
        bytes_copied: bytes,
        at,
        backup,
    })
}

/// Copies files from `from` into `to` when they are missing or differ in
/// size or are newer. Never deletes anything on either side.
fn mirror(from: &Path, to: &Path) -> Result<(usize, u64)> {
    if !from.is_dir() {
        return Ok((0, 0));
    }
    fs::create_dir_all(to)?;
    let mut files = 0;
    let mut bytes = 0;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        let name_str = name.to_string_lossy();
        if name_str.starts_with('.') {
            continue; // temporary files, .DS_Store and friends
        }
        let src = entry.path();
        let dst = to.join(&name);
        let meta = entry.metadata()?;
        if meta.is_dir() {
            let (n, b) = mirror(&src, &dst)?;
            files += n;
            bytes += b;
        } else if meta.is_file() && needs_copy(&meta, &dst) {
            let part = to.join(format!(".{name_str}.part"));
            fs::copy(&src, &part)?;
            fs::rename(&part, &dst)?;
            files += 1;
            bytes += meta.len();
        }
    }
    Ok((files, bytes))
}

fn needs_copy(src: &fs::Metadata, dst: &Path) -> bool {
    let Ok(existing) = fs::metadata(dst) else {
        return true;
    };
    if existing.len() != src.len() {
        return true;
    }
    match (src.modified(), existing.modified()) {
        (Ok(a), Ok(b)) => a > b,
        _ => false,
    }
}

fn now() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Statement;
    use serde_json::json;

    struct Machine {
        _dir: tempfile::TempDir,
        lib: Library,
        db: Option<Database>,
    }

    impl Machine {
        fn new() -> Self {
            let dir = tempfile::tempdir().unwrap();
            let lib = Library::open_or_create(dir.path().join("lib")).unwrap();
            let db = Database::open(&lib.db_path()).unwrap();
            Self {
                _dir: dir,
                lib,
                db: Some(db),
            }
        }
        fn db(&mut self) -> &mut Database {
            self.db.as_mut().unwrap()
        }
        fn reopen(&mut self) {
            self.db = Some(Database::open(&self.lib.db_path()).unwrap());
        }
        fn titles(&mut self) -> Vec<String> {
            self.db()
                .query("SELECT title FROM works ORDER BY title", &[])
                .unwrap()
                .into_iter()
                .map(|r| r["title"].as_str().unwrap().to_string())
                .collect()
        }
    }

    #[test]
    fn push_then_pull_on_another_computer() {
        let cloud = tempfile::tempdir().unwrap();
        let mut studio = Machine::new();
        studio
            .db()
            .batch(&[
                Statement::new("CREATE TABLE works (title TEXT)", vec![]),
                Statement::new("INSERT INTO works VALUES (?)", vec![json!("Tidal Study")]),
            ])
            .unwrap();
        studio
            .lib
            .write_file("images/w1/thumb.jpg", b"jpeg-bytes")
            .unwrap();
        studio
            .lib
            .write_file("documents/C-2026-001.pdf", b"%PDF")
            .unwrap();

        let empty = status(&studio.lib, cloud.path(), 5).unwrap();
        assert_eq!(empty.state, SyncPhase::Empty);

        let report = push(
            &studio.lib,
            studio.db.as_ref().unwrap(),
            cloud.path(),
            5,
            "Studio iMac",
            "1.0.0",
            false,
        )
        .unwrap();
        assert_eq!(report.files_copied, 3);
        assert_eq!(
            status(&studio.lib, cloud.path(), 5).unwrap().state,
            SyncPhase::InSync
        );
        assert_eq!(
            status(&studio.lib, cloud.path(), 6).unwrap().state,
            SyncPhase::LocalAhead
        );

        // A laptop with a brand-new library sees the remote as ahead… and
        // its own fresh database as changed (it has never synced).
        let mut laptop = Machine::new();
        let s = status(&laptop.lib, cloud.path(), 0).unwrap();
        assert!(s.remote_changed);
        assert_eq!(s.remote.as_ref().unwrap().device, "Studio iMac");

        laptop.db = None; // close before replacing the file
        let pulled = pull(&laptop.lib, cloud.path(), 0, true).unwrap();
        assert!(pulled.backup.is_some());
        laptop.reopen();
        assert_eq!(laptop.titles(), vec!["Tidal Study"]);
        assert_eq!(
            fs::read(laptop.lib.resolve("images/w1/thumb.jpg").unwrap()).unwrap(),
            b"jpeg-bytes"
        );
        assert_eq!(
            status(&laptop.lib, cloud.path(), 5).unwrap().state,
            SyncPhase::InSync
        );

        // The laptop adds a work and pushes; the studio now sees the remote ahead.
        laptop
            .db()
            .batch(&[Statement::new(
                "INSERT INTO works VALUES ('Low Tide')",
                vec![],
            )])
            .unwrap();
        push(
            &laptop.lib,
            laptop.db.as_ref().unwrap(),
            cloud.path(),
            6,
            "Laptop",
            "1.0.0",
            false,
        )
        .unwrap();
        assert_eq!(
            status(&studio.lib, cloud.path(), 5).unwrap().state,
            SyncPhase::RemoteAhead
        );

        // The studio cannot push over the laptop's work without forcing…
        assert!(matches!(
            push(
                &studio.lib,
                studio.db.as_ref().unwrap(),
                cloud.path(),
                5,
                "Studio iMac",
                "1.0.0",
                false
            ),
            Err(Error::Conflict(_))
        ));
        // …but pulls cleanly because it has no unsynced changes.
        studio.db = None;
        pull(&studio.lib, cloud.path(), 5, false).unwrap();
        studio.reopen();
        assert_eq!(studio.titles(), vec!["Low Tide", "Tidal Study"]);
    }

    #[test]
    fn conflicting_changes_are_reported_and_pull_is_refused() {
        let cloud = tempfile::tempdir().unwrap();
        let mut a = Machine::new();
        a.db()
            .batch(&[Statement::new("CREATE TABLE works (title TEXT)", vec![])])
            .unwrap();
        push(
            &a.lib,
            a.db.as_ref().unwrap(),
            cloud.path(),
            1,
            "A",
            "1.0.0",
            false,
        )
        .unwrap();

        let mut b = Machine::new();
        b.db = None;
        pull(&b.lib, cloud.path(), 0, true).unwrap();
        b.reopen();
        push(
            &b.lib,
            b.db.as_ref().unwrap(),
            cloud.path(),
            2,
            "B",
            "1.0.0",
            false,
        )
        .unwrap();

        // A changed locally (revision 1 → 3) and B pushed meanwhile.
        let s = status(&a.lib, cloud.path(), 3).unwrap();
        assert_eq!(s.state, SyncPhase::Conflict);
        assert!(matches!(
            pull(&a.lib, cloud.path(), 3, false),
            Err(Error::Conflict(_))
        ));
    }

    #[test]
    fn pulling_from_an_empty_folder_is_an_error() {
        let cloud = tempfile::tempdir().unwrap();
        let m = Machine::new();
        assert!(matches!(
            pull(&m.lib, cloud.path(), 0, true),
            Err(Error::NothingToPull(_))
        ));
    }

    #[test]
    fn mirror_skips_unchanged_and_hidden_files() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        fs::create_dir_all(a.path().join("x")).unwrap();
        fs::write(a.path().join("x/one.jpg"), b"1").unwrap();
        fs::write(a.path().join(".DS_Store"), b"junk").unwrap();
        assert_eq!(mirror(a.path(), b.path()).unwrap(), (1, 1));
        assert_eq!(mirror(a.path(), b.path()).unwrap(), (0, 0));
        assert!(!b.path().join(".DS_Store").exists());
        fs::write(a.path().join("x/one.jpg"), b"22").unwrap();
        assert_eq!(mirror(a.path(), b.path()).unwrap(), (1, 2));
    }
}
