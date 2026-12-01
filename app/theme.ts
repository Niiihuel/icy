// icy design tokens mapped to JSNIR primitives. Colors are 0xRRGGBBAA.
// Source of truth: DESIGN.md.

interface ThemePalette {
  appBg: number;
  panelBg: number;
  cardBg: number;
  kbdBg: number;
  textPrimary: number;
  textSecondary: number;
  textMuted: number;
  textSubtle: number;
  border: number;
  sidebarBg: number;
  sidebarActive: number;
  sendIdle: number;
  highlight: number;
  destructive: number;
  ring: number;
  statusOnline: number;
  statusIdle: number;
  backdrop: number;
  warningBg: number;
  warningText: number;
  successBg: number;
  successText: number;
  tooltipBg: number;
  tooltipFg: number;
  tooltipMuted: number;
  tooltipKbdBg: number;
  syntax: Record<TokenKind, number>;
  diffAddText: number;
  diffDelText: number;
  diffAddBg: number;
  diffDelBg: number;
  diffHunkBg: number;
  vcsModified: number;
  vcsAdded: number;
  vcsUntracked: number;
  vcsDeleted: number;
  mediaGradient: [number, number];
  series: [number, number, number, number];
  /** Git graph lane colours, cycled by lane. */
  graphLanes: number[];
  charts?: ChartTheme;
}

type AccentName = "neutral" | "blue" | "violet" | "rose" | "orange" | "green" | "teal";
type DensityMode = "comfortable" | "compact";
type ChartProvider = "anthropic" | "google" | "openai" | "xai" | "other";

interface ChartTheme {
  input?: number | null;
  output?: number | null;
  sessions?: number | null;
  duration?: number | null;
  axis?: number | null;
  grid?: number | null;
  track?: number | null;
  heatmap?: (number | null)[];
  providers?: Partial<Record<ChartProvider, number>>;
}

interface AccentPalette {
  brand: number;
  brandFg: number;
  brandText: number;
  brandSoft: number;
  ring: number;
}

interface CustomThemeColors {
  appBg: number;
  sidebarBg: number;
  sidebarActive: number;
  panelBg: number;
  cardBg: number;
  kbdBg: number;
  textPrimary: number;
  textSecondary: number;
  textMuted: number;
  border: number;
  highlight: number;
  selection?: number | null;
  charts?: ChartTheme;
  graph?: number[];
}

interface ResolvedThemeItem {
  id: string;
  name: string;
  mode: string;
  author: string;
  path: string;
  colors: CustomThemeColors;
}

const darkPalette: ThemePalette = {
  appBg: 0x0a0a0aff,
  panelBg: 0x171717ff,
  cardBg: 0x171717ff,
  kbdBg: 0x262626ff,
  textPrimary: 0xfafafaff,
  textSecondary: 0xa3a3a3ff,
  textMuted: 0x8a8a8aff,
  textSubtle: 0xe5e5e5ff,
  border: 0xffffff1a,
  sidebarBg: 0x0f0f10ff,
  sidebarActive: 0x1f1f22ff,
  sendIdle: 0x3f3f46ff,
  highlight: 0x3b82f6ff,
  destructive: 0xf87171ff,
  ring: 0x52525bff,
  statusOnline: 0x4ade80ff,
  statusIdle: 0x71717aff,
  backdrop: 0x00000099,
  warningBg: 0xf59e0b1f,
  warningText: 0xfbbf24ff,
  successBg: 0x22c55e24,
  successText: 0x4ade80ff,
  tooltipBg: 0xfafafaff,
  tooltipFg: 0x0a0a0aff,
  tooltipMuted: 0x737373ff,
  tooltipKbdBg: 0x00000014,
  // GitHub Dark syntax colors; diff + VCS dots follow Antigravity (green/red-500, amber/emerald/teal/rose).
  syntax: {
    plain: 0xe6edf3ff,
    keyword: 0xff7b72ff,
    string: 0xa5d6ffff,
    comment: 0x8b949eff,
    number: 0x79c0ffff,
    type: 0xffa657ff,
    function: 0xd2a8ffff,
  },
  diffAddText: 0x22c55eff,
  diffDelText: 0xef4444ff,
  diffAddBg: 0x22c55e1f,
  diffDelBg: 0xef44441f,
  diffHunkBg: 0x3b82f614,
  vcsModified: 0xf59e0bff,
  vcsAdded: 0x10b981ff,
  vcsUntracked: 0x2dd4bfff,
  vcsDeleted: 0xf43f5eff,
  mediaGradient: [0x1e1b4bff, 0x0f172aff],
  series: [0x3987e5ff, 0xd95926ff, 0x199e70ff, 0xc98500ff],
  graphLanes: [0x60a5faff, 0x2dd4bfff, 0xa78bfaff, 0xfbbf24ff, 0xf472b6ff, 0x4ade80ff, 0xfb923cff, 0x22d3eeff],
};

const lightPalette: ThemePalette = {
  appBg: 0xffffffff,
  panelBg: 0xf4f4f5ff,
  cardBg: 0xffffffff,
  kbdBg: 0xe5e7ebff,
  textPrimary: 0x09090bff,
  textSecondary: 0x52525bff,
  textMuted: 0x71717aff,
  textSubtle: 0x3f3f46ff,
  border: 0x0000001a,
  sidebarBg: 0xfafafaff,
  sidebarActive: 0xf0f0f1ff,
  sendIdle: 0x8e8e93ff,
  highlight: 0x2563ebff,
  destructive: 0xef4444ff,
  ring: 0xa1a1aaff,
  statusOnline: 0x16a34aff,
  statusIdle: 0x71717aff,
  backdrop: 0x09090b66,
  warningBg: 0xf59e0b22,
  warningText: 0xb45309ff,
  successBg: 0x16a34a1f,
  successText: 0x15803dff,
  tooltipBg: 0x09090bff,
  tooltipFg: 0xfafafaff,
  tooltipMuted: 0xa1a1aaff,
  tooltipKbdBg: 0xffffff29,
  syntax: {
    plain: 0x1f2328ff,
    keyword: 0xcf222eff,
    string: 0x0a3069ff,
    comment: 0x6e7781ff,
    number: 0x0550aeff,
    type: 0x953800ff,
    function: 0x8250dfff,
  },
  diffAddText: 0x16a34aff,
  diffDelText: 0xdc2626ff,
  diffAddBg: 0x16a34a1a,
  diffDelBg: 0xdc26261a,
  diffHunkBg: 0x2563eb0f,
  vcsModified: 0xf59e0bff,
  vcsAdded: 0x10b981ff,
  vcsUntracked: 0x14b8a6ff,
  vcsDeleted: 0xf43f5eff,
  mediaGradient: [0x312e81ff, 0x1e293bff],
  series: [0x2a78d6ff, 0xeb6834ff, 0x1baf7aff, 0xeda100ff],
  graphLanes: [0x2563ebff, 0x0d9488ff, 0x7c3aedff, 0xd97706ff, 0xdb2777ff, 0x16a34aff, 0xea580cff, 0x0891b2ff],
};

