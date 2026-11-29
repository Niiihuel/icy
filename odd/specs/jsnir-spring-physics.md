# Spec JSNIR: transiciones con resorte físico

Estado: propuesta. Motor: `../Jurui` (`src/motion.rs`, `src/tree.rs`, `src/contract.rs`, SDK TS). Resuelve la limitación 16 de `ARCHITECTURE.md`.

## Problema

`Easing::Spring` es una curva muestreada de 560 ms (`SPRING` en `motion.rs`). Las transiciones tienen duración fija y, cuando el objetivo cambia a mitad de camino, la nueva animación arranca desde el valor en pantalla **con velocidad cero**. Por eso una animación interrumpida (cambiar de workspace dos veces rápido, abrir y cerrar un modal) frena en seco y vuelve a arrancar. Los compositores tipo niri, y apps como Pexer, usan resortes físicos que conservan la velocidad.

## API pública (genérica, estilo GPUI/Framer Motion)

TS, dentro de `transitions` de un `paint`:

```ts
{ property: "x", spring: { stiffness: 800, damping: 56, mass: 1, velocity: 0 } }
```

- `stiffness` (> 0), `damping` (≥ 0), `mass` (> 0, por defecto 1).
- `velocity` (por defecto 0): velocidad inicial en unidades de la propiedad por segundo, **solo** cuando la animación arranca desde el reposo (entrada de un nodo, `starting`, `exiting`). Al cambiar de objetivo en vuelo se usa la velocidad real.
- Cuando hay `spring`, se ignoran `duration`, `easing` y `bezier`. `delay` sigue aplicando.
- `restDelta` opcional (por defecto 0.01 en unidades de la propiedad, 0.5 en canales de color 0–255): por debajo de ese desplazamiento y de esa velocidad, el valor salta al objetivo y la animación termina.

Contrato binario: `Transition` gana `spring: Option<[f32; 5]>` (`stiffness, damping, mass, velocity, restDelta`), codificado igual que `bezier`. `Easing` no cambia, así que no rompe código existente.

### Equivalencia con GPUI (Zed 1.0)

La semántica es la de `AnimationExt::with_spring` / `SpringAnimation` de GPUI, llevada al modelo declarativo de JSNIR:

| GPUI | JSNIR |
|---|---|
| `SpringAnimation { config, target, .. }` | `transitions: [{ property, spring: { stiffness, damping, mass } }]`; el objetivo es el valor actual de la propiedad en `paint` |
| "The element ID preserves position and velocity across target changes" | El canal `(id, property)` de `Motion` conserva valor y velocidad al cambiar de objetivo |
| "A newly mounted spring starts at its target unless configured with `SpringAnimation::from`" | Un nodo nuevo no anima, salvo que declare `starting` (el `from`); `spring.velocity` es la velocidad inicial de ese arranque |
| `App::reduce_motion` | `reduced` de `Motion` |

Al mantener la misma semántica, los valores de rigidez y amortiguación que usa Zed se pueden copiar tal cual.

## Semántica

1. **Solución analítica, no integración por frame.** Con desplazamiento inicial `x0 = from - to` y velocidad `v0`, `x(t)` es la forma cerrada del oscilador amortiguado: subamortiguado, críticamente amortiguado y sobreamortiguado. Así el resultado no depende de los fps, como el `Spring` de niri. La velocidad `v(t)` es la derivada analítica.
2. **Cambio de objetivo:** `Motion::set` (el camino que hoy arranca "desde lo que está en pantalla") toma `from = value_at(now)` y `v0 = velocity_at(now)` de la animación en curso, y arranca un segmento nuevo con `start = now`. Es el requisito central.
3. **Por carril:** `Value::Color` y `Value::Quad` integran cada uno de sus 4 carriles por separado (cada uno con su `x0` y `v0`). El color se recorta a 0–255 a la salida, como en `mix`.
4. **Fin:** `Animation::at` devuelve `None` cuando, en todos los carriles, `|x| < restDelta` y `|v| < restDelta`. Agregar un tope de seguridad de 10 s.
5. **`progress()`:** para un resorte devuelve `1 - |x(t)| / |x0|` (puede pasar de 1 con rebote), igual que hoy devuelve el valor suavizado sin recortar.
6. **Movimiento reducido:** con `reduced`, salta directo al objetivo.
7. **Capturas (`frozen`):** se evalúa `x(frozen)` igual que con las curvas.

## Fuera de alcance (posible seguimiento)

- Pasar la velocidad de un gesto al soltarlo (por ejemplo, un `paint.velocity` o un `host.set_velocity(id, prop, v)`), para que un swipe que se suelta siga con su inercia. La API de arriba ya deja lugar: es la misma `v0`.

## Tests (en `motion.rs`)

- La forma cerrada coincide con una integración de Euler de paso fino (≤ 0,1 ms), con error < 1e-3, en los tres regímenes.
- Cambio de objetivo a mitad de camino: la velocidad justo después del cambio es igual a la de justo antes (continuidad C¹).
- Con `damping` crítico (`2·√(k·m)`) no hay rebote: `x(t)` nunca cambia de signo.
- `velocity` inicial solo se usa al arrancar desde el reposo, no al cambiar de objetivo.
- Termina (`at` → `None`) por debajo de `restDelta`. `animating()` pasa a `false`.
- Color: los carriles se mantienen en 0–255 aunque haya rebote.
- Una transición sin `spring` se comporta exactamente igual que antes (regresión).

## Uso previsto en icy

`niriMotion` en `app/theme.ts` pasa de `cubic-bezier` a resortes. Valores de referencia medidos en el video de Pexer: opacidad 420/28 con `velocity` +2, escala 380/26 con −2,6. niri usa rigidez 800–1000, críticamente amortiguado. Se ajusta a ojo en icy una vez que el motor lo soporte.
