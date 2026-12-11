import { Scroll, Text, View, signal } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { tr } from "../../i18n";
import { sendActiveTeamChatMessage, startChatWithEmployee } from "../../state/appStore";
import {
  activeChatId,
  chatMessagesById,
  spaceEmployees,
  teamChats,
} from "../../state/teamStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";

export function EmployeeChatView() {
  const tokens = () => activeTheme().tokens;
  const draft = signal("");

  const activeChat = () => teamChats().find((c) => c.id === activeChatId()) ?? teamChats()[0] ?? null;
  const messages = () => {
    const chat = activeChat();
    return chat ? (chatMessagesById()[chat.id] ?? []) : [];
  };

  async function handleSend(): Promise<void> {
    const chat = activeChat();
    const text = draft().trim();
    if (!chat || !text) return;
    draft.set("");
    await sendActiveTeamChatMessage(chat.id, text);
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
        <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary }}>
          {tr("team.nav.chat")}
        </Text>
        <Scroll style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: 6 }}>
            <Each of={teamChats()} key={(c) => c.id}>
              {(c) => (
                <Button
                  testID={`team-chat-thread-${c().id}`}
                  onPress={() => activeChatId.set(c().id)}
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
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {c().employee_name}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                      {c().title}
                    </Text>
                  </View>
                </Button>
              )}
            </Each>
          </View>
        </Scroll>

        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>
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
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{`+ ${emp().display_name}`}</Text>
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
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
            {activeChat()?.employee_name ?? tr("team.nav.chat")}
          </Text>
        </View>

        <Scroll style={{ flex: 1, minHeight: 0, padding: 16 }}>
          <View style={{ gap: 10, maxWidth: 820 }}>
            <Each of={messages()} key={(m) => m.id}>
              {(m) => (
                <View
                  testID={`team-chat-msg-${m().role}`}
                  style={{
                    padding: 12,
                    borderRadius: 9,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor:
                      m().role === "user"
                        ? withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb")
                        : withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                    {m().author_name}
                  </Text>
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
                fontSize: 13,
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("solo.send")}
            </Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
