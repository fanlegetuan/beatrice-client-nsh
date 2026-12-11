import { Scroll, Text, View } from "nsh";
import { Button, Switch, TextView } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  startChatWithEmployee,
  toggleAutopilotInSpace,
  toggleGoalInSpace,
} from "../../state/appStore";
import {
  selectedSkillId,
  spaceAutopilots,
  spaceEmployees,
  spaceGoals,
  spaceProjects,
  spaceSkills,
  spaceSquads,
} from "../../state/teamStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { activeTheme } from "../../theme/themeStore";

export function TeamDirectoryViews() {
  const tokens = () => activeTheme().tokens;
  const activeSkill = () => spaceSkills().find((s) => s.id === selectedSkillId()) ?? spaceSkills()[0] ?? null;

  const cardStyle = () => ({
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 6,
  });

  return (
    <Scroll testID="team-route-panel" style={{ flex: 1, minHeight: 0, padding: 20 }}>
      <View style={{ gap: 14, maxWidth: 860 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: tokens().textPrimary }}>
          {tr(`team.nav.${activeTeamNav()}`)}
        </Text>

        <If when={activeTeamNav() === "goals"}>
          <View testID="team-goals-list" style={{ gap: 10 }}>
            <Each of={spaceGoals()} key={(g) => g.id}>
              {(g) => (
                <View testID={`team-goal-${g().id}`} style={cardStyle()}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                      {g().title}
                    </Text>
                    <Button
                      testID={`team-goal-toggle-${g().id}`}
                      onPress={() => {
                        void toggleGoalInSpace(g().id, g().status === "paused" ? "resume" : "pause");
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 6,
                        backgroundColor: tokens().accentSoft,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                        {g().status === "paused" ? tr("team.goalResume") : tr("team.goalPause")}
                      </Text>
                    </Button>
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
          <View testID="team-projects-list" style={{ gap: 10 }}>
            <Each of={spaceProjects()} key={(p) => p.id}>
              {(p) => (
                <View testID={`team-project-${p().id}`} style={cardStyle()}>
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

        <If when={activeTeamNav() === "autopilots"}>
          <View testID="team-autopilots-list" style={{ gap: 10 }}>
            <Each of={spaceAutopilots()} key={(ap) => ap.id}>
              {(ap) => (
                <View
                  testID={`team-autopilot-${ap().id}`}
                  style={{
                    ...cardStyle(),
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <View style={{ gap: 4 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                      {ap().name}
                    </Text>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {`cron: ${ap().schedule} · ${ap().employee_name} · ${ap().last_run_status}`}
                    </Text>
                  </View>
                  <Switch
                    testID={`autopilot-switch-${ap().id}`}
                    accessibilityLabel={ap().name}
                    checked={ap().enabled}
                    onChange={({ checked }) => {
                      void toggleAutopilotInSpace(ap().id, checked);
                    }}
                    trackStyle={{
                      width: 40,
                      height: 22,
                      borderRadius: 11,
                      padding: 2,
                      backgroundColor: ap().enabled ? tokens().success : tokens().surfaceChip,
                      justifyContent: "center",
                      alignItems: ap().enabled ? "flex-end" : "flex-start",
                    }}
                    thumbStyle={{
                      width: 18,
                      height: 18,
                      borderRadius: 9,
                      backgroundColor: "#ffffff",
                    }}
                  />
                </View>
              )}
            </Each>
          </View>
        </If>

        <If when={activeTeamNav() === "employees"}>
          <View testID="team-employees-list" style={{ gap: 10 }}>
            <Each of={spaceEmployees()} key={(emp) => emp.id}>
              {(emp) => (
                <View
                  testID={`team-employee-${emp().id}`}
                  style={{
                    ...cardStyle(),
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <View style={{ gap: 4 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                      {emp().display_name}
                    </Text>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {`${emp().role} · ${emp().engine} / ${emp().model} · ${emp().status}`}
                    </Text>
                  </View>
                  <Button
                    testID={`team-emp-chat-${emp().id}`}
                    onPress={() => {
                      void startChatWithEmployee(emp());
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 7,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                      {tr("team.chatStart")}
                    </Text>
                  </Button>
                </View>
              )}
            </Each>
          </View>
        </If>

        <If when={activeTeamNav() === "squads"}>
          <View testID="team-squads-list" style={{ gap: 10 }}>
            <Each of={spaceSquads()} key={(sq) => sq.id}>
              {(sq) => (
                <View testID={`team-squad-${sq().id}`} style={cardStyle()}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {sq().name}
                  </Text>
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{sq().description}</Text>
                  <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                    {`Members: ${sq()
                      .member_ids.map((id) => resolveActorName(activeSpaceId(), "employee", id, id))
                      .join(", ")}`}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </If>

        <If when={activeTeamNav() === "skills"}>
          <View testID="team-skills-panel" style={{ gap: 10 }}>
            <Each of={spaceSkills()} key={(sk) => sk.id}>
              {(sk) => (
                <Button
                  testID={`team-skill-${sk().id}`}
                  onPress={() => selectedSkillId.set(sk().id)}
                  style={{
                    ...cardStyle(),
                    borderColor:
                      activeSkill()?.id === sk().id ? tokens().accentBg : tokens().borderSubtle,
                    alignItems: "flex-start",
                  }}
                >
                  <View style={{ gap: 4 }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
                      {sk().name}
                    </Text>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{sk().description}</Text>
                  </View>
                </Button>
              )}
            </Each>
            <If when={activeSkill()}>
              {(skill) => (
                <View style={cardStyle()}>
                  <TextView markdown={skill().content} selectable />
                </View>
              )}
            </If>
          </View>
        </If>
      </View>
    </Scroll>
  );
}
