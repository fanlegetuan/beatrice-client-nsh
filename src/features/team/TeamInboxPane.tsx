/**
 * Team Inbox split-pane (`M6:team/InboxPage` + `M6:team/InboxEmptyState`) aligned with upstream:
 *   - `client/apps/desktop/src/renderer/features/team/pages/InboxPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/inbox/EmptyState.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/useListColumnWidth.ts`
 */
import { Scroll, Text, View, effect, signal } from "nsh";
import { Button, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpaceId,
  activeTeamNav,
  archiveTeamInbox,
  connectionMode,
  credentials,
  openIssue,
  refreshCurrentCredentials,
  teamInbox,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  archivedInboxCursor,
  archivedInboxItems,
  inboxUnreadBySpace,
  manageInboxP2Action,
  snoozeIssueInboxAction,
  snoozedInboxItems,
} from "../../state/teamP2Store";
import { spaceStatuses } from "../../state/teamSpaceSettingsStore";
import { inboxFilter, runsByIssue } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { fetchTeamInbox, markTeamInboxRead } from "../../transport/teamClient";
import type { TeamInboxEntry } from "../../transport/types";
import {
  countInboxFilters,
  EMPTY_INBOX_FILTERS,
  filterInboxEntries,
  INBOX_LIST_MAX_WIDTH,
  INBOX_LIST_MIN_WIDTH,
  inboxCompactMode,
  inboxListWidth,
  selectAdjacentInboxIssueId,
  setInboxListWidthPref,
  type InboxBulkAction,
  type InboxFilterState,
  type InboxViewTab,
} from "./inboxModel";
import { IssueDetailPane } from "./IssueDetailPane";
import { TeamInboxHeader } from "./TeamInboxHeader";
import { TeamInboxRow } from "./TeamInboxRow";
import { TeamEmptyState, TeamNoMatches } from "./TeamNavBits";

function mapRawToInboxEntry(raw: Record<string, unknown>): TeamInboxEntry {
  return {
    id: String(raw.id ?? ""),
    issue_id: String(raw.issue_id ?? raw.id ?? ""),
    title: String(raw.issue_title ?? raw.title ?? raw.id ?? "Notification"),
    identifier: String(raw.issue_identifier ?? raw.identifier ?? "TEAM"),
    status_name: String(raw.issue_status ?? raw.status_name ?? "Archived"),
    status_key: typeof raw.issue_status === "string" ? raw.issue_status : undefined,
    status_category: typeof raw.issue_status_category === "string" ? raw.issue_status_category : null,
    priority: (raw.issue_priority as TeamInboxEntry["priority"]) ?? "medium",
    unread: raw.read === false || raw.unread === true,
    summary: String(raw.body ?? raw.summary ?? raw.archived_at ?? ""),
    updated_at: String(raw.snoozed_until ?? raw.created_at ?? raw.archived_at ?? ""),
    type: typeof raw.type === "string" ? raw.type : undefined,
    actor_type: typeof raw.actor_type === "string" ? raw.actor_type : null,
    actor_name: typeof raw.actor_name === "string" ? raw.actor_name : undefined,
    failed: Boolean(raw.failed),
    failure_text: typeof raw.failure_text === "string" ? raw.failure_text : undefined,
    snoozed_until: typeof raw.snoozed_until === "string" ? raw.snoozed_until : null,
    can_unsubscribe_archive: Boolean(raw.can_unsubscribe_archive),
  };
}

