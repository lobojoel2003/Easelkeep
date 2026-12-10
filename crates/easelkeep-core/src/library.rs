//! The artist's library: one ordinary folder they own, holding the database,
//! the photos and every document Easelkeep has produced.
//!
//! ```text
//! Easelkeep Library/
//! ├── easelkeep.sqlite      inventory, places, consignments, sales
//! ├── images/<work>/…       original photo, display copy, thumbnail
//! ├── documents/…           agreements, receipts, certificates (PDF)
//! ├── exports/…             CSV and JSON exports
//! ├── inbox/                drop photos here to create new records
//! └── backups/              automatic daily copies of the database
//! ```

use std::fs;
use std::io::Write;
use std::path::{Component, Path, PathBuf};

use chrono::{Local, NaiveDate};
use serde::Serialize;

use crate::db::Database;
use crate::error::{Error, Result};

pub const DB_FILE: &str = "easelkeep.sqlite";
pub const IMAGES: &str = "images";
pub const DOCUMENTS: &str = "documents";
pub const EXPORTS: &str = "exports";
pub const INBOX: &str = "inbox";
pub const BACKUPS: &str = "backups";
const STATE_DIR: &str = ".easelkeep";
const KEEP_BACKUPS: usize = 14;

const README: &str = "This folder is an Easelkeep library.\n\n\
easelkeep.sqlite  - your inventory, places, consignments and sales (an SQLite database)\n\
images/           - the photos of your work\n\
documents/        - consignment agreements, receipts, certificates and provenance records (PDF)\n\
exports/          - spreadsheets you exported (CSV / JSON)\n\
inbox/            - drop photos here and Easelkeep turns each one into a new record\n\
backups/          - automatic daily copies of the database\n\n\
Everything here is yours. You can copy, back up or open these files with other tools.\n\
https://github.com/lobojoel2003/Easelkeep\n";

#[derive(Debug, Clone)]
pub struct Library {
    root: PathBuf,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct InboxFile {
    pub path: String,
    pub name: String,
}

impl Library {
    /// Opens the library at `root`, creating the folder layout if needed.
    pub fn open_or_create(root: impl Into<PathBuf>) -> Result<Self> {
        let root = root.into();
        fs::create_dir_all(&root)?;
        for dir in [IMAGES, DOCUMENTS, EXPORTS, INBOX, BACKUPS, STATE_DIR] {
            fs::create_dir_all(root.join(dir))?;
        }
        let readme = root.join("README.txt");
        if !readme.exists() {
            fs::write(readme, README)?;
        }
        Ok(Self { root })
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    pub fn db_path(&self) -> PathBuf {
        self.root.join(DB_FILE)
    }

    pub fn state_dir(&self) -> PathBuf {
        self.root.join(STATE_DIR)
    }

    pub fn inbox_dir(&self) -> PathBuf {
        self.root.join(INBOX)
    }

    pub fn has_database(path: &Path) -> bool {
        path.join(DB_FILE).is_file()
    }

    /// Turns a library-relative path such as `documents/C-2026-004.pdf` into
    /// an absolute one, refusing anything that would escape the library.
    pub fn resolve(&self, relative: &str) -> Result<PathBuf> {
        let rel = Path::new(relative);
        let mut clean = PathBuf::new();
        for component in rel.components() {
            match component {
                Component::Normal(part) => clean.push(part),
                Component::CurDir => {}
                _ => return Err(Error::PathOutsideLibrary(relative.to_string())),
            }
        }
        if clean.as_os_str().is_empty() {
            return Err(Error::PathOutsideLibrary(relative.to_string()));
        }
        Ok(self.root.join(clean))
    }

    /// Like [`resolve`](Self::resolve) but only inside one of the given
    /// top-level folders.
    pub fn resolve_in(&self, relative: &str, allowed: &[&str]) -> Result<PathBuf> {
        let path = self.resolve(relative)?;
        let first = Path::new(relative)
            .components()
            .find_map(|c| match c {
                Component::Normal(p) => Some(p.to_string_lossy().to_string()),
                _ => None,
            })
            .unwrap_or_default();
        if allowed.iter().any(|a| *a == first) {
            Ok(path)
        } else {
            Err(Error::PathOutsideLibrary(relative.to_string()))
        }
    }

    /// Writes a file atomically (write to a temporary file, then rename) so
    /// a crash or a sync client never sees half a PDF.
    pub fn write_file(&self, relative: &str, bytes: &[u8]) -> Result<PathBuf> {
        let path = self.resolve_in(relative, &[DOCUMENTS, EXPORTS, IMAGES])?;
        write_atomic(&path, bytes)?;
        Ok(path)
    }

    /// Removes a file or folder under `images/`, `documents/` or `exports/`.
    pub fn remove(&self, relative: &str) -> Result<()> {
        let path = self.resolve_in(relative, &[DOCUMENTS, EXPORTS, IMAGES])?;
        if path.is_dir() {
            fs::remove_dir_all(path)?;
        } else if path.exists() {
            fs::remove_file(path)?;
        }
        Ok(())
    }

    /// Photos waiting in the inbox, oldest first.
    pub fn inbox(&self) -> Result<Vec<InboxFile>> {
        let mut files: Vec<(std::time::SystemTime, InboxFile)> = Vec::new();
        for entry in fs::read_dir(self.inbox_dir())? {
            let entry = entry?;
            let path = entry.path();
            if !path.is_file() || !crate::imaging::is_supported_extension(&path) {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let modified = entry
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            files.push((
                modified,
                InboxFile {
                    path: path.to_string_lossy().to_string(),
                    name,
                },
            ));
        }
        files.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.name.cmp(&b.1.name)));
        Ok(files.into_iter().map(|(_, f)| f).collect())
    }

