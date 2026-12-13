/**
 * Team Digital Employee Detail Panel (`M6:team/EmployeeDetailPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/EmployeeDetailPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/employees/EmployeeTabs.tsx`
 *
 * AWB Hide List / ADR-0039 red line:
 *   - `integrations` (IM channels/bots) is strictly excluded from `capabilities` sub-views.
 */
import { Image, Text, View, cleanup, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { MarkdownRenderer } from "../../components/chat/MarkdownRenderer";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeTeamNav,
  archiveEmployeeInSpace,
  copyEmployeeInSpace,
  openIssue,
  patchEmployeeInSpace,
  restoreEmployeeInSpace,
  startChatWithEmployee,
} from "../../state/appStore";
import { selectedEmployeeId } from "../../state/teamSpaceSettingsStore";
import { runsByIssue, spaceActiveRuns, spaceIssues } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine, TeamEmployeeDetail } from "../../transport/types";
import { EmployeeWorkspaceAndSkillsPanel } from "./EmployeeP1AndUsageErrorsPanels";
import { EmployeeEnvEditor, EmployeeSettingsSubtabs } from "./EmployeeSettingsSubtabs";
import { EmployeeOrgP2Actions } from "./TeamOrgP2Panels";
import {
  EMP_NAME_MAX,
  concurrencyValid,
  employeeSectionOf,
  employeeSectionViews,
  employeeVisibleSections,
  engineDisplayLabel,
  identityTooLong,
  isEmployeeArchived,
  workloadOf,
  type EmployeeDetailSection,
  type EmployeeDetailTab,
} from "./employeesChatModel";

