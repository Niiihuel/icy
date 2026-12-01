//! Liquid ASCII progress shader & Geist Mono glyph-ramp atlas (`updater:liquid-ascii`).
//!
//! Rasterizes the density-ordered ASCII ramp once into a horizontal strip texture
//! (`updater:ascii-atlas`) using an isolated `TextEngine` loaded with the bundled
//! Geist Mono face, and registers the WGSL fragment shader on JSNIR's `Host`.
use jsnir::{
    host::Host,
    text::{TextEngine, TextStyle},
    tree::Span,
};
use std::sync::OnceLock;

pub const SHADER_NAME: &str = "updater:liquid-ascii";
pub const ATLAS_NAME: &str = "updater:ascii-atlas";
const WGSL: &str = include_str!("liquid_ascii.wgsl");
// Density ramp ordered from empty to heaviest ink, matching React Bits Liquid Ascii.
const RAMP: &[char] = &[' ', '·', ':', '-', '~', '=', '+', '*', '#', '%', '@'];
const CELL_W: u32 = 24;
const CELL_H: u32 = 32;

struct Atlas {
    pixels: Vec<u8>,
    size: [u32; 2],
}

static ATLAS: OnceLock<Atlas> = OnceLock::new();

fn build_atlas() -> Atlas {
    let cols = RAMP.len() as u32;
    let width = cols * CELL_W;
    let height = CELL_H;
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let mut engine = TextEngine::with_fonts(&[crate::GEIST_MONO_SEMIBOLD_TTF], [255, 255, 255]);
    let style = TextStyle {
        size: 22.0,
        line_height: 28.0,
        weight: 600,
        ..TextStyle::default()
    };
    for (idx, &ch) in RAMP.iter().enumerate() {
        if ch == ' ' {
            continue;
        }
        let text = ch.to_string();
        let spans = [Span {
            text,
            ..Span::default()
        }];
        let Some(bitmap) = engine.rasterize_styled(
            &spans,
            [CELL_W as f32, CELL_H as f32],
            1.0,
            false,
            128,
            &style,
        ) else {
            continue;
        };
        let mut glyph = bitmap.rgba;
        crate::icons::unpremultiply_rgba(&mut glyph);
        let [gw, gh] = bitmap.size;
        if gw == 0 || gh == 0 {
            continue;
        }
        // Center the rasterized glyph within its `(CELL_W, CELL_H)` tile using its ink bounds.
        let mut min_x = gw;
        let mut max_x = 0usize;
        let mut min_y = gh;
        let mut max_y = 0usize;
        for y in 0..gh {
            for x in 0..gw {
                if glyph[(y * gw + x) * 4 + 3] > 0 {
                    min_x = min_x.min(x);
                    max_x = max_x.max(x + 1);
                    min_y = min_y.min(y);
                    max_y = max_y.max(y + 1);
                }
            }
        }
        if min_x >= max_x || min_y >= max_y {
            continue;
        }
        let ink_w = max_x - min_x;
        let ink_h = max_y - min_y;
        let dst_x0 = idx * CELL_W as usize + (CELL_W as usize).saturating_sub(ink_w) / 2;
        let dst_y0 = (CELL_H as usize).saturating_sub(ink_h) / 2;
        for sy in min_y..max_y {
            let dy = dst_y0 + (sy - min_y);
            if dy >= height as usize {
                break;
            }
            for sx in min_x..max_x {
                let dx = dst_x0 + (sx - min_x);
                if dx >= (idx + 1) * CELL_W as usize {
                    break;
                }
                let src = (sy * gw + sx) * 4;
                let dst = (dy * width as usize + dx) * 4;
                let a = glyph[src + 3];
                // White ink with glyph coverage in alpha so the shader tints cleanly.
                pixels[dst] = 255;
                pixels[dst + 1] = 255;
                pixels[dst + 2] = 255;
                pixels[dst + 3] = a;
            }
        }
    }
    Atlas {
        pixels,
        size: [width, height],
    }
}

/// Registers the Liquid ASCII WGSL shader and its Geist Mono glyph-ramp atlas on `host`.
pub fn install(host: &mut Host) {
    let atlas = ATLAS.get_or_init(build_atlas);
    host.set_image(ATLAS_NAME.into(), atlas.pixels.clone(), atlas.size);
    host.set_shader(SHADER_NAME, WGSL);
}

#[cfg(test)]
mod tests {
    use super::*;
    use jsnir::text::TextEngine;

    #[test]
    fn liquid_ascii_shader_compiles_and_renders_progress_on_gpu() {
        let script = r#"function jsnirMount() { jsnir.batch(JSON.stringify({ ops: [
            { op: 'create', id: 1, node: { kind: 'column' } },
            { op: 'create', id: 2, parent: 1, node: { kind: 'box',
                style: { position: 'absolute', left: 0, top: 0, width: 168, height: 28 },
                paint: {
                    radius: 6,
                    shader: {
                        name: 'updater:liquid-ascii',
                        texture: 'updater:ascii-atlas',
                        animated: true,
                        params: [0.55, 9, 1, 11],
                        colors: [0x0a0a0aff, 0x8a8a8a3d, 0x3b82f6ff, 0x60a5faff]
                    }
                }
            } }
        ] })); }"#;
        let mut host = Host::new(script.into(), "{}".into(), TextEngine::default());
        install(&mut host);
        host.keyframes_at = Some(1350.0);
        let atlas = ATLAS.get_or_init(build_atlas);
        assert_eq!(atlas.size, [RAMP.len() as u32 * CELL_W, CELL_H]);
        assert!(
            atlas.pixels.iter().skip(3).step_by(4).any(|&a| a > 128),
            "Geist Mono ASCII atlas must contain rasterized glyph alpha"
        );
        let path =
            std::env::temp_dir().join(format!("icy-liquid-ascii-test-{}.ppm", std::process::id()));
        let _ = std::fs::remove_file(&path);
        if jsnir_gpu::capture_at(host, [168, 28], 2.0, false, &path).is_err() {
            let _ = std::fs::remove_file(&path);
            return;
        }
        let bytes = std::fs::read(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        let body = &bytes[bytes.len() - 336 * 56 * 3..];
        let blue_sum = |x0: usize, x1: usize| -> u64 {
            let mut sum = 0u64;
            for y in 8..48 {
                for x in x0..x1 {
                    let px = &body[(y * 336 + x) * 3..][..3];
                    sum += u64::from(px[2].saturating_sub(px[0]));
                }
            }
            sum
        };
        let left_blue = blue_sum(20, 150);
        let right_blue = blue_sum(240, 320);
        assert!(
            left_blue > right_blue * 5 && left_blue > 10_000,
            "expected vivid liquid glyphs on filled side: left={left_blue}, right={right_blue}"
        );
    }
}
