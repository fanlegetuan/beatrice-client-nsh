/**
 * Team Issues (`M6:team/IssuesPage`) & My Issues (`M6:team/MyIssuesPage`) workspace orchestrator.
 * Upstream references:
 *   - `client/apps/desktop/src/renderer/features/team/pages/IssuesPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/pages/MyIssuesPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issues/IssuesView.tsx`
 */
import { Text, View, effect, signal, type ViewRef } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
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
import { ganttZoomLevel } from "../../state/teamP1Store";
import { spaceStatuses } from "../../state/teamSpaceSettingsStore";
import {
  issueFilterPriority,
  issueSearchQuery,
  issueViewMode,
  myIssues,
  patchIssueAction,
  reloadSpaceIssuesAction,
  runsByIssue,
  spaceEmployees,
  spaceIssues,
  spaceSquads,
  teamIssuesError,
  teamIssuesLoading,
} from "../../state/teamStore";
import {
  batchDeleteSelectedIssuesAction,
  batchUpdateSelectedIssuesAction,
  clearIssueSelection,
  selectedIssueIds,
  setIssuesSelected,
  toggleIssueSelected,
  type BatchIssuePatchFields,
} from "../../state/teamWaveCStore";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { fetchSpaceIssues, resolveIssueStatusFields } from "../../transport/teamClient";
import type { SavedIssueViewRecord } from "../../transport/teamP1Client";
import type { TeamIssueSummary } from "../../transport/types";
import { sliceHeadWindow } from "../../utils/windowSlice";
import { IssueBatchFloatingBar } from "./IssueBatchFloatingBar";
import { IssueBoardCanvas, IssueListCanvas } from "./IssueBoardAndListViews";
import { IssueGanttCanvas, IssueSwimlaneCanvas } from "./IssueSwimlaneGanttViews";
import { IssueTableCanvas } from "./IssueTableViewCanvas";
import { IssueViewToolbar } from "./IssueViewToolbar";
import {
  buildIssueGroups,
  countActiveIssueFilters,
  DEFAULT_ISSUE_VIEW_CONFIG,
  filterIssuesForView,
  getIssueViewConfig,
  issueListGroupOpenByKey,
  issueViewConfigsByKey,
  MY_ISSUES_SCOPES,
  myIssuesActiveScope,
  normalizeIssueViewConfig,
  sameIssueViewConfig,
  saveIssueViewConfigPref,
  setIssueListGroupOpenPref,
  setMyIssuesScopePref,
  type IssueViewConfig,
  type MyIssuesScope,
} from "./issueViewsModel";
import { TeamEmptyState, TeamNoMatches } from "./TeamNavBits";

const PRIORITY_RANK: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };
const INITIAL_ISSUE_WINDOW = 80;

export type IssueSortMode = "updated" | "priority";