export function EmployeeDetailPanel(props: {
  employee: () => TeamEmployeeDetail;
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
  onDirtyChange?: (dirty: boolean) => void;
  onRequestClose?: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const activeTab = signal<EmployeeDetailTab>("overview");
  const workScope = signal<"assigned" | "created">("assigned");

  const instructionsDraft = signal("");
  const instructionsSaving = signal(false);
  const instructionsSaved = signal(false);
  let savedTimer: ReturnType<typeof setTimeout> | undefined;

  const nameDraft = signal("");
  const descDraft = signal("");
  const engineDraft = signal<AgentEngine>("claude-code");
  const modelDraft = signal("");
  const effortDraft = signal("medium");
  const maxConcurrentDraft = signal("6");
  const generalSaving = signal(false);
  const generalError = signal<string | null>(null);
  const generalSaved = signal(false);

  let prevEmpId = "";
  effect(() => {
    const emp = props.employee();
    if (emp.id === prevEmpId) return;
    prevEmpId = emp.id;
    activeTab.set("overview");
    instructionsDraft.set(emp.instructions ?? "");
    nameDraft.set(emp.display_name || emp.name);
    descDraft.set(emp.description ?? "");
    engineDraft.set(emp.engine);
    modelDraft.set(emp.model);
    effortDraft.set(emp.effort ?? "medium");
    maxConcurrentDraft.set(String(emp.max_concurrent ?? 6));
    generalError.set(null);
    instructionsSaved.set(false);
    generalSaved.set(false);
  });

  cleanup(() => {
    if (savedTimer) clearTimeout(savedTimer);
    props.onDirtyChange?.(false);
  });

  const canManage = () => props.employee().can_manage !== false;
  const archived = () => isEmployeeArchived(props.employee());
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
  const workload = () => workloadOf(allActiveRuns(), props.employee().id);

  const instructionsDirty = () =>
    canManage() && instructionsDraft() !== (props.employee().instructions ?? "");
  const generalDirty = () => {
    const emp = props.employee();
    return (
      canManage() &&
      (nameDraft() !== (emp.display_name || emp.name) ||
        descDraft() !== (emp.description ?? "") ||
        engineDraft() !== emp.engine ||
        modelDraft() !== emp.model ||
        effortDraft() !== (emp.effort ?? "medium") ||
        maxConcurrentDraft() !== String(emp.max_concurrent ?? 6))
    );
  };
  const isDirty = () =>
    (activeTab() === "instructions" && instructionsDirty()) ||
    (activeTab() === "general" && generalDirty());

  effect(() => {
    props.onDirtyChange?.(isDirty());
  });

  const currentSection = (): EmployeeDetailSection => employeeSectionOf(activeTab());
  const sections = () => employeeVisibleSections(canManage());
  const subViews = () => employeeSectionViews(currentSection(), canManage());

  function resetDraftsToEmployee(): void {
    const emp = props.employee();
    instructionsDraft.set(emp.instructions ?? "");
    nameDraft.set(emp.display_name || emp.name);
    descDraft.set(emp.description ?? "");
    engineDraft.set(emp.engine);
    modelDraft.set(emp.model);
    effortDraft.set(emp.effort ?? "medium");
    maxConcurrentDraft.set(String(emp.max_concurrent ?? 6));
  }

  async function confirmDiscardIfDirty(): Promise<boolean> {
    if (!isDirty()) return true;
    const discard = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.emp.detail.unsavedTitle"),
      description: tr("team.emp.detail.unsavedBody"),
      confirmLabel: tr("team.emp.detail.unsavedDiscard"),
      destructive: true,
    });
    if (!discard) return false;
    resetDraftsToEmployee();
    return true;
  }

  async function switchTab(next: EmployeeDetailTab): Promise<void> {
    if (next === activeTab()) return;
    if (!(await confirmDiscardIfDirty())) return;
    activeTab.set(next);
  }

  async function handleClose(): Promise<void> {
    if (!(await confirmDiscardIfDirty())) return;
    if (props.onRequestClose) props.onRequestClose();
    else selectedEmployeeId.set(null);
  }

  function flashSaved(target: typeof instructionsSaved): void {
    target.set(true);
    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = setTimeout(() => target.set(false), 2000);
  }

  async function saveInstructions(): Promise<void> {
    if (!canManage() || instructionsSaving()) return;
    instructionsSaving.set(true);
    const res = await patchEmployeeInSpace(props.employee().id, {
      instructions: instructionsDraft(),
    });
    instructionsSaving.set(false);
    if (res.ok) {
      instructionsDraft.set(res.employee.instructions ?? "");
      flashSaved(instructionsSaved);
    } else {
      showToast({ title: tr("team.detail.saveFailed"), description: res.error, tone: "error" });
    }
  }

  async function saveGeneral(): Promise<void> {
    if (!canManage() || generalSaving()) return;
    generalError.set(null);
    const parsedConc = Number(maxConcurrentDraft().trim());
    if (!nameDraft().trim()) {
      generalError.set(tr("team.emp.namePlaceholder"));
      return;
    }
    if (identityTooLong({ name: nameDraft(), description: descDraft() })) {
      generalError.set(
        nameDraft().length > EMP_NAME_MAX
          ? tr("team.emp.detail.nameTooLong")
          : tr("team.emp.detail.descTooLong"),
      );
      return;
    }
    if (!concurrencyValid(parsedConc)) {
      generalError.set(tr("team.emp.detail.concurrencyRange"));
      return;
    }
    generalSaving.set(true);
    const res = await patchEmployeeInSpace(props.employee().id, {
      name: nameDraft(),
      description: descDraft(),
      engine: engineDraft(),
      model: modelDraft(),
      effort: effortDraft(),
      max_concurrent: parsedConc,
    });
    generalSaving.set(false);
    if (res.ok) flashSaved(generalSaved);
    else generalError.set(res.error);
  }

  const workIssues = () => {
    const empId = props.employee().id;
    return spaceIssues().filter((it) =>
      workScope() === "assigned"
        ? it.assignee_type === "employee" && it.assignee_id === empId
        : it.creator_type === "employee" && it.creator_id === empId,
    );
  };

  return (
    <View testID="team-emp-detail-panel" style={{ ...props.cardStyle(), gap: SPACE["3"] }}>
      {/* Header: Avatar + Name + WorkloadBadge + Description + Action Cluster */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: SPACE["3"], flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE["3"], flex: 1, minWidth: 220 }}>
          <Image
            src={props.employee().engine === "codex" ? BRAND_ASSETS.codexAvatar : BRAND_ASSETS.beatriceAvatar}
            style={{ width: 40, height: 40, borderRadius: RADIUS.full, opacity: archived() ? 0.55 : 1 }}
          />
          <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
              <Text
                style={{
                  fontSize: FONT.lg,
                  fontWeight: WEIGHT.semibold,
                  color: themeColor("settings-section-title", tokens().textPrimary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {props.employee().display_name || props.employee().name}
              </Text>
              <If
                when={archived()}
                else={
                  <View
                    testID="team-emp-detail-workload"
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
                    <View
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: RADIUS.full,
                        backgroundColor:
                          workload().state === "working"
                            ? themeColor("card-status-done", tokens().success)
                            : workload().state === "queued"
                              ? themeColor("card-status-awaiting", tokens().warning)
                              : themeColor("text-tertiary", tokens().textTertiary),
                      }}
                    />
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {workload().state === "working"
                        ? trVars("team.emp.workload.runningOf", {
                            n: String(workload().running),
                            max: String(props.employee().max_concurrent ?? 6),
                          })
                        : workload().state === "queued"
                          ? trVars("team.emp.workload.queued", { n: String(workload().queued) })
                          : tr("team.emp.workload.idle")}
                    </Text>
                  </View>
                }
              >
                <View style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceElevated) }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.emp.archived")}
                  </Text>
                </View>
              </If>
            </View>
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {props.employee().description || props.employee().role || tr("team.emp.detail.noDescription")}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: SPACE["1.5"], alignItems: "center", flexWrap: "wrap" }}>
          <If when={!archived()}>
            <Button
              testID="team-emp-detail-chat-btn"
              onPress={() => void startChatWithEmployee(props.employee())}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Icon name="message-square" size={12} color={themeColor("text-primary", tokens().textPrimary)} />
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.chatStart")}
              </Text>
            </Button>
          </If>
          <Button
            testID="team-emp-copy-btn"
            onPress={() => {
              void copyEmployeeInSpace(props.employee().id);
              showToast({ title: tr("team.emp.copied"), tone: "info" });
            }}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.emp.copy")}
            </Text>
          </Button>
          <If
            when={archived()}
            else={
              <If when={!props.employee().system_key && canManage()}>
                <Button
                  testID="team-emp-archive-btn"
                  onPress={() => void archiveEmployeeInSpace(props.employee().id)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.md,
                    borderWidth: 1,
                    borderColor: themeColor("card-status-awaiting", tokens().warning),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("card-status-awaiting", tokens().warning) }}>
                    {tr("team.emp.archive")}
                  </Text>
                </Button>
              </If>
            }
          >
            <Button
              testID="team-emp-restore-btn"
              onPress={() => void restoreEmployeeInSpace(props.employee().id)}
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("card-status-done", tokens().success),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("card-status-done", tokens().success) }}>
                {tr("team.emp.restore")}
              </Text>
            </Button>
          </If>
          <Button
            testID="team-emp-detail-close-btn"
            onPress={() => void handleClose()}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md }}
          >
            <Icon name="x" size={14} color={themeColor("text-tertiary", tokens().textTertiary)} />
          </Button>
        </View>
      </View>

      {/* Archived Banner */}
      <If when={archived()}>
        <View
          testID="team-emp-archived-banner"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["2"],
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
            backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flex: 1, minWidth: 0 }}>
            <Icon name="archive" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), flex: 1 }}>
              {tr("team.emp.detail.archivedBanner")}
            </Text>
          </View>
          <If when={canManage()}>
            <Button
              testID="team-emp-banner-restore-btn"
              onPress={() => void restoreEmployeeInSpace(props.employee().id)}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.emp.restore")}
              </Text>
            </Button>
          </If>
        </View>
      </If>

      {/* Top Section Tabs */}
      <View
        testID="team-emp-section-tabs"
        style={{
          flexDirection: "row",
          gap: SPACE["1"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
        }}
      >
        <Each of={sections()} key={(s) => s}>
          {(sec) => {
            const active = () => currentSection() === sec();
            return (
              <Button
                testID={`team-emp-sec-${sec()}`}
                onPress={() => {
                  const firstView = employeeSectionViews(sec(), canManage())[0];
                  if (firstView) void switchTab(firstView);
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["2"],
                  borderBottomWidth: 2,
                  borderColor: active()
                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                    : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["13"],
                    fontWeight: active() ? WEIGHT.semibold : WEIGHT.normal,
                    color: active()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {tr(`team.emp.tab.${sec()}`)}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>

      {/* Sub-view nav (strictly NO integrations!) */}
      <If when={subViews().length > 1}>
        <View testID="team-emp-sub-tabs" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
          <Each of={subViews()} key={(sub) => sub}>
            {(sub) => {
              const active = () => activeTab() === sub();
              return (
                <Button
                  testID={`team-emp-sub-${sub()}`}
                  onPress={() => void switchTab(sub())}
                  hoverStyle={{ backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover) }}
                  style={{
                    height: 30,
                    paddingHorizontal: SPACE["2.5"],
                    borderRadius: RADIUS.md,
                    backgroundColor: active()
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : "transparent",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["13"],
                      fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                      color: active()
                        ? themeColor("text-primary", tokens().textPrimary)
                        : themeColor("text-secondary", tokens().textSecondary),
                    }}
                  >
                    {tr(`team.emp.sub.${sub()}`)}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>

      {/* OVERVIEW */}
      <If when={activeTab() === "overview"}>
        <View testID="team-emp-view-overview" style={{ gap: SPACE["3"] }}>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: SPACE["3"],
              padding: SPACE["3"],
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            }}
          >
            <View style={{ gap: SPACE["0.5"], minWidth: 120 }}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.emp.detail.owner")}
              </Text>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {props.employee().owner_name ?? "—"}
              </Text>
            </View>
            <View style={{ gap: SPACE["0.5"], minWidth: 150 }}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.emp.col.engine")}
              </Text>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {`${engineDisplayLabel(props.employee().engine)} · ${props.employee().model}`}
              </Text>
            </View>
            <View style={{ gap: SPACE["0.5"], minWidth: 100 }}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.emp.col.access")}
              </Text>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(`team.emp.access.${props.employee().access ?? "space"}`)}
              </Text>
            </View>
            <If when={props.employee().number !== undefined}>
              <View style={{ gap: SPACE["0.5"], minWidth: 80 }}>
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {tr("team.emp.detail.number")}
                </Text>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`#${props.employee().number}`}
                </Text>
              </View>
            </If>
          </View>

          <If when={(props.employee().starters?.length ?? 0) > 0}>
            <View
              style={{
                padding: SPACE["3"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
                gap: SPACE["2"],
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.emp.detail.starters")}
              </Text>
              <Each of={props.employee().starters ?? []} key={(s) => s.label}>
                {(st) => (
                  <View style={{ gap: SPACE["0.5"] }}>
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {st().label}
                    </Text>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {st().prompt}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={canManage()}>
            <EmployeeEnvEditor employeeId={() => props.employee().id} inputStyle={props.inputStyle} />
          </If>
          <EmployeeWorkspaceAndSkillsPanel employeeId={props.employee().id} />
          <EmployeeOrgP2Actions employeeId={props.employee().id} />
        </View>
      </If>

      {/* WORK */}
      <If when={activeTab() === "work"}>
        <View testID="team-emp-view-work" style={{ gap: SPACE["2.5"] }}>
          <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
            {(["assigned", "created"] as const).map((sc) => (
              <Button
                testID={`team-emp-work-scope-${sc}`}
                onPress={() => workScope.set(sc)}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  backgroundColor:
                    workScope() === sc
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : themeColor("surface-elevated", tokens().surfaceElevated),
                }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: workScope() === sc ? WEIGHT.semibold : WEIGHT.normal, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {sc === "assigned" ? tr("team.emp.detail.workAssigned") : tr("team.emp.detail.workCreated")}
                </Text>
              </Button>
            ))}
          </View>
          <If
            when={workIssues().length > 0}
            else={
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary), paddingVertical: SPACE["3"] }}>
                {workScope() === "assigned"
                  ? tr("team.emp.detail.workEmptyAssigned")
                  : tr("team.emp.detail.workEmptyCreated")}
              </Text>
            }
          >
            <View style={{ gap: SPACE["1.5"] }}>
              <Each of={workIssues()} key={(it) => it.id}>
                {(it) => (
                  <Button
                    testID={`team-emp-work-issue-${it().id}`}
                    onPress={() => {
                      void openIssue(it().id);
                      activeTeamNav.set("issues");
                    }}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: SPACE["2"],
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["2"],
                      borderRadius: RADIUS.md,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), flex: 1, numberOfLines: 1, textOverflow: "ellipsis" }}>
                      {`${it().identifier} · ${it().title}`}
                    </Text>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {it().status_name}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>

      {/* CAPABILITIES -> INSTRUCTIONS */}
      <If when={activeTab() === "instructions"}>
        <View testID="team-emp-view-instructions" style={{ gap: SPACE["2.5"] }}>
          <If
            when={canManage()}
            else={
              <View style={{ padding: SPACE["3"], borderRadius: RADIUS.lg, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}>
                <If
                  when={Boolean(props.employee().instructions)}
                  else={
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {tr("team.emp.detail.noInstructions")}
                    </Text>
                  }
                >
                  <MarkdownRenderer content={props.employee().instructions ?? ""} />
                </If>
              </View>
            }
          >
            <Input
              testID="team-emp-instructions-editor"
              multiline
              value={instructionsDraft()}
              placeholder={tr("team.emp.instructionsPlaceholder")}
              onChange={({ value }) => instructionsDraft.set(value)}
              style={{ ...props.inputStyle(), minHeight: 160 }}
            />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: SPACE["2.5"] }}>
              <If when={instructionsSaved() && !instructionsDirty()}>
                <Text testID="team-emp-instructions-saved" style={{ fontSize: FONT.xs, color: themeColor("card-status-done", tokens().success) }}>
                  {tr("team.emp.detail.saved")}
                </Text>
              </If>
              <Button
                testID="team-emp-instructions-save"
                disabled={!instructionsDirty() || instructionsSaving()}
                onPress={() => void saveInstructions()}
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                  opacity: !instructionsDirty() || instructionsSaving() ? 0.5 : 1,
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("team.emp.detail.save")}
                </Text>
              </Button>
            </View>
          </If>
        </View>
      </If>

      {/* CAPABILITIES -> SKILLS / WORKSPACE */}
      <If when={activeTab() === "skills" || activeTab() === "workspace"}>
        <EmployeeWorkspaceAndSkillsPanel employeeId={props.employee().id} />
      </If>

      {/* CAPABILITIES (MCP/Tools) & SETTINGS (General/Access/Env/SSH/History) */}
      <EmployeeSettingsSubtabs
        employee={props.employee}
        activeTab={activeTab}
        canManage={canManage}
        inputStyle={props.inputStyle}
        nameDraft={nameDraft}
        setNameDraft={(v) => nameDraft.set(v)}
        descDraft={descDraft}
        setDescDraft={(v) => descDraft.set(v)}
        engineDraft={engineDraft}
        setEngineDraft={(v) => engineDraft.set(v)}
        modelDraft={modelDraft}
        setModelDraft={(v) => modelDraft.set(v)}
        maxConcurrentDraft={maxConcurrentDraft}
        setMaxConcurrentDraft={(v) => maxConcurrentDraft.set(v)}
        generalDirty={generalDirty}
        generalSaving={generalSaving}
        generalSaved={generalSaved}
        generalError={generalError}
        onSaveGeneral={() => void saveGeneral()}
      />
    </View>
  );
}
