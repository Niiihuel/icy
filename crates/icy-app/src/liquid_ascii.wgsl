// Liquid ASCII progress shader inspired by React Bits Liquid Ascii.
// Combines a smooth curved liquid meniscus wash with domain-warped fluid turbulence,
// surging wave crests, detached spray droplets, and pointer ripples quantized onto a
// Geist Mono ASCII density ramp (`updater:ascii-atlas`).
//
// Uniform contract:
//   params0 = (progress [0..1], cell_height_logical, wave_amp [0..1], glyph_count)
//   color0  = track background (straight RGBA)
//   color1  = empty track glyph tint (straight RGBA)
//   color2  = liquid body accent (straight RGBA)
//   color3  = liquid crest / highlight accent (straight RGBA)

fn over_premul(src_rgb: vec3f, src_a: f32, dst: vec4f) -> vec4f {
    let a = clamp(src_a, 0.0, 1.0);
    return vec4f(src_rgb * a, a) + dst * (1.0 - a);
}

// Asymmetric trochoidal wave: sharper crests and broader troughs like real water.
fn trochoid(phase: f32) -> f32 {
    return sin(phase) + 0.34 * sin(phase * 2.0 - 0.55) + 0.12 * sin(phase * 3.0 - 1.1);
}

// Sloshing meniscus offset along the advancing fill front for a given vertical coordinate `y` [0..1].
fn meniscus_offset(x: f32, y: f32, progress: f32, t: f32, wave_amp: f32) -> f32 {
    // Taper gently at the very start/end so 0% stays empty and 100% fills cleanly.
    let start_taper = smoothstep(0.0, 0.05, progress);
    let end_taper = smoothstep(1.0, 0.96, progress);
    let envelope = start_taper * (0.28 + 0.72 * end_taper);

    // Gravity slant: bottom of the stream leads slightly as fluid rushes left -> right.
    let slant = (y - 0.5) * 0.036 * envelope;

    // Multi-harmonic sloshing waves traveling up/down the front.
    let slosh = (
        trochoid(y * 6.2 + t * 4.6) * 0.028
        + trochoid(-y * 10.5 + t * 3.4 + progress * 6.0) * 0.017
        + sin((y * 3.2 + x * 1.4) * 9.0 - t * 6.2) * 0.010
    ) * envelope;

    // Wall backsplash: as progress nears 100%, a reflected ripple surges back from the right wall.
    let wall_hit = smoothstep(0.76, 0.98, progress) * end_taper;
    let bounce = sin(y * 12.5 - t * 8.4) * 0.022 * wall_hit;

    return (slant + slosh + bounce) * wave_amp;
}

// Domain-warped fluid density turbulence in [0..1] flowing left -> right toward the meniscus.
fn fluid_turbulence(x: f32, y: f32, progress: f32, t: f32) -> f32 {
    let flow = t * 3.4 + progress * 4.5;
    // First curl-like warp pass.
    let wx = x * 12.5 - flow + sin(y * 6.8 + t * 2.3) * 0.85;
    let wy = y * 5.2 + cos(x * 10.0 - flow * 0.85) * 0.75;
    // Second swirl pass + counter-current from the right wall near completion.
    let wall_swirl = smoothstep(0.72, 1.0, progress) * sin(x * 20.0 + t * 6.5) * 0.22;
    let swirl = sin(wx + sin(wy * 1.9 - t * 2.7)) * 0.42
        + cos(wx * 1.65 - wy * 1.8 + t * 3.1) * 0.34
        + sin((wx + wy) * 2.3 - t * 4.8) * 0.24
        + wall_swirl;
    return clamp(0.5 + 0.5 * swirl, 0.0, 1.0);
}

