type CanvasNote = { id: number; x: number; y: number; text: string };
type CanvasLink = { from: number; to: number };
type CanvasBoard = { notes: CanvasNote[]; links: CanvasLink[]; next_id: number };
type CanvasBoardActions = {
  addNote: (x: number, y: number, text: string) => number;
  moveNote: (id: number, x: number, y: number) => void;
  linkNotes: (from: number, to: number) => void;
  removeNote: (id: number) => void;
};

function canvasBoardActions(workspace: string): CanvasBoardActions {
  const board = signal<CanvasBoard | undefined>(undefined);
  let loadError: unknown;
  try {
    board.value = JSON.parse(jsnirRequest(JSON.stringify({ type: "canvasLoad", workspace })));
  } catch (error) {
    loadError = error;
  }
  const current = (): CanvasBoard => {
    if (!board.value) throw loadError ?? new Error("Canvas board is unavailable");
    return board.value;
  };
  const save = (next: CanvasBoard) => {
    jsnirRequest(JSON.stringify({ type: "canvasSave", workspace, board: next }));
    board.value = next;
  };
  const requireNote = (state: CanvasBoard, id: number) => {
    if (!state.notes.some((note) => note.id === id)) throw new Error(`Unknown canvas note ${id}`);
  };
  return {
    addNote(x, y, text) {
      const state = current();
      const id = state.next_id;
      if (!Number.isSafeInteger(id + 1)) throw new Error("Canvas note IDs are exhausted");
      save({ ...state, notes: [...state.notes, { id, x, y, text }], next_id: id + 1 });
      return id;
    },
    moveNote(id, x, y) {
      const state = current();
      requireNote(state, id);
      save({ ...state, notes: state.notes.map((note) => note.id === id ? { ...note, x, y } : note) });
    },
    linkNotes(from, to) {
      const state = current();
      save({ ...state, links: [...state.links, { from, to }] });
    },
    removeNote(id) {
      const state = current();
      requireNote(state, id);
      save({ ...state, notes: state.notes.filter((note) => note.id !== id),
        links: state.links.filter((link) => link.from !== id && link.to !== id) });
    },
  };
}

// Canvas cameras are retained by directory for this app session only.
type CanvasCamera = { panX: number; panY: number; zoom: number };
const initialCanvasCamera: CanvasCamera = { panX: 0, panY: 0, zoom: 1 };
const canvasZoomPresets = [0.4, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];
const descendingCanvasZoomPresets = [...canvasZoomPresets].reverse();
const canvasWheelStep = 40; // Host logical pixels per wheel notch.
const canvasCameras = new Map<string, Signal<CanvasCamera>>();
let hoveredCanvas: Signal<CanvasCamera> | undefined;

function canvasCamera(cwd: string): Signal<CanvasCamera> {
  let camera = canvasCameras.get(cwd);
  if (!camera) {
    camera = signal(initialCanvasCamera);
    canvasCameras.set(cwd, camera);
  }
  return camera;
}

function setCanvasZoom(camera: Signal<CanvasCamera>, zoom: number): void {
  camera.value = { ...camera.value, zoom: Math.min(2.5, Math.max(0.4, zoom)) };
}

function stepCanvasZoom(camera: Signal<CanvasCamera>, direction: 1 | -1): void {
  const zoom = camera.value.zoom;
  const next = direction > 0 ? canvasZoomPresets.find((preset) => preset > zoom)
    : descendingCanvasZoomPresets.find((preset) => preset < zoom);
  if (next !== undefined) setCanvasZoom(camera, next);
}

function zoomHoveredCanvas(gesture: "canvasWheel" | "canvasPinch", delta: number): void {
  const camera = hoveredCanvas;
  if (!camera || !Number.isFinite(delta) || delta === 0) return;
  const change = gesture === "canvasWheel" ? delta / canvasWheelStep * 0.25 : delta;
  setCanvasZoom(camera, camera.value.zoom + change);
}

