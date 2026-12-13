/**
 * Main Window Placement Persistence (`M7` platform parity).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/main/mainWindowWorkAreaBounds.ts` (Windows Snap work-area fill guard,
 *     2px tolerance, 800×600 minimum restore bounds, never persisting minimized/fill-work-area normal rects)
 *   - `client/apps/desktop/src/main/windowBounds.ts` (visible display clamping)
 *
 * Persistence policy:
 *   - Device-scoped (`Storage` key `beatrice.nsh.mainWindowPlacement.v1`), NOT account-scoped,
 *     matching upstream `window-state.json` (window geometry belongs to the local machine & monitor setup
 *     and must survive cold restart and sign-out).
 */
import { Storage, platform } from "nsh";
import type { Bounds } from "nsh";
import type { Display, WindowMode, WindowPlacement, WindowRef, WindowState } from "nsh/desktop";
import { reportSilentError } from "../state/diagnosticsStore";

export const MAIN_WINDOW_PLACEMENT_STORAGE_KEY = "beatrice.nsh.mainWindowPlacement.v1";
export const MIN_WINDOW_WIDTH = 800;
export const MIN_WINDOW_HEIGHT = 600;
export const DEFAULT_WINDOW_WIDTH = 1280;
export const DEFAULT_WINDOW_HEIGHT = 800;
/** Upstream `mainWindowWorkAreaBounds.ts:20`: DPI rounding & 1px Windows border tolerance. */
export const WORK_AREA_FILL_TOLERANCE_PX = 2;
export const WINDOW_STATE_SAVE_DEBOUNCE_MS = 300;
const MIN_PERSISTABLE_EDGE_PX = 200;

export interface SimpleRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function boundsToRect(bounds: Bounds): SimpleRect {
  return {
    x: bounds.origin.x,
    y: bounds.origin.y,
    width: bounds.size.width,
    height: bounds.size.height,
  };
}

export function rectToBounds(rect: SimpleRect): Bounds {
  return {
    origin: { x: Math.round(rect.x), y: Math.round(rect.y) },
    size: { width: Math.round(rect.width), height: Math.round(rect.height) },
  };
}

export function isValidWindowBounds(bounds: Bounds | null | undefined): bounds is Bounds {
  if (!bounds || !bounds.origin || !bounds.size) return false;
  const { x, y } = bounds.origin;
  const { width, height } = bounds.size;
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width >= MIN_PERSISTABLE_EDGE_PX &&
    height >= MIN_PERSISTABLE_EDGE_PX
  );
}

/** Upstream `mainWindowWorkAreaBounds.ts:38-49`. */
export function boundsFillWorkArea(
  bounds: SimpleRect,
  workArea: SimpleRect,
  tolerancePx = WORK_AREA_FILL_TOLERANCE_PX,
): boolean {
  return (
    Math.abs(bounds.x - workArea.x) <= tolerancePx &&
    Math.abs(bounds.y - workArea.y) <= tolerancePx &&
    Math.abs(bounds.width - workArea.width) <= tolerancePx &&
    Math.abs(bounds.height - workArea.height) <= tolerancePx
  );
}

function intersectionArea(a: SimpleRect, b: SimpleRect): number {
  const xOverlap = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return xOverlap * yOverlap;
}

export function findMatchingDisplay(
  bounds: SimpleRect,
  availableDisplays: readonly Display[],
): Display | null {
  if (availableDisplays.length === 0) return null;
  let best: Display | null = null;
  let bestArea = -1;
  for (const disp of availableDisplays) {
    const area = intersectionArea(bounds, boundsToRect(disp.visibleBounds));
    if (area > bestArea) {
      bestArea = area;
      best = disp;
    }
  }
  if (best && bestArea > 0) return best;
  return availableDisplays.find((d) => d.primary) ?? availableDisplays[0] ?? null;
}

function clamp(v: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, v));
}

/** Upstream `mainWindowWorkAreaBounds.ts:33`: fallback inset when work area is smaller than minimum size. */
export const RESTORE_INSET_PX = 64;

/**
 * Upstream `mainWindowWorkAreaBounds.ts:191-203`: clamp a restore dimension inside `workAreaSize`
 * while keeping it strictly smaller than `workAreaSize` whenever `minimum < workAreaSize`, so a
 * normal window restored onto a tighter display (e.g. 150% DPI 1280x680) does not fill the work
 * area and accidentally turn into a Windows Snap maximize on the next launch.
 */
export function fitRestoreSize(size: number, workAreaSize: number, minimum: number): number {
  if (size < workAreaSize) return size;
  if (workAreaSize >= minimum) {
    const capped = Math.min(Math.max(minimum, Math.min(size, workAreaSize)), workAreaSize);
    return capped === workAreaSize && minimum < workAreaSize ? capped - 1 : capped;
  }
  return Math.min(size, Math.max(0, workAreaSize - RESTORE_INSET_PX));
}

function fitRestoredLength(size: number, workAreaSize: number, minimum: number): number {
  const floored = workAreaSize >= minimum ? Math.max(minimum, size) : size;
  return fitRestoreSize(floored, workAreaSize, minimum);
}

