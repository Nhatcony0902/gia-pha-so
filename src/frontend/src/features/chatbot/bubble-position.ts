export const BUBBLE_SIZE = 56;
export const EDGE = 12;
export const DRAG_THRESHOLD = 6;
export const FULLSCREEN_BELOW = 640;
const PANEL_MAX = { width: 400, height: 640 };
const PANEL_GAP = 10;
const STORAGE_KEY = "chatbot:bubble";

export type Point = { x: number; y: number };
export type Viewport = { width: number; height: number };
export type BubbleRatio = { rx: number; ry: number };

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

export function clampBubble(point: Point, viewport: Viewport): Point {
  return {
    x: clamp(point.x, EDGE, viewport.width - BUBBLE_SIZE - EDGE),
    y: clamp(point.y, EDGE, viewport.height - BUBBLE_SIZE - EDGE),
  };
}

export const DEFAULT_RATIO: BubbleRatio = { rx: 1, ry: 0.88 };

export function toPoint(ratio: BubbleRatio, viewport: Viewport): Point {
  const spanX = viewport.width - BUBBLE_SIZE - 2 * EDGE;
  const spanY = viewport.height - BUBBLE_SIZE - 2 * EDGE;
  return clampBubble(
    { x: EDGE + clamp(ratio.rx, 0, 1) * spanX, y: EDGE + clamp(ratio.ry, 0, 1) * spanY },
    viewport,
  );
}

export function toRatio(point: Point, viewport: Viewport): BubbleRatio {
  const spanX = Math.max(1, viewport.width - BUBBLE_SIZE - 2 * EDGE);
  const spanY = Math.max(1, viewport.height - BUBBLE_SIZE - 2 * EDGE);
  const p = clampBubble(point, viewport);
  return { rx: clamp((p.x - EDGE) / spanX, 0, 1), ry: clamp((p.y - EDGE) / spanY, 0, 1) };
}

export function isDrag(start: Point, current: Point) {
  return Math.hypot(current.x - start.x, current.y - start.y) > DRAG_THRESHOLD;
}

export type PanelBox = { left: number; top: number; width: number; height: number; fullscreen: boolean };

export function panelBox(bubble: Point, viewport: Viewport): PanelBox {
  if (viewport.width < FULLSCREEN_BELOW)
    return { left: 0, top: 0, width: viewport.width, height: viewport.height, fullscreen: true };
  const width = Math.min(PANEL_MAX.width, viewport.width - 2 * EDGE);
  const height = Math.min(PANEL_MAX.height, viewport.height - 2 * EDGE);
  const right = bubble.x + BUBBLE_SIZE / 2 > viewport.width / 2;
  const below = bubble.y + BUBBLE_SIZE / 2 > viewport.height / 2;
  const left = right ? bubble.x + BUBBLE_SIZE - width : bubble.x;
  const top = below ? bubble.y - PANEL_GAP - height : bubble.y + BUBBLE_SIZE + PANEL_GAP;
  return {
    left: clamp(left, EDGE, viewport.width - width - EDGE),
    top: clamp(top, EDGE, viewport.height - height - EDGE),
    width,
    height,
    fullscreen: false,
  };
}

export function parseRatio(raw: string | null): BubbleRatio {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<BubbleRatio> | null;
    if (
      value &&
      typeof value.rx === "number" &&
      typeof value.ry === "number" &&
      Number.isFinite(value.rx) &&
      Number.isFinite(value.ry)
    )
      return { rx: clamp(value.rx, 0, 1), ry: clamp(value.ry, 0, 1) };
  } catch {
  }
  return DEFAULT_RATIO;
}

export function loadRatio(): BubbleRatio {
  try {
    return parseRatio(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_RATIO;
  }
}

export function saveRatio(ratio: BubbleRatio) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ratio));
  } catch {
  }
}
