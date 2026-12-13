/**
 * Team Skills Directory & Detail View (`M6:team/SkillsPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/SkillsPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/skills/skills.ts`
 */
import { Text, View, signal } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  createSkillInSpace,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { employeeBoundSkillsById } from "../../state/teamP1Store";
import { loadRealTeamDomain, selectedSkillId, spaceEmployees, spaceSkills, teamSkillsError } from "../../state/teamStore";
import {
  loadSkillFilesAndVersions,
  restoreSkillVersionAction,
  skillFilesById,
  skillVersionsById,
} from "../../state/teamWaveCStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { bindEmployeeSkills } from "../../transport/teamP1Client";
import { deleteTeamSkill, refreshTeamSkillFromSource } from "../../transport/teamP2/orgSpaceApi";
import { TeamEmptyState, TeamLoadErrorBanner, TeamNoMatches } from "./TeamNavBits";
import { SquadAndSkillP2Controls } from "./TeamOrgP2Panels";
import {
  SKILL_COLUMNS,
  SKILL_SORTS,
  SKILL_SORT_DEFAULT_DIR,
  filterAndSortSkills,
  formatBytes,
  getSkillListView,
  isSkillUpdatable,
  saveSkillListView,
  type SkillColumnKey,
  type SkillSortField,
} from "./orgPagesModel";

const ORIGIN_OPTIONS = ["", "manual", "github", "skills_sh", "clawhub", "runtime_local", "solo"] as const;

