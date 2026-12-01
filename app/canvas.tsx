// A card is a text note, a file node when `file` is set (its path is relative to the workspace), or a
// session node when `session` is set: the CLI and folder that identify a session across launches.
type CanvasSessionRef = { cli: string; cwd: string };
type CanvasNote = { id: number; x: number; y: number; text: string; file?: string; session?: CanvasSessionRef };
type CanvasLink = { from: number; to: number };
type CanvasBoard = { notes: CanvasNote[]; links: CanvasLink[]; next_id: number };
type CanvasBoardActions = {
  addNote: (x: number, y: number, text: string) => number;
  addFile: (x: number, y: number, file: string) => number;
  addSession: (x: number, y: number, session: CanvasSessionRef) => number;
  moveNote: (id: number, x: number, y: number) => void;
  linkNotes: (from: number, to: number) => void;
  removeNote: (id: number) => void;
};

// Absolute paths key the viewer and preview caches, so a file never shares a key with a
// terminal path that happens to be spelled the same way.
function canvasFileAbsolute(file: string, cwd: string): string {
  if (/^([\/\\]|[A-Za-z]:[\/\\])/.test(file)) return file;
  return `${cwd.replace(/[\/\\]+$/, "")}/${file}`;
}

// Same extensions as `icy_core::links::is_image_path`: these open in the image viewer.
function canvasIsImage(file: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg)$/i.test(file);
}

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
  const insert = (note: Omit<CanvasNote, "id">) => {
    const state = current();
    const id = state.next_id;
    if (!Number.isSafeInteger(id + 1)) throw new Error("Canvas note IDs are exhausted");
    save({ ...state, notes: [...state.notes, { id, ...note }], next_id: id + 1 });
    return id;
  };
  const actions: CanvasBoardActions = {
    addNote(x, y, text) {
      return insert({ x, y, text });
    },
    addFile(x, y, file) {
      if (!file.trim()) throw new Error("Canvas file nodes need a path");
      return insert({ x, y, text: "", file });
    },
    addSession(x, y, session) {
      if (!session.cli.trim() || !session.cwd.trim()) throw new Error("Canvas session nodes need a CLI and a folder");
      return insert({ x, y, text: "", session });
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

// One tile carries the pitch, phase and dot size; Rust (`canvas_dots.rs`) repeats it across the pane clip.
function CanvasDots(props: { origin: () => [number, number]; zoom: () => number }): Element {
  const layout = canvasLayout;
  const step = () => {
    let pitch = layout.gridStep * props.zoom();
    while (pitch < layout.gridStep * layout.dotLod) pitch *= 2;
    while (pitch >= layout.gridStep / layout.dotLod) pitch /= 2;
    return pitch;
  };
  // Wrapped into the first cell so the tile never leaves the viewport and gets culled.
  const phase = (axis: number) => {
    const pitch = step();
    return (((props.origin()[axis] - pitch / 2) % pitch) + pitch) % pitch;
  };
  return <Box style={() => ({ position: "absolute", left: phase(0), top: phase(1), width: step(), height: step() })}
    paint={() => ({ mask: layout.dotMask, radius: layout.dotRadius,
      background: withAlpha(palette().textMuted, layout.dotAlpha) })} />;
}

type CanvasPoint = [number, number];

// The renderer has no rotated boxes. Route connections through a shared midpoint with three straight segments.
function CanvasConnection(props: { from: () => CanvasPoint; to: () => CanvasPoint; color: () => number }): Element {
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
    }} paint={() => ({ background: props.color() })} />)}
  </Box>;
}

