/**
 * Team Projects List, Board & Detail View (`M6:team/ProjectsPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/ProjectsPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/projects/model.ts`
 *
 * AWB Hide List / ADR-0039 red line: strictly zero SVN repository fields or actions.
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  createProjectInSpace,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { loadProjectResourcesAction } from "../../state/teamP1Store";
import {
  loadRealTeamDomain,
  pinnedTeamItems,
  runsByIssue,
  spaceActiveRuns,
  spaceIssues,
  spaceProjects,
  teamProjectsError,
  togglePinTeamItem,
} from "../../state/teamStore";
import {
  addProjectMemberAction,
  openProjectDetailAction,
  projectActivityById,
  projectMembersById,
  projectProgressById,
  removeProjectMemberAction,
  selectedProjectDetailId,
} from "../../state/teamWaveCStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { fetchSpaceProjects } from "../../transport/teamClient";
import {
  archiveTeamProject,
  deleteTeamProject,
  patchTeamProject,
} from "../../transport/teamP2/employeesProjectsApi";
import type { TeamProjectDetail } from "../../transport/types";
import { ProjectCloudFilesPanel } from "./ProjectCloudFilesPanel";
import { TeamEmptyState, TeamLoadErrorBanner, TeamNoMatches } from "./TeamNavBits";
import { GoalAndProjectP2Controls } from "./TeamOrgP2Panels";
import {
  PROJECT_COLUMNS,
  PROJECT_GROUPS,
  PROJECT_PRIORITIES,
  PROJECT_SORTS,
  PROJECT_SORT_DEFAULT_DIR,
  PROJECT_STATUSES,
  filterAndSortProjects,
  getProjectListView,
  groupProjects,
  normalizeProjectStatus,
  saveProjectListView,
  type ProjectColumnKey,
  type ProjectGroupKey,
  type ProjectSortField,
} from "./orgPagesModel";

export function TeamProjectsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const newProjName = signal("");
  const projMemberDraft = signal("");
  const query = signal("");
  const showArchived = signal(false);
  const displayOpen = signal(false);
  const selectedIds = signal<string[]>([]);
  const renamingId = signal<string | null>(null);
  const renameDraft = signal("");
  const archivedLoading = signal(false);

  const view = () => getProjectListView(currentSpaceId());
  const isColVisible = (c: ProjectColumnKey) => !view().hidden.includes(c);
  const activeProject = () => spaceProjects().find((p) => p.id === selectedProjectDetailId()) ?? null;
  const pinnedProjectIds = () => new Set(pinnedTeamItems().map((p) => p.id));

  const rows = () => filterAndSortProjects(spaceProjects(), query(), view(), showArchived());
  const effectiveGrouping = (): ProjectGroupKey =>
    view().mode === "board" && view().group === "none" ? "status" : view().group;
  const grouped = () => groupProjects(rows(), effectiveGrouping());

  // Compute live working & failed run signals per project (upstream `useProjectRunSignals`)
  const projectRunSignals = () => {
    const issueProj = new Map<string, string>();
    for (const iss of spaceIssues()) {
      if (iss.project_id) issueProj.set(iss.id, iss.project_id);
    }
    const map = new Map<string, { working: number; failed: number }>();
    const bump = (pid: string, kind: "working" | "failed") => {
      const cur = map.get(pid) ?? { working: 0, failed: 0 };
      cur[kind] += 1;
      map.set(pid, cur);
    };
    for (const [issId, runs] of Object.entries(runsByIssue())) {
      const pid = issueProj.get(issId);
      if (!pid) continue;
      for (const r of runs) {
        if (r.status === "running" || r.status === "dispatched") bump(pid, "working");
        else if (r.status === "failed") bump(pid, "failed");
      }
    }
    if (spaceActiveRuns().length > 0 && map.size === 0 && spaceProjects().length === 1) {
      bump(spaceProjects()[0].id, "working");
    }
    return map;
  };

  async function handleCreateProject(): Promise<void> {
    if (!newProjName().trim()) return;
    await createProjectInSpace(newProjName());
    newProjName.set("");
  }

  async function handleToggleArchived(): Promise<void> {
    const next = !showArchived();
    showArchived.set(next);
    selectedIds.set([]);
    if (next && connectionMode() === "real" && credentials() && currentSpaceId()) {
      archivedLoading.set(true);
      try {
        const archived = await fetchSpaceProjects(credentials()!, currentSpaceId(), refreshCurrentCredentials, true);
        spaceProjects.update((cur) => {
          const byId = new Map(cur.map((p) => [p.id, p]));
          for (const p of archived) byId.set(p.id, { ...p, archived_at: p.archived_at ?? new Date().toISOString() });
          return [...byId.values()];
        });
      } catch (err) {
        showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
      } finally {
        archivedLoading.set(false);
      }
    }
  }

  function updateView(patch: Partial<ReturnType<typeof getProjectListView>>): void {
    void saveProjectListView(currentSpaceId(), { ...view(), ...patch });
  }

  function toggleSort(field: ProjectSortField): void {
    const v = view();
    updateView(
      v.sort === field
        ? { dir: v.dir === "asc" ? "desc" : "asc" }
        : { sort: field, dir: PROJECT_SORT_DEFAULT_DIR[field] },
    );
  }

  function toggleColumn(col: ProjectColumnKey): void {
    const v = view();
    const hidden = v.hidden.includes(col) ? v.hidden.filter((x) => x !== col) : [...v.hidden, col];
    updateView({ hidden });
  }

  async function handlePatchProject(p: TeamProjectDetail, patch: { title?: string; status?: string; priority?: TeamProjectDetail["priority"] }): Promise<void> {
    const prev = spaceProjects();
    spaceProjects.set(
      prev.map((x) =>
        x.id === p.id
          ? {
              ...x,
              ...(patch.title ? { name: patch.title } : {}),
              ...(patch.status ? { status: patch.status } : {}),
              ...(patch.priority ? { priority: patch.priority } : {}),
            }
          : x,
      ),
    );
    if (connectionMode() === "real" && credentials()) {
      try {
        await patchTeamProject(credentials()!, p.id, patch, refreshCurrentCredentials);
      } catch (err) {
        spaceProjects.set(prev);
        showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
      }
    }
  }

  async function handleArchiveToggle(targets: TeamProjectDetail[], archive: boolean): Promise<void> {
    const prev = spaceProjects();
    const ids = new Set(targets.map((t) => t.id));
    spaceProjects.set(
      prev.map((p) => (ids.has(p.id) ? { ...p, archived_at: archive ? new Date().toISOString() : null } : p)),
    );
    if (connectionMode() === "real" && credentials()) {
      const res = await Promise.allSettled(
        targets.map((t) => archiveTeamProject(credentials()!, t.id, archive, refreshCurrentCredentials)),
      );
      if (res.some((r) => r.status === "rejected")) {
        spaceProjects.set(prev);
        showToast({ title: tr("team.detail.saveFailed"), tone: "error" });
      }
    }
    selectedIds.set([]);
  }

  async function handleDeleteProjects(targets: TeamProjectDetail[]): Promise<void> {
    if (!targets.length) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.org.projects.delete"),
      description: tr("team.org.projects.deleteConfirm"),
      confirmLabel: tr("team.org.projects.delete"),
      destructive: true,
    });
    if (!ok) return;
    const prev = spaceProjects();
    const ids = new Set(targets.map((t) => t.id));
    spaceProjects.set(prev.filter((p) => !ids.has(p.id)));
    if (selectedProjectDetailId() && ids.has(selectedProjectDetailId()!)) selectedProjectDetailId.set(null);
    if (connectionMode() === "real" && credentials()) {
      const res = await Promise.allSettled(
        targets.map((t) => deleteTeamProject(credentials()!, t.id, refreshCurrentCredentials)),
      );
      if (res.some((r) => r.status === "rejected")) {
        spaceProjects.set(prev);
        showToast({ title: tr("team.detail.saveFailed"), tone: "error" });
      }
    }
    selectedIds.set([]);
  }

  async function handlePinPicked(): Promise<void> {
    const pinned = pinnedProjectIds();
    for (const p of rows().filter((x) => selectedIds().includes(x.id))) {
      if (!pinned.has(p.id)) {
        await togglePinTeamItem(
          { id: p.id, identifier: p.name, title: p.name, item_type: "project" },
          { mode: connectionMode(), creds: credentials(), spaceId: currentSpaceId(), refreshToken: refreshCurrentCredentials },
        );
      }
    }
    selectedIds.set([]);
  }

  function openProject(p: TeamProjectDetail): void {
    void openProjectDetailAction(connectionMode(), credentials(), p.id, refreshCurrentCredentials);
    void loadProjectResourcesAction(connectionMode(), credentials(), p.id, refreshCurrentCredentials);
  }

  const pickedProjects = () => rows().filter((p) => selectedIds().includes(p.id));
  const hasFilters = () => Boolean(view().statusFilter || view().priorityFilter);
  const groupTitle = (g: ProjectGroupKey, key: string) =>
    g === "status"
      ? tr(`team.org.projects.status.${key}`)
      : g === "priority"
        ? key.toUpperCase()
        : key;

  return (
    <View style={{ gap: SPACE["3"] }}>
      {/* Header row + Archived toggle */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          <Icon name="folder-kanban" size={16} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {showArchived() ? tr("team.org.projects.archived") : tr("team.nav.projects")}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {String(rows().length)}
          </Text>
        </View>
        <Button
          testID="team-proj-archived-toggle"
          onPress={() => void handleToggleArchived()}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {showArchived() ? tr("team.org.projects.active") : tr("team.org.projects.archived")}
          </Text>
        </Button>
      </View>

      {/* Inline project creation (strictly zero SVN) */}
      <If when={!showArchived()}>
        <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-new-project-name"
              value={newProjName()}
              placeholder={tr("team.newProjectPlaceholder")}
              onChange={({ value }) => newProjName.set(value)}
              onSubmit={() => void handleCreateProject()}
              style={props.inputStyle()}
            />
          </View>
          <Button
            testID="team-new-project-submit"
            onPress={() => void handleCreateProject()}
            style={{
              paddingHorizontal: SPACE["3.5"],
              paddingVertical: SPACE["2"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
            }}
          >
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
              {tr("team.newProject")}
            </Text>
          </Button>
        </View>
      </If>

      {/* Toolbar: Search + Status/Priority Filters + Display + GroupBy + Table/Board switcher */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
        <View style={{ flex: 1, minWidth: 150 }}>
          <Input
            testID="team-proj-search"
            value={query()}
            placeholder={tr("team.org.projects.search")}
            onChange={({ value }) => query.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-proj-filter-status"
          onPress={() => {
            const order = ["", ...PROJECT_STATUSES];
            const next = order[(order.indexOf(view().statusFilter) + 1) % order.length];
            updateView({ statusFilter: next });
          }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: view().statusFilter
              ? themeColor("accent-cta-bg-pure", tokens().accentBg)
              : themeColor("border-default", tokens().borderDefault),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {view().statusFilter
              ? tr(`team.org.projects.status.${view().statusFilter}`)
              : tr("team.org.projects.col.status")}
          </Text>
        </Button>
        <Button
          testID="team-proj-filter-priority"
          onPress={() => {
            const order = ["", ...PROJECT_PRIORITIES];
            const next = order[(order.indexOf(view().priorityFilter) + 1) % order.length];
            updateView({ priorityFilter: next });
          }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: view().priorityFilter
              ? themeColor("accent-cta-bg-pure", tokens().accentBg)
              : themeColor("border-default", tokens().borderDefault),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {view().priorityFilter ? view().priorityFilter.toUpperCase() : tr("team.org.projects.col.priority")}
          </Text>
        </Button>
        <Button
          testID="team-proj-group-btn"
          onPress={() => {
            const next = PROJECT_GROUPS[(PROJECT_GROUPS.indexOf(view().group) + 1) % PROJECT_GROUPS.length];
            updateView({ group: next });
          }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {view().group === "none" ? tr("team.org.projects.groupBy") : `${tr("team.org.projects.groupBy")}: ${view().group}`}
          </Text>
        </Button>
        <Button
          testID="team-proj-display-btn"
          onPress={() => displayOpen.set(!displayOpen())}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.emp.filter.display")}
          </Text>
        </Button>
        <View style={{ flexDirection: "row", borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault) }}>
          {(["table", "board"] as const).map((m) => (
            <Button
              testID={`team-proj-mode-${m}`}
              onPress={() => updateView({ mode: m })}
              style={{
                height: 26,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.sm,
                backgroundColor: view().mode === m ? themeColor("settings-menu-bg-selected", tokens().accentSoft) : "transparent",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {m === "table" ? tr("team.org.projects.viewTable") : tr("team.org.projects.viewBoard")}
              </Text>
            </Button>
          ))}
        </View>
      </View>

      {/* Display popover (Sort + Columns) */}
      <If when={displayOpen()}>
        <View
          testID="team-proj-display-panel"
          style={{
            padding: SPACE["3"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            gap: SPACE["2"],
            boxShadow: themeShadow("menu"),
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {`${tr("team.emp.filter.sort")}:`}
            </Text>
            <Each of={[...PROJECT_SORTS]} key={(f) => f}>
              {(field) => (
                <Button
                  testID={`team-proj-sort-${field()}`}
                  onPress={() => toggleSort(field())}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.md,
                    backgroundColor:
                      view().sort === field()
                        ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                        : themeColor("surface-chip", tokens().surfaceCard),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${tr(`team.org.projects.col.${field()}`)}${view().sort === field() ? (view().dir === "asc" ? " ↑" : " ↓") : ""}`}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {`${tr("team.emp.filter.columns")}:`}
            </Text>
            <Each of={[...PROJECT_COLUMNS]} key={(c) => c}>
              {(col) => (
                <Button
                  testID={`team-proj-col-toggle-${col()}`}
                  onPress={() => toggleColumn(col())}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.md,
                    borderWidth: 1,
                    borderColor: isColVisible(col())
                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                      : themeColor("border-default", tokens().borderDefault),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${isColVisible(col()) ? "✓ " : ""}${tr(`team.org.projects.col.${col()}`)}`}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </View>
      </If>

      {/* Content: Error / Loading / Empty / NoMatches / Board / Table */}
      <TeamLoadErrorBanner
        testID="team-projects-error"
        error={teamProjectsError()}
        onRetry={
          connectionMode() === "real" && credentials() && currentSpaceId()
            ? () => void loadRealTeamDomain(credentials()!, currentSpaceId(), refreshCurrentCredentials)
            : undefined
        }
      />
      <If when={archivedLoading()}>
        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {tr("team.inbox.list.loadingMore")}
        </Text>
      </If>

      <If
        when={rows().length > 0}
        else={
          teamProjectsError() ? null : hasFilters() || Boolean(query().trim()) ? (
            <TeamNoMatches
              testID="team-proj-no-matches"
              title={tr("team.org.projects.noMatch")}
              hasFilters={hasFilters()}
              hasSearch={Boolean(query().trim())}
              onReset={() => {
                query.set("");
                updateView({ statusFilter: "", priorityFilter: "" });
              }}
            />
          ) : (
            <TeamEmptyState
              testID="team-proj-empty"
              icon="folder-kanban"
              title={showArchived() ? tr("team.org.projects.archivedEmpty") : tr("team.org.projects.empty")}
            />
          )
        }
      >
        <If
          when={view().mode === "board"}
          else={
            /* Table View */
            <View
              testID="team-projects-list"
              style={{
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <Each of={grouped().filter((g) => g.rows.length > 0)} key={(g) => g.key || "all"}>
                {(grp) => (
                  <View>
                    <If when={effectiveGrouping() !== "none"}>
                      <View
                        style={{
                          paddingHorizontal: SPACE["3"],
                          paddingVertical: SPACE["1.5"],
                          borderBottomWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {`${groupTitle(effectiveGrouping(), grp().key)} · ${grp().rows.length}`}
                        </Text>
                      </View>
                    </If>
                    <Each of={grp().rows} key={(p) => p.id}>
                      {(p) => {
                        const proj = () => p();
                        const checked = () => selectedIds().includes(proj().id);
                        const sig = () => projectRunSignals().get(proj().id);
                        const normStatus = () => normalizeProjectStatus(proj().status);
                        return (
                          <View
                            testID={`team-project-${proj().id}`}
                            style={{
                              paddingHorizontal: SPACE["3"],
                              paddingVertical: SPACE["2.5"],
                              borderBottomWidth: 1,
                              borderColor: themeColor("border-default", tokens().borderDefault),
                              backgroundColor:
                                selectedProjectDetailId() === proj().id || checked()
                                  ? themeColor("surface-hover", tokens().surfaceHover)
                                  : "transparent",
                              gap: SPACE["1.5"],
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                              <Button
                                testID={`team-proj-select-${proj().id}`}
                                onPress={() =>
                                  selectedIds.set(
                                    checked()
                                      ? selectedIds().filter((x) => x !== proj().id)
                                      : [...selectedIds(), proj().id],
                                  )
                                }
                                style={{
                                  width: 16,
                                  height: 16,
                                  flexShrink: 0,
                                  borderRadius: RADIUS.sm,
                                  borderWidth: 1,
                                  borderColor: checked()
                                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                                    : themeColor("border-default", tokens().borderDefault),
                                  backgroundColor: checked()
                                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                                    : "transparent",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                              >
                                <If when={checked()}>
                                  <Icon name="check" size={10} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
                                </If>
                              </Button>

                              <View style={{ flex: 1, minWidth: 120, gap: SPACE["0.5"] }}>
                                <If
                                  when={renamingId() === proj().id}
                                  else={
                                    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                                      <Button
                                        testID={`team-proj-rename-trigger-${proj().id}`}
                                        onPress={() => {
                                          renamingId.set(proj().id);
                                          renameDraft.set(proj().name);
                                        }}
                                      >
                                        <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                                          {proj().name}
                                        </Text>
                                      </Button>
                                      <If when={proj().visibility === "private"}>
                                        <Icon name="lock" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                                      </If>
                                      <If when={pinnedProjectIds().has(proj().id)}>
                                        <Icon name="pin" size={11} color={themeColor("card-status-awaiting", tokens().warning)} />
                                      </If>
                                      <If when={(sig()?.failed ?? 0) > 0}>
                                        <View
                                          testID={`team-proj-failed-signal-${proj().id}`}
                                          style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.full, backgroundColor: themeColor("error-bg", tokens().surfaceCard) }}
                                        >
                                          <Text style={{ fontSize: FONT["11"], color: themeColor("error-fg", tokens().destructive) }}>
                                            {trVars("team.org.projects.signalFailed", { count: String(sig()!.failed) })}
                                          </Text>
                                        </View>
                                      </If>
                                      <If when={(sig()?.working ?? 0) > 0}>
                                        <View
                                          testID={`team-proj-working-signal-${proj().id}`}
                                          style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.full, backgroundColor: themeColor("accent-soft", tokens().accentSoft) }}
                                        >
                                          <Text style={{ fontSize: FONT["11"], color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>
                                            {trVars("team.org.projects.signalWorking", { count: String(sig()!.working) })}
                                          </Text>
                                        </View>
                                      </If>
                                    </View>
                                  }
                                >
                                  <View
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") renamingId.set(null);
                                    }}
                                    style={{ flexDirection: "row", gap: SPACE["1"], alignItems: "center" }}
                                  >
                                    <View style={{ flex: 1 }}>
                                      <Input
                                        testID={`team-proj-rename-input-${proj().id}`}
                                        value={renameDraft()}
                                        onChange={({ value }) => renameDraft.set(value)}
                                        onSubmit={() => {
                                          const next = renameDraft().trim();
                                          renamingId.set(null);
                                          if (next && next !== proj().name) void handlePatchProject(proj(), { title: next });
                                        }}
                                        style={props.inputStyle()}
                                      />
                                    </View>
                                    <Button
                                      testID={`team-proj-rename-save-${proj().id}`}
                                      onPress={() => {
                                        const next = renameDraft().trim();
                                        renamingId.set(null);
                                        if (next && next !== proj().name) void handlePatchProject(proj(), { title: next });
                                      }}
                                      style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg) }}
                                    >
                                      <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.emp.detail.save")}</Text>
                                    </Button>
                                  </View>
                                </If>
                                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                  {`${tr(`team.org.projects.status.${normStatus()}`)}${isColVisible("priority") ? ` · ${(proj().priority ?? "none").toUpperCase()}` : ""}${isColVisible("lead") ? ` · ${proj().lead_name}` : ""}${isColVisible("issues") ? ` · ${proj().issue_count ?? proj().open_issues} ${tr("team.org.projects.col.issues")}` : ""}${isColVisible("due_date") && proj().due_date ? ` · ${proj().due_date}` : ""}`}
                                </Text>
                                <If when={Boolean(proj().summary)}>
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                                    {proj().summary}
                                  </Text>
                                </If>
                              </View>

                              <View style={{ flexDirection: "row", gap: SPACE["1.5"], alignItems: "center", flexShrink: 0 }}>
                                <Button
                                  testID={`team-proj-status-cycle-${proj().id}`}
                                  onPress={() => {
                                    const idx = PROJECT_STATUSES.indexOf(normStatus() as (typeof PROJECT_STATUSES)[number]);
                                    const next = PROJECT_STATUSES[(idx + 1) % PROJECT_STATUSES.length];
                                    void handlePatchProject(proj(), { status: next });
                                  }}
                                  style={{
                                    paddingHorizontal: SPACE["2"],
                                    paddingVertical: SPACE["1"],
                                    borderRadius: RADIUS.md,
                                    backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                                  }}
                                >
                                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                                    {tr(`team.org.projects.status.${normStatus()}`)}
                                  </Text>
                                </Button>
                                <Button
                                  testID={`team-project-detail-btn-${proj().id}`}
                                  onPress={() => openProject(proj())}
                                  style={{
                                    paddingHorizontal: SPACE["2"],
                                    paddingVertical: SPACE["1"],
                                    borderRadius: RADIUS.md,
                                    borderWidth: 1,
                                    borderColor: themeColor("border-default", tokens().borderDefault),
                                  }}
                                >
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                                    {tr("team.details")}
                                  </Text>
                                </Button>
                              </View>
                            </View>
                          </View>
                        );
                      }}
                    </Each>
                  </View>
                )}
              </Each>
            </View>
          }
        >
          {/* Board View */}
          <Scroll horizontal testID="team-projects-board">
            <View style={{ flexDirection: "row", gap: SPACE["3"], paddingBottom: SPACE["2"] }}>
              <Each of={grouped()} key={(g) => g.key || "all"}>
                {(grp) => (
                  <View
                    style={{
                      width: 260,
                      padding: SPACE["2.5"],
                      borderRadius: RADIUS.xl,
                      borderWidth: 1,
                      borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                      gap: SPACE["2"],
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {groupTitle(effectiveGrouping(), grp().key)}
                      </Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {String(grp().rows.length)}
                      </Text>
                    </View>
                    <Each of={grp().rows} key={(p) => p.id}>
                      {(p) => (
                        <Button
                          testID={`team-project-card-${p().id}`}
                          onPress={() => openProject(p())}
                          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                          style={{
                            ...props.cardStyle(),
                            alignItems: "flex-start",
                            gap: SPACE["1"],
                          }}
                        >
                          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {p().name}
                          </Text>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {`${p().lead_name} · ${p().done_count ?? 0}/${p().issue_count ?? p().open_issues}`}
                          </Text>
                        </Button>
                      )}
                    </Each>
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
        </If>
      </If>

      {/* Floating Batch Bar (Pin / Archive or Restore / Delete) */}
      <If when={pickedProjects().length > 0}>
        <View
          testID="team-proj-batch-bar"
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            boxShadow: themeShadow("menu"),
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
            {trVars("team.emp.batch.selected", { count: String(pickedProjects().length) })}
          </Text>
          <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
            <Button
              testID="team-proj-batch-pin"
              onPress={() => void handlePinPicked()}
              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault) }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{tr("team.org.projects.pin")}</Text>
            </Button>
            <Button
              testID="team-proj-batch-archive"
              onPress={() => void handleArchiveToggle(pickedProjects(), !showArchived())}
              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault) }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {showArchived() ? tr("team.org.projects.restore") : tr("team.org.projects.archive")}
              </Text>
            </Button>
            <Button
              testID="team-proj-batch-delete"
              onPress={() => void handleDeleteProjects(pickedProjects())}
              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("error-fg", tokens().destructive) }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>{tr("team.org.projects.delete")}</Text>
            </Button>
            <Button onPress={() => selectedIds.set([])} style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.emp.batch.clear")}</Text>
            </Button>
          </View>
        </View>
      </If>

      {/* Active Project Detail Panel */}
      <If when={activeProject()}>
        {(proj) => {
          const prog = () =>
            projectProgressById()[proj().id] ?? { total: 0, completed: 0, in_progress: 0, percent: 0 };
          const acts = () => projectActivityById()[proj().id] ?? [];
          const members = () => projectMembersById()[proj().id] ?? [];
          return (
            <View testID="team-project-detail-panel" style={{ ...props.cardStyle(), gap: SPACE["2.5"] }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${proj().name} · ${prog().percent}% (${prog().completed}/${prog().total})`}
                </Text>
                <Button onPress={() => selectedProjectDetailId.set(null)} style={{ padding: SPACE["1"] }}>
                  <Icon name="x" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
                </Button>
              </View>
              <View style={{ height: 6, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().borderSubtle), flexDirection: "row" }}>
                <View style={{ flexGrow: Math.max(1, prog().percent), height: 6, borderRadius: RADIUS.full, backgroundColor: themeColor("card-status-done", tokens().success) }} />
                <View style={{ flexGrow: Math.max(0, 100 - prog().percent), height: 6 }} />
              </View>

              <View style={{ gap: SPACE["1.5"] }}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.projectMembers")} (${members().length})`}
                </Text>
                <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="team-proj-member-input"
                      value={projMemberDraft()}
                      placeholder={tr("team.settings.memberPlaceholder")}
                      onChange={({ value }) => projMemberDraft.set(value)}
                      style={props.inputStyle()}
                    />
                  </View>
                  <Button
                    testID="team-proj-member-add"
                    onPress={() => {
                      void addProjectMemberAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        projectId: proj().id,
                        userId: projMemberDraft(),
                        refreshToken: refreshCurrentCredentials,
                      });
                      projMemberDraft.set("");
                    }}
                    style={{
                      paddingHorizontal: SPACE["2.5"],
                      paddingVertical: SPACE["1.5"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                      {tr("team.settings.addMember")}
                    </Text>
                  </Button>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                  <Each of={members()} key={(m) => m}>
                    {(member) => (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1"],
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["0.5"],
                          borderRadius: RADIUS.full,
                          backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{member()}</Text>
                        <Button
                          onPress={() =>
                            void removeProjectMemberAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              projectId: proj().id,
                              userId: member(),
                              refreshToken: refreshCurrentCredentials,
                            })
                          }
                          style={{ padding: 1 }}
                        >
                          <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>
              </View>

              <ProjectCloudFilesPanel projectId={proj().id} />
              <GoalAndProjectP2Controls mode="project" targetId={proj().id} />

              <View style={{ gap: SPACE["1"] }}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.projectActivity")}
                </Text>
                <Each of={acts()} key={(a) => a.id}>
                  {(a) => (
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {`• ${a().actor_name}: ${a().summary} (${a().created_at})`}
                    </Text>
                  )}
                </Each>
              </View>
            </View>
          );
        }}
      </If>
    </View>
  );
}
