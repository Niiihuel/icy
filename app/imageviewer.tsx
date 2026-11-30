// Image viewer modal for inline terminal images. The current image sits in the centre and its
// neighbours peek from both sides; the strip slides on a spring. Zoom is absolute (1 = 1:1 pixels),
// anchored at the pointer (wheel, pinch, double click) or the centre (keys, buttons). Keys: ←→ step
// (pan while zoomed), ↑↓ pan, + − zoom, 0 fit, Esc close. While open the host routes keyboard, wheel
// and pinch here (`modalKeys`, `modalZoom`) instead of to the PTY.

interface ViewerImage {
  key: string;
  width: number;
  height: number;
  // File images load asynchronously: the entry resolves through `fileImages` once ready.
  path?: string;
}

function resolveViewerImage(img: ViewerImage): ViewerImage {
  if (!img.path) return img;
  return fileImage(img.path) ?? img;
}

const imageViewer = signal<{ images: ViewerImage[]; index: number } | null>(null);
// null fits the current image to the stage; otherwise its scale (1 = 1:1 pixels).
const imageScale = signal<number | null>(null);
// Image centre offset from the stage centre, in window pixels.
const imagePan = signal<[number, number]>([0, 0]);

const L = imageViewerLayout;

function stageHeight(): number {
  return Math.max(1, viewportSize.value[1] - L.stageTop - L.stageBottom);
}

// The current image's box: the window minus the peek columns (or the gutter on narrow windows).
function mainWidth(): number {
  const side = viewportSize.value[0] >= L.peekMinViewport ? L.peekWidth + L.peekGap : L.gutter;
  return Math.max(1, viewportSize.value[0] - 2 * side);
}

// Centre-to-centre distance of neighbouring slots: half the main box, the gap and half a peek.
function slotPitch(): number {
  return mainWidth() / 2 + L.peekGap + L.peekWidth / 2;
}

function viewerCenter(): [number, number] {
  return [viewportSize.value[0] / 2, L.stageTop + stageHeight() / 2];
}

// The strip's translation: slot `index` is brought to the centre.
function viewerStripX(): number {
  return -(imageViewer.value?.index ?? 0) * slotPitch();
}

// Images without a known size fill the stage at scale 1 until their dimensions arrive.
function naturalSize(img: ViewerImage): [number, number] {
  return img.width && img.height ? [img.width, img.height] : [mainWidth(), stageHeight()];
}

// The scale that fits the image inside `box` without enlarging it.
function fitScale(img: ViewerImage, box: [number, number] = [mainWidth(), stageHeight()]): number {
  const [w, h] = naturalSize(img);
  return Math.min(1, box[0] / w, box[1] / h);
}

function sizeAt(img: ViewerImage, scale: number): [number, number] {
  const [w, h] = naturalSize(img);
  return [Math.round(w * scale), Math.round(h * scale)];
}

function currentImage(): ViewerImage | undefined {
  const v = imageViewer.value;
  return v ? resolveViewerImage(v.images[v.index]) : undefined;
}

function scaleOf(img: ViewerImage): number {
  return imageScale.value ?? fitScale(img);
}

function isZoomed(img: ViewerImage): boolean {
  return scaleOf(img) > fitScale(img) * 1.001;
}

// Keeps `minVisible` of the image on screen. A fitted image is always centred.
function clampPan(img: ViewerImage, pan: [number, number]): [number, number] {
  if (!isZoomed(img)) return [0, 0];
  const [w, h] = sizeAt(img, scaleOf(img));
  const [cx, cy] = viewerCenter();
  const [vw, vh] = viewportSize.value;
  const m = L.minVisible;
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return [
    clamp(pan[0], m - w / 2 - cx, vw - m + w / 2 - cx),
    clamp(pan[1], m - h / 2 - cy, vh - m + h / 2 - cy),
  ];
}

function openImageViewer(images: ViewerImage[], index: number): void {
  if (images.length === 0) return;
  imageViewer.value = { images, index: Math.min(index, images.length - 1) };
  imageScale.value = null;
  imagePan.value = [0, 0];
  requestHost({ type: "modalKeys", on: true });
}

function closeImageViewer(): void {
  imageViewer.value = null;
  requestHost({ type: "modalKeys", on: false });
}

function fitImage(): void {
  imageScale.value = null;
  imagePan.value = [0, 0];
}

function stepImage(delta: number): void {
  const v = imageViewer.value;
  if (!v) return;
  const next = Math.max(0, Math.min(v.images.length - 1, v.index + delta));
  if (next === v.index) return;
  imageViewer.value = { ...v, index: next };
  fitImage();
}