function CanvasGrid(props: { origin: () => [number, number]; step: () => number }): Element {
  const layout = canvasLayout;
  const phase = (axis: number) => ((props.origin()[axis] % props.step()) + props.step()) % props.step();
  const lines = (axis: number) => () => Array.from({ length: Math.ceil(viewportSize.value[axis] / props.step()) }, (_, i) => i);
  const ink = () => ({ background: withAlpha(palette().border, layout.gridAlpha) });
  return (
    <Box style={{ position: "absolute", left: 0, top: 0 }}>
      <For each={lines(0)} key={(line) => line}>
        {(line) => <Box style={() => ({ position: "absolute", left: phase(0) + line() * props.step(), top: 0,
          width: layout.gridWidth, height: viewportSize.value[1] })} paint={ink} />}
      </For>
      <For each={lines(1)} key={(line) => line}>
        {(line) => <Box style={() => ({ position: "absolute", left: 0, top: phase(1) + line() * props.step(),
          width: viewportSize.value[0], height: layout.gridWidth })} paint={ink} />}
      </For>
    </Box>
  );
}

function CanvasCameraButton(props: { label: string; hint: string; onPress: () => void }): Element {
  const layout = canvasLayout;
  return (
    <Box style={{ minWidth: layout.controlHeight, height: layout.controlHeight, padding: [0, layout.gap, 0, layout.gap],
      align: "center", justify: "center" }} onPress={props.onPress}
      paint={() => ({ radius: layout.controlRadius, cursor: "pointer", a11y: { role: "button", label: props.hint },
        hover: { background: chromeHighlight() }, transitions: [smoothTransition("background", layout.controlMotion)] })}>
      <Text font={{ family: fontFamilies.sans, size: typeScale.label }} paint={() => ({ color: palette().textPrimary })}>
        {props.label}
      </Text>
    </Box>
  );
}

function CanvasView(props: { cwd: string; onBoard?: (actions: CanvasBoardActions) => void }): Element {
  const actions = canvasBoardActions(props.cwd);
  props.onBoard?.(actions);
  const layout = canvasLayout;
  const camera = canvasCamera(props.cwd);
  const origin = (): [number, number] => {
    const { zoom, panX, panY } = camera.value;
    return [layout.originX * zoom + panX, layout.originY * zoom + panY];
  };
  const leave = () => {
    if (hoveredCanvas !== camera) return;
    hoveredCanvas = undefined;
    requestHost({ type: "canvasHover", on: false });
  };
  onCleanup(leave);
  let dragStart = initialCanvasCamera;
  const pan = (event: DragEvent) => {
    if (event.phase === "start") dragStart = camera.value;
    if (event.phase === "move") camera.value = { ...camera.value,
      panX: dragStart.panX + event.dx, panY: dragStart.panY + event.dy };
  };
  return (
    <Box style={{ grow: 1, minWidth: 0, minHeight: 0, clip: true, align: "center", padding: layout.inset }}
      paint={() => ({ background: palette().appBg })}
      onHover={(inside) => {
        if (inside) {
          hoveredCanvas = camera;
          requestHost({ type: "canvasHover", on: true });
        } else leave();
      }}>
      <Box style={() => ({ position: "absolute", left: 0, top: 0, width: viewportSize.value[0], height: viewportSize.value[1] })}
        paint={{ cursor: "grab", active: { cursor: "grabbing" } }} onDrag={pan}>
        <CanvasGrid origin={origin} step={() => layout.gridStep * camera.value.zoom} />
        <Row style={() => ({ position: "absolute", left: origin()[0], top: origin()[1], align: "center", gap: layout.gap })}>
          <Box style={{ width: layout.markerSize, height: layout.markerSize }}
            paint={() => ({ background: accent().brandText, radius: radii.sm })} />
          <Text font={{ family: fontFamilies.sans, size: typeScale.label }}
            paint={() => ({ color: palette().textSecondary })}>Workspace origin</Text>
        </Row>
      </Box>
      <Row style={{ height: spacing.toolbar, padding: layout.barPadding, gap: layout.gap, align: "center" }}
        onPress={() => {}} paint={canvasFirstCardPaint}>
        <CanvasCameraButton label="−" hint="Zoom out" onPress={() => stepCanvasZoom(camera, -1)} />
        <Box style={{ width: layout.readoutWidth, align: "center" }}>
          <Text font={{ family: fontFamilies.mono, size: typeScale.caption }} paint={() => ({ color: palette().textPrimary })}>
            {() => `${Math.round(camera.value.zoom * 100)}%`}
          </Text>
        </Box>
        <CanvasCameraButton label="+" hint="Zoom in" onPress={() => stepCanvasZoom(camera, 1)} />
        <CanvasCameraButton label="Reset view" hint="Reset view" onPress={() => { camera.value = initialCanvasCamera; }} />
      </Row>
    </Box>
  );
}
