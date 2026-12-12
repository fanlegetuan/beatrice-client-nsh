import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { requestConfirm, showToast } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import {
  activeSpaceId,
  capabilitiesByEngine,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  spaces,
  sshHosts,
  switchActiveSpace,
} from "../../state/appStore";
import {
  projectFilesByResource,
  projectResourcesByProject,
  spaceVcsConnections,
} from "../../state/teamP1Store";
import {
  activeAutopilotRunDetail,
  activeDraftSession,
  activeWorkflowBriefPreview,
  employeeDiskUsageById,
  employeeDraftSessions,
  goalMergeProtectionByGoal,
  guestSpacePreview,
  manageEmployeeP2Action,
  manageGoalAndProjectP2Action,
  manageSquadSkillTemplateSpaceP2Action,
  myServerLocalSkills,
  ownerPrivateProjects,
  projectFileContentPreview,
  projectGitSizesByResource,
  projectSshBrowseEntries,
  projectSubscribedById,
  spaceGuestProjectsCatalog,
  spaceShareLinks,
  spaceTemplateInstalls,
  squadMembersStatusById,
} from "../../state/teamP2Store";
import { spaceLabels, spaceStatuses, spaceWorkflows } from "../../state/teamSpaceSettingsStore";
import {
  pinnedTeamItems,
  spaceEmployees,
  spaceProjects,
  spaceSkills,
  spaceSquads,
} from "../../state/teamStore";
import { autopilotRunsById, teamTemplates } from "../../state/teamWaveCStore";
import { activeTheme } from "../../theme/themeStore";

function resolveSpaceId(): string {
  const sp = activeSpaceId();
  if (sp) return sp;
  return connectionMode() === "demo" ? "space-eng" : "";
}

