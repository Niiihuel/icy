# Spec JSNIR: grilla de texto alimentada desde Rust con atlas de glifos

Estado: propuesta. Motor: `../Jurui` (`src/tree.rs`, `src/contract.rs`, `app/sdk.ts`, `src/host.rs`, `backends/gpu/src/{view.rs,renderer.rs,window.rs}`).

## Problema

Para mostrar una grilla de celdas que cambia rápido (una terminal, un visor de logs, un editor hexadecimal), la app tiene que:

1. serializar las filas y mandarlas a JS,
2. que JS cree o actualice un nodo `Text` con spans por fila,
3. que Taffy las mida,
4. que el backend GPU **rasterice la fila entera como un bitmap**: `View` guarda en caché por `TextKey` (texto, spans y tamaño), así que una fila que cambia en un carácter se vuelve a rasterizar completa.

Las terminales nativas (Alacritty, Ghostty, la terminal de Zed sobre GPUI) hacen otra cosa. Rasterizan **cada glifo una sola vez** en un atlas, y en cada frame solo emiten rectángulos: uno de fondo por cada tramo de celdas del mismo color y un quad del atlas, teñido, por cada carácter.

## API pública (genérica)

### TSX

```tsx
<TextGrid source="term:42" cellWidth={8.4} cellHeight={18} font={{ family: "JetBrains Mono", size: 14 }}
  style={{ grow: 1 }} paint={{ ... }} onPress={...} />
```

- Es un nodo con layout, paint, clip y eventos de puntero como un `Box`. No tiene hijos de texto.
- `cellWidth` y `cellHeight` los fija la app, en píxeles lógicos, porque es quien decide el tamaño de la PTY. El glifo se apoya en la línea base de la celda, como en `Text` con `lineHeight`.
- El contenido no viaja por JS: llega desde Rust bajo la clave `source`, igual que las imágenes.

### Rust

```rust
pub struct GridCell {
    pub text: CompactString,   // one grapheme; "" = empty cell
    pub fg: Rgba,
    pub bg: Option<Rgba>,      // None = transparent (the node's paint shows through)
    pub flags: CellFlags,      // BOLD | ITALIC | UNDERLINE | STRIKE | DIM | WIDE (occupies 2 cells) | WIDE_SPACER
    pub underline: Option<Rgba>,
}

impl Host {
    /// Sets the grid size; rows beyond it are dropped, new rows are empty.
    pub fn set_grid_size(&mut self, source: &str, cols: u16, rows: u16);
    /// Replaces whole rows. Only these rows are re-lowered on the next frame.
    pub fn set_grid_rows(&mut self, source: &str, rows: impl IntoIterator<Item = (u16, Vec<GridCell>)>);
}
```

- El `Pusher` del backend GPU expone lo mismo de forma thread-safe (`pusher.grid_rows(source, rows)`), con coalescencia por `(source, row)` como `push_keyed`. Así un hilo de la app (el puente PTY) puede actualizar sin pasar por JS y despertar el frame.
- Cada fila lleva una versión que el host incrementa al reemplazarla.

## Renderizado

1. El `Walker` emite un `Item::Grid { rect, clip, round_clip, zoom, stretch, opacity, cell: [w, h], font, grid: Arc<GridSnapshot> }`. `GridSnapshot` comparte las filas con `Arc`, sin copiarlas.
2. `View` (GPU) lo baja a primitivas que el renderer ya tiene:
   - **Fondos:** un `Draw` de relleno por cada tramo de celdas contiguas con el mismo `bg`.
   - **Glifos:** cada `(grafema, familia, peso, estilo, tamaño en píxeles)` se rasteriza **una vez** con cosmic-text como máscara alfa (RGBA si es emoji de color) y se guarda en el atlas persistente que ya usa el renderer. Cada celda es un `Draw` de imagen del atlas teñido con `fg`. `DIM` multiplica la opacidad.
   - **Subrayado y tachado:** rellenos de 1 px lógico.
   - Las filas bajadas se guardan en caché por `(versión de fila, escala)`. Un frame en el que no cambió nada reutiliza los `Draw` de todas las filas.
3. Debe seguir siendo **una sola draw call** en el caso denso (`gpu_bench`): todo pasa por el mismo pipeline instanciado y el mismo atlas.
4. Sin ligaduras: cada celda se moldea sola. Es lo correcto en una grilla de terminal.

## Fases de implementación

1. **Núcleo:** `TextGrid` en `tree.rs`, `contract.rs`, `sdk.ts` y `jsnir.d.ts` (regenerado), estado de grillas en `Host` (`set_grid_size`, `set_grid_rows`, versiones) y emisión de `Item::Grid` en el `Walker`. Tests headless: las filas reemplazadas incrementan la versión, el item respeta clip y zoom, y la ida y vuelta binaria del nodo nuevo da `json_after_mount == 0`.
2. **GPU:** bajada en `View` con caché de glifos en el atlas y caché por fila, más el `Pusher::grid_rows`. Tests con el adaptador de test: una celda con `bg` pinta su rectángulo, el mismo glifo en dos celdas se rasteriza una sola vez (contador de rasterizaciones), una fila sin cambios no se vuelve a bajar, y `gpu_bench` agrega un escenario de grilla de 200×60 que sigue en 1 draw call.

## Uso previsto en icy

El hilo puente (`run_bridge`) deja de mandar a JS los spans de las filas. Con los `TerminalRowCache` que ya tiene, llama a `pusher.grid_rows("term:<id>", filas cambiadas)`. JS sigue recibiendo solo lo liviano: cursor, `displayOffset`, imágenes y rangos de enlaces por fila (para el hover). `TerminalCellRuns` se reemplaza por `<TextGrid>`. El cursor con estela y las tarjetas de enlaces siguen en TSX, encima de la grilla.
