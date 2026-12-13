/**
 * Team 1:1 Chat Left Thread List Pane (`M6:team/ChatPage` + `ChatThreadList` + `QuickEmployeeBar`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/chat/ChatThreadList.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/pages/ChatPage.tsx`
 */
import { Image, Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  startChatWithEmployee,
  startFreshChatWithEmployee,
} from "../../state/appStore";
import {
  loadChatP2StateAction,
  pinnedChatEmployeeIds,
  spacePendingChats,
  togglePinChatEmployeeAction,
} from "../../state/teamP2Store";
import { activeChatId, loadArchivedTeamChatsAction, spaceEmployees, teamChats, teamIssuesLoading } from "../../state/teamStore";
import {
  deleteTeamChatAction,
  markTeamChatReadAction,
  showArchivedChats,
} from "../../state/teamWaveCStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { cancelIssueRun } from "../../transport/teamClient";
import type { TeamChatSession } from "../../transport/types";
import { INBOX_LIST_HEADER_HEIGHT } from "./inboxModel";
import {
  MAX_PINNED_EMPLOYEES,
  clearTeamChatDraft,
  engineDisplayLabel,
  formatChatListTime,
  groupTeamChats,
  headChatRuns,
  teamChatDraftKey,
  toChatPreview,
  usableChatEmployees,
} from "./employeesChatModel";

