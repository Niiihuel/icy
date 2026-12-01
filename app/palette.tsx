// Every launcher entry point shares this modal. A launch target may need a folder, not a second choice.
type PaletteMode = "launcher" | "sessions" | "new-session" | "folder" | "workspaces" | "canvas-add";
type LauncherTarget = { kind: "project" } | { kind: "session"; label: string; cliId?: string };
// What `canvas-add` hands back: a workspace file (relative to `cwd`) or a session's CLI and folder.
type CanvasPick = { kind: "file"; path: string } | { kind: "session"; cli: string; cwd: string };
interface PaletteRequest {
  mode: PaletteMode;
  cwd: string;
  target?: LauncherTarget;
  onPick?: (pick: CanvasPick) => void;
}

type PaletteResult = {
  key: string;
  icon: string;
  image?: string;
  label: string;
  detail?: string;
} & ({ onSelect: () => void; target?: never } | { target: LauncherTarget; onSelect?: never });

interface PaletteGroup {
  label: string;
  results: PaletteResult[];
}

// A wheel item: a section heading (skipped by the keyboard) or a result.
type PaletteRow = { key: string; selectable: false; heading: string } | { key: string; selectable: true; result: PaletteResult };

const paletteRequest = signal<PaletteRequest | null>(null);
let paletteKeyHandler: ((action: string) => void) | undefined;

function togglePalette(mode: "launcher" | "sessions" | "workspaces"): void {
  if (activeNav.value !== "agents") return;
  if (paletteRequest.value?.mode === mode) {
    closePalette();
    return;
  }
  openPalette({ mode, cwd: workspacePath.value });
}

function openPalette(request: PaletteRequest): void {
  if (imageViewer.value || releaseNotesOpen.value || restartConfirmOpen.value) return;
  if (!paletteRequest.value) requestHost({ type: "paletteKeys", on: true });
  paletteRequest.value = request;
}

function showProjectDialog(mode: "session" | "add", path?: string, cliId?: string): void {
  const cwd = path ?? workspacePath.value;
  if (mode === "add") openPalette({ mode: "folder", cwd, target: { kind: "project" } });
  else if (cliId) {
    const label = configState.value.clis.find((cli) => cli.id === cliId)?.name ?? cliId;
    openPalette({ mode: "folder", cwd, target: { kind: "session", label, cliId } });
  } else openPalette({ mode: "new-session", cwd });
}

function closePalette(): void {
  paletteRequest.value = null;
  requestHost({ type: "paletteKeys", on: false });
}

function paletteMatches(query: string, ...values: string[]): boolean {
  const haystack = values.join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).every((part) => haystack.includes(part));
}

function paletteSessions(query: string, recent = false): PaletteResult[] {
  const items = sessionsState.value.items;
  return (recent ? items.filter((session) => session.alive).sort((a, b) => b.id - a.id)
    .slice(0, launcherLayout.recentLimit) : items)
    .filter((s) => paletteMatches(query, cleanTitle(s.title), s.cli, s.cwd))
    .map((s) => ({
      key: `session:${s.id}`,
      icon: "square-terminal",
      image: "cli:" + s.cli,
      label: s.cli === "terminal" ? basename(s.cwd) || "Terminal" : cleanTitle(s.title),
      detail: s.cwd,
      onSelect: () => focusTile(s.id),
    }));
}

function launcherAgents(q: string): PaletteResult[] {
  const terminal: PaletteResult = {
    key: "terminal", icon: "square-terminal", label: "Terminal", detail: "Plain shell",
    target: { kind: "session", label: "Terminal" },
  };
  return [terminal, ...configState.value.clis.filter((cli) => cli.enabled).map((cli): PaletteResult => ({
    key: `plugin:${cli.id}`, icon: "puzzle", image: "cli:" + cli.id, label: cli.name, detail: cli.description,
    target: { kind: "session", label: cli.name, cliId: cli.id },
  }))].filter((item) => paletteMatches(q, item.label, item.detail ?? "",
    item.target?.kind === "session" ? item.target.cliId ?? "" : ""));
}

