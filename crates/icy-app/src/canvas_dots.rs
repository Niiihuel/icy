//! The canvas dot grid. The canvas paints one masked tile; this repeats it as dots across the
//! tile's clip, so panning and zooming move a single JSNIR node instead of thousands.
use jsnir::host::{Host, Item, Rect, Rgba};

const SOURCE: &str = "canvas:dots";
// Transparent like the Pixel Blast masks: an unexpanded tile paints nothing.
const MASK: Rgba = [105, 99, 124, 0];
// shortcut: a clip needing more dots than this skips the grid; raise it if 8K canvases go blank.
const MAX_DOTS: usize = 60_000;

pub fn install_mask(host: &mut Host) {
    host.set_image(SOURCE.into(), MASK.to_vec(), [1, 1]);
}

/// The tile's size is the pitch, its position the phase, its corner radius the dot radius and its
/// colour the dot colour. Every tile in the scene is expanded in place, keeping paint order.
pub fn expand(items: &mut Vec<Item>) {
    let mut index = 0;
    while index < items.len() {
        let dots = match &items[index] {
            Item::Fill {
                rect,
                radius,
                top,
                clip,
                round_clip,
                mask: Some((image, _)),
                ..
            } if image.rgba.as_ref() == MASK => dots(*rect, radius[0], *top, *clip, *round_clip),
            _ => {
                index += 1;
                continue;
            }
        };
        let count = dots.len();
        items.splice(index..=index, dots);
        index += count;
    }
}

fn dots(
    [x, y, pitch_x, pitch_y]: Rect,
    radius: f32,
    color: Rgba,
    clip: Rect,
    round_clip: Option<(Rect, [f32; 4])>,
) -> Vec<Item> {
    let [left, top, width, height] = clip;
    // Per axis: the first tile edge at or before the clip's edge, and how many tiles cover the clip.
    let axis = |origin: f32, pitch: f32, start: f32, extent: f32| {
        let first = origin + ((start - origin) / pitch).floor() * pitch;
        let count = ((start + extent - first) / pitch).ceil();
        (first, count)
    };
    if !(pitch_x > 0. && pitch_y > 0. && radius > 0. && color[3] != 0) {
        return Vec::new();
    }
    let (first_x, columns) = axis(x, pitch_x, left, width);
    let (first_y, rows) = axis(y, pitch_y, top, height);
    if !(columns.is_finite() && rows.is_finite()) || columns * rows > MAX_DOTS as f32 {
        return Vec::new();
    }
    let (columns, rows) = (columns.max(0.) as usize, rows.max(0.) as usize);
    let diameter = 2. * radius;
    (0..rows)
        .flat_map(|row| (0..columns).map(move |column| (row, column)))
        .map(|(row, column)| {
            let cx = first_x + (column as f32 + 0.5) * pitch_x;
            let cy = first_y + (row as f32 + 0.5) * pitch_y;
            Item::Fill {
                rect: [cx - radius, cy - radius, diameter, diameter],
                radius: [radius; 4],
                top: color,
                bottom: color,
                clip,
                round_clip,
                mask: None,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn centers(items: &[Item]) -> Vec<[f32; 2]> {
        items
            .iter()
            .map(|item| match item {
                Item::Fill { rect, .. } => [rect[0] + rect[2] / 2., rect[1] + rect[3] / 2.],
                _ => unreachable!(),
            })
            .collect()
    }

    #[test]
    fn tile_repeats_across_its_clip_with_its_phase() {
        // A 10px tile at (-3, 2) inside a 20 × 10 clip: dot centres at x = 2, 12, 22 and y = -3, 7.
        let dots = dots([-3., 2., 10., 10.], 1., [255; 4], [0., 0., 20., 10.], None);
        assert_eq!(
            centers(&dots),
            [
                [2., -3.],
                [12., -3.],
                [22., -3.],
                [2., 7.],
                [12., 7.],
                [22., 7.]
            ]
        );
    }

    #[test]
    fn degenerate_tiles_paint_nothing() {
        assert!(dots([0., 0., 0., 10.], 1., [255; 4], [0., 0., 20., 20.], None).is_empty());
        assert!(
            dots(
                [0., 0., 10., 10.],
                1.,
                [255, 255, 255, 0],
                [0., 0., 20., 20.],
                None
            )
            .is_empty()
        );
        assert!(dots([0., 0., 0.01, 0.01], 1., [255; 4], [0., 0., 1e4, 1e4], None).is_empty());
    }
}
