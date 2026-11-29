use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

pub(crate) fn canvas_board_path(root: &Path, workspace_key: &str) -> PathBuf {
    // A stable, fixed-length filename: workspace keys may contain separators,
    // differ only by case, or exceed the filesystem's filename length limit.
    let digest = Sha256::digest(workspace_key.as_bytes());
    root.join("canvas").join(format!("{digest:x}.json"))
}
