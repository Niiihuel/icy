type CanvasNote = { id: number; x: number; y: number; text: string };
type CanvasLink = { from: number; to: number };
type CanvasBoard = { notes: CanvasNote[]; links: CanvasLink[]; next_id: number };
type CanvasBoardActions = {
  addNote: (x: number, y: number, text: string) => number;
  moveNote: (id: number, x: number, y: number) => void;
  linkNotes: (from: number, to: number) => void;
  removeNote: (id: number) => void;
};

function canvasBoardActions(workspace: string) {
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
  const actions: CanvasBoardActions = {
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
  return {
    actions,
    read: () => board.value,
    setText(id: number, text: string) {
      const state = current();
      requireNote(state, id);
      if (state.notes.find((note) => note.id === id)?.text === text) return;
      save({ ...state, notes: state.notes.map((note) => note.id === id ? { ...note, text } : note) });
    },
  };
}

function canvasGesturesBlocked(): boolean {
  return !!(paletteRequest.value || imageViewer.value || releaseNotesOpen.value || restartConfirmOpen.value || overviewOpen2.value);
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
  if (!camera || canvasGesturesBlocked() || !Number.isFinite(delta) || delta === 0) return;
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

type CanvasPoint = [number, number];

// The renderer has no rotated boxes. Route connections through a shared midpoint with three straight segments.
function CanvasConnection(props: { from: () => CanvasPoint; to: () => CanvasPoint }): Element {
  const segment = (index: number) => {
    const [ax, ay] = props.from();
    const [bx, by] = props.to();
    const mid = (ax + bx) / 2;
    return index === 0 ? [ax, ay, mid, ay] : index === 1 ? [mid, ay, mid, by] : [mid, by, bx, by];
  };
  return <Box style={{ position: "absolute", left: 0, top: 0 }}>
    {[0, 1, 2].map((index) => <Box style={() => {
      const [x, y, endX, endY] = segment(index);
      const width = endX - x;
      const height = endY - y;
      const thickness = canvasLayout.linkWidth;
      return { position: "absolute", left: Math.min(x, endX), top: Math.min(y, endY),
        width: width === 0 && height === 0 ? 0 : Math.max(Math.abs(width), thickness),
        height: Math.max(Math.abs(height), thickness) };
    }} paint={() => ({ background: accent().brand })} />)}
  </Box>;
}

function CanvasView(props: { cwd: string; paintOffset?: () => CanvasPoint; onBoard?: (actions: CanvasBoardActions) => void }): Element {
  const board = canvasBoardActions(props.cwd);
  const { actions } = board;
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
  const selected = signal<number | undefined>(undefined);
  const editing = signal<number | undefined>(undefined);
  const moving = signal<{ id: number; point: CanvasPoint } | undefined>(undefined);
  const connecting = signal<{ id: number; point: CanvasPoint } | undefined>(undefined);
  const saveError = signal("");
  const notes = () => board.read()?.notes ?? [];
  let paneId: number;
  let surfaceId: number;
  let toolbarId: number;
  let draft = "";
  let panStart: CanvasCamera | undefined;
  let panMoved = false;
  let noteStart: { id: number; x: number; y: number; zoom: number } | undefined;
  let linkStart: number | undefined;
  let click: { id?: number; x: number; y: number; time: number } | undefined;
  const noteFont = { family: fontFamilies.sans, size: typeScale.label };
  const mutate = (write: () => void) => {
    try {
      write();
      saveError.value = "";
    } catch (error) {
      saveError.value = String(error);
    }
  };
  effect(() => {
    if (!canvasGesturesBlocked()) return;
    click = panStart = noteStart = linkStart = undefined;
    moving.value = connecting.value = undefined;
  });
  const local = (id: number, event: DragEvent): CanvasPoint => {
    // Taffy coordinates exclude the tiled pane's ancestor paint translation.
    const [ox, oy] = props.paintOffset?.() ?? [0, 0];
    return [event.x - ox - jsnir.columns.x[id], event.y - oy - jsnir.columns.y[id]];
  };
  const boardPoint = (event: DragEvent): CanvasPoint => {
    const [x, y] = local(surfaceId, event);
    const [ox, oy] = origin();
    return [(x - ox) / camera.value.zoom, (y - oy) / camera.value.zoom];
  };
  const contains = (id: number, event: DragEvent) => {
    const [x, y] = local(id, event);
    return x >= 0 && y >= 0 && x < jsnir.columns.width[id] && y < jsnir.columns.height[id];
  };
  const onBoardSurface = (event: DragEvent) => contains(paneId, event) && !contains(toolbarId, event);
  const screenPoint = ([x, y]: CanvasPoint): CanvasPoint => {
    const [ox, oy] = origin();
    const zoom = camera.value.zoom;
    return [ox + x * zoom, oy + y * zoom];
  };
  const notePosition = (note: CanvasNote): CanvasPoint => {
    const preview = moving.value;
    return preview?.id === note.id ? preview.point : [note.x, note.y];
  };
  const noteCenter = (note: CanvasNote): CanvasPoint => {
    const [x, y] = notePosition(note);
    return screenPoint([x + layout.noteWidth / 2, y + layout.noteHeight / 2]);
  };
  const doubleClick = (event: DragEvent, id?: number): boolean => {
    const now = Date.now();
    const matched = click && click.id === id && now - click.time <= layout.doubleClickMs
      && Math.hypot(event.x - click.x, event.y - click.y) <= layout.clickSlop;
    click = matched ? undefined : { id, x: event.x, y: event.y, time: now };
    return !!matched;
  };
  const dragged = (event: DragEvent) => Math.hypot(event.dx, event.dy) > layout.clickSlop;
  const openEditor = (id: number, text: string) => {
    selected.value = id;
    draft = text;
    editing.value = id;
  };
  const commit = (id: number) => {
    if (editing.value !== id || canvasGesturesBlocked()) return;
    mutate(() => {
      board.setText(id, draft);
      editing.value = undefined;
    });
  };
  const pan = (event: DragEvent) => {
    if (canvasGesturesBlocked()) return;
    if (event.phase === "start") {
      panStart = camera.value;
      panMoved = false;
    } else if (event.phase === "move" && panStart) {
      click = undefined;
      panMoved ||= dragged(event);
      camera.value = { ...camera.value, panX: panStart.panX + event.dx, panY: panStart.panY + event.dy };
    } else if (event.phase === "end" && panStart) {
      panStart = undefined;
      if (panMoved || dragged(event) || !onBoardSurface(event)) return;
      selected.value = undefined;
      if (doubleClick(event)) mutate(() => openEditor(actions.addNote(...boardPoint(event), ""), ""));
    }
  };
  const dragNote = (note: CanvasNote, event: DragEvent) => {
    if (canvasGesturesBlocked() || editing.value === note.id) return;
    const id = note.id;
    if (event.phase === "start") {
      selected.value = id;
      noteStart = { id, x: note.x, y: note.y, zoom: camera.value.zoom };
      return;
    }
    if (noteStart?.id !== id) return;
    const point: CanvasPoint = [noteStart.x + event.dx / noteStart.zoom, noteStart.y + event.dy / noteStart.zoom];
    if (event.phase === "move") {
      click = undefined;
      if (moving.value || dragged(event)) moving.value = { id, point };
      return;
    }
    const moved = moving.value !== undefined || dragged(event);
    noteStart = undefined;
    moving.value = undefined;
    if (moved) mutate(() => actions.moveNote(id, ...point));
    else if (onBoardSurface(event) && doubleClick(event, id)) openEditor(id, note.text);
  };
  const dragLink = (id: number, event: DragEvent) => {
    if (canvasGesturesBlocked()) return;
    if (event.phase === "start") {
      click = undefined;
      selected.value = id;
      linkStart = id;
    } else if (linkStart === id && event.phase === "move") {
      if (dragged(event)) connecting.value = { id, point: boardPoint(event) };
    } else if (linkStart === id && event.phase === "end") {
      linkStart = undefined;
      connecting.value = undefined;
      if (!dragged(event) || !onBoardSurface(event)) return;
      const [x, y] = boardPoint(event);
      const target = [...notes()].reverse().find((note) => x >= note.x && x < note.x + layout.noteWidth
        && y >= note.y && y < note.y + layout.noteHeight);
      if (!target || target.id === id || board.read()?.links.some(({ from, to }) =>
        (from === id && to === target.id) || (to === id && from === target.id))) return;
      mutate(() => actions.linkNotes(id, target.id));
    }
  };
  const toolbar = (action: () => void) => () => {
    if (canvasGesturesBlocked()) return;
    click = undefined;
    action();
  };
  const deleteSelected = toolbar(() => {
    const id = selected.value;
    if (id === undefined) return;
    mutate(() => {
      actions.removeNote(id);
      if (editing.value === id) editing.value = undefined;
      selected.value = undefined;
    });
  });
  return (
    <Box ref={(id) => { paneId = id; }}
      style={{ grow: 1, minWidth: 0, minHeight: 0, clip: true, align: "center", padding: layout.inset }}
      paint={() => ({ background: palette().appBg })}
      onHover={(inside) => {
        if (inside) {
          hoveredCanvas = camera;
          requestHost({ type: "canvasHover", on: true });
        } else leave();
      }}>
      <Box ref={(id) => { surfaceId = id; }}
        style={() => ({ position: "absolute", left: 0, top: 0, width: viewportSize.value[0], height: viewportSize.value[1] })}
        paint={{ cursor: "grab", active: { cursor: "grabbing" } }} onDrag={pan}>
        <CanvasGrid origin={origin} step={() => layout.gridStep * camera.value.zoom} />
        <Row style={() => ({ position: "absolute", left: origin()[0], top: origin()[1], align: "center", gap: layout.gap })}>
          <Box style={{ width: layout.markerSize, height: layout.markerSize }}
            paint={() => ({ background: accent().brandText, radius: radii.sm })} />
          <Text font={{ family: fontFamilies.sans, size: typeScale.label }}
            paint={() => ({ color: palette().textSecondary })}>Workspace origin</Text>
        </Row>
        <For each={() => board.read()?.links ?? []} key={({ from, to }) => `${from}:${to}`}>
          {(link) => {
            const center = (id: number) => noteCenter(notes().find((note) => note.id === id)!);
            return <CanvasConnection from={() => center(link().from)} to={() => center(link().to)} />;
          }}
        </For>
        <Dynamic value={() => connecting.value?.id} style={{ position: "absolute", left: 0, top: 0 }}>
          {(id) => id === undefined ? <Box /> : <CanvasConnection
            from={() => noteCenter(notes().find((note) => note.id === id)!)}
            to={() => screenPoint(connecting.value?.point ?? [0, 0])} />}
        </Dynamic>
        <For each={notes} key={(note) => note.id}>
          {(note) => {
            const id = note().id;
            return <Box style={() => {
              const [x, y] = screenPoint(notePosition(note()));
              const zoom = camera.value.zoom;
              return { position: "absolute", left: x, top: y, width: layout.noteWidth * zoom,
                height: layout.noteHeight * zoom, padding: layout.notePadding, clip: true };
            }} paint={() => ({ background: palette().cardBg, radius: layout.noteRadius,
              edge: selected.value === id ? accent().brand : palette().border, edgeWidth: spacing.hairline,
              cursor: "grab", active: { cursor: "grabbing" } })}
            onDrag={(event) => dragNote(note(), event)}>
              <Dynamic value={() => editing.value === id} style={{ grow: 1, minHeight: 0,
                margin: [0, layout.handleSize, 0, 0] }}>
                {(on) => on ? <Box style={{ grow: 1, minHeight: 0 }} onDismiss={() => commit(id)}>
                  <TextInput style={{ grow: 1, minHeight: 0 }} autoFocus multiline value={draft}
                    onChange={(text) => { if (!canvasGesturesBlocked()) draft = text; }}
                    placeholder="Write a note…" placeholderColor={palette().textSecondary}
                    font={noteFont} paint={() => ({ color: palette().textPrimary })} />
                </Box> : <Text lines={2} font={noteFont}
                  paint={() => ({ color: palette().textPrimary })}>{() => note().text || "Empty note"}</Text>}
              </Dynamic>
              <Box style={() => ({ position: "absolute", top: 0, left: layout.noteWidth * camera.value.zoom - layout.handleSize,
                width: layout.handleSize, height: layout.handleSize, align: "center", justify: "center" })}
                paint={() => ({ cursor: "grab", hover: { background: chromeHighlight() }, radius: layout.noteRadius,
                  a11y: { label: "Connect note" } })} onDrag={(event) => dragLink(id, event)}>
                <Text font={noteFont} paint={() => ({ color: accent().brandText })}>↗</Text>
              </Box>
            </Box>;
          }}
        </For>
      </Box>
      <Row ref={(id) => { toolbarId = id; }}
        style={{ height: spacing.toolbar, padding: layout.barPadding, gap: layout.gap, align: "center" }}
        onPress={toolbar(() => {})} paint={canvasFirstCardPaint}>
        <CanvasCameraButton label="−" hint="Zoom out" onPress={toolbar(() => stepCanvasZoom(camera, -1))} />
        <Box style={{ width: layout.readoutWidth, align: "center" }}>
          <Text font={{ family: fontFamilies.mono, size: typeScale.caption }} paint={() => ({ color: palette().textPrimary })}>
            {() => `${Math.round(camera.value.zoom * 100)}%`}
          </Text>
        </Box>
        <CanvasCameraButton label="+" hint="Zoom in" onPress={toolbar(() => stepCanvasZoom(camera, 1))} />
        <CanvasCameraButton label="Reset view" hint="Reset view" onPress={toolbar(() => { camera.value = initialCanvasCamera; })} />
        <Show when={() => selected.value !== undefined}>
          {() => <CanvasCameraButton label="Delete" hint="Delete selected note" onPress={deleteSelected} />}
        </Show>
      </Row>
      <Show when={() => !!saveError.value}>
        {() => <Text font={noteFont} paint={() => ({ color: palette().textSecondary })}>{saveError}</Text>}
      </Show>
    </Box>
  );
}
