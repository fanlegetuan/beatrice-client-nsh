import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  activeWorkflowBriefPreview,
  manageSquadSkillTemplateSpaceP2Action,
} from "../../state/teamP2Store";
import {
  createSpaceStatusAction,
  createSpaceWorkflowAction,
  deleteSpaceStatusAction,
  deleteSpaceWorkflowAction,
  moveSpaceStatusAction,
  spaceStatuses,
  spaceWorkflows,
  updateSpaceStatusAction,
} from "../../state/teamSpaceSettingsStore";
import { spaceEmployees, spaceProjects } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamWorkflowItem } from "../../transport/types";
import { TeamSpaceQuickActionsMcpTabs } from "./TeamSpaceQuickActionsMcpTabs";
import {
  STATUS_CATEGORIES,
  STATUS_DEFAULT_COLORS,
  STATUS_DESCRIPTION_MAX,
  STATUS_NAME_MAX,
  WORKFLOW_TEMPLATES,
  canEditWorkflow,
  canManageSpace,
  statusUsageInWorkflows,
  visibleWorkflowChain,
  type StatusCategory,
  type WorkflowTemplateDef,
} from "./spaceSettingsModel";

/**
 * Upstream-aligned Workflows (`M6:team/WorkflowsSettings` + `StatusLibrary`),
 * Quick Actions (`QuickActionsSettings`), and Shared MCP Library (`McpSettings`).
 */