    /// Moves an imported inbox photo to `inbox/Imported/` so it is not
    /// picked up twice, without ever deleting the artist's original.
    pub fn archive_inbox_file(&self, absolute: &Path) -> Result<()> {
        let inbox = self.inbox_dir();
        let canonical_inbox = inbox.canonicalize()?;
        let canonical = absolute.canonicalize()?;
        if canonical.parent() != Some(canonical_inbox.as_path()) {
            return Err(Error::PathOutsideLibrary(absolute.display().to_string()));
        }
        let done = inbox.join("Imported");
        fs::create_dir_all(&done)?;
        let name = canonical
            .file_name()
            .ok_or_else(|| Error::PathOutsideLibrary(absolute.display().to_string()))?;
        let target = unique_path(&done.join(name));
        fs::rename(&canonical, target)?;
        Ok(())
    }

    /// Keeps one copy of the database per day in `backups/`, pruning the
    /// oldest so the folder never grows without bound. Returns the path of
    /// today's backup when one was written.
    pub fn daily_backup(&self, db: &Database) -> Result<Option<PathBuf>> {
        self.backup_for_date(db, Local::now().date_naive())
    }

    fn backup_for_date(&self, db: &Database, date: NaiveDate) -> Result<Option<PathBuf>> {
        let dir = self.root.join(BACKUPS);
        fs::create_dir_all(&dir)?;
        let target = dir.join(format!("easelkeep-{}.sqlite", date.format("%Y-%m-%d")));
        if target.exists() {
            return Ok(None);
        }
        let tmp = dir.join(".backup-in-progress.sqlite");
        db.snapshot_to(&tmp)?;
        fs::rename(&tmp, &target)?;
        self.prune_backups()?;
        Ok(Some(target))
    }

    fn prune_backups(&self) -> Result<()> {
        let dir = self.root.join(BACKUPS);
        let mut backups: Vec<PathBuf> = fs::read_dir(&dir)?
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| {
                p.file_name()
                    .map(|n| n.to_string_lossy().starts_with("easelkeep-"))
                    .unwrap_or(false)
            })
            .collect();
        backups.sort();
        while backups.len() > KEEP_BACKUPS {
            let oldest = backups.remove(0);
            fs::remove_file(oldest)?;
        }
        Ok(())
    }
}

pub(crate) fn write_atomic(path: &Path, bytes: &[u8]) -> Result<()> {
    let parent = path
        .parent()
        .ok_or_else(|| Error::PathOutsideLibrary(path.display().to_string()))?;
    fs::create_dir_all(parent)?;
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let tmp = parent.join(format!(".{file_name}.part"));
    {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
    }
    fs::rename(&tmp, path)?;
    Ok(())
}