// Sessions a canvas card can stand for: one result per CLI and folder, the first that matches.
function canvasSessionResults(q: string, choose: (pick: CanvasPick) => void): PaletteResult[] {
  const seen = new Set<string>();
  return sessionsState.value.items
    .filter((s) => paletteMatches(q, cleanTitle(s.title), s.cli, s.cwd))
    .filter((s) => {
      const identity = `${s.cli}\n${s.cwd}`;
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    })
    .map((s): PaletteResult => ({
      key: `canvas-session:${s.cli}\n${s.cwd}`,
      icon: "square-terminal",
      image: "cli:" + s.cli,
      label: s.cli === "terminal" ? basename(s.cwd) || "Terminal" : cleanTitle(s.title),
      detail: s.cwd,
      onSelect: () => choose({ kind: "session", cli: s.cli, cwd: s.cwd }),
    }));
}

// The workspace file search for `q`, as palette results that call `choose` with the path.
function workspaceFileResults(q: string, cwd: string, choose: (path: string) => void): PaletteResult[] {
  const search = fileSearch.value;
  if (search.cwd !== cwd || search.query !== q) return [];
  return search.items.map((path) => ({
    key: `file:${path}`, icon: "file", label: basename(path), detail: path,
    onSelect: () => choose(path),
  }));
}

function launcherGroups(q: string, cwd: string): PaletteGroup[] {
  const localUrl = screenState.value.rows.flatMap((row) => row.links)
    .find((link) => link.kind === "url" && isLocalUrl(link.target));
  const session = activeSession();
  const actions: PaletteResult[] = [
    { key: "files", icon: "folder", label: "Open File", onSelect: () => showTile("files", cwd) },
    { key: "review", icon: "git-branch", label: "Git", onSelect: () => showTile("review", cwd) },
    { key: "browser", icon: "globe", label: "Browser", onSelect: () => openBrowser(undefined, cwd) },
    { key: "canvas", icon: "columns", label: "Canvas", onSelect: () => showTile("canvas", cwd) },
    { key: "metrics", icon: "dashboard", label: "Metrics", onSelect: openMetricsTab },
  ];
  if (localUrl) actions.push({ key: "local-url", icon: "globe", label: "Open local URL", detail: localUrl.target,
    onSelect: () => openBrowser(localUrl.target, cwd) });
  if (session && session.cli !== "terminal") actions.push({
    key: "side-question", icon: "message-square-plus", label: "Side Question",
    target: { kind: "session", cliId: session.cli,
      label: configState.value.clis.find((cli) => cli.id === session.cli)?.name ?? session.cli },
  });
  if (q) {
    const view = tilingState.value;
    const column = view.columns.find((column) => column.panes.includes(view.focusedSession));
    if (view.mode === "niri" && !view.maximized && column) actions.push({
      key: "column-width", icon: "columns", label: column.expanded ? "Restore column width" : "Maximize column",
      onSelect: () => tilingAction("maximizeColumn"),
    });
  }

  const artifacts = detectedFilesList().filter((link) => basename(link.target) && paletteMatches(q, link.target))
    .map((link) => ({
      key: `artifact:${link.target}`, icon: "file-code", label: basename(link.target), detail: link.target,
      onSelect: () => openLink(link, session?.id),
    }));
  const groups: PaletteGroup[] = [];
  const address = q ? resolveAddress(q, false) : "";
  if (address) groups.push({ label: "Browser", results: [{ key: "url", icon: "globe", label: address, onSelect: () => openBrowser(address, cwd) }] });
  if (!q) groups.push({ label: "Recent sessions", results: paletteSessions("", true) });
  groups.push({ label: "New session", results: launcherAgents(q) });
  groups.push({ label: "Actions", results: actions.filter((action) => paletteMatches(q, action.label, action.detail ?? "")) });
  if (q) groups.push({ label: "Sessions", results: paletteSessions(q) });
  if (q) groups.push({ label: "Files", results: workspaceFileResults(q, cwd, (path) => openFile(path, undefined, cwd)) });
  groups.push({ label: "Files in output", results: artifacts });
  if (!q) groups.push({ label: "Sessions", results: paletteSessions("").filter((item) =>
    !groups.some((group) => group.label === "Recent sessions" && group.results.some((recent) => recent.key === item.key))) });
  return groups;
}