export function ChatThreadListPane(props: {
  activeChatId: () => string;
  onSelectChat: (chat: TeamChatSession) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const newPickerOpen = signal(false);
  const pinPickerOpen = signal(false);
  const confirmStopChatId = signal<string | null>(null);
  const confirmDeleteChatId = signal<string | null>(null);
  const deleting = signal(false);

  const spaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const usable = () => usableChatEmployees(spaceEmployees());
  const groups = () => groupTeamChats(teamChats());
  const runningMap = () => headChatRuns(spacePendingChats());
  const awaitingSet = () =>
    new Set(spacePendingChats().filter((r) => r.awaiting).map((r) => r.chat_id));

  const pinnedEmployees = () => {
    const byId = new Map(usable().map((e) => [e.id, e]));
    return pinnedChatEmployeeIds()
      .map((id) => byId.get(id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .slice(0, MAX_PINNED_EMPLOYEES);
  };
  const addableToPin = () => {
    const pinnedSet = new Set(pinnedChatEmployeeIds());
    return usable().filter((e) => !pinnedSet.has(e.id));
  };
  const canAddPinned = () => addableToPin().length > 0 && pinnedEmployees().length < MAX_PINNED_EMPLOYEES;

  async function handleStopRun(chatId: string): Promise<void> {
    const runId = runningMap().get(chatId);
    confirmStopChatId.set(null);
    if (!runId) return;
    if (connectionMode() === "real" && credentials()) {
      try {
        await cancelIssueRun(credentials()!, runId, refreshCurrentCredentials);
      } catch (err) {
        showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
      }
    }
    const sp = spaceId();
    if (sp) {
      void loadChatP2StateAction(connectionMode(), credentials(), sp, chatId, refreshCurrentCredentials);
    }
  }

  async function handleInlineDelete(chatId: string): Promise<void> {
    deleting.set(true);
    try {
      await deleteTeamChatAction({
        mode: connectionMode(),
        creds: credentials(),
        chatId,
        refreshToken: refreshCurrentCredentials,
      });
      await clearTeamChatDraft(teamChatDraftKey(spaceId(), chatId));
      showToast({ title: tr("team.chat.deleted"), tone: "info" });
    } finally {
      deleting.set(false);
      confirmDeleteChatId.set(null);
    }
  }

  function renderChatRow(chat: () => TeamChatSession) {
    const archived = () => chat().status === "archived" || Boolean(chat().archived);
    const active = () => props.activeChatId() === chat().id;
    const unread = () => !archived() && (Boolean(chat().has_unread) || chat().unread_count > 0) && !active();
    const typing = () => runningMap().has(chat().id);
    const waiting = () => awaitingSet().has(chat().id);
    const failed = () => Boolean(chat().last_message?.failure_reason);
    const stopping = () => typing() && confirmStopChatId() === chat().id;
    const deleteAsk = () => confirmDeleteChatId() === chat().id;

    const previewText = () => {
      const last = chat().last_message;
      if (!last) return tr("team.chat.list.noMessages");
      const prefix = last.role === "user" ? tr("team.chat.list.you") : "";
      return `${prefix}${toChatPreview(last.content) || tr("team.chat.list.noMessages")}`;
    };

    const empEngine = () =>
      spaceEmployees().find((e) => e.id === chat().employee_id)?.engine ?? "claude-code";

    return (
      <View
        testID={`team-chat-row-wrap-${chat().id}`}
        style={{
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: active()
            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
            : themeColor("border-default", tokens().borderDefault),
          backgroundColor: active()
            ? themeColor("accent-soft", tokens().accentSoft)
            : themeColor("surface-elevated", tokens().surfaceElevated),
          paddingHorizontal: SPACE["2.5"],
          paddingVertical: SPACE["2"],
          gap: SPACE["1"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          <Button
            testID={`team-chat-thread-${chat().id}`}
            onPress={() => {
              props.onSelectChat(chat());
              if (chat().unread_count > 0 || chat().has_unread) {
                void markTeamChatReadAction({
                  mode: connectionMode(),
                  creds: credentials(),
                  chatId: chat().id,
                  refreshToken: refreshCurrentCredentials,
                });
              }
            }}
            style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
          >
            <Image
              src={empEngine() === "codex" ? BRAND_ASSETS.codexAvatar : BRAND_ASSETS.beatriceAvatar}
              style={{ width: 28, height: 28, borderRadius: RADIUS.full, opacity: archived() ? 0.55 : 1 }}
            />
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["1"] }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flex: 1, minWidth: 0 }}>
                  <If when={Boolean(chat().issue_id)}>
                    <Icon name="check-circle-2" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                  </If>
                  <Text
                    style={{
                      fontSize: FONT["13"],
                      fontWeight: unread() || active() ? WEIGHT.semibold : WEIGHT.medium,
                      color: themeColor("text-primary", tokens().textPrimary),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {`${chat().pinned ? "📌 " : ""}${chat().title || tr("team.chat.untitled")}`}
                  </Text>
                </View>

                {/* Right indicator: waiting / failed / unread dot, else formatted time */}
                <If
                  when={waiting() || failed() || unread()}
                  else={
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {formatChatListTime(chat().updated_at, currentLocale())}
                    </Text>
                  }
                >
                  <View
                    testID={`team-chat-dot-${chat().id}`}
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: RADIUS.full,
                      backgroundColor: waiting()
                        ? themeColor("card-status-awaiting", tokens().warning)
                        : failed()
                          ? themeColor("card-status-error", tokens().destructive)
                          : themeColor("card-status-done", tokens().success),
                    }}
                  />
                </If>
              </View>

              {/* Second line: inline ConfirmRow OR Replying… OR last message preview */}
              <If when={!stopping() && !deleteAsk()}>
                <Text
                  style={{
                    fontSize: FONT.xs,
                    color: unread()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("text-secondary", tokens().textSecondary),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {typing() && !waiting() ? tr("team.chat.list.typing") : previewText()}
                </Text>
              </If>
            </View>
          </Button>

          {/* Compact row action buttons: Stop (when running) & inline Delete */}
          <View style={{ flexDirection: "row", gap: SPACE["0.5"], alignItems: "center" }}>
            <If when={typing()}>
              <Button
                testID={`team-chat-row-stop-${chat().id}`}
                onPress={() => {
                  confirmDeleteChatId.set(null);
                  confirmStopChatId.set(chat().id);
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{ padding: SPACE["1"], borderRadius: RADIUS.sm }}
              >
                <Icon name="square" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
              </Button>
            </If>
            <Button
              testID={`team-chat-row-del-${chat().id}`}
              onPress={() => {
                confirmStopChatId.set(null);
                confirmDeleteChatId.set(chat().id);
              }}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{ padding: SPACE["1"], borderRadius: RADIUS.sm }}
            >
              <Icon name="trash-2" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          </View>
        </View>

        {/* Inline ConfirmRow for Stop (upstream ChatThreadList.tsx:73-116) */}
        <If when={stopping()}>
          <View
            testID={`team-chat-inline-stop-${chat().id}`}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], paddingTop: SPACE["0.5"] }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
              {tr("team.chat.list.stopTitle")}
            </Text>
            <Button onPress={() => confirmStopChatId.set(null)} style={{ paddingHorizontal: SPACE["1"] }}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.chat.list.stopKeep")}
              </Text>
            </Button>
            <Button
              testID={`team-chat-inline-stop-confirm-${chat().id}`}
              onPress={() => void handleStopRun(chat().id)}
              style={{ paddingHorizontal: SPACE["1"] }}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("error-fg", tokens().destructive) }}>
                {tr("team.chat.list.stopConfirm")}
              </Text>
            </Button>
          </View>
        </If>

        {/* Inline ConfirmRow for Delete (upstream ChatThreadList.tsx:73-116) */}
        <If when={deleteAsk()}>
          <View
            testID={`team-chat-inline-delete-${chat().id}`}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], paddingTop: SPACE["0.5"] }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
              {tr("team.chat.list.deleteInline")}
            </Text>
            <Button disabled={deleting()} onPress={() => confirmDeleteChatId.set(null)} style={{ paddingHorizontal: SPACE["1"] }}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("dialog.cancel")}
              </Text>
            </Button>
            <Button
              testID={`team-chat-inline-delete-confirm-${chat().id}`}
              disabled={deleting()}
              onPress={() => void handleInlineDelete(chat().id)}
              style={{ paddingHorizontal: SPACE["1"] }}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("error-fg", tokens().destructive) }}>
                {tr("team.chat.list.deleteConfirm")}
              </Text>
            </Button>
          </View>
        </If>
      </View>
    );
  }

  const archivedLoading = signal(false);
  const archivedError = signal<string | null>(null);

  async function fetchArchivedList(): Promise<void> {
    if (connectionMode() !== "real") return;
    archivedLoading.set(true);
    archivedError.set(null);
    try {
      await loadArchivedTeamChatsAction(credentials(), connectionMode(), spaceId(), refreshCurrentCredentials);
    } catch (err) {
      archivedError.set(err instanceof Error ? err.message : tr("team.chat.list.loadFailed"));
    } finally {
      archivedLoading.set(false);
    }
  }

  return (
    <View
      testID="team-chat-list-pane"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        backgroundColor: withBackdropAlpha(
          themeColor("content-area", tokens().surfaceElevated),
          wallpaperMode(),
          "d4",
        ),
      }}
    >
      {/* 46px Header (upstream ChatThreadList.tsx:9 + listRow.ts:60) */}
      <View
        style={{
          height: INBOX_LIST_HEADER_HEIGHT,
          paddingHorizontal: SPACE["3"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["2"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {showArchivedChats() ? tr("team.chat.list.archived") : tr("team.chat.list.title")}
          </Text>
          <Button
            testID="team-chat-new-btn"
            onPress={() => newPickerOpen.set(!newPickerOpen())}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              width: 26,
              height: 26,
              borderRadius: RADIUS.md,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="plus"
              size={14}
              color={
                usable().length > 0
                  ? themeColor("text-secondary", tokens().textSecondary)
                  : themeColor("text-placeholder", tokens().textTertiary)
              }
            />
          </Button>
        </View>
        <Button
          testID="team-chat-show-archived-btn"
          onPress={() => {
            const next = !showArchivedChats();
            showArchivedChats.set(next);
            if (next) void fetchArchivedList();
          }}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1"],
            borderRadius: RADIUS.md,
            backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {showArchivedChats() ? tr("solo.hideArchived") : tr("solo.showArchived")}
          </Text>
        </Button>
      </View>

      <If when={archivedLoading() || (teamIssuesLoading() && teamChats().length === 0)}>
        <View testID="team-chat-list-loading" style={{ padding: SPACE["3"], gap: SPACE["1.5"] }}>
          <View style={{ height: 14, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }} />
          <View style={{ height: 14, width: 160, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }} />
        </View>
      </If>

      <If when={Boolean(archivedError())}>
        <View testID="team-chat-list-error" style={{ padding: SPACE["2.5"], gap: SPACE["1.5"], flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
            {archivedError() ?? tr("team.chat.list.loadFailed")}
          </Text>
          <Button
            testID="team-chat-list-retry"
            onPress={() => void fetchArchivedList()}
            style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault) }}
          >
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.inbox.list.retry")}
            </Text>
          </Button>
        </View>
      </If>

      {/* New Chat Employee Picker popover */}
      <If when={newPickerOpen()}>
        <View
          testID="team-chat-new-picker"
          style={{
            margin: SPACE["2"],
            padding: SPACE["2"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            gap: SPACE["1.5"],
            boxShadow: themeShadow("menu"),
          }}
        >
          <If
            when={usable().length > 0}
            else={
              <View style={{ alignItems: "center", gap: SPACE["2"], padding: SPACE["2"] }}>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.chat.list.noEmployees")}
                </Text>
                <Button
                  testID="team-chat-create-emp-cta"
                  onPress={() => {
                    newPickerOpen.set(false);
                    activeTeamNav.set("employees");
                  }}
                  style={{
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1"],
                    borderRadius: RADIUS.md,
                    backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("team.chat.list.createEmployee")}
                  </Text>
                </Button>
              </View>
            }
          >
            <Each of={usable()} key={(e) => e.id}>
              {(emp) => (
                <Button
                  testID={`team-chat-new-pick-${emp().id}`}
                  onPress={() => {
                    newPickerOpen.set(false);
                    void startFreshChatWithEmployee(emp());
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.md,
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {emp().display_name || emp().name}
                  </Text>
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {engineDisplayLabel(emp().engine)}
                  </Text>
                </Button>
              )}
            </Each>
          </If>
        </View>
      </If>

      {/* QuickEmployeeBar (upstream ChatThreadList.tsx:225-307, max 5 pinned employees) */}
      <If when={usable().length > 0 && (pinnedEmployees().length > 0 || canAddPinned())}>
        <View
          testID="team-chat-quick-bar"
          style={{
            paddingHorizontal: SPACE["3"],
            paddingTop: SPACE["2"],
            paddingBottom: SPACE["1.5"],
            gap: SPACE["1.5"],
            borderBottomWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
            <Each of={pinnedEmployees()} key={(e) => e.id}>
              {(emp) => (
                <View
                  testID={`team-chat-quick-emp-${emp().id}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1"],
                    paddingLeft: SPACE["1"],
                    paddingRight: SPACE["1.5"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.full,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Button
                    testID={`team-chat-quick-start-${emp().id}`}
                    onPress={() => void startFreshChatWithEmployee(emp())}
                    style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}
                  >
                    <Image
                      src={emp().engine === "codex" ? BRAND_ASSETS.codexAvatar : BRAND_ASSETS.beatriceAvatar}
                      style={{ width: 20, height: 20, borderRadius: RADIUS.full }}
                    />
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary), maxWidth: 80, numberOfLines: 1, textOverflow: "ellipsis" }}>
                      {emp().display_name || emp().name}
                    </Text>
                  </Button>
                  <Button
                    testID={`team-chat-quick-unpin-${emp().id}`}
                    onPress={() => {
                      const sp = spaceId();
                      if (!sp) return;
                      void togglePinChatEmployeeAction(connectionMode(), credentials(), sp, emp().id, refreshCurrentCredentials);
                    }}
                    style={{ padding: SPACE["0.5"] }}
                  >
                    <Icon name="x" size={9} color={themeColor("text-tertiary", tokens().textTertiary)} />
                  </Button>
                </View>
              )}
            </Each>
            <If when={canAddPinned()}>
              <Button
                testID="team-chat-quick-add-btn"
                onPress={() => pinPickerOpen.set(!pinPickerOpen())}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: RADIUS.full,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="plus" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
              </Button>
            </If>
          </View>
          <If when={pinPickerOpen() && canAddPinned()}>
            <View testID="team-chat-quick-add-picker" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
              <Each of={addableToPin()} key={(e) => e.id}>
                {(emp) => (
                  <Button
                    testID={`team-chat-quick-pin-${emp().id}`}
                    onPress={() => {
                      pinPickerOpen.set(false);
                      const sp = spaceId();
                      if (!sp) return;
                      void togglePinChatEmployeeAction(connectionMode(), credentials(), sp, emp().id, refreshCurrentCredentials);
                    }}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["0.5"],
                      borderRadius: RADIUS.full,
                      backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                    }}
                  >
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`+ ${emp().display_name || emp().name}`}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>

      {/* Grouped Thread List: Pinned / Recent (or Archived) */}
      <Scroll style={{ flex: 1, minHeight: 0, padding: SPACE["2.5"] }}>
        <View style={{ gap: SPACE["2"] }}>
          <If when={!showArchivedChats()}>
            <If when={groups().pinned.length > 0}>
              <View style={{ gap: SPACE["1.5"] }}>
                <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary), paddingHorizontal: SPACE["1"] }}>
                  {tr("team.chat.list.pinnedGroup")}
                </Text>
                <Each of={groups().pinned} key={(c) => c.id}>
                  {(c) => renderChatRow(c)}
                </Each>
              </View>
            </If>
            <If when={groups().recent.length > 0}>
              <View style={{ gap: SPACE["1.5"] }}>
                <If when={groups().pinned.length > 0}>
                  <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary), paddingHorizontal: SPACE["1"] }}>
                    {tr("team.chat.list.recent")}
                  </Text>
                </If>
                <Each of={groups().recent} key={(c) => c.id}>
                  {(c) => renderChatRow(c)}
                </Each>
              </View>
            </If>
            <If when={groups().pinned.length === 0 && groups().recent.length === 0}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), textAlign: "center", paddingVertical: SPACE["6"] }}>
                {tr("team.chat.list.empty")}
              </Text>
            </If>
          </If>

          <If when={showArchivedChats()}>
            <If
              when={groups().archived.length > 0}
              else={
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), textAlign: "center", paddingVertical: SPACE["6"] }}>
                  {tr("team.chat.list.empty")}
                </Text>
              }
            >
              <Each of={groups().archived} key={(c) => c.id}>
                {(c) => renderChatRow(c)}
              </Each>
            </If>
          </If>
        </View>
      </Scroll>

      {/* Bottom quick-start employee buttons (preserves team-chat-start-${emp.id} testIDs) */}
      <If when={usable().length > 0}>
        <View
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["2"],
            borderTopWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            gap: SPACE["1.5"],
          }}
        >
          <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("team.chatStart")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
            <Each of={usable()} key={(emp) => emp.id}>
              {(emp) => (
                <Button
                  testID={`team-chat-start-${emp().id}`}
                  onPress={() => {
                    activeChatId.set("");
                    void startChatWithEmployee(emp());
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["1"],
                    borderRadius: RADIUS.md,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`+ ${emp().display_name || emp().name}`}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}
