# Canvas and modal motion
Branch: `feat/canvas-modal-motion`. Delivery: `ask-on-risk`; separate local review units, forecast >400 authored changed lines.
Checks: visual artboard interactions; native focused tests and `cargo test --workspace --locked` where applicable (CEF required).

## Specs

- S1 — `el sistema del canva` → `Lienzo dentro de icy`. In the selected question: `un panel de icy con zoom, desplazamiento y guardado por workspace.`
- S2 — `Notas, archivos y sesiones`. Selected option: `Además de notas y conexiones, sumar nodos que abran archivos o te lleven a sesiones existentes.`
- S3 — `el dise;o nuevo para todos los modales y opciones`. Verify coverage against the current dialog, palette, settings, and menu inventory; preserve each surface's existing actions.
- S4 — `las animaciones asi`, with original focus `principalmente las animaciones del estilo neovim parece en el editor y en el modal de ese programa que esta en este video https://www.threads.com/@emiliano.fz/post/DgLyouqCmoe`. Verify visible interaction against the reference and distinguish any engine limitation from implemented behavior.

## Tasks

- T1 · S1, S3–S4 · worker · done · Synced existing icy design tokens and component rules; commit `116f98d` (571 lines, first slice).
- T2 · S1–S4 · worker/design handoff · done · Prototyped three directions; Canvas First selected; commit pending.
- T3 · S3–S4 · implementation · pending · Introduce the shared overlay design and motion with the workspace selector as the first migrated surface; commit pending.
- T4 · S3–S4 · implementation · pending · Migrate remaining dialogs, popovers, and options by coherent surface; commit pending.
- T5 · S1 · implementation · pending · Reveal the canvas as a tiled pane and verify its camera and input; commit pending.
- T6 · S1–S2 · implementation · pending · Add notes, connections, and workspace-specific persistence with round-trip coverage; commit pending.
- T7 · S2 · implementation · pending · Add linked file and existing-session nodes; commit pending.
- T8 · S4 · implementation · pending · Verify the editor caret rendering seam and implement elastic motion where the pinned engine supports it; commit pending.

## Log

- L1 — `perfecto cuando este instalado continua y vamos a implementar el sistema del canva, el dise;o nuevo para todos los modales y opciones y las animaciones asi.`
- L2 — Selected `Lienzo dentro de icy`, then `Notas, archivos y sesiones`.
- L3 — `rea doctor` accepted the portable Ghidra 12.2 and Java 25 setup; the initial Pexer import timed out at 330 s. A new invocation is running with the provider-recommended larger startup budget. The observed video and static symbol evidence already identify the workspace switcher and the independent cursor-corner updates. No vendor code or assets will be used in icy.
- L4 — `app/theme.ts` and `DESIGN.md` are the current design sources despite canvas discovery reporting none. Settings is a route, not a dialog. Palette, updater dialogs, image viewer, and anchored popovers have distinct focus and dismissal contracts. The app renders the terminal caret; native JSNIR draws the editor caret and `app/editor.tsx` reports no caret geometry. Preserve the pinned engine and verify engine support rather than substituting terminal motion for editor motion.
- L5 — T1: worker structural checks (15), Chromium screenshots at 1440×900 and 420×900, and staged whitespace check passed. `116f98d` is the first local slice; native assessment of that slice returned `medium`, `under_budget`, and `reviewDue: false`. No source behavior changed; no behavior RED/GREEN applies.
- L6 — REA decompiled the exact Pexer Linux ELF (`1fd299f69d89…`) with Ghidra 12.2. Cursor `ev_c5b9274f7fd9…`: each corner has a critically damped update with angular rate `4 / duration`; independently snap if both axis errors are below `0.01`, or frame delta reaches the duration. Workspace picker `ev_226425a9e52c…` and `ev_57eb15aafee8…`: opacity 0→1 with initial velocity +2, scale 1.22→1 with initial velocity −2.6, then opacity targets 0 and scale targets 1.15 on close. ELF constants confirm stiffness/damping pairs 420/28 (opacity), 380/26 (scale) and 450/26 (wheel angle); the update caps frame delta at 50 ms and uses four substeps. `spg_render` evidence `ev_b2ffe82299bf…` ties the picker state to the visible glass surface. A prototype can approximate this motion without copying vendor source or assets.
- L7 — `design/canvas-modal-motion/` has `01-canvas-first.html`, `02-dense-dock.html`, and `03-review-focus.html`. The worker verified DOM, tokens, sampled contrast, and Chromium interactions at 1280×800 and 360×720 (two test-harness assumptions were corrected before the successful run). The user selected `Canvas First (recomendada)`; Gentle Design handed off `01-canvas-first.html`, so the other two remain alternatives. This is a prototype, not production evidence.