function PaletteResultRow(props: { result: () => PaletteResult; selected: () => boolean; onSelect: () => void }): Element {
  const layout = launcherLayout;
  return (
    <Row
      style={{ grow: 1, minWidth: 0, height: layout.rowHeight,
        padding: [0, layout.rowInset, 0, layout.rowInset], align: "center", gap: layout.rowInset }}
      onPress={props.onSelect}
      paint={() => ({ ...selectableRowPaint(false) })}
    >
      <Box style={{ width: spacing.control, height: spacing.control, align: "center", justify: "center", shrink: 0 }}>
        {props.result().image ? (
          <Image source={() => props.result().image ?? ""} style={{ width: layout.icon, height: layout.icon }} />
        ) : (
          <Glyph name={() => props.result().icon} size={layout.icon} color={() => palette().textSecondary} />
        )}
      </Box>
      <Column style={{ grow: 1, minWidth: 0, gap: spacing.unit / 2 }}>
        <Text lines={1} font={{ family: fontFamilies.sans, size: typeScale.body }}
          paint={() => ({ color: palette().textPrimary })}>{() => props.result().label}</Text>
        <Show when={() => !!props.result().detail}>
          {() => <Text lines={1} font={{ family: fontFamilies.sans, size: typeScale.caption }}
            paint={() => ({ color: palette().textMuted })}>{() => props.result().detail ?? ""}</Text>}
        </Show>
      </Column>
      <Show when={() => props.selected() || !!props.result().target} style={{ shrink: 0 }}>
        {() => <Dynamic value={props.selected}>
          {(selected) => selected ? <KbdKey label="↵" /> :
            <Glyph name="arrow-right" size={layout.icon} color={() => palette().textMuted} />}
        </Dynamic>}
      </Show>
    </Row>
  );
}

function PaletteHint(props: { keys: string[]; label: string; onPress?: () => void }): Element {
  return (
    <Row style={{ align: "center", gap: spacing.unit }} onPress={props.onPress}>
      {props.keys.map((key) => <KbdKey label={key} />)}
      <Text font={{ family: fontFamilies.sans, size: typeScale.caption }}
        paint={() => ({ color: palette().textSecondary })}>{props.label}</Text>
    </Row>
  );
}

function launcherEdge(sides: [number, number, number, number]) {
  return () => ({ edge: palette().border, edgeWidth: spacing.hairline, edgeSides: sides });
}

// The search bar at the top of a Canvas First palette card.
function LauncherSearchBar(props: { children: Element | Element[] }): Element {
  const layout = launcherLayout;
  return (
    <Row style={{ height: floatingLayout.searchHeight, padding: [0, layout.gutter, 0, layout.gutter],
      align: "center", gap: layout.rowInset, shrink: 0 }}
      paint={launcherEdge([0, 0, spacing.hairline, 0])}>
      {props.children}
    </Row>
  );
}

interface WheelItem { key: string; selectable: boolean }

// The next selectable item `step` away from `key`, skipping headings; undefined at either end.
function wheelStep<T extends WheelItem>(items: T[], key: string | undefined, step: -1 | 1): T | undefined {
  for (let i = items.findIndex((item) => item.key === key) + step; i >= 0 && i < items.length; i += step) {
    if (items[i].selectable) return items[i];
  }
  return undefined;
}

// Pose of a row `distance` rows from the highlight: the list wraps a cylinder whose radius is
// pitch / anglePerRow, so rows bunch up toward the edges and shrink, dim and fade as they turn away.
function wheelPose(distance: number, pitch: number, rowHeight: number, centre: number) {
  const layout = wheelPickerLayout;
  const angle = distance * layout.anglePerRow;
  const facing = Math.cos(angle);
  return {
    y: centre + pitch / layout.anglePerRow * Math.sin(angle) - rowHeight / 2,
    scaleX: 1 - (1 - facing) * layout.depth,
    scaleY: Math.max(0, facing),
    opacity: Math.abs(angle) >= Math.PI / 2 ? 0 : facing ** layout.fadePower,
  };
}

