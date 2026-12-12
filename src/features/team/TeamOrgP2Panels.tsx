import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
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
  spaceTemplateInstalls,
  squadMembersStatusById,
} from "../../state/teamP2Store";
import { activeTheme } from "../../theme/themeStore";

/** Employee P2 lifecycle actions: Disk Usage, Cancel Tasks, Transfer, Delete, Default Assistant Setup & AI Draft Sessions. */
export function EmployeeOrgP2Actions(props: { employeeId: string }) {
  const tokens = () => activeTheme().tokens;
  const transferUidDraft = signal("");
  const draftPrompt = signal("");
  const spaceId = () => activeSpaceId() || "space-eng";
  const diskBytes = () => employeeDiskUsageById()[props.employeeId];

  return (
    <View testID={`emp-p2-actions-${props.employeeId}`} style={{ gap: 8, padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
      <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
        Employee Operations & AI Draft Builder
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
        <Button
          testID="emp-p2-disk-usage-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "disk-usage", employeeId: props.employeeId }, refreshCurrentCredentials);
            showToast({ title: `Disk usage: ${msg}`, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
            {diskBytes() != null ? `Disk: ${(diskBytes()! / 1_048_576).toFixed(1)} MB` : "Disk Usage"}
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
          <Text style={{ fontSize: 10, color: tokens().warning }}>Cancel Tasks</Text>
        </Button>
        <Button
          testID="emp-p2-ensure-default-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              { kind: "ensure-beatrice", spaceId: spaceId(), engine: "claude", language: "zh" },
              refreshCurrentCredentials,
            );
            showToast({ title: msg, tone: "success" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentSoft }}
        >
          <Text style={{ fontSize: 10, color: tokens().accentBg }}>{`Setup ${tr("app.title")} Agent`}</Text>
        </Button>
        <Button
          testID="emp-p2-detail-btn"
          onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "detail", employeeId: props.employeeId }, refreshCurrentCredentials)}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Refresh Detail</Text>
        </Button>
        <Button
          testID="emp-p2-delete-btn"
          onPress={async () => {
            const msg = await manageEmployeeP2Action(connectionMode(), credentials(), { kind: "delete", employeeId: props.employeeId }, refreshCurrentCredentials);
            showToast({ title: msg, tone: "info" });
          }}
          style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().destructive }}>Delete</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="emp-p2-transfer-input"
            value={transferUidDraft()}
            placeholder="Transfer owner user_id…"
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
          <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Transfer</Text>
        </Button>
      </View>

      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="emp-p2-draft-input"
            value={draftPrompt()}
            placeholder="Describe a new employee for AI Draft Assistant…"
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
            if (!draftPrompt().trim()) return;
            await manageEmployeeP2Action(
              connectionMode(),
              credentials(),
              { kind: "draft-send", spaceId: spaceId(), message: draftPrompt().trim(), engine: "claude", model: "claude-sonnet-4-6", sessionId: activeDraftSession()?.id },
              refreshCurrentCredentials,
            );
            draftPrompt.set("");
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 10, color: tokens().accentFg }}>AI Draft</Text>
        </Button>
        <Button
          testID="emp-p2-draft-list-btn"
          onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-list", spaceId: spaceId() }, refreshCurrentCredentials)}
          style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
        >
          <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{`Sessions (${employeeDraftSessions().length})`}</Text>
        </Button>
      </View>

      <If when={activeDraftSession()}>
        {(ds) => (
          <View style={{ padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceCard, gap: 4 }}>
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{ds().reply || `Draft #${ds().id}`}</Text>
            <View style={{ flexDirection: "row", gap: 5 }}>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-save", sessionId: ds().id, draft: ds().draft }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
              >
                <Text style={{ fontSize: 9, color: tokens().accentBg }}>Save Draft</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-cancel", spaceId: spaceId(), turnId: ds().turnId || ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 9, color: tokens().warning }}>Cancel Turn</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-open", sessionId: ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 9, color: tokens().textSecondary }}>Reload</Text>
              </Button>
              <Button
                onPress={() => void manageEmployeeP2Action(connectionMode(), credentials(), { kind: "draft-delete", sessionId: ds().id }, refreshCurrentCredentials)}
                style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 9, color: tokens().destructive }}>Delete</Text>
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
  const spaceId = () => activeSpaceId() || "space-eng";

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
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>Member Status</Text>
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
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Refresh</Text>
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
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Leader Mode</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-delete", squadId: props.targetId, permanent: false },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>Archive Squad</Text>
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
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Refresh Source</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-update", skillId: props.targetId, content: "# Updated Skill", expectedVersion: 1 },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>PUT Save</Text>
            </Button>
            <Button
              onPress={() => {
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-detail", skillId: props.targetId }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-version", skillId: props.targetId, versionId: 1 }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-label", skillId: props.targetId, labelId: "lbl-1", remove: false }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Inspect / Tag</Text>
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
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>{`Server Local (${myServerLocalSkills().length})`}</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-delete", skillId: props.targetId },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>Delete</Text>
            </Button>
          </View>
          <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="skill-p2-import-url"
                value={importUrlDraft()}
                placeholder="Import skill from Git/Archive URL…"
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
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Fetch Info</Text>
            </Button>
            <Button
              testID="skill-p2-import-url-btn"
              onPress={async () => {
                if (!importUrlDraft().trim()) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-import-url", spaceId: spaceId(), url: importUrlDraft().trim() },
                  refreshCurrentCredentials,
                );
                importUrlDraft.set("");
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentFg }}>Import URL</Text>
            </Button>
            <If when={myServerLocalSkills().length > 0}>
              <Button
                testID="skill-p2-import-local-btn"
                onPress={async () => {
                  const first = myServerLocalSkills()[0];
                  if (!first) return;
                  const msg = await manageSquadSkillTemplateSpaceP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "skill-import-local", spaceId: spaceId(), path: first.path },
                    refreshCurrentCredentials,
                  );
                  showToast({ title: msg, tone: "success" });
                }}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Import Local</Text>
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
  const spaceId = () => activeSpaceId() || "space-eng";
  const subscribed = () => Boolean(projectSubscribedById()[props.targetId]);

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
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>Merge Protection</Text>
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
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Sync Detail</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "goal-patch", goalId: props.targetId, patch: { done_when: "All parity verification gates pass" } },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Set Done Criteria</Text>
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
                {subscribed() ? "Subscribed" : "Subscribe"}
              </Text>
            </Button>
            <Button
              testID="proj-p2-workflow-btn"
              onPress={async () => {
                const msg = await manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "project-workflow", projectId: props.targetId, workflowId: null, dryRun: true },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Workflow Dry-Run</Text>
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
              <Text style={{ fontSize: 10, color: tokens().warning }}>Archive</Text>
            </Button>
            <Button
              onPress={() => {
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-detail", projectId: props.targetId }, refreshCurrentCredentials);
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-prefs-load", spaceId: spaceId() }, refreshCurrentCredentials);
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-prefs-save", spaceId: spaceId(), prefs: { sort: "name", dir: "asc", mode: "table", group: "none" } }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Save View Prefs</Text>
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
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Mark In Progress</Text>
            </Button>
            <Button
              testID="proj-p2-private-btn"
              onPress={() =>
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "private-projects-list", spaceId: spaceId() },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Private Projects</Text>
            </Button>
            <Button
              testID="proj-p2-ssh-browse-btn"
              onPress={() =>
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "project-ssh-browse", spaceId: spaceId(), path: "/", sourceHostId: "dev-227" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Browse SSH Dirs</Text>
            </Button>
            <Button
              onPress={async () => {
                const resId = props.resourceId || "res-demo-shared";
                await manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "resource-content-get", resourceId: resId, path: "README.md" }, refreshCurrentCredentials);
                await manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "resource-content-put", resourceId: resId, path: "notes.md", text: "# Notes\n" }, refreshCurrentCredentials);
                await manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "resource-git-sizes", resourceId: resId, paths: ["README.md"] }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Cloud Preview & Sizes</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-delete", projectId: props.targetId }, refreshCurrentCredentials);
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>Delete</Text>
            </Button>
          </View>

          <If when={ownerPrivateProjects().length > 0}>
            <View style={{ gap: 3 }}>
              <Each of={ownerPrivateProjects()} key={(p) => p.id}>
                {(p) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{`${p().icon} ${p().title}`}</Text>
                    <Button
                      onPress={() =>
                        void manageGoalAndProjectP2Action(
                          connectionMode(),
                          credentials(),
                          { kind: "private-projects-join", spaceId: spaceId(), projectId: p().id },
                          refreshCurrentCredentials,
                        )
                      }
                      style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                    >
                      <Text style={{ fontSize: 9, color: tokens().accentBg }}>{p().is_member ? "Joined" : "Join"}</Text>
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
                {`${prev().path} (${Object.keys(projectGitSizesByResource()).length} size map): ${prev().content.slice(0, 60)}`}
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
  const spaceId = () => activeSpaceId() || "space-eng";
  const tplNameDraft = signal("");

  return (
    <View testID={`team-p2-${props.mode}-controls`} style={{ gap: 6, padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
      <If when={props.mode === "space"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="space-p2-rotate-vcs-btn"
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "vcs-rotate-webhook", connId: props.targetId || "vcs-demo-1" },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Rotate VCS Webhook</Text>
            </Button>
            <Button
              testID="space-p2-wf-brief-btn"
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "workflow-brief", workflowId: "wf-1", statusKey: "in_review", instructions: "Verify tests and diff" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Workflow Brief</Text>
            </Button>
            <Button
              testID="space-p2-wf-handoff-save-btn"
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "workflow-handoff-save", workflowId: "wf-1", statusKey: "in_review", instructions: "Verify tests and diff" },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Save Handoff</Text>
            </Button>
            <Button
              testID="space-p2-guest-portal-btn"
              onPress={() => {
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "guest-projects-catalog", spaceId: spaceId() }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "guest-portal-load", spaceId: spaceId() }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentBg }}>Guest Portal</Text>
            </Button>
            <Button
              onPress={() => {
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "pins-reorder", spaceId: spaceId(), items: [{ id: "pin-1", position: 1 }] }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "share-link-revoke", spaceId: spaceId(), linkId: "sl-1" }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>Reorder Pins / Revoke Link</Text>
            </Button>
            <Button
              testID="space-p2-leave-btn"
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "space-leave", spaceId: spaceId() },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>Leave Space</Text>
            </Button>
          </View>
          <If when={Boolean(activeWorkflowBriefPreview())}>
            <Text style={{ fontSize: 10, color: tokens().info }}>{activeWorkflowBriefPreview()}</Text>
          </If>
          <If when={guestSpacePreview()}>
            {(gp) => (
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                {`Guest Portal (${spaceGuestProjectsCatalog().length} catalog): ${gp().projects.length} projects, ${gp().issues.length} issues, ${gp().notices.length} notices`}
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
                placeholder="Publish space template name…"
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
                const name = tplNameDraft().trim() || "Space Blueprint";
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "template-publish", spaceId: spaceId(), name, description: "Published from space settings" },
                  refreshCurrentCredentials,
                );
                tplNameDraft.set("");
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 10, color: tokens().accentFg }}>Publish</Text>
            </Button>
            <Button
              testID="tpl-p2-installs-btn"
              onPress={() => {
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "template-installs", spaceId: spaceId() }, refreshCurrentCredentials);
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "template-detail", templateId: props.targetId || "tpl-1" }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{`Installs (${spaceTemplateInstalls().length})`}</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "template-version", templateId: props.targetId || "tpl-1", name: "v2", description: "Updated version" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>New Version</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "template-withdraw", templateId: props.targetId || "tpl-1" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 10, color: tokens().destructive }}>Withdraw</Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={props.mode === "autopilot"}>
        <View style={{ gap: 5 }}>
          <Button
            testID="autopilot-p2-delivery-btn"
            onPress={() =>
              void manageSquadSkillTemplateSpaceP2Action(
                connectionMode(),
                credentials(),
                { kind: "autopilot-run-detail", autopilotId: props.targetId || "auto-1", runId: "arun-1" },
                refreshCurrentCredentials,
              )
            }
            style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
          >
            <Text style={{ fontSize: 10, color: tokens().textPrimary }}>Inspect Delivery Payload</Text>
          </Button>
          <If when={activeAutopilotRunDetail()}>
            {(d) => (
              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                {`Delivery ${String(d().id ?? "")}: ${String(d().raw_body ?? "")}`}
              </Text>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
