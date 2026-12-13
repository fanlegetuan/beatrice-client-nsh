/**
 * WorkflowProgressTree — phase-grouped per-agent progress tree for Background Tasks workflows.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/background-tasks/WorkflowProgressTree.tsx`
 */
import { createMotion, effect, reduceMotion, Text, View } from "nsh";
import { Icon } from "../../../components/Icon";
import {
  formatModelShortLabel,
  formatTaskDuration,
} from "../../../components/chat/chatCardsModel";
import { formatCompactTokens } from "../../../components/chat/messageActionBarModel";
import { tr, trVars } from "../../../i18n";
import { FONT, MOTION, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import { WorkflowAgentStrip, type WorkflowAgentStripCell } from "./WorkflowAgentStrip";
import {
  isWorkflowAgentRowSpinning,
  workflowAgentRowIconName,
  type WorkflowTreeAgentRow,
  type WorkflowTreeModel,
} from "./workflowProgressModel";

export interface WorkflowProgressTreeProps {
  model: WorkflowTreeModel;
  testID?: string;
}

function WorkflowAgentRowView(props: { row: WorkflowTreeAgentRow }) {
  const tokens = () => activeTheme().tokens;
  const spinMotion = createMotion();

  const spinning = () => isWorkflowAgentRowSpinning(props.row.state);
  const isErrorState = () => props.row.state === "failed" || props.row.state === "error";
  const isDoneState = () => props.row.state === "done" || props.row.state === "completed";
  const modelLabel = () => formatModelShortLabel(props.row.model);

  effect(() => {
    if (spinning() && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  const trailing = (): string | null => {
    if (isErrorState()) return props.row.error ?? tr("chat.workflowTree.endedEarly");
    if (isDoneState()) return props.row.resultPreview ?? null;
    if (spinning() && props.row.lastToolName) {
      return props.row.lastToolSummary
        ? `${props.row.lastToolName} · ${props.row.lastToolSummary}`
        : props.row.lastToolName;
    }
    return null;
  };

  return (
    <View
      testID={`workflow-tree-agent-${props.row.key}`}
      style={{
        minWidth: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["2"],
      }}
    >
      <View style={spinning() ? { ...spinMotion.style, flexShrink: 0 } : { flexShrink: 0 }}>
        <Icon
          name={workflowAgentRowIconName(props.row.state)}
          size={13}
          color={
            isErrorState()
              ? themeColor("error-fg", tokens().destructive)
              : isDoneState()
                ? themeColor("card-status-done", tokens().success)
                : themeColor("text-secondary", tokens().textSecondary)
          }
        />
      </View>
      <Text
        style={{
          minWidth: 0,
          flexShrink: 1,
          fontSize: FONT["13"],
          lineHeight: 20,
          color: themeColor("text-primary", tokens().textPrimary),
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {props.row.label}
      </Text>
      <If when={Boolean(modelLabel())}>
        <View
          style={{
            flexShrink: 0,
            borderRadius: RADIUS.full,
            backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
            paddingHorizontal: SPACE["1.5"],
            paddingVertical: 1,
          }}
        >
          <Text
            style={{
              fontSize: FONT["11"],
              lineHeight: 16,
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {modelLabel() ?? ""}
          </Text>
        </View>
      </If>
      <If when={typeof props.row.attempt === "number" && props.row.attempt > 1}>
        <Text
          style={{
            flexShrink: 0,
            fontSize: FONT["11"],
            lineHeight: 16,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {trVars("chat.workflowTree.attempt", { count: props.row.attempt ?? 1 })}
        </Text>
      </If>
      <If when={Boolean(trailing())}>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.xs,
            lineHeight: 16,
            color: isErrorState()
              ? themeColor("error-fg", tokens().destructive)
              : themeColor("text-tertiary", tokens().textTertiary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {trailing() ?? ""}
        </Text>
      </If>
      <If when={isDoneState() && typeof props.row.durationMs === "number"}>
        <Text
          style={{
            flexShrink: 0,
            fontSize: FONT["11"],
            lineHeight: 16,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {formatTaskDuration(props.row.durationMs ?? 0)}
        </Text>
      </If>
    </View>
  );
}

export function WorkflowProgressTree(props: WorkflowProgressTreeProps) {
  const tokens = () => activeTheme().tokens;

  const metaLine = (): string => {
    const agg = props.model.aggregate;
    const parts: string[] = [];
    if (typeof agg.agentCount === "number") {
      parts.push(trVars("chat.workflowTree.agentsCount", { count: agg.agentCount }));
    }
    parts.push(tr(`chat.workflowTree.state.${agg.status}`, agg.status));
    if (typeof agg.totalTokens === "number") {
      parts.push(`${formatCompactTokens(agg.totalTokens)} tokens`);
    }
    if (typeof agg.totalToolCalls === "number") {
      parts.push(
        trVars(
          agg.totalToolCalls === 1
            ? "chat.agentTask.toolUsesOne"
            : "chat.agentTask.toolUsesOther",
          { count: agg.totalToolCalls },
        ),
      );
    }
    if (typeof agg.durationMs === "number") {
      const dur = formatTaskDuration(agg.durationMs);
      if (dur) parts.push(dur);
    }
    return parts.join(" · ");
  };

  const stripCells = (): WorkflowAgentStripCell[] =>
    props.model.groups.flatMap((group) =>
      group.agents.map((row) => ({
        state: row.state,
        label: row.label,
      })),
    );

  return (
    <View testID={props.testID ?? "workflow-progress-tree"} style={{ gap: SPACE["2"], minWidth: 0 }}>
      <Text
        testID="workflow-progress-tree-meta"
        style={{
          fontSize: FONT.xs,
          lineHeight: 16,
          color: themeColor("text-secondary", tokens().textSecondary),
        }}
      >
        {metaLine()}
      </Text>

      <If when={stripCells().length > 0}>
        <WorkflowAgentStrip cells={stripCells()} />
      </If>

      <If when={props.model.logs.length > 0}>
        <View style={{ gap: 2 }}>
          <Each of={props.model.logs.map((text, idx) => ({ idx, text }))} key={(l) => String(l.idx)}>
            {(line) => (
              <Text
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 16,
                  color: themeColor("text-tertiary", tokens().textTertiary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {line().text}
              </Text>
            )}
          </Each>
        </View>
      </If>

      <Each
        of={props.model.groups.map((group, idx) => ({ key: group.title ?? `orphan-${idx}`, group }))}
        key={(g) => g.key}
      >
        {(item) => (
          <View style={{ gap: SPACE["1"], minWidth: 0 }}>
            <If when={Boolean(item().group.title)}>
              <Text
                style={{
                  fontSize: FONT["11"],
                  fontWeight: "500",
                  color: themeColor("text-tertiary", tokens().textTertiary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {item().group.detail
                  ? `${item().group.title} · ${item().group.detail}`
                  : item().group.title ?? ""}
              </Text>
            </If>
            <Each of={item().group.agents} key={(row) => row.key}>
              {(row) => <WorkflowAgentRowView row={row()} />}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}