// The body of a file node: the image's fitted thumbnail (or a file glyph), then the name and folder.
// The card scales with the camera but its padding does not, so the thumbnail box is sized in pixels.
function CanvasFileBody(props: { file: () => string; cwd: string; zoom: () => number }): Element {
  const layout = canvasLayout;
  const absolute = () => canvasFileAbsolute(props.file(), props.cwd);
  const folder = () => {
    const file = props.file();
    const cut = Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
    return cut > 0 ? file.slice(0, cut) : "";
  };
  if (canvasIsImage(props.file())) requestImagePreview(absolute(), { cwd: props.cwd });
  const well = (): [number, number] => [
    Math.max(1, layout.noteWidth * props.zoom() - layout.notePadding * 2),
    Math.max(1, layout.noteHeight * props.zoom() - layout.notePadding * 2 - layout.fileLabelHeight),
  ];
  const thumbSize = (): [number, number] => {
    const entry = fileImage(absolute());
    if (!entry) return [0, 0];
    const [w, h] = well();
    const scale = Math.min(1, w / Math.max(1, entry.width), h / Math.max(1, entry.height));
    return [Math.max(1, Math.round(entry.width * scale)), Math.max(1, Math.round(entry.height * scale))];
  };
  return (
    <Column style={{ grow: 1, minHeight: 0, gap: layout.fileGap }}>
      <Box style={{ grow: 1, minHeight: 0, align: "center", justify: "center" }}>
        <Show when={() => canvasIsImage(props.file()) && !!fileImage(absolute())}>
          {() => (
            <Box style={() => {
              const [w, h] = thumbSize();
              return { width: w, height: h, shrink: 0 };
            }} paint={() => ({ radius: radii.md })}>
              <Image source={() => fileImage(absolute())?.key ?? ""} style={{ grow: 1 }} />
            </Box>
          )}
        </Show>
        <Show when={() => !canvasIsImage(props.file())}>
          {() => <Glyph name="file" size={layout.fileIcon} color={() => palette().textSecondary} />}
        </Show>
        <Show when={() => canvasIsImage(props.file()) && !fileImage(absolute())}>
          {() => <Glyph name="image" size={layout.fileIcon} color={() => palette().textMuted} />}
        </Show>
      </Box>
      <Text lines={1} font={{ family: fontFamilies.sans, size: typeScale.label }}
        paint={() => ({ color: palette().textPrimary })}>{() => basename(props.file())}</Text>
      <Text lines={1} font={{ family: fontFamilies.mono, size: typeScale.caption }}
        paint={() => ({ color: palette().textMuted })}>{() => folder() || "Workspace root"}</Text>
    </Column>
  );
}

// The running session a card stands for: the first alive one with the same CLI and folder.
function canvasLiveSession(ref: CanvasSessionRef) {
  return sessionsState.value.items.find((s) => s.alive && s.cli === ref.cli && s.cwd === ref.cwd);
}

