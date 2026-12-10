use std::path::PathBuf;

/// Every error Easelkeep's core can raise. They are rendered as plain
/// sentences because they end up in front of the artist.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("database error: {0}")]
    Sql(#[from] rusqlite::Error),

    #[error("file error: {0}")]
    Io(#[from] std::io::Error),

    #[error("could not read that image: {0}")]
    Image(#[from] image::ImageError),

    #[error("invalid data: {0}")]
    Json(#[from] serde_json::Error),

    #[error("that path is outside the Easelkeep library: {0}")]
    PathOutsideLibrary(String),

    #[error("query() only runs read-only statements; use batch() to change data")]
    NotReadOnly,

    #[error("{0}")]
    Unsupported(String),

    #[error("no library is open")]
    NoLibrary,

    #[error("the sync folder {0} does not contain an Easelkeep library yet")]
    NothingToPull(PathBuf),

    #[error("{0}")]
    Conflict(String),
}

pub type Result<T> = std::result::Result<T, Error>;
