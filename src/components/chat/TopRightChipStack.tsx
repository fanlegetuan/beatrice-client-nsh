/**
 * TopRightChipStack — unified top-right floating chip stack container (`right: 12, top: 12, gap: 8`)
 * hosting floating chat action chips (e.g. PrevMessageJumpChip) without intercepting pointer events
 * over empty gutter space.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/TopRightChipStack.tsx
 */
import { View, type JSX } from "nsh";
import { SPACE } from "../../theme/scale";

export interface TopRightChipStackProps {
  children?: JSX.Element;
}

export function TopRightChipStack(props: TopRightChipStackProps) {
  return (
    <View
      testID="top-right-chip-stack"
      style={{
        pointerEvents: "box-none",
        position: "absolute",
        right: SPACE["3"],
        top: SPACE["3"],
        zIndex: 20,
        flexDirection: "column",
        alignItems: "flex-end",
        gap: SPACE["2"],
      }}
    >
      {props.children}
    </View>
  );
}
