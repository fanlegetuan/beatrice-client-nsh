import { Scroll, Text, View, signal } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  sendActiveTeamChatMessage,
  startChatWithEmployee,
} from "../../state/appStore";
import {
  activeChatId,
  chatMessagesById,
  spaceEmployees,
  teamChats,
} from "../../state/teamStore";
import { loadChatP2StateAction, manageChatQueueAction } from "../../state/teamP2Store";
import {
  deleteTeamChatAction,
  markTeamChatReadAction,
  regenerateTeamChatTitleAction,
  showArchivedChats,
  toggleArchiveTeamChatAction,
  togglePinTeamChatAction,
} from "../../state/teamWaveCStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { EmployeeChatP2Controls } from "./EmployeeChatP2Controls";
import {
  TeamMentionPalette,
  applyTrailingMention,
  extractTrailingMentionQuery,
} from "./TeamMentionPalette";

export function EmployeeChatView() {
  const tokens = () => activeTheme().tokens;
  const draft = signal("");

  const visibleChats = () =>
    teamChats().filter((c) => showArchivedChats() || !c.archived);
  const activeChat = () =>
    visibleChats().find((c) => c.id === activeChatId()) ?? visibleChats()[0] ?? null;
  const messages = () => {
    const chat = activeChat();
    return chat ? (chatMessagesById()[chat.id] ?? []) : [];
  };
  const lastAssistantRunId = () => {
    const list = messages();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].role === "assistant" && list[i].run_id) return list[i].run_id!;
    }
    return null;
  };
  const lastFailedMessageId = () => {
    const list = messages();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].failure_reason) return list[i].id;
    }
    return undefined;
  };

  async function handleSend(): Promise<void> {
    const chat = activeChat();
    const text = draft().trim();
    if (!chat || !text) return;
    draft.set("");
    await sendActiveTeamChatMessage(chat.id, text);
  }

  async function handleDeleteChat(chatId: string): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.chat.deleteTitle"),
      description: tr("team.chat.deleteDesc"),
      destructive: true,
    });
    if (!ok) return;
    await deleteTeamChatAction({
      mode: connectionMode(),
      creds: credentials(),
      chatId,
      refreshToken: refreshCurrentCredentials,
    });
    showToast({ title: tr("team.chat.deleted"), tone: "info" });
  }

  return (
    <View testID="team-chat-view" style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
      <View
        style={{
          width: 260,
          minHeight: 0,
          borderRightWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
          padding: 10,
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textTertiary }}>
            {tr("team.nav.chat")}
          </Text>
          <Button
            testID="team-chat-show-archived-btn"
            onPress={() => showArchivedChats.set(!showArchivedChats())}
            style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {showArchivedChats() ? tr("solo.hideArchived") : tr("solo.showArchived")}
            </Text>
          </Button>
        </View>
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: 6 }}>
            <Each of={visibleChats()} key={(c) => c.id}>
              {(c) => (
                <Button
                  testID={`team-chat-thread-${c().id}`}
                  onPress={() => {
                    activeChatId.set(c().id);
                    const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                    if (sp) {
                      void loadChatP2StateAction(
                        connectionMode(),
                        credentials(),
                        sp,
                        c().id,
                        refreshCurrentCredentials,
                      );
                    }
                    if (c().unread_count > 0) {
                      void markTeamChatReadAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        chatId: c().id,
                        refreshToken: refreshCurrentCredentials,
                      });
                    }
                  }}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor:
                      activeChat()?.id === c().id ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor:
                      activeChat()?.id === c().id ? tokens().accentSoft : tokens().surfaceCard,
                    alignItems: "flex-start",
                  }}
                >
                  <View style={{ gap: 2, width: "100%" }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                        {`${c().pinned ? "📌 " : ""}${c().employee_name}`}
                      </Text>
                      <If when={c().unread_count > 0}>
                        <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().accentBg }}>
                          {String(c().unread_count)}
                        </Text>
                      </If>
                    </View>
                    <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                      {`${c().archived ? `[${tr("team.p2.archivedBadge")}] ` : ""}${c().title}`}
                    </Text>
                  </View>
                </Button>
              )}
            </Each>
          </View>
        </Scroll>

        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textTertiary }}>
            {tr("team.chatStart")}
          </Text>
          <Each of={spaceEmployees()} key={(emp) => emp.id}>
            {(emp) => (
              <Button
                testID={`team-chat-start-${emp().id}`}
                onPress={() => {
                  void startChatWithEmployee(emp());
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  alignItems: "flex-start",
                }}
              >
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{`+ ${emp().display_name}`}</Text>
              </Button>
            )}
          </Each>
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <View
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            borderBottomWidth: 1,
            borderColor: tokens().borderSubtle,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
              {activeChat()?.employee_name ?? tr("team.nav.chat")}
            </Text>
            <If when={activeChat()}>
              {(chat) => (
                <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{chat().title}</Text>
              )}
            </If>
          </View>
          <If when={activeChat()}>
            {(chat) => (
              <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
                <Button
                  testID="team-chat-pin-btn"
                  onPress={() => {
                    void togglePinTeamChatAction({
                      mode: connectionMode(),
                      creds: credentials(),
                      chatId: chat().id,
                      refreshToken: refreshCurrentCredentials,
                    });
                  }}
                  style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                >
                  <Icon
                    name="pin"
                    size={12}
                    color={chat().pinned ? tokens().warning : tokens().textSecondary}
                  />
                </Button>
                <Button
                  testID="team-chat-regen-title-btn"
                  onPress={() => {
                    void regenerateTeamChatTitleAction({
                      mode: connectionMode(),
                      creds: credentials(),
                      chatId: chat().id,
                      refreshToken: refreshCurrentCredentials,
                    });
                  }}
                  style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.chat.regenTitle")}</Text>
                </Button>
                <Button
                  testID="team-chat-read-btn"
                  onPress={() => {
                    void markTeamChatReadAction({
                      mode: connectionMode(),
                      creds: credentials(),
                      chatId: chat().id,
                      refreshToken: refreshCurrentCredentials,
                    });
                  }}
                  style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.chat.markRead")}</Text>
                </Button>
                <Button
                  testID="team-chat-archive-btn"
                  onPress={() => {
                    void toggleArchiveTeamChatAction({
                      mode: connectionMode(),
                      creds: credentials(),
                      chatId: chat().id,
                      refreshToken: refreshCurrentCredentials,
                    });
                  }}
                  style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                >
                  <Icon name="archive" size={12} color={tokens().textSecondary} />
                </Button>
                <Button
                  testID="team-chat-delete-btn"
                  onPress={() => {
                    void handleDeleteChat(chat().id);
                  }}
                  style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                >
                  <Icon name="trash-2" size={12} color={tokens().destructive} />
                </Button>
              </View>
            )}
          </If>
        </View>

        <If when={activeChat()}>
          {(chat) => (
            <EmployeeChatP2Controls
              chatId={chat().id}
              employeeId={chat().employee_id}
              lastMessageId={messages()[messages().length - 1]?.id}
              lastAssistantRunId={lastAssistantRunId()}
              lastFailedMessageId={lastFailedMessageId()}
            />
          )}
        </If>

        <Scroll style={{ flex: 1, minHeight: 0, padding: 16 }}>
          <View style={{ gap: 10, maxWidth: 820 }}>
            <Each of={messages()} key={(m) => m.id}>
              {(m) => (
                <View
                  testID={`team-chat-msg-${m().role}`}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: m().failure_reason ? tokens().destructive : tokens().borderSubtle,
                    backgroundColor:
                      m().role === "user"
                        ? withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb")
                        : withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().accentBg }}>
                      {m().author_name}
                    </Text>
                    <If when={Boolean(m().failure_reason)}>
                      <Button
                        onPress={() => {
                          const cid = activeChat()?.id;
                          if (!cid) return;
                          void manageChatQueueAction(
                            connectionMode(),
                            credentials(),
                            cid,
                            { kind: "dismiss-failure", messageId: m().id },
                            refreshCurrentCredentials,
                          );
                        }}
                        style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().destructive }}>
                          {`${m().failure_reason} · ${tr("team.p2.dismissError")}`}
                        </Text>
                      </Button>
                    </If>
                  </View>
                  <TextView markdown={m().content} selectable />
                </View>
              )}
            </Each>
          </View>
        </Scroll>

        <View
          style={{
            padding: 12,
            borderTopWidth: 1,
            borderColor: tokens().borderSubtle,
            gap: 8,
          }}
        >
          <TeamMentionPalette
            open={extractTrailingMentionQuery(draft()) !== null}
            query={extractTrailingMentionQuery(draft()) ?? ""}
            testIDPrefix="team-chat-mention"
            onSelect={(handle) => draft.set(applyTrailingMention(draft(), handle))}
          />
          <View
            style={{
              flexDirection: "row",
              gap: 8,
              alignItems: "center",
            }}
          >
            <View style={{ flex: 1 }}>
              <Input
                testID="team-chat-input"
                value={draft()}
                placeholder={tr("team.chatInputPlaceholder")}
                onChange={({ value }) => draft.set(value)}
                onSubmit={() => {
                  void handleSend();
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 14,
                  color: tokens().textPrimary,
                  placeholderColor: tokens().textTertiary,
                  caretColor: tokens().accentBg,
                }}
              />
            </View>
            <Button
              testID="team-chat-send-btn"
              onPress={() => {
                void handleSend();
              }}
              style={{
                height: 36,
                paddingHorizontal: 14,
                borderRadius: 8,
                backgroundColor: tokens().accentBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
                {tr("solo.send")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </View>
  );
}
