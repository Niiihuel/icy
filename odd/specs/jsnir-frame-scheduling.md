# Spec JSNIR: saber si hace falta un frame

Estado: propuesta. Motor: `../Jurui` (`src/host.rs`). Resuelve la limitación 17 de `ARCHITECTURE.md`.

## Problema

`Host::busy()` es verdadero mientras haya temporizadores pendientes, aunque falten segundos para que venzan (por ejemplo, el sondeo periódico del cursor del editor). El backend no tiene forma de saber:

1. si `poll()` aplicó algo que cambie la escena, ni
2. cuándo vence el próximo temporizador.

Por eso icy (`window.rs`, `about_to_wait`) vuelve a pedir un frame completo cada 4 ms mientras `busy()` sea verdadero. Con vsync eso dibuja a la frecuencia del monitor aunque no cambie nada: gasta CPU y GPU en reposo y compite con los frames que sí importan.

## API pública (estilo GPUI: `notify` → `refresh`, el backend duerme hasta el próximo evento)

```rust
impl Host {
    /// Applies due timers and pending batches, like today. Returns whether anything that
    /// affects the next frame changed: a batch was applied, layout or paint was invalidated,
    /// focus/hover/selection changed, or text input state changed.
    pub fn poll(&mut self) -> bool;

    /// Earliest moment the host needs `poll()` again without external input: the nearest timer,
    /// or the `wait_budget` deadline of an in-flight request. `None` = sleep until the next event.
    pub fn next_deadline(&self) -> Option<Instant>;
}
```

- `busy()` se mantiene por compatibilidad, pero queda documentado como "hay trabajo pendiente", no como "hay que dibujar".
- Los cambios que hace el propio host (hover, foco, scroll, caret del `TextInput`) también cuentan como cambio. Lo más simple es un contador `scene_version: u64` interno que todo invalidador incremente. `poll()` devuelve si cambió desde la última llamada.
- El parpadeo del caret de un `TextInput` debe exponer su próximo cambio en `next_deadline()` en lugar de forzar frames.
- Las animaciones siguen igual: `Frame.animating` ya le dice al backend que siga dibujando.

## Uso previsto en icy (`about_to_wait`)

```rust
let changed = self.host.poll();
if changed { self.request_redraw(); }
self.wake = [self.host.next_deadline(), blast_wake].into_iter().flatten().min();
```

Desaparece el `+ 4 ms` y en reposo no se dibuja ningún frame.

## Tests (en `host.rs`)

- Un temporizador a 500 ms: `next_deadline()` ≈ ahora + 500 ms. `poll()` antes de que venza devuelve `false`.
- Después de que vence y el callback cambia un nodo, `poll()` devuelve `true` una sola vez y luego `false`.
- Un temporizador cuyo callback no cambia nada: `poll()` devuelve `false`.
- Un evento de puntero que cambia el hover: el siguiente `poll()` devuelve `true`.
- Sin temporizadores ni pedidos en curso: `next_deadline()` es `None`.
