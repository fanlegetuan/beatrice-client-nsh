/**
 * Team Digital Employees List & Creation View (`M6:team/EmployeesPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/EmployeesPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/employees/EmployeeListControls.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/employees/activity.ts`
 *   - `client/apps/desktop/src/renderer/features/team/employees/types.ts`
 */
import { Image, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  archiveEmployeeInSpace,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  restoreEmployeeInSpace,
  startChatWithEmployee,
} from "../../state/appStore";
import { employeeRunCounts } from "../../state/settingsWaveDStore";
import { loadEmployeeSkillsAction } from "../../state/teamP1Store";
import {
  loadEmployeeDetailResources,
  selectedEmployeeId,
} from "../../state/teamSpaceSettingsStore";
import {
  loadRealTeamDomain,
  runsByIssue,
  spaceActiveRuns,
  spaceEmployees,
  spaceUsageOverview,
  teamIssuesError,
  teamIssuesLoading,
} from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine, TeamEmployeeDetail } from "../../transport/types";
import { EmployeeCreateForm } from "./EmployeeCreateForm";
import { EmployeeDetailPanel } from "./EmployeeDetailPanel";
import {
  EmployeeBatchBar,
  EmployeeDisplayPanel,
  EmployeeSparkline,
  computeLastActiveDays,
  formatCreatedDate,
  formatLastActiveLabel,
} from "./EmployeeListControls";
import { TeamEmptyState, TeamNoMatches } from "./TeamNavBits";
import {
  EMP_EMPTY_FILTERS,
  EMP_ROW_HEIGHT,
  EMP_SORT_DEFAULT,
  employeeScopeCounts,
  engineDisplayLabel,
  filterEmployeeRows,
  getEmployeeListView,
  isEmployeeArchived,
  saveEmployeeListView,
  sortEmployeeRows,
  workloadOf,
  type EmployeeColumnKey,
  type EmployeeListFilters,
  type EmployeeListRow,
  type EmployeeListScope,
  type EmployeeSortField,
} from "./employeesChatModel";