// Sets the scale to `scale` keeping the image point under (x, y) where it is.
function zoomAt(scale: number, x: number, y: number): void {
  const img = currentImage();
  if (!img) return;
  const next = Math.min(L.maxScale, Math.max(fitScale(img) * L.minScaleRatio, scale));
  const ratio = next / scaleOf(img);
  const [cx, cy] = viewerCenter();
  const [px, py] = imagePan.value;
  // The centre moves away from the pointer by the scale ratio, so the point under it stays put.
  const nx = x - (x - (cx + px)) * ratio;
  const ny = y - (y - (cy + py)) * ratio;
  imageScale.value = next;
  imagePan.value = clampPan(img, [nx - cx, ny - cy]);
}

// Multiplies the scale; zooms about the centre unless a pointer position is given.
function zoomBy(factor: number, at?: [number, number]): void {
  const img = currentImage();
  if (!img) return;
  const [cx, cy] = viewerCenter();
  const [x, y] = at ?? [cx, cy];
  zoomAt(scaleOf(img) * factor, x, y);
}

function actualSize(): void {
  const [cx, cy] = viewerCenter();
  zoomAt(1, cx, cy);
}

function panImage(dx: number, dy: number): void {
  const img = currentImage();
  if (!img) return;
  const [px, py] = imagePan.value;
  imagePan.value = clampPan(img, [px + dx, py + dy]);
}

// Wheel and pinch forwarded by the host; `at` is the pointer in window pixels, null when unknown.
function receiveModalZoom(data: { factor: number; at: [number, number] | null }): void {
  if (!imageViewer.value || !Number.isFinite(data.factor) || data.factor <= 0) return;
  zoomBy(data.factor, data.at ?? undefined);
}

// Keys and swipes forwarded by the host while the viewer is open.
function handleModalKey(action: string): void {
  if (!imageViewer.value) return;
  const img = currentImage();
  const zoomed = !!img && isZoomed(img);
  const step = L.panStep;
  if (action === "escape") closeImageViewer();
  else if (action === "zoomIn") zoomBy(L.zoomFactor);
  else if (action === "zoomOut") zoomBy(1 / L.zoomFactor);
  else if (action === "reset") fitImage();
  else if (action === "left") zoomed ? panImage(step, 0) : stepImage(-1);
  else if (action === "right") zoomed ? panImage(-step, 0) : stepImage(1);
  else if (action === "up" && zoomed) panImage(0, step);
  else if (action === "down" && zoomed) panImage(0, -step);
  else if (action === "first") stepImage(-1e6);
  else if (action === "last") stepImage(1e6);
}

function ViewerTextButton(props: { label: string; hint: string; onPress: () => void }): Element {
  return (
    <Box
      style={{ minWidth: spacing.control, height: spacing.control, padding: [0, spacing.unit, 0, spacing.unit], align: "center", justify: "center" }}
      onPress={props.onPress}
      paint={() => ({
        radius: radii.md,
        cursor: "pointer",
        a11y: { role: "button", label: props.hint },
        hover: { background: chromeHighlight() },
        transitions: [smoothTransition("background", motion.fast)],
      })}
    >
      <Text font={{ family: fontFamilies.mono, size: typeScale.caption }} paint={() => ({ color: palette().textPrimary })}>
        {props.label}
      </Text>
    </Box>
  );
}