const accentsDark: Record<AccentName, AccentPalette> = {
  neutral: {
    brand: 0xfafafaff,
    brandFg: 0x0a0a0aff,
    brandText: 0xfafafaff,
    brandSoft: 0xffffff14,
    ring: 0x52525bff,
  },
  blue: {
    brand: 0x3b82f6ff,
    brandFg: 0xffffffff,
    brandText: 0x60a5faff,
    brandSoft: 0x3b82f633,
    ring: 0x3b82f68c,
  },
  violet: {
    brand: 0x8b5cf6ff,
    brandFg: 0xffffffff,
    brandText: 0xa78bfaff,
    brandSoft: 0x8b5cf633,
    ring: 0x8b5cf68c,
  },
  rose: {
    brand: 0xf43f5eff,
    brandFg: 0xffffffff,
    brandText: 0xfb7185ff,
    brandSoft: 0xf43f5e33,
    ring: 0xf43f5e8c,
  },
  orange: {
    brand: 0xf97316ff,
    brandFg: 0xffffffff,
    brandText: 0xfb923cff,
    brandSoft: 0xf9731633,
    ring: 0xf973168c,
  },
  green: {
    brand: 0x16a34aff,
    brandFg: 0xffffffff,
    brandText: 0x4ade80ff,
    brandSoft: 0x16a34a33,
    ring: 0x16a34a8c,
  },
  teal: {
    brand: 0x14b8a6ff,
    brandFg: 0xffffffff,
    brandText: 0x2dd4bfff,
    brandSoft: 0x14b8a633,
    ring: 0x14b8a68c,
  },
};

const accentsLight: Record<AccentName, AccentPalette> = {
  neutral: {
    brand: 0x09090bff,
    brandFg: 0xffffffff,
    brandText: 0x09090bff,
    brandSoft: 0x0000000f,
    ring: 0xa1a1aaff,
  },
  blue: {
    brand: 0x2563ebff,
    brandFg: 0xffffffff,
    brandText: 0x1d4ed8ff,
    brandSoft: 0x2563eb1f,
    ring: 0x2563eb8c,
  },
  violet: {
    brand: 0x7c3aedff,
    brandFg: 0xffffffff,
    brandText: 0x6d28d9ff,
    brandSoft: 0x7c3aed1f,
    ring: 0x7c3aed8c,
  },
  rose: {
    brand: 0xe11d48ff,
    brandFg: 0xffffffff,
    brandText: 0xbe123cff,
    brandSoft: 0xe11d481f,
    ring: 0xe11d488c,
  },
  orange: {
    brand: 0xea580cff,
    brandFg: 0xffffffff,
    brandText: 0xc2410cff,
    brandSoft: 0xea580c1f,
    ring: 0xea580c8c,
  },
  green: {
    brand: 0x16a34aff,
    brandFg: 0xffffffff,
    brandText: 0x15803dff,
    brandSoft: 0x16a34a1f,
    ring: 0x16a34a8c,
  },
  teal: {
    brand: 0x0d9488ff,
    brandFg: 0xffffffff,
    brandText: 0x0f766eff,
    brandSoft: 0x0d94881f,
    ring: 0x0d94888c,
  },
};

const typeScale = {
  micro: 10,
  tiny: 11,
  caption: 12,
  label: 13,
  body: 14,
  subtitle: 15,
  title: 16,
  headingSm: 18,
  heading: 20,
  metric: 24,
  displaySm: 26,
  display: 30,
};

const fontWeights = {
  light: 300,
  normal: 400,
  // Emphasis caps at a medium weight; Inter-Medium (500) is the embedded match.
  medium: 500,
  semibold: 500,
  bold: 500,
};

const fontFamilies = {
  sans: "Inter",
  mono: "Geist Mono",
};

const spacing = {
  unit: 4,
  compactUnit: 3.36,
  hairline: 0.5,
  control: 28,
  button: 30,
  controlLg: 32,
  toolbar: 44,
  tabbar: 44,
  workspaceFrame: 8,
  sidebarMenuWidth: 180,
  sidebarWidth: 224,
  sidebarRail: 52,
  railButton: 36,
  menuItem: 32,
  menuWidth: 232,
  panelWidth: 300,
  codePanelMin: 520,
  headerHeight: 44,
  // niri `gaps 16`: between windows and around them, also for a lone maximized column.
  paneGap: 16,
};

// Folder view inside the launcher, with Nautilus-style places.
const launcherFolderLayout = {
  placesWidth: 196,
  compactAt: 540,
  placeHeight: 30,
  // Tree level width: the guide runs under the parent's icon (see LauncherTreeGuide).
  indent: 20,
  // Deepest ancestors kept above the current folder.
  treeDepth: 6,
  listInset: spacing.unit * 2,
  rowHeight: 34,
  rowPadding: [0, spacing.unit * 3, 0, spacing.unit * 3] as [number, number, number, number],
  gap: spacing.unit * 2,
  icon: 15,
};

const quietControlLayout = {
  height: spacing.control,
  inset: spacing.unit / 2,
  gap: spacing.unit,
};

// One icon-button scale: `sm` for in-card headers and dense toolbars, `md` = `size-button`.
const iconButtonLayout = {
  sm: { size: spacing.unit * 6, icon: 14 },
  md: { size: spacing.button, icon: 16 },
};

const titleFadeLayout = {
  width: spacing.unit * 4,
  alphaSteps: 4,
  measureDelay: 16,
};

const tooltipLayout = {
  height: 26,
  padding: spacing.unit * 2,
  headerGap: spacing.unit * 1.5,
  keyGap: 3,
  keySize: 18,
  caretSize: 10,
  caretOverlap: spacing.hairline * 2,
  anchorGap: spacing.unit,
  delay: 250,
  layer: 1000,
};

// Control states: `hover:opacity-90`, `disabled:opacity-40`,
// `active:scale-[0.98]` on labelled buttons and `active:scale-95` on icon-only buttons.
const controlState = {
  hoverOpacity: 0.9,
  disabledOpacity: 0.4,
  pressScale: 0.98,
  iconPressScale: 0.95,
  // `hover:border-textMuted/40` = color-mix(in oklab, var(--ac-text-muted) 40%, transparent).
  hoverBorderMix: 0.4,
  // Floating-chrome rows: the selected one gets a half-strength accent line, a hovered one a faint
  // line, so a selected row next to a hovered one never reads as two equal boxes.
  selectedLineMix: 0.5,
  hoverLineMix: 0.18,
  // Row hover wash: `bg-textPrimary/5`, lighter than `kbdBg` so keycaps stay visible on it.
  rowHoverMix: 0.05,
};

