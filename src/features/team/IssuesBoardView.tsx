import { Scroll, Text, View, effect, signal, type ViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssueId,
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  createIssueInActiveSpace,
  credentials,
  issuesById,
  openIssue,
  refreshCurrentCredentials,
  teamInbox,
  teamNewIssueFocusNonce,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { spaceStatuses } from "../../state/teamSpaceSettingsStore";
import {
  issueFilterPriority,
  issueSearchQuery,
  issueViewMode,
  myIssues,
  patchIssueAction,
  spaceIssues,
} from "../../state/teamStore";
import {
  batchDeleteSelectedIssuesAction,
  batchUpdateSelectedIssuesAction,
  clearIssueSelection,
  groupIssuesBySwimlane,
  selectedIssueIds,
  toggleIssueSelected,
} from "../../state/teamWaveCStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamIssueSummary, TeamIssueViewMode } from "../../transport/types";
import { sliceHeadWindow } from "../../utils/windowSlice";
import { IssueGanttBoardView, TeamSavedViewsBar } from "./IssueP1Sections";
import { IssuesBoardQuickCreateP2Bar } from "./IssueP2Panels";

const VIEW_MODES: readonly { id: TeamIssueViewMode; key: string }[] = [
  { id: "board", key: "team.viewBoard" },
  { id: "list", key: "team.viewList" },
  { id: "table", key: "team.viewTable" },
  { id: "swimlanes", key: "team.viewSwimlanes" },
  { id: "gantt", key: "team.viewGantt" },
];

const FALLBACK_BOARD_STATUSES = ["Open", "In Progress", "In Review", "Done"] as const;
const PRIORITIES = ["all", "urgent", "high", "medium", "low"] as const;
const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
const INITIAL_ISSUE_WINDOW = 80;

export type IssueSortMode = "updated" | "priority";

/** Pure multi-facet issue filter & sort helper shared by Board/List/Table/Swimlanes/Gantt views. */
export function filterAndSortIssues(
  issues: readonly TeamIssueSummary[],
  opts: {
    query: string;
    priority: string;
    assigneeId: string;
    sortBy: IssueSortMode;
  },
): TeamIssueSummary[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = issues.filter((it) => {
    if (opts.priority !== "all" && it.priority !== opts.priority) return false;
    if (opts.assigneeId && opts.assigneeId !== "all" && (it.assignee_id ?? "") !== opts.assigneeId) {
      return false;
    }
    if (q && !it.title.toLowerCase().includes(q) && !it.identifier.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });
  if (opts.sortBy === "priority") {
    return [...filtered].sort(
      (a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9),
    );
  }
  return filtered;
}

export function IssuesBoardView() {
  const tokens = () => activeTheme().tokens;
  const newTitleDraft = signal("");
  const newIssueInputRef = signal<ViewRef | null>(null);
  const assigneeFilter = signal<string>("all");
  const sortMode = signal<IssueSortMode>("updated");
  const issueWindowLimit = signal(INITIAL_ISSUE_WINDOW);
  let lastHandledFocusNonce = 0;

  effect(() => {
    activeSpaceId();
    activeTeamNav();
    issueSearchQuery();
    issueFilterPriority();
    assigneeFilter();
    sortMode();
    issueWindowLimit.set(INITIAL_ISSUE_WINDOW);
  });

  effect(() => {
    const nonce = teamNewIssueFocusNonce();
    const input = newIssueInputRef();
    if (nonce > 0 && nonce !== lastHandledFocusNonce && input) {
      lastHandledFocusNonce = nonce;
      input.focus();
    }
  });

  const boardStatuses = (): string[] => {
    const dynamic = spaceStatuses().map((s) => s.name).filter(Boolean);
    const base = dynamic.length > 0 ? dynamic : [...FALLBACK_BOARD_STATUSES];
    const extras = sourceIssues()
      .map((it) => it.status_name)
      .filter((st) => st && !base.includes(st));
    return [...base, ...Array.from(new Set(extras))];
  };

  const sourceIssues = () => (activeTeamNav() === "my-issues" ? myIssues() : spaceIssues());

  const assigneeFacetOptions = () => {
    const seen = new Map<string, string>();
    for (const it of sourceIssues()) {
      if (!it.assignee_id) continue;
      if (!seen.has(it.assignee_id)) {
        seen.set(
          it.assignee_id,
          resolveActorName(
            it.space_id || activeSpaceId(),
            it.assignee_type ?? "member",
            it.assignee_id,
            it.assignee_name,
          ),
        );
      }
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name })).slice(0, 6);
  };

  const hasActiveFilters = () =>
    Boolean(issueSearchQuery().trim()) ||
    issueFilterPriority() !== "all" ||
    assigneeFilter() !== "all" ||
    sortMode() !== "updated";

  const filteredIssues = () =>
    filterAndSortIssues(sourceIssues(), {
      query: issueSearchQuery(),
      priority: issueFilterPriority(),
      assigneeId: assigneeFilter(),
      sortBy: sortMode(),
    });

  const windowedIssues = () => sliceHeadWindow(filteredIssues(), issueWindowLimit());

  async function quickMoveIssueStatus(issue: TeamIssueSummary, targetStatusName: string): Promise<void> {
    if (!targetStatusName || issue.status_name === targetStatusName) return;
    const prevDetail = issuesById()[issue.id];
    if (prevDetail) {
      issuesById.set({ ...issuesById(), [issue.id]: { ...prevDetail, status_name: targetStatusName } });
    }
    try {
      await patchIssueAction({
        creds: credentials(),
        mode: connectionMode(),
        issueId: issue.id,
        patch: { status_name: targetStatusName },
        statuses: spaceStatuses(),
        refreshToken: refreshCurrentCredentials,
        syncInboxAndDetail: (updater) => teamInbox.set(updater(teamInbox())),
      });
    } catch (err) {
      if (prevDetail) {
        issuesById.set({ ...issuesById(), [issue.id]: prevDetail });
      }
      reportSilentError("team.quickMoveIssue", err);
      showToast({
        title: err instanceof Error ? err.message : String(err),
        tone: "error",
      });
    }
  }

  async function handleCreate(): Promise<void> {
    const title = newTitleDraft().trim();
    if (!title) return;
    newTitleDraft.set("");
    await createIssueInActiveSpace(title, "medium");
  }

  async function handleBatchPatch(fields: { status?: string; priority?: "urgent" | "high" | "medium" | "low" }): Promise<void> {
    const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
    if (!sp) return;
    const count = await batchUpdateSelectedIssuesAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: sp,
      fields,
      refreshToken: refreshCurrentCredentials,
      updateDetailMap: (ids, patch) => {
        const nextMap = { ...issuesById() };
        for (const id of ids) {
          if (nextMap[id]) {
            nextMap[id] = {
              ...nextMap[id],
              ...(patch.status ? { status_name: patch.status } : {}),
              ...(patch.priority ? { priority: patch.priority } : {}),
            };
          }
        }
        issuesById.set(nextMap);
      },
    });
    if (count > 0) {
      showToast({ title: `${tr("team.batchUpdated")} (${count})`, tone: "success" });
    }
  }

  async function handleBatchDelete(): Promise<void> {
    const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
    const count = selectedIssueIds().length;
    if (!sp || !count) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.batchDeleteTitle"),
      description: `${count} ${tr("team.batchDeleteDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    await batchDeleteSelectedIssuesAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: sp,
      refreshToken: refreshCurrentCredentials,
      onDeleted: (ids) => {
        const set = new Set(ids);
        teamInbox.update((list) => list.filter((it) => !set.has(it.issue_id)));
      },
    });
    showToast({ title: `${tr("team.batchDeleted")} (${count})`, tone: "warning" });
  }

  function renderSelectBox(issueId: string) {
    const checked = () => selectedIssueIds().includes(issueId);
    return (
      <Button
        testID={`team-issue-select-${issueId}`}
        onPress={() => toggleIssueSelected(issueId)}
        style={{
          width: 18,
          height: 18,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: checked() ? tokens().accentBg : tokens().borderDefault,
          backgroundColor: checked() ? tokens().accentBg : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <If when={checked()}>
          <Icon name="check" size={11} color={tokens().accentFg} />
        </If>
      </Button>
    );
  }

  return (
    <View
      testID="team-issues-pane"
      style={{
        flex: 1,
        minWidth: 250,
        maxWidth: 360,
        minHeight: 0,
        borderRightWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
        padding: 12,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Each of={VIEW_MODES} key={(m) => m.id}>
            {(m) => (
              <Button
                testID={`team-view-${m().id}`}
                onPress={() => issueViewMode.set(m().id)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor:
                    issueViewMode() === m().id ? tokens().accentSoft : tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                  {tr(m().key)}
                </Text>
              </Button>
            )}
          </Each>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Each of={PRIORITIES} key={(p) => p}>
            {(p) => (
              <Button
                testID={`team-filter-prio-${p()}`}
                onPress={() => issueFilterPriority.set(p())}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 3,
                  borderRadius: 5,
                  backgroundColor:
                    issueFilterPriority() === p() ? tokens().accentSoft : "transparent",
                }}
              >
                <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{p()}</Text>
              </Button>
            )}
          </Each>
        </View>
      </View>

      <TeamSavedViewsBar
        currentMode={issueViewMode()}
        onApplyView={(v) => {
          const mode = v.config?.mode;
          if (
            mode === "board" ||
            mode === "list" ||
            mode === "table" ||
            mode === "swimlanes" ||
            mode === "gantt"
          ) {
            issueViewMode.set(mode);
          }
          const q = v.config?.search;
          if (typeof q === "string") issueSearchQuery.set(q);
          const prio = v.config?.priority;
          if (prio === "all" || prio === "urgent" || prio === "high" || prio === "medium" || prio === "low") {
            issueFilterPriority.set(prio);
          }
        }}
      />

      <IssuesBoardQuickCreateP2Bar />

      <If when={selectedIssueIds().length > 0}>
        <View
          testID="team-issues-batch-bar"
          style={{
            paddingHorizontal: 8,
            paddingVertical: 6,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().accentBg,
            backgroundColor: tokens().accentSoft,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textPrimary }}>
            {`${tr("team.batchSelected")}: ${selectedIssueIds().length}`}
          </Text>
          <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
            <Button
              testID="team-batch-done-btn"
              onPress={() => {
                void handleBatchPatch({ status: "Done" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Done</Text>
            </Button>
            <Button
              testID="team-batch-urgent-btn"
              onPress={() => {
                void handleBatchPatch({ priority: "urgent" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().warning }}>Urgent</Text>
            </Button>
            <Button
              testID="team-batch-delete-btn"
              onPress={() => {
                void handleBatchDelete();
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().destructive }}
            >
              <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                {tr("team.batchDelete")}
              </Text>
            </Button>
            <Button onPress={() => clearIssueSelection()} style={{ padding: 2 }}>
              <Icon name="x" size={11} color={tokens().textSecondary} />
            </Button>
          </View>
        </View>
      </If>

      <Input
        testID="team-issue-search"
        value={issueSearchQuery()}
        placeholder={tr("team.searchPlaceholder")}
        onChange={({ value }) => issueSearchQuery.set(value)}
        style={{
          paddingHorizontal: 9,
          paddingVertical: 6,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: tokens().chatInputBorder,
          backgroundColor: tokens().chatInputBg,
          fontSize: 12,
          color: tokens().textPrimary,
          placeholderColor: tokens().textTertiary,
        }}
      />

      <View
        testID="team-issues-facet-bar"
        style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}
      >
        <Button
          testID="team-sort-toggle-btn"
          onPress={() => sortMode.set(sortMode() === "updated" ? "priority" : "updated")}
          style={{
            paddingHorizontal: 6,
            paddingVertical: 3,
            borderRadius: 5,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().textSecondary }}>
            {sortMode() === "priority" ? tr("team.board.sortPriority") : tr("team.board.sortUpdated")}
          </Text>
        </Button>
        <Button
          testID="team-filter-assignee-all"
          onPress={() => assigneeFilter.set("all")}
          style={{
            paddingHorizontal: 6,
            paddingVertical: 3,
            borderRadius: 5,
            backgroundColor: assigneeFilter() === "all" ? tokens().accentSoft : "transparent",
          }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
            {tr("team.board.assigneeAll")}
          </Text>
        </Button>
        <Each of={assigneeFacetOptions()} key={(opt) => opt.id}>
          {(opt) => (
            <Button
              testID={`team-filter-assignee-${opt().id}`}
              onPress={() => assigneeFilter.set(opt().id)}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 3,
                borderRadius: 5,
                backgroundColor: assigneeFilter() === opt().id ? tokens().accentSoft : "transparent",
              }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{opt().name}</Text>
            </Button>
          )}
        </Each>
        <If when={hasActiveFilters()}>
          <Button
            testID="team-clear-filters-btn"
            onPress={() => {
              issueSearchQuery.set("");
              issueFilterPriority.set("all");
              assigneeFilter.set("all");
              sortMode.set("updated");
            }}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: 5,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentBg }}>
              {tr("team.board.clearFilters")}
            </Text>
          </Button>
        </If>
      </View>

      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-issue-title"
            ref={(node) => {
              newIssueInputRef.set(node);
            }}
            value={newTitleDraft()}
            placeholder={tr("team.newIssuePlaceholder")}
            onChange={({ value }) => newTitleDraft.set(value)}
            onSubmit={() => {
              void handleCreate();
            }}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 6,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
              placeholderColor: tokens().textTertiary,
            }}
          />
        </View>
        <Button
          testID="team-new-issue-submit"
          onPress={() => {
            void handleCreate();
          }}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 7,
            backgroundColor: tokens().accentBg,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
            {tr("team.newIssue")}
          </Text>
        </Button>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <If when={issueViewMode() === "board"}>
          <View testID="team-issues-board" style={{ gap: 10 }}>
            <Each of={boardStatuses()} key={(st) => st}>
              {(st, colIdx) => {
                const colItems = () => filteredIssues().filter((it) => it.status_name === st());
                const prevStatus = () => {
                  const list = boardStatuses();
                  return colIdx() > 0 ? list[colIdx() - 1] : null;
                };
                const nextStatus = () => {
                  const list = boardStatuses();
                  return colIdx() + 1 < list.length ? list[colIdx() + 1] : null;
                };
                return (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                      {`${st()} (${colItems().length})`}
                    </Text>
                    <Each of={colItems()} key={(it) => it.id}>
                      {(it) => (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 6,
                            padding: 9,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor:
                              activeIssueId() === it().id ? tokens().accentBg : tokens().borderSubtle,
                            backgroundColor:
                              activeIssueId() === it().id ? tokens().accentSoft : tokens().surfaceCard,
                          }}
                        >
                          {renderSelectBox(it().id)}
                          <Button
                            testID={`team-issue-card-${it().id}`}
                            onPress={() => {
                              void openIssue(it().id);
                            }}
                            style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}
                          >
                            <View style={{ gap: 3 }}>
                              <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().accentBg }}>
                                {`${it().identifier} · ${it().priority}`}
                              </Text>
                              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                                {it().title}
                              </Text>
                            </View>
                          </Button>
                          <View style={{ flexDirection: "row", gap: 2 }}>
                            <If when={Boolean(prevStatus())}>
                              <Button
                                testID={`team-issue-move-prev-${it().id}`}
                                tooltip={beatriceTooltip(tr("team.board.movePrev"))}
                                onPress={() => {
                                  const target = prevStatus();
                                  if (target) void quickMoveIssueStatus(it(), target);
                                }}
                                style={{
                                  width: 20,
                                  height: 20,
                                  borderRadius: 4,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: tokens().surfaceElevated,
                                }}
                              >
                                <Text style={{ fontSize: 10, color: tokens().textSecondary }}>‹</Text>
                              </Button>
                            </If>
                            <If when={Boolean(nextStatus())}>
                              <Button
                                testID={`team-issue-move-next-${it().id}`}
                                tooltip={beatriceTooltip(tr("team.board.moveNext"))}
                                onPress={() => {
                                  const target = nextStatus();
                                  if (target) void quickMoveIssueStatus(it(), target);
                                }}
                                style={{
                                  width: 20,
                                  height: 20,
                                  borderRadius: 4,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  backgroundColor: tokens().surfaceElevated,
                                }}
                              >
                                <Text style={{ fontSize: 10, color: tokens().textSecondary }}>›</Text>
                              </Button>
                            </If>
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>

        <If when={issueViewMode() === "list"}>
          <View testID="team-issues-list" style={{ gap: 6 }}>
            <Each of={windowedIssues().visible} key={(it) => it.id}>
              {(it) => (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    padding: 9,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor:
                      activeIssueId() === it().id ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  {renderSelectBox(it().id)}
                  <Button
                    testID={`team-issue-row-${it().id}`}
                    onPress={() => {
                      void openIssue(it().id);
                    }}
                    style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                      {`${it().identifier} [${it().status_name}] ${it().title}`}
                    </Text>
                  </Button>
                </View>
              )}
            </Each>
            <If when={windowedIssues().hiddenCount > 0}>
              <Button
                testID="team-issues-show-more-btn"
                onPress={() => issueWindowLimit.set(issueWindowLimit() + INITIAL_ISSUE_WINDOW)}
                style={{
                  alignSelf: "center",
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 6,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                  {`${tr("team.board.showMoreIssues")} (${windowedIssues().hiddenCount})`}
                </Text>
              </Button>
            </If>
          </View>
        </If>

        <If when={issueViewMode() === "table"}>
          <View testID="team-issues-table" style={{ gap: 4 }}>
            <View
              style={{
                flexDirection: "row",
                paddingHorizontal: 8,
                paddingVertical: 6,
                borderBottomWidth: 1,
                borderColor: tokens().borderDefault,
              }}
            >
              <Text style={{ width: 64, fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>ID</Text>
              <Text style={{ flex: 1, fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>Title</Text>
              <Text style={{ width: 84, fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>Assignee</Text>
            </View>
            <Each of={windowedIssues().visible} key={(it) => it.id}>
              {(it) => (
                <Button
                  testID={`team-issue-tbl-${it().id}`}
                  onPress={() => {
                    void openIssue(it().id);
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 7,
                    borderBottomWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor:
                      activeIssueId() === it().id ? tokens().accentSoft : "transparent",
                  }}
                >
                  <View style={{ flexDirection: "row", width: "100%", alignItems: "center", gap: 6 }}>
                    <Text style={{ width: 64, fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                      {it().identifier}
                    </Text>
                    <Text style={{ flex: 1, fontSize: 11, color: tokens().textPrimary }}>
                      {it().title}
                    </Text>
                    <Text style={{ width: 84, fontSize: 10, color: tokens().textSecondary }}>
                      {resolveActorName(
                        it().space_id || activeSpaceId(),
                        it().assignee_type ?? "member",
                        it().assignee_id,
                        it().assignee_name,
                      )}
                    </Text>
                  </View>
                </Button>
              )}
            </Each>
            <If when={windowedIssues().hiddenCount > 0}>
              <Button
                testID="team-issues-table-more-btn"
                onPress={() => issueWindowLimit.set(issueWindowLimit() + INITIAL_ISSUE_WINDOW)}
                style={{
                  alignSelf: "center",
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 6,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                  {`${tr("team.board.showMoreIssues")} (${windowedIssues().hiddenCount})`}
                </Text>
              </Button>
            </If>
          </View>
        </If>

        <If when={issueViewMode() === "swimlanes"}>
          <View testID="team-issues-swimlanes" style={{ gap: 12 }}>
            <Each of={groupIssuesBySwimlane(filteredIssues())} key={(g) => g.lane}>
              {(group) => (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${group().lane} (${group().items.length})`}
                  </Text>
                  <Each of={group().items} key={(it) => it.id}>
                    {(it) => (
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 8,
                          borderRadius: 7,
                          borderWidth: 1,
                          borderColor:
                            activeIssueId() === it().id ? tokens().accentBg : tokens().borderSubtle,
                          backgroundColor:
                            activeIssueId() === it().id ? tokens().accentSoft : tokens().surfaceCard,
                        }}
                      >
                        <Button
                          testID={`team-issue-lane-${it().id}`}
                          onPress={() => {
                            void openIssue(it().id);
                          }}
                          style={{ width: "100%", alignItems: "flex-start" }}
                        >
                          <View style={{ gap: 3, width: "100%", minWidth: 0 }}>
                            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().accentBg, lineHeight: 14 }}>
                              {`${it().identifier} · ${it().status_name} · ${it().priority}`}
                            </Text>
                            <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary, lineHeight: 17 }}>
                              {it().title}
                            </Text>
                          </View>
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>
              )}
            </Each>
          </View>
        </If>
        <If when={issueViewMode() === "gantt"}>
          <IssueGanttBoardView
            issues={filteredIssues()}
            onOpenIssue={(id) => {
              void openIssue(id);
            }}
          />
        </If>
      </Scroll>
    </View>
  );
}
