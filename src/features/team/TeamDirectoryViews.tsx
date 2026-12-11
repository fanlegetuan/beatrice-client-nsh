import { Scroll, Text, View } from "nsh";
import { tr } from "../../i18n";
import { activeTeamNav } from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { TeamAiDirectoryView } from "./TeamAiDirectoryView";
import { TeamAutopilotsUsageView } from "./TeamAutopilotsUsageView";
import { TeamGoalsProjectsView } from "./TeamGoalsProjectsView";
import { TeamTemplatesView } from "./TeamTemplatesView";

/** Router view for Team secondary routes (goals, projects, autopilots, usage, employees, squads, skills, templates). */
export function TeamDirectoryViews() {
  const tokens = () => activeTheme().tokens;

  const cardStyle = () => ({
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 6,
  });

  const inputStyle = () => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 12,
    color: tokens().textPrimary,
    placeholderColor: tokens().textTertiary,
    caretColor: tokens().accentBg,
  });

  return (
    <Scroll testID="team-route-panel" style={{ flex: 1, minHeight: 0, padding: 20 }}>
      <View style={{ gap: 14, maxWidth: 880 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: tokens().textPrimary }}>
          {tr(`team.nav.${activeTeamNav()}`)}
        </Text>

        <If when={activeTeamNav() === "goals" || activeTeamNav() === "projects"}>
          <TeamGoalsProjectsView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>

        <If when={activeTeamNav() === "autopilots" || activeTeamNav() === "usage"}>
          <TeamAutopilotsUsageView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>

        <If
          when={
            activeTeamNav() === "employees" ||
            activeTeamNav() === "squads" ||
            activeTeamNav() === "skills"
          }
        >
          <TeamAiDirectoryView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>

        <If when={activeTeamNav() === "templates"}>
          <TeamTemplatesView cardStyle={cardStyle} />
        </If>
      </View>
    </Scroll>
  );
}