// Scales a 0xRRGGBBAA color's alpha, the JSNIR stand-in for `color-mix(..., transparent)`.
function withAlpha(color: number, fraction: number): number {
  return ((color & 0xffffff00) | Math.round(fraction * (color & 0xff))) >>> 0;
}

const windowAppearance = {
  maxTransparency: 100,
  transparencyStep: 5,
  valueWidth: spacing.unit * 9,
};

function windowTransparency(): number {
  return windowTransparencySupported.value ? configState.value.windowTransparency : 0;
}

function windowBackdrop(): number {
  return withAlpha(palette().sidebarBg, 1 - windowTransparency() / windowAppearance.maxTransparency);
}

// In translucent mode the base tint is shared by the shell and the terminal panes.
function windowUnderlay(color: number): number {
  return windowTransparency() > 0 ? 0 : color;
}

// Chrome shares the compositor's backdrop. Only floating surfaces blur app content.
const glassChrome = {
  controlAlpha: 0.58,
  surfaceAlpha: 0.56,
  scrimAlpha: 0.32,
  hoverAlpha: 0.06,
  selectedAlpha: 0.12,
};

function chromeTint(color: number, alpha = glassChrome.controlAlpha): number {
  return windowTransparency() > 0 ? withAlpha(color, alpha) : color;
}

function chromeHighlight(selected = false, solid = palette().sidebarActive): number {
  return windowTransparency() > 0
    ? withAlpha(palette().textPrimary, selected ? glassChrome.selectedAlpha : glassChrome.hoverAlpha)
    : solid;
}

// Popovers and hover previews are glass like every floating surface: translucent over a blur of what they cover.
function popupMaterial(color: number): Paint {
  return windowTransparency() > 0
    ? { background: chromeTint(color, glassChrome.surfaceAlpha), backdropBlur: floatingLayout.surfaceBlur,
      backdropSaturation: floatingLayout.saturation }
    : { background: withAlpha(color, floatingLayout.surfaceAlpha), backdropBlur: floatingLayout.surfaceBlur,
      backdropSaturation: floatingLayout.saturation };
}

// Every search field (file search, palette and overview filters, workspace switcher): the popup glass
// with a hairline edge that lights to `hoverBorder` on hover. Never an opaque fill over a translucent panel.
function searchFieldPaint(): Paint {
  return {
    radius: radii.md, ...popupMaterial(palette().appBg), edge: palette().border, edgeWidth: spacing.hairline,
    hover: { edge: hoverBorder() }, transitions: [smoothTransition("edge", motion.fast)],
  };
}

function modalScrim(): Paint {
  return windowTransparency() > 0
    ? { background: chromeTint(palette().backdrop, glassChrome.scrimAlpha), backdropBlur: floatingLayout.backdropBlur }
    : { background: palette().backdrop };
}

function mixColor(a: number, b: number, t: number): number {
  const ch = (c: number, shift: number) => (c >>> shift) & 255;
  const lerp = (shift: number) => Math.round(ch(a, shift) + (ch(b, shift) - ch(a, shift)) * t);
  return ((lerp(24) << 24) | (lerp(16) << 16) | (lerp(8) << 8) | lerp(0)) >>> 0;
}

function hoverBorder(): number {
  return withAlpha(palette().textMuted, controlState.hoverBorderMix);
}

// The one surface of the floating chrome (`floatingLayout`): search bars, results panels,
// suggestions and pills.
function floatingSurface(blurredBackdrop = false): Paint {
  const glass = windowTransparency() > 0;
  return { radius: radii.lg,
    background: withAlpha(palette().cardBg, glass ? glassChrome.surfaceAlpha : floatingLayout.surfaceAlpha),
    backdropBlur: glass && blurredBackdrop ? 0 : floatingLayout.surfaceBlur,
    backdropSaturation: floatingLayout.saturation,
    edge: palette().border, edgeWidth: spacing.hairline, shadows: [shadows.card] };
}

// A selectable row inside the floating chrome: selection and hover are a line, never a fill.
function selectableRowPaint(selected: boolean): Paint {
  const line = withAlpha(accent().brand, controlState.selectedLineMix);
  // Rows sit `spacing.unit * 2` inside a `radii.lg` panel: a smaller radius keeps the curves concentric.
  return { radius: radii.md, edge: selected ? line : 0, edgeWidth: spacing.hairline,
    hover: { edge: selected ? line : withAlpha(palette().textMuted, controlState.hoverLineMix) } };
}

function rowHoverBackground(): number {
  return withAlpha(palette().textPrimary, controlState.rowHoverMix);
}

const projectSidebarLayout = {
  inset: spacing.unit * 2,
};

const agentListLayout = {
  headerHeight: spacing.toolbar - spacing.unit,
  rowHeight: spacing.button,
  rowGap: spacing.unit,
  sectionHeight: spacing.unit * 7,
  padding: spacing.unit * 2,
  gap: spacing.unit * 1.5,
  icon: 16,
  statusSize: 14,
  dot: 7,
  // Rotated frames of the working spinner rasterized by the host (icons.rs SPINNER_FRAMES).
  spinnerFrames: 12,
  spinnerFrameMs: 70,
};

const emptyStateLayout = {
  actionInset: spacing.unit * 2,
  actionGap: spacing.unit * 3,
  detailGap: spacing.unit,
  padding: spacing.unit * 4,
};

const emptyWorkspaceLayout = {
  contentWidth: 280,
  shortcutMinWidth: 248,
};

const workspacePixelBlast = {
  mask: "workspace:pixel-blast",
  pausedMask: "workspace:pixel-blast-paused",
  releaseMask: "release:pixel-blast",
  baseOpacity: 0.32,
  accentOpacity: 0.57,
};

const workspaceTiling = {
  resizeHitSlop: spacing.unit,
  resizeHoverOpacity: 0.55,
  guideWidth: spacing.unit / 2,
  guideInset: spacing.unit * 6,
  dragThreshold: spacing.unit * 1.5,
  dragSourceOpacity: 0.32,
  dragPreviewWidth: 272,
  dragPreviewHeight: 156,
  previewHeaderHeight: spacing.controlLg,
  previewPadding: spacing.unit * 3,
  previewLineHeight: 11,
  previewTypeSize: 8,
  // Smallest font a scaled terminal grid uses in overview thumbnails.
  previewMinTypeSize: 3,
  insertionEdgeWidth: spacing.unit / 2,
  insertionZoneFraction: 0.22,
  insertionZoneMax: 90,
};

