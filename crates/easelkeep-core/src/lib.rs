//! The parts of Easelkeep that touch the artist's disk: the SQLite bridge,
//! the library folder, photo import and folder-based sync.
//!
//! This crate has no GUI dependencies so it builds and tests anywhere.

pub mod db;
pub mod error;
pub mod imaging;
pub mod library;
pub mod sync;

pub use db::{BatchResult, Database, Row, Statement};
pub use error::{Error, Result};
pub use imaging::ImportedImage;
pub use library::{InboxFile, Library};
pub use sync::{SyncPhase, SyncReport, SyncStatus};
