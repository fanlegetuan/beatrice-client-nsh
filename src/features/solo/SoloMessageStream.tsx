import { Image, Scroll, Text, View } from "nsh";
import { Button, TextView } from "nsh/base";
import { Mermaid } from "beatrice-native";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeMessages,
  resolveApproval,
  toggleThinking,
  toggleToolCall,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import {
  findBarOpen,
  findCaseSensitive,
  findMatchIndex,
  findQuery,
  findSessionMatches,
} from "../../state/findInPageStore";
import { chatDensity } from "../../state/settingsWaveDStore";

/** Renders the centered Solo conversation stream with right-aligned user bubbles and clean assistant prose. */
export function SoloMessageStream() {
  const tokens = () => activeTheme().tokens;
  const dark = () => activeTheme().type === "dark";
  const compact = () => chatDensity() === "compact";
  const activeMatches = () =>
    findBarOpen()
      ? findSessionMatches(
          activeMessages().map((m) => ({ id: m.id, text: m.content })),
          findQuery(),
          findCaseSensitive(),
        )
      : [];
  const currentMatchMsgId = () => activeMatches()[findMatchIndex()]?.messageId ?? null;
  const matchCountFor = (msgId: string) =>
    activeMatches().filter((item) => item.messageId === msgId).length;

  function renderMermaidCustom(code: string) {
    try {
      const uri = Mermaid.renderDataUri(code);
      return (
        <View
          testID="mermaid-diagram-card"
          style={{
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
            {tr("solo.mermaidTitle")}
          </Text>
          <Image src={uri} style={{ width: "100%", height: 200, objectFit: "contain" }} />
        </View>
      );
    } catch {
      return (
        <View style={{ padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceCard }}>
          <Text style={{ fontSize: 12, color: tokens().textTertiary }}>Mermaid diagram…</Text>
        </View>
      );
    }
  }

  return (
    <Scroll
      style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      contentStyle={{
        paddingHorizontal: compact() ? 18 : 24,
        paddingTop: compact() ? 10 : 18,
        paddingBottom: compact() ? 10 : 16,
      }}
    >
      <View
        testID={compact() ? "solo-stream-compact" : "solo-stream-comfortable"}
        style={{
          width: "100%",
          maxWidth: 860,
          minWidth: 0,
          alignSelf: "center",
          gap: compact() ? 10 : 20,
        }}
      >
        <Each of={activeMessages()} key={(msg) => msg.id}>
          {(msg) => {
            const msgMatches = () => matchCountFor(msg().id);
            const isCurrentTarget = () => currentMatchMsgId() === msg().id && msgMatches() > 0;
            return (
            <If
              when={msg().role === "user"}
              else={
                <View
                  testID="solo-msg-assistant"
                  style={{
                    width: "100%",
                    minWidth: 0,
                    gap: 10,
                    ...(msgMatches() > 0
                      ? {
                          padding: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: isCurrentTarget() ? tokens().accentBg : tokens().borderDefault,
                          backgroundColor: tokens().surfaceCard,
                        }
                      : {}),
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        overflow: "hidden",
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                      }}
                    >
                      <Image
                        src={dark() ? BRAND_ASSETS.headDark : BRAND_ASSETS.headLight}
                        style={{ width: 20, height: 20, objectFit: "cover" }}
                      />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
                      {tr("app.title")}
                    </Text>
                    <If when={msgMatches() > 0}>
                      <View
                        testID={`find-match-badge-${msg().id}`}
                        style={{
                          paddingHorizontal: 6,
                          paddingVertical: 1,
                          borderRadius: 6,
                          backgroundColor: isCurrentTarget() ? tokens().accentBg : tokens().accentSoft,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: "600",
                            color: isCurrentTarget() ? tokens().accentFg : tokens().textPrimary,
                          }}
                        >
                          {`${msgMatches()} ${tr("find.matchBadge")}`}
                        </Text>
                      </View>
                    </If>
                    <If when={Boolean(msg().streaming)}>
                      <Text style={{ fontSize: 11, color: tokens().info }}>
                        {tr("solo.streaming")}
                      </Text>
                    </If>
                  </View>

                  <If when={msg().thinking}>
                    {(think) => (
                      <View
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "d8"),
                          gap: 6,
                        }}
                      >
                        <Button
                          testID={`thinking-toggle-${msg().id}`}
                          onPress={() => toggleThinking(msg().id)}
                          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                        >
                          <Icon name="brain" size={13} color={tokens().textSecondary} />
                          <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textSecondary }}>
                            {tr("solo.thinking")}
                          </Text>
                          <Icon
                            name={msg().thinkingExpanded ? "chevron-down" : "chevron-right"}
                            size={13}
                            color={tokens().textTertiary}
                          />
                        </Button>
                        <If when={Boolean(msg().thinkingExpanded)}>
                          <Text
                            testID={`thinking-body-${msg().id}`}
                            style={{ fontSize: 12, color: tokens().textTertiary, lineHeight: 18 }}
                          >
                            {think()}
                          </Text>
                        </If>
                      </View>
                    )}
                  </If>

                  <TextView
                    testID={`solo-textview-${msg().id}`}
                    markdown={msg().content}
                    options={{ streaming: Boolean(msg().streaming), math: true, alerts: true }}
                    extensions={[{ name: "mermaid", language: "mermaid" }]}
                    renderCustom={(node) => renderMermaidCustom(node.text ?? "")}
                    selectable
                    codeBlockScrollbar
                    codeBlockActions={[{ id: "copy" }]}
                    style={{ width: "100%", minWidth: 0 }}
                  />

                  <If when={Boolean(msg().toolCalls?.length)}>
                    <View style={{ gap: 6 }}>
                      <Each of={msg().toolCalls ?? []} key={(tc) => tc.id}>
                        {(tc) => (
                          <View
                            style={{
                              paddingHorizontal: 12,
                              paddingVertical: 8,
                              borderRadius: 10,
                              borderWidth: 1,
                              borderColor: tokens().borderSubtle,
                              backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "d8"),
                              gap: 6,
                            }}
                          >
                            <Button
                              testID={`tool-toggle-${tc().id}`}
                              onPress={() => toggleToolCall(msg().id, tc().id)}
                              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                            >
                              <Icon name="wrench" size={13} color={tokens().textSecondary} />
                              <Text
                                style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: "500", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}
                              >
                                {`${tc().name}: ${tc().summary}`}
                              </Text>
                              <Icon
                                name={tc().expanded ? "chevron-down" : "chevron-right"}
                                size={13}
                                color={tokens().textTertiary}
                              />
                            </Button>
                            <If when={tc().expanded}>
                              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                                {tc().output}
                              </Text>
                            </If>
                          </View>
                        )}
                      </Each>
                    </View>
                  </If>

                  <If when={msg().approval}>
                    {(apr) => (
                      <View
                        testID="solo-approval-card"
                        style={{
                          padding: 12,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: tokens().warning,
                          backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb"),
                          gap: 8,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Icon name="shield" size={14} color={tokens().warning} />
                          <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().warning }}>
                            {tr("solo.approvalTitle")}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {apr().commandOrPath}
                        </Text>
                        <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                          {apr().reason}
                        </Text>
                        <If
                          when={apr().status === "pending"}
                          else={
                            <Text
                              testID="solo-approval-status"
                              style={{
                                fontSize: 12,
                                fontWeight: "600",
                                color:
                                  apr().status === "denied"
                                    ? tokens().destructive
                                    : tokens().success,
                              }}
                            >
                              {apr().status === "approved_session"
                                ? tr("solo.approvedSession")
                                : apr().status === "approved"
                                  ? tr("solo.approved")
                                  : tr("solo.denied")}
                            </Text>
                          }
                        >
                          <View style={{ flexDirection: "row", gap: 8 }}>
                            <Button
                              testID="solo-approve-btn"
                              onPress={() => {
                                void resolveApproval(msg().id, "approved");
                              }}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: 7,
                                backgroundColor: tokens().success,
                              }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                                {tr("solo.approve")}
                              </Text>
                            </Button>
                            <Button
                              testID="solo-approve-session-btn"
                              onPress={() => {
                                void resolveApproval(msg().id, "approved_session");
                              }}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: 7,
                                borderWidth: 1,
                                borderColor: tokens().success,
                                backgroundColor: tokens().surfaceElevated,
                              }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().success }}>
                                {tr("solo.approveSession")}
                              </Text>
                            </Button>
                            <Button
                              testID="solo-deny-btn"
                              onPress={() => {
                                void resolveApproval(msg().id, "denied");
                              }}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                borderRadius: 7,
                                borderWidth: 1,
                                borderColor: tokens().destructive,
                              }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().destructive }}>
                                {tr("solo.deny")}
                              </Text>
                            </Button>
                          </View>
                        </If>
                      </View>
                    )}
                  </If>
                </View>
              }
            >
              <View
                testID="solo-msg-user"
                style={{
                  alignSelf: "flex-end",
                  maxWidth: "82%",
                  paddingHorizontal: 15,
                  paddingVertical: 10,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor:
                    msgMatches() > 0
                      ? isCurrentTarget()
                        ? tokens().accentBg
                        : tokens().borderDefault
                      : tokens().borderSubtle,
                  backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "f0"),
                  gap: 6,
                }}
              >
                <If when={msgMatches() > 0}>
                  <View
                    testID={`find-match-badge-${msg().id}`}
                    style={{
                      alignSelf: "flex-end",
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      borderRadius: 6,
                      backgroundColor: isCurrentTarget() ? tokens().accentBg : tokens().accentSoft,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "600",
                        color: isCurrentTarget() ? tokens().accentFg : tokens().textPrimary,
                      }}
                    >
                      {`${msgMatches()} ${tr("find.matchBadge")}`}
                    </Text>
                  </View>
                </If>
                <TextView
                  testID={`solo-textview-${msg().id}`}
                  markdown={msg().content}
                  options={{ math: true, alerts: true }}
                  selectable
                />
              </View>
            </If>
            );
          }}
        </Each>
      </View>
    </Scroll>
  );
}