const workspaceTabLayout = {
  layer: 2,
  // Outline geometry matches assets/icons/workspace-tab-outline.svg.
  height: spacing.headerHeight - spacing.unit * 1.5,
  overhang: spacing.unit * 2.5,
  stroke: spacing.hairline * 2,
  // Inactive tabs recede (image #4 reference): dimmed icon, muted title.
  dimOpacity: 0.55,
  width: 156,
  minWidth: 96,
  maxWidth: 400,
  capWidth: spacing.unit * 5,
  resizeHitWidth: spacing.unit * 1.5,
  closeSize: 20,
  gap: spacing.unit * 2,
  stripGap: spacing.unit / 2,
  icon: 15,
  inset: spacing.hairline * 2,
};

const sidebarHeaderLayout = {
  height: spacing.headerHeight,
  topInset: spacing.headerHeight - workspaceTabLayout.height + workspaceTabLayout.stroke * 2,
};

const horizontalStripLayout = {
  controlWidth: spacing.unit * 6,
  controlHeight: spacing.unit * 6,
  chevronSize: 14,
  endOpacity: controlState.disabledOpacity,
  layoutDelay: 16,
};

const settingsLayout = {
  sidebarWidth: 212,
  narrowSidebarWidth: 168,
  stackedAt: 820,
  pageWidth: 700,
  pagePadding: [spacing.unit * 9, spacing.unit * 6, spacing.unit * 12, spacing.unit * 6] as [number, number, number, number],
  sectionGap: spacing.unit * 6,
  fieldGap: spacing.unit * 3,
  rowPadding: [spacing.unit * 2.5, spacing.unit * 3.5, spacing.unit * 2.5, spacing.unit * 3.5] as [number, number, number, number],
  inset: spacing.unit * 2,
  icon: 15,
  swatchSize: 12,
  accentSize: 18,
};

// Rich usage tooltip: sections split by hairlines, limit rows with a used-share bar.
const usageTooltipLayout = {
  width: 256,
  sectionGap: spacing.unit * 2,
  rowGap: spacing.unit * 1.5,
  barHeight: spacing.unit,
  warnAt: 75,
  criticalAt: 90,
};

const cliUsageLayout = {
  chipSize: spacing.button,
  iconSize: 18,
  badgeSize: spacing.unit * 3,
  badgeLeft: spacing.unit * 4,
  badgeTop: spacing.unit / 2,
  gap: spacing.unit,
  padding: [spacing.unit * 2, spacing.unit / 2, spacing.unit * 1.5, spacing.unit / 2] as [number, number, number, number],
};

// Terminal cell grid inside its pane. Geometry is shared by the PTY size, cells, caret and images.
const terminalGridLayout = {
  top: 10,
  left: 16,
  advance: 0.6,
  lineHeight: 1.4,
  boldWeight: 600,
  textSlack: 2,
  caretInset: 0.2,
  settleDelay: 40,
};

// Terminal caret: glides to each new cell (glide); a fainter trail (trailOpacity) catches up more slowly (trail).
const terminalCaretMotion = {
  glide: 80,
  trail: 160,
  trailOpacity: 0.35,
};

// Loading placeholders for a terminal or browser before its first frame.
const skeletonMotion = {
  pulse: 900,
  dim: 0.45,
};

// A terminal waiting for its first frame: placeholder lines at fixed widths (fractions of the
// grid), so it reads as output without jumping around.
const terminalSkeleton = {
  lines: [0.62, 0.38, 0.84, 0.5, 0.71, 0.28, 0.56],
  lineHeight: 8,
  gap: spacing.unit * 3,
};

// Mouse selection in a terminal: the theme's highlight at 35%, readable over any cell colour.
function terminalSelectionBg(): number {
  return ((palette().highlight & 0xffffff00) | 0x59) >>> 0;
}

// Archived window and its centred empty state.
const archivedLayout = {
  maxWidth: 720,
  emptyWidth: 320,
  padding: spacing.unit * 5,
  headerGap: spacing.unit * 4,
  rowPadding: [spacing.unit * 2, spacing.unit * 3, spacing.unit * 2, spacing.unit * 3] as [number, number, number, number],
  icon: 20,
};

// Review uses a compact table rhythm with room for a path subtitle.
// Review › Changes | Graph share one minimal, single-line rhythm with the git graph.
const reviewLayout = {
  inset: spacing.unit * 2,
  headerPadding: spacing.unit * 3,
  rowHeight: 28,
  rowHeightCompact: 24,
  statusWidth: 10,
  nameMaxWidth: 260,
  icon: 16,
  statusDot: 6,
};

// Git graph (Review › Graph): lane column and commit rows. The host rasterizes lane lines at
// these sizes, so a theme that changes them restyles the whole graph.
const gitGraphLayout = {
  lane: 14,
  rowHeight: 28,
  stroke: 2,
  dot: 8,
  dotRing: 2,
  maxLanes: 12,
  refHeight: 18,
  refPadding: spacing.unit * 1.5,
  inset: spacing.unit * 2,
};

const editorLayout = {
  overscan: 600,
  fallbackWidth: 600,
  fallbackHeight: 800,
  measureDelay: 16,
  settleDelay: 600,
  revealDelay: 60,
  paddingTop: spacing.unit * 2,
  paddingBottom: spacing.unit * 4,
  codeSize: 12.5,
  codeLineHeight: 1.5,
  monoAdvance: 0.6,
  minWrapColumns: 8,
  tabColumns: 4,
  maxDrawColumns: 512,
  gutterWidth: 48,
  gutterGap: 14,
  lineEndPadding: 14,
  diffMarker: 3,
  foldHeight: 52,
  scrollbarWidth: 8,
  scrollbarInset: 2,
  scrollbarMinThumb: 24,
  sessionListHeight: 280,
  sampleScale: 2,
  sampleBackground: 0x20242cff,
  selectionMix: 0.35,
  selectionRadius: 3,
  footerHeight: spacing.unit * 6,
  footerPadding: [0, spacing.unit * 3, 0, spacing.unit * 3] as [number, number, number, number],
  footerGap: spacing.unit * 4,
  footerIcon: 12,
  chipHeight: spacing.unit * 6,
  chipWidth: 150,
  chipGap: spacing.unit * 2,
  chipPadding: [0, spacing.unit * 2, 0, spacing.unit * 2] as [number, number, number, number],
  chipLayer: 1,
  caretPollMs: 150,
  doubleClickMs: 400,
  blameDelay: 400,
};