// The body of a session node: the CLI's icon (dimmed when no such session runs) with its state, then
// the title and the folder. The state is one word so it fits beside the icon on a narrow card.
function CanvasSessionBody(props: { session: () => CanvasSessionRef }): Element {
  const layout = canvasLayout;
  const live = () => canvasLiveSession(props.session());
  const cliName = () => {
    const { cli } = props.session();
    return cli === "terminal" ? "Terminal" : configState.value.clis.find((item) => item.id === cli)?.name ?? cli;
  };
  const title = () => {
    const ref = props.session();
    if (ref.cli === "terminal") return basename(ref.cwd) || "Terminal";
    const running = live();
    return running ? cleanTitle(running.title) : cliName();
  };
  return (
    <Column style={{ grow: 1, minHeight: 0, gap: layout.fileGap }}>
      <Box style={{ grow: 1, minHeight: 0, align: "center", justify: "center" }}>
        <Row style={{ align: "center", gap: layout.fileGap }}>
          <Image source={() => "cli:" + props.session().cli}
            style={{ width: layout.fileIcon, height: layout.fileIcon, shrink: 0 }}
            paint={() => ({ opacity: live() ? 1 : controlState.disabledOpacity, transitions: [smoothTransition("opacity", motion.fast)] })} />
          <Text font={{ family: fontFamilies.mono, size: typeScale.caption }}
            paint={() => ({ color: live() ? palette().textSecondary : palette().textMuted })}>
            {() => live() ? "Running" : "Stopped"}
          </Text>
        </Row>
      </Box>
      <Text lines={1} font={{ family: fontFamilies.sans, size: typeScale.label }}
        paint={() => ({ color: palette().textPrimary })}>{title}</Text>
      <Text lines={1} font={{ family: fontFamilies.mono, size: typeScale.caption }}
        paint={() => ({ color: palette().textMuted })}>
        {() => basename(props.session().cwd) || props.session().cwd}
      </Text>
    </Column>
  );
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
    else if (!onBoardSurface(event)) return;
    else if (note.session !== undefined) openSessionNode(note.session);
    else if (note.file !== undefined) openFileNode(note);
    else if (doubleClick(event, id)) openEditor(id, note.text);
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
  // Where a new card lands: the middle of the visible board.
  const centerCard = (): CanvasPoint => {
    const zoom = camera.value.zoom;
    const [ox, oy] = origin();
    return [
      (jsnir.columns.width[paneId] / 2 - ox) / zoom - layout.noteWidth / 2,
      (jsnir.columns.height[paneId] / 2 - oy) / zoom - layout.noteHeight / 2,
    ];
  };
  const addNoteAtCenter = toolbar(() => {
    const [x, y] = centerCard();
    mutate(() => openEditor(actions.addNote(x, y, ""), ""));
  });
  // The palette offers the sessions and files to add; the new card is selected so it can be moved at once.
  const addItemAtCenter = toolbar(() => {
    const [x, y] = centerCard();
    openPalette({
      mode: "canvas-add",
      cwd: props.cwd,
      onPick: (pick) => mutate(() => {
        selected.value = pick.kind === "file"
          ? actions.addFile(x, y, pick.path)
          : actions.addSession(x, y, { cli: pick.cli, cwd: pick.cwd });
      }),
    });
  });
  // A running session is focused. A session that is not running starts from its folder, through the launcher.
  const openSessionNode = (session: CanvasSessionRef) => {
    const running = canvasLiveSession(session);
    if (running) {
      focusTile(running.id);
      return;
    }
    const label = session.cli === "terminal" ? "Terminal"
      : configState.value.clis.find((item) => item.id === session.cli)?.name ?? session.cli;
    openPalette({
      mode: "folder",
      cwd: session.cwd,
      target: { kind: "session", label, cliId: session.cli === "terminal" ? undefined : session.cli },
    });
  };
  // A file node opens its file; image nodes open the viewer over every image card, in board order.
  const openFileNode = (note: CanvasNote) => {
    const file = note.file;
    if (file === undefined) return;
    if (!canvasIsImage(file)) {
      openFile(file, undefined, props.cwd);
      return;
    }
    const paths = [...new Set(notes().flatMap((card) => card.file !== undefined && canvasIsImage(card.file)
      ? [canvasFileAbsolute(card.file, props.cwd)] : []))];
    for (const path of paths) requestImagePreview(path, { cwd: props.cwd });
    openImageViewer(paths.map((path) => ({ key: "", width: 0, height: 0, path })),
      Math.max(0, paths.indexOf(canvasFileAbsolute(file, props.cwd))));
  };
  const linkColor = (from: number, to: number) => selected.value === from || selected.value === to
    ? accent().brand : withAlpha(palette().textMuted, layout.linkAlpha);
  const divider = () => <Box style={{ width: spacing.hairline * 2, height: layout.dividerHeight,
    margin: [0, layout.gap, 0, layout.gap] }} paint={() => ({ background: palette().border })} />;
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
      paint={() => ({ background: windowUnderlay(palette().appBg) })}
      onHover={(inside) => {
        if (inside) {
          hoveredCanvas = camera;
          requestHost({ type: "canvasHover", on: true });
        } else leave();
      }}>
      <Box ref={(id) => { surfaceId = id; }}
        style={() => ({ position: "absolute", left: 0, top: 0, width: viewportSize.value[0], height: viewportSize.value[1] })}
        paint={{ cursor: "grab", active: { cursor: "grabbing" } }} onDrag={pan}>
        <CanvasDots origin={origin} zoom={() => camera.value.zoom} />
        <Row style={() => ({ position: "absolute", left: origin()[0], top: origin()[1], align: "center", gap: layout.gap })}>
          <Box style={{ width: layout.markerSize, height: layout.markerSize }}
            paint={() => ({ background: accent().brandText, radius: radii.sm })} />
          <Text font={{ family: fontFamilies.mono, size: typeScale.caption }}
            paint={() => ({ color: palette().textMuted })}>{basename(props.cwd)}</Text>
        </Row>
        <For each={() => board.read()?.links ?? []} key={({ from, to }) => `${from}:${to}`}>
          {(link) => {
            const center = (id: number) => noteCenter(notes().find((note) => note.id === id)!);
            return <CanvasConnection from={() => center(link().from)} to={() => center(link().to)}
              color={() => linkColor(link().from, link().to)} />;
          }}
        </For>
        <Dynamic value={() => connecting.value?.id} style={{ position: "absolute", left: 0, top: 0 }}>
          {(id) => id === undefined ? <Box /> : <CanvasConnection
            from={() => noteCenter(notes().find((note) => note.id === id)!)}
            to={() => screenPoint(connecting.value?.point ?? [0, 0])} color={() => accent().brand} />}
        </Dynamic>
        <For each={notes} key={(note) => note.id}>
          {(note) => {
            const id = note().id;
            return <Box style={() => {
              const [x, y] = screenPoint(notePosition(note()));
              const zoom = camera.value.zoom;
              return { position: "absolute", left: x, top: y, width: layout.noteWidth * zoom,
                height: layout.noteHeight * zoom, padding: layout.notePadding, clip: true };
            }} paint={() => {
              const isSelected = selected.value === id;
              return { ...popupMaterial(palette().cardBg), radius: layout.noteRadius,
                edge: isSelected ? accent().brand : palette().border,
                edgeWidth: isSelected ? layout.selectedEdge : spacing.hairline,
                shadows: [moving.value?.id === id ? shadows.dragGhost : shadows.card],
                hover: isSelected ? undefined : { edge: hoverBorder() },
                transitions: [smoothTransition("edge", motion.fast)],
                cursor: "grab", active: { cursor: "grabbing" } };
            }}
            onDrag={(event) => dragNote(note(), event)}>
              <Dynamic value={() => (note().session ? "session" : note().file !== undefined ? "file" : "note")}
                style={{ grow: 1, minHeight: 0, margin: [0, layout.handleSize, 0, 0] }}>
                {(kind) => kind === "session"
                  ? <CanvasSessionBody session={() => note().session ?? { cli: "", cwd: "" }} />
                  : kind === "file"
                  ? <CanvasFileBody file={() => note().file ?? ""} cwd={props.cwd} zoom={() => camera.value.zoom} />
                  : <Dynamic value={() => editing.value === id} style={{ grow: 1, minHeight: 0 }}>
                {(on) => on ? <Box style={{ grow: 1, minHeight: 0 }} onDismiss={() => commit(id)}>
                  <TextInput style={{ grow: 1, minHeight: 0 }} autoFocus multiline value={draft}
                    onChange={(text) => { if (!canvasGesturesBlocked()) draft = text; }}
                    placeholder="Write a note…" placeholderColor={palette().textSecondary}
                    font={noteFont} paint={() => ({ color: palette().textPrimary })} />
                </Box> : <Text lines={2} font={noteFont}
                  paint={() => ({ color: note().text ? palette().textPrimary : palette().textMuted })}>
                  {() => note().text || "Empty note"}</Text>}
              </Dynamic>}
              </Dynamic>
              <Box style={() => ({ position: "absolute", top: 0, left: layout.noteWidth * camera.value.zoom - layout.handleSize,
                width: layout.handleSize, height: layout.handleSize, align: "center", justify: "center" })}
                paint={{ cursor: "pointer", a11y: { role: "button", label: "Connect note" } }}
                onDrag={(event) => dragLink(id, event)}>
                <Glyph name="share" size={layout.handleIcon} color={() => palette().textMuted}
                  hover={() => accent().brandText} />
              </Box>
            </Box>;
          }}
        </For>
      </Box>
      <Show when={() => notes().length === 0 && !!board.read()}>
        {() => <Box style={{ position: "absolute", left: 0, top: 0, width: viewportSize.value[0],
          height: viewportSize.value[1], align: "center", justify: "center" }}>
          <EmptyState compact centered title="Empty canvas" detail="Double-click anywhere or use Add note." />
        </Box>}
      </Show>
      <Row ref={(id) => { toolbarId = id; }}
        style={{ height: spacing.toolbar, padding: layout.barPadding, gap: layout.barGap, align: "center" }}
        onPress={toolbar(() => {})} paint={floatingSurface}>
        <IconButton side="bottom" icon="plus" label="Add note" onPress={addNoteAtCenter} />
        <IconButton side="bottom" icon="file" label="Add file or session" onPress={addItemAtCenter} />
        <IconButton side="bottom" icon="zoom-out" label="Zoom out" onPress={toolbar(() => stepCanvasZoom(camera, -1))} />
        <Box style={{ width: layout.readoutWidth, align: "center" }}
          onPress={toolbar(() => setCanvasZoom(camera, 1))}
          paint={{ cursor: "pointer", a11y: { role: "button", label: "Zoom to 100%" } }}>
          <Text font={{ family: fontFamilies.mono, size: typeScale.caption }} paint={() => ({ color: palette().textPrimary })}>
            {() => `${Math.round(camera.value.zoom * 100)}%`}
          </Text>
        </Box>
        <IconButton side="bottom" icon="zoom-in" label="Zoom in" onPress={toolbar(() => stepCanvasZoom(camera, 1))} />
        <IconButton side="bottom" icon="home" label="Reset view" onPress={toolbar(() => { camera.value = initialCanvasCamera; })} />
        <Show when={() => selected.value !== undefined}>
          {() => <Row style={{ align: "center" }}>
            {divider()}
            <IconButton side="bottom" icon="trash" label="Delete note" onPress={deleteSelected} />
          </Row>}
        </Show>
      </Row>
      <Show when={() => !!saveError.value}>
        {() => <Text style={{ margin: [layout.gap, 0, 0, 0] }} font={{ family: fontFamilies.sans, size: typeScale.caption }}
          paint={() => ({ color: palette().textSecondary })}>{saveError}</Text>}
      </Show>
    </Box>
  );
}
