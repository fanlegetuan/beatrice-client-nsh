/**
 * WorkflowAgentStrip — per-agent 8x8 status cell strip (`done` / `running` / `failed` / `queued`).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/background-tasks/WorkflowAgentStrip.tsx`
 */
import { Text, View } from "nsh";
import { beatriceTooltip } from "../../../components/ui";
import {
  workflowAgentVisualState,
  type WorkflowAgentVisualState,
} from "../../../components/chat/chatCardsModel";
import { tr } from "../../../i18n";
import { FONT, LINE_HEIGHT, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";

export interface WorkflowAgentStripCell {
  state?: string;
  label?: string;
}

/**
 * Per-agent 8x8 (`SPACE["2"]`) 4-color square strip matching upstream `WorkflowAgentStrip.tsx`:
 * - Zero continuous animation (color switches directly on state change)
 * - Optional `maxVisible` truncation ending in `+overflow`
 */
export function WorkflowAgentStrip(props: {
  cells: readonly WorkflowAgentStripCell[];
  maxVisible?: number;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const visible = () =>
    props.maxVisible !== undefined ? props.cells.slice(0, props.maxVisible) : props.cells;
  const overflow = () => Math.max(0, props.cells.length - visible().length);

  const cellColor = (state: WorkflowAgentVisualState): string => {
    if (state === "done") return themeColor("card-status-done", tokens().success);
    if (state === "running") return themeColor("warning-accent", tokens().warning);
    if (state === "failed") return themeColor("error-fg", tokens().destructive);
    return themeColor("surface-chip", tokens().surfaceCard);
  };

  const cellTooltip = (cell: WorkflowAgentStripCell): string | undefined => {
    const stateLabel = cell.state
      ? tr(`chat.workflowTree.state.${cell.state}`, cell.state)
      : undefined;
    if (cell.label && stateLabel) return `${cell.label} · ${stateLabel}`;
    return cell.label ?? stateLabel;
  };

  return (
    <If when={props.cells.length > 0}>
      <View
        testID={props.testID ?? "workflow-agent-strip"}
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: SPACE["1"],
        }}
      >
        <Each
          of={visible().map((cell, index) => ({ index, cell }))}
          key={(item) => String(item.index)}
        >
          {(item) => {
            const tip = () => cellTooltip(item().cell);
            return (
              <View
                tooltip={tip() ? beatriceTooltip(tip()!) : undefined}
                style={{
                  width: SPACE["2"],
                  height: SPACE["2"],
                  borderRadius: SPACE["0.5"],
                  backgroundColor: cellColor(workflowAgentVisualState(item().cell.state)),
                }}
              />
            );
          }}
        </Each>
        <If when={overflow() > 0}>
          <Text
            testID="workflow-agent-strip-overflow"
            style={{
              fontSize: FONT["11"],
              lineHeight: LINE_HEIGHT.xs,
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {`+${overflow()}`}
          </Text>
        </If>
      </View>
    </If>
  );
}
