import { Text, View, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { Spinner } from "../../components/Spinner";
import { tr } from "../../i18n";
import { FONT, FONT_CODE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SoloMessage } from "../../transport/types";
import { ToolCallCard } from "./ToolCallCard";
import { MAX_LIVE_WORK_ACTIVITIES, localizedDuration, workGroupSummary } from "./workGroupModel";

export { hasWorkContent } from "./workGroupModel";

/**
 * Upstream `ThinkingCard` (final variant): no card chrome — a 14px header row (sparkles, summary in
 * `--msg-tool-card-chevron`, chevron) and, when open, an italic 14px body on a 2px left rail.
 */
function ThinkingRow(props: { message: SoloMessage; onToggle: () => void }) {
  const tokens = () => activeTheme().tokens;
  const muted = () => themeColor("msg-tool-card-chevron", tokens().textSecondary);
  return (
    <View style={{ minWidth: 0 }}>
      <Button
        testID={`thinking-toggle-${props.message.id}`}
        onPress={props.onToggle}
        hoverStyle={{ opacity: 0.8 }}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 }}
      >
        <Icon name="sparkles" size={14} color={muted()} />
        <Text style={{ fontSize: FONT.sm, color: muted() }}>{tr("solo.thinking")}</Text>
        <Icon name={props.message.thinkingExpanded ? "chevron-down" : "chevron-right"} size={14} color={muted()} />
      </Button>
      <If when={Boolean(props.message.thinkingExpanded)}>
        <View
          style={{
            marginTop: 4,
            paddingLeft: 12,
            paddingVertical: 6,
            borderLeftWidth: 2,
            borderColor: themeColor("agent-actions-rail", tokens().borderSubtle),
          }}
        >
          <Text
            testID={`thinking-body-${props.message.id}`}
            style={{
              fontSize: FONT.sm,
              lineHeight: 22,
              fontStyle: "italic",
              color: themeColor("thinking-body-text", tokens().textTertiary),
            }}
          >
            {props.message.thinking ?? ""}
          </Text>
        </View>
      </If>
    </View>
  );
}

/**
 * Collapsible "work" block of one assistant turn — port of upstream `WorkGroupBlock`.
 *
 * The port's message model keeps thinking + tool calls on the assistant message, so the group is
 * per message and renders *above* the answer text (upstream order: work first, then the reply).
 *   - running: header "Working…" + live elapsed timer, rail preview of the latest 5 activities;
 *   - completed: collapsed to "Worked Xs" (+ exploration counts); click expands the full rail.
 */
export function WorkGroupBlock(props: {
  message: SoloMessage;
  onToggleGroup: () => void;
  onToggleThinking: () => void;
  onToggleTool: (toolCallId: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const muted = () => themeColor("msg-tool-card-chevron", tokens().textSecondary);
  const rail = () => themeColor("agent-actions-rail", tokens().borderSubtle);
  const streaming = () => Boolean(props.message.streaming);
  const tools = () => props.message.toolCalls ?? [];
  const activityCount = () => tools().length + (props.message.thinking ? 1 : 0);
  // Running preview already equal to everything → header is not interactive (upstream canToggle).
  const canToggle = () => !streaming() || activityCount() > MAX_LIVE_WORK_ACTIVITIES;
  const expanded = () => Boolean(props.message.workExpanded) && canToggle();
  const livePreview = () => streaming() && !expanded();
  const visibleTools = () =>
    livePreview() ? tools().slice(-(MAX_LIVE_WORK_ACTIVITIES - (props.message.thinking ? 1 : 0))) : tools();

  const now = signal(Date.now());
  effect(() => {
    if (!streaming()) return;
    const timer = setInterval(() => now.set(Date.now()), 1000);
    return () => clearInterval(timer);
  });

  return (
    <View testID={`solo-work-group-${props.message.id}`} style={{ width: "100%", minWidth: 0 }}>
      <Button
        testID={`solo-work-group-toggle-${props.message.id}`}
        onPress={() => {
          if (canToggle()) props.onToggleGroup();
        }}
        hoverStyle={canToggle() ? { opacity: 0.8 } : undefined}
        style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 }}
      >
        <If when={streaming()} else={<Icon name="layers" size={14} color={muted()} />}>
          <Spinner size={14} color={muted()} />
        </If>
        <Text
          style={{
            flexShrink: 1,
            minWidth: 0,
            fontSize: FONT.sm,
            color: muted(),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {workGroupSummary(props.message)}
        </Text>
        <If when={canToggle()}>
          <Icon name={expanded() ? "chevron-down" : "chevron-right"} size={14} color={muted()} />
        </If>
        <View style={{ flex: 1 }} />
        <If when={streaming()}>
          <Text style={{ fontSize: FONT.xs, fontFamily: FONT_CODE, color: muted() }}>
            {localizedDuration(now() - props.message.createdAt)}
          </Text>
        </If>
      </Button>

      <If when={livePreview() || expanded()}>
        <View
          testID={`solo-work-group-body-${props.message.id}`}
          style={{
            marginTop: 4,
            minWidth: 0,
            paddingLeft: 12,
            paddingVertical: 2,
            borderLeftWidth: 2,
            borderColor: rail(),
            gap: 2,
          }}
        >
          <If when={Boolean(props.message.thinking)}>
            <ThinkingRow message={props.message} onToggle={props.onToggleThinking} />
          </If>
          <Each of={visibleTools()} key={(tc) => tc.id}>
            {(tc) => (
              <ToolCallCard
                toolCall={tc()}
                running={streaming() && !tc().output}
                onToggle={() => props.onToggleTool(tc().id)}
              />
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}

