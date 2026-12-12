import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeTeamNav,
  connectionMode,
  createGoalInSpace,
  createProjectInSpace,
  credentials,
  refreshCurrentCredentials,
  toggleGoalInSpace,
} from "../../state/appStore";
import { spaceGoals, spaceProjects, stepGoalProgressAction } from "../../state/teamStore";
import {
  addProjectMemberAction,
  goalCommentsById,
  goalRunsById,
  openGoalDetailAction,
  openProjectDetailAction,
  postGoalCommentAction,
  projectActivityById,
  projectMembersById,
  projectProgressById,
  removeProjectMemberAction,
  runGoalLifecycleAction,
  selectedGoalDetailId,
  selectedProjectDetailId,
} from "../../state/teamWaveCStore";
import { loadProjectResourcesAction } from "../../state/teamP1Store";
import { activeTheme } from "../../theme/themeStore";
import { ProjectCloudFilesPanel } from "./ProjectCloudFilesPanel";
import { GoalAndProjectP2Controls } from "./TeamOrgP2Panels";

/** Team Goals & Projects views with inline creation & detail drawers (strictly no SVN per ADR-0039). */
export function TeamGoalsProjectsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const newGoalTitle = signal("");
  const newProjName = signal("");
  const goalCommentDraft = signal("");
  const projMemberDraft = signal("");

  const activeGoal = () => spaceGoals().find((g) => g.id === selectedGoalDetailId()) ?? null;
  const activeProject = () => spaceProjects().find((p) => p.id === selectedProjectDetailId()) ?? null;

  async function handleCreateGoal(): Promise<void> {
    if (!newGoalTitle().trim()) return;
    await createGoalInSpace(newGoalTitle());
    newGoalTitle.set("");
  }

  async function handleCreateProject(): Promise<void> {
    if (!newProjName().trim()) return;
    await createProjectInSpace(newProjName());
    newProjName.set("");
  }

  return (
    <View style={{ gap: 14 }}>
      <If when={activeTeamNav() === "goals"}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-new-goal-title"
              value={newGoalTitle()}
              placeholder={tr("team.newGoalPlaceholder")}
              onChange={({ value }) => newGoalTitle.set(value)}
              onSubmit={() => {
                void handleCreateGoal();
              }}
              style={props.inputStyle()}
            />
          </View>
          <Button
            testID="team-new-goal-submit"
            onPress={() => {
              void handleCreateGoal();
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newGoal")}
            </Text>
          </Button>
        </View>

        <View testID="team-goals-list" style={{ gap: 10 }}>
          <Each of={spaceGoals()} key={(g) => g.id}>
            {(g) => (
              <View
                testID={`team-goal-${g().id}`}
                style={{
                  ...props.cardStyle(),
                  borderColor:
                    selectedGoalDetailId() === g().id ? tokens().accentBg : tokens().borderSubtle,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary, flex: 1 }}>
                    {g().title}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <Button
                      testID={`team-goal-detail-btn-${g().id}`}
                      onPress={() => {
                        void openGoalDetailAction(
                          connectionMode(),
                          credentials(),
                          g().id,
                          refreshCurrentCredentials,
                        );
                      }}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("team.details")}</Text>
                    </Button>
                    <Button
                      testID={`team-goal-step-${g().id}`}
                      onPress={() => stepGoalProgressAction(g().id, 10)}
                      style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>+10%</Text>
                    </Button>
                    <Button
                      testID={`team-goal-toggle-${g().id}`}
                      onPress={() => {
                        void toggleGoalInSpace(g().id, g().status === "paused" ? "resume" : "pause");
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentSoft }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                        {g().status === "paused" ? tr("team.goalResume") : tr("team.goalPause")}
                      </Text>
                    </Button>
                  </View>
                </View>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${g().status} · ${g().progress}% · ${g().owner_name}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{g().summary}</Text>
              </View>
            )}
          </Each>
        </View>

        <If when={activeGoal()}>
          {(goal) => {
            const runs = () => goalRunsById()[goal().id] ?? [];
            const comments = () => goalCommentsById()[goal().id] ?? [];
            return (
              <View testID="team-goal-detail-panel" style={{ ...props.cardStyle(), gap: 10 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {`${goal().title} (${goal().status})`}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 5 }}>
                    <Button
                      testID="team-goal-reopen-btn"
                      onPress={() => {
                        void runGoalLifecycleAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          goalId: goal().id,
                          action: "reopen",
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                    >
                      <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.goalReopen")}</Text>
                    </Button>
                    <Button
                      testID="team-goal-cancel-btn"
                      onPress={() => {
                        void runGoalLifecycleAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          goalId: goal().id,
                          action: "cancel",
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().destructive }}
                    >
                      <Text style={{ fontSize: 10, color: tokens().destructive }}>{tr("team.goalCancel")}</Text>
                    </Button>
                  </View>
                </View>

                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.goalRuns")} (${runs().length})`}
                  </Text>
                  <Each of={runs()} key={(r) => r.id}>
                    {(r) => (
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                        {`• [${r().status}] ${r().summary} · ${r().created_at}`}
                      </Text>
                    )}
                  </Each>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.comments")} (${comments().length})`}
                  </Text>
                  <Each of={comments()} key={(c) => c.id}>
                    {(c) => (
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                        {`${c().author_name}: ${c().content} (${c().created_at})`}
                      </Text>
                    )}
                  </Each>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-goal-comment-input"
                        value={goalCommentDraft()}
                        placeholder={tr("team.goalCommentPlaceholder")}
                        onChange={({ value }) => goalCommentDraft.set(value)}
                        style={props.inputStyle()}
                      />
                    </View>
                    <Button
                      testID="team-goal-comment-submit"
                      onPress={() => {
                        void postGoalCommentAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          goalId: goal().id,
                          content: goalCommentDraft(),
                          refreshToken: refreshCurrentCredentials,
                        });
                        goalCommentDraft.set("");
                      }}
                      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 7, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.submitComment")}
                      </Text>
                    </Button>
                  </View>
                </View>
                <GoalAndProjectP2Controls mode="goal" targetId={goal().id} />
              </View>
            );
          }}
        </If>
      </If>

      <If when={activeTeamNav() === "projects"}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-new-project-name"
              value={newProjName()}
              placeholder={tr("team.newProjectPlaceholder")}
              onChange={({ value }) => newProjName.set(value)}
              onSubmit={() => {
                void handleCreateProject();
              }}
              style={props.inputStyle()}
            />
          </View>
          <Button
            testID="team-new-project-submit"
            onPress={() => {
              void handleCreateProject();
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newProject")}
            </Text>
          </Button>
        </View>

        <View testID="team-projects-list" style={{ gap: 10 }}>
          <Each of={spaceProjects()} key={(p) => p.id}>
            {(p) => (
              <View
                testID={`team-project-${p().id}`}
                style={{
                  ...props.cardStyle(),
                  borderColor:
                    selectedProjectDetailId() === p().id ? tokens().accentBg : tokens().borderSubtle,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {p().name}
                  </Text>
                  <Button
                    testID={`team-project-detail-btn-${p().id}`}
                    onPress={() => {
                      void openProjectDetailAction(
                        connectionMode(),
                        credentials(),
                        p().id,
                        refreshCurrentCredentials,
                      );
                      void loadProjectResourcesAction(
                        connectionMode(),
                        credentials(),
                        p().id,
                        refreshCurrentCredentials,
                      );
                    }}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("team.details")}</Text>
                  </Button>
                </View>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${p().status} · Lead: ${p().lead_name} · Issues: ${p().open_issues}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{p().summary}</Text>
              </View>
            )}
          </Each>
        </View>

        <If when={activeProject()}>
          {(proj) => {
            const prog = () =>
              projectProgressById()[proj().id] ?? { total: 0, completed: 0, in_progress: 0, percent: 0 };
            const acts = () => projectActivityById()[proj().id] ?? [];
            const members = () => projectMembersById()[proj().id] ?? [];
            return (
              <View testID="team-project-detail-panel" style={{ ...props.cardStyle(), gap: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                  {`${proj().name} · ${prog().percent}% (${prog().completed}/${prog().total})`}
                </Text>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: tokens().borderSubtle, flexDirection: "row" }}>
                  <View style={{ flexGrow: Math.max(1, prog().percent), height: 6, borderRadius: 3, backgroundColor: tokens().success }} />
                  <View style={{ flexGrow: Math.max(0, 100 - prog().percent), height: 6 }} />
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.projectMembers")} (${members().length})`}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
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
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.settings.addMember")}
                      </Text>
                    </Button>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Each of={members()} key={(m) => m}>
                      {(member) => (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 10,
                            backgroundColor: tokens().surfaceElevated,
                          }}
                        >
                          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{member()}</Text>
                          <Button
                            onPress={() => {
                              void removeProjectMemberAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                projectId: proj().id,
                                userId: member(),
                                refreshToken: refreshCurrentCredentials,
                              });
                            }}
                            style={{ padding: 1 }}
                          >
                            <Icon name="x" size={10} color={tokens().textTertiary} />
                          </Button>
                        </View>
                      )}
                    </Each>
                  </View>
                </View>

                <ProjectCloudFilesPanel projectId={proj().id} />
                <GoalAndProjectP2Controls mode="project" targetId={proj().id} />

                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {tr("team.projectActivity")}
                  </Text>
                  <Each of={acts()} key={(a) => a.id}>
                    {(a) => (
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                        {`• ${a().actor_name}: ${a().summary} (${a().created_at})`}
                      </Text>
                    )}
                  </Each>
                </View>
              </View>
            );
          }}
        </If>
      </If>
    </View>
  );
}
