/**
 * AgentTaskCard & WorkflowAgentStrip — 1:1 port of upstream:
 *   - `components/chat/AgentTaskCard.tsx`
 *   - `features/right-sidebar/plugins/background-tasks/WorkflowAgentStrip.tsx`
 *
 * Unified card for Subagent (`Bot`), Workflow (`Workflow` + `WorkflowAgentStrip` max 40 cells +
 * phase progress line), and Background Shell command (`SquareTerminal`).
 * Clicking the body opens the Right Sidebar `subagents` or `tasks` tab; running tasks expose a
 * sibling 32x32 circular Stop button.
 *
 * AWB red line: never displays the excluded "pi" engine provider label.
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { beatriceTooltip } from "../ui";
import { formatCompactTokens } from "./messageActionBarModel";
import {
  WorkflowAgentStrip,
  type WorkflowAgentStripCell,
} from "../../features/right-sidebar/tasks/WorkflowAgentStrip";
import {
  EFFORT_BADGE_LEVELS,
  WORKFLOW_STRIP_MAX_VISIBLE,
  compactCardText,
  formatModelShortLabel,
  formatTaskDuration,
  summarizeWorkflowProgress,
  type AgentTaskCardData,
  type AgentTaskCardStatus,
} from "./chatCardsModel";

export { WorkflowAgentStrip, type WorkflowAgentStripCell };

export interface AgentTaskCardProps {
  task: AgentTaskCardData;
  onOpenPanel?: (targetTab: "subagents" | "tasks", taskId: string) => void;
  onStop?: (taskId: string) => Promise<void> | void;
  testID?: string;
}

function statusIconName(status: AgentTaskCardStatus): IconName {
  if (status === "completed") return "check-circle-2";
  if (status === "failed") return "circle-alert";
  if (status === "stopped") return "circle-stop";
  return "loader-circle";
}

export function AgentTaskCard(props: AgentTaskCardProps) {
  const tokens = () => activeTheme().tokens;
  const stopping = signal(false);

  const isWorkflow = () => props.task.taskType === "local_workflow";
  const isBash = () => props.task.taskType === "local_bash";
  const isSubagent = () => !isWorkflow() && !isBash();

  const avatarIcon = (): IconName =>
    isWorkflow() ? "workflow" : isBash() ? "square-terminal" : "bot";

  const providerLabel = () => {
    if (isWorkflow()) return tr("chat.agentTask.provider.workflow");
    if (isBash()) return tr("chat.agentTask.provider.shell");
    return props.task.provider === "codex"
      ? tr("chat.agentTask.provider.codex")
      : tr("chat.agentTask.provider.claude");
  };

  const chipLabel = () => {
    const modelShort =
      props.task.model === null ? "" : formatModelShortLabel(props.task.model);
    const effortRaw = props.task.reasoningEffort?.trim();
    const effortText =
      effortRaw && EFFORT_BADGE_LEVELS.has(effortRaw) ? tr(`effortLevels.${effortRaw}`) : "";
    return [modelShort, effortText].filter(Boolean).join(" · ");
  };

  const title = () =>
    compactCardText(
      isWorkflow() ? (props.task.workflowName ?? props.task.title) : props.task.title,
      96,
    ) ?? tr(isWorkflow() ? "chat.agentTask.provider.workflow" : "chat.agentTask.emptyTitle");

  const statusText = () => tr(`chat.agentTask.status.${props.task.status}`);
  const statusColor = () =>
    props.task.status === "failed"
      ? themeColor("error-fg", tokens().destructive)
      : themeColor("text-secondary", tokens().textSecondary);

  const durationText = () =>
    formatTaskDuration(props.task.usage?.durationMs, {
      formatLong: ({ days, hours, minutes }) =>
        days > 0
          ? trVars("solo.work.durationDaysHoursMinutes", { days, hours, minutes })
          : trVars("solo.work.durationHoursMinutes", { hours, minutes }),
    });

  const workflowSummary = () =>
    isWorkflow() ? summarizeWorkflowProgress(props.task.workflowProgress) : null;

  const workflowAgentCells = (): WorkflowAgentStripCell[] => {
    if (!isWorkflow()) return [];
    return (props.task.workflowProgress ?? [])
      .filter((e) => e.type === "workflow_agent")
      .map((e) => ({
        ...(e.state !== undefined ? { state: e.state } : {}),
        ...(e.label !== undefined ? { label: e.label } : {}),
      }));
  };

  const canOpenPanel = () => Boolean(props.onOpenPanel && props.task.taskId);
  const canStop = () => props.task.status === "running" && Boolean(props.onStop);

  const borderDefault = () => themeColor("border-default", tokens().borderDefault);
  const surfaceElevated = () => themeColor("surface-elevated", tokens().surfaceElevated);
  const surfaceChip = () => themeColor("surface-chip", tokens().surfaceCard);
  const textPrimary = () => themeColor("text-primary", tokens().textPrimary);
  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);
  const textTertiary = () => themeColor("text-tertiary", tokens().textTertiary);

  const renderHeaderBody = () => (
    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"] }}>
      <View
        style={{
          width: SPACE["5"],
          height: SPACE["5"],
          borderRadius: RADIUS.full,
          backgroundColor: surfaceChip(),
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon name={avatarIcon()} size={14} color={textSecondary()} />
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], minWidth: 0 }}>
          <If when={isSubagent()}>
            <Text style={{ fontSize: FONT["11"], color: textSecondary(), flexShrink: 0 }}>
              {tr("rightSidebar.tabs.kinds.subagents")}
            </Text>
          </If>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT.sm,
              fontWeight: WEIGHT.medium,
              lineHeight: LINE_HEIGHT.sm,
              color: textPrimary(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {title()}
          </Text>
        </View>

        <View
          style={{
            marginTop: SPACE["0.5"],
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: SPACE["2"],
          }}
        >
          <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: textTertiary() }}>
            {providerLabel()}
          </Text>

          <If when={Boolean(chipLabel())}>
            <View
              testID={`agent-task-model-chip-${props.task.taskId}`}
              style={{
                borderRadius: RADIUS.full,
                backgroundColor: surfaceChip(),
                paddingHorizontal: SPACE["1.5"],
                paddingVertical: SPACE["0.5"],
              }}
            >
              <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: textTertiary() }}>
                {chipLabel()}
              </Text>
            </View>
          </If>

          <If when={typeof props.task.usage?.totalTokens === "number"}>
            <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: textTertiary() }}>
              {trVars("chat.agentTask.tokens", {
                count: formatCompactTokens(props.task.usage!.totalTokens!),
              })}
            </Text>
          </If>

          <If when={typeof props.task.usage?.toolUses === "number"}>
            <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: textTertiary() }}>
              {trVars(
                props.task.usage!.toolUses === 1
                  ? "chat.agentTask.toolUsesOne"
                  : "chat.agentTask.toolUsesOther",
                { count: props.task.usage!.toolUses! },
              )}
            </Text>
          </If>

          <If when={Boolean(durationText())}>
            <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: textTertiary() }}>
              {durationText()!}
            </Text>
          </If>
        </View>

        <If when={workflowSummary()}>
          {(wf) => (
            <Text
              testID={`agent-task-workflow-line-${props.task.taskId}`}
              style={{
                marginTop: SPACE["0.5"],
                fontSize: FONT.xs,
                lineHeight: LINE_HEIGHT.xs,
                color: textTertiary(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {wf().phase
                ? trVars("chat.agentTask.workflowProgressLine", {
                    phase: wf().phase!,
                    done: wf().done,
                    total: wf().total,
                  })
                : trVars("chat.agentTask.workflowProgressCount", {
                    done: wf().done,
                    total: wf().total,
                  })}
            </Text>
          )}
        </If>

        <If when={workflowAgentCells().length > 0}>
          <View style={{ marginTop: SPACE["1"] }}>
            <WorkflowAgentStrip
              cells={workflowAgentCells()}
              maxVisible={WORKFLOW_STRIP_MAX_VISIBLE}
            />
          </View>
        </If>
      </View>

      {/* Right status slot: icon-only except `failed`, which retains red text per upstream. */}
      <View
        testID={`agent-task-status-${props.task.taskId}`}
        tooltip={beatriceTooltip(statusText())}
        style={{
          alignSelf: "center",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1.5"],
          flexShrink: 0,
        }}
      >
        <Icon name={statusIconName(props.task.status)} size={12} color={statusColor()} />
        <If when={props.task.status === "failed"}>
          <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: statusColor() }}>
            {statusText()}
          </Text>
        </If>
      </View>
    </View>
  );

  return (
    <View
      testID={props.testID ?? `solo-agent-task-card-${props.task.taskId}`}
      style={{
        width: "100%",
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: borderDefault(),
        backgroundColor: surfaceElevated(),
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["2"],
      }}
    >
      <View style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
        <If when={canOpenPanel()} else={renderHeaderBody()}>
          <Button
            testID={`agent-task-open-${props.task.taskId}`}
            tooltip={beatriceTooltip(
              tr(
                isSubagent()
                  ? "chat.agentTask.openInSubagentsPanel"
                  : "chat.agentTask.openInPanel",
              ),
            )}
            onPress={() => {
              props.onOpenPanel?.(isSubagent() ? "subagents" : "tasks", props.task.taskId);
            }}
            style={{ flex: 1, minWidth: 0 }}
          >
            {renderHeaderBody()}
          </Button>
        </If>

        <If when={canStop()}>
          <Button
            testID={`agent-task-stop-${props.task.taskId}`}
            accessibilityLabel={tr("chat.agentTask.stop")}
            tooltip={beatriceTooltip(tr("chat.agentTask.stop"))}
            disabled={stopping()}
            onPress={() => {
              if (stopping()) return;
              stopping.set(true);
              void Promise.resolve(props.onStop?.(props.task.taskId))
                .catch(() => {
                  // Upstream AgentTaskCard.tsx:307: silent failure keeps running state retryable.
                })
                .finally(() => {
                  stopping.set(false);
                });
            }}
            hoverStyle={{ backgroundColor: surfaceChip() }}
            style={{
              width: SPACE["8"],
              height: SPACE["8"],
              borderRadius: RADIUS.full,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              opacity: stopping() ? 0.5 : 1,
            }}
          >
            <Icon name="square" size={11} color={textSecondary()} />
          </Button>
        </If>
      </View>
    </View>
  );
}
