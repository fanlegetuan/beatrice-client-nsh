import { Text, View, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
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
  resolveChatForkAnchorAction,
  runChatCommandAction,
  togglePinChatEmployeeAction,
} from "../../state/teamP2Store";
import { activeChatId, loadRealTeamDomain } from "../../state/teamStore";
import { buildChatForkCommandBody } from "../../transport/teamP2Client";
import { activeTheme } from "../../theme/themeStore";

/** P2 1:1 Employee Chat depth bar: Unread/Read-All, Pinned Employees, Pending/Queued Runs, Wakeups, Commands & File Access. */
export function EmployeeChatP2Controls(props: {
  chatId: string;
  employeeId: string;
  lastMessageId?: string;
  lastAssistantRunId?: string | null;
  lastFailedMessageId?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const expanded = signal(false);
  const filePathDraft = signal("");
  const resolveSpaceId = () =>
    activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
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
            onPress={() => {
              const sp = resolveSpaceId();
              if (!sp) return;
              void togglePinChatEmployeeAction(
                connectionMode(),
                credentials(),
                sp,
                props.employeeId,
                refreshCurrentCredentials,
              );
            }}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: isEmpPinned() ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
              {isEmpPinned() ? tr("team.p2.unpinEmployee") : tr("team.p2.pinEmployee")}
            </Text>
          </Button>
          <Button
            testID="chat-p2-read-all-btn"
            onPress={async () => {
              const sp = resolveSpaceId();
              if (!sp) return;
              await markAllSpaceChatsReadAction(connectionMode(), credentials(), sp, refreshCurrentCredentials);
              showToast({ title: tr("team.p2.markedAllChatsRead"), tone: "info" });
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {`${tr("team.p2.readAll")} (${unreadTotal()})`}
            </Text>
          </Button>
          <Button
            testID="chat-p2-fork-btn"
            onPress={async () => {
              const preferredRunId = props.lastAssistantRunId || activeChatPending()?.run_id || "";
              const resolved = await resolveChatForkAnchorAction(
                connectionMode(),
                credentials(),
                props.chatId,
                preferredRunId,
                refreshCurrentCredentials,
              );
              if (!resolved) {
                showToast({ title: tr("team.p2.noRunToFork"), tone: "info" });
                return;
              }
              const res = await runChatCommandAction(
                connectionMode(),
                credentials(),
                props.chatId,
                buildChatForkCommandBody(resolved.revision, resolved.anchor),
                refreshCurrentCredentials,
              );
              if (res.targetChatId) {
                const sp = resolveSpaceId();
                const creds = credentials();
                if (connectionMode() === "real" && creds && sp) {
                  void loadRealTeamDomain(creds, sp, refreshCurrentCredentials).catch((err) => reportSilentError("features.team.EmployeeChatP2Controls", err));
                }
                activeChatId.set(res.targetChatId);
              }
              showToast({ title: `${tr("team.p2.forkChat")}: ${res.status}`, tone: "success" });
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.forkChat")}</Text>
          </Button>
          <Button
            testID="chat-p2-regen-qa-btn"
            onPress={async () => {
              if (!props.lastMessageId) {
                showToast({ title: tr("team.p2.noMessageTarget"), tone: "info" });
                return;
              }
              await regenerateChatQuickActionsAction(
                connectionMode(),
                credentials(),
                props.chatId,
                props.lastMessageId,
                refreshCurrentCredentials,
              );
              showToast({ title: tr("team.p2.quickActionsRefreshed"), tone: "info" });
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.regenActions")}</Text>
          </Button>
        </View>

        <View style={{ flexDirection: "row", gap: 5 }}>
          <Button
            testID="chat-p2-sync-btn"
            onPress={() => {
              const sp = resolveSpaceId();
              if (!sp) return;
              void loadChatP2StateAction(
                connectionMode(),
                credentials(),
                sp,
                props.chatId,
                refreshCurrentCredentials,
              );
            }}
            style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Icon name="refresh-cw" size={11} color={tokens().textSecondary} />
          </Button>
          <Button
            testID="chat-p2-expand-btn"
            onPress={() => expanded.set(!expanded())}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
          >
            <Text style={{ fontSize: 12, color: tokens().accentBg }}>
              {expanded()
                ? tr("team.p2.hideControls")
                : `${tr("team.p2.wakeupsAndQueue")} (${activeChatWakeups().length})`}
            </Text>
          </Button>
        </View>
      </View>

      <If when={expanded()}>
        <View testID="chat-p2-expanded-drawer" style={{ gap: 6, paddingTop: 4 }}>
          <If when={(activeChatPending()?.queued.length ?? 0) > 0}>
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                  {`${tr("team.p2.queuedTurns")} (${activeChatPending()!.queued.length})`}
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
                  <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("team.p2.clearQueue")}</Text>
                </Button>
              </View>
              <Each of={activeChatPending()!.queued} key={(q) => q.run_id}>
                {(q) => (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, padding: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
                    <Text style={{ fontSize: 12, color: tokens().textPrimary, flex: 1, numberOfLines: 1, textOverflow: "ellipsis" }}>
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
                      <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.prioritize")}</Text>
                    </Button>
                    <Button
                      testID={`chat-queue-cancel-${q().run_id}`}
                      onPress={() =>
                        void manageChatQueueAction(
                          connectionMode(),
                          credentials(),
                          props.chatId,
                          { kind: "cancel", runId: q().run_id },
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("common.cancel")}</Text>
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={activeChatWakeups().length > 0}>
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("team.p2.chatWakeups")}
              </Text>
              <Each of={activeChatWakeups()} key={(w) => w.id}>
                {(w) => (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, padding: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
                    <Text style={{ fontSize: 12, color: tokens().textPrimary, flex: 1 }}>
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
                      <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.p2.retry")}</Text>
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
                      <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("common.cancel")}</Text>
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
                  <View style={{ flexDirection: "row", justifyContent: "space-between", padding: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {`${tr("team.p2.restoredDraft")}: ${r().content.slice(0, 48)}`}
                    </Text>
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
                placeholder={tr("team.p2.fileTicketPlaceholder")}
                onChange={({ value }) => filePathDraft.set(value)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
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
                showToast({ title: `${tr("team.p2.fileTicketReady")}: ${t.path}`, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.downloadTicket")}</Text>
            </Button>
            <Button
              testID="chat-p2-dismiss-fail-btn"
              onPress={() => {
                const targetMsgId = props.lastFailedMessageId || props.lastMessageId || "";
                if (!targetMsgId) {
                  showToast({ title: tr("team.p2.noMessageTarget"), tone: "info" });
                  return;
                }
                void manageChatQueueAction(
                  connectionMode(),
                  credentials(),
                  props.chatId,
                  { kind: "dismiss-failure", messageId: targetMsgId },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.dismissError")}</Text>
            </Button>
          </View>
        </View>
      </If>
    </View>
  );
}
