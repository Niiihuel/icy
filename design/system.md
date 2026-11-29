# Sistema visual de icy

Referencia del sistema existente, no una propuesta. Abre [la lámina autónoma](system.html) para comparar las muestras; usa [app/theme.ts](../app/theme.ts) para los valores nativos y [DESIGN.md](../DESIGN.md) para sus reglas de uso.

Alcance: paleta de interfaz, acentos, escalas y componentes base. No sustituye los temas personalizados ni cataloga sintaxis, diffs, gráficos o cada pantalla. Cuando la referencia CSS histórica difiere del valor nativo (p. ej. `highlight` claro, `tabbar` o la sombra `modal`), aquí se muestra el valor de `app/theme.ts`.

## Colores de interfaz

Los valores CSS conservan los ocho dígitos de `0xRRGGBBAA`, incluido el alfa. Los alias se muestran donde están documentados en [DESIGN.md](../DESIGN.md).

| Token | Oscuro (predeterminado) | Claro | Uso | Fuente |
| --- | --- | --- | --- | --- |
| `--ac-app-bg` / `appBg` | `#0a0a0aff` | `#ffffffff` | Fondo principal | [app/theme.ts](../app/theme.ts) |
| `--ac-panel-bg` / `panelBg` | `#171717ff` | `#f4f4f5ff` | Panel secundario | [app/theme.ts](../app/theme.ts) |
| `--ac-card-bg` / `cardBg` | `#171717ff` | `#ffffffff` | Tarjeta o superficie flotante | [app/theme.ts](../app/theme.ts) |
| `--ac-kbd-bg` / `kbdBg` | `#262626ff` | `#e5e7ebff` | Teclas y chips | [app/theme.ts](../app/theme.ts) |
| `--ac-text-primary` / `textPrimary` | `#fafafaff` | `#09090bff` | Texto principal | [app/theme.ts](../app/theme.ts) |
| `--ac-text-secondary` / `textSecondary` | `#a3a3a3ff` | `#52525bff` | Texto de apoyo | [app/theme.ts](../app/theme.ts) |
| `--ac-text-muted` / `textMuted` | `#8a8a8aff` | `#71717aff` | Metadatos | [app/theme.ts](../app/theme.ts) |
| `--ac-text-subtle` / `textSubtle` | `#e5e5e5ff` | `#3f3f46ff` | Énfasis de apoyo | [app/theme.ts](../app/theme.ts) |
| `--ac-border` / `border` | `#ffffff1a` | `#0000001a` | Borde fino y divisor | [app/theme.ts](../app/theme.ts) |
| `--ac-sidebar-bg` / `sidebarBg` | `#0f0f10ff` | `#fafafaff` | Fondo exterior y lateral | [app/theme.ts](../app/theme.ts) |
| `--ac-sidebar-active` / `sidebarActive` | `#1f1f22ff` | `#f0f0f1ff` | Fila activa del lateral | [app/theme.ts](../app/theme.ts) |
| `--ac-send-idle` / `sendIdle` | `#3f3f46ff` | `#8e8e93ff` | Envío inactivo | [app/theme.ts](../app/theme.ts) |
| `--ac-highlight` / `highlight` | `#3b82f6ff` | `#2563ebff` | Selección y foco | [app/theme.ts](../app/theme.ts) |
| `--destructive` / `destructive` | `#f87171ff` | `#ef4444ff` | Acción destructiva | [app/theme.ts](../app/theme.ts) |
| `--ring` / `ring` | `#52525bff` | `#a1a1aaff` | Anillo neutro | [app/theme.ts](../app/theme.ts) |
| `statusOnline` | `#4ade80ff` | `#16a34aff` | Estado activo | [app/theme.ts](../app/theme.ts) |
| `statusIdle` | `#71717aff` | `#71717aff` | Estado inactivo | [app/theme.ts](../app/theme.ts) |
| `backdrop` | `#00000099` | `#09090b66` | Velo modal | [app/theme.ts](../app/theme.ts) |
| `warningBg` | `#f59e0b1f` | `#f59e0b22` | Fondo de aviso | [app/theme.ts](../app/theme.ts) |
| `warningText` | `#fbbf24ff` | `#b45309ff` | Texto de aviso | [app/theme.ts](../app/theme.ts) |
| `successBg` | `#22c55e24` | `#16a34a1f` | Fondo de éxito | [app/theme.ts](../app/theme.ts) |
| `successText` | `#4ade80ff` | `#15803dff` | Texto de éxito | [app/theme.ts](../app/theme.ts) |
| `tooltipBg` | `#fafafaff` | `#09090bff` | Fondo invertido del tooltip | [app/theme.ts](../app/theme.ts) |
| `tooltipFg` | `#0a0a0aff` | `#fafafaff` | Texto del tooltip | [app/theme.ts](../app/theme.ts) |
| `tooltipMuted` | `#737373ff` | `#a1a1aaff` | Detalle del tooltip | [app/theme.ts](../app/theme.ts) |
| `tooltipKbdBg` | `#00000014` | `#ffffff29` | Tecla del tooltip | [app/theme.ts](../app/theme.ts) |