export function TeamSkillsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  const newSkillName = signal("");
  const newSkillBody = signal("");
  const query = signal("");
  const displayOpen = signal(false);
  const selectedIds = signal<string[]>([]);
  const attachOpen = signal(false);
  const batchBusy = signal(false);

  const view = () => getSkillListView(currentSpaceId());
  const rows = () => filterAndSortSkills(spaceSkills(), query(), view());
  const isColVisible = (col: SkillColumnKey) => !view().hidden.includes(col);
  const activeSkill = () =>
    spaceSkills().find((s) => s.id === selectedSkillId()) ?? spaceSkills()[0] ?? null;
  const pickedSkills = () => {
    const set = new Set(selectedIds());
    return rows().filter((s) => set.has(s.id));
  };
  const updatablePicked = () => pickedSkills().filter(isSkillUpdatable);
  const allDeletable = () => pickedSkills().length > 0 && pickedSkills().every((s) => s.can_manage !== false);
  const attachableEmployees = () => spaceEmployees().filter((e) => e.can_manage !== false && !e.archived_at);

  function updateView(patch: Partial<ReturnType<typeof view>>): void {
    void saveSkillListView(currentSpaceId(), { ...view(), ...patch });
  }

  function toggleSort(field: SkillSortField): void {
    const cur = view();
    const nextDir = cur.sort === field ? (cur.dir === "asc" ? "desc" : "asc") : SKILL_SORT_DEFAULT_DIR[field];
    updateView({ sort: field, dir: nextDir });
  }

  function toggleColumn(col: SkillColumnKey): void {
    const cur = view().hidden;
    const next = cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col];
    updateView({ hidden: next });
  }

  function toggleSelect(id: string): void {
    selectedIds.update((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleCreateSkill(): Promise<void> {
    if (!newSkillName().trim()) return;
    await createSkillInSpace(newSkillName(), tr("team.newSkill"), newSkillBody() || `# ${newSkillName()}`);
    newSkillName.set("");
    newSkillBody.set("");
  }

  async function handleBatchAttach(employeeId: string, employeeName: string): Promise<void> {
    const ids = pickedSkills().map((s) => s.id);
    if (ids.length === 0) return;
    batchBusy.set(true);
    try {
      if (connectionMode() === "real" && credentials()) {
        const updated = await bindEmployeeSkills(credentials()!, employeeId, ids, refreshCurrentCredentials);
        employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: updated });
      } else {
        const cur = employeeBoundSkillsById()[employeeId] ?? [];
        const existing = new Set(cur.map((x) => x.id));
        const additions = pickedSkills()
          .filter((s) => !existing.has(s.id))
          .map((s) => ({ id: s.id, name: s.name, enabled: true, origin: s.origin?.type ?? "manual" }));
        employeeBoundSkillsById.set({ ...employeeBoundSkillsById(), [employeeId]: [...cur, ...additions] });
        if (additions.length > 0) {
          const addedSet = new Set(additions.map((a) => a.id));
          spaceSkills.set(
            spaceSkills().map((s) =>
              addedSet.has(s.id) ? { ...s, employee_count: (s.employee_count ?? 0) + 1 } : s,
            ),
          );
        }
      }
      attachOpen.set(false);
      showToast({ title: trVars("team.org.skills.attachedToast", { name: employeeName }), tone: "success" });
    } catch (err) {
      reportSilentError("features.team.TeamSkillsView.batchAttach", err);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    } finally {
      batchBusy.set(false);
    }
  }

  async function handleBatchUpdate(): Promise<void> {
    const targets = updatablePicked();
    if (targets.length === 0) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: trVars("team.org.skills.batchUpdateConfirm", { count: targets.length }),
      description: targets.map((s) => s.name).join(", "),
    });
    if (!ok) return;
    batchBusy.set(true);
    try {
      const results = await Promise.allSettled(
        targets.map(async (sk) => {
          if (connectionMode() === "real" && credentials()) {
            await refreshTeamSkillFromSource(credentials()!, sk.id, refreshCurrentCredentials);
          }
          return sk.id;
        }),
      );
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.filter((r) => r.status === "rejected");
      if (failed.length === 0) {
        showToast({ title: trVars("team.org.skills.updatedToast", { count: okCount }), tone: "success" });
        selectedIds.set([]);
      } else {
        const firstErr = (failed[0] as PromiseRejectedResult).reason;
        showToast({
          title: trVars("team.emp.batch.partialError", {
            ok: okCount,
            failed: failed.length,
            reason: firstErr instanceof Error ? firstErr.message : String(firstErr),
          }),
          tone: "error",
        });
      }
    } finally {
      batchBusy.set(false);
    }
  }

  async function handleBatchDelete(): Promise<void> {
    const targets = pickedSkills();
    if (!allDeletable()) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: trVars("team.org.skills.batchDeleteConfirm", { count: targets.length }),
      description: targets.map((s) => s.name).join(", "),
      destructive: true,
    });
    if (!ok) return;
    batchBusy.set(true);
    try {
      const results = await Promise.allSettled(
        targets.map(async (sk) => {
          if (connectionMode() === "real" && credentials()) {
            await deleteTeamSkill(credentials()!, sk.id, refreshCurrentCredentials);
          }
          return sk.id;
        }),
      );
      const deleted = new Set<string>();
      const failed: string[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") deleted.add(r.value);
        else failed.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
      }
      if (deleted.size > 0) {
        spaceSkills.set(spaceSkills().filter((s) => !deleted.has(s.id)));
        selectedIds.set(selectedIds().filter((id) => !deleted.has(id)));
      }
      if (failed.length > 0) {
        showToast({
          title: trVars("team.emp.batch.partialError", { ok: deleted.size, failed: failed.length, reason: failed[0] }),
          tone: "error",
        });
      } else {
        showToast({ title: `${tr("team.org.skills.batchDelete")} (${deleted.size})`, tone: "info" });
      }
    } finally {
      batchBusy.set(false);
    }
  }

  return (
    <View style={{ gap: SPACE["3"] }}>
      {/* Create bar */}
      <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-skill-name"
            value={newSkillName()}
            placeholder={tr("team.newSkillPlaceholder")}
            onChange={({ value }) => newSkillName.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-skill-body"
            value={newSkillBody()}
            placeholder={tr("team.org.skills.bodyPlaceholder")}
            onChange={({ value }) => newSkillBody.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-new-skill-submit"
          onPress={() => void handleCreateSkill()}
          style={{
            paddingHorizontal: SPACE["3.5"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.newSkill")}
          </Text>
        </Button>
      </View>

      {/* Search + Usage/Origin filters + Display */}
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"] }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Input
            testID="team-skill-search"
            value={query()}
            placeholder={tr("team.org.skills.search")}
            onChange={({ value }) => query.set(value)}
            style={props.inputStyle()}
          />
        </View>
        {(["", "used", "unused"] as const).map((u) => {
          const active = () => view().usageFilter === u;
          return (
            <Button
              testID={`team-skill-usage-${u || "all"}`}
              onPress={() => updateView({ usageFilter: u })}
              style={{
                height: 26,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.sm,
                backgroundColor: active()
                  ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                  : themeColor("surface-chip", tokens().surfaceChip),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(`team.org.skills.usage.${u || "all"}`)}
              </Text>
            </Button>
          );
        })}
        <Button
          testID="team-skill-display-btn"
          onPress={() => displayOpen.set(!displayOpen())}
          style={{
            height: 26,
            paddingHorizontal: SPACE["2.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: displayOpen()
              ? themeColor("accent-cta-bg-pure", tokens().accentBg)
              : themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
          }}
        >
          <Icon name="sliders-horizontal" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.emp.filter.display")}
          </Text>
        </Button>
      </View>

      {/* Origin chips */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
        {ORIGIN_OPTIONS.map((o) => {
          const active = () => view().originFilter === o;
          return (
            <Button
              testID={`team-skill-origin-${o || "all"}`}
              onPress={() => updateView({ originFilter: o })}
              style={{
                height: 24,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.sm,
                backgroundColor: active()
                  ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                  : themeColor("surface-chip", tokens().surfaceChip),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(`team.org.skills.origin.${o || "all"}`)}
              </Text>
            </Button>
          );
        })}
      </View>

      {/* Display popover */}
      <If when={displayOpen()}>
        <View
          testID="team-skill-display-panel"
          style={{
            padding: SPACE["3"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            gap: SPACE["2"],
            boxShadow: themeShadow("menu"),
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.emp.filter.sort")}
            </Text>
            {(SKILL_SORTS as readonly SkillSortField[]).map((f) => {
              const active = () => view().sort === f;
              return (
                <Button
                  testID={`team-skill-sort-${f}`}
                  onPress={() => toggleSort(f)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 3,
                    borderRadius: RADIUS.sm,
                    backgroundColor: active()
                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                      : themeColor("surface-chip", tokens().surfaceChip),
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      color: active()
                        ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                        : themeColor("text-primary", tokens().textPrimary),
                    }}
                  >
                    {`${tr(`team.org.skills.col.${f}`)}${active() ? (view().dir === "asc" ? " ↑" : " ↓") : ""}`}
                  </Text>
                </Button>
              );
            })}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.emp.filter.columns")}
            </Text>
            {(SKILL_COLUMNS as readonly SkillColumnKey[]).map((col) => {
              const vis = () => isColVisible(col);
              return (
                <Button
                  testID={`team-skill-col-${col}`}
                  onPress={() => toggleColumn(col)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 3,
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: vis()
                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                      : themeColor("border-default", tokens().borderDefault),
                    backgroundColor: vis()
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : "transparent",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${vis() ? "✓ " : ""}${tr(`team.org.skills.col.${col}`)}`}
                  </Text>
                </Button>
              );
            })}
          </View>
        </View>
      </If>

      {/* Skills list + detail */}
      <TeamLoadErrorBanner
        testID="team-skills-error"
        error={teamSkillsError()}
        onRetry={
          connectionMode() === "real" && credentials() && currentSpaceId()
            ? () => void loadRealTeamDomain(credentials()!, currentSpaceId(), refreshCurrentCredentials)
            : undefined
        }
      />
      <View testID="team-skills-panel" style={{ gap: SPACE["2.5"] }}>
        <If
          when={rows().length > 0}
          else={
            teamSkillsError() ? null : spaceSkills().length === 0 ? (
              <TeamEmptyState icon="book-open" title={tr("team.org.skills.empty")} compact />
            ) : (
              <TeamNoMatches
                title={tr("team.org.skills.noMatch")}
                hasSearch={Boolean(query().trim())}
                hasFilters={Boolean(view().usageFilter || view().originFilter)}
                onReset={() => {
                  query.set("");
                  updateView({ usageFilter: "", originFilter: "" });
                }}
              />
            )
          }
        >
          <Each of={rows()} key={(sk) => sk.id}>
            {(sk) => {
              const checked = () => selectedIds().includes(sk().id);
              const originType = () => sk().origin?.type ?? "manual";
              return (
                <View
                  style={{
                    ...props.cardStyle(),
                    borderColor:
                      activeSkill()?.id === sk().id || checked()
                        ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                        : themeColor("settings-theme-card-border", tokens().borderSubtle),
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["2"],
                  }}
                >
                  <Button
                    testID={`team-skill-select-${sk().id}`}
                    onPress={() => toggleSelect(sk().id)}
                    style={{
                      width: 18,
                      height: 18,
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
                      flexShrink: 0,
                    }}
                  >
                    <If when={checked()}>
                      <Icon name="check" size={11} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
                    </If>
                  </Button>
                  <Button
                    testID={`team-skill-${sk().id}`}
                    onPress={() => {
                      selectedSkillId.set(sk().id);
                      void loadSkillFilesAndVersions(
                        connectionMode(),
                        credentials(),
                        sk().id,
                        refreshCurrentCredentials,
                      );
                    }}
                    style={{ flex: 1, alignItems: "flex-start", gap: 3 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                      <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {sk().name}
                      </Text>
                      <If when={isColVisible("source")}>
                        <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {tr(`team.org.skills.origin.${originType()}`, originType())}
                          </Text>
                        </View>
                      </If>
                      <If when={isColVisible("usedBy")}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {`${tr("team.org.skills.col.usedBy")}: ${sk().employee_count ?? 0}`}
                        </Text>
                      </If>
                      <If when={isColVisible("updated") && Boolean(sk().updated_at)}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {sk().updated_at}
                        </Text>
                      </If>
                      <If when={isColVisible("createdBy") && Boolean(sk().created_by_name)}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {sk().created_by_name ?? ""}
                        </Text>
                      </If>
                      <If when={isColVisible("created") && Boolean(sk().created_at)}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {sk().created_at?.slice(0, 10) ?? ""}
                        </Text>
                      </If>
                    </View>
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {sk().description}
                    </Text>
                  </Button>
                </View>
              );
            }}
          </Each>
        </If>

        {/* Floating BatchBar */}
        <If when={selectedIds().length > 0}>
          <View
            testID="team-skill-batch-bar"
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
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {trVars("team.org.skills.selectedCount", { count: selectedIds().length })}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                <Button
                  testID="team-skill-batch-attach"
                  disabled={batchBusy() || attachableEmployees().length === 0}
                  onPress={() => attachOpen.set(!attachOpen())}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: 5, borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr("team.org.skills.batchAttach")}
                  </Text>
                </Button>
                <Button
                  testID="team-skill-batch-update"
                  disabled={batchBusy() || updatablePicked().length === 0}
                  onPress={() => void handleBatchUpdate()}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: 5, borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${tr("team.org.skills.batchUpdate")} (${updatablePicked().length})`}
                  </Text>
                </Button>
                <Button
                  testID="team-skill-batch-delete"
                  disabled={batchBusy() || !allDeletable()}
                  onPress={() => void handleBatchDelete()}
                  style={{
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: 5,
                    borderRadius: RADIUS.md,
                    borderWidth: 1,
                    borderColor: themeColor("error-border", tokens().destructive),
                    backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                    {tr("team.org.skills.batchDelete")}
                  </Text>
                </Button>
                <Button onPress={() => selectedIds.set([])} style={{ paddingHorizontal: SPACE["2"], paddingVertical: 5 }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.emp.batch.clear")}
                  </Text>
                </Button>
              </View>
            </View>

            <If when={attachOpen()}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.org.skills.attachPick")}
                </Text>
                <Each of={attachableEmployees()} key={(e) => e.id}>
                  {(emp) => (
                    <Button
                      testID={`team-skill-attach-emp-${emp().id}`}
                      onPress={() => void handleBatchAttach(emp().id, emp().display_name)}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: 4,
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                        backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {emp().display_name}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>
          </View>
        </If>

        {/* Active skill detail (always shown for default selected skill to preserve App.test.tsx:696-699) */}
        <If when={activeSkill()}>
          {(skill) => {
            const files = () => skillFilesById()[skill().id] ?? [];
            const versions = () => skillVersionsById()[skill().id] ?? [];
            return (
              <View style={{ gap: SPACE["2.5"] }}>
                <View style={props.cardStyle()}>
                  <TextView markdown={skill().content} selectable />
                </View>
                <SquadAndSkillP2Controls mode="skill" targetId={skill().id} />

                <If when={files().length > 0}>
                  <View testID="team-skill-files" style={{ ...props.cardStyle(), gap: SPACE["1.5"] }}>
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("team.skills.files")}
                    </Text>
                    <Each of={files()} key={(f) => f.path}>
                      {(f) => (
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                            <Icon name="file-text" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                              {f().path}
                            </Text>
                          </View>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                            {formatBytes(f().size)}
                          </Text>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>

                <If when={versions().length > 0}>
                  <View testID="team-skill-versions" style={{ ...props.cardStyle(), gap: SPACE["1.5"] }}>
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("team.skills.versions")}
                    </Text>
                    <Each of={versions()} key={(v) => String(v.version)}>
                      {(ver) => (
                        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] }}>
                          <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary), flex: 1 }}>
                            {`v${ver().version} · ${ver().summary} (${ver().created_at})`}
                          </Text>
                          <Button
                            testID={`team-skill-restore-v${ver().version}`}
                            onPress={() =>
                              void restoreSkillVersionAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                skillId: skill().id,
                                version: ver().version,
                                refreshToken: refreshCurrentCredentials,
                              })
                            }
                            style={{
                              paddingHorizontal: SPACE["2"],
                              paddingVertical: 3,
                              borderRadius: RADIUS.sm,
                              borderWidth: 1,
                              borderColor: themeColor("border-default", tokens().borderDefault),
                            }}
                          >
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {tr("team.skills.restore")}
                            </Text>
                          </Button>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>
              </View>
            );
          }}
        </If>
      </View>
    </View>
  );
}
