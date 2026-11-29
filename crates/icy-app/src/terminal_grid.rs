//! Feeds terminal rows to JSNIR's `TextGrid`: plain cells go to the grid, and the spans that
//! the UI paints itself (links, image tags, selection) stay as overlays.

use icy_core::vt::{DEFAULT_FG, one_char_per_cell};
use jsnir::{CellFlags, GridCell};
use unicode_width::UnicodeWidthChar;

use crate::{ScreenPayload, SpanPayload};

/// One row's grid cells. Equality is what change detection compares, so it is total.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct GridCells(pub Vec<GridCell>);

impl Eq for GridCells {}

/// A change to one `TextGrid` source, applied to the host in order.
#[derive(Debug, PartialEq)]
pub enum GridCommand {
    Size {
        source: String,
        cols: u16,
        rows: u16,
    },
    Rows {
        source: String,
        rows: Vec<(u16, Vec<GridCell>)>,
    },
    Remove(String),
}

/// The grid source of a terminal session.
pub fn source(session: u64) -> String {
    format!("term:{session}")
}

/// Colors are `0xRRGGBBAA` in the payloads.
fn rgba(color: u32) -> [u8; 4] {
    color.to_be_bytes()
}

fn blank() -> GridCell {
    GridCell {
        text: String::new(),
        fg: rgba(DEFAULT_FG),
        bg: None,
        flags: CellFlags::default(),
        underline: None,
    }
}

/// Splits a row's spans. Plain spans (no link, image or selection) become `cols` grid cells: one
/// per character when the text is one character per cell, otherwise one cell for the whole
/// grapheme, with a spacer after a wide one. Link, image and selected spans keep their columns
/// blank in the grid and are returned as overlays, so nothing is painted twice.
pub fn split_row(spans: Vec<SpanPayload>, cols: u16) -> (GridCells, Vec<SpanPayload>) {
    let mut cells = vec![blank(); usize::from(cols)];
    let mut overlays = Vec::new();
    for span in spans {
        if span.link || span.image || span.selected {
            overlays.push(span);
            continue;
        }
        let fg = rgba(span.fg);
        let style = GridCell {
            text: String::new(),
            fg,
            bg: span.bg.map(rgba),
            flags: if span.bold {
                CellFlags::BOLD
            } else {
                CellFlags::default()
            },
            underline: span.underline.then_some(fg),
        };
        let start = usize::from(span.col);
        if one_char_per_cell(&span.text, span.cells) {
            for (offset, ch) in span.text.chars().enumerate() {
                if let Some(cell) = cells.get_mut(start + offset) {
                    let text = if ch == ' ' {
                        String::new()
                    } else {
                        ch.to_string()
                    };
                    *cell = GridCell {
                        text,
                        ..style.clone()
                    };
                }
            }
            continue;
        }
        // Mixed widths (accents, CJK, emoji): place each character by its Unicode width, inside the
        // span's own columns. Zero-width marks and ZWJ-joined characters extend the previous cell.
        let end = (start + usize::from(span.cells)).min(cells.len());
        let mut col = start;
        let mut last: Option<usize> = None;
        let mut join = false;
        for ch in span.text.chars() {
            let width = UnicodeWidthChar::width(ch).unwrap_or(0);
            if let Some(prev) = last.filter(|_| width == 0 || join) {
                cells[prev].text.push(ch);
                join = ch == '\u{200d}';
                continue;
            }
            join = false;
            if col + width > end {
                break;
            }
            cells[col] = GridCell {
                text: if ch == ' ' {
                    String::new()
                } else {
                    ch.to_string()
                },
                flags: if width == 2 {
                    style.flags | CellFlags::WIDE
                } else {
                    style.flags
                },
                ..style.clone()
            };
            if width == 2 {
                cells[col + 1] = GridCell {
                    flags: style.flags | CellFlags::WIDE_SPACER,
                    ..style.clone()
                };
            }
            last = Some(col);
            col += width;
        }
        // Cells the span covers but no character reached keep the span's background.
        for cell in &mut cells[col.min(end)..end] {
            *cell = style.clone();
        }
    }
    (GridCells(cells), overlays)
}