/**
 * Sanitizes live `WindowState` into a persistable `WindowPlacement`, guarding against:
 * - minimized / collapsed / NaN rectangles
 * - Windows Snap fill-work-area normal rectangles (replaces with `mode: "maximized"` while keeping
 *   the last known legal normal restore bounds so unmaximize still shrinks cleanly).
 */
export function sanitizePlacementForSave(
  state: WindowState | null,
  lastLegalNormalBounds: Bounds | null,
  platformOs: string = platform.os,
): { placement: WindowPlacement | null; nextLegalNormalBounds: Bounds | null } {
  if (!state || state.minimized) {
    return { placement: null, nextLegalNormalBounds: lastLegalNormalBounds };
  }
  const rawPlacement = state.placement;
  const candidateBounds = rawPlacement?.bounds ?? state.bounds;
  if (!isValidWindowBounds(candidateBounds)) {
    return { placement: null, nextLegalNormalBounds: lastLegalNormalBounds };
  }

  const mode: WindowMode = rawPlacement?.mode ?? state.mode ?? "normal";
  const workArea = state.display ? boundsToRect(state.display.visibleBounds) : null;
  const rect = boundsToRect(candidateBounds);

  // Upstream issue #9461: on Windows, Snap Layouts fill leaves mode === "normal" while covering
  // the entire workArea. Never persist that as the normal restore size.
  if (platformOs === "windows" && mode === "normal" && workArea && boundsFillWorkArea(rect, workArea)) {
    const fallbackW = fitRestoreSize(DEFAULT_WINDOW_WIDTH, workArea.width, MIN_WINDOW_WIDTH);
    const fallbackH = fitRestoreSize(DEFAULT_WINDOW_HEIGHT, workArea.height, MIN_WINDOW_HEIGHT);
    const fallbackBounds =
      lastLegalNormalBounds && isValidWindowBounds(lastLegalNormalBounds)
        ? lastLegalNormalBounds
        : rectToBounds({
            x: workArea.x + Math.max(0, Math.round((workArea.width - fallbackW) / 2)),
            y: workArea.y + Math.max(0, Math.round((workArea.height - fallbackH) / 2)),
            width: fallbackW,
            height: fallbackH,
          });
    return {
      placement: { mode: "maximized", bounds: fallbackBounds },
      nextLegalNormalBounds: lastLegalNormalBounds,
    };
  }

  const normalizedBounds = rectToBounds({
    x: rect.x,
    y: rect.y,
    width: Math.max(MIN_WINDOW_WIDTH, rect.width),
    height: Math.max(MIN_WINDOW_HEIGHT, rect.height),
  });
  return {
    placement: { mode, bounds: normalizedBounds },
    nextLegalNormalBounds: mode === "normal" ? normalizedBounds : lastLegalNormalBounds,
  };
}

/**
 * Validates and fits a persisted `WindowPlacement` onto currently connected displays before calling
 * `win.setPlacement(...)`. Handles disconnected external displays, DPI/workArea shrinking, and
 * older Windows Snap-filled saved rects.
 */
export function planWindowPlacementRestore(
  saved: WindowPlacement | null,
  availableDisplays: readonly Display[],
  platformOs: string = platform.os,
): WindowPlacement | null {
  if (!saved || !isValidWindowBounds(saved.bounds)) return null;
  const rawMode: WindowMode =
    saved.mode === "maximized" || saved.mode === "fullScreen" || saved.mode === "normal"
      ? saved.mode
      : "normal";
  const rect = boundsToRect(saved.bounds);
  const display = findMatchingDisplay(rect, availableDisplays);
  if (!display) {
    return {
      mode: rawMode,
      bounds: rectToBounds({
        x: rect.x,
        y: rect.y,
        width: Math.max(MIN_WINDOW_WIDTH, rect.width),
        height: Math.max(MIN_WINDOW_HEIGHT, rect.height),
      }),
    };
  }

  const workArea = boundsToRect(display.visibleBounds);
  const snapFilled =
    platformOs === "windows" && rawMode === "normal" && boundsFillWorkArea(rect, workArea);
  const mode: WindowMode = snapFilled ? "maximized" : rawMode;

  const targetW = snapFilled
    ? fitRestoreSize(DEFAULT_WINDOW_WIDTH, workArea.width, MIN_WINDOW_WIDTH)
    : fitRestoredLength(rect.width, workArea.width, MIN_WINDOW_WIDTH);
  const targetH = snapFilled
    ? fitRestoreSize(DEFAULT_WINDOW_HEIGHT, workArea.height, MIN_WINDOW_HEIGHT)
    : fitRestoredLength(rect.height, workArea.height, MIN_WINDOW_HEIGHT);

  const maxX = workArea.x + Math.max(0, workArea.width - targetW);
  const maxY = workArea.y + Math.max(0, workArea.height - targetH);
  const targetX = snapFilled
    ? workArea.x + Math.max(0, Math.round((workArea.width - targetW) / 2))
    : clamp(rect.x, workArea.x, maxX);
  const targetY = snapFilled
    ? workArea.y + Math.max(0, Math.round((workArea.height - targetH) / 2))
    : clamp(rect.y, workArea.y, maxY);

  return {
    mode,
    bounds: rectToBounds({ x: targetX, y: targetY, width: targetW, height: targetH }),
  };
}