/** Backward-compatible pure multi-facet filter & sort helper retained for existing protocol tests. */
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
  const failedOnly = signal(false);
  const batchBusy = signal(false);
  const activeSavedView = signal<SavedIssueViewRecord | null>(null);
  const activeSavedConfig = signal<IssueViewConfig | null>(null);
  const issueWindowLimit = signal(INITIAL_ISSUE_WINDOW);
  let lastHandledFocusNonce = 0;
  let lastSpaceNavKey = "";
  let myScopeLoadGen = 0;

  const isMyIssues = () => activeTeamNav() === "my-issues";
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const viewKey = () => `team.issues.view.${spId()}${isMyIssues() ? ".my" : ""}`;

  // Effective view config: active Saved View working copy OR persisted per-space/page config,
  // synchronized with global `issueViewMode` and `ganttZoomLevel` signals for external callers.
  const config = (): IssueViewConfig => {
    const base = activeSavedConfig() ?? getIssueViewConfig(viewKey());
    return {
      ...base,
      mode: issueViewMode(),
      gantt_zoom: ganttZoomLevel(),
    };
  };

  // Reset transient page UI state on space or page switch.
  effect(() => {
    const key = `${spId()}:${activeTeamNav()}`;
    if (key === lastSpaceNavKey) return;
    lastSpaceNavKey = key;
    activeSavedView.set(null);
    activeSavedConfig.set(null);
    failedOnly.set(false);
    issueWindowLimit.set(INITIAL_ISSUE_WINDOW);
  });

  // Sync persisted config into global `issueViewMode`/`ganttZoomLevel` both on navigation
  // and whenever async cold-start Storage hydration updates `issueViewConfigsByKey`.
  effect(() => {
    const key = viewKey();
    const persisted = issueViewConfigsByKey()[key];
    if (activeSavedView()) return;
    const resolved = persisted ?? DEFAULT_ISSUE_VIEW_CONFIG;
    if (issueViewMode() !== resolved.mode) issueViewMode.set(resolved.mode);
    if (ganttZoomLevel() !== resolved.gantt_zoom) ganttZoomLevel.set(resolved.gantt_zoom);
  });

  // Reset pagination window whenever filters or search change.
  effect(() => {
    issueSearchQuery();
    issueFilterPriority();
    myIssuesActiveScope();
    issueWindowLimit.set(INITIAL_ISSUE_WINDOW);
  });

  // Focus new-issue input on `C` keyboard shortcut.
  effect(() => {
    const nonce = teamNewIssueFocusNonce();
    const input = newIssueInputRef();
    if (nonce > 0 && nonce !== lastHandledFocusNonce && input) {
      lastHandledFocusNonce = nonce;
      input.focus();
    }
  });

  // Drop selected IDs that are no longer in the current dataset.
  effect(() => {
    const currentIds = new Set(sourceIssues().map((i) => i.id));
    const sel = selectedIssueIds();
    const kept = sel.filter((id) => currentIds.has(id));
    if (kept.length !== sel.length) selectedIssueIds.set(kept);
  });

  const sourceIssues = () => (isMyIssues() ? myIssues() : spaceIssues());

  const activeRunIssueIds = (): Set<string> => {
    const out = new Set<string>();
    for (const [id, runs] of Object.entries(runsByIssue())) {
      if (runs.some((r) => r.status === "running" || r.status === "queued")) out.add(id);
    }
    return out;
  };

  const failedRunIssueIds = (): Set<string> => {
    const out = new Set<string>();
    for (const [id, runs] of Object.entries(runsByIssue())) {
      if (runs[0]?.status === "failed") out.add(id);
    }
    return out;
  };

  const myEmployeeIds = () => new Set(spaceEmployees().map((e) => e.id));
  const mySquadIds = () => new Set(spaceSquads().map((s) => s.id));

  const filterResult = () =>
    filterIssuesForView(sourceIssues(), config(), {
      query: issueSearchQuery(),
      statuses: spaceStatuses(),
      activeRunIssueIds: activeRunIssueIds(),
      failedRunIssueIds: failedRunIssueIds(),
      failedOnly: failedOnly() && failedRunIssueIds().size > 0,
      myScope: isMyIssues() ? myIssuesActiveScope() : undefined,
      viewerUserId: credentials()?.userId ?? (connectionMode() === "demo" ? "usr-demo-1" : null),
      myEmployeeIds: myEmployeeIds(),
      mySquadIds: mySquadIds(),
    });

  const filteredIssues = () => filterResult().visible;
  const windowedIssues = () => sliceHeadWindow(filteredIssues(), issueWindowLimit());

  const workingCount = () => {
    const active = activeRunIssueIds();
    return filteredIssues().filter((i) => active.has(i.id)).length;
  };
  const failedCount = () => {
    const failed = failedRunIssueIds();
    return filteredIssues().filter((i) => failed.has(i.id)).length;
  };

  const hasAnyFilters = () =>
    countActiveIssueFilters(config().filters) > 0 ||
    Boolean(issueSearchQuery().trim()) ||
    (failedOnly() && failedCount() > 0);

  const savedViewDirty = (): boolean => {
    const sv = activeSavedView();
    if (!sv) return false;
    return !sameIssueViewConfig(config(), normalizeIssueViewConfig(sv.config));
  };

  const boardAndListGroups = () => {
    const cfg = config();
    const cat = getSpaceCatalog(spId());
    return buildIssueGroups(
      cfg.mode === "list" ? windowedIssues().visible : filteredIssues(),
      cfg.grouping,
      {
        statuses: spaceStatuses(),
        projectTitle: (id) => cat.projects[id]?.name ?? id,
        actorName: (it) =>
          resolveActorName(it.space_id || spId(), it.assignee_type ?? "member", it.assignee_id, it.assignee_name),
        labels: {
          noAssignee: tr("team.issues.filter.noAssignee"),
          noProject: tr("team.issues.filter.noProject"),
        },
        hiddenStatuses: cfg.hidden_statuses,
        explicitStatusFilter: cfg.filters.status,
      },
    );
  };

  function patchConfig(patch: Partial<IssueViewConfig>): void {
    const next = normalizeIssueViewConfig({ ...config(), ...patch });
    if (patch.mode) issueViewMode.set(next.mode);
    if (patch.gantt_zoom) ganttZoomLevel.set(next.gantt_zoom);
    if (activeSavedView()) {
      activeSavedConfig.set(next);
    } else {
      void saveIssueViewConfigPref(viewKey(), next);
    }
  }

  async function handleChangeMyScope(scope: MyIssuesScope): Promise<void> {
    activeSavedView.set(null);
    activeSavedConfig.set(null);
    await setMyIssuesScopePref(scope);
    const sp = activeSpaceId();
    const creds = credentials();
    if (connectionMode() === "real" && creds && sp) {
      const gen = ++myScopeLoadGen;
      const rows = await fetchSpaceIssues(creds, sp, { mineOnly: true, scope }, refreshCurrentCredentials).catch(
        (err) => {
          reportSilentError("team.myIssues.scopeLoad", err);
          return null;
        },
      );
      if (rows && gen === myScopeLoadGen) myIssues.set(rows);
    }
  }

  function handleSelectSavedView(view: SavedIssueViewRecord | null): void {
    if (!view) {
      activeSavedView.set(null);
      activeSavedConfig.set(null);
      const restored = getIssueViewConfig(viewKey());
      issueViewMode.set(restored.mode);
      ganttZoomLevel.set(restored.gantt_zoom);
      return;
    }
    const normalized = normalizeIssueViewConfig(view.config);
    activeSavedView.set(view);
    activeSavedConfig.set(normalized);
    issueViewMode.set(normalized.mode);
    ganttZoomLevel.set(normalized.gantt_zoom);
    const rawSearch = view.config?.search;
    if (typeof rawSearch === "string") issueSearchQuery.set(rawSearch);
    const rawMyScope = view.config?.my_scope;
    if (
      isMyIssues() &&
      typeof rawMyScope === "string" &&
      (MY_ISSUES_SCOPES as readonly string[]).includes(rawMyScope) &&
      rawMyScope !== myIssuesActiveScope()
    ) {
      void setMyIssuesScopePref(rawMyScope as MyIssuesScope).then(async () => {
        const sp = activeSpaceId();
        const creds = credentials();
        if (connectionMode() === "real" && creds && sp) {
          const gen = ++myScopeLoadGen;
          const rows = await fetchSpaceIssues(
            creds,
            sp,
            { mineOnly: true, scope: rawMyScope as MyIssuesScope },
            refreshCurrentCredentials,
          ).catch((err) => {
            reportSilentError("team.myIssues.savedViewScopeLoad", err);
            return null;
          });
          if (rows && gen === myScopeLoadGen) myIssues.set(rows);
        }
      });
    }
  }

  function handleClearAllFilters(): void {
    issueSearchQuery.set("");
    issueFilterPriority.set("all");
    failedOnly.set(false);
    patchConfig({ filters: {} });
  }

  async function quickMoveIssueStatus(issue: TeamIssueSummary, targetStatusName: string): Promise<void> {
    if (!targetStatusName || issue.status_name === targetStatusName) return;
    const statusPatch = resolveIssueStatusFields(targetStatusName, spaceStatuses());
    const prevDetail = issuesById()[issue.id];
    if (prevDetail) {
      issuesById.set({ ...issuesById(), [issue.id]: { ...prevDetail, ...statusPatch } });
    }
    try {
      await patchIssueAction({
        creds: credentials(),
        mode: connectionMode(),
        issueId: issue.id,
        patch: { status: statusPatch.status_key, status_name: statusPatch.status_name },
        statuses: spaceStatuses(),
        refreshToken: refreshCurrentCredentials,
        syncInboxAndDetail: (updater) => teamInbox.set(updater(teamInbox())),
      });
    } catch (err) {
      if (prevDetail) issuesById.set({ ...issuesById(), [issue.id]: prevDetail });
      reportSilentError("team.quickMoveIssue", err);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  async function handleRenameIssue(issue: TeamIssueSummary, nextTitle: string): Promise<void> {
    const prevTitle = issue.title;
    const applyLocal = (title: string) => {
      spaceIssues.update((list) => list.map((i) => (i.id === issue.id ? { ...i, title } : i)));
      myIssues.update((list) => list.map((i) => (i.id === issue.id ? { ...i, title } : i)));
      const d = issuesById()[issue.id];
      if (d) issuesById.set({ ...issuesById(), [issue.id]: { ...d, title } });
    };
    applyLocal(nextTitle);
    try {
      await patchIssueAction({
        creds: credentials(),
        mode: connectionMode(),
        issueId: issue.id,
        patch: { title: nextTitle },
        statuses: spaceStatuses(),
        refreshToken: refreshCurrentCredentials,
        syncInboxAndDetail: (updater) => teamInbox.set(updater(teamInbox())),
      });
    } catch (err) {
      applyLocal(prevTitle);
      reportSilentError("team.renameIssue", err);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  async function handleCreate(): Promise<void> {
    const title = newTitleDraft().trim();
    if (!title) return;
    newTitleDraft.set("");
    await createIssueInActiveSpace(title, "medium");
  }

  async function handleBatchPatch(fields: BatchIssuePatchFields): Promise<void> {
    const sp = spId();
    if (!sp || batchBusy()) return;
    batchBusy.set(true);
    try {
      const res = await batchUpdateSelectedIssuesAction({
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
                ...(patch.status_key ? { status_key: patch.status_key } : {}),
                ...(patch.status_category ? { status_category: patch.status_category } : {}),
                ...(patch.priority ? { priority: patch.priority } : {}),
                ...(patch.assignee_type !== undefined ? { assignee_type: patch.assignee_type ?? undefined } : {}),
                ...(patch.assignee_id !== undefined ? { assignee_id: patch.assignee_id ?? undefined } : {}),
                ...(patch.assignee_name !== undefined ? { assignee_name: patch.assignee_name } : {}),
              };
            }
          }
          issuesById.set(nextMap);
        },
      });
      if (res.skipped > 0) {
        showToast({
          title: trVars("team.issues.batch.outcomeSummary", {
            updated: res.updated,
            unchanged: res.unchanged,
            skipped: res.skipped,
          }),
          tone: "warning",
        });
      } else if (res.updated > 0) {
        showToast({ title: `${tr("team.batchUpdated")} (${res.updated})`, tone: "success" });
      }
    } catch (err) {
      reportSilentError("team.batchPatch", err);
      showToast({ title: err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"), tone: "error" });
    } finally {
      batchBusy.set(false);
    }
  }

  async function handleBatchDelete(): Promise<void> {
    const sp = spId();
    const count = selectedIssueIds().length;
    if (!sp || !count || batchBusy()) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.batchDeleteTitle"),
      description: `${count} ${tr("team.batchDeleteDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    batchBusy.set(true);
    try {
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
    } catch (err) {
      reportSilentError("team.batchDelete", err);
      showToast({ title: err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"), tone: "error" });
    } finally {
      batchBusy.set(false);
    }
  }

  const showLoadError = () => Boolean(teamIssuesError()) && sourceIssues().length === 0;
  const showLoading = () => teamIssuesLoading() && sourceIssues().length === 0 && !showLoadError();
  const showEmptyCanvas = () =>
    !showLoadError() && !showLoading() && filteredIssues().length === 0 && config().mode !== "board";

  function handleRetryLoad(): void {
    const creds = credentials();
    const sp = activeSpaceId();
    if (connectionMode() === "real" && creds && sp) {
      void reloadSpaceIssuesAction(creds, sp, refreshCurrentCredentials, isMyIssues());
    } else {
      teamIssuesError.set(null);
    }
  }

  return (
    <View
      testID="team-issues-pane"
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
        backgroundColor: withBackdropAlpha(
          themeColor("content-area", tokens().surfaceElevated),
          wallpaperMode(),
          "d4",
        ),
      }}
    >
      <IssueViewToolbar
        isMyIssues={isMyIssues()}
        myScope={myIssuesActiveScope()}
        onChangeMyScope={(sc) => void handleChangeMyScope(sc)}
        shownCount={filteredIssues().length}
        config={config()}
        onPatchConfig={patchConfig}
        searchQuery={issueSearchQuery()}
        onSearchChange={(q) => issueSearchQuery.set(q)}
        workingCount={workingCount()}
        failedCount={failedCount()}
        failedOnly={failedOnly()}
        onToggleFailedOnly={() => failedOnly.set(!failedOnly())}
        onClearAllFilters={handleClearAllFilters}
        activeSavedView={activeSavedView()}
        savedViewDirty={savedViewDirty()}
        onSelectSavedView={handleSelectSavedView}
        onSavedViewUpdated={(view) => {
          activeSavedView.set(view);
          activeSavedConfig.set(normalizeIssueViewConfig(view.config));
        }}
        newTitleDraft={newTitleDraft()}
        onNewTitleChange={(v) => newTitleDraft.set(v)}
        onCreateIssue={() => void handleCreate()}
        onBindNewIssueInput={(ref) => newIssueInputRef.set(ref)}
        onFocusCreate={() => newIssueInputRef()?.focus()}
      />

      {/* Active View Body (Error / Loading / Empty / NoMatches / 5 Views) */}
      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <If when={showLoadError()}>
          <View
            testID="team-issues-load-error"
            style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: SPACE["6"], gap: SPACE["2.5"] }}
          >
            <Icon name="triangle-alert" size={24} color={themeColor("error-fg", tokens().destructive)} />
            <Text style={{ fontSize: FONT.sm, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.issues.loadFailed")}
            </Text>
            <Button
              testID="team-issues-retry-btn"
              onPress={handleRetryLoad}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["3"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.inbox.list.retry")}
              </Text>
            </Button>
          </View>
        </If>

        <If when={showLoading()}>
          <View testID="team-issues-loading-skeleton" style={{ padding: SPACE["4"], gap: SPACE["2"] }}>
            {[0, 1, 2, 3].map(() => (
              <View
                style={{
                  height: 36,
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("surface-hover-soft", tokens().surfaceElevated),
                }}
              />
            ))}
          </View>
        </If>

        <If when={!showLoadError() && !showLoading()}>
        <If
          when={showEmptyCanvas()}
          else={
            <>
              <If when={config().mode === "board"}>
                <IssueBoardCanvas
                  groups={boardAndListGroups()}
                  config={config()}
                  selectedIds={selectedIssueIds()}
                  activeRunIssueIds={activeRunIssueIds()}
                  failedRunIssueIds={failedRunIssueIds()}
                  onOpenIssue={(id) => void openIssue(id)}
                  onToggleSelect={toggleIssueSelected}
                  onQuickMoveStatus={(it, target) => void quickMoveIssueStatus(it, target)}
                  onHideStatus={(stKey) =>
                    patchConfig({ hidden_statuses: [...new Set([...config().hidden_statuses, stKey])] })
                  }
                  onFocusCreate={() => newIssueInputRef()?.focus()}
                />
              </If>

              <If when={config().mode === "list"}>
                <IssueListCanvas
                  groups={boardAndListGroups()}
                  groupOpenState={issueListGroupOpenByKey()[viewKey()] ?? {}}
                  onToggleGroupOpen={(gk, nextOpen) => void setIssueListGroupOpenPref(viewKey(), gk, nextOpen)}
                  config={config()}
                  selectedIds={selectedIssueIds()}
                  activeRunIssueIds={activeRunIssueIds()}
                  failedRunIssueIds={failedRunIssueIds()}
                  hiddenWindowCount={windowedIssues().hiddenCount}
                  onShowMore={() => issueWindowLimit.set(issueWindowLimit() + INITIAL_ISSUE_WINDOW)}
                  onOpenIssue={(id) => void openIssue(id)}
                  onToggleSelect={toggleIssueSelected}
                  onSelectMany={setIssuesSelected}
                  onFocusCreate={() => newIssueInputRef()?.focus()}
                />
              </If>

              <If when={config().mode === "table"}>
                <IssueTableCanvas
                  issues={windowedIssues().visible}
                  config={config()}
                  selectedIds={selectedIssueIds()}
                  hiddenWindowCount={windowedIssues().hiddenCount}
                  onShowMore={() => issueWindowLimit.set(issueWindowLimit() + INITIAL_ISSUE_WINDOW)}
                  onPatchConfig={patchConfig}
                  onOpenIssue={(id) => void openIssue(id)}
                  onToggleSelect={toggleIssueSelected}
                  onSelectMany={setIssuesSelected}
                  onRenameIssue={(it, title) => void handleRenameIssue(it, title)}
                />
              </If>

              <If when={config().mode === "swimlanes"}>
                <IssueSwimlaneCanvas
                  issues={filteredIssues()}
                  allIssues={sourceIssues()}
                  config={config()}
                  onPatchConfig={patchConfig}
                  onOpenIssue={(id) => void openIssue(id)}
                  onQuickMoveStatus={(it, target) => void quickMoveIssueStatus(it, target)}
                />
              </If>

              <If when={config().mode === "gantt"}>
                <IssueGanttCanvas
                  issues={filteredIssues()}
                  zoom={config().gantt_zoom}
                  onChangeZoom={(z) => patchConfig({ gantt_zoom: z })}
                  onOpenIssue={(id) => void openIssue(id)}
                />
              </If>
            </>
          }
        >
          <If
            when={hasAnyFilters()}
            else={
              <TeamEmptyState
                testID="team-issues-empty-state"
                icon="list-todo"
                title={
                  isMyIssues()
                    ? tr(`team.issues.my.empty.${myIssuesActiveScope()}`)
                    : tr("team.issues.empty")
                }
                action={
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                    <Button
                      testID="team-issues-empty-new-btn"
                      onPress={() => newIssueInputRef()?.focus()}
                      style={{
                        height: 28,
                        paddingHorizontal: SPACE["2.5"],
                        borderRadius: RADIUS.md,
                        backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["1"],
                      }}
                    >
                      <Icon name="plus" size={13} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                        {tr("team.newIssue")}
                      </Text>
                    </Button>
                    <If when={!isMyIssues()}>
                      <Button
                        testID="team-issues-empty-chat-btn"
                        onPress={() => activeTeamNav.set("chat")}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        style={{
                          height: 28,
                          paddingHorizontal: SPACE["2.5"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1"],
                        }}
                      >
                        <Icon name="message-square" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {tr("team.issues.breakDownWithChat")}
                        </Text>
                      </Button>
                    </If>
                  </View>
                }
              />
            }
          >
            <TeamNoMatches
              testID="team-issues-no-matches"
              title={tr("team.issues.noMatch")}
              hasFilters={countActiveIssueFilters(config().filters) > 0 || failedOnly()}
              hasSearch={Boolean(issueSearchQuery().trim())}
              onReset={handleClearAllFilters}
              resetTestID="team-issues-no-matches-reset"
            />
          </If>
        </If>
        </If>
      </View>

      {/* Floating Bulk Action Bar */}
      <If when={selectedIssueIds().length > 0}>
        <IssueBatchFloatingBar
          selectedIds={selectedIssueIds()}
          issues={sourceIssues()}
          busy={batchBusy()}
          onBatchPatch={(fields) => void handleBatchPatch(fields)}
          onBatchDelete={() => void handleBatchDelete()}
          onClear={clearIssueSelection}
        />
      </If>

      {/* Hidden Statuses Footer (upstream IssuesView.tsx:949-963) */}
      <If when={filterResult().hiddenCount > 0 && !showEmptyCanvas() && !showLoadError() && !showLoading()}>
        <View
          testID="team-issues-hidden-footer"
          style={{
            flexShrink: 0,
            paddingHorizontal: SPACE["4"],
            paddingVertical: SPACE["1.5"],
            borderTopWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {trVars("team.issues.hidden.count", {
              count: filterResult().hiddenCount,
              names: filterResult()
                .hiddenStatusKeys.map(
                  (k) => spaceStatuses().find((s) => s.key === k || s.name === k)?.name ?? k,
                )
                .join("、"),
            })}
          </Text>
          <Button
            testID="team-issues-unhide-btn"
            onPress={() =>
              patchConfig({
                hidden_statuses: config().hidden_statuses.filter(
                  (k) => !filterResult().hiddenStatusKeys.includes(k),
                ),
              })
            }
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 2, borderRadius: RADIUS.sm }}
          >
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.issues.hidden.show")}
            </Text>
          </Button>
        </View>
      </If>
    </View>
  );
}
