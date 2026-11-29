# Spec JSNIR: imágenes dinámicas (video, navegador, lienzos)

Estado: propuesta. Motor: `../Jurui` (`src/host.rs` `set_image`, `backends/gpu/src/view.rs` `View::image`, `backends/gpu/src/renderer.rs` `rgba_image`).

## Problema

`Host::set_image` está pensado para imágenes estáticas. Cada llamada crea una generación nueva, y en el siguiente frame el backend GPU:

1. **crea una textura nueva** (`device.create_texture`) y un bind group nuevo,
2. sube **la imagen completa** con `write_texture`,
3. libera la anterior cuando deja de usarse.

Además, solo acepta **RGBA8**. Para una fuente que cambia en cada frame, como el navegador CEF de icy (60–240 fps, hasta pantalla completa: 2880×1800 son 20 MB por frame), eso significa:

- una reserva de memoria GPU por frame;
- una subida completa aunque haya cambiado solo el caret de un campo;
- en la app, una conversión BGRA→RGBA en CPU y dos copias completas del buffer (`browser.rs`: `on_paint`, `compose_frame` y `set_image(Vec)`).

Otros proyectos (opencode-rune con CEF 156) mandan BGRA tal cual y dejan que la GPU lo lea, o importan la textura compartida de CEF.

## API pública (genérica: sirve para video, cámaras, emuladores y lienzos de píxeles)

```rust
pub enum PixelFormat { Rgba8, Bgra8 }

impl Host {
    /// Creates or resizes a dynamic image: one GPU texture kept for the source's lifetime.
    /// A `Node::Image` with this `source` draws it like any image.
    pub fn create_dynamic_image(&mut self, source: String, size: [u32; 2], format: PixelFormat);

    /// Copies `pixels` (tightly packed, `rect` sized, in the image's format) into `rect` of the
    /// image. Several calls before a frame are all applied in order. Out-of-bounds rects are an error.
    pub fn update_dynamic_image(&mut self, source: &str, rect: [u32; 4], pixels: &[u8]);

    pub fn remove_image(&mut self, source: &str);
}
```

- `set_image` no cambia: sigue sirviendo para imágenes estáticas.
- `Bgra8` se resuelve en la GPU: la textura se crea como `Bgra8Unorm`, o como `Rgba8Unorm` con un swizzle en el shader, lo que sea portable en wgpu. **Nunca** se convierte en la CPU.
- El host guarda las actualizaciones pendientes como una lista de `(rect, bytes)`. Si la suma de áreas supera la del frame completo, las une en una sola. El backend las aplica con `write_texture` sobre la textura existente, sin recrearla. Un cambio de tamaño sí recrea la textura.
- El frame que hace la app no espera a la GPU: `write_texture` encola la copia.
- Invalida la escena (spec `jsnir-frame-scheduling.md`) para que el backend pida un frame.

## Futuro (fuera de alcance)

- Importar una textura compartida de la GPU (dmabuf en Linux, recurso compartido de D3D11 en Windows, IOSurface en macOS) mediante `create_external_image(source, handle)`. Es lo que hace opencode-rune con `on_accelerated_paint` en X11, y elimina toda copia por la CPU. Requiere APIs nativas de wgpu (`wgpu-hal`) por backend.

## Tests

- Host: después de `create_dynamic_image` y dos `update_dynamic_image`, el frame incluye un `Item::Image` con la misma identidad de textura y las dos regiones pendientes en orden.
- Host: una región fuera de los límites devuelve error y no se aplica.
- GPU (con el adaptador de test que ya usa `renderer.rs`): actualizar una región de 2×2 en una imagen de 8×8 conserva los píxeles de fuera de la región, y la textura es la misma (no se recrea).
- GPU: una imagen `Bgra8` con un píxel `[0, 0, 255, 255]` se lee como rojo.
- Cambiar el tamaño recrea la textura y descarta las actualizaciones viejas.

## Uso previsto en icy

`browser.rs` crea una imagen dinámica `Bgra8` por vista. En `on_paint`, pasa los `dirty_rects` de CEF directamente a `update_dynamic_image`, sin buffer de vista, sin conversión y sin clonar. Los popups (selects) se suben a la misma imagen en su rectángulo.
