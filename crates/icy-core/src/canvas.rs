//! Workspace canvas notes, connections, and board persistence.

use std::{
    collections::HashSet,
    fmt,
    fs::{self, File},
    io,
    path::Path,
};

use serde::{Deserialize, Serialize};

use crate::platform::canvas_board_path;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct CanvasBoard {
    notes: Vec<CanvasNote>,
    links: Vec<CanvasLink>,
    next_id: u64,
}

impl<'de> Deserialize<'de> for CanvasBoard {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        struct StoredBoard {
            notes: Vec<CanvasNote>,
            links: Vec<CanvasLink>,
            next_id: u64,
        }

        let StoredBoard {
            notes,
            links,
            next_id,
        } = StoredBoard::deserialize(deserializer)?;
        let mut ids = HashSet::with_capacity(notes.len());
        for note in &notes {
            check_position(note.x, note.y).map_err(serde::de::Error::custom)?;
            if note.id >= next_id || !ids.insert(note.id) {
                return Err(serde::de::Error::custom("invalid canvas note ID"));
            }
        }
        let mut pairs = HashSet::with_capacity(links.len());
        for link in &links {
            if !ids.contains(&link.from)
                || !ids.contains(&link.to)
                || link.from == link.to
                || !pairs.insert(link.endpoints())
            {
                return Err(serde::de::Error::custom("invalid canvas link"));
            }
        }
        Ok(Self {
            notes,
            links,
            next_id,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct CanvasNote {
    pub id: u64,
    pub x: f32,
    pub y: f32,
    pub text: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct CanvasLink {
    pub from: u64,
    pub to: u64,
}

impl CanvasLink {
    fn endpoints(self) -> (u64, u64) {
        (self.from.min(self.to), self.from.max(self.to))
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum CanvasError {
    UnknownNote(u64),
    SelfLink,
    DuplicateLink,
    InvalidPosition,
    IdExhausted,
}

impl fmt::Display for CanvasError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnknownNote(id) => write!(f, "unknown canvas note {id}"),
            Self::SelfLink => f.write_str("cannot link a canvas note to itself"),
            Self::DuplicateLink => f.write_str("canvas notes are already linked"),
            Self::InvalidPosition => f.write_str("canvas note coordinates must be finite"),
            Self::IdExhausted => f.write_str("canvas note IDs are exhausted"),
        }
    }
}

impl std::error::Error for CanvasError {}

fn check_position(x: f32, y: f32) -> Result<(), CanvasError> {
    if x.is_finite() && y.is_finite() {
        Ok(())
    } else {
        Err(CanvasError::InvalidPosition)
    }
}

impl CanvasBoard {
    pub fn notes(&self) -> &[CanvasNote] {
        &self.notes
    }

    pub fn links(&self) -> &[CanvasLink] {
        &self.links
    }

    pub fn add_note(&mut self, x: f32, y: f32, text: String) -> Result<u64, CanvasError> {
        check_position(x, y)?;
        let id = self.next_id;
        self.next_id = id.checked_add(1).ok_or(CanvasError::IdExhausted)?;
        self.notes.push(CanvasNote { id, x, y, text });
        Ok(id)
    }

    pub fn move_note(&mut self, id: u64, x: f32, y: f32) -> Result<(), CanvasError> {
        let index = self.note_index(id)?;
        check_position(x, y)?;
        (self.notes[index].x, self.notes[index].y) = (x, y);
        Ok(())
    }

    /// Adds an undirected connection, retaining the endpoint order supplied by the caller.
    pub fn add_link(&mut self, from: u64, to: u64) -> Result<(), CanvasError> {
        self.note_index(from)?;
        self.note_index(to)?;
        if from == to {
            return Err(CanvasError::SelfLink);
        }
        let link = CanvasLink { from, to };
        if self
            .links
            .iter()
            .any(|other| other.endpoints() == link.endpoints())
        {
            return Err(CanvasError::DuplicateLink);
        }
        self.links.push(link);
        Ok(())
    }

    pub fn remove_note(&mut self, id: u64) -> Result<(), CanvasError> {
        let index = self.note_index(id)?;
        self.notes.remove(index);
        self.links.retain(|link| link.from != id && link.to != id);
        Ok(())
    }

    fn note_index(&self, id: u64) -> Result<usize, CanvasError> {
        self.notes
            .iter()
            .position(|note| note.id == id)
            .ok_or(CanvasError::UnknownNote(id))
    }
}

/// Loads the board keyed by the workspace path. Use [`crate::platform::config_dir`]
/// as `root` for the normal application location. A missing board starts empty.
/// Invalid data is reported without changing the stored file.
pub fn load_board(root: &Path, workspace_key: &str) -> io::Result<CanvasBoard> {
    match File::open(canvas_board_path(root, workspace_key)) {
        Ok(file) => serde_json::from_reader(io::BufReader::new(file)).map_err(Into::into),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(CanvasBoard::default()),
        Err(error) => Err(error),
    }
}

/// Atomically saves a board below `root/canvas`. The caller supplies the same
/// workspace path string on each access, without filesystem normalization here.
/// An unreadable or invalid existing board is never intentionally replaced.
pub fn save_board(root: &Path, workspace_key: &str, board: &CanvasBoard) -> io::Result<()> {
    load_board(root, workspace_key)?;
    let path = canvas_board_path(root, workspace_key);
    let dir = path.parent().expect("canvas file has a parent directory");
    fs::create_dir_all(dir)?;
    let mut file = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(&mut file, board)?;
    file.as_file().sync_all()?;
    file.persist(path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn note(board: &mut CanvasBoard, text: &str) -> u64 {
        board.add_note(1.25, -2.5, text.into()).unwrap()
    }

    #[test]
    fn adding_never_reuses_removed_id() {
        let mut board = CanvasBoard::default();
        let first = note(&mut board, "first");
        let removed = note(&mut board, "retired");
        assert_ne!(first, removed);
        board.remove_note(removed).unwrap();

        let fresh = note(&mut board, "fresh");
        assert_ne!(fresh, removed);
        assert_eq!(
            board.notes().iter().map(|n| n.id).collect::<Vec<_>>(),
            [first, fresh]
        );
    }

    #[test]
    fn moving_changes_only_position_and_rejects_unknown_note() {
        let mut board = CanvasBoard::default();
        let id = note(&mut board, "move me");
        let other = note(&mut board, "stay");
        board.add_link(id, other).unwrap();
        let before = board.clone();
        board.move_note(id, -3.0, 0.25).unwrap();
        assert_eq!(
            board.notes(),
            [
                CanvasNote {
                    x: -3.0,
                    y: 0.25,
                    ..before.notes()[0].clone()
                },
                before.notes()[1].clone()
            ]
        );
        assert_eq!(board.links(), before.links());
        let moved = board.clone();
        assert_eq!(
            board.move_note(99, 0.0, 0.0),
            Err(CanvasError::UnknownNote(99))
        );
        assert_eq!(board, moved);
        assert_eq!(note(&mut board, "new"), note(&mut before.clone(), "new"));
    }

    #[test]
    fn links_only_connect_distinct_existing_notes_once() {
        let mut board = CanvasBoard::default();
        let a = note(&mut board, "a");
        let b = note(&mut board, "b");
        let before = board.clone();
        board.add_link(a, b).unwrap();
        assert_eq!(board.links(), [CanvasLink { from: a, to: b }]);
        assert_eq!(board.notes(), before.notes());
        let linked = board.clone();
        for (from, to, error) in [
            (a, a, CanvasError::SelfLink),
            (a, b, CanvasError::DuplicateLink),
            (b, a, CanvasError::DuplicateLink),
            (a, 99, CanvasError::UnknownNote(99)),
            (99, b, CanvasError::UnknownNote(99)),
        ] {
            assert_eq!(board.add_link(from, to), Err(error));
            assert_eq!(board, linked);
        }
    }

    #[test]
    fn removing_note_removes_all_incident_links_only() {
        let mut board = CanvasBoard::default();
        let a = note(&mut board, "a");
        let b = note(&mut board, "b");
        let c = note(&mut board, "c");
        board.add_link(a, b).unwrap();
        board.add_link(b, c).unwrap();
        board.add_link(a, c).unwrap();
        let survivors = [board.notes()[0].clone(), board.notes()[2].clone()];

        board.remove_note(b).unwrap();
        assert_eq!(board.notes(), survivors);
        assert_eq!(board.links(), [CanvasLink { from: a, to: c }]);
    }

    #[test]
    fn serialization_round_trips_board_and_next_id() {
        let mut board = CanvasBoard::default();
        let a = note(&mut board, "line one\nline two — ☃");
        let b = note(&mut board, "linked");
        let retired = note(&mut board, "removed");
        board.add_link(a, b).unwrap();
        board.remove_note(retired).unwrap();

        let json = serde_json::to_vec(&board).unwrap();
        let mut restored: CanvasBoard = serde_json::from_slice(&json).unwrap();
        assert_eq!(restored, board);
        let next = note(&mut restored, "new");
        assert_eq!(next, note(&mut board, "new"));
        assert_ne!(next, retired);
    }

    #[test]
    fn persistence_isolates_workspaces_and_leaves_corrupt_file_untouched() {
        let root = tempfile::tempdir().unwrap();
        let root = root.path();
        let a = "work/Project";
        let b = "work/project";
        let mut first = CanvasBoard::default();
        let from = note(&mut first, "first workspace");
        let to = note(&mut first, "another note");
        first.add_link(from, to).unwrap();
        assert_eq!(load_board(root, a).unwrap(), CanvasBoard::default());
        assert!(!root.join("canvas").exists());
        save_board(root, a, &first).unwrap();
        assert_eq!(load_board(root, a).unwrap(), first);
        assert_eq!(load_board(root, b).unwrap(), CanvasBoard::default());

        let files = fs::read_dir(root.join("canvas"))
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect::<Vec<_>>();
        assert_eq!(files.len(), 1);
        assert_eq!(files[0].extension().unwrap(), "json");
        let mut second = CanvasBoard::default();
        note(&mut second, "second workspace");
        save_board(root, b, &second).unwrap();
        assert_eq!(load_board(root, b).unwrap(), second);
        assert_eq!(load_board(root, a).unwrap(), first);

        let mut stale_counter = serde_json::to_value(&first).unwrap();
        stale_counter["next_id"] = serde_json::json!(to);
        let stale_counter = serde_json::to_vec(&stale_counter).unwrap();
        for corrupt in [b"{ bad json".as_slice(), stale_counter.as_slice()] {
            fs::write(&files[0], corrupt).unwrap();
            assert_eq!(
                load_board(root, a).unwrap_err().kind(),
                io::ErrorKind::InvalidData
            );
            assert_eq!(
                save_board(root, a, &first).unwrap_err().kind(),
                io::ErrorKind::InvalidData
            );
            assert_eq!(fs::read(&files[0]).unwrap(), corrupt);
        }
        assert_eq!(load_board(root, b).unwrap(), second);
    }
}
