import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { requestConfirm, showToast } from "../../../components/ui";
import { tr } from "../../../i18n";
import {
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  resolveActiveSpaceId,
  sshHosts,
} from "../../../state/appStore";
import { projectFilesByResource, projectResourcesByProject } from "../../../state/teamP1Store";
import {
  goalMergeProtectionByGoal,
  manageGoalAndProjectP2Action,
  ownerPrivateProjects,
  projectFileContentPreview,
  projectGitSizesByResource,
  projectSshBrowseEntries,
  projectSubscribedById,
} from "../../../state/teamP2Store";
import { spaceWorkflows } from "../../../state/teamSpaceSettingsStore";
import { spaceProjects } from "../../../state/teamStore";
import { activeTheme } from "../../../theme/themeStore";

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
    <View testID={`team-p2-${props.mode}-${props.targetId}`} style={{ gap: 6, padding: 8, borderRadius: 8, backgroundColor: tokens().surfaceCard }}>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 12, color: tokens().accentBg }}>{tr("team.p2.mergeProtection")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.refreshDetail")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.setDoneCriteria")}</Text>
            </Button>
          </View>
          <If when={(goalMergeProtectionByGoal()[props.targetId]?.length ?? 0) > 0}>
            <Each of={goalMergeProtectionByGoal()[props.targetId] ?? []} key={(g) => g.project_id}>
              {(mp) => (
                <Text style={{ fontSize: 12, color: mp().state === "protected" ? tokens().success : tokens().warning }}>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: subscribed() ? tokens().accentSoft : tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.workflowDryRun")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().warning }}>{tr("orca.archive")}</Text>
            </Button>
            <Button
              onPress={() => {
                const sp = resolveActiveSpaceId();
                if (!sp) return;
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-detail", projectId: props.targetId }, refreshCurrentCredentials);
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-prefs-load", spaceId: sp }, refreshCurrentCredentials);
                void manageGoalAndProjectP2Action(connectionMode(), credentials(), { kind: "project-prefs-save", spaceId: sp, prefs: { sort: "name", dir: "asc", mode: "table", group: "none" } }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.saveViewPrefs")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.markInProgress")}</Text>
            </Button>
            <Button
              testID="proj-p2-private-btn"
              onPress={() => {
                const sp = resolveActiveSpaceId();
                if (!sp) return;
                void manageGoalAndProjectP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "private-projects-list", spaceId: sp },
                  refreshCurrentCredentials,
                );
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.privateProjects")}</Text>
            </Button>
            <Button
              testID="proj-p2-ssh-browse-btn"
              onPress={() => {
                const sp = resolveActiveSpaceId();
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.browseSshDirs")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.cloudPreviewSizes")}</Text>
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
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
            </Button>
          </View>

          <If when={sshHosts().length > 1}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
              <Text style={{ fontSize: 11, color: tokens().textTertiary }}>SSH:</Text>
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
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{h().id}</Text>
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
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 12,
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
                style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
              >
                <Text style={{ fontSize: 12, color: tokens().accentBg }}>{tr("team.p2.writeCloudFile")}</Text>
              </Button>
            </View>
          </If>

          <If when={ownerPrivateProjects().length > 0}>
            <View style={{ gap: 3 }}>
              <Each of={ownerPrivateProjects()} key={(p) => p.id}>
                {(p) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{`${p().icon} ${p().title}`}</Text>
                    <Button
                      onPress={() => {
                        const sp = resolveActiveSpaceId();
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
                      <Text style={{ fontSize: 11, color: tokens().accentBg }}>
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
              <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                {`SSH ${b().path}: ${b().entries.map((e) => e.name).join(", ")}`}
              </Text>
            )}
          </If>

          <If when={projectFileContentPreview()}>
            {(prev) => (
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {`${prev().path} (${Object.keys(projectGitSizesByResource()).length}): ${prev().content.slice(0, 60)}`}
              </Text>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