// A list picker on a cylinder: the rows roll under a fixed highlight line at the centre of the
// viewport. A click picks a row; the keyboard and the wheel step through `wheelStep`. The host turns
// wheel deltas into up/down `modalKey`s (JSNIR does not send wheel events to TSX, ARCHITECTURE item 10).
function WheelList<T extends WheelItem>(props: { items: () => T[]; selected: () => string | undefined;
  pitch: number; rowHeight: number; inset: number; width: () => number; height: () => number;
  onPick: (item: T) => void; row: (item: () => T, selected: () => boolean) => Element }): Element {
  const rowWidth = () => Math.max(0, props.width() - props.inset * 2);
  const distance = (key: string) => props.items().findIndex((item) => item.key === key)
    - Math.max(0, props.items().findIndex((item) => item.key === props.selected()));
  const transitions = [springTransition("y", niriMotion.wheel), springTransition("scaleX", niriMotion.wheel),
    springTransition("scaleY", niriMotion.wheel), smoothTransition("opacity", motion.fast)];
  return (
    <Box style={() => ({ height: props.height(), width: props.width(), shrink: 0, clip: true })}>
      {/* Drawn before the rows (under them): a line, no fill, so clicks still reach the rows. */}
      <Box style={() => ({ position: "absolute", left: props.inset, top: (props.height() - props.rowHeight) / 2,
        width: rowWidth(), height: props.rowHeight })}
        paint={() => selectableRowPaint(true)} />
      <For each={props.items} key={(item) => item.key} style={{ position: "absolute", left: 0, top: 0 }}>
        {(item) => (
          <Row style={() => ({ position: "absolute", left: props.inset, top: 0, width: rowWidth(),
            height: props.rowHeight, shrink: 0 })}
            onPress={() => { if (item().selectable) props.onPick(item()); }}
            paint={() => ({ ...wheelPose(distance(item().key), props.pitch, props.rowHeight, props.height() / 2),
              transitions })}>
            {props.row(item, () => props.selected() === item().key)}
          </Row>
        )}
      </For>
    </Box>
  );
}

// A palette card centred in the window on both axes, over the scrim. A click on the scrim closes it.
function PaletteModal(props: { width: () => number; height: () => number; children: Element | Element[] }): Element {
  return (
    <Box style={() => ({ position: "fixed", left: 0, top: 0, width: viewportSize.value[0], height: viewportSize.value[1],
      layer: launcherLayout.layer })}>
      <Box style={() => ({ position: "absolute", left: 0, top: 0, width: viewportSize.value[0], height: viewportSize.value[1] })}
        onPress={closePalette} paint={canvasFirstScrimPaint} />
      <Column style={() => ({ position: "absolute", left: (viewportSize.value[0] - props.width()) / 2,
        top: (viewportSize.value[1] - props.height()) / 2, width: props.width(), height: props.height() })}
        onPress={() => {}} paint={canvasFirstCardPaint}>
        {props.children}
      </Column>
    </Box>
  );
}

// A section heading inside the wheel: a wheel row, so it takes the same pitch as the results.
function LauncherHeading(props: { label: Source<string> }): Element {
  const layout = launcherLayout;
  return (
    <Row style={{ grow: 1, minWidth: 0, height: layout.rowHeight, align: "center", gap: layout.rowInset,
      padding: [0, layout.rowInset, 0, layout.rowInset] }}>
      <Text font={{ family: fontFamilies.sans, size: typeScale.label }}
        paint={() => ({ color: palette().textMuted })}>{props.label}</Text>
      <Box style={{ grow: 1, height: spacing.hairline }} paint={() => ({ background: palette().border })} />
    </Row>
  );
}