fn shader_main(in: ShaderInput) -> vec4f {
    let progress = clamp(u.params0.x, 0.0, 1.0);
    let cell_h = max(u.params0.y, 4.0);
    let wave_amp = clamp(u.params0.z, 0.0, 1.0);
    let glyph_count = max(u.params0.w, 2.0);
    let t = u.time;
    let safe_size = max(u.size, vec2f(1.0));

    // Pixel-smooth normalized coordinates for the underlying fluid wash and specular crest.
    let px_uv = in.pos / safe_size;
    var px_splash = 0.0;
    if u.pointer.w > 0.5 {
        let pd = (in.pos - u.pointer.xy) / max(u.size.y, 12.0);
        let pd2 = dot(pd, pd);
        let p_wave = 0.55 + 0.45 * sin(sqrt(pd2) * 8.5 - t * 10.0);
        px_splash = exp(-pd2 * 1.35) * p_wave * (0.45 + 0.55 * wave_amp);
    }
    let px_front = progress + meniscus_offset(px_uv.x, px_uv.y, progress, t, wave_amp) + px_splash * 0.042;
    let px_dist = px_front - px_uv.x;

    // Base track surface.
    var out = vec4f(u.color0.rgb * u.color0.a, u.color0.a);

    // Smooth curved liquid body wash + bright specular meniscus ribbon.
    let px_turb = fluid_turbulence(px_uv.x, px_uv.y, progress, t);
    let fill_mask = smoothstep(-0.018, 0.038, px_dist);
    let crest_ribbon = exp(-pow(px_dist / 0.055, 2.0)) * (0.3 + 0.7 * wave_amp) * smoothstep(0.0, 0.03, progress);
    let wash_alpha = fill_mask * (0.10 + 0.09 * mix(0.5, px_turb, wave_amp) + 0.22 * crest_ribbon + 0.12 * px_splash);
    let wash_rgb = mix(u.color2.rgb, u.color3.rgb, clamp(crest_ribbon * 1.15 + px_splash * 0.65, 0.0, 1.0));
    out = over_premul(wash_rgb, wash_alpha * u.color2.a, out);

    // Inset the ASCII glyph grid slightly from the hairline border while keeping the liquid wash edge-to-edge.
    let inset = vec2f(min(3.0, u.size.x * 0.08), min(2.0, u.size.y * 0.12));
    let inner_size = max(u.size - inset * 2.0, vec2f(1.0));
    let local_pos = in.pos - inset;
    let in_grid = all(local_pos >= vec2f(0.0)) && all(local_pos <= inner_size);

    // Snap grid cleanly to the inner height so rows sit symmetrically with breathing room.
    let rows = max(1.0, floor(inner_size.y / cell_h + 0.5));
    let actual_h = inner_size.y / rows;
    let actual_w = actual_h * 0.66;
    let cols = max(1.0, floor(inner_size.x / actual_w + 0.5));
    let cell_size = vec2f(inner_size.x / cols, actual_h);

    let clamped_pos = clamp(local_pos, vec2f(0.0), inner_size - vec2f(0.001));
    let cell_idx = floor(clamped_pos / cell_size);
    let cell_uv = fract(clamped_pos / cell_size);
    let cell_center_px = inset + (cell_idx + 0.5) * cell_size;
    let cell_uv_norm = cell_center_px / safe_size;
    let x = cell_uv_norm.x;
    let y = cell_uv_norm.y;

    // Interactive cursor displacement & ripple per ASCII cell.
    var cursor_splash = 0.0;
    if u.pointer.w > 0.5 {
        let delta = (cell_center_px - u.pointer.xy) / max(u.size.y, 12.0);
        let dist2 = dot(delta, delta);
        let ripple = 0.55 + 0.45 * sin(sqrt(dist2) * 8.5 - t * 10.0);
        cursor_splash = exp(-dist2 * 1.35) * ripple * (0.45 + 0.55 * wave_amp);
    }

    let front = progress + meniscus_offset(x, y, progress, t, wave_amp) + cursor_splash * 0.042;
    let dist_in = front - x;
    let cell_turb = fluid_turbulence(x, y, progress, t);
    let calm_turb = mix(0.66, cell_turb, wave_amp);
    let crest_glow = exp(-pow(dist_in / 0.075, 2.0)) * (0.3 + 0.7 * wave_amp) * smoothstep(0.0, 0.03, progress);

    // Fluid density inside the liquid body: deep liquid eddies -> medium ripples -> frothy foam at the front.
    let inside_depth = smoothstep(-0.04, 0.17, dist_in);
    var liquid_density = inside_depth * clamp(0.32 + 0.62 * calm_turb + 0.34 * crest_glow + 0.38 * cursor_splash, 0.0, 1.0);

    // Detached spray droplets leaping slightly ahead of active wave peaks (`~ - : ·`).
    var spray = 0.0;
    if wave_amp > 0.01 && progress > 0.04 && progress < 0.98 && dist_in < 0.01 && dist_in > -0.11 {
        let spray_wave = sin(x * 38.0 - t * 9.5 + sin(y * 19.0 + t * 5.2) * 2.2)
            * cos(y * 23.0 - t * 7.1 + x * 14.0);
        let falloff = smoothstep(-0.11, -0.005, dist_in);
        spray = smoothstep(0.36, 0.85, spray_wave) * falloff * wave_amp;
    }

    // Empty track shows a calm faint dot grid (glyph index 1 = `·`); liquid spans indices 1..N-1.
    var glyph_idx = 1.0;
    var glyph_rgb = u.color1.rgb;
    var glyph_opacity = u.color1.a;

    if liquid_density > 0.04 {
        let max_idx = glyph_count - 1.0;
        glyph_idx = clamp(floor(1.0 + liquid_density * (max_idx - 0.001)), 1.0, max_idx);
        let highlight = clamp(crest_glow * 1.05 + cursor_splash * 0.8 + max(0.0, calm_turb - 0.52) * 0.95, 0.0, 1.0);
        glyph_rgb = mix(u.color2.rgb, u.color3.rgb, highlight);
        glyph_opacity = u.color2.a * (0.42 + 0.58 * smoothstep(0.04, 0.28, liquid_density));
    } else if spray > 0.08 {
        // Sparkling spray characters (`·`, `:`, `-`, `~`) ahead of the wave crest.
        glyph_idx = clamp(floor(1.0 + spray * 3.8), 1.0, 4.0);
        glyph_rgb = u.color3.rgb;
        glyph_opacity = u.color3.a * (0.35 + 0.55 * spray);
    }

    // Sample the crisp Geist Mono character from the horizontal atlas strip.
    let inset_uv = clamp((cell_uv - 0.5) * 1.04 + 0.5, vec2f(0.0), vec2f(1.0));
    let atlas_u = (glyph_idx + inset_uv.x) / glyph_count;
    let atlas_a = select(0.0, sample_tex(vec2f(atlas_u, inset_uv.y)).a, in_grid);

    out = over_premul(glyph_rgb, atlas_a * glyph_opacity, out);
    return out;
}