## Acentos

Los cinco roles son relleno, texto sobre el relleno, texto acentuado, fondo tenue y anillo de foco, respectivamente. Neutro es el predeterminado. Los valores con alfa son muestras, no garantías de contraste para texto.

### Modo oscuro

| Acento | `--ac-brand` | `--ac-brand-fg` | `--ac-brand-text` | `--ac-brand-soft` | `--ring` | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| `neutral` | `#fafafaff` | `#0a0a0aff` | `#fafafaff` | `#ffffff14` | `#52525bff` | [app/theme.ts](../app/theme.ts) |
| `blue` | `#3b82f6ff` | `#ffffffff` | `#60a5faff` | `#3b82f633` | `#3b82f68c` | [app/theme.ts](../app/theme.ts) |
| `violet` | `#8b5cf6ff` | `#ffffffff` | `#a78bfaff` | `#8b5cf633` | `#8b5cf68c` | [app/theme.ts](../app/theme.ts) |
| `rose` | `#f43f5eff` | `#ffffffff` | `#fb7185ff` | `#f43f5e33` | `#f43f5e8c` | [app/theme.ts](../app/theme.ts) |
| `orange` | `#f97316ff` | `#ffffffff` | `#fb923cff` | `#f9731633` | `#f973168c` | [app/theme.ts](../app/theme.ts) |
| `green` | `#16a34aff` | `#ffffffff` | `#4ade80ff` | `#16a34a33` | `#16a34a8c` | [app/theme.ts](../app/theme.ts) |
| `teal` | `#14b8a6ff` | `#ffffffff` | `#2dd4bfff` | `#14b8a633` | `#14b8a68c` | [app/theme.ts](../app/theme.ts) |

### Modo claro

| Acento | `--ac-brand` | `--ac-brand-fg` | `--ac-brand-text` | `--ac-brand-soft` | `--ring` | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| `neutral` | `#09090bff` | `#ffffffff` | `#09090bff` | `#0000000f` | `#a1a1aaff` | [app/theme.ts](../app/theme.ts) |
| `blue` | `#2563ebff` | `#ffffffff` | `#1d4ed8ff` | `#2563eb1f` | `#2563eb8c` | [app/theme.ts](../app/theme.ts) |
| `violet` | `#7c3aedff` | `#ffffffff` | `#6d28d9ff` | `#7c3aed1f` | `#7c3aed8c` | [app/theme.ts](../app/theme.ts) |
| `rose` | `#e11d48ff` | `#ffffffff` | `#be123cff` | `#e11d481f` | `#e11d488c` | [app/theme.ts](../app/theme.ts) |
| `orange` | `#ea580cff` | `#ffffffff` | `#c2410cff` | `#ea580c1f` | `#ea580c8c` | [app/theme.ts](../app/theme.ts) |
| `green` | `#16a34aff` | `#ffffffff` | `#15803dff` | `#16a34a1f` | `#16a34a8c` | [app/theme.ts](../app/theme.ts) |
| `teal` | `#0d9488ff` | `#ffffffff` | `#0f766eff` | `#0d94881f` | `#0d94888c` | [app/theme.ts](../app/theme.ts) |

## Familias y pesos

Inter para la interfaz; Geist Mono para terminal, código, rutas y teclas. En la lámina sin fuentes externas, el navegador usa familias genéricas del sistema si no están instaladas. En JSNIR el énfasis se limita a `500`, el peso embebido; ver [DESIGN.md](../DESIGN.md).

| Token | Valor | Fuente |
| --- | --- | --- |
| `sans` | `Inter` | [app/theme.ts](../app/theme.ts) |
| `mono` | `Geist Mono` | [app/theme.ts](../app/theme.ts) |
| `light` | `300` | [app/theme.ts](../app/theme.ts) |
| `normal` | `400` | [app/theme.ts](../app/theme.ts) |
| `medium` | `500` | [app/theme.ts](../app/theme.ts) |
| `semibold` | `500` | [app/theme.ts](../app/theme.ts) |
| `bold` | `500` | [app/theme.ts](../app/theme.ts) |