function LauncherFooter(props: { children: Element | Element[] }): Element {
  const layout = launcherLayout;
  return (
    <Row style={{ height: layout.footerHeight, padding: [0, layout.gutter, 0, layout.gutter],
      align: "center", gap: layout.rowInset, shrink: 0 }} paint={launcherEdge([1, 0, 0, 0])}>
      {props.children}
    </Row>
  );
}

function launcherWidth(): number {
  return Math.min(launcherLayout.width, Math.max(0, viewportSize.value[0] - launcherLayout.margin * 2));
}

function SearchPaletteBody(props: { request: PaletteRequest }): Element {
  const layout = launcherLayout;
  const { mode, cwd, target, onPick } = props.request;
  const folder = signal<LauncherTarget | undefined>(target);
  let folderKeys: ((action: string) => void) | undefined;
  const query = signal("");
  const cursor = signal<string | null>(null);
  const rows = signal<PaletteRow[]>([]);
  const choices = signal<PaletteResult[]>([]);
  effect(() => {
    if (folder.value) return;
    const q = query.value.trim();
    const groups: PaletteGroup[] = mode === "sessions" ? [{ label: "Sessions", results: paletteSessions(q) }]
      : mode === "new-session" ? [{ label: "New session", results: launcherAgents(q) }]
      : mode === "canvas-add" ? [
        { label: "Sessions", results: canvasSessionResults(q, (pick) => onPick?.(pick)) },
        { label: "Files", results: q ? workspaceFileResults(q, cwd, (path) => onPick?.({ kind: "file", path })) : [] },
      ]
      : launcherGroups(q, cwd);
    rows.value = groups.filter((group) => group.results.length > 0).flatMap(({ label, results }): PaletteRow[] => [
      { key: `heading:${label}`, selectable: false, heading: label },
      ...results.map((result): PaletteRow => ({ key: result.key, selectable: true, result })),
    ]);
    choices.value = groups.flatMap((group) => group.results);
  });
  const selection = () => choices.value.find((choice) => choice.key === cursor.value) ?? choices.value[0];
  const pick = (result = selection()) => {
    if (!result) return;
    if (result.target) {
      cursor.value = result.key;
      folder.value = result.target;
      return;
    }
    closePalette();
    if (overviewOpen2.value) closeOverviewMode();
    result.onSelect();
  };
  const move = (step: -1 | 1) => {
    const next = wheelStep(rows.value, selection()?.key, step);
    if (next?.selectable) cursor.value = next.result.key;
  };
  const back = () => {
    if (mode === "folder") closePalette();
    else {
      folder.value = undefined;
      requestHost({ type: "paletteWheel", on: true });
    }
  };
  const handleKey = (action: string) => {
    if (action === "escape") (folder.value ? back() : closePalette());
    else if (folder.value) folderKeys?.(action);
    else if (action === "up") move(-1);
    else if (action === "down") move(1);
    else if (action === "enter") pick();
  };
  paletteKeyHandler = handleKey;
  onCleanup(() => {
    if (paletteKeyHandler === handleKey) paletteKeyHandler = undefined;
  });
  // The wheel steps the results; the folder browser scrolls natively, so it hands the wheel back.
  effect(() => { if (folder.value) requestHost({ type: "paletteWheel", on: false }); });
  const placeholder = mode === "sessions" ? "Search sessions"
    : mode === "new-session" ? "Search agents or terminal"
    : mode === "canvas-add" ? "Search sessions or files to add" : "Search or enter a URL";
  // The wheel's height follows its results; an empty result set shows one line.
  const hintsHeight = floatingLayout.hintsHeight + spacing.unit * 2;
  const listHeight = () => rows.value.length === 0 ? floatingLayout.emptyHeight
    : Math.max(0, Math.min(wheelPickerLayout.height,
      viewportSize.value[1] - floatingLayout.searchHeight - hintsHeight - layout.margin * 2));
  const search = () => (
    <Column style={{ grow: 1, minHeight: 0 }}>
      <LauncherSearchBar>
        <Glyph name="search" size={layout.icon} color={() => palette().textMuted} />
        <TextInput autoFocus retainOnSubmit value={query.value}
          style={{ grow: 1, minWidth: 0, height: spacing.controlLg }}
          font={{ family: fontFamilies.sans, size: typeScale.title }}
          placeholder={placeholder} placeholderColor={palette().textMuted}
          onChange={(text) => {
            query.value = text;
            cursor.value = null;
            if (mode === "launcher" || mode === "canvas-add") searchWorkspaceFiles(text, cwd);
          }}
          onSubmit={() => pick()}
          paint={() => ({ color: palette().textPrimary })}
        />
      </LauncherSearchBar>
      <Dynamic value={() => rows.value.length > 0} style={() => ({ height: listHeight(), shrink: 0 })}>
        {(hasResults) => hasResults ? (
          <WheelList items={() => rows.value} selected={() => selection()?.key} pitch={layout.rowHeight + layout.rowGap}
            rowHeight={layout.rowHeight} inset={layout.rowInset} width={launcherWidth} height={listHeight}
            onPick={(row) => { if (row.selectable) pick(row.result); }}
            row={(item, selected) => {
              const entry = item();
              if (!entry.selectable) return <LauncherHeading label={entry.heading} />;
              const result = () => (item() as { result: PaletteResult }).result;
              return <PaletteResultRow result={result} selected={selected} onSelect={() => pick(result())} />;
            }} />
        ) : (
          <Box style={{ grow: 1, align: "center", justify: "center" }}>
            <EmptyState compact title={() => mode === "sessions" ? query.value.trim() ? "No matching sessions" : "No sessions yet" : "No results"} />
          </Box>
        )}
      </Dynamic>
      <Row style={{ height: hintsHeight, align: "center", justify: "center",
        gap: launcherLayout.gutter, shrink: 0 }}
        paint={launcherEdge([spacing.hairline, 0, 0, 0])}>
        <PaletteHint keys={["↑", "↓"]} label="Navigate" />
        <PaletteHint keys={["↵"]} label="Open" />
        <PaletteHint keys={["Esc"]} label="Close" onPress={closePalette} />
      </Row>
    </Column>
  );
  // The folder browser keeps a fixed height; search results size the card to their wheel.
  const folderHeight = () => Math.min(layout.height, viewportSize.value[1] - layout.margin * 2);
  const searchHeight = () => floatingLayout.searchHeight + listHeight() + hintsHeight;
  return (
    <PaletteModal width={launcherWidth} height={() => folder.value ? folderHeight() : searchHeight()}>
      {/* The folder browser swaps in for the search card. */}
      <Dynamic value={() => folder.value} style={{ grow: 1, minHeight: 0 }}>
        {(selected) => selected ? <LauncherFolders cwd={cwd} target={selected} back={back} canGoBack={mode !== "folder"}
          onKeys={(handler) => { folderKeys = handler; onCleanup(() => { folderKeys = undefined; }); }} /> : search()}
      </Dynamic>
    </PaletteModal>
  );
}