export function TeamSpaceWorkflowMcpTabs(props: { tab: "workflows" | "quick-actions" | "mcp" }) {
  const tokens = () => activeTheme().tokens;
  const sp = () => activeSpace();
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const isAdmin = () => canManageSpace(sp()?.role);
  const myUserId = () => credentials()?.userId ?? (connectionMode() === "demo" ? "usr-demo-1" : "");

  // Workflows & Statuses state
  const newStatusName = signal("");
  const newStatusDesc = signal("");
  const newStatusCategory = signal<StatusCategory>("started");
  const newStatusColor = signal(STATUS_DEFAULT_COLORS.started);
  const editingStatusId = signal<string | null>(null);
  const editStatusName = signal("");
  const editStatusDesc = signal("");
  const editStatusColor = signal("#3b82f6");

  const newWorkflowName = signal("");
  const newWorkflowDesc = signal("");
  const openWorkflowId = signal<string | null>(null);
  const handoffStatusKey = signal("in_progress");
  const handoffHandlerType = signal<"none" | "employee" | "project_lead">("none");
  const handoffEmployeeId = signal("");
  const handoffInstructions = signal("");

  const cardStyle = () => ({
    padding: SPACE["3.5"],
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
    backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceCard),
    gap: SPACE["2.5"],
  });

  const inputStyle = () => ({
    paddingHorizontal: SPACE["2.5"],
    paddingVertical: SPACE["1.5"],
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
    backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
    fontSize: FONT["13"],
    color: themeColor("settings-input-text", tokens().textPrimary),
    placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
    caretColor: themeColor("caret-accent", tokens().accentBg),
  });

  const sortedWorkflows = () =>
    [...spaceWorkflows()].sort((a, b) => Number(Boolean(b.is_default)) - Number(Boolean(a.is_default)));

  const openedWorkflow = () =>
    openWorkflowId() ? spaceWorkflows().find((w) => w.id === openWorkflowId()) ?? null : null;

  async function handleAddStatus(): Promise<void> {
    if (!isAdmin() || !newStatusName().trim()) return;
    await createSpaceStatusAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: newStatusName().slice(0, STATUS_NAME_MAX),
      category: newStatusCategory(),
      color: newStatusColor(),
      description: newStatusDesc().slice(0, STATUS_DESCRIPTION_MAX),
      refreshToken: refreshCurrentCredentials,
    });
    newStatusName.set("");
    newStatusDesc.set("");
  }

  async function handleSaveStatusEdit(): Promise<void> {
    const id = editingStatusId();
    if (!id) return;
    const ok = await updateSpaceStatusAction({
      mode: connectionMode(),
      creds: credentials(),
      statusId: id,
      name: editStatusName().slice(0, STATUS_NAME_MAX),
      color: editStatusColor(),
      description: editStatusDesc().slice(0, STATUS_DESCRIPTION_MAX),
      refreshToken: refreshCurrentCredentials,
    });
    if (ok) editingStatusId.set(null);
  }

  async function handleAddWorkflow(): Promise<void> {
    if (!newWorkflowName().trim()) return;
    await createSpaceWorkflowAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: newWorkflowName(),
      description: newWorkflowDesc(),
      refreshToken: refreshCurrentCredentials,
    });
    newWorkflowName.set("");
    newWorkflowDesc.set("");
  }

  async function handleCreateWorkflowFromTemplate(tpl: WorkflowTemplateDef): Promise<void> {
    const steps = tpl.columns.map((c) =>
      "status" in c ? { status_key: c.status } : { new_status: { name: c.name, category: c.category } },
    );
    await createSpaceWorkflowAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: tr(`team.settings.wf.tpl.${tpl.id}`),
      description: tpl.id,
      steps,
      refreshToken: refreshCurrentCredentials,
    });
    showToast({ title: tr("team.settings.saved"), tone: "success" });
  }

  function openWorkflowEditor(wf: TeamWorkflowItem): void {
    if (openWorkflowId() === wf.id) {
      openWorkflowId.set(null);
      return;
    }
    openWorkflowId.set(wf.id);
    const firstStep = wf.steps[0];
    handoffStatusKey.set(firstStep?.status_key ?? "in_progress");
    const hType = firstStep?.handler?.type ?? firstStep?.handler_type ?? "none";
    handoffHandlerType.set(
      hType === "employee" || hType === "project_lead" ? hType : "none",
    );
    handoffEmployeeId.set(firstStep?.handler?.id ?? spaceEmployees()[0]?.id ?? "");
    handoffInstructions.set(firstStep?.instructions ?? "");
  }

  function buildHandoffHandler() {
    if (handoffHandlerType() === "project_lead") return { type: "project_lead" as const };
    if (handoffHandlerType() === "employee" && handoffEmployeeId()) {
      return { type: "employee" as const, id: handoffEmployeeId() };
    }
    return { type: "none" as const };
  }

  function workflowUsageText(wf: TeamWorkflowItem): string {
    const projIds = wf.project_ids ?? [];
    const used = spaceProjects().filter((p) => projIds.includes(p.id));
    if (used.length > 0) {
      return trVars("team.settings.wf.usedBy", { count: used.length, names: used.map((p) => p.name).join(", ") });
    }
    return wf.is_default ? tr("team.settings.wf.usedByDefaultNone") : tr("team.settings.wf.noProjects");
  }

  return (
    <View style={{ gap: SPACE["3.5"] }}>
      {/* ==================== WORKFLOWS & STATUS LIBRARY ==================== */}
      <If when={props.tab === "workflows"}>
        <View testID="team-settings-workflows" style={{ gap: SPACE["4"] }}>
          {/* Workflows section (Default first, StepChain pills, 3 templates, inline Handoff Editor) */}
          <View style={cardStyle()}>
            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.workflowsTitle")}
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
              <View style={{ flex: 1, minWidth: 160 }}>
                <Input
                  testID="team-settings-wf-name"
                  value={newWorkflowName()}
                  placeholder={tr("team.settings.workflowPlaceholder")}
                  onChange={({ value }) => newWorkflowName.set(value)}
                  style={inputStyle()}
                />
              </View>
              <Button
                testID="team-settings-wf-add-btn"
                onPress={() => void handleAddWorkflow()}
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("team.settings.addWorkflow")}
                </Text>
              </Button>
            </View>

            {/* Built-in Workflow Templates (Upstream WORKFLOW_TEMPLATES) */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {`${tr("team.settings.wf.fromTemplate")}:`}
              </Text>
              <Each of={[...WORKFLOW_TEMPLATES]} key={(tpl) => tpl.id}>
                {(tpl) => (
                  <Button
                    testID={`team-wf-template-${tpl().id}`}
                    onPress={() => void handleCreateWorkflowFromTemplate(tpl())}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderSubtle),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {tr(`team.settings.wf.tpl.${tpl().id}`)}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>

            <View style={{ gap: SPACE["2"] }}>
              <Each of={sortedWorkflows()} key={(w) => w.id}>
                {(wf) => {
                  const chain = () => visibleWorkflowChain(wf(), spaceStatuses());
                  const editable = () => canEditWorkflow(wf(), sp()?.role, myUserId());
                  return (
                    <View
                      testID={`team-wf-row-${wf().id}`}
                      style={{
                        padding: SPACE["3"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor:
                          openWorkflowId() === wf().id
                            ? themeColor("accent-cta-bg", tokens().accentBg)
                            : themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                        gap: SPACE["2"],
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                        <Button
                          testID={`team-wf-open-${wf().id}`}
                          onPress={() => openWorkflowEditor(wf())}
                          style={{ flex: 1, minWidth: 0, alignItems: "flex-start", gap: SPACE["1.5"] }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {wf().name}
                            </Text>
                            <If when={Boolean(wf().is_default)}>
                              <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                                  {tr("team.settings.wf.defaultBadge")}
                                </Text>
                              </View>
                            </If>
                            <If when={Boolean(wf().description)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                {wf().description}
                              </Text>
                            </If>
                          </View>

                          {/* Upstream StepChain pills (excluding blocked & closed) */}
                          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1"] }}>
                            <Each of={chain()} key={(s) => s.status_key}>
                              {(step) => (
                                <View
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: SPACE["1"],
                                    paddingHorizontal: SPACE["2"],
                                    paddingVertical: 2,
                                    borderRadius: RADIUS.full,
                                    borderWidth: 1,
                                    borderColor: themeColor("border-default", tokens().borderSubtle),
                                  }}
                                >
                                  <View
                                    style={{
                                      width: 7,
                                      height: 7,
                                      borderRadius: RADIUS.full,
                                      backgroundColor: step().status?.color ?? STATUS_DEFAULT_COLORS.started,
                                    }}
                                  />
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                                    {step().status?.name ?? step().status_key}
                                  </Text>
                                  <If when={step().handler_type !== "none"}>
                                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                      {`· ${step().handler_type === "project_lead" ? tr("team.settings.wf.handlerProjectLead") : step().handler_type}`}
                                    </Text>
                                  </If>
                                </View>
                              )}
                            </Each>
                          </View>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                            {workflowUsageText(wf())}
                          </Text>
                        </Button>

                        <If when={!wf().is_default && editable()}>
                          <Button
                            testID={`team-wf-del-${wf().id}`}
                            onPress={async () => {
                              const ok = await requestConfirm({
                                testID: "confirm-dialog",
                                title: trVars("team.settings.wf.deleteConfirm", { name: wf().name }),
                                destructive: true,
                              });
                              if (!ok) return;
                              await deleteSpaceWorkflowAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                workflowId: wf().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            }}
                            style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md }}
                          >
                            <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                          </Button>
                        </If>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>

            {/* Inline Workflow Handoff Editor when a workflow is opened */}
            <If when={openedWorkflow()}>
              {(wf) => (
                <View
                  testID="team-wf-handoff-editor"
                  style={{
                    padding: SPACE["3"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface", tokens().surface),
                    gap: SPACE["2"],
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${wf().name} · ${tr("team.settings.wf.handoffTitle")}`}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                    <Each of={wf().steps} key={(st) => st.status_key}>
                      {(st) => (
                        <Button
                          onPress={() => handoffStatusKey.set(st().status_key)}
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: SPACE["1"],
                            borderRadius: RADIUS.md,
                            backgroundColor:
                              handoffStatusKey() === st().status_key
                                ? themeColor("surface-chip", tokens().accentSoft)
                                : themeColor("surface-elevated", tokens().surfaceElevated),
                          }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {st().status_key}
                          </Text>
                        </Button>
                      )}
                    </Each>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                    {(["none", "project_lead", "employee"] as const).map((h) => (
                      <Button
                        onPress={() => handoffHandlerType.set(h)}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor:
                            handoffHandlerType() === h
                              ? themeColor("accent-cta-bg", tokens().accentBg)
                              : themeColor("border-default", tokens().borderSubtle),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {tr(
                            h === "none"
                              ? "team.settings.wf.handlerNone"
                              : h === "project_lead"
                                ? "team.settings.wf.handlerProjectLead"
                                : "team.settings.wf.handlerEmployee",
                          )}
                        </Text>
                      </Button>
                    ))}
                  </View>
                  <Input
                    testID="team-wf-handoff-instructions"
                    value={handoffInstructions()}
                    placeholder={tr("team.p2.handoffInstrPlaceholder")}
                    onChange={({ value }) => handoffInstructions.set(value)}
                    style={inputStyle()}
                  />
                  <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
                    <Button
                      testID="team-wf-handoff-brief-btn"
                      onPress={() =>
                        void manageSquadSkillTemplateSpaceP2Action(
                          connectionMode(),
                          credentials(),
                          {
                            kind: "workflow-brief",
                            workflowId: wf().id,
                            statusKey: handoffStatusKey(),
                            instructions: handoffInstructions().trim(),
                            handler: buildHandoffHandler(),
                          },
                          refreshCurrentCredentials,
                        )
                      }
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderSubtle),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr("team.p2.workflowBrief")}
                      </Text>
                    </Button>
                    <If when={canEditWorkflow(wf(), sp()?.role, myUserId())}>
                      <Button
                        testID="team-wf-handoff-save-btn"
                        onPress={async () => {
                          const msg = await manageSquadSkillTemplateSpaceP2Action(
                            connectionMode(),
                            credentials(),
                            {
                              kind: "workflow-handoff-save",
                              workflowId: wf().id,
                              statusKey: handoffStatusKey(),
                              instructions: handoffInstructions().trim(),
                              handler: buildHandoffHandler(),
                            },
                            refreshCurrentCredentials,
                          );
                          showToast({ title: msg, tone: "success" });
                        }}
                        style={{
                          paddingHorizontal: SPACE["2.5"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                          {tr("team.p2.saveHandoff")}
                        </Text>
                      </Button>
                    </If>
                  </View>
                  <If when={Boolean(activeWorkflowBriefPreview())}>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
                      {activeWorkflowBriefPreview()}
                    </Text>
                  </If>
                </View>
              )}
            </If>
          </View>

          {/* Status Library grouped by 4 categories (Upstream StatusLibrary.tsx) */}
          <View style={cardStyle()}>
            <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.statusesTitle")}
            </Text>
            <If when={isAdmin()}>
              <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center", flexWrap: "wrap" }}>
                <View style={{ flex: 1, minWidth: 140 }}>
                  <Input
                    testID="team-settings-status-name"
                    value={newStatusName()}
                    placeholder={tr("team.settings.statusPlaceholder")}
                    onChange={({ value }) => newStatusName.set(value.slice(0, STATUS_NAME_MAX))}
                    style={inputStyle()}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 140 }}>
                  <Input
                    value={newStatusDesc()}
                    placeholder={tr("team.settings.status.descPlaceholder")}
                    onChange={({ value }) => newStatusDesc.set(value.slice(0, STATUS_DESCRIPTION_MAX))}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="team-settings-status-cat-btn"
                  onPress={() => {
                    const next = STATUS_CATEGORIES[(STATUS_CATEGORIES.indexOf(newStatusCategory()) + 1) % STATUS_CATEGORIES.length];
                    newStatusCategory.set(next);
                    newStatusColor.set(STATUS_DEFAULT_COLORS[next]);
                  }}
                  style={{
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderSubtle),
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr(`team.settings.status.cat.${newStatusCategory()}`)}
                  </Text>
                </Button>
                <Button
                  testID="team-settings-status-add-btn"
                  onPress={() => void handleAddStatus()}
                  style={{
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("team.settings.addStatus")}
                  </Text>
                </Button>
              </View>
            </If>

            <Each of={[...STATUS_CATEGORIES]} key={(cat) => cat}>
              {(cat) => {
                const rows = () => spaceStatuses().filter((s) => (s.category ?? "started") === cat());
                return (
                  <If when={rows().length > 0}>
                    <View
                      testID={`team-status-category-${cat()}`}
                      style={{
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                        overflow: "hidden",
                      }}
                    >
                      <View
                        style={{
                          paddingHorizontal: SPACE["3"],
                          paddingVertical: SPACE["2"],
                          backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                          borderBottomWidth: 1,
                          borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                        }}
                      >
                        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {tr(`team.settings.status.cat.${cat()}`)}
                        </Text>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {tr(`team.settings.status.catHint.${cat()}`)}
                        </Text>
                      </View>
                      <Each of={rows()} key={(st) => st.id}>
                        {(st) => {
                          const usedCount = () => statusUsageInWorkflows(st().key ?? "", spaceWorkflows());
                          return (
                            <View
                              testID={`team-status-row-${st().id}`}
                              style={{
                                paddingHorizontal: SPACE["3"],
                                paddingVertical: SPACE["2"],
                                borderBottomWidth: 1,
                                borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                                backgroundColor: themeColor("surface", tokens().surface),
                                gap: SPACE["1.5"],
                              }}
                            >
                              <If when={editingStatusId() === st().id}>
                                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
                                  <View style={{ flex: 1, minWidth: 120 }}>
                                    <Input value={editStatusName()} onChange={({ value }) => editStatusName.set(value)} style={inputStyle()} />
                                  </View>
                                  <View style={{ flex: 1, minWidth: 120 }}>
                                    <Input value={editStatusDesc()} onChange={({ value }) => editStatusDesc.set(value)} style={inputStyle()} />
                                  </View>
                                  <View style={{ width: 84 }}>
                                    <Input value={editStatusColor()} onChange={({ value }) => editStatusColor.set(value)} style={inputStyle()} />
                                  </View>
                                  <Button
                                    testID={`team-status-save-${st().id}`}
                                    onPress={() => void handleSaveStatusEdit()}
                                    style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                                  >
                                    <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
                                  </Button>
                                  <Button onPress={() => editingStatusId.set(null)} style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}>
                                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("common.cancel")}</Text>
                                  </Button>
                                </View>
                              </If>
                              <If when={editingStatusId() !== st().id}>
                                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                                  <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                                    <View
                                      style={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: RADIUS.full,
                                        backgroundColor: st().color ?? STATUS_DEFAULT_COLORS[cat()],
                                      }}
                                    />
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                                        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                                          {st().name}
                                        </Text>
                                        <If when={Boolean(st().is_system)}>
                                          <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                              {tr("team.settings.status.builtin")}
                                            </Text>
                                          </View>
                                        </If>
                                      </View>
                                      <If when={!st().is_system}>
                                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                          {`${st().description ? `${st().description} · ` : ""}${usedCount() > 0 ? trVars("team.settings.status.usedBy", { count: usedCount() }) : tr("team.settings.status.unused")}`}
                                        </Text>
                                      </If>
                                    </View>
                                  </View>

                                  <If when={isAdmin()}>
                                    <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
                                      <Button
                                        testID={`team-status-up-${st().id}`}
                                        onPress={() =>
                                          void moveSpaceStatusAction({
                                            mode: connectionMode(),
                                            creds: credentials(),
                                            spaceId: spId(),
                                            statusId: st().id,
                                            direction: -1,
                                            refreshToken: refreshCurrentCredentials,
                                          })
                                        }
                                        style={{ padding: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                                      >
                                        <Icon name="arrow-up" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                                      </Button>
                                      <Button
                                        testID={`team-status-down-${st().id}`}
                                        onPress={() =>
                                          void moveSpaceStatusAction({
                                            mode: connectionMode(),
                                            creds: credentials(),
                                            spaceId: spId(),
                                            statusId: st().id,
                                            direction: 1,
                                            refreshToken: refreshCurrentCredentials,
                                          })
                                        }
                                        style={{ padding: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                                      >
                                        <Icon name="chevron-down" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                                      </Button>
                                      <If when={!st().is_system}>
                                        <Button
                                          testID={`team-status-edit-${st().id}`}
                                          onPress={() => {
                                            editingStatusId.set(st().id);
                                            editStatusName.set(st().name);
                                            editStatusDesc.set(st().description ?? "");
                                            editStatusColor.set(st().color ?? "#3b82f6");
                                          }}
                                          style={{ padding: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                                        >
                                          <Icon name="pencil" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                                        </Button>
                                        <Button
                                          testID={`team-status-del-${st().id}`}
                                          onPress={async () => {
                                            const ok = await requestConfirm({
                                              testID: "confirm-dialog",
                                              title: trVars("team.settings.status.archiveConfirm", { name: st().name }),
                                              destructive: true,
                                            });
                                            if (!ok) return;
                                            await deleteSpaceStatusAction({
                                              mode: connectionMode(),
                                              creds: credentials(),
                                              statusId: st().id,
                                              refreshToken: refreshCurrentCredentials,
                                            });
                                          }}
                                          style={{ padding: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                                        >
                                          <Icon name="trash-2" size={11} color={themeColor("error-fg", tokens().destructive)} />
                                        </Button>
                                      </If>
                                    </View>
                                  </If>
                                </View>
                              </If>
                            </View>
                          );
                        }}
                      </Each>
                    </View>
                  </If>
                );
              }}
            </Each>
            <If when={isAdmin()}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.status.builtinLocked")}
              </Text>
            </If>
          </View>
        </View>
      </If>

      <If when={props.tab === "quick-actions" || props.tab === "mcp"}>
        <TeamSpaceQuickActionsMcpTabs tab={props.tab === "mcp" ? "mcp" : "quick-actions"} />
      </If>
    </View>
  );
}
