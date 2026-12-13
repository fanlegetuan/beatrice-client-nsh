/**
 * windowDrag — shared NSH desktop window-drag helpers.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/windowDrag.tsx`
 *
 * NSH mapping:
 *   - Electron `-webkit-app-region: drag` / `no-drag` maps directly to NSH's native
 *     `desktop={{ windowDrag: true }}` and `desktop={{ windowDrag: false }}` view props.
 */
import { View } from "nsh";
import { INVISIBLE_DRAG_STRIP_HEIGHT, isDragBeyondDeadZone } from "./chromeLayoutModel";

export { isDragBeyondDeadZone };

/** Desktop prop enabling native OS window drag on a top chrome bar container. */
export const WINDOW_DRAG_DESKTOP = { windowDrag: true } as const;

/** Desktop prop carving out an interactive no-drag region inside a draggable chrome bar. */
export const WINDOW_NO_DRAG_DESKTOP = { windowDrag: false } as const;

export interface InvisibleWindowDragStripProps {
  /** Drag strip height in points (defaults to upstream 50px). */
  height?: number;
  testID?: string;
}

/**
 * Transparent top-edge window drag strip for views with no visible ContentHeader
 * (e.g. macOS empty-header Home view). Uses `pointerEvents: "none"` so interactive
 * controls underneath stay clickable while empty chrome remains draggable.
 */
export function InvisibleWindowDragStrip(props: InvisibleWindowDragStripProps) {
  return (
    <View
      testID={props.testID ?? "invisible-window-drag-strip"}
      desktop={WINDOW_DRAG_DESKTOP}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: props.height ?? INVISIBLE_DRAG_STRIP_HEIGHT,
        zIndex: 10,
        pointerEvents: "none",
      }}
    />
  );
}
