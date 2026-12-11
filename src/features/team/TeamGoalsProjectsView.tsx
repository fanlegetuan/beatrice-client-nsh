import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeTeamNav,
  createGoalInSpace,
  createProjectInSpace,
  toggleGoalInSpace,
} from "../../state/appStore";
import { spaceGoals, spaceProjects, stepGoalProgressAction } from "../../state/teamStore";
import { activeTheme } from "../../theme/themeStore";

/** Team Goals & Projects views with inline creation (strictly no SVN per ADR-0039). */
export function TeamGoalsProjectsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const newGoalTitle = signal("");
  const newProjName = signal("");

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
              <View testID={`team-goal-${g().id}`} style={props.cardStyle()}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {g().title}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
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
              <View testID={`team-project-${p().id}`} style={props.cardStyle()}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                  {p().name}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {`${p().status} · Lead: ${p().lead_name} · Issues: ${p().open_issues}`}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{p().summary}</Text>
              </View>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