interface WorkspaceRow extends WheelItem {
  index: number;
  label: string;
  // Its windows, by name.
  detail: string;
}

function workspaceRows(query: string): WorkspaceRow[] {
  return workspaceList().map((workspace, index): WorkspaceRow => ({
    key: String(index), selectable: true, index,
    label: workspaceLabel(index),
    detail: workspace.panes.map(windowLabel).filter((name) => name.length > 0).join(" · "),
  })).filter((row) => paletteMatches(query, row.label, row.detail));
}


// Workspace switcher: a search field over a WheelList in a centred card.
function WorkspaceSwitcherBody(): Element {
  const layout = workspaceSwitcherLayout;
  const query = signal("");
  const cursor = signal(tilingState.value.activeWorkspace);
  const rows = () => workspaceRows(query.value.trim());
  const position = () => Math.max(0, rows().findIndex((row) => row.index === cursor.value));
  const width = () => Math.min(layout.width, Math.max(0, viewportSize.value[0] - layout.inset * 2));
  const chromeHeight = layout.inset * 2 + layout.searchHeight + layout.gap * 2 + floatingLayout.hintsHeight;
  const wheelHeight = () => Math.min(wheelPickerLayout.height,
    Math.max(0, viewportSize.value[1] - chromeHeight - layout.inset * 2));
  const height = () => chromeHeight + wheelHeight();
  const pick = (row = rows()[position()]) => {
    if (!row) return;
    closePalette();
    focusWorkspace(row.index);
  };
  const move = (step: -1 | 1) => {
    const next = rows()[position() + step];
    if (next) cursor.value = next.index;
  };
  const handleKey = (action: string) => {
    if (action === "escape") closePalette();
    else if (action === "up") move(-1);
    else if (action === "down") move(1);
    else if (action === "enter") pick();
  };
  paletteKeyHandler = handleKey;
  onCleanup(() => {
    if (paletteKeyHandler === handleKey) paletteKeyHandler = undefined;
  });
  return (
    <PaletteModal width={width} height={height}>
      <Column style={{ grow: 1, gap: layout.gap, padding: layout.inset }}>
        <Row style={{ height: layout.searchHeight, padding: [0, layout.gap, 0, layout.gap],
          align: "center", gap: layout.gap, shrink: 0 }}
          paint={searchFieldPaint}>
          <Glyph name="search" size={floatingLayout.icon} color={() => palette().textMuted} />
          <TextInput autoFocus retainOnSubmit value=""
            style={{ grow: 1, minWidth: 0, height: spacing.controlLg }}
            font={{ family: fontFamilies.sans, size: typeScale.title }}
            placeholder="Switch workspace" placeholderColor={palette().textMuted}
            onChange={(text) => { query.value = text; }}
            onSubmit={() => pick()}
            paint={() => ({ color: palette().textPrimary })}
          />
        </Row>
        <Show when={() => rows().length > 0}>
          {() => <WheelList items={rows} selected={() => String(rows()[position()]?.index)}
            pitch={layout.rowHeight + layout.rowGap} rowHeight={layout.rowHeight} inset={0}
            width={() => width() - layout.inset * 2} height={wheelHeight}
            onPick={pick}
            row={(row) => {
              return (
                <Row style={{ grow: 1, minWidth: 0, height: layout.rowHeight, padding: [0, layout.gap, 0, layout.gap],
                  align: "center", gap: layout.inset }}
                  paint={() => selectableRowPaint(false)}>
                  <Text lines={1} font={{ family: fontFamilies.sans, size: typeScale.title, weight: fontWeights.medium }}
                    paint={() => ({ color: palette().textPrimary })}>{() => row().label}</Text>
                  <Text lines={1} style={{ grow: 1, minWidth: 0 }} font={{ family: fontFamilies.sans, size: typeScale.caption }}
                    paint={() => ({ color: palette().textMuted })}>{() => row().detail}</Text>
                  <Text font={{ family: fontFamilies.mono, size: typeScale.caption }}
                    paint={() => ({ color: palette().textMuted })}>{() => String(row().index + 1)}</Text>
                </Row>
              );
            }} />}
        </Show>
        <Show when={() => rows().length === 0} style={() => ({ height: wheelHeight(), shrink: 0 })}>
          {() => <EmptyState compact centered title="No matching workspaces" />}
        </Show>
        <Row style={{ height: floatingLayout.hintsHeight, align: "center", justify: "center",
          gap: layout.inset, shrink: 0 }}>
          <PaletteHint keys={["↑", "↓"]} label="Navigate" />
          <PaletteHint keys={["↵"]} label="Open" />
          <PaletteHint keys={["Esc"]} label="Close" onPress={closePalette} />
        </Row>
      </Column>
    </PaletteModal>
  );
}

function SearchPalette(): Element {
  return (
    <Dynamic value={() => paletteRequest.value} style={{ position: "absolute", left: 0, top: 0 }}>
      {(request) => !request ? <Box />
        : request.mode === "workspaces" ? <WorkspaceSwitcherBody /> : <SearchPaletteBody request={request} />}
    </Dynamic>
  );
}