// URL preview: local pages are rendered at a desktop size before scaling into the card.
const urlPreviewLayout = {
  width: 480,
  height: 300,
  pageWidth: 1280,
  pageHeight: 800,
  headerGap: 6,
  icon: 13,
  loadTimeout: 4000,
  leaveDelay: 200,
  // Hidden this long, the preview page is closed (it would keep CEF's pump waking the window).
  idleClose: 30000,
};

const codePreviewLayout = {
  width: 480,
  maxLines: 14,
  padding: [6, 6, 8, 6] as [number, number, number, number],
  gap: 6,
  codePadding: [6, 0, 6, 0] as [number, number, number, number],
  codeSize: 11.5,
  codeLineHeight: 1.45,
  rowHeight: 17,
  gutterWidth: 36,
  gutterGap: 10,
  signWidth: 10,
  lineEndPadding: 10,
  headerIcon: 13,
  loadingHeight: 112,
  hoverDelay: 220,
  // Grace before closing when the pointer leaves a link span (it may enter the link's next span).
  leaveDelay: 80,
  // Keep terminal previews below the workspace tab bar and above inline terminal content.
  layer: 1,
  maxCache: 24,
  revalidateMs: 1500,
};

const launcherLayout = {
  width: 700,
  height: 576,
  margin: spacing.unit * 3,
  gutter: spacing.unit * 4,
  rowInset: spacing.unit * 2,
  footerHeight: spacing.toolbar,
  rowHeight: spacing.toolbar,
  rowGap: spacing.unit,
  recentLimit: 6,
  narrowHintsAt: 520,
  icon: 16,
  layer: 2200,
};

// Floating chrome: legacy palette modes and the overview float separate pieces over the workspace
// (a search bar at a fixed height, a results panel sized to its content, hints at the bottom of the
// window) instead of one large fixed card. Selection and hover are drawn with line borders.
const floatingLayout = {
  searchHeight: spacing.toolbar,
  // Where the search bar sits, as a fraction of the window height (never closer than `minTop`).
  topFraction: 0.14,
  minTop: spacing.unit * 6,
  gap: spacing.unit * 2,
  // Smallest results panel: an empty state on one line.
  emptyHeight: spacing.toolbar + spacing.unit * 4,
  hintsHeight: spacing.control,
  hintsBottom: spacing.unit * 4,
  icon: 16,
  // JSNIR `paint.backdropBlur` (dual Kawase, niri's non-xray blur): the modal backdrop blurs the
  // whole workspace; each floating surface blurs what is under it, tinted by a translucent `cardBg`.
  backdropBlur: 24,
  // The blur carries the separation; the theme's backdrop dim is kept at half so it stays visible.
  backdropDim: 0.5,
  surfaceBlur: 16,
  saturation: 1.4,
  surfaceAlpha: 0.72,
};

// Workspace switcher: a `WheelList` (wheelPickerLayout) in a centred card, with a search field above.
const workspaceSwitcherLayout = {
  width: 520,
  inset: spacing.unit * 4,
  gap: spacing.unit * 2,
  searchHeight: spacing.controlLg,
  rowHeight: spacing.controlLg + spacing.unit * 2,
  rowGap: spacing.unit,
};

// List pickers (`WheelList` in app/palette.tsx): the rows wrap around a cylinder under a fixed
// highlight line at the centre of the viewport, as on an iOS date picker.
const wheelPickerLayout = {
  // Angle between neighbouring rows, in radians (20°). The cylinder radius is pitch / anglePerRow.
  anglePerRow: (20 * Math.PI) / 180,
  // Horizontal foreshortening at the edges: scaleX = 1 − (1 − cos θ) · depth.
  depth: 0.12,
  // opacity = cos θ ^ fadePower: rows fade out toward the top and bottom edges.
  fadePower: 2,
  // Viewport height: about five rows visible. Rows turned 90° or more are hidden.
  height: spacing.toolbar * 5,
  // Touchpad pixels per list step (a wheel notch is one step). Mirrored as PALETTE_WHEEL_STEP_PX
  // in crates/icy-app/src/window.rs; close to the row pitch of the palettes.
  wheelStepPx: 44,
};

// "Workspace 2 / 6 · name" pill shown at the bottom after a workspace switch.
const workspacePillLayout = {
  height: spacing.control,
  bottom: spacing.unit * 4,
  dot: spacing.unit * 1.5,
  holdMs: 1200,
  layer: 2100,
};

// Overview filter bar and the per-workspace labels in the gap above each workspace.
const overviewFilterLayout = {
  width: 460,
  top: spacing.unit * 3,
  suggestionWidth: 300,
  labelHeight: spacing.unit * 5,
  // Windows that do not match the filter stay in place, dimmed.
  dimOpacity: 0.22,
  layer: 40,
};

// The trailing empty workspace in the overview: a dashed card with a plus (dash and gap along the
// outline, stroke thickness, all at the overview zoom's on-screen size).
const overviewAddLayout = {
  dash: spacing.unit * 3,
  gap: spacing.unit * 2,
  stroke: spacing.unit / 2,
  glyph: spacing.unit * 6,
  opacity: 0.6,
};

const treeLayout = {
  rowHeight: 24,
  rowGap: 0,
  inset: spacing.unit,
  paddingBottom: spacing.unit * 2,
  indent: 10,
  maxGuides: 12,
  rowPadding: [0, 8, 0, 6] as [number, number, number, number],
  rowIcon: 14,
  iconGap: 6,
  searchPadding: [spacing.unit * 1.5, spacing.unit * 2, spacing.unit * 1.5, spacing.unit * 2] as [number, number, number, number],
  searchHeight: spacing.control,
  searchRowHeight: 34,
};

const metricsLayout = {
  errorIcon: 20,
  padding: spacing.unit * 5,
  // Content column cap, so a fullscreen window keeps charts readable instead of stretched.
  maxContentWidth: 1360,
  gap: spacing.unit * 3,
  sectionGap: spacing.unit * 4,
  scrollFadeHeight: spacing.unit * 6,
  cardPadding: spacing.unit * 4,
  cardVerticalPadding: spacing.unit * 3,
  cardHeight: 144,
  cardMinWidth: 168,
  panelMinWidth: 352,
  tableRow: 40,
  tableRowCompact: 32,
  tableNumber: 64,
  mark: 8,
  sparkHeight: 32,
  // Token volume: input grows up from the baseline, output down; a hidden series gives its height away.
  plotInputHeight: 128,
  plotOutputHeight: 80,
  plotScaleWidth: 44,
  gridSpacing: 24,
  // ECharts `barCategoryGap: 20%`: each side of a bar gives up a tenth of its slot.
  barGapFraction: 0.1,
  barFade: 0.55,
  blurOpacity: 0.4,
  pointerMix: 0.08,
  axisLabelHeight: 14,
  axisLabelWidth: 72,
  axisLabels: 5,
  heatmapCellHeight: 20,
  heatmapGap: spacing.unit / 2,
  heatmapLabelWidth: spacing.controlLg,
  tooltipWidth: 212,
  tooltipPadding: spacing.unit * 2.5,
  tooltipRow: 18,
  // ECharts' default distance from the pointer, in either direction.
  tooltipOffset: spacing.unit * 5,
  tooltipLeaveDelay: 90,
  providerHoverBrightness: 1.2,
  toolSize: 24,
  iconSize: 14,
  plotBars: 30,
  inlineBarWidth: 112,
  inlineBarHeight: 6,
  inlineBarPanelMin: 452,
  shareBarWidth: 96,
  shareColumnMin: 640,
  maxVisibleModels: 8,
  refreshingOpacity: 0.6,
};

