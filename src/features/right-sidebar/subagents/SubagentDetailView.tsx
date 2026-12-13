/**
 * SubagentDetailView — full detail & transcript inspection view for a Subagent run.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/subagents/DetailView.tsx`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/subagents/SubagentChrome.tsx`
 *
 * Strictly scoped to Claude Code & Codex (zero Pi engine references per AWB-隐藏清单.md).
 */
import { createMotion, effect, reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { MarkdownRenderer } from "../../../components/chat/MarkdownRenderer";
import { tr } from "../../../i18n";
import type { SubagentRunItem } from "../../../state/rightSidebarExtrasStore";
import { FONT, FONT_CODE, MOTION, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import { CenteredState } from "../CenteredState";
import { SubagentConversationStream } from "./SubagentConversationStream";
import {
  buildSubagentConversation,
  deriveTranscriptEntriesFromRun,
  lastAssistantItemId,
  subagentHarnessLabel,
  type SubagentTranscriptEntry,
} from "./subagentConversationModel";

export interface SubagentDetailViewProps {
  run: SubagentRunItem | null;
  loading?: boolean;
  transcript?: readonly SubagentTranscriptEntry[];
  onBack: () => void;
  onStop?: (run: SubagentRunItem) => void;
  testID?: string;
}

function SectionTitle(props: { label: string }) {
  const tokens = () => activeTheme().tokens;
  return (
    <Text
      style={{
        fontSize: FONT["11"],
        fontWeight: "600",
        color: themeColor("text-tertiary", tokens().textTertiary),
        marginBottom: SPACE["1.5"],
      }}
    >
      {props.label}
    </Text>
  );
}

export function SubagentDetailView(props: SubagentDetailViewProps) {
  const tokens = () => activeTheme().tokens;
  const techExpanded = signal(false);
  const spinMotion = createMotion();

  const isRunning = () => props.run?.status === "running";

  effect(() => {
    if (isRunning() && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  const resolvedEntries = (): SubagentTranscriptEntry[] => {
    if (props.transcript && props.transcript.length > 0) return [...props.transcript];
    return props.run ? deriveTranscriptEntriesFromRun(props.run) : [];
  };

  const conversation = () => buildSubagentConversation(resolvedEntries());
  const hasAssistantReply = () => lastAssistantItemId(conversation().items) !== null;
  const hasFullTranscript = () =>
    Boolean(props.transcript && props.transcript.length > 0) ||
    Boolean(props.run?.transcript && props.run.transcript.length > 0) ||
    Boolean(props.run?.toolCalls && props.run.toolCalls.length > 0);

  return (
    <View
      testID={props.testID ?? "rsb-subagent-detail-view"}
      style={{ flex: 1, minHeight: 0, minWidth: 0 }}
    >
      <If when={Boolean(props.loading) && !props.run}>
        <CenteredState
          testID="rsb-subagent-detail-loading"
          icon="loader-circle"
          spinning
          label={tr("rightSidebar.subagents.loading")}
        />
      </If>

      <If when={!props.loading && !props.run}>
        <View testID="rsb-subagent-detail-not-found" style={{ flex: 1, minHeight: 0 }}>
          <View
            style={{
              height: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2"],
              borderBottomWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              paddingHorizontal: SPACE["3"],
            }}
          >
            <Button
              testID="rsb-subagent-detail-back"
              accessibilityLabel={tr("rightSidebar.subagents.back")}
              onPress={props.onBack}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                width: 28,
                height: 28,
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="arrow-left" size={15} color={themeColor("text-secondary", tokens().textSecondary)} />
            </Button>
            <Text style={{ fontSize: FONT["13"], fontWeight: "500", color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("rightSidebar.subagents.notFound")}
            </Text>
          </View>
        </View>
      </If>

      <If when={Boolean(props.run)}>
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          {/* HeaderBack bar (upstream SubagentChrome.tsx:76-92: h-11=44px, back btn left, status glyph right) */}
          <View
            style={{
              height: 44,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2"],
              borderBottomWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              paddingHorizontal: SPACE["3"],
            }}
          >
            <Button
              testID="rsb-subagent-detail-back"
              accessibilityLabel={tr("rightSidebar.subagents.back")}
              onPress={props.onBack}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                width: 28,
                height: 28,
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon name="arrow-left" size={15} color={themeColor("text-secondary", tokens().textSecondary)} />
            </Button>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT["13"],
                fontWeight: "500",
                color: themeColor("text-primary", tokens().textPrimary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {props.run?.name || tr("rightSidebar.subagents.untitled")}
            </Text>
            <If when={isRunning() && Boolean(props.onStop)}>
              <Button
                testID="rsb-subagent-detail-stop"
                onPress={() => {
                  if (props.run) props.onStop?.(props.run);
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: themeColor("error-fg", tokens().destructive),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1"],
                  flexShrink: 0,
                }}
              >
                <Icon name="square" size={10} color={themeColor("error-fg", tokens().destructive)} />
                <Text style={{ fontSize: FONT["11"], fontWeight: "600", color: themeColor("error-fg", tokens().destructive) }}>
                  {tr("solo.stop")}
                </Text>
              </Button>
            </If>
            <If
              when={isRunning()}
              else={
                <Icon
                  name={props.run?.status === "failed" ? "circle-alert" : "check-circle-2"}
                  size={14}
                  color={
                    props.run?.status === "failed"
                      ? themeColor("error-fg", tokens().destructive)
                      : themeColor("text-tertiary", tokens().textTertiary)
                  }
                />
              }
            >
              <View style={{ ...spinMotion.style }}>
                <Icon
                  name="loader-circle"
                  size={14}
                  color={themeColor("text-tertiary", tokens().textTertiary)}
                />
              </View>
            </If>
          </View>

          <Scroll style={{ flex: 1, minHeight: 0 }}>
            <View style={{ paddingHorizontal: SPACE["3"], paddingTop: SPACE["3"], paddingBottom: SPACE["5"], gap: SPACE["4"] }}>
              {/* Quiet metadata grid (upstream DetailView.tsx:120-135) */}
              <View style={{ gap: SPACE["1"] }}>
                <View style={{ flexDirection: "row", gap: SPACE["3"] }}>
                  <Text style={{ width: 84, fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("rightSidebar.subagents.harness")}
                  </Text>
                  <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {props.run ? subagentHarnessLabel(props.run.engine) : ""}
                  </Text>
                </View>
                <If when={Boolean(props.run?.model)}>
                  <View style={{ flexDirection: "row", gap: SPACE["3"] }}>
                    <Text style={{ width: 84, fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {tr("rightSidebar.subagents.model")}
                    </Text>
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: FONT.xs,
                        color: themeColor("text-secondary", tokens().textSecondary),
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {props.run?.model ?? ""}
                    </Text>
                  </View>
                </If>
                <View style={{ flexDirection: "row", gap: SPACE["3"] }}>
                  <Text style={{ width: 84, fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("rightSidebar.subagents.context")}
                  </Text>
                  <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("rightSidebar.subagents.contextValues.snapshot")}
                  </Text>
                </View>
              </View>

              {/* Conversation stream (parent bubbles + SubagentToolCard + MarkdownRenderer replies) */}
              <If when={conversation().items.length > 0}>
                <SubagentConversationStream items={conversation().items} />
              </If>

              {/* Returned result fallback only when transcript did not already include a subagent reply */}
              <If when={!hasAssistantReply() && Boolean(props.run?.output.trim())}>
                <View>
                  <SectionTitle label={tr("rightSidebar.subagents.returnedResult")} />
                  <MarkdownRenderer content={props.run?.output ?? ""} />
                </View>
              </If>

              {/* Technical details / runtime system logs (upstream DetailView.tsx:14,53) */}
              <If when={conversation().system.length > 0}>
                <View
                  style={{
                    borderRadius: RADIUS.xl,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface", tokens().surfaceCard),
                    overflow: "hidden",
                  }}
                >
                  <Button
                    testID="rsb-subagent-tech-details-toggle"
                    onPress={() => techExpanded.set(!techExpanded())}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["1.5"],
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["2"],
                    }}
                  >
                    <Icon
                      name={techExpanded() ? "chevron-down" : "chevron-right"}
                      size={12}
                      color={themeColor("text-tertiary", tokens().textTertiary)}
                    />
                    <Text style={{ fontSize: FONT.xs, fontWeight: "500", color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {`${tr("rightSidebar.subagents.technicalDetails")} (${conversation().system.length})`}
                    </Text>
                  </Button>
                  <If when={techExpanded()}>
                    <View
                      testID="rsb-subagent-tech-details-body"
                      style={{
                        borderTopWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                        padding: SPACE["2.5"],
                        gap: SPACE["1"],
                      }}
                    >
                      <Each of={conversation().system} key={(entry) => entry.id}>
                        {(entry) => (
                          <Text
                            style={{
                              fontFamily: FONT_CODE,
                              fontSize: FONT["11"],
                              lineHeight: 16,
                              color: themeColor("text-tertiary", tokens().textTertiary),
                            }}
                          >
                            {entry().content}
                          </Text>
                        )}
                      </Each>
                    </View>
                  </If>
                </View>
              </If>

              {/* Legacy compatibility notice when harness has not exposed full transcript */}
              <If when={!hasFullTranscript()}>
                <View
                  style={{
                    borderRadius: RADIUS.xl,
                    backgroundColor: themeColor("msg-code-block-bg", tokens().surfaceElevated),
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["2"],
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      lineHeight: 16,
                      color: themeColor("text-tertiary", tokens().textTertiary),
                    }}
                  >
                    {tr("rightSidebar.subagents.transcriptUnavailable")}
                  </Text>
                </View>
              </If>
            </View>
          </Scroll>
        </View>
      </If>
    </View>
  );
}