## Escala tipográfica

| Token | Valor | Fuente |
| --- | --- | --- |
| `micro` | `10px` | [app/theme.ts](../app/theme.ts) |
| `tiny` | `11px` | [app/theme.ts](../app/theme.ts) |
| `caption` | `12px` | [app/theme.ts](../app/theme.ts) |
| `label` | `13px` | [app/theme.ts](../app/theme.ts) |
| `body` | `14px` | [app/theme.ts](../app/theme.ts) |
| `subtitle` | `15px` | [app/theme.ts](../app/theme.ts) |
| `title` | `16px` | [app/theme.ts](../app/theme.ts) |
| `headingSm` | `18px` | [app/theme.ts](../app/theme.ts) |
| `heading` | `20px` | [app/theme.ts](../app/theme.ts) |
| `metric` | `24px` | [app/theme.ts](../app/theme.ts) |
| `displaySm` | `26px` | [app/theme.ts](../app/theme.ts) |
| `display` | `30px` | [app/theme.ts](../app/theme.ts) |

## Espaciado y geometría

| Token | Valor | Fuente |
| --- | --- | --- |
| `unit` | `4px` | [app/theme.ts](../app/theme.ts) |
| `compactUnit` | `3.36px` | [app/theme.ts](../app/theme.ts) |
| `hairline` | `0.5px` | [app/theme.ts](../app/theme.ts) |
| `control` | `28px` | [app/theme.ts](../app/theme.ts) |
| `button` | `30px` | [app/theme.ts](../app/theme.ts) |
| `controlLg` | `32px` | [app/theme.ts](../app/theme.ts) |
| `toolbar` | `44px` | [app/theme.ts](../app/theme.ts) |
| `tabbar` | `44px` | [app/theme.ts](../app/theme.ts) |
| `workspaceFrame` | `8px` | [app/theme.ts](../app/theme.ts) |
| `sidebarMenuWidth` | `180px` | [app/theme.ts](../app/theme.ts) |
| `sidebarWidth` | `224px` | [app/theme.ts](../app/theme.ts) |
| `sidebarRail` | `52px` | [app/theme.ts](../app/theme.ts) |
| `railButton` | `36px` | [app/theme.ts](../app/theme.ts) |
| `menuItem` | `32px` | [app/theme.ts](../app/theme.ts) |
| `menuWidth` | `232px` | [app/theme.ts](../app/theme.ts) |
| `panelWidth` | `300px` | [app/theme.ts](../app/theme.ts) |
| `codePanelMin` | `520px` | [app/theme.ts](../app/theme.ts) |
| `headerHeight` | `44px` | [app/theme.ts](../app/theme.ts) |
| `paneGap` | `16px` | [app/theme.ts](../app/theme.ts) |

## Radios

| Token | Valor | Fuente |
| --- | --- | --- |
| `xs` | `2px` | [app/theme.ts](../app/theme.ts) |
| `sm` | `4px` | [app/theme.ts](../app/theme.ts) |
| `chip` | `4px` | [app/theme.ts](../app/theme.ts) |
| `md` | `6px` | [app/theme.ts](../app/theme.ts) |
| `lg` | `8px` | [app/theme.ts](../app/theme.ts) |
| `popover` | `10px` | [app/theme.ts](../app/theme.ts) |
| `base` | `10px` | [app/theme.ts](../app/theme.ts) |
| `xl` | `12px` | [app/theme.ts](../app/theme.ts) |
| `panel` | `12px` | [app/theme.ts](../app/theme.ts) |
| `xxl` | `16px` | [app/theme.ts](../app/theme.ts) |

## Sombras

Equivalentes CSS de los parámetros JSNIR: desplazamiento horizontal cero, desplazamiento vertical, desenfoque, expansión y color.

| Token | Valor | Fuente |
| --- | --- | --- |
| `dropSm` | `0 1px 2px 0 #00000026` | [app/theme.ts](../app/theme.ts) |
| `panel` | `0 1px 2px 0 #0000000d` | [app/theme.ts](../app/theme.ts) |
| `card` | `0 2px 6px -2px #00000014` | [app/theme.ts](../app/theme.ts) |
| `popover` | `0 8px 24px -8px #00000038` | [app/theme.ts](../app/theme.ts) |
| `menu` | `0 20px 25px -5px #00000033` | [app/theme.ts](../app/theme.ts) |
| `menuTight` | `0 8px 10px -6px #0000001a` | [app/theme.ts](../app/theme.ts) |
| `modal` | `0 24px 50px -12px #0000005c` | [app/theme.ts](../app/theme.ts) |
| `searchModal` | `0 32px 100px -24px #00000059` | [app/theme.ts](../app/theme.ts) |
| `dragGhost` | `0 10px 28px -6px #00000038` | [app/theme.ts](../app/theme.ts) |