function ImageViewerModal(): Element {
  const count = () => imageViewer.value?.images.length ?? 0;
  const index = () => imageViewer.value?.index ?? 0;
  const viewW = () => viewportSize.value[0];
  const viewH = () => viewportSize.value[1];

  // Only the current image and its two neighbours on each side are mounted.
  // The current slot is last so a zoomed image draws over its neighbours.
  const slots = () => {
    const v = imageViewer.value;
    if (!v) return [];
    const out: { i: number }[] = [];
    for (let i = Math.max(0, v.index - 2); i <= Math.min(v.images.length - 1, v.index + 2); i++) out.push({ i });
    return out.sort((a, b) => Number(a.i === v.index) - Number(b.i === v.index));
  };

  // Size of slot i: the current image at its scale, neighbours fitted into the peek box.
  const slotSize = (i: number): [number, number] => {
    const img = imageViewer.value?.images[i];
    if (!img) return [0, 0];
    const resolved = resolveViewerImage(img);
    if (i === index()) return sizeAt(resolved, scaleOf(resolved));
    return sizeAt(resolved, fitScale(resolved, [L.peekWidth, stageHeight() * L.peekHeightRatio]));
  };

  // Drag pans the zoomed image; a click that is not a drag toggles fit and 2x at the pointer.
  let drag: { pan: [number, number]; moved: boolean } | undefined;
  let lastClick: { x: number; y: number; time: number } | undefined;
  const onImageDrag = (event: DragEvent) => {
    const img = currentImage();
    if (!img) return;
    if (event.phase === "start") {
      drag = { pan: imagePan.value, moved: false };
      return;
    }
    if (!drag) return;
    if (event.phase === "move") {
      drag.moved ||= Math.hypot(event.dx, event.dy) > L.clickSlop;
      if (drag.moved && isZoomed(img)) imagePan.value = clampPan(img, [drag.pan[0] + event.dx, drag.pan[1] + event.dy]);
      return;
    }
    const moved = drag.moved;
    drag = undefined;
    if (moved) return;
    const now = Date.now();
    const double =
      !!lastClick &&
      now - lastClick.time <= L.doubleClickMs &&
      Math.hypot(event.x - lastClick.x, event.y - lastClick.y) <= L.clickSlop;
    lastClick = double ? undefined : { x: event.x, y: event.y, time: now };
    if (!double) return;
    if (imageScale.value === null) zoomAt(fitScale(img) * L.doubleClickScale, event.x, event.y);
    else fitImage();
  };

  const toolbarWidth = () => Math.min(L.toolbarWidth, viewW() - 2 * L.gutter);

  return (
    <Show when={() => imageViewer.value !== null}>
      {() => (
        <Box
          style={() => ({
            // fixed: relative to the window, not to the Show wrapper at the end of the flow.
            position: "fixed",
            left: 0,
            top: 0,
            width: viewW(),
            height: viewH(),
            layer: 2200,
          })}
        >
          {/* Click on the backdrop closes; the image and toolbar stop the press. */}
          <Box
            style={() => ({ position: "absolute", left: 0, top: 0, width: viewW(), height: viewH() })}
            onPress={closeImageViewer}
            paint={canvasFirstScrimPaint}
          />

          {/* Toolbar */}
          <Row
            style={() => ({
              position: "absolute",
              left: Math.round(viewW() / 2 - toolbarWidth() / 2),
              top: L.toolbarTop,
              width: toolbarWidth(),
              height: L.toolbarHeight,
              padding: [0, spacing.unit, 0, spacing.unit * 3],
              align: "center",
              gap: spacing.unit / 2,
            })}
            onPress={() => {}}
            paint={canvasFirstCardPaint}
          >
            <Text
              style={{ grow: 1 }}
              font={{ family: fontFamilies.sans, size: typeScale.label }}
              paint={() => ({ color: palette().textSecondary })}
            >
              {() => {
                const v = imageViewer.value;
                const img = v?.images[v.index];
                const name = img?.path ? basename(img.path) : "Image";
                return v && v.images.length > 1 ? `${name} · ${v.index + 1} / ${v.images.length}` : name;
              }}
            </Text>
            <IconButton side="bottom" icon="chevron-left" label="Previous" keys={["←"]} disabled={() => index() <= 0} onPress={() => stepImage(-1)} />
            <IconButton side="bottom" icon="chevron-right" label="Next" keys={["→"]} disabled={() => index() >= count() - 1} onPress={() => stepImage(1)} />
            <Box style={{ width: 1, height: L.dividerHeight, margin: [0, spacing.unit, 0, spacing.unit] }} paint={() => ({ background: palette().border })} />
            <IconButton side="bottom" icon="zoom-out" label="Zoom out" keys={["−"]} onPress={() => zoomBy(1 / L.zoomFactor)} />
            {/* Percentage readout: a click returns to fit. */}
            <Box
              style={{ width: L.readoutWidth, align: "center" }}
              onPress={fitImage}
              paint={{ cursor: "pointer", a11y: { role: "button", label: "Fit to window" } }}
            >
              <Text font={{ family: fontFamilies.mono, size: typeScale.caption }} paint={() => ({ color: palette().textPrimary })}>
                {() => {
                  const img = currentImage();
                  return img ? `${Math.round(scaleOf(img) * 100)}%` : "100%";
                }}
              </Text>
            </Box>
            <IconButton side="bottom" icon="zoom-in" label="Zoom in" keys={["+"]} onPress={() => zoomBy(L.zoomFactor)} />
            <ViewerTextButton label="1:1" hint="Actual size" onPress={actualSize} />
            <IconButton side="bottom" icon="maximize" label="Fit" keys={["0"]} onPress={fitImage} />
            <IconButton side="bottom" icon="close" label="Close" keys={["Esc"]} onPress={closeImageViewer} />
          </Row>

          {/* Strip: every slot sits at its own pitch; the strip translates so the current one is centred. */}
          <Box
            style={() => ({ position: "absolute", left: 0, top: 0, width: viewW(), height: viewH() })}
            paint={() => ({ x: viewerStripX(), transitions: [springTransition("x", niriMotion.window)] })}
          >
            <For each={slots} key={(s) => s.i}>
              {(s) => {
                const i = s().i;
                const current = () => i === index();
                // The slot is a fixed box; the image inside it springs its size and its centring offset.
                return (
                  <Box
                    style={() => ({
                      position: "absolute",
                      left: Math.round(viewW() / 2 + i * slotPitch() - mainWidth() / 2),
                      top: L.stageTop,
                      width: mainWidth(),
                      height: stageHeight(),
                    })}
                  >
                    <Box
                      style={() => {
                        const [w, h] = slotSize(i);
                        return { position: "absolute", left: 0, top: 0, width: w, height: h };
                      }}
                      // A press on a peek steps to it; on the current image it only stops the backdrop.
                      onPress={() => {
                        if (!current()) stepImage(i - index());
                      }}
                      onDrag={(event) => {
                        if (current()) onImageDrag(event);
                      }}
                      paint={() => {
                        const [w, h] = slotSize(i);
                        const [px, py] = current() ? imagePan.value : [0, 0];
                        return {
                          radius: radii.md,
                          shadows: current() ? [shadows.modal] : [],
                          opacity: current() ? 1 : L.peekOpacity,
                          x: Math.round((mainWidth() - w) / 2 + px),
                          y: Math.round((stageHeight() - h) / 2 + py),
                          cursor: current() ? "grab" : "pointer",
                          active: { cursor: "grabbing" },
                          a11y: {
                            role: current() ? "image" : "button",
                            label: current() ? "Image" : i < index() ? "Previous image" : "Next image",
                          },
                          transitions: [
                            springTransition("width"),
                            springTransition("height"),
                            springTransition("x", niriMotion.wheel),
                            springTransition("y", niriMotion.wheel),
                            smoothTransition("opacity", motion.base),
                          ],
                        };
                      }}
                    >
                      <Dynamic
                        value={() => {
                          const img = imageViewer.value?.images[i];
                          return img ? resolveViewerImage(img).key : "";
                        }}
                        style={{ grow: 1 }}
                      >
                        {(key) =>
                          key ? (
                            <Image source={key} style={{ grow: 1 }} />
                          ) : (
                            <Column style={{ grow: 1, align: "center", justify: "center" }} paint={() => ({ background: palette().appBg })}>
                              <Show when={current}>
                                {() => (
                                  <Text font={{ family: fontFamilies.sans, size: typeScale.label }} paint={() => ({ color: palette().textMuted })}>
                                    Loading image…
                                  </Text>
                                )}
                              </Show>
                            </Column>
                          )
                        }
                      </Dynamic>
                    </Box>
                  </Box>
                );
              }}
            </For>
          </Box>

          {/* Thumbnails: the active one outlined. */}
          <Show when={() => count() > 1}>
            {() => (
              <For
                each={() => (imageViewer.value?.images ?? []).map((img, i) => ({ img, i }))}
                key={(t) => `${t.i}:${t.img.key}`}
                style={() => ({
                  position: "absolute",
                  left: Math.round(viewW() / 2 - (count() * (L.thumbSize + L.thumbGap) - L.thumbGap) / 2),
                  top: viewH() - L.thumbBottom - L.thumbSize,
                  direction: "row",
                  gap: L.thumbGap,
                })}
              >
                {(t) => (
                  <Box
                    style={{ width: L.thumbSize, height: L.thumbSize, padding: [2, 2, 2, 2] }}
                    onPress={() => stepImage(t().i - index())}
                    paint={() => ({
                      radius: radii.md,
                      edge: t().i === index() ? accent().brand : palette().border,
                      edgeWidth: t().i === index() ? 2 : spacing.hairline,
                      background: palette().appBg,
                      opacity: t().i === index() ? 1 : 0.7,
                      hover: { opacity: 1 },
                      transitions: [smoothTransition("opacity", motion.fast), smoothTransition("edge", motion.fast)],
                    })}
                  >
                    <Dynamic value={() => resolveViewerImage(t().img).key} style={{ grow: 1 }}>
                      {(key) => (key ? <Image source={key} style={{ grow: 1 }} /> : <Box style={{ grow: 1 }} />)}
                    </Dynamic>
                  </Box>
                )}
              </For>
            )}
          </Show>
        </Box>
      )}
    </Show>
  );
}
