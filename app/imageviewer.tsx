// Image viewer modal for inline terminal images and file previews, in the PhotoSwipe mould: a bar
// across the top (counter, name, zoom, close), the current image centred with its neighbours peeking
// from both sides, arrows on the stage edges and a thumbnail rail at the bottom. The strip slides on a
// spring and follows a horizontal drag; a drag past `swipeRatio` steps. Zoom is absolute (1 = 1:1
// pixels), anchored at the pointer (wheel, pinch, double click) or the centre (keys, buttons). Keys:
// ←→ step, ↑↓ pan while zoomed, + − zoom, 0 fit, Esc close. While open the host routes keyboard, wheel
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

// The texture key to draw, or "loading" / "error" while a file image is pending or unreadable.
function viewerImageSource(img: ViewerImage): string {
  const resolved = resolveViewerImage(img);
  if (resolved.key) return resolved.key;
  return img.path && fileImages.value[img.path] === "error" ? "error" : "loading";
}

const imageViewer = signal<{ images: ViewerImage[]; index: number } | null>(null);
// null fits the current image to the stage; otherwise its scale (1 = 1:1 pixels).
const imageScale = signal<number | null>(null);
// Image centre offset from the stage centre, in window pixels.
const imagePan = signal<[number, number]>([0, 0]);
// The strip's horizontal offset while a drag moves it; the spring is off during the drag.
const dragOffset = signal(0);
const dragging = signal(false);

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

// The strip's translation: slot `index` is brought to the centre, plus any drag in progress.
function viewerStripX(): number {
  return -(imageViewer.value?.index ?? 0) * slotPitch() + dragOffset.value;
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
  dragOffset.value = 0;
  dragging.value = false;
  requestHost({ type: "modalKeys", on: true });
}

