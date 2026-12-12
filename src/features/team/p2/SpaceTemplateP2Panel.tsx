import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { requestConfirm, showToast } from "../../../components/ui";
import { tr } from "../../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  resolveActiveSpaceId,
  spaces,
  switchActiveSpace,
} from "../../../state/appStore";
import { spaceVcsConnections } from "../../../state/teamP1Store";
import {
  activeAutopilotRunDetail,
  activeWorkflowBriefPreview,
  guestSpacePreview,
  manageSquadSkillTemplateSpaceP2Action,
  spaceGuestProjectsCatalog,
  spaceShareLinks,
  spaceTemplateInstalls,
} from "../../../state/teamP2Store";
import { spaceStatuses, spaceWorkflows } from "../../../state/teamSpaceSettingsStore";
import { pinnedTeamItems, spaceEmployees } from "../../../state/teamStore";
import { autopilotRunsById, teamTemplates } from "../../../state/teamWaveCStore";
import { activeTheme } from "../../../theme/themeStore";

/** Space Settings, Templates & Autopilot P2 controls (Publish/Withdraw Template, Leave Space, Reorder Pins, Revoke Share Link, Guest Portal, Rotate VCS Webhook, Workflow Brief, Autopilot Delivery). */
export function SpaceSettingsAndTemplateP2Controls(props: { mode: "space" | "templates" | "autopilot"; targetId?: string }) {
  const tokens = () => activeTheme().tokens;
  const tplNameDraft = signal("");
  const tplVersionNameDraft = signal("");
  const handoffInstrDraft = signal("");
  const selectedWorkflowId = signal("");
  const selectedStatusKey = signal("");
  const selectedHandlerEmpId = signal("");

  const effectiveWorkflowId = () => selectedWorkflowId() || spaceWorkflows()[0]?.id || "";
  const effectiveStatusKey = () =>
    selectedStatusKey() ||
    spaceStatuses().find((s) => s.key === "in_review")?.key ||
    spaceStatuses()[0]?.key ||
    "open";
  const effectiveVcsId = () => props.targetId || spaceVcsConnections()[0]?.id || "";
  const effectiveTemplateId = () => props.targetId || teamTemplates()[0]?.id || "";
  const effectiveAutopilotRun = () => {
    if (!props.targetId) return null;
    const runs = autopilotRunsById()[props.targetId] ?? [];
    return runs[0] ?? null;
  };

  return (
    <View testID={`team-p2-${props.mode}-controls`} style={{ gap: 6, padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
      <If when={props.mode === "space"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="space-p2-rotate-vcs-btn"
              onPress={async () => {
                const connId = effectiveVcsId();
                if (!connId) {
                  showToast({ title: tr("team.p2.noVcsConnection"), tone: "info" });
                  return;
                }
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "vcs-rotate-webhook", connId },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.rotateVcsWebhook")}</Text>
            </Button>
            <Button
              testID="space-p2-wf-brief-btn"
              onPress={() => {
                const wfId = effectiveWorkflowId();
                if (!wfId) {
                  showToast({ title: tr("team.p2.noWorkflowFound"), tone: "info" });
                  return;
                }
                const handler = selectedHandlerEmpId()
                  ? { type: "employee" as const, id: selectedHandlerEmpId() }
                  : { type: "none" as const };
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  {
                    kind: "workflow-brief",
                    workflowId: wfId,
                    statusKey: effectiveStatusKey(),
                    instructions: handoffInstrDraft().trim(),
                    handler,
                  },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.workflowBrief")}</Text>
            </Button>
            <Button
              testID="space-p2-wf-handoff-save-btn"
              onPress={async () => {
                const wfId = effectiveWorkflowId();
                if (!wfId) {
                  showToast({ title: tr("team.p2.noWorkflowFound"), tone: "info" });
                  return;
                }
                const handler = selectedHandlerEmpId()
                  ? { type: "employee" as const, id: selectedHandlerEmpId() }
                  : { type: "none" as const };
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  {
                    kind: "workflow-handoff-save",
                    workflowId: wfId,
                    statusKey: effectiveStatusKey(),
                    instructions: handoffInstrDraft().trim(),
                    handler,
                  },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.saveHandoff")}</Text>
            </Button>
            <Button
              testID="space-p2-guest-portal-btn"
              onPress={() => {
                const sp = resolveActiveSpaceId();
                if (!sp) return;
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "guest-projects-catalog", spaceId: sp }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "guest-portal-load", spaceId: sp }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 12, color: tokens().accentBg }}>{tr("team.p2.guestPortal")}</Text>
            </Button>
            <Button
              testID="space-p2-reorder-pins-btn"
              onPress={async () => {
                const sp = resolveActiveSpaceId();
                const pins = pinnedTeamItems();
                if (!sp || pins.length === 0) {
                  showToast({ title: tr("team.p2.noPinsToReorder"), tone: "info" });
                  return;
                }
                const rotated = [...pins.slice(1), pins[0]];
                pinnedTeamItems.set(rotated);
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  {
                    kind: "pins-reorder",
                    spaceId: sp,
                    items: rotated.map((p, idx) => ({ id: p.pin_id || p.id, position: idx + 1 })),
                  },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.reorderPins")}</Text>
            </Button>
            <Button
              testID="space-p2-load-share-links-btn"
              onPress={() => {
                const sp = resolveActiveSpaceId();
                if (!sp) return;
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "share-links-load", spaceId: sp },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {`${tr("team.p2.shareLinks")} (${spaceShareLinks().length})`}
              </Text>
            </Button>
            <Button
              testID="space-p2-leave-btn"
              onPress={async () => {
                const sp = resolveActiveSpaceId();
                if (!sp) return;
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.leaveSpaceConfirm"),
                  description: spaces().find((s) => s.id === sp)?.name || sp,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "space-leave", spaceId: sp },
                  refreshCurrentCredentials,
                );
                const remaining = spaces().filter((s) => s.id !== sp);
                spaces.set(remaining);
                if (remaining[0]) {
                  await switchActiveSpace(remaining[0].id);
                } else {
                  activeSpaceId.set("");
                }
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.leaveSpace")}</Text>
            </Button>
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
            <Each of={spaceWorkflows().slice(0, 3)} key={(wf) => wf.id}>
              {(wf) => (
                <Button
                  onPress={() => selectedWorkflowId.set(wf().id)}
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
                    backgroundColor: effectiveWorkflowId() === wf().id ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{wf().name}</Text>
                </Button>
              )}
            </Each>
            <Each of={spaceStatuses().slice(0, 4)} key={(st) => st.id}>
              {(st) => {
                const k = () => st().key || st().name;
                return (
                  <Button
                    onPress={() => selectedStatusKey.set(k())}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 4,
                      backgroundColor: effectiveStatusKey() === k() ? tokens().accentSoft : tokens().surfaceCard,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{st().name}</Text>
                  </Button>
                );
              }}
            </Each>
            <Each of={spaceEmployees().slice(0, 3)} key={(emp) => emp.id}>
              {(emp) => (
                <Button
                  onPress={() =>
                    selectedHandlerEmpId.set(selectedHandlerEmpId() === emp().id ? "" : emp().id)
                  }
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
                    backgroundColor:
                      selectedHandlerEmpId() === emp().id ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().info }}>{`@${emp().display_name}`}</Text>
                </Button>
              )}
            </Each>
          </View>

          <Input
            value={handoffInstrDraft()}
            placeholder={tr("team.p2.handoffInstrPlaceholder")}
            onChange={({ value }) => handoffInstrDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />

          <If when={spaceShareLinks().length > 0}>
            <View style={{ gap: 4 }}>
              <Each of={spaceShareLinks()} key={(sl) => sl.id}>
                {(sl) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 5, borderRadius: 6, backgroundColor: tokens().surfaceCard }}>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {`${sl().code} (${sl().role})`}
                    </Text>
                    <Button
                      testID={`space-p2-revoke-link-${sl().id}`}
                      onPress={async () => {
                        const sp = resolveActiveSpaceId();
                        if (!sp) return;
                        const msg = await manageSquadSkillTemplateSpaceP2Action(
                          connectionMode(),
                          credentials(),
                          { kind: "share-link-revoke", spaceId: sp, linkId: sl().id },
                          refreshCurrentCredentials,
                        );
                        showToast({ title: msg, tone: "info" });
                      }}
                      style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("team.p2.revoke")}</Text>
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={Boolean(activeWorkflowBriefPreview())}>
            <Text style={{ fontSize: 12, color: tokens().info }}>{activeWorkflowBriefPreview()}</Text>
          </If>
          <If when={guestSpacePreview()}>
            {(gp) => (
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {`${tr("team.p2.guestPortal")} (${spaceGuestProjectsCatalog().length}): ${gp().projects.length} / ${gp().issues.length} / ${gp().notices.length}`}
              </Text>
            )}
          </If>
        </View>
      </If>

      <If when={props.mode === "templates"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Input
                testID="tpl-p2-name-input"
                value={tplNameDraft()}
                placeholder={tr("team.p2.publishTemplatePlaceholder")}
                onChange={({ value }) => tplNameDraft.set(value)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="tpl-p2-publish-btn"
              onPress={async () => {
                const sp = resolveActiveSpaceId();
                const name = tplNameDraft().trim();
                if (!sp || !name) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "template-publish", spaceId: sp, name, description: name },
                  refreshCurrentCredentials,
                );
                tplNameDraft.set("");
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("team.p2.publish")}</Text>
            </Button>
            <Button
              testID="tpl-p2-installs-btn"
              onPress={() => {
                const sp = resolveActiveSpaceId();
                if (!sp) return;
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "template-installs", spaceId: sp }, refreshCurrentCredentials);
                const tplId = effectiveTemplateId();
                if (tplId) {
                  void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "template-detail", templateId: tplId }, refreshCurrentCredentials);
                }
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                {`${tr("team.p2.installs")} (${spaceTemplateInstalls().length})`}
              </Text>
            </Button>
            <View style={{ width: 96 }}>
              <Input
                value={tplVersionNameDraft()}
                placeholder="v2"
                onChange={({ value }) => tplVersionNameDraft.set(value)}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 4,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="tpl-p2-new-version-btn"
              onPress={async () => {
                const tplId = effectiveTemplateId();
                if (!tplId) {
                  showToast({ title: tr("team.p2.noTemplateSelected"), tone: "info" });
                  return;
                }
                const vName = tplVersionNameDraft().trim() || `v${Date.now().toString(36).slice(-3)}`;
                const tplName = teamTemplates().find((t) => t.id === tplId)?.name || tplId;
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.newVersionConfirm"),
                  description: `${tplName} · ${vName}`,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "template-version", templateId: tplId, name: vName, description: vName },
                  refreshCurrentCredentials,
                );
                tplVersionNameDraft.set("");
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.newVersion")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const tplId = effectiveTemplateId();
                if (!tplId) {
                  showToast({ title: tr("team.p2.noTemplateSelected"), tone: "info" });
                  return;
                }
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.withdrawTemplateConfirm"),
                  description: tplId,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "template-withdraw", templateId: tplId },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.withdraw")}</Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={props.mode === "autopilot"}>
        <View style={{ gap: 5 }}>
          <Button
            testID="autopilot-p2-delivery-btn"
            onPress={() => {
              const apId = props.targetId || "";
              const run = effectiveAutopilotRun();
              if (!apId || !run) {
                showToast({ title: tr("team.p2.noAutopilotRun"), tone: "info" });
                return;
              }
              void manageSquadSkillTemplateSpaceP2Action(
                connectionMode(),
                credentials(),
                { kind: "autopilot-run-detail", autopilotId: apId, runId: run.id },
                refreshCurrentCredentials,
              );
            }}
            style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
          >
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.inspectDelivery")}</Text>
          </Button>
          <If when={activeAutopilotRunDetail()}>
            {(d) => (
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {`${String(d().id ?? "")}: ${String(d().raw_body ?? "")}`}
              </Text>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