const metricsSkeletonLayout = {
  delay: 120,
  bars: [0.38, 0.62, 0.47, 0.82, 0.56, 0.73, 0.42, 0.61],
  modelRows: 4,
};

const metricsColorMix = {
  input: 0.62,
  provider: 0.22,
  tooltip: 0.06,
  heatmap: [0, 0.28, 0.46, 0.64, 0.82, 1],
};

function metricsColors() {
  const p = palette();
  const output = p.charts?.output ?? accent().brand;
  const input = p.charts?.input ?? mixColor(p.cardBg, output, metricsColorMix.input);
  return {
    input,
    output,
    sessions: p.charts?.sessions ?? input,
    duration: p.charts?.duration ?? output,
    axis: p.charts?.axis ?? p.textMuted,
    grid: p.charts?.grid ?? p.border,
    track: chromeTint(p.charts?.track ?? p.kbdBg),
    tooltip: mixColor(p.cardBg, accent().brand, metricsColorMix.tooltip),
  };
}

function metricsHeatColor(level: number): number {
  const p = palette();
  const base = metricsColors();
  const color = p.charts?.heatmap?.[level];
  if (color != null) return color;
  if (level === 0) return base.track;
  return mixColor(p.cardBg, base.output, metricsColorMix.heatmap[level]);
}

function metricsProviderColor(provider: ChartProvider): number {
  const p = palette();
  const color = {
    anthropic: p.series[1],
    google: p.series[0],
    openai: p.series[2],
    xai: p.series[3],
    other: p.textMuted,
  }[provider];
  return p.charts?.providers?.[provider] ?? mixColor(color, accent().brand, metricsColorMix.provider);
}

// Workspace avatar gradients (blurred blobs), picked by name hash.
const avatarGradients: [number, number][] = [
  [0xf472b6ff, 0x94a3b8ff],
  [0xfda4afff, 0xfb7185ff],
  [0x60a5faff, 0x1d4ed8ff],
  [0xf9a8d4ff, 0x93c5fdff],
  [0xfdba74ff, 0x312e81ff],
  [0x86efacff, 0x0d9488ff],
  [0xc4b5fdff, 0x7c3aedff],
];

function avatarGradient(name: string): [number, number] {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return avatarGradients[h % avatarGradients.length];
}

const radii = {
  xs: 2,
  sm: 4,
  chip: 4,
  md: 6,
  lg: 8,
  popover: 10,
  base: 10,
  xl: 12,
  panel: 12,
  xxl: 16,
};

// Browser window: address row above the page.
const browserLayout = {
  barHeight: spacing.button + spacing.unit * 2,
  barPadding: [0, spacing.unit * 2, 0, spacing.unit * 2] as [number, number, number, number],
  barGap: spacing.unit,
  fieldHeight: spacing.control,
  fieldPadding: [0, spacing.unit * 2, 0, spacing.unit * 2] as [number, number, number, number],
  fieldRadius: radii.md,
  settleDelay: terminalGridLayout.settleDelay,
};

const shadows = {
  dropSm: { y: 1, blur: 2, spread: 0, color: 0x00000026 } as Shadow,
  panel: { y: 1, blur: 2, spread: 0, color: 0x0000000d } as Shadow,
  card: { y: 2, blur: 6, spread: -2, color: 0x00000014 } as Shadow,
  popover: { y: 8, blur: 24, spread: -8, color: 0x00000038 } as Shadow,
  // `shadow-xl` is two layers: 0 20px 25px -5px + 0 8px 10px -6px (alphas raised for dark surfaces).
  menu: { y: 20, blur: 25, spread: -5, color: 0x00000033 } as Shadow,
  menuTight: { y: 8, blur: 10, spread: -6, color: 0x0000001a } as Shadow,
  modal: { y: 24, blur: 50, spread: -12, color: 0x0000005c } as Shadow,
  searchModal: { y: 32, blur: 100, spread: -24, color: 0x00000059 } as Shadow,
  dragGhost: { y: 10, blur: 28, spread: -6, color: 0x00000038 } as Shadow,
};

const motion = {
  fast: 150,
  base: 200,
  enter: 240,
  enterSlow: 280,
  panel: 300,
  easeSmooth: [0.16, 1, 0.3, 1] as [number, number, number, number],
  easeOut: [0, 0, 0.2, 1] as [number, number, number, number],
  easeInOut: [0.4, 0, 0.2, 1] as [number, number, number, number],
  easeIn: [0.4, 0, 1, 1] as [number, number, number, number],
};

// The Release notes row hover is jsnircord's Missions row (release_glow.rs); its palette is the accent.
const releaseNotesLayout = {
  width: 520,
  maxHeight: 640,
  viewportInset: spacing.unit * 6,
  layer: 2000,
  padding: spacing.unit * 5,
  compactPadding: spacing.unit * 3,
  sectionGap: spacing.unit * 3,
  icon: 16,
  coverRatio: 1.85,
  coverHeightFraction: 0.42,
  coverAccentMix: 0.12,
  coverCloseInset: spacing.unit * 3,
  coverPlaySize: spacing.unit * 13,
  coverPlayIcon: 20,
  coverPlayHoverScale: 1.05,
  coverTitleSize: typeScale.heading,
  compactAt: 420,
  bulletSize: spacing.unit,
  bulletTop: spacing.unit * 2,
  mediaIconSize: spacing.button,
  // Missions row: hover fade, the inner/outer stops' darkening of the accent, and where the
  // label's ink ends (menu padding + icon + gap, then ~px per character) for the dimmer.
  glowFade: 350,
  glowInner: 0.55,
  glowOuter: 0.82,
  glowInkStart: 34,
  glowCharWidth: 7.2,
};