function closeImageViewer(): void {
  imageViewer.value = null;
  dragOffset.value = 0;
  dragging.value = false;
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

// The strip follows the pointer; at either end the drag is damped.
function followDrag(dx: number): void {
  const v = imageViewer.value;
  if (!v) return;
  const atEdge = (dx > 0 && v.index === 0) || (dx < 0 && v.index === v.images.length - 1);
  dragging.value = true;
  dragOffset.value = atEdge ? dx * L.edgeResistance : dx;
}

// The strip springs to its new place: a long enough drag steps, a short one returns.
function releaseDrag(): void {
  const offset = dragOffset.value;
  const threshold = mainWidth() * L.swipeRatio;
  dragging.value = false;
  dragOffset.value = 0;
  if (offset <= -threshold) stepImage(1);
  else if (offset >= threshold) stepImage(-1);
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

// Keys and swipes forwarded by the host while the viewer is open. ←→ always step, as in PhotoSwipe;
// stepping fits the next image, so panning while zoomed is ↑↓ and dragging.
function handleModalKey(action: string): void {
  if (!imageViewer.value) return;
  const img = currentImage();
  const zoomed = !!img && isZoomed(img);
  const step = L.panStep;
  if (action === "escape") closeImageViewer();
  else if (action === "zoomIn") zoomBy(L.zoomFactor);
  else if (action === "zoomOut") zoomBy(1 / L.zoomFactor);
  else if (action === "reset") fitImage();
  else if (action === "left") stepImage(-1);
  else if (action === "right") stepImage(1);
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

// A round glass arrow on the left or right edge of the stage, vertically centred on it.
function ViewerArrow(props: { side: "left" | "right"; label: string; keys: string[]; disabled: () => boolean; onPress: () => void }): Element {
  const size = L.arrowSize;
  const left = () => (props.side === "left" ? L.arrowInset : viewportSize.value[0] - L.arrowInset - size);
  return (
    <HintTooltip
      label={props.label}
      keys={props.keys}
      side="top"
      style={() => ({ position: "absolute", left: left(), top: Math.round(L.stageTop + (stageHeight() - size) / 2), width: size, height: size })}
    >
      <Box
        style={{ width: size, height: size, align: "center", justify: "center" }}
        disabled={props.disabled}
        onPress={props.onPress}
        paint={() => ({
          ...popupMaterial(palette().cardBg),
          radius: size / 2,
          edge: palette().border,
          edgeWidth: spacing.hairline,
          opacity: props.disabled() ? controlState.disabledOpacity : 1,
          cursor: "pointer",
          a11y: { role: "button", label: props.label },
          active: { scale: controlState.iconPressScale },
          hover: { opacity: controlState.hoverOpacity },
          transitions: [smoothTransition("opacity", motion.fast), smoothTransition("scale", motion.fast)],
        })}
      >
        <Glyph
          name={props.side === "left" ? "chevron-left" : "chevron-right"}
          size={L.arrowIcon}
          color={() => palette().textPrimary}
        />
      </Box>
    </HintTooltip>
  );
}

function ImageViewerModal(): Element {
  const count = () => imageViewer.value?.images.length ?? 0;
  const index = () => imageViewer.value?.index ?? 0;
  const viewW = () => viewportSize.value[0];
  const viewH = () => viewportSize.value[1];
  const thumbPitch = L.thumbSize + L.thumbGap;

  // Only the current image and its two neighbours on each side are mounted.
  // The current slot is last so a zoomed image draws over its neighbours.
  const slots = () => {
    const v = imageViewer.value;
    if (!v) return [];
    const out: { i: number }[] = [];
    for (let i = Math.max(0, v.index - 2); i <= Math.min(v.images.length - 1, v.index + 2); i++) out.push({ i });
    return out.sort((a, b) => Number(a.i === v.index) - Number(b.i === v.index));
  };

  // Thumbnails near the current one; the rail is positioned by its index so it slides with the stepper.
  const thumbs = () => {
    const v = imageViewer.value;
    if (!v) return [];
    const out: { i: number }[] = [];
    for (let i = Math.max(0, v.index - L.thumbRadius); i <= Math.min(v.images.length - 1, v.index + L.thumbRadius); i++) out.push({ i });
    return out;
  };

  // Size of slot i: the current image at its scale, neighbours fitted into the peek box.
  const slotSize = (i: number): [number, number] => {
    const img = imageViewer.value?.images[i];
    if (!img) return [0, 0];
    const resolved = resolveViewerImage(img);
    if (i === index()) return sizeAt(resolved, scaleOf(resolved));
    return sizeAt(resolved, fitScale(resolved, [L.peekWidth, stageHeight() * L.peekHeightRatio]));
  };

  // Drag pans the zoomed image or follows the pointer sideways; a click that is not a drag toggles fit
  // and 2x at the pointer.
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
      if (!drag.moved) return;
      if (isZoomed(img)) imagePan.value = clampPan(img, [drag.pan[0] + event.dx, drag.pan[1] + event.dy]);
      else followDrag(event.dx);
      return;
    }
    const moved = drag.moved;
    drag = undefined;
    if (moved) {
      if (!isZoomed(img)) releaseDrag();
      return;
    }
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
          {/* Click on the backdrop closes; the bar and the images stop the press. */}
          <Box
            style={() => ({ position: "absolute", left: 0, top: 0, width: viewW(), height: viewH() })}
            onPress={closeImageViewer}
            paint={canvasFirstScrimPaint}
          />

          {/* Top bar: counter and name on the left, zoom and close on the right. No surface of its own. */}
          <Row
            style={() => ({
              position: "absolute",
              left: 0,
              top: 0,
              width: viewW(),
              height: L.barHeight,
              padding: L.barPadding,
              align: "center",
              gap: L.barGap,
            })}
            onPress={() => {}}
            paint={canvasFirstMotion}
          >
            <Text font={{ family: fontFamilies.mono, size: typeScale.caption }} paint={() => ({ color: palette().textMuted })}>
              {() => (count() > 0 ? `${index() + 1} / ${count()}` : "")}
            </Text>
            <Text
              lines={1}
              style={{ grow: 1, minWidth: 0 }}
              font={{ family: fontFamilies.sans, size: typeScale.label }}
              paint={() => ({ color: palette().textSecondary })}
            >
              {() => {
                const v = imageViewer.value;
                const img = v?.images[v.index];
                return img?.path ? basename(img.path) : "Image";
              }}
            </Text>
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
            <Box style={{ width: 1, height: L.dividerHeight, margin: [0, spacing.unit, 0, spacing.unit] }} paint={() => ({ background: palette().border })} />
            <IconButton side="bottom" icon="close" label="Close" keys={["Esc"]} onPress={closeImageViewer} />
          </Row>

          {/* Stage: clipped to the space between the bar and the thumbnails, so a zoomed image never covers them. */}
          <Box style={() => ({ position: "absolute", left: 0, top: L.stageTop, width: viewW(), height: stageHeight(), clip: true })}>
            {/* Every slot sits at its own pitch; the strip translates so the current one is centred. */}
            <Box
              style={() => ({ position: "absolute", left: 0, top: 0, width: viewW(), height: stageHeight() })}
              paint={() => ({
                x: viewerStripX(),
                transitions: dragging.value ? [] : [springTransition("x", niriMotion.window)],
              })}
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
                        top: 0,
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
                            return img ? viewerImageSource(img) : "loading";
                          }}
                          style={{ grow: 1 }}
                        >
                          {(source) =>
                            source === "error" ? (
                              <Column style={{ grow: 1, align: "center", justify: "center" }} paint={() => ({ background: palette().appBg })}>
                                <Text font={{ family: fontFamilies.sans, size: typeScale.label }} paint={() => ({ color: palette().textMuted })}>
                                  Image unavailable
                                </Text>
                              </Column>
                            ) : source === "loading" ? (
                              <Column style={{ grow: 1, align: "center", justify: "center" }} paint={() => ({ background: palette().appBg })}>
                                <Show when={current}>
                                  {() => (
                                    <Text font={{ family: fontFamilies.sans, size: typeScale.label }} paint={() => ({ color: palette().textMuted })}>
                                      Loading image…
                                    </Text>
                                  )}
                                </Show>
                              </Column>
                            ) : (
                              <Image source={source} style={{ grow: 1 }} />
                            )
                          }
                        </Dynamic>
                      </Box>
                    </Box>
                  );
                }}
              </For>
            </Box>
          </Box>

          {/* Arrows on the stage edges: hidden for a single image, dimmed at either end. */}
          <Show when={() => count() > 1}>
            {() => (
              <ViewerArrow side="left" label="Previous" keys={["←"]} disabled={() => index() <= 0} onPress={() => stepImage(-1)} />
            )}
          </Show>
          <Show when={() => count() > 1}>
            {() => (
              <ViewerArrow side="right" label="Next" keys={["→"]} disabled={() => index() >= count() - 1} onPress={() => stepImage(1)} />
            )}
          </Show>

          {/* Thumbnail rail: centred on the current image, which is outlined. */}
          <Show when={() => count() > 1}>
            {() => (
              <Box
                style={() => ({ position: "absolute", left: 0, top: viewH() - L.thumbBottom - L.thumbSize, width: viewW(), height: L.thumbSize })}
                paint={() => ({
                  x: Math.round(viewW() / 2 - index() * thumbPitch - L.thumbSize / 2),
                  transitions: [springTransition("x", niriMotion.window)],
                })}
              >
                <For each={thumbs} key={(t) => t.i}>
                  {(t) => {
                    const img = () => imageViewer.value?.images[t().i];
                    const source = () => {
                      const v = img();
                      return v ? viewerImageSource(v) : "loading";
                    };
                    return (
                      <Box
                        style={() => ({ position: "absolute", left: t().i * thumbPitch, top: 0, width: L.thumbSize, height: L.thumbSize, padding: [2, 2, 2, 2] })}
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
                        <Dynamic value={source} style={{ grow: 1 }}>
                          {(source) =>
                            source === "error" || source === "loading" ? <Box style={{ grow: 1 }} /> : <Image source={source} style={{ grow: 1 }} />
                          }
                        </Dynamic>
                      </Box>
                    );
                  }}
                </For>
              </Box>
            )}
          </Show>
        </Box>
      )}
    </Show>
  );
}