## Movimiento

| Token | Valor | Fuente |
| --- | --- | --- |
| `fast` | `150ms` | [app/theme.ts](../app/theme.ts) |
| `base` | `200ms` | [app/theme.ts](../app/theme.ts) |
| `enter` | `240ms` | [app/theme.ts](../app/theme.ts) |
| `enterSlow` | `280ms` | [app/theme.ts](../app/theme.ts) |
| `panel` | `300ms` | [app/theme.ts](../app/theme.ts) |
| `easeSmooth` | `cubic-bezier(0.16, 1, 0.3, 1)` | [app/theme.ts](../app/theme.ts) |
| `easeOut` | `cubic-bezier(0, 0, 0.2, 1)` | [app/theme.ts](../app/theme.ts) |
| `easeInOut` | `cubic-bezier(0.4, 0, 0.2, 1)` | [app/theme.ts](../app/theme.ts) |
| `easeIn` | `cubic-bezier(0.4, 0, 1, 1)` | [app/theme.ts](../app/theme.ts) |

La lámina es estática. Para el movimiento existente consulta también `floatingLayout`, `tilingMotion` y `springTransition()` en [app/theme.ts](../app/theme.ts); no se ensaya aquí una animación nueva.

## Componentes base

| Componente | Regla | Fuente |
| --- | --- | --- |
| Marco y pane | El marco separa `sidebarBg` de `appBg`. La card del tiling usa `radii.base` (`10px`), header `30px` y `ring` + sombra `card` al enfocar. | [DESIGN.md](../DESIGN.md) · [app/theme.ts](../app/theme.ts) |
| Botones | Primario: `brand` / `brandFg`, hover `0.9`. Secundario: borde `hairline`, hover con `textMuted` al `40%`. Radio `md`; pulsación `0.98` con texto y `0.95` solo con ícono; deshabilitado `0.4`. `IconButton`: `24px` / glifo `14px` (sm), `30px` / glifo `16px` (md); reposo transparente, hover `sidebarActive`. | [DESIGN.md](../DESIGN.md) · [app/theme.ts](../app/theme.ts) |
| Campo y teclas | Campo estándar `32px`, fondo `appBg`, radio `md` y borde `hairline`; el borde pasa a `textMuted` en foco. `KbdChip`: `22px`, radio `chip`, Geist Mono `11px` y fondo `kbdBg`. | [DESIGN.md](../DESIGN.md) |
| Segmentos y opciones | `SegmentedControl`: pista `28px`, inset `2px`, borde `hairline`; segmento activo `sidebarActive` con radio `sm`. En Settings, Appearance usa muestras y marca el tema seleccionado; los controles se apilan cuando falta espacio. | [DESIGN.md](../DESIGN.md) · [app/theme.ts](../app/theme.ts) |
| Menú | `MenuPanel`: `appBg`, borde `hairline`, radio `popover`, padding `6px`, sombras `menu` + `menuTight`. Filas `32px`, texto `13px`; el hover usa `panelBg`. | [DESIGN.md](../DESIGN.md) · [app/theme.ts](../app/theme.ts) |
| Tooltip | `HintTooltip`: `tooltipBg` / `tooltipFg`, altura `26px`, padding horizontal `8px`, radio `md`; la flecha sigue el lado resuelto. Chips de `18px`; solo atajos reales. Entrada `150ms` con `easeSmooth`. | [DESIGN.md](../DESIGN.md) · [app/theme.ts](../app/theme.ts) |
| Paleta y modales | La búsqueda queda a altura fija; resultados separados y ajustados al contenido, atajos al pie. `floatingSurface()` usa `cardBg` al `72%` (al `56%` con transparencia), radio `lg`, borde `hairline`, sombra `card`, blur `16px` y saturación `1.4`. El fondo de la paleta anima blur `24px` en `200ms`. Selección: línea de `brand` al `50%`; hover: línea de `textMuted` al `18%`, sin relleno. `↑`/`↓` navegan, `Enter` abre y `Esc` cierra o vuelve desde carpetas según el punto de entrada. | [DESIGN.md](../DESIGN.md) · [app/theme.ts](../app/theme.ts) |