const restartConfirmLayout = {
  width: 420,
  viewportInset: spacing.unit * 4,
  padding: spacing.unit * 5,
  gap: spacing.unit * 3,
  titleGap: spacing.unit * 2,
  // Version pills: kbd chips in Geist Mono, the target version tinted by the accent.
  chipHeight: spacing.unit * 5.5,
  chipPadding: [0, spacing.unit * 2, 0, spacing.unit * 2] as [number, number, number, number],
  chipGap: spacing.unit * 1.5,
  arrowIcon: 12,
  footerPadding: [spacing.unit * 3, spacing.unit * 5, spacing.unit * 3, spacing.unit * 5] as [number, number, number, number],
  compactAt: 340,
  layer: 2100,
};

// Liquid ASCII progress shader (`updater:liquid-ascii` + `updater:ascii-atlas`).
const updaterProgressLayout = {
  shader: "updater:liquid-ascii",
  atlas: "updater:ascii-atlas",
  glyphCount: 11,
  height: spacing.control,
  cellHeight: 9,
  radius: radii.md,
  compactWidth: spacing.unit * 12,
  compactHeight: spacing.unit * 4,
  compactCellHeight: 8,
  compactRadius: radii.sm,
  footerBarWidth: 168,
  settingsBarWidth: 160,
  popoverBarWidth: 256,
  gap: spacing.unit * 1.5,
  percentMinWidth: spacing.unit * 7,
  emptyDotOpacity: 0.24,
};

// niri window-open (150 ms ease-out-expo, scale 0.5 → 1) and window-close (scale 1 → 0.8);
// easeSmooth is the ease-out-expo curve. Workspaces stack with a gap of 10% of their height
// (niri monitor.rs `workspace_gap`) and the overview zooms the stack to niri's default 0.5.
const tilingMotion = {
  openScale: 0.5,
  closeScale: 0.8,
  duration: 150,
  ease: motion.easeSmooth,
  workspaceGap: 0.1,
  overviewZoom: 0.5,
};

// Physical springs (JSNIR `spring`, engine 958da66) with mass 1. window and workspace are niri's
// critically damped springs (damping = 2·√stiffness, no bounce; niri animations.rs defaults:
// stiffness 800 for window and view movement, 1000 for the workspace switch). overlay is icy's own
// slightly underdamped spring (ζ ≈ 0.68, ~5% overshoot) for palettes, modals and menus.
// A retarget keeps position and velocity; `duration`/`easing`/`bezier` are ignored with a spring.
const niriMotion = {
  window: { stiffness: 800, damping: 56.6 },
  workspace: { stiffness: 1000, damping: 63.2 },
  overlay: { stiffness: 420, damping: 28 },
  // List-picker wheel (`wheelPickerLayout`): fast, slightly underdamped (ζ ≈ 0.91), so held arrow
  // keys glide and a retarget keeps its velocity.
  wheel: { stiffness: 700, damping: 48 },
};

// Approximate settle time of the window spring (niri ends it at -ln(ε)/ω = 9.21/√800 s, ε 1e-4).
// A timer estimate only: the engine integrates the spring itself.
const SPRING_MS = 326;

// Compositor spring shared by the sidebar, the right panel and tiled columns, so every layout change
// (collapse, open, resize, niri scroll) settles with the same physics.

const sidebarMotion = {
  // Shorter than the width spring: the old content is gone before the rail settles.
  fade: motion.enter,
};

function springTransition(property: Property, spring: { stiffness: number; damping: number } = niriMotion.window): Transition {
  return { property, duration: SPRING_MS, spring };
}

function workspaceTransition(property: Property): Transition {
  return springTransition(property, niriMotion.workspace);
}

function smoothTransition(property: Property, duration = motion.base): Transition {
  return {
    property,
    duration,
    easing: "bezier",
    bezier: motion.easeSmooth,
  };
}

const canvasLayout = {
  inset: spacing.unit * 3,
  originX: spacing.unit * 4,
  originY: spacing.toolbar + spacing.unit * 6,
  markerSize: spacing.unit * 2,
  // Dot grid: on-screen pitch stays within [gridStep * dotLod, gridStep / dotLod) by halving or doubling.
  gridStep: spacing.unit * 6,
  dotLod: 0.75,
  dotRadius: spacing.hairline * 2,
  dotAlpha: 0.32,
  dotMask: "canvas:dots",
  // Floating toolbar: the image viewer's bar (`imageViewerLayout`) without its title.
  barPadding: [0, spacing.unit, 0, spacing.unit] as [number, number, number, number],
  barGap: spacing.unit / 2,
  dividerHeight: spacing.unit * 4.5,
  // Fits "100%" in mono caption. The bar must keep "Reset view" inside a half-width tile.
  readoutWidth: spacing.unit * 8,
  gap: spacing.unit,
  noteWidth: spacing.unit * 36,
  noteHeight: spacing.unit * 16,
  notePadding: spacing.unit * 3,
  noteRadius: radii.lg,
  // File nodes: the thumbnail or glyph above a name line and a folder line.
  fileIcon: spacing.unit * 6,
  fileGap: spacing.unit,
  fileLabelHeight: spacing.unit * 10,
  // Selection and drop targets are the only 2px lines (DESIGN.md §5.1).
  selectedEdge: spacing.hairline * 4,
  handleSize: iconButtonLayout.sm.size,
  handleIcon: iconButtonLayout.sm.icon,
  linkWidth: spacing.hairline * 2,
  linkAlpha: 0.55,
  clickSlop: spacing.unit,
  doubleClickMs: 350,
};

// Canvas First: the scrim fades independently; the card expands away from its centre on dismissal.
const canvasFirstOverlay = {
  enterScale: 1.22,
  exitScale: 1.15,
};

// The entrance and exit motion alone, for content that has no surface of its own.
function canvasFirstMotion(): Paint {
  return {
    opacity: 1, scale: 1,
    starting: { opacity: 0, scale: canvasFirstOverlay.enterScale },
    exiting: { opacity: 0, scale: canvasFirstOverlay.exitScale },
    transitions: [smoothTransition("opacity", motion.base), springTransition("scale", niriMotion.overlay)],
  };
}

function canvasFirstCardPaint(): Paint {
  return { ...floatingSurface(true), ...canvasFirstMotion() };
}

function canvasFirstScrimPaint(): Paint {
  return {
    background: withAlpha(palette().backdrop, windowTransparency() > 0 ? glassChrome.scrimAlpha : 1),
    backdropBlur: floatingLayout.backdropBlur, opacity: 1,
    starting: { opacity: 0, backdropBlur: 0 }, exiting: { opacity: 0, backdropBlur: 0 },
    transitions: [smoothTransition("opacity", motion.base), smoothTransition("backdropBlur", motion.base)],
  };
}