export function TeamEmployeesView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const currentUserId = () => credentials()?.userId ?? "usr-demo-1";

  const scope = signal<EmployeeListScope>("all");
  const search = signal("");
  const filters = signal<EmployeeListFilters>(EMP_EMPTY_FILTERS);
  const displayMenuOpen = signal(false);
  const selectedIds = signal<string[]>([]);
  const showNewEmpForm = signal(false);
  const detailDirty = signal(false);
  const batchBusy = signal(false);

  const listView = () => getEmployeeListView(currentSpaceId());
  const counts = () => employeeScopeCounts(spaceEmployees(), currentUserId());
  const allActiveRuns = () => {
    const seen = new Set<string>();
    const out: Array<{ employee_id?: string; status: string }> = [];
    for (const r of spaceActiveRuns()) {
      seen.add(r.id);
      out.push(r);
    }
    for (const r of Object.values(runsByIssue()).flat()) {
      if (!seen.has(r.id)) out.push(r);
    }
    return out;
  };

  const runCountMap = () => {
    const m = new Map<string, number>();
    for (const r of employeeRunCounts()) m.set(r.employee_id, r.run_count);
    for (const a of spaceUsageOverview()?.employeeActivity ?? []) {
      if (!m.has(a.employeeId)) m.set(a.employeeId, a.runs);
    }
    return m;
  };

  const rows = (): EmployeeListRow[] => {
    const kept = filterEmployeeRows(spaceEmployees(), scope(), filters(), search(), currentUserId());
    const rc = runCountMap();
    const active = allActiveRuns();
    const list: EmployeeListRow[] = kept.map((employee) => {
      const runCount = rc.get(employee.id) ?? 0;
      const wl = workloadOf(active, employee.id);
      return {
        employee,
        activity: undefined,
        runCount,
        lastActive: computeLastActiveDays(employee, runCount, wl.state !== "idle"),
      };
    });
    const v = listView();
    return sortEmployeeRows(list, v.sortField, v.sortDirection);
  };

  const managedEmployee = () =>
    spaceEmployees().find((e) => e.id === selectedEmployeeId()) ?? null;

  const pickedEmployees = () => {
    const ids = new Set(selectedIds());
    return spaceEmployees().filter((e) => ids.has(e.id));
  };
  const archivablePicked = () =>
    pickedEmployees().filter((e) => !isEmployeeArchived(e) && !e.system_key);
  const restorablePicked = () =>
    pickedEmployees().filter((e) => isEmployeeArchived(e));
  const pickedManageable = () =>
    pickedEmployees().every((e) => e.can_manage !== false);

  const hasFilters = () =>
    Boolean(
      filters().engine ||
        filters().access ||
        filters().owners.length ||
        filters().models.length,
    );

  // Upstream `EmployeesPage.tsx:115-123`: selecting `mine` clears filters; adding filter on `mine` switches to `all`.
  function handleScopeChange(next: EmployeeListScope): void {
    scope.set(next);
    selectedIds.set([]);
    if (next === "mine") filters.set(EMP_EMPTY_FILTERS);
  }

  function patchFilters(patch: Partial<EmployeeListFilters>): void {
    filters.set({ ...filters(), ...patch });
    if (scope() === "mine") scope.set("all");
  }

  function toggleSort(field: EmployeeSortField): void {
    const v = listView();
    const next =
      v.sortField === field
        ? { ...v, sortDirection: (v.sortDirection === "asc" ? "desc" : "asc") as "asc" | "desc" }
        : { ...v, sortField: field, sortDirection: EMP_SORT_DEFAULT[field] };
    void saveEmployeeListView(currentSpaceId(), next);
  }

  function toggleColumn(col: EmployeeColumnKey): void {
    const v = listView();
    const hidden = v.hidden.includes(col)
      ? v.hidden.filter((c) => c !== col)
      : [...v.hidden, col];
    void saveEmployeeListView(currentSpaceId(), { ...v, hidden });
  }

  function toggleSelect(id: string): void {
    const cur = selectedIds();
    selectedIds.set(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  }

  async function handleSelectManageEmployee(empId: string): Promise<void> {
    if (selectedEmployeeId() && detailDirty()) {
      const discard = await requestConfirm({
        testID: "confirm-dialog",
        title: tr("team.emp.detail.unsavedTitle"),
        description: tr("team.emp.detail.unsavedBody"),
        confirmLabel: tr("team.emp.detail.unsavedDiscard"),
        destructive: true,
      });
      if (!discard) return;
      detailDirty.set(false);
    }
    const next = selectedEmployeeId() === empId ? null : empId;
    selectedEmployeeId.set(next);
    if (next) {
      void loadEmployeeDetailResources(connectionMode(), credentials(), next, refreshCurrentCredentials);
      void loadEmployeeSkillsAction(connectionMode(), credentials(), next, refreshCurrentCredentials);
    }
  }

  async function handleBatchAction(mode: "archive" | "restore"): Promise<void> {
    if (batchBusy() || !pickedManageable()) return;
    const targets = mode === "archive" ? archivablePicked() : restorablePicked();
    if (targets.length === 0) {
      selectedIds.set([]);
      return;
    }
    if (mode === "archive") {
      const ok = await requestConfirm({
        testID: "confirm-dialog",
        title: trVars("team.emp.batch.archiveConfirmTitle", { count: String(targets.length) }),
        description: tr("team.emp.batch.archiveConfirmBody"),
        confirmLabel: tr("team.emp.archive"),
        destructive: true,
      });
      if (!ok) return;
    }
    batchBusy.set(true);
    const settled = await Promise.allSettled(
      targets.map((e) => (mode === "archive" ? archiveEmployeeInSpace(e.id) : restoreEmployeeInSpace(e.id))),
    );
    batchBusy.set(false);
    const failed = settled.filter((s): s is PromiseRejectedResult => s.status === "rejected");
    if (failed.length > 0) {
      const reason = failed[0].reason instanceof Error ? failed[0].reason.message : String(failed[0].reason);
      showToast({
        title: trVars("team.emp.batch.partialError", {
          ok: String(settled.length - failed.length),
          failed: String(failed.length),
          reason,
        }),
        tone: "error",
      });
    }
    selectedIds.set([]);
  }

  const noMatchText = () => {
    const q = search().trim();
    if (scope() === "archived") {
      return q ? trVars("team.emp.noMatch.archivedQuery", { query: q }) : tr("team.emp.noMatch.archivedNone");
    }
    if (q) {
      return trVars(hasFilters() ? "team.emp.noMatch.queryFiltered" : "team.emp.noMatch.query", { query: q });
    }
    return tr("team.emp.noMatch.filtered");
  };

  const isColVisible = (k: EmployeeColumnKey) => !listView().hidden.includes(k);
  const failedEmpty = () => Boolean(teamIssuesError()) && spaceEmployees().length === 0;
  const loadingEmpty = () => teamIssuesLoading() && spaceEmployees().length === 0 && !failedEmpty();

  return (
    <View style={{ gap: SPACE["3"] }}>
      {/* Header row */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          <Icon name="bot" size={16} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.sm, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {`${counts()[scope()]} ${tr("team.emp.countSuffix")}`}
          </Text>
        </View>
        <Button
          testID="team-new-emp-toggle"
          onPress={() => showNewEmpForm.set(!showNewEmpForm())}
          style={{
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
          }}
        >
          <Icon name="plus" size={13} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.emp.new")}
          </Text>
        </Button>
      </View>

      {/* Create Employee inline form */}
      <If when={showNewEmpForm()}>
        <EmployeeCreateForm
          cardStyle={props.cardStyle}
          inputStyle={props.inputStyle}
          onCancel={() => showNewEmpForm.set(false)}
          onCreated={(emp) => {
            showNewEmpForm.set(false);
            if (scope() === "archived") scope.set("all");
            selectedEmployeeId.set(emp.id);
          }}
        />
      </If>

      {/* Error banner with retry */}
      <If when={Boolean(teamIssuesError())}>
        <View
          testID="team-emp-error-banner"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["2"],
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("error-border", tokens().destructive),
            backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
            {teamIssuesError() ?? ""}
          </Text>
          <If when={connectionMode() === "real" && Boolean(credentials()) && Boolean(currentSpaceId())}>
            <Button
              testID="team-emp-retry-btn"
              onPress={() => {
                const c = credentials();
                const sp = currentSpaceId();
                if (c && sp) void loadRealTeamDomain(c, sp, refreshCurrentCredentials);
              }}
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: SPACE["1"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.inbox.list.retry")}
              </Text>
            </Button>
          </If>
        </View>
      </If>

      {/* Loading skeleton when empty */}
      <If when={loadingEmpty()}>
        <View testID="team-emp-loading" style={{ ...props.cardStyle(), padding: SPACE["4"], alignItems: "center" }}>
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.inbox.list.loadingMore")}
          </Text>
        </View>
      </If>

      {/* Toolbar + Table + Batch Bar */}
      <If
        when={!loadingEmpty() && !failedEmpty() && spaceEmployees().length > 0}
        else={
          <If when={!loadingEmpty() && !failedEmpty()}>
            <TeamEmptyState
              testID="team-emp-empty-state"
              icon="bot"
              title={tr("team.emp.emptyTitle")}
              action={
                <Button
                  onPress={() => showNewEmpForm.set(true)}
                  style={{
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("team.emp.new")}
                  </Text>
                </Button>
              }
            />
          </If>
        }
      >
        <View style={{ gap: SPACE["2.5"] }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"] }}>
            {/* Scope tabs: Mine / All / Archived */}
            <View
              testID="team-emp-scope-bar"
              style={{
                flexDirection: "row",
                padding: SPACE["0.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                gap: SPACE["0.5"],
              }}
            >
              {(["mine", "all", "archived"] as const).map((sc) => (
                <Button
                  testID={`team-emp-scope-${sc}`}
                  onPress={() => handleScopeChange(sc)}
                  style={{
                    height: 26,
                    paddingHorizontal: SPACE["2.5"],
                    borderRadius: RADIUS.md,
                    backgroundColor:
                      scope() === sc
                        ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                        : "transparent",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: scope() === sc ? WEIGHT.semibold : WEIGHT.normal,
                      color:
                        scope() === sc
                          ? themeColor("text-primary", tokens().textPrimary)
                          : themeColor("text-secondary", tokens().textSecondary),
                    }}
                  >
                    {`${tr(`team.emp.scope.${sc}`)} ${counts()[sc]}`}
                  </Text>
                </Button>
              ))}
            </View>

            {/* Engine filter pill */}
            <Button
              testID="team-emp-filter-engine"
              onPress={() => {
                const next: AgentEngine | "" =
                  filters().engine === "" ? "claude-code" : filters().engine === "claude-code" ? "codex" : "";
                patchFilters({ engine: next });
              }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: filters().engine
                  ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                  : themeColor("border-default", tokens().borderDefault),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {filters().engine ? engineDisplayLabel(filters().engine as AgentEngine) : tr("team.emp.filter.anyEngine")}
              </Text>
            </Button>

            {/* Access filter pill */}
            <Button
              testID="team-emp-filter-access"
              onPress={() => {
                const order: Array<EmployeeListFilters["access"]> = ["", "private", "members", "space"];
                const next = order[(order.indexOf(filters().access) + 1) % order.length];
                patchFilters({ access: next });
              }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: filters().access
                  ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                  : themeColor("border-default", tokens().borderDefault),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {filters().access ? tr(`team.emp.access.${filters().access}`) : tr("team.emp.filter.anyAccess")}
              </Text>
            </Button>

            {/* Display popover toggle */}
            <Button
              testID="team-emp-display-btn"
              onPress={() => displayMenuOpen.set(!displayMenuOpen())}
              style={{
                height: 28,
                paddingHorizontal: SPACE["2.5"],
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

            <View style={{ flex: 1, minWidth: 160 }}>
              <Input
                testID="team-emp-search-input"
                value={search()}
                placeholder={tr("team.emp.search")}
                onChange={({ value }) => search.set(value)}
                style={props.inputStyle()}
              />
            </View>
          </View>

          <If when={displayMenuOpen()}>
            <EmployeeDisplayPanel
              view={listView}
              onToggleSort={toggleSort}
              onToggleColumn={toggleColumn}
            />
          </If>

          {/* Employee Table Card */}
          <View
            testID="team-employees-list"
            style={{
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            }}
          >
            {/* Column header */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["2"],
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["2"],
                borderBottomWidth: 1,
                borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
              }}
            >
              <Button
                testID="team-emp-header-sort-name"
                onPress={() => toggleSort("name")}
                style={{ flex: 2, minWidth: 100 }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.emp.col.employee")}${listView().sortField === "name" ? (listView().sortDirection === "asc" ? " ↑" : " ↓") : ""}`}
                </Text>
              </Button>
              <If when={isColVisible("workload")}>
                <Text style={{ width: 64, flexShrink: 1, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                  {tr("team.emp.col.workload")}
                </Text>
              </If>
              <If when={isColVisible("engine")}>
                <Text style={{ flex: 1, minWidth: 64, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                  {tr("team.emp.col.engine")}
                </Text>
              </If>
              <If when={isColVisible("runs")}>
                <Button onPress={() => toggleSort("runs")} style={{ width: 38, flexShrink: 0, alignItems: "flex-end" }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.emp.col.runs")}
                  </Text>
                </Button>
              </If>
              <View style={{ width: 124, flexShrink: 0 }} />
            </View>

            <If
              when={rows().length > 0}
              else={
                <TeamNoMatches
                  testID="team-emp-no-matches"
                  title={noMatchText()}
                  hasFilters={hasFilters()}
                  hasSearch={Boolean(search().trim())}
                  onReset={() => {
                    search.set("");
                    filters.set(EMP_EMPTY_FILTERS);
                  }}
                />
              }
            >
              <Each of={rows()} key={(r) => r.employee.id}>
                {(row) => {
                  const emp = (): TeamEmployeeDetail => row().employee;
                  const archived = () => isEmployeeArchived(emp());
                  const wl = () => workloadOf(allActiveRuns(), emp().id);
                  const checked = () => selectedIds().includes(emp().id);
                  const showSecondaryMeta = () =>
                    isColVisible("owner") ||
                    isColVisible("lastActive") ||
                    isColVisible("activity") ||
                    isColVisible("created");
                  return (
                    <View
                      testID={`team-employee-${emp().id}`}
                      style={{
                        minHeight: EMP_ROW_HEIGHT,
                        paddingHorizontal: SPACE["3"],
                        paddingVertical: SPACE["2"],
                        borderBottomWidth: 1,
                        borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
                        backgroundColor:
                          selectedEmployeeId() === emp().id || checked()
                            ? themeColor("surface-hover", tokens().surfaceHover)
                            : "transparent",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["2"],
                      }}
                    >
                      <Button
                        testID={`team-emp-select-${emp().id}`}
                        onPress={() => toggleSelect(emp().id)}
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

                      {/* Avatar + Name + Archived pill + Description + Display-configurable meta */}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flex: 2, minWidth: 100 }}>
                        <Image
                          src={emp().engine === "codex" ? BRAND_ASSETS.codexAvatar : BRAND_ASSETS.beatriceAvatar}
                          style={{ width: 28, height: 28, borderRadius: RADIUS.full, flexShrink: 0, opacity: archived() ? 0.5 : 1 }}
                        />
                        <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
                            <Text
                              style={{
                                fontSize: FONT["13"],
                                fontWeight: WEIGHT.semibold,
                                color: archived()
                                  ? themeColor("text-secondary", tokens().textSecondary)
                                  : themeColor("text-primary", tokens().textPrimary),
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {emp().display_name || emp().name}
                            </Text>
                            <If when={archived()}>
                              <View style={{ paddingHorizontal: SPACE["1"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }}>
                                <Text style={{ fontSize: FONT["10"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                                  {tr("team.emp.archived")}
                                </Text>
                              </View>
                            </If>
                          </View>
                          <Text
                            style={{
                              fontSize: FONT["11"],
                              color: themeColor("text-secondary", tokens().textSecondary),
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                            }}
                          >
                            {emp().description || emp().role || ""}
                          </Text>
                          <If when={showSecondaryMeta()}>
                            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"] }}>
                              <If when={isColVisible("owner") && Boolean(emp().owner_name)}>
                                <Text
                                  testID={`team-emp-col-${emp().id}-owner`}
                                  style={{ fontSize: FONT["10"], color: themeColor("text-tertiary", tokens().textTertiary) }}
                                >
                                  {emp().owner_name ?? ""}
                                </Text>
                              </If>
                              <If when={isColVisible("lastActive")}>
                                <Text
                                  testID={`team-emp-col-${emp().id}-lastActive`}
                                  style={{ fontSize: FONT["10"], color: themeColor("text-tertiary", tokens().textTertiary) }}
                                >
                                  {formatLastActiveLabel(row().lastActive)}
                                </Text>
                              </If>
                              <If when={isColVisible("activity")}>
                                <EmployeeSparkline
                                  testID={`team-emp-col-${emp().id}-activity`}
                                  runCount={row().runCount}
                                  employeeId={emp().id}
                                />
                              </If>
                              <If when={isColVisible("created")}>
                                <Text
                                  testID={`team-emp-col-${emp().id}-created`}
                                  style={{ fontSize: FONT["10"], color: themeColor("text-tertiary", tokens().textTertiary) }}
                                >
                                  {formatCreatedDate(emp().created_at)}
                                </Text>
                              </If>
                            </View>
                          </If>
                        </View>
                      </View>

                      <If when={isColVisible("workload")}>
                        <View style={{ width: 64, flexShrink: 1 }}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                            {archived()
                              ? "—"
                              : wl().state === "working"
                                ? trVars("team.emp.workload.working", { n: String(wl().running) })
                                : wl().state === "queued"
                                  ? trVars("team.emp.workload.queued", { n: String(wl().queued) })
                                  : tr("team.emp.workload.idle")}
                          </Text>
                        </View>
                      </If>

                      <If when={isColVisible("engine")}>
                        <View style={{ flex: 1, minWidth: 64, gap: SPACE["0.5"] }}>
                          <Text
                            style={{
                              fontSize: FONT.xs,
                              color: themeColor("text-secondary", tokens().textSecondary),
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                            }}
                          >
                            {`${engineDisplayLabel(emp().engine)} · ${emp().model}`}
                          </Text>
                          <If when={isColVisible("access")}>
                            <Text
                              testID={`team-emp-col-${emp().id}-access`}
                              style={{ fontSize: FONT["10"], color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}
                            >
                              {tr(`team.emp.access.${emp().access ?? "space"}`)}
                            </Text>
                          </If>
                        </View>
                      </If>

                      <If when={isColVisible("runs")}>
                        <Text style={{ width: 38, flexShrink: 0, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), textAlign: "right" }}>
                          {String(row().runCount)}
                        </Text>
                      </If>

                      <View style={{ flexDirection: "row", gap: SPACE["1"], alignItems: "center", flexShrink: 0, justifyContent: "flex-end" }}>
                        <Button
                          testID={`team-emp-manage-${emp().id}`}
                          onPress={() => void handleSelectManageEmployee(emp().id)}
                          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: SPACE["1"],
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: themeColor("border-default", tokens().borderDefault),
                          }}
                        >
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                            {tr("team.emp.manage")}
                          </Text>
                        </Button>
                        <Button
                          testID={`team-emp-chat-${emp().id}`}
                          onPress={() => void startChatWithEmployee(emp())}
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: SPACE["1"],
                            borderRadius: RADIUS.md,
                            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                          }}
                        >
                          <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                            {tr("team.chatStart")}
                          </Text>
                        </Button>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </If>
          </View>

          <If when={selectedIds().length > 0}>
            <EmployeeBatchBar
              selectedCount={() => selectedIds().length}
              restorableCount={() => restorablePicked().length}
              archivableCount={() => archivablePicked().length}
              manageable={pickedManageable}
              busy={() => batchBusy()}
              onRestore={() => void handleBatchAction("restore")}
              onArchive={() => void handleBatchAction("archive")}
              onClear={() => selectedIds.set([])}
            />
          </If>
        </View>
      </If>

      {/* Managed Employee Detail Panel */}
      <If when={managedEmployee()}>
        {(emp) => (
          <EmployeeDetailPanel
            employee={emp}
            cardStyle={props.cardStyle}
            inputStyle={props.inputStyle}
            onDirtyChange={(d) => detailDirty.set(d)}
            onRequestClose={() => {
              detailDirty.set(false);
              selectedEmployeeId.set(null);
            }}
          />
        )}
      </If>
    </View>
  );
}