export function serializeWindowPlacement(placement: WindowPlacement): string {
  return JSON.stringify({
    mode: placement.mode ?? "normal",
    bounds: placement.bounds,
  });
}

export function parseWindowPlacement(raw: string | null | undefined): WindowPlacement | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WindowPlacement>;
    if (!parsed || typeof parsed !== "object" || !isValidWindowBounds(parsed.bounds)) {
      return null;
    }
    const mode: WindowMode =
      parsed.mode === "maximized" || parsed.mode === "fullScreen" || parsed.mode === "normal"
        ? parsed.mode
        : "normal";
    return { mode, bounds: parsed.bounds };
  } catch {
    return null;
  }
}

export async function loadPersistedWindowPlacement(): Promise<WindowPlacement | null> {
  try {
    const raw = await Storage.getItem(MAIN_WINDOW_PLACEMENT_STORAGE_KEY);
    return parseWindowPlacement(raw);
  } catch (err) {
    reportSilentError("windowState.load", err);
    return null;
  }
}

export async function savePersistedWindowPlacement(placement: WindowPlacement): Promise<void> {
  try {
    await Storage.setItem(MAIN_WINDOW_PLACEMENT_STORAGE_KEY, serializeWindowPlacement(placement));
  } catch (err) {
    reportSilentError("windowState.save", err);
  }
}

export interface WindowPersistenceHandle {
  flushNow(): Promise<void>;
  dispose(): void;
}

/**
 * Restores persisted placement once on the main window and debounces subsequent bounds/mode saves.
 * No-ops gracefully when running on non-desktop/headless hosts where `winRef` is null.
 */
export function attachMainWindowPersistence(
  winRef: WindowRef | null,
  options?: {
    getDisplays?: () => readonly Display[];
    platformOs?: string;
    debounceMs?: number;
    load?: () => Promise<WindowPlacement | null>;
    save?: (placement: WindowPlacement) => Promise<void>;
  },
): WindowPersistenceHandle {
  if (!winRef) {
    return {
      flushNow: async () => undefined,
      dispose: () => undefined,
    };
  }
  const getDisplays = options?.getDisplays ?? (() => []);
  const platformOs = options?.platformOs ?? platform.os;
  const debounceMs = options?.debounceMs ?? WINDOW_STATE_SAVE_DEBOUNCE_MS;
  const load = options?.load ?? loadPersistedWindowPlacement;
  const save = options?.save ?? savePersistedWindowPlacement;

  let disposed = false;
  let restoring = true;
  let lastLegalNormalBounds: Bounds | null = null;
  let lastSavedJson = "";
  let timer: ReturnType<typeof setTimeout> | null = null;

  const commitState = async (): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (disposed || restoring) return;
    let state: WindowState | null = null;
    try {
      state = winRef.state();
    } catch {
      return;
    }
    const { placement, nextLegalNormalBounds } = sanitizePlacementForSave(
      state,
      lastLegalNormalBounds,
      platformOs,
    );
    lastLegalNormalBounds = nextLegalNormalBounds;
    if (!placement) return;
    const serialized = serializeWindowPlacement(placement);
    if (serialized === lastSavedJson) return;
    lastSavedJson = serialized;
    await save(placement);
  };

  const scheduleSave = (): void => {
    if (disposed || restoring) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void commitState();
    }, debounceMs);
  };

  const unsubBounds = winRef.on("boundsChange", scheduleSave);
  const unsubMode = winRef.on("modeChange", scheduleSave);
  const unsubClose = winRef.on("close", () => {
    void commitState();
  });

  void (async () => {
    try {
      const saved = await load();
      if (disposed) return;
      if (saved) {
        const planned = planWindowPlacementRestore(saved, getDisplays(), platformOs);
        if (planned) {
          lastSavedJson = serializeWindowPlacement(planned);
          if (planned.mode === "normal") lastLegalNormalBounds = planned.bounds;
          try {
            winRef.setPlacement(planned);
          } catch (err) {
            reportSilentError("windowState.setPlacement", err);
          }
        }
      }
    } finally {
      restoring = false;
    }
  })();

  return {
    flushNow: commitState,
    dispose: () => {
      disposed = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      unsubBounds();
      unsubMode();
      unsubClose();
    },
  };
}

let registeredMainWindowHandle: WindowPersistenceHandle | null = null;

export function registerMainWindowPersistenceHandle(handle: WindowPersistenceHandle | null): void {
  registeredMainWindowHandle = handle;
}

export async function flushMainWindowPersistence(): Promise<void> {
  if (registeredMainWindowHandle) {
    await registeredMainWindowHandle.flushNow();
  }
}
