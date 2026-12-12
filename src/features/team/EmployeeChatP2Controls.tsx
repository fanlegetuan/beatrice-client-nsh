import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  activeChatDraftRestores,
  activeChatInteractions,
  activeChatPending,
  activeChatWakeups,
  chatUnreadBySpace,
  dismissChatDraftRestoreAction,
  loadChatP2StateAction,
  manageChatQueueAction,
  markAllSpaceChatsReadAction,
  mutateChatWakeupAction,
  pinnedChatEmployeeIds,
  regenerateChatQuickActionsAction,
  requestChatFileTicketAction,
  runChatCommandAction,
  togglePinChatEmployeeAction,
} from "../../state/teamP2Store";
import { activeTheme } from "../../theme/themeStore";

/** P2 1:1 Employee Chat depth bar: Unread/Read-All, Pinned Employees, Pending/Queued Runs, Wakeups, Commands & File Access. */
export function EmployeeChatP2Controls(props: {
  chatId: string;
  employeeId: string;
  lastMessageId?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const expanded = signal(false);
  const filePathDraft = signal("");
  const spaceId = () => activeSpaceId() || "space-eng";
  const unreadTotal = () => Object.values(chatUnreadBySpace()).reduce((a, b) => a + b, 0);
  const isEmpPinned = () => pinnedChatEmployeeIds().includes(props.employeeId);

  return (
    <View
      testID="team-chat-p2-controls"
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderBottomWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <Button
            testID="chat-p2-pin-emp-btn"
            onPress={() =>
              void togglePinChatEmployeeAction(
                connectionMode(),
                credentials(),
                spaceId(),
                props.employeeId,
                refreshCurrentCredentials,
              )
            }
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 5,
              backgroundColor: isEmpPinned() ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
              {isEmpPinned() ? "Unpin Employee" : "Pin Employee"}
            </Text>
          </Button>
          <Button
            testID="chat-p2-read-all-btn"
            onPress={async () => {
              await markAllSpaceChatsReadAction(connectionMode(), credentials(), spaceId(), refreshCurrentCredentials);
              showToast({ title: "Marked all chats read", tone: "info" });
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
              {`Read All (${unreadTotal()})`}
            </Text>
          </Button>
          <Button
            testID="chat-p2-fork-btn"
            onPress={async () => {
              const res = await runChatCommandAction(
                connectionMode(),
                credentials(),
                props.chatId,
                { expected_revision: activeChatInteractions().revision, type: "fork", anchor: { kind: "assistant", seq: 1, run_id: activeChatPending()?.run_id || "run-1" } },
                refreshCurrentCredentials,
              );
              showToast({ title: `Fork command: ${res.status}`, tone: "success" });
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Fork Chat</Text>
          </Button>
          <Button
            testID="chat-p2-regen-qa-btn"
            onPress={async () => {
              await regenerateChatQuickActionsAction(
                connectionMode(),
                credentials(),
                props.chatId,
                props.lastMessageId || "msg-last",
                refreshCurrentCredentials,
              );
              showToast({ title: "Quick actions refreshed", tone: "info" });
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Regen Actions</Text>
          </Button>
        </View>

        <View style={{ flexDirection: "row", gap: 5 }}>
          <Button
            testID="chat-p2-sync-btn"
            onPress={() =>
              void loadChatP2StateAction(
                connectionMode(),
                credentials(),
                spaceId(),
                props.chatId,
                refreshCurrentCredentials,
              )
            }
            style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
          >
            <Icon name="refresh-cw" size={11} color={tokens().textSecondary} />
          </Button>
          <Button
            testID="chat-p2-expand-btn"
            onPress={() => expanded.set(!expanded())}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
          >
            <Text style={{ fontSize: 10, color: tokens().accentBg }}>
              {expanded() ? "Hide Controls" : `Wakeups & Queue (${activeChatWakeups().length})`}
            </Text>
          </Button>
        </View>
      </View>

      <If when={expanded()}>
        <View testID="chat-p2-expanded-drawer" style={{ gap: 6, paddingTop: 4 }}>
          <If when={(activeChatPending()?.queued.length ?? 0) > 0}>
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textSecondary }}>
                  {`Queued Turns (${activeChatPending()!.queued.length})`}
                </Text>
                <Button
                  onPress={() =>
                    void manageChatQueueAction(
                      connectionMode(),
                      credentials(),
                      props.chatId,
                      { kind: "cancel" },
                      refreshCurrentCredentials,
                    )
                  }
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                >
                  <Text style={{ fontSize: 9, color: tokens().destructive }}>Clear Queue</Text>
                </Button>
              </View>
              <Each of={activeChatPending()!.queued} key={(q) => q.run_id}>
                {(q) => (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, padding: 5, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}>
                    <Text style={{ fontSize: 10, color: tokens().textPrimary, flex: 1, numberOfLines: 1, textOverflow: "ellipsis" }}>
                      {q().content}
                    </Text>
                    <Button
                      onPress={() =>
                        void manageChatQueueAction(
                          connectionMode(),
                          credentials(),
                          props.chatId,
                          { kind: "prioritize", runId: q().run_id },
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                    >
                      <Text style={{ fontSize: 9, color: tokens().accentBg }}>Prioritize</Text>
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={activeChatWakeups().length > 0}>
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textSecondary }}>
                Chat Wakeups
              </Text>
              <Each of={activeChatWakeups()} key={(w) => w.id}>
                {(w) => (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, padding: 5, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}>
                    <Text style={{ fontSize: 10, color: tokens().textPrimary, flex: 1 }}>
                      {`${w().title} [${w().status}]`}
                    </Text>
                    <Button
                      testID={`chat-wakeup-retry-${w().id}`}
                      onPress={() =>
                        void mutateChatWakeupAction(
                          connectionMode(),
                          credentials(),
                          props.chatId,
                          w().id,
                          "retry",
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 9, color: tokens().accentBg }}>Retry</Text>
                    </Button>
                    <Button
                      testID={`chat-wakeup-cancel-${w().id}`}
                      onPress={() =>
                        void mutateChatWakeupAction(
                          connectionMode(),
                          credentials(),
                          props.chatId,
                          w().id,
                          "cancel",
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 9, color: tokens().destructive }}>Cancel</Text>
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={activeChatDraftRestores().length > 0}>
            <View style={{ gap: 4 }}>
              <Each of={activeChatDraftRestores()} key={(r) => r.id}>
                {(r) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 5, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}>
                    <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{`Restored Draft: ${r().content.slice(0, 48)}`}</Text>
                    <Button
                      onPress={() =>
                        void dismissChatDraftRestoreAction(
                          connectionMode(),
                          credentials(),
                          props.chatId,
                          r().id,
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ paddingHorizontal: 5, paddingVertical: 1 }}
                    >
                      <Icon name="x" size={10} color={tokens().textTertiary} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="chat-p2-file-path-input"
                value={filePathDraft()}
                placeholder="Request employee chat file ticket (e.g. report.md)"
                onChange={({ value }) => filePathDraft.set(value)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 10,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="chat-p2-file-access-btn"
              onPress={async () => {
                if (!filePathDraft().trim()) return;
                const t = await requestChatFileTicketAction(
                  connectionMode(),
                  credentials(),
                  props.chatId,
                  filePathDraft().trim(),
                  refreshCurrentCredentials,
                );
                showToast({ title: `File ticket ready: ${t.path}`, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Download Ticket</Text>
            </Button>
            <Button
              testID="chat-p2-dismiss-fail-btn"
              onPress={() =>
                void manageChatQueueAction(
                  connectionMode(),
                  credentials(),
                  props.chatId,
                  { kind: "dismiss-failure", messageId: props.lastMessageId || "msg-last" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Dismiss Error</Text>
            </Button>
          </View>
        </View>
      </If>
    </View>
  );
}