/// `photo.jpg` → `photo (2).jpg` → `photo (3).jpg` … until unused.
pub(crate) fn unique_path(path: &Path) -> PathBuf {
    if !path.exists() {
        return path.to_path_buf();
    }
    let stem = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = path
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    (2..)
        .map(|n| parent.join(format!("{stem} ({n}){ext}")))
        .find(|p| !p.exists())
        .expect("an unused name always exists")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Statement;

    #[test]
    fn creates_layout_and_readme() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path().join("Lib")).unwrap();
        for sub in [IMAGES, DOCUMENTS, EXPORTS, INBOX, BACKUPS] {
            assert!(lib.root().join(sub).is_dir(), "{sub} missing");
        }
        assert!(lib.root().join("README.txt").is_file());
        assert!(!Library::has_database(lib.root()));
    }

    #[test]
    fn refuses_paths_that_escape() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        assert!(lib.resolve("../secret.txt").is_err());
        assert!(lib.resolve("/etc/passwd").is_err());
        assert!(lib.resolve("documents/../../x").is_err());
        assert!(lib.resolve("").is_err());
        assert!(lib.resolve_in("easelkeep.sqlite", &[DOCUMENTS]).is_err());
        assert!(lib.resolve_in("documents/a.pdf", &[DOCUMENTS]).is_ok());
        assert!(lib.resolve_in("./documents/a.pdf", &[DOCUMENTS]).is_ok());
    }

    #[test]
    fn writes_atomically_and_removes() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        let path = lib
            .write_file("documents/2026/C-1.pdf", b"%PDF-1.7")
            .unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"%PDF-1.7");
        assert!(!path.with_file_name(".C-1.pdf.part").exists());
        lib.remove("documents/2026").unwrap();
        assert!(!path.exists());
        assert!(lib.write_file("easelkeep.sqlite", b"nope").is_err());
    }

    #[test]
    fn lists_and_archives_inbox_photos() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        fs::write(lib.inbox_dir().join("a.jpg"), b"x").unwrap();
        fs::write(lib.inbox_dir().join("notes.txt"), b"x").unwrap();
        fs::write(lib.inbox_dir().join(".hidden.jpg"), b"x").unwrap();
        let files = lib.inbox().unwrap();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].name, "a.jpg");

        lib.archive_inbox_file(Path::new(&files[0].path)).unwrap();
        assert!(lib.inbox().unwrap().is_empty());
        assert!(lib.inbox_dir().join("Imported/a.jpg").is_file());

        // A second photo with the same name is kept, not overwritten.
        fs::write(lib.inbox_dir().join("a.jpg"), b"y").unwrap();
        lib.archive_inbox_file(&lib.inbox_dir().join("a.jpg"))
            .unwrap();
        assert!(lib.inbox_dir().join("Imported/a (2).jpg").is_file());

        let outside = dir.path().join("documents/x.jpg");
        fs::write(&outside, b"z").unwrap();
        assert!(lib.archive_inbox_file(&outside).is_err());
    }

    #[test]
    fn keeps_one_backup_per_day_and_prunes() {
        let dir = tempfile::tempdir().unwrap();
        let lib = Library::open_or_create(dir.path()).unwrap();
        let mut db = Database::open(&lib.db_path()).unwrap();
        db.batch(&[Statement::new("CREATE TABLE t (x)", vec![])])
            .unwrap();

        let day = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        assert!(lib.backup_for_date(&db, day).unwrap().is_some());
        assert!(lib.backup_for_date(&db, day).unwrap().is_none());
        for offset in 1..=20 {
            lib.backup_for_date(&db, day + chrono::Days::new(offset))
                .unwrap();
        }
        let count = fs::read_dir(lib.root().join(BACKUPS))
            .unwrap()
            .filter(|e| {
                e.as_ref()
                    .unwrap()
                    .file_name()
                    .to_string_lossy()
                    .starts_with("easelkeep-")
            })
            .count();
        assert_eq!(count, KEEP_BACKUPS);
        assert!(!lib
            .root()
            .join(BACKUPS)
            .join("easelkeep-2026-01-01.sqlite")
            .exists());
    }
}