/// What the host must do to show `next` under `source`, given the payload last sent for it.
/// A size change resends every row; otherwise only rows whose payload changed are sent.
pub fn screen_commands(
    source: &str,
    previous: Option<&ScreenPayload>,
    next: &ScreenPayload,
) -> Vec<GridCommand> {
    let resized = previous.is_none_or(|old| {
        old.meta.cols != next.meta.cols || old.meta.rows_count != next.meta.rows_count
    });
    let mut commands = Vec::new();
    if resized {
        commands.push(GridCommand::Size {
            source: source.to_owned(),
            cols: next.meta.cols,
            rows: next.meta.rows_count,
        });
    }
    let rows: Vec<(u16, Vec<GridCell>)> = next
        .rows
        .iter()
        .enumerate()
        .filter(|(index, row)| {
            resized || previous.and_then(|old| old.rows.get(*index)) != Some(row)
        })
        .map(|(index, row)| (index as u16, row.grid.0.clone()))
        .collect();
    if !rows.is_empty() {
        commands.push(GridCommand::Rows {
            source: source.to_owned(),
            rows,
        });
    }
    commands
}

/// Grid cells drawing `text` from column 0, for tests that feed a host a row without the bridge.
#[cfg(test)]
pub fn plain_cells(text: &str, cols: u16) -> Vec<GridCell> {
    let cells = text.chars().count() as u16;
    split_row(vec![plain_span(text, 0, cells)], cols).0.0
}

#[cfg(test)]
pub fn plain_span(text: &str, col: u16, cells: u16) -> SpanPayload {
    SpanPayload {
        text: text.into(),
        col,
        cells,
        fg: 0xff0000ff,
        bg: None,
        bold: false,
        underline: false,
        link: false,
        image: false,
        selected: false,
        link_index: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn span(text: &str, col: u16, cells: u16) -> SpanPayload {
        plain_span(text, col, cells)
    }

    #[test]
    fn plain_link_selection_and_wide_cells_split_between_grid_and_overlays() {
        let mut link = span("ab", 0, 2);
        link.link = true;
        link.link_index = Some(0);
        let mut selected = span("cd", 2, 2);
        selected.selected = true;
        let mut bold = span("e", 4, 1);
        bold.bold = true;
        bold.bg = Some(0x00ff00ff);
        let wide = span("漢", 5, 2);
        let (cells, overlays) = split_row(vec![link.clone(), selected.clone(), bold, wide], 8);

        let text: Vec<&str> = cells.0.iter().map(|c| c.text.as_str()).collect();
        assert_eq!(text, ["", "", "", "", "e", "漢", "", ""]);
        assert_eq!(cells.0[4].flags, CellFlags::BOLD);
        assert_eq!(cells.0[4].bg, Some([0, 255, 0, 255]));
        assert_eq!(cells.0[5].flags, CellFlags::WIDE);
        assert_eq!(cells.0[6].flags, CellFlags::WIDE_SPACER);
        assert!(cells.0[0].bg.is_none() && cells.0[0].text.is_empty());
        assert_eq!(overlays, vec![link, selected]);
    }

    #[test]
    fn one_char_per_cell_text_gets_one_cell_per_character() {
        let (cells, overlays) = split_row(vec![span("a b─", 0, 4)], 6);
        let text: Vec<&str> = cells.0.iter().map(|c| c.text.as_str()).collect();
        assert_eq!(text, ["a", "", "b", "─", "", ""]);
        assert!(overlays.is_empty());
    }

    #[test]
    fn mixed_width_runs_get_one_cell_per_character() {
        // "é" via a combining mark, two CJK characters, then a ZWJ emoji sequence (2 cells).
        let family = "👨\u{200d}👩";
        let text = format!("ce\u{301}日本{family}x");
        let (cells, _) = split_row(vec![span(&text, 0, 9)], 10);
        let text: Vec<&str> = cells.0.iter().map(|c| c.text.as_str()).collect();
        assert_eq!(
            text,
            ["c", "e\u{301}", "日", "", "本", "", family, "", "x", ""]
        );
        assert_eq!(cells.0[2].flags, CellFlags::WIDE);
        assert_eq!(cells.0[3].flags, CellFlags::WIDE_SPACER);
        assert_eq!(cells.0[6].flags, CellFlags::WIDE);
    }
}