/** Employee P2 lifecycle actions: Disk Usage, Cancel Tasks, Transfer, Delete, Default Assistant Setup & AI Draft Sessions. */
export function EmployeeOrgP2Actions(props: { employeeId: string }) {
  const tokens = () => activeTheme().tokens;
  const transferUidDraft = signal("");
  const draftPrompt = signal("");
  const diskBytes = () => employeeDiskUsageById()[props.employeeId];

  return (
    <View testID={`emp-p2-actions-${props.employeeId}`} style={{ gap: 8, padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
      <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
        {tr("team.p2.empOpsTitle")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
        <Button
          testID="emp-p2-disk-usage-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "disk-usage", employeeId: props.employeeId }, refreshCurrentCredentials);
            showToast({ title: `${tr("team.p2.diskUsage")}: ${msg}`, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
            {diskBytes() != null
              ? `${tr("team.p2.diskLabel")}: ${(diskBytes()! / 1_048_576).toFixed(1)} MB`
              : tr("team.p2.diskUsage")}
          </Text>
        </Button>
        <Button
          testID="emp-p2-cancel-tasks-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "cancel-tasks", employeeId: props.employeeId }, refreshCurrentCredentials);
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().warning }}>{tr("team.p2.cancelTasks")}</Text>
        </Button>
        <Button
          testID="emp-p2-ensure-default-btn"
          onPress={async () => {
            const sp = resolveSpaceId();
            if (!sp) return;
            const lang = currentLocale().startsWith("en") ? "en" : "zh";
            const msg = await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              { kind: "ensure-beatrice", spaceId: sp, engine: "claude", language: lang },
              refreshCurrentCredentials,
            );
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
        >
          <Text style={{ fontSize: 10, color: tokens().accentBg }}>
            {`${tr("team.p2.setupDefaultAgent")} ${tr("app.title")}`}
          </Text>
        </Button>
        <Button
          testID="emp-p2-detail-btn"
          onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "detail", employeeId: props.employeeId }, refreshCurrentCredentials)}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.refreshDetail")}</Text>
        </Button>
        <Button
          testID="emp-p2-delete-btn"
          onPress={async () => {
            const emp = spaceEmployees().find((e) => e.id === props.employeeId);
            const ok = await requestConfirm({
              testID: "confirm-dialog",
              title: tr("team.p2.deleteEmployeeConfirm"),
              description: emp?.display_name || props.employeeId,
              destructive: true,
            });
            if (!ok) return;
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "delete", employeeId: props.employeeId }, refreshCurrentCredentials);
            spaceEmployees.set(spaceEmployees().filter((e) => e.id !== props.employeeId));
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="emp-p2-transfer-input"
            value={transferUidDraft()}
            placeholder={tr("team.p2.transferOwnerPlaceholder")}
            onChange={({ value }) => transferUidDraft.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 5,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 10,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="emp-p2-transfer-btn"
          onPress={async () => {
            if (!transferUidDraft().trim()) return;
            const msg = await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              { kind: "transfer", employeeId: props.employeeId, ownerId: transferUidDraft().trim() },
              refreshCurrentCredentials,
            );
            transferUidDraft.set("");
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.transfer")}</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="emp-p2-draft-input"
            value={draftPrompt()}
            placeholder={tr("team.p2.aiDraftPlaceholder")}
            onChange={({ value }) => draftPrompt.set(value)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 4,
              borderRadius: 5,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 10,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="emp-p2-draft-send-btn"
          onPress={async () => {
            const sp = resolveSpaceId();
            if (!sp || !draftPrompt().trim()) return;
            const defaultModel =
              capabilitiesByEngine()["claude-code"]?.defaultModel || "claude-sonnet-4-6";
            await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              {
                kind: "draft-send",
                spaceId: sp,
                message: draftPrompt().trim(),
                engine: "claude",
                model: defaultModel,
                sessionId: activeDraftSession()?.id,
              },
              refreshCurrentCredentials,
            );
            draftPrompt.set("");
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 10, color: tokens().accentFg }}>{tr("team.p2.aiDraft")}</Text>
        </Button>
        <Button
          testID="emp-p2-draft-list-btn"
          onPress={() => {
            const sp = resolveSpaceId();
            if (!sp) return;
            void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-list", spaceId: sp }, refreshCurrentCredentials);
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
            {`${tr("team.p2.draftSessions")} (${employeeDraftSessions().length})`}
          </Text>
        </Button>
      </View>

      <If when={activeDraftSession()}>
        {(ds) => (
          <View style={{ padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceCard, gap: 4 }}>
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{ds().reply || `#${ds().id}`}</Text>
            <View style={{ flexDirection: "row", gap: 5 }}>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-save", sessionId: ds().id, draft: ds().draft }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
              >
                <Text style={{ fontSize: 9, color: tokens().accentBg }}>{tr("team.p2.saveDraft")}</Text>
              </Button>
              <Button
                onPress={() => {
                  const sp = resolveSpaceId();
                  if (!sp) return;
                  void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-cancel", spaceId: sp, turnId: ds().turnId || ds().id }, refreshCurrentCredentials);
                }}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 9, color: tokens().warning }}>{tr("team.p2.cancelTurn")}</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-open", sessionId: ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 9, color: tokens().textSecondary }}>{tr("common.refresh")}</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-delete", sessionId: ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 9, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
              </Button>
            </View>
          </View>
        )}
      </If>
    </View>
  );
}

/** Squad & Team Skill P2 operations (PUT skill update, labels, refresh, versions, import URL & Server local skills). */
export function SquadAndSkillP2Controls(props: { mode: "squad" | "skill"; targetId: string }) {
  const tokens = () => activeTheme().tokens;
  const importUrlDraft = signal("");
  const currentSkill = () => spaceSkills().find((s) => s.id === props.targetId);
  const skillContentDraft = signal(currentSkill()?.content ?? "");
  const skillEditorOpen = signal(false);

  effect(() => {
    const sk = currentSkill();
    if (sk && !skillEditorOpen()) {
      skillContentDraft.set(sk.content);
    }
  });

  return (
    <View testID={`team-p2-${props.mode}-controls`} style={{ gap: 6, padding: 8, borderRadius: 7, backgroundColor: tokens().surfaceElevated }}>
      <If when={props.mode === "squad"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="squad-p2-status-btn"
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-status", squadId: props.targetId },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>{tr("team.p2.memberStatus")}</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-detail", squadId: props.targetId },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("common.refresh")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-patch", squadId: props.targetId, patch: { collaboration_mode: "leader" } },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.leaderMode")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const sq = spaceSquads().find((s) => s.id === props.targetId);
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.archiveSquadConfirm"),
                  description: sq?.name || props.targetId,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-delete", squadId: props.targetId, permanent: false },
                  refreshCurrentCredentials,
                );
                spaceSquads.set(spaceSquads().filter((s) => s.id !== props.targetId));
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.p2.archiveSquad")}</Text>
            </Button>
          </View>
          <If when={(squadMembersStatusById()[props.targetId]?.length ?? 0) > 0}>
            <View style={{ gap: 3 }}>
              <Each of={squadMembersStatusById()[props.targetId] ?? []} key={(m) => m.member_id}>
                {(m) => (
                  <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                    {`${m().member_type}:${m().member_id} — ${m().status ?? "idle"}`}
                  </Text>
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>

      <If when={props.mode === "skill"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="skill-p2-refresh-btn"
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-refresh", skillId: props.targetId },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.refreshSource")}</Text>
            </Button>
            <Button
              testID="skill-p2-edit-toggle-btn"
              onPress={() => {
                if (!skillEditorOpen()) {
                  skillContentDraft.set(currentSkill()?.content ?? "");
                }
                skillEditorOpen.set(!skillEditorOpen());
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
                {skillEditorOpen() ? tr("team.p2.closeEditor") : tr("team.p2.editMarkdown")}
              </Text>
            </Button>
            <Button
              onPress={() => {
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-detail", skillId: props.targetId }, refreshCurrentCredentials);
                const ver = currentSkill()?.version ?? 1;
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-version", skillId: props.targetId, versionId: ver }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.inspectDetail")}</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "my-local-skills" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>
                {`${tr("team.p2.serverLocalSkills")} (${myServerLocalSkills().length})`}
              </Text>
            </Button>
            <Button
              onPress={async () => {
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.deleteSkillConfirm"),
                  description: currentSkill()?.name || props.targetId,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-delete", skillId: props.targetId },
                  refreshCurrentCredentials,
                );
                spaceSkills.set(spaceSkills().filter((s) => s.id !== props.targetId));
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
            </Button>
          </View>

          <If when={skillEditorOpen()}>
            <View style={{ gap: 5 }}>
              <Input
                testID="skill-p2-markdown-input"
                multiline
                value={skillContentDraft()}
                placeholder={tr("team.p2.skillContentPlaceholder")}
                onChange={({ value }) => skillContentDraft.set(value)}
                style={{
                  minHeight: 72,
                  padding: 7,
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 10,
                  color: tokens().textPrimary,
                }}
              />
              <Button
                testID="skill-p2-save-btn"
                onPress={async () => {
                  const nextContent = skillContentDraft();
                  if (!nextContent.trim()) return;
                  const ver = currentSkill()?.version ?? 1;
                  const msg = await manageSquadSkillTemplateSpaceP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "skill-update", skillId: props.targetId, content: nextContent, expectedVersion: ver },
                    refreshCurrentCredentials,
                  );
                  spaceSkills.set(
                    spaceSkills().map((s) =>
                      s.id === props.targetId ? { ...s, content: nextContent, version: ver + 1 } : s,
                    ),
                  );
                  skillEditorOpen.set(false);
                  showToast({ title: msg, tone: "success" });
                }}
                style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("team.settings.save")}
                </Text>
              </Button>
            </View>
          </If>

          <If when={spaceLabels().length > 0}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
              <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{tr("team.p2.tagSkill")}</Text>
              <Each of={spaceLabels().slice(0, 6)} key={(l) => l.id}>
                {(lbl) => (
                  <Button
                    onPress={async () => {
                      const msg = await manageSquadSkillTemplateSpaceP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "skill-label", skillId: props.targetId, labelId: lbl().id, remove: false },
                        refreshCurrentCredentials,
                      );
                      showToast({ title: `${lbl().name}: ${msg}`, tone: "info" });
                    }}
                    style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                  >
                    <Text style={{ fontSize: 9, color: tokens().textPrimary }}>{`+ ${lbl().name}`}</Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>

          <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="skill-p2-import-url"
                value={importUrlDraft()}
                placeholder={tr("team.p2.importSkillUrlPlaceholder")}
                onChange={({ value }) => importUrlDraft.set(value)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 10,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="skill-p2-fetch-url-btn"
              onPress={async () => {
                if (!importUrlDraft().trim()) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-fetch-url", url: importUrlDraft().trim() },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.fetchInfo")}</Text>
            </Button>
            <Button
              testID="skill-p2-import-url-btn"
              onPress={async () => {
                const sp = resolveSpaceId();
                if (!sp || !importUrlDraft().trim()) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-import-url", spaceId: sp, url: importUrlDraft().trim() },
                  refreshCurrentCredentials,
                );
                importUrlDraft.set("");
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentFg }}>{tr("team.p2.importUrl")}</Text>
            </Button>
            <If when={myServerLocalSkills().length > 0}>
              <Button
                testID="skill-p2-import-local-btn"
                onPress={async () => {
                  const sp = resolveSpaceId();
                  const first = myServerLocalSkills()[0];
                  if (!sp || !first) return;
                  const msg = await manageSquadSkillTemplateSpaceP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "skill-import-local", spaceId: sp, path: first.path },
                    refreshCurrentCredentials,
                  );
                  showToast({ title: msg, tone: "success" });
                }}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.importLocal")}</Text>
              </Button>
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}

/** Goal & Project P2 controls (Merge Protection, Archive, Subscribe, Workflow assign, Private Projects, Resource Content & SSH Dir Browse). */
export function GoalAndProjectP2Controls(props: { mode: "goal" | "project"; targetId: string; resourceId?: string }) {
  const tokens = () => activeTheme().tokens;
  const doneWhenDraft = signal("");
  const cloudFilePathDraft = signal("");
  const cloudFileContentDraft = signal("");
  const sshBrowseHostId = signal("");
  const subscribed = () => Boolean(projectSubscribedById()[props.targetId]);

  const projectResources = () => projectResourcesByProject()[props.targetId] ?? [];
  const activeResourceId = () => props.resourceId || projectResources()[0]?.id || "";
  const activeResourceFiles = () => {
    const resId = activeResourceId();
    return resId ? (projectFilesByResource()[resId] ?? []).filter((f) => f.kind === "file") : [];
  };
  const effectiveSshHost = () => sshBrowseHostId() || sshHosts()[0]?.id || "";

  return (
    <View testID={`team-p2-${props.mode}-${props.targetId}`} style={{ gap: 6, padding: 8, borderRadius: 7, backgroundColor: tokens().surfaceCard }}>
      <If when={props.mode === "goal"}>
        <View style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="goal-p2-merge-prot-btn"
              onPress={() =>
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "goal-merge-protection", goalId: props.targetId },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>{tr("team.p2.mergeProtection")}</Text>
            </Button>
            <Button
              onPress={() =>
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "goal-detail", goalId: props.targetId },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.refreshDetail")}</Text>
            </Button>
          </View>
          <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                value={doneWhenDraft()}
                placeholder={tr("team.p2.doneCriteriaPlaceholder")}
                onChange={({ value }) => doneWhenDraft.set(value)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 10,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              onPress={async () => {
                const criteria = doneWhenDraft().trim();
                if (!criteria) return;
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "goal-patch", goalId: props.targetId, patch: { done_when: criteria } },
                  refreshCurrentCredentials,
                );
                doneWhenDraft.set("");
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.setDoneCriteria")}</Text>
            </Button>
          </View>
          <If when={(goalMergeProtectionByGoal()[props.targetId]?.length ?? 0) > 0}>
            <Each of={goalMergeProtectionByGoal()[props.targetId] ?? []} key={(g) => g.project_id}>
              {(mp) => (
                <Text style={{ fontSize: 10, color: mp().state === "protected" ? tokens().success : tokens().warning }}>
                  {`${mp().project_name}: ${mp().state} (${mp().detail})`}
                </Text>
              )}
            </Each>
          </If>
        </View>
      </If>

      <If when={props.mode === "project"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="proj-p2-sub-btn"
              onPress={async () => {
                await manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-subscription-get", projectId: props.targetId }, refreshCurrentCredentials);
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "project-subscription-set", projectId: props.targetId, subscribed: !subscribed() },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: subscribed() ? tokens().accentSoft : tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
                {subscribed() ? tr("team.p2.subscribed") : tr("team.p2.subscribe")}
              </Text>
            </Button>
            <Button
              testID="proj-p2-workflow-btn"
              onPress={async () => {
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  {
                    kind: "project-workflow",
                    projectId: props.targetId,
                    workflowId: spaceWorkflows()[0]?.id ?? null,
                    dryRun: true,
                  },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.workflowDryRun")}</Text>
            </Button>
            <Button
              testID="proj-p2-archive-btn"
              onPress={async () => {
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "project-archive", projectId: props.targetId, archived: true },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().warning }}>{tr("orca.archive")}</Text>
            </Button>
            <Button
              onPress={() => {
                const sp = resolveSpaceId();
                if (!sp) return;
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-detail", projectId: props.targetId }, refreshCurrentCredentials);
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-prefs-load", spaceId: sp }, refreshCurrentCredentials);
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-prefs-save", spaceId: sp, prefs: { sort: "name", dir: "asc", mode: "table", group: "none" } }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.saveViewPrefs")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "project-patch", projectId: props.targetId, patch: { status: "in_progress" } },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.markInProgress")}</Text>
            </Button>
            <Button
              testID="proj-p2-private-btn"
              onPress={() => {
                const sp = resolveSpaceId();
                if (!sp) return;
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "private-projects-list", spaceId: sp },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.privateProjects")}</Text>
            </Button>
            <Button
              testID="proj-p2-ssh-browse-btn"
              onPress={() => {
                const sp = resolveSpaceId();
                const host = effectiveSshHost();
                if (!sp || !host) {
                  showToast({ title: tr("settings.p2.noSshHostConfigured"), tone: "info" });
                  return;
                }
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "project-ssh-browse", spaceId: sp, path: "/", sourceHostId: host },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.browseSshDirs")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const resId = activeResourceId();
                if (!resId) {
                  showToast({ title: tr("team.p2.noProjectResource"), tone: "info" });
                  return;
                }
                const targetPath =
                  cloudFilePathDraft().trim() || activeResourceFiles()[0]?.path || "README.md";
                await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "resource-content-get", resourceId: resId, path: targetPath },
                  refreshCurrentCredentials,
                );
                await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "resource-git-sizes", resourceId: resId, paths: [targetPath] },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.cloudPreviewSizes")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const proj = spaceProjects().find((p) => p.id === props.targetId);
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.deleteProjectConfirm"),
                  description: proj?.name || props.targetId,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-delete", projectId: props.targetId }, refreshCurrentCredentials);
                spaceProjects.set(spaceProjects().filter((p) => p.id !== props.targetId));
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
            </Button>
          </View>

          <If when={sshHosts().length > 1}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
              <Text style={{ fontSize: 9, color: tokens().textTertiary }}>SSH:</Text>
              <Each of={sshHosts()} key={(h) => h.id}>
                {(h) => (
                  <Button
                    onPress={() => sshBrowseHostId.set(h().id)}
                    style={{
                      paddingHorizontal: 5,
                      paddingVertical: 1,
                      borderRadius: 4,
                      backgroundColor: effectiveSshHost() === h().id ? tokens().accentSoft : tokens().surfaceElevated,
                    }}
                  >
                    <Text style={{ fontSize: 9, color: tokens().textPrimary }}>{h().id}</Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>

          <If when={Boolean(activeResourceId())}>
            <View style={{ flexDirection: "row", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
              <View style={{ width: 130 }}>
                <Input
                  value={cloudFilePathDraft()}
                  placeholder={tr("team.p2.cloudFilePathPlaceholder")}
                  onChange={({ value }) => cloudFilePathDraft.set(value)}
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 3,
                    borderRadius: 5,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 10,
                    color: tokens().textPrimary,
                  }}
                />
              </View>
              <View style={{ flex: 1, minWidth: 130 }}>
                <Input
                  value={cloudFileContentDraft()}
                  placeholder={tr("team.p2.cloudFileBodyPlaceholder")}
                  onChange={({ value }) => cloudFileContentDraft.set(value)}
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 3,
                    borderRadius: 5,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 10,
                    color: tokens().textPrimary,
                  }}
                />
              </View>
              <Button
                onPress={async () => {
                  const resId = activeResourceId();
                  const path = cloudFilePathDraft().trim();
                  const text = cloudFileContentDraft();
                  if (!resId || !path || !text) return;
                  const msg = await manageGoalAndProjectP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "resource-content-put", resourceId: resId, path, text },
                    refreshCurrentCredentials,
                  );
                  cloudFileContentDraft.set("");
                  showToast({ title: msg, tone: "success" });
                }}
                style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
              >
                <Text style={{ fontSize: 10, color: tokens().accentBg }}>{tr("team.p2.writeCloudFile")}</Text>
              </Button>
            </View>
          </If>

          <If when={ownerPrivateProjects().length > 0}>
            <View style={{ gap: 3 }}>
              <Each of={ownerPrivateProjects()} key={(p) => p.id}>
                {(p) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{`${p().icon} ${p().title}`}</Text>
                    <Button
                      onPress={() => {
                        const sp = resolveSpaceId();
                        if (!sp) return;
                        void manageGoalAndProjectP2Action(
                          connectionMode(),
                          credentials(),
                          { kind: "private-projects-join", spaceId: sp, projectId: p().id },
                          refreshCurrentCredentials,
                        );
                      }}
                      style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                    >
                      <Text style={{ fontSize: 9, color: tokens().accentBg }}>
                        {p().is_member ? tr("team.p2.joined") : tr("team.p2.join")}
                      </Text>
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={projectSshBrowseEntries()}>
            {(b) => (
              <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                {`SSH ${b().path}: ${b().entries.map((e) => e.name).join(", ")}`}
              </Text>
            )}
          </If>

          <If when={projectFileContentPreview()}>
            {(prev) => (
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                {`${prev().path} (${Object.keys(projectGitSizesByResource()).length}): ${prev().content.slice(0, 60)}`}
              </Text>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}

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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.rotateVcsWebhook")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.workflowBrief")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.saveHandoff")}</Text>
            </Button>
            <Button
              testID="space-p2-guest-portal-btn"
              onPress={() => {
                const sp = resolveSpaceId();
                if (!sp) return;
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "guest-projects-catalog", spaceId: sp }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "guest-portal-load", spaceId: sp }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>{tr("team.p2.guestPortal")}</Text>
            </Button>
            <Button
              testID="space-p2-reorder-pins-btn"
              onPress={async () => {
                const sp = resolveSpaceId();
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.reorderPins")}</Text>
            </Button>
            <Button
              testID="space-p2-load-share-links-btn"
              onPress={() => {
                const sp = resolveSpaceId();
                if (!sp) return;
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "share-links-load", spaceId: sp },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                {`${tr("team.p2.shareLinks")} (${spaceShareLinks().length})`}
              </Text>
            </Button>
            <Button
              testID="space-p2-leave-btn"
              onPress={async () => {
                const sp = resolveSpaceId();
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.p2.leaveSpace")}</Text>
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
                  <Text style={{ fontSize: 9, color: tokens().textPrimary }}>{wf().name}</Text>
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
                    <Text style={{ fontSize: 9, color: tokens().textSecondary }}>{st().name}</Text>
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
                  <Text style={{ fontSize: 9, color: tokens().info }}>{`@${emp().display_name}`}</Text>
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
              borderRadius: 5,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 10,
              color: tokens().textPrimary,
            }}
          />

          <If when={spaceShareLinks().length > 0}>
            <View style={{ gap: 4 }}>
              <Each of={spaceShareLinks()} key={(sl) => sl.id}>
                {(sl) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 5, borderRadius: 5, backgroundColor: tokens().surfaceCard }}>
                    <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                      {`${sl().code} (${sl().role})`}
                    </Text>
                    <Button
                      testID={`space-p2-revoke-link-${sl().id}`}
                      onPress={async () => {
                        const sp = resolveSpaceId();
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
                      <Text style={{ fontSize: 9, color: tokens().destructive }}>{tr("team.p2.revoke")}</Text>
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={Boolean(activeWorkflowBriefPreview())}>
            <Text style={{ fontSize: 10, color: tokens().info }}>{activeWorkflowBriefPreview()}</Text>
          </If>
          <If when={guestSpacePreview()}>
            {(gp) => (
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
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
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 10,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="tpl-p2-publish-btn"
              onPress={async () => {
                const sp = resolveSpaceId();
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
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentFg }}>{tr("team.p2.publish")}</Text>
            </Button>
            <Button
              testID="tpl-p2-installs-btn"
              onPress={() => {
                const sp = resolveSpaceId();
                if (!sp) return;
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "template-installs", spaceId: sp }, refreshCurrentCredentials);
                const tplId = effectiveTemplateId();
                if (tplId) {
                  void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "template-detail", templateId: tplId }, refreshCurrentCredentials);
                }
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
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
                  borderRadius: 5,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 10,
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("team.p2.newVersion")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.p2.withdraw")}</Text>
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
            style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
          >
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.p2.inspectDelivery")}</Text>
          </Button>
          <If when={activeAutopilotRunDetail()}>
            {(d) => (
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                {`${String(d().id ?? "")}: ${String(d().raw_body ?? "")}`}
              </Text>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