// Image viewer (`app/imageviewer.tsx`), PhotoSwipe-style: a bar across the top with no surface of its
// own, the current image centred with its neighbours peeking from the sides, arrows on the stage edges
// and a thumbnail rail at the bottom. The strip slides on the window spring. Zoom is absolute
// (1 = 1:1 pixels) and anchored at the pointer.
const imageViewerLayout = {
  barHeight: spacing.toolbar,
  barPadding: [0, spacing.unit * 4, 0, spacing.unit * 4] as [number, number, number, number],
  barGap: spacing.unit,
  stageTop: spacing.toolbar + spacing.unit * 2,
  stageBottom: spacing.unit * 4 + spacing.unit * 11 + spacing.unit * 2,
  gutter: spacing.unit * 4,
  peekWidth: spacing.unit * 24,
  peekHeightRatio: 0.72,
  peekGap: spacing.unit * 6,
  // Narrower windows drop the peek columns and keep only the gutter.
  peekMinViewport: spacing.unit * 180,
  peekOpacity: 0.42,
  arrowSize: spacing.unit * 10,
  arrowInset: spacing.unit * 4,
  arrowIcon: 18,
  thumbSize: spacing.unit * 11,
  thumbGap: spacing.unit * 2,
  thumbBottom: spacing.unit * 4,
  // Thumbnails kept mounted on each side of the current one.
  thumbRadius: 8,
  readoutWidth: spacing.unit * 14,
  dividerHeight: spacing.unit * 4.5,
  // Image edge kept on screen while panning.
  minVisible: spacing.unit * 16,
  zoomFactor: 1.25,
  maxScale: 8,
  minScaleRatio: 0.25,
  doubleClickScale: 2,
  doubleClickMs: 350,
  clickSlop: spacing.unit,
  panStep: spacing.unit * 20,
  // A horizontal drag past this share of the stage steps to the neighbour; a shorter one springs back.
  swipeRatio: 0.2,
  // A drag past the first or last image moves the strip by this share of the pointer's distance.
  edgeResistance: 0.3,
};

// Menu & popover entrance and exit:
// fade-in-0 zoom-in-95 slide-in-from-<side>-2 (8px), 200ms --ease-smooth;
// fade-out-0 zoom-out-96 on dismissal.
function menuMotion(side: "top" | "bottom" | "left" | "right" = "bottom"): {
  starting: Starting;
  exiting: Starting;
  transitions: Transition[];
} {
  const starting: Starting =
    side === "top"
      ? { opacity: 0, scale: 0.95, y: 8 }
      : side === "left"
        ? { opacity: 0, scale: 0.95, x: 8 }
        : side === "right"
          ? { opacity: 0, scale: 0.95, x: -8 }
          : { opacity: 0, scale: 0.95, y: -8 };
  return {
    starting,
    exiting: { opacity: 0, scale: 0.96 },
    transitions: [
      smoothTransition("opacity", motion.base),
      springTransition("scale", niriMotion.overlay),
      smoothTransition("x", motion.base),
      smoothTransition("y", motion.base),
    ],
  };
}

// Dialog/modal entrance:
// fade-in-0 zoom-in-[0.98] y: 8->0, 300ms (--motion-panel) --ease-smooth.
function dialogMotion(): {
  starting: Starting;
  transitions: Transition[];
} {
  return {
    starting: { opacity: 0, scale: 0.98, y: 8 },
    transitions: [
      smoothTransition("opacity", motion.panel),
      springTransition("scale", niriMotion.overlay),
      smoothTransition("y", motion.panel),
    ],
  };
}

// Tooltip entrance: fade-in-0 zoom-in-95 slide-in 4px from the anchor, 150ms (--motion-fast).
function tooltipMotion(side: Side = "top"): {
  starting: Starting;
  transitions: Transition[];
} {
  const offset = 4;
  const starting: Starting =
    side === "top"
      ? { opacity: 0, scale: 0.95, y: offset }
      : side === "bottom"
        ? { opacity: 0, scale: 0.95, y: -offset }
        : side === "right"
          ? { opacity: 0, scale: 0.95, x: -offset }
          : { opacity: 0, scale: 0.95, x: offset };
  return {
    starting,
    transitions: [
      smoothTransition("opacity", motion.fast),
      smoothTransition("scale", motion.fast),
      smoothTransition("x", motion.fast),
      smoothTransition("y", motion.fast),
    ],
  };
}

// Panel/card fade-in-up entrance: opacity 0->1, y 6->0, 240ms (--motion-enter).
function fadeUpMotion(): {
  starting: Starting;
  transitions: Transition[];
} {
  return {
    starting: { opacity: 0, y: 6 },
    transitions: [
      smoothTransition("opacity", motion.enter),
      smoothTransition("y", motion.enter),
    ],
  };
}

const themeMode = signal<"dark" | "light">("dark");
const themeAccent = signal<AccentName>("blue");
const activeThemeId = signal<string>("icy-dark");
const themesList = signal<ResolvedThemeItem[]>([]);
const themesDirPath = signal<string>("~/.config/icy/themes");
const densityMode = signal<DensityMode>("comfortable");
const terminalFontSize = signal<number>(13);

function densityValue<T>(comfortable: T, compact: T): T {
  return densityMode.value === "compact" ? compact : comfortable;
}

function rowControlHeight(): number {
  return densityValue(30, 26);
}

function settingsRowPadding(): [number, number, number, number] {
  return densityValue([10, 14, 10, 14], [7, 12, 7, 12]);
}

function palette(): ThemePalette {
  const base = themeMode.value === "dark" ? darkPalette : lightPalette;
  const custom = themesList.value.find((t) => t.id === activeThemeId.value);
  if (!custom) {
    return base;
  }
  return {
    ...base,
    appBg: custom.colors.appBg,
    sidebarBg: custom.colors.sidebarBg,
    sidebarActive: custom.colors.sidebarActive,
    panelBg: custom.colors.panelBg,
    cardBg: custom.colors.cardBg,
    kbdBg: custom.colors.kbdBg,
    textPrimary: custom.colors.textPrimary,
    textSecondary: custom.colors.textSecondary,
    textMuted: custom.colors.textMuted,
    border: custom.colors.border,
    highlight: custom.colors.highlight,
    charts: custom.colors.charts,
    graphLanes: custom.colors.graph?.length ? custom.colors.graph : base.graphLanes,
  };
}

// Text selection: the theme's own color when it sets one, otherwise the accent, so it follows
// the accent picker like every other highlight.
function selectionFill(): number {
  const custom = themesList.value.find((t) => t.id === activeThemeId.value)?.colors.selection;
  return custom ?? withAlpha(accent().brand, editorLayout.selectionMix);
}

function accent(): AccentPalette {
  return themeMode.value === "dark"
    ? accentsDark[themeAccent.value]
    : accentsLight[themeAccent.value];
}
