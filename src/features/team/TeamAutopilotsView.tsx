/**
 * Team Autopilots & Wakeups Directory (`M6:team/AutopilotsPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/AutopilotsPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/autopilots/autopilotData.ts`
 *   - `client/apps/desktop/src/renderer/features/team/wakeups/WorkspaceWakeups.tsx`
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  createAutopilotInSpace,
  credentials,
  openIssue,
  refreshCurrentCredentials,
  toggleAutopilotInSpace,
  triggerAutopilotInSpace,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { loadRealTeamDomain, spaceAutopilots, teamAutopilotsError } from "../../state/teamStore";
import {
  autopilotRunsById,
  cronPreviewList,
  openAutopilotDetailAction,
  replayAutopilotRunAction,
  runCronPreviewAction,
  selectedAutopilotDetailId,
  stopAutopilotRunAction,
} from "../../state/teamWaveCStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { deleteSpaceAutopilot, patchAutopilot } from "../../transport/teamClient";
import type { TeamAutopilotItem } from "../../transport/types";
import { TeamEmptyState, TeamLoadErrorBanner, TeamNoMatches } from "./TeamNavBits";
import { SpaceSettingsAndTemplateP2Controls } from "./TeamOrgP2Panels";
import { TeamWakeupsTab } from "./TeamWakeupsTab";
import {
  AUTOPILOT_HIDEABLE_COLS,
  AUTOPILOT_SCOPES,
  AUTOPILOT_SORTS,
  AUTOPILOT_SORT_DEFAULT_DIR,
  autopilotScopeCounts,
  autopilotStatusOf,
  filterAndSortAutopilots,
  getAutopilotListView,
  saveAutopilotListView,
  type AutopilotColumnKey,
  type AutopilotScope,
  type AutopilotSortField,
} from "./orgPagesModel";

function shortStamp(raw: string | null | undefined): string {
  if (!raw) return "--";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function TeamAutopilotsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  const tab = signal<"autopilots" | "wakeups">("autopilots");
  const newApName = signal("");
  const newApCron = signal("0 10 * * *");
  const displayOpen = signal(false);
  const selectedIds = signal<string[]>([]);
  const batchBusy = signal(false);
  const wakeupTotal = signal<number>(1);

  const view = () => getAutopilotListView(currentSpaceId());
  const counts = () => autopilotScopeCounts(spaceAutopilots());
  const rows = () => filterAndSortAutopilots(spaceAutopilots(), view());
  const isColVisible = (col: AutopilotColumnKey) => !view().hidden.includes(col);
  const hasFilters = () => Boolean(view().modeFilter || view().triggerFilter || view().scope !== "all");
  const activeAutopilot = () =>
    spaceAutopilots().find((a) => a.id === selectedAutopilotDetailId()) ?? null;

  const pickedRows = () => {
    const set = new Set(selectedIds());
    return rows().filter((a) => set.has(a.id));
  };
  const writablePicked = () => pickedRows().filter((a) => a.can_write !== false);

  function updateView(patch: Partial<ReturnType<typeof view>>): void {
    void saveAutopilotListView(currentSpaceId(), { ...view(), ...patch });
  }

  function toggleSort(field: AutopilotSortField): void {
    const cur = view();
    const nextDir = cur.sort === field ? (cur.dir === "asc" ? "desc" : "asc") : AUTOPILOT_SORT_DEFAULT_DIR[field];
    updateView({ sort: field, dir: nextDir });
  }

  function toggleColumn(col: AutopilotColumnKey): void {
    const cur = view().hidden;
    const next = cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col];
    updateView({ hidden: next });
  }

  function toggleSelect(id: string): void {
    selectedIds.update((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleCreateAutopilot(): Promise<void> {
    if (!newApName().trim()) return;
    await createAutopilotInSpace(newApName(), newApCron());
    newApName.set("");
  }

  async function handleDeleteSingle(ap: TeamAutopilotItem): Promise<void> {
    if (ap.can_write === false) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.org.ap.deleteConfirm"),
      description: ap.name,
      destructive: true,
    });
    if (!ok) return;
    try {
      if (connectionMode() === "real" && credentials()) {
        await deleteSpaceAutopilot(credentials()!, ap.id, refreshCurrentCredentials);
      }
      spaceAutopilots.set(spaceAutopilots().filter((x) => x.id !== ap.id));
      selectedIds.set(selectedIds().filter((x) => x !== ap.id));
      if (selectedAutopilotDetailId() === ap.id) selectedAutopilotDetailId.set(null);
      showToast({ title: `${tr("team.org.ap.batchDelete")}: ${ap.name}`, tone: "info" });
    } catch (err) {
      reportSilentError("features.team.TeamAutopilotsView.delete", err);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  async function handleBatchStatus(status: "active" | "paused"): Promise<void> {
    const targets = writablePicked().filter((a) => autopilotStatusOf(a) !== status);
    if (targets.length === 0) return;
    batchBusy.set(true);
    try {
      const results = await Promise.allSettled(
        targets.map(async (ap) => {
          if (connectionMode() === "real" && credentials()) {
            await patchAutopilot(credentials()!, ap.id, { status }, refreshCurrentCredentials);
          }
          return ap.id;
        }),
      );
      const okIds = new Set<string>();
      const failedReasons: string[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") okIds.add(r.value);
        else failedReasons.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
      }
      if (okIds.size > 0) {
        spaceAutopilots.set(
          spaceAutopilots().map((a) => (okIds.has(a.id) ? { ...a, status, enabled: status === "active" } : a)),
        );
      }
      if (failedReasons.length > 0) {
        showToast({
          title: trVars("team.emp.batch.partialError", {
            ok: okIds.size,
            failed: failedReasons.length,
            reason: failedReasons[0],
          }),
          tone: "error",
        });
      } else {
        showToast({
          title: status === "active" ? tr("team.org.ap.batchResume") : tr("team.org.ap.batchPause"),
          tone: "success",
        });
        selectedIds.set([]);
      }
    } finally {
      batchBusy.set(false);
    }
  }

  async function handleBatchDelete(): Promise<void> {
    const targets = writablePicked();
    if (targets.length === 0) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.org.ap.deleteConfirm"),
      description: targets.map((a) => a.name).join(", "),
      destructive: true,
    });
    if (!ok) return;
    batchBusy.set(true);
    try {
      const results = await Promise.allSettled(
        targets.map(async (ap) => {
          if (connectionMode() === "real" && credentials()) {
            await deleteSpaceAutopilot(credentials()!, ap.id, refreshCurrentCredentials);
          }
          return ap.id;
        }),
      );
      const deleted = new Set<string>();
      const failed: string[] = [];
      for (const r of results) {
        if (r.status === "fulfilled") deleted.add(r.value);
        else failed.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
      }
      if (deleted.size > 0) {
        spaceAutopilots.set(spaceAutopilots().filter((a) => !deleted.has(a.id)));
        selectedIds.set(selectedIds().filter((id) => !deleted.has(id)));
      }
      if (failed.length > 0) {
        showToast({
          title: trVars("team.emp.batch.partialError", { ok: deleted.size, failed: failed.length, reason: failed[0] }),
          tone: "error",
        });
      } else {
        showToast({ title: `${tr("team.org.ap.batchDelete")} (${deleted.size})`, tone: "info" });
      }
    } finally {
      batchBusy.set(false);
    }
  }

  function openLastRun(ap: TeamAutopilotItem): void {
    if (ap.last_run_issue_id) {
      activeTeamNav.set("issues");
      void openIssue(ap.last_run_issue_id);
      return;
    }
    void openAutopilotDetailAction(connectionMode(), credentials(), ap.id, refreshCurrentCredentials);
  }

  return (
    <View style={{ gap: SPACE["3"] }}>
      {/* Header tabs: Autopilots | Wakeups */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
        <View
          style={{
            flexDirection: "row",
            padding: 2,
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("segmented-track", tokens().surfaceElevated),
            gap: 2,
          }}
        >
          {(["autopilots", "wakeups"] as const).map((t) => {
            const active = () => tab() === t;
            return (
              <Button
                testID={`team-ap-tab-${t}`}
                onPress={() => tab.set(t)}
                style={{
                  height: 26,
                  paddingHorizontal: SPACE["3"],
                  borderRadius: RADIUS.md,
                  borderWidth: active() ? 1 : 0,
                  borderColor: themeColor("segmented-selected-border", tokens().borderDefault),
                  backgroundColor: active()
                    ? themeColor("segmented-selected-bg", tokens().surfaceCard)
                    : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["13"],
                    fontWeight: active() ? WEIGHT.semibold : WEIGHT.normal,
                    color: active()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("segmented-option-fg", tokens().textSecondary),
                  }}
                >
                  {t === "autopilots"
                    ? `${tr("team.org.ap.tabAutopilots")} (${counts().all})`
                    : `${tr("team.org.ap.tabWakeups")} (${wakeupTotal()})`}
                </Text>
              </Button>
            );
          })}
        </View>

        <If when={tab() === "autopilots"}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
            {(AUTOPILOT_SCOPES as readonly AutopilotScope[]).map((sc) => {
              const active = () => view().scope === sc;
              return (
                <Button
                  testID={`team-ap-scope-${sc}`}
                  onPress={() => updateView({ scope: sc })}
                  style={{
                    height: 26,
                    paddingHorizontal: SPACE["2.5"],
                    borderRadius: RADIUS.md,
                    borderWidth: 1,
                    borderColor: active()
                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                      : themeColor("border-default", tokens().borderDefault),
                    backgroundColor: active()
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : themeColor("surface-elevated", tokens().surfaceElevated),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, fontWeight: active() ? WEIGHT.semibold : WEIGHT.normal, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${tr(`team.org.ap.scope.${sc}`)} ${counts()[sc]}`}
                  </Text>
                </Button>
              );
            })}
            <Button
              testID="team-ap-display-btn"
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
        </If>
      </View>

      {/* Autopilots tab */}
      <If when={tab() === "autopilots"}>
        <View style={{ gap: SPACE["2.5"] }}>
          {/* Quick filter bar (Mode + Trigger) */}
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
            {(["", "create_issue", "run_only"] as const).map((m) => {
              const active = () => view().modeFilter === m;
              const label = m === "" ? tr("team.org.ap.mode.all") : tr(`team.org.ap.mode.${m}`);
              return (
                <Button
                  testID={`team-ap-mode-${m || "all"}`}
                  onPress={() => updateView({ modeFilter: m })}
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
                    {label}
                  </Text>
                </Button>
              );
            })}
            {(["", "schedule", "webhook"] as const).map((tk) => {
              const active = () => view().triggerFilter === tk;
              const label = tk === "" ? tr("team.org.ap.trigger.all") : tr(`team.org.ap.trigger.${tk}`);
              return (
                <Button
                  testID={`team-ap-trigger-${tk || "all"}`}
                  onPress={() => updateView({ triggerFilter: tk })}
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
                    {label}
                  </Text>
                </Button>
              );
            })}
          </View>

          {/* Display popover */}
          <If when={displayOpen()}>
            <View
              testID="team-ap-display-panel"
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
                {(AUTOPILOT_SORTS as readonly AutopilotSortField[]).map((f) => {
                  const active = () => view().sort === f;
                  return (
                    <Button
                      testID={`team-ap-sort-${f}`}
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
                        {`${tr(`team.org.ap.col.${f}`)}${active() ? (view().dir === "asc" ? " ↑" : " ↓") : ""}`}
                      </Text>
                    </Button>
                  );
                })}
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.emp.filter.columns")}
                </Text>
                {(AUTOPILOT_HIDEABLE_COLS as readonly AutopilotColumnKey[]).map((col) => {
                  const vis = () => isColVisible(col);
                  return (
                    <Button
                      testID={`team-ap-col-${col}`}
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
                        {`${vis() ? "✓ " : ""}${tr(`team.org.ap.col.${col}`)}`}
                      </Text>
                    </Button>
                  );
                })}
              </View>
            </View>
          </If>

          {/* Inline Create + Cron Preview */}
          <View style={{ gap: SPACE["2"] }}>
            <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Input
                  testID="team-new-autopilot-name"
                  value={newApName()}
                  placeholder={tr("team.newAutopilotPlaceholder")}
                  onChange={({ value }) => newApName.set(value)}
                  style={props.inputStyle()}
                />
              </View>
              <View style={{ width: 136 }}>
                <Input
                  testID="team-new-autopilot-cron"
                  value={newApCron()}
                  placeholder="0 10 * * *"
                  onChange={({ value }) => newApCron.set(value)}
                  style={props.inputStyle()}
                />
              </View>
              <Button
                testID="team-cron-preview-btn"
                onPress={() => {
                  const sp = currentSpaceId();
                  if (!sp) return;
                  void runCronPreviewAction({
                    mode: connectionMode(),
                    creds: credentials(),
                    spaceId: sp,
                    cron: newApCron(),
                    refreshToken: refreshCurrentCredentials,
                  });
                }}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                }}
              >
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.cronPreview")}
                </Text>
              </Button>
              <Button
                testID="team-new-autopilot-submit"
                onPress={() => void handleCreateAutopilot()}
                style={{
                  paddingHorizontal: SPACE["3.5"],
                  paddingVertical: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("team.newAutopilot")}
                </Text>
              </Button>
            </View>

            <If when={cronPreviewList().length > 0}>
              <View
                testID="team-cron-preview-box"
                style={{
                  padding: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  gap: 3,
                }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("info-700", tokens().info) }}>
                  {tr("team.cronPreviewNext")}
                </Text>
                <Each of={cronPreviewList()} key={(ts) => ts}>
                  {(ts) => (
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {`• ${ts()}`}
                    </Text>
                  )}
                </Each>
              </View>
            </If>
          </View>

          {/* Autopilots list */}
          <TeamLoadErrorBanner
            testID="team-autopilots-error"
            error={teamAutopilotsError()}
            onRetry={
              connectionMode() === "real" && credentials() && currentSpaceId()
                ? () => void loadRealTeamDomain(credentials()!, currentSpaceId(), refreshCurrentCredentials)
                : undefined
            }
          />
          <View testID="team-autopilots-list" style={{ gap: SPACE["2"] }}>
            <If
              when={rows().length > 0}
              else={
                teamAutopilotsError() ? null : spaceAutopilots().length === 0 ? (
                  <TeamEmptyState icon="zap" title={tr("team.org.ap.empty")} compact />
                ) : (
                  <TeamNoMatches
                    title={tr("team.org.ap.noMatch")}
                    hasFilters={hasFilters()}
                    onReset={() => updateView({ scope: "all", modeFilter: "", triggerFilter: "" })}
                  />
                )
              }
            >
              <Each of={rows()} key={(ap) => ap.id}>
                {(ap) => {
                  const checked = () => selectedIds().includes(ap().id);
                  const isFailed = () => ap().last_run_status === "failed";
                  const isActiveRun = () => Boolean(ap().last_run_active);
                  const dotColor = () =>
                    isActiveRun()
                      ? themeColor("info-700", tokens().info)
                      : isFailed()
                        ? themeColor("error-fg", tokens().destructive)
                        : ap().last_run_status === "succeeded" || ap().last_run_status === "completed"
                          ? themeColor("card-status-done", tokens().success)
                          : themeColor("text-tertiary", tokens().textTertiary);
                  return (
                    <View
                      testID={`team-autopilot-${ap().id}`}
                      style={{
                        ...props.cardStyle(),
                        borderColor:
                          selectedAutopilotDetailId() === ap().id || checked()
                            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                            : themeColor("settings-theme-card-border", tokens().borderSubtle),
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: SPACE["2"],
                      }}
                    >
                      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: SPACE["2"], minWidth: 0 }}>
                        <Button
                          testID={`team-ap-select-${ap().id}`}
                          onPress={() => toggleSelect(ap().id)}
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
                        <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {ap().name}
                            </Text>
                            <If when={isColVisible("mode")}>
                              <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                                  {tr(`team.org.ap.mode.${ap().execution_mode ?? "create_issue"}`)}
                                </Text>
                              </View>
                            </If>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"] }}>
                            <If when={isColVisible("trigger")}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                {`cron: ${ap().schedule}`}
                              </Text>
                            </If>
                            <If when={isColVisible("assignee")}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                {ap().employee_name}
                              </Text>
                            </If>
                            <If when={isColVisible("lastRun")}>
                              <Button
                                testID={`team-ap-lastrun-${ap().id}`}
                                onPress={() => openLastRun(ap())}
                                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                              >
                                <View style={{ width: 7, height: 7, borderRadius: RADIUS.full, backgroundColor: dotColor() }} />
                                <Text
                                  style={{
                                    fontSize: FONT.xs,
                                    color: isFailed()
                                      ? themeColor("error-fg", tokens().destructive)
                                      : themeColor("text-secondary", tokens().textSecondary),
                                  }}
                                >
                                  {`${ap().last_run_status}${ap().last_run_at ? ` · ${shortStamp(ap().last_run_at)}` : ""}`}
                                </Text>
                              </Button>
                            </If>
                            <If when={isColVisible("nextRun") && Boolean(ap().next_run_at)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                {`${tr("team.org.ap.col.nextRun")}: ${shortStamp(ap().next_run_at)}`}
                              </Text>
                            </If>
                            <If when={isColVisible("creator") && Boolean(ap().creator_name)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                {ap().creator_name ?? ""}
                              </Text>
                            </If>
                            <If when={isColVisible("created") && Boolean(ap().created_at)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                {shortStamp(ap().created_at)}
                              </Text>
                            </If>
                          </View>
                        </View>
                      </View>

                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexShrink: 0 }}>
                        <Button
                          testID={`team-autopilot-detail-btn-${ap().id}`}
                          onPress={() =>
                            void openAutopilotDetailAction(
                              connectionMode(),
                              credentials(),
                              ap().id,
                              refreshCurrentCredentials,
                            )
                          }
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: 5,
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: themeColor("border-default", tokens().borderDefault),
                          }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {tr("team.runs")}
                          </Text>
                        </Button>
                        <Button
                          testID={`team-autopilot-run-${ap().id}`}
                          onPress={() => void triggerAutopilotInSpace(ap().id)}
                          style={{
                            paddingHorizontal: SPACE["2.5"],
                            paddingVertical: 5,
                            borderRadius: RADIUS.md,
                            backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <Icon name="play" size={11} color={themeColor("text-primary", tokens().textPrimary)} />
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {tr("team.org.ap.triggerNow")}
                          </Text>
                        </Button>
                        <AppSwitch
                          testID={`autopilot-switch-${ap().id}`}
                          accessibilityLabel={ap().name}
                          checked={autopilotStatusOf(ap()) === "active"}
                          onChange={(checkedVal) => void toggleAutopilotInSpace(ap().id, checkedVal)}
                        />
                        <If when={ap().can_write !== false}>
                          <Button
                            testID={`team-autopilot-delete-${ap().id}`}
                            onPress={() => void handleDeleteSingle(ap())}
                            style={{ padding: 5, borderRadius: RADIUS.sm }}
                          >
                            <Icon name="trash-2" size={13} color={themeColor("error-fg", tokens().destructive)} />
                          </Button>
                        </If>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </If>
          </View>

          {/* Floating BatchBar */}
          <If when={selectedIds().length > 0}>
            <View
              testID="team-ap-batch-bar"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["2"],
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                gap: SPACE["2"],
                boxShadow: themeShadow("menu"),
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {trVars("team.org.ap.selectedCount", { count: selectedIds().length })}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                <Button
                  testID="team-ap-batch-pause"
                  disabled={batchBusy() || writablePicked().length === 0}
                  onPress={() => void handleBatchStatus("paused")}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: 5, borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr("team.org.ap.batchPause")}
                  </Text>
                </Button>
                <Button
                  testID="team-ap-batch-resume"
                  disabled={batchBusy() || writablePicked().length === 0}
                  onPress={() => void handleBatchStatus("active")}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: 5, borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr("team.org.ap.batchResume")}
                  </Text>
                </Button>
                <Button
                  testID="team-ap-batch-delete"
                  disabled={batchBusy() || writablePicked().length === 0}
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
                    {tr("team.org.ap.batchDelete")}
                  </Text>
                </Button>
                <Button
                  onPress={() => selectedIds.set([])}
                  style={{ paddingHorizontal: SPACE["2"], paddingVertical: 5 }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.emp.batch.clear")}
                  </Text>
                </Button>
              </View>
            </View>
          </If>

          {/* Detail drawer preserving team-ap-stop-* and team-ap-replay-* */}
          <If when={activeAutopilot()}>
            {(ap) => {
              const runs = () => autopilotRunsById()[ap().id] ?? [];
              return (
                <View testID="team-autopilot-detail-panel" style={{ ...props.cardStyle(), gap: SPACE["2"] }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`${ap().name} · ${tr("team.runs")} (${runs().length})`}
                    </Text>
                    <Button
                      onPress={() => selectedAutopilotDetailId.set(null)}
                      style={{ padding: 4, borderRadius: RADIUS.sm }}
                    >
                      <Icon name="x" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                    </Button>
                  </View>
                  <Each of={runs()} key={(r) => r.id}>
                    {(run) => (
                      <View
                        style={{
                          padding: SPACE["2"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                          flexDirection: "row",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: SPACE["2"],
                        }}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {`${run().id} · ${run().status} · ${run().started_at}`}
                          </Text>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {run().summary}
                          </Text>
                        </View>
                        <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
                          <If when={run().status === "running"}>
                            <Button
                              testID={`team-ap-stop-${run().id}`}
                              onPress={() =>
                                void stopAutopilotRunAction({
                                  mode: connectionMode(),
                                  creds: credentials(),
                                  autopilotId: ap().id,
                                  runId: run().id,
                                  refreshToken: refreshCurrentCredentials,
                                })
                              }
                              style={{
                                paddingHorizontal: 7,
                                paddingVertical: 3,
                                borderRadius: RADIUS.sm,
                                borderWidth: 1,
                                borderColor: themeColor("error-border", tokens().destructive),
                              }}
                            >
                              <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                                {tr("solo.stop")}
                              </Text>
                            </Button>
                          </If>
                          <Button
                            testID={`team-ap-replay-${run().id}`}
                            onPress={() =>
                              void replayAutopilotRunAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                autopilotId: ap().id,
                                runId: run().id,
                                refreshToken: refreshCurrentCredentials,
                              })
                            }
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 3,
                              borderRadius: RADIUS.sm,
                              borderWidth: 1,
                              borderColor: themeColor("border-default", tokens().borderDefault),
                            }}
                          >
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {tr("team.replay")}
                            </Text>
                          </Button>
                        </View>
                      </View>
                    )}
                  </Each>
                  <SpaceSettingsAndTemplateP2Controls mode="autopilot" targetId={ap().id} />
                </View>
              );
            }}
          </If>
        </View>
      </If>

      {/* Wakeups inventory tab */}
      <If when={tab() === "wakeups"}>
        <TeamWakeupsTab
          cardStyle={props.cardStyle}
          inputStyle={props.inputStyle}
          onTotalChange={(n) => wakeupTotal.set(n)}
        />
      </If>
    </View>
  );
}