export function TeamInboxPane() {
  const tokens = () => activeTheme().tokens;
  const viewTab = signal<InboxViewTab>("inbox");
  const filters = signal<InboxFilterState>(EMPTY_INBOX_FILTERS);
  const mutedUndoByInboxId = signal<Record<string, string | null | undefined>>({});
  const lastUndo = signal<
    | { kind: "archive"; entry: TeamInboxEntry }
    | { kind: "mute"; entry: TeamInboxEntry; unsubscribedAt: string | null }
    | null
  >(null);
  const loadingExtra = signal(false);
  const tabLoading = signal(false);
  const tabLoadError = signal<string | null>(null);
  let loadGen = 0;
  let lastSpaceId = activeSpaceId();

  const effectiveFilters = (): InboxFilterState => ({
    ...filters(),
    unreadOnly: filters().unreadOnly || inboxFilter() === "unread",
  });

  const activeRunningIssueIds = (): Set<string> => {
    const out = new Set<string>();
    for (const [issueId, list] of Object.entries(runsByIssue())) {
      if (list.some((r) => r.status === "running" || r.status === "queued")) out.add(issueId);
    }
    return out;
  };

  const issueActivityOf = (issueId: string): "running" | "queued" | null => {
    const list = runsByIssue()[issueId] ?? [];
    if (list.some((r) => r.status === "running")) return "running";
    if (list.some((r) => r.status === "queued")) return "queued";
    return null;
  };

  const rawRowsForTab = (): TeamInboxEntry[] => {
    if (viewTab() === "snoozed") return snoozedInboxItems().map(mapRawToInboxEntry);
    if (viewTab() === "archived") return archivedInboxItems().map(mapRawToInboxEntry);
    return teamInbox();
  };

  const statusOptions = (): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const st of spaceStatuses()) {
      const name = st.name?.trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
    for (const row of rawRowsForTab()) {
      const name = row.status_name?.trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  };

  const visibleRows = (): TeamInboxEntry[] =>
    filterInboxEntries(rawRowsForTab(), effectiveFilters(), {
      archived: viewTab() === "archived",
      activeIssueIds: activeRunningIssueIds(),
      openGroupKey: viewTab() === "inbox" && activeIssueId() ? activeIssueId() : null,
    });

  const activeFilterCount = () => countInboxFilters(effectiveFilters(), viewTab() === "archived");
  const isBlank = () => rawRowsForTab().length === 0 && activeFilterCount() === 0 && !tabLoading() && !tabLoadError();
  const unreadSummaryTotal = () => Object.values(inboxUnreadBySpace()).reduce((a, b) => a + b, 0);

  async function loadSecondaryTab(tab: "archived" | "snoozed", spaceId: string): Promise<void> {
    const gen = ++loadGen;
    tabLoading.set(true);
    tabLoadError.set(null);
    try {
      await manageInboxP2Action(
        connectionMode(),
        credentials(),
        tab === "archived" ? { kind: "load-archived", spaceId } : { kind: "load-snoozed", spaceId },
        refreshCurrentCredentials,
      );
    } catch (err) {
      reportSilentError(`team.inbox.load.${tab}`, err);
      if (gen === loadGen) {
        tabLoadError.set(err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"));
      }
    } finally {
      if (gen === loadGen) tabLoading.set(false);
    }
  }

  // Reload archived/snoozed and clear per-space undo banners whenever the active space changes.
  effect(() => {
    const sp = activeSpaceId();
    if (sp === lastSpaceId) return;
    lastSpaceId = sp;
    lastUndo.set(null);
    mutedUndoByInboxId.set({});
    tabLoadError.set(null);
    const tab = viewTab();
    if (sp && (tab === "archived" || tab === "snoozed")) {
      void loadSecondaryTab(tab, sp);
    }
  });

  function advanceSelectionAfterRemove(removedIssueId: string, beforeRows: readonly TeamInboxEntry[]): void {
    const current = activeIssueId();
    const nextId = selectAdjacentInboxIssueId(beforeRows, removedIssueId, current);
    if (nextId !== current) {
      if (nextId) {
        void openIssue(nextId);
      } else {
        activeIssueId.set("");
      }
    }
  }

  async function refreshMainInbox(): Promise<void> {
    const sp = activeSpaceId();
    const creds = credentials();
    if (connectionMode() === "real" && creds && sp) {
      const rows = await fetchTeamInbox(creds, sp, refreshCurrentCredentials).catch((err) => {
        reportSilentError("team.inbox.refresh", err);
        return null;
      });
      if (rows) teamInbox.set(rows);
    }
  }

  function switchView(next: InboxViewTab): void {
    if (viewTab() === next) return;
    viewTab.set(next);
    tabLoadError.set(null);
    const sp = activeSpaceId();
    if (!sp) return;
    if (next === "archived" || next === "snoozed") {
      void loadSecondaryTab(next, sp);
    } else {
      loadGen += 1;
      tabLoading.set(false);
    }
  }

  function clearFilters(): void {
    inboxFilter.set("all");
    filters.set(EMPTY_INBOX_FILTERS);
  }

  async function handleUndoBanner(): Promise<void> {
    const undo = lastUndo();
    if (!undo) return;
    lastUndo.set(null);
    try {
      if (undo.kind === "mute") {
        await manageInboxP2Action(
          connectionMode(),
          credentials(),
          { kind: "undo-unsubscribe", inboxId: undo.entry.id, unsubscribedAt: undo.unsubscribedAt },
          refreshCurrentCredentials,
        );
        const nextMuted = { ...mutedUndoByInboxId() };
        delete nextMuted[undo.entry.id];
        mutedUndoByInboxId.set(nextMuted);
      } else {
        await manageInboxP2Action(
          connectionMode(),
          credentials(),
          { kind: "unarchive", inboxId: undo.entry.id },
          refreshCurrentCredentials,
        );
      }
      if (!teamInbox().some((it) => it.id === undo.entry.id)) {
        teamInbox.set([undo.entry, ...teamInbox()]);
      }
      await refreshMainInbox();
    } catch (err) {
      reportSilentError("team.inbox.undo", err);
      showToast({ title: tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  function handleArchiveOrRestore(entry: TeamInboxEntry): void {
    const beforeRows = visibleRows();
    if (viewTab() === "archived") {
      void manageInboxP2Action(connectionMode(), credentials(), { kind: "unarchive", inboxId: entry.id }, refreshCurrentCredentials)
        .then(() => {
          advanceSelectionAfterRemove(entry.issue_id, beforeRows);
          if (!teamInbox().some((it) => it.id === entry.id)) teamInbox.set([entry, ...teamInbox()]);
          void refreshMainInbox();
        })
        .catch((err) => {
          reportSilentError("team.inbox.unarchive", err);
          showToast({ title: tr("team.inbox.toast.actionFailed"), tone: "error" });
        });
      return;
    }
    lastUndo.set({ kind: "archive", entry });
    if (viewTab() === "snoozed") {
      snoozedInboxItems.set(snoozedInboxItems().filter((s) => String(s.id) !== entry.id));
    }
    archiveTeamInbox(entry.id);
    advanceSelectionAfterRemove(entry.issue_id, beforeRows);
    showToast({ title: tr("team.inbox.toast.archived"), tone: "info" });
  }

  async function handleSnooze(entry: TeamInboxEntry, until: string | null): Promise<void> {
    const beforeRows = visibleRows();
    try {
      await snoozeIssueInboxAction(connectionMode(), credentials(), entry.issue_id, until, refreshCurrentCredentials);
      if (until) {
        teamInbox.set(teamInbox().filter((it) => it.id !== entry.id));
        snoozedInboxItems.set([
          {
            id: entry.id,
            issue_id: entry.issue_id,
            issue_identifier: entry.identifier,
            issue_title: entry.title,
            issue_status: entry.status_name,
            issue_priority: entry.priority,
            body: entry.summary,
            snoozed_until: until,
          },
          ...snoozedInboxItems().filter((s) => String(s.id) !== entry.id),
        ]);
        if (viewTab() === "inbox") advanceSelectionAfterRemove(entry.issue_id, beforeRows);
      } else {
        snoozedInboxItems.set(snoozedInboxItems().filter((s) => String(s.id) !== entry.id));
        if (!teamInbox().some((it) => it.id === entry.id)) {
          teamInbox.set([{ ...entry, snoozed_until: null }, ...teamInbox()]);
        }
        if (viewTab() === "snoozed") advanceSelectionAfterRemove(entry.issue_id, beforeRows);
      }
      showToast({ title: until ? tr("team.inbox.snooze.snoozed") : tr("team.inbox.snooze.returned"), tone: "info" });
    } catch (err) {
      reportSilentError("team.inbox.snooze", err);
      showToast({ title: tr("team.inbox.snooze.failed"), tone: "error" });
    }
  }

  // Upstream `InboxPage.tsx:1079-1089`: markRead calls `POST /team/v1/inbox/:id/read` directly without opening the issue.
  async function handleToggleRead(entry: TeamInboxEntry, markRead: boolean): Promise<void> {
    const prevUnread = entry.unread;
    teamInbox.set(teamInbox().map((it) => (it.id === entry.id ? { ...it, unread: !markRead } : it)));
    try {
      if (markRead) {
        const creds = credentials();
        const sp = activeSpaceId();
        if (connectionMode() === "real" && creds) {
          await markTeamInboxRead(creds, sp, entry.id, refreshCurrentCredentials);
        }
      } else {
        await manageInboxP2Action(connectionMode(), credentials(), { kind: "unread", inboxId: entry.id }, refreshCurrentCredentials);
      }
    } catch (err) {
      reportSilentError(markRead ? "team.inbox.markRead" : "team.inbox.markUnread", err);
      teamInbox.set(teamInbox().map((it) => (it.id === entry.id ? { ...it, unread: prevUnread } : it)));
      showToast({ title: tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  async function handleMuteArchive(entry: TeamInboxEntry): Promise<void> {
    const beforeRows = visibleRows();
    try {
      const res = await manageInboxP2Action(
        connectionMode(),
        credentials(),
        { kind: "unsubscribe-archive", inboxId: entry.id, scope: "issue" },
        refreshCurrentCredentials,
      );
      const unsubAt = res.unsubscribed_at ?? null;
      mutedUndoByInboxId.set({ ...mutedUndoByInboxId(), [entry.id]: unsubAt });
      lastUndo.set({ kind: "mute", entry, unsubscribedAt: unsubAt });
      teamInbox.set(teamInbox().filter((it) => it.id !== entry.id));
      snoozedInboxItems.set(snoozedInboxItems().filter((s) => String(s.id) !== entry.id));
      advanceSelectionAfterRemove(entry.issue_id, beforeRows);
      showToast({ title: tr("team.inbox.toast.unsubscribedArchived"), tone: "info" });
    } catch (err) {
      reportSilentError("team.inbox.muteArchive", err);
      showToast({ title: tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  async function handleUndoMute(entry: TeamInboxEntry): Promise<void> {
    const ts = mutedUndoByInboxId()[entry.id] ?? null;
    try {
      await manageInboxP2Action(
        connectionMode(),
        credentials(),
        { kind: "undo-unsubscribe", inboxId: entry.id, unsubscribedAt: ts },
        refreshCurrentCredentials,
      );
      const next = { ...mutedUndoByInboxId() };
      delete next[entry.id];
      mutedUndoByInboxId.set(next);
      await refreshMainInbox();
    } catch (err) {
      reportSilentError("team.inbox.undoMute", err);
      showToast({ title: tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  async function handleBulkAction(action: InboxBulkAction): Promise<void> {
    if (action === "archive-all") {
      const ok = await requestConfirm({
        title: tr("team.inbox.menu.archiveAll"),
        description: tr("team.inbox.menu.archiveAllConfirm"),
        confirmLabel: tr("team.inbox.menu.archiveAll"),
        destructive: true,
      });
      if (!ok) return;
    }
    const sp = activeSpaceId();
    if (!sp) return;
    try {
      await manageInboxP2Action(connectionMode(), credentials(), { kind: "bulk", spaceId: sp, action }, refreshCurrentCredentials);
      if (action === "mark-all-read") {
        teamInbox.set(teamInbox().map((it) => ({ ...it, unread: false })));
        showToast({ title: tr("team.inbox.toast.markedAllRead"), tone: "success" });
      } else if (action === "archive-all") {
        teamInbox.set([]);
        activeIssueId.set("");
        showToast({ title: tr("team.inbox.toast.bulkArchived"), tone: "info" });
      } else if (action === "archive-all-read") {
        teamInbox.set(teamInbox().filter((it) => it.unread));
        showToast({ title: tr("team.inbox.toast.bulkArchived"), tone: "info" });
      } else if (action === "archive-completed") {
        teamInbox.set(
          teamInbox().filter((it) => {
            const cat = (it.status_category ?? "").toLowerCase();
            const st = (it.status_name ?? "").toLowerCase();
            return cat !== "done" && cat !== "closed" && !st.includes("done") && !st.includes("complete");
          }),
        );
        showToast({ title: tr("team.inbox.toast.bulkArchived"), tone: "info" });
      }
      await refreshMainInbox();
    } catch {
      showToast({ title: tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  return (
    <ResizablePanelGroup
      testID="team-inbox-split"
      axis="horizontal"
      handleAccessibilityLabel="Resize inbox list"
      handleStyle={{ width: 1, backgroundColor: themeColor("border-default", tokens().borderDefault) }}
      handleThumbStyle={{ width: 3, height: 28, borderRadius: 2, backgroundColor: themeColor("text-tertiary", tokens().textTertiary) }}
      style={{ flex: 1, minHeight: 0, minWidth: 0 }}
    >
      <ResizablePanel
        testID="team-inbox-list-panel"
        fixed
        size={inboxListWidth()}
        minSize={INBOX_LIST_MIN_WIDTH}
        maxSize={INBOX_LIST_MAX_WIDTH}
        onResize={({ size }) => void setInboxListWidthPref(size)}
        style={{ minHeight: 0, minWidth: 0 }}
      >
        <View
          testID="team-inbox-list"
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
          <TeamInboxHeader
            viewTab={viewTab()}
            filters={effectiveFilters()}
            statusOptions={statusOptions()}
            onSwitchView={switchView}
            onChangeFilters={(next) => filters.set(next)}
            onToggleUnreadOnly={(next) => {
              inboxFilter.set(next ? "unread" : "all");
              filters.set({ ...filters(), unreadOnly: next });
            }}
            onClearFilters={clearFilters}
            onBulkAction={(action) => void handleBulkAction(action)}
          />

          <If when={lastUndo()}>
            {(undo) => (
              <View
                testID="team-inbox-undo-bar"
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1.5"],
                  borderBottomWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: SPACE["2"],
                }}
              >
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
                  {undo().entry.title}
                </Text>
                <Button
                  testID="team-inbox-undo-btn"
                  onPress={() => void handleUndoBanner()}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 2,
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr("team.inbox.toast.undo")}
                  </Text>
                </Button>
              </View>
            )}
          </If>

          <If when={tabLoading() && rawRowsForTab().length === 0}>
            <View testID="team-inbox-loading" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: SPACE["6"] }}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.inbox.list.loadingMore")}
              </Text>
            </View>
          </If>

          <If when={!tabLoading() && Boolean(tabLoadError()) && rawRowsForTab().length === 0}>
            <View
              testID="team-inbox-error"
              style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: SPACE["6"], gap: SPACE["2"] }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), textAlign: "center" }}>
                {tabLoadError() ?? tr("team.inbox.toast.actionFailed")}
              </Text>
              <Button
                testID="team-inbox-retry-btn"
                onPress={() => {
                  const sp = activeSpaceId();
                  const tab = viewTab();
                  if (sp && (tab === "archived" || tab === "snoozed")) {
                    void loadSecondaryTab(tab, sp);
                  }
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["2.5"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.inbox.list.retry")}
                </Text>
              </Button>
            </View>
          </If>

          <If when={!tabLoading() && (!tabLoadError() || rawRowsForTab().length > 0)}>
            <If
              when={isBlank()}
              else={
                <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], gap: 2 }}>
                  <If
                    when={visibleRows().length > 0}
                    else={
                      <TeamNoMatches
                        testID="team-inbox-no-matches"
                        title={tr("team.inbox.filters.empty")}
                        hasFilters={activeFilterCount() > 0}
                        onReset={clearFilters}
                        resetTestID="team-inbox-clear-filters-btn"
                      />
                    }
                  >
                  <Each of={visibleRows()} key={(entry) => `${viewTab()}:${entry.id}`}>
                    {(entry) => (
                      <TeamInboxRow
                        entry={entry()}
                        viewTab={viewTab()}
                        selected={activeIssueId() === entry().issue_id}
                        compact={inboxCompactMode()}
                        activity={issueActivityOf(entry().issue_id)}
                        hasMuteUndo={Object.prototype.hasOwnProperty.call(mutedUndoByInboxId(), entry().id)}
                        onSelect={(it) => void openIssue(it.issue_id)}
                        onArchiveOrRestore={handleArchiveOrRestore}
                        onSnooze={(it, until) => void handleSnooze(it, until)}
                        onToggleRead={(it, markRead) => void handleToggleRead(it, markRead)}
                        onMuteArchive={(it) => void handleMuteArchive(it)}
                        onUndoMute={(it) => void handleUndoMute(it)}
                      />
                    )}
                  </Each>

                  <If when={viewTab() === "archived" && Boolean(archivedInboxCursor())}>
                    <View style={{ paddingVertical: SPACE["2"], alignItems: "center" }}>
                      <Button
                        testID="team-inbox-load-more-btn"
                        disabled={loadingExtra()}
                        onPress={async () => {
                          const sp = activeSpaceId();
                          const cur = archivedInboxCursor();
                          if (!sp || !cur) return;
                          loadingExtra.set(true);
                          try {
                            await manageInboxP2Action(connectionMode(), credentials(), { kind: "load-archived", spaceId: sp, cursor: cur }, refreshCurrentCredentials);
                          } finally {
                            loadingExtra.set(false);
                          }
                        }}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        style={{
                          height: 28,
                          paddingHorizontal: SPACE["3"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {loadingExtra() ? tr("team.inbox.list.loadingMore") : tr("team.inbox.list.loadMore")}
                        </Text>
                      </Button>
                    </View>
                  </If>
                </If>
              </Scroll>
            }
          >
            <TeamEmptyState
              testID="team-inbox-empty-state"
              icon={viewTab() === "archived" ? "archive" : viewTab() === "snoozed" ? "clock-3" : "inbox"}
              title={
                viewTab() === "archived"
                  ? tr("team.inbox.list.archivedEmpty")
                  : viewTab() === "snoozed"
                    ? tr("team.inbox.list.snoozedEmpty")
                    : tr("team.inbox.list.empty")
              }
              action={
                viewTab() === "inbox" ? (
                  <Button
                    testID="team-inbox-empty-notif-settings"
                    onPress={() => activeTeamNav.set("settings")}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      height: 28,
                      paddingHorizontal: SPACE["2.5"],
                      borderRadius: RADIUS.md,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["1.5"],
                    }}
                  >
                    <Icon name="settings" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                    <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("team.inbox.list.notificationSettings")}
                    </Text>
                  </Button>
                ) : undefined
              }
            />
            </If>
          </If>

          <View
            testID="team-inbox-p2-panel"
            style={{
              flexShrink: 0,
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2"],
              borderTopWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
            }}
          >
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT["11"],
                color: themeColor("text-tertiary", tokens().textTertiary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {`${tr("team.p2.crossSpaceUnread")}: ${unreadSummaryTotal()} · ${tr("team.p2.archivedLoaded")}: ${archivedInboxItems().length}`}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
              <Button
                testID="inbox-p2-summary-btn"
                onPress={() =>
                  void manageInboxP2Action(connectionMode(), credentials(), { kind: "refresh-summary" }, refreshCurrentCredentials)
                }
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  paddingHorizontal: SPACE["1.5"],
                  paddingVertical: 2,
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.p2.syncSummary")}
                </Text>
              </Button>
              <Button
                testID="inbox-p2-load-archived-btn"
                onPress={() => {
                  const sp = activeSpaceId();
                  if (!sp) return;
                  void manageInboxP2Action(connectionMode(), credentials(), { kind: "load-archived", spaceId: sp }, refreshCurrentCredentials);
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  paddingHorizontal: SPACE["1.5"],
                  paddingVertical: 2,
                  borderRadius: RADIUS.sm,
                  backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                }}
              >
                <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.p2.loadArchived")}
                </Text>
              </Button>
            </View>
          </View>
        </View>
      </ResizablePanel>

      <ResizablePanel minSize={320} style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <If
          when={Boolean(activeIssueId())}
          else={
            <View
              testID="team-inbox-detail-empty"
              style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: SPACE["3"] }}
            >
              <Icon name="inbox" size={40} strokeWidth={1.3} color={themeColor("text-tertiary", tokens().textTertiary)} />
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.inbox.list.selectPrompt")}
              </Text>
            </View>
          }
        >
          <IssueDetailPane />
        </If>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
