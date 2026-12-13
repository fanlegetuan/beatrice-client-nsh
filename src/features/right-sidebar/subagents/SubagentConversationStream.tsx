/**
 * SubagentConversationStream — renders a projected Subagent transcript as parent bubbles,
 * assistant prose (`MarkdownRenderer`), and foldable `SubagentToolCard` entries.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/subagents/ConversationStream.tsx`
 */
import { Text, View } from "nsh";
import { MarkdownRenderer } from "../../../components/chat/MarkdownRenderer";
import { tr } from "../../../i18n";
import { FONT, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import type { SubagentConversationItem } from "./subagentConversationModel";
import { SubagentToolCard } from "./SubagentToolCard";

export interface SubagentConversationStreamProps {
  items: readonly SubagentConversationItem[];
  testID?: string;
}

export function SubagentConversationStream(props: SubagentConversationStreamProps) {
  const tokens = () => activeTheme().tokens;

  return (
    <View testID={props.testID ?? "subagent-conversation-stream"} style={{ gap: SPACE["2.5"], minWidth: 0 }}>
      <Each of={props.items} key={(item) => item.id}>
        {(item) => (
          <View style={{ minWidth: 0 }}>
            <If when={item().kind === "tool"}>
              {(() => {
                const tool = () => {
                  const cur = item();
                  return cur.kind === "tool" ? cur : null;
                };
                return (
                  <If when={Boolean(tool())}>
                    <SubagentToolCard
                      testID={`subagent-tool-card-${item().id}`}
                      summary={tool()!.summary}
                      toolName={tool()!.toolName}
                      inputJson={tool()!.inputJson}
                      result={tool()!.result}
                      isError={tool()!.isError}
                      done={tool()!.done}
                    />
                  </If>
                );
              })()}
            </If>

            <If when={item().kind === "parent"}>
              {(() => {
                const msg = () => {
                  const cur = item();
                  return cur.kind === "parent" ? cur : null;
                };
                return (
                  <If when={Boolean(msg())}>
                    <View style={{ alignItems: "flex-end", gap: SPACE["1"] }}>
                      <If when={Boolean(msg()!.controlAction)}>
                        <View
                          style={{
                            borderRadius: RADIUS.full,
                            backgroundColor: themeColor("surface-chip", tokens().accentSoft),
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: 2,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: FONT["10"],
                              lineHeight: 16,
                              color: themeColor("text-secondary", tokens().textSecondary),
                            }}
                          >
                            {tr(
                              `rightSidebar.subagents.controlBadges.${msg()!.controlAction}`,
                              msg()!.controlAction ?? "",
                            )}
                          </Text>
                        </View>
                      </If>
                      <View
                        style={{
                          maxWidth: "92%",
                          borderRadius: RADIUS.xl,
                          backgroundColor: themeColor("msg-user-bg", tokens().surfaceElevated),
                          paddingHorizontal: SPACE["3"],
                          paddingVertical: SPACE["2"],
                        }}
                      >
                        <Text
                          style={{
                            fontSize: FONT["13"],
                            lineHeight: 20,
                            color: themeColor("msg-user-text", tokens().textPrimary),
                          }}
                        >
                          {msg()!.content}
                        </Text>
                      </View>
                    </View>
                  </If>
                );
              })()}
            </If>

            <If when={item().kind === "subagent"}>
              {(() => {
                const msg = () => {
                  const cur = item();
                  return cur.kind === "subagent" ? cur : null;
                };
                return (
                  <If when={Boolean(msg())}>
                    <View style={{ minWidth: 0 }}>
                      <MarkdownRenderer content={msg()!.content} />
                    </View>
                  </If>
                );
              })()}
            </If>
          </View>
        )}
      </Each>
    </View>
  );
}
