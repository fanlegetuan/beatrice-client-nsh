import { Scroll, View, mount, signal } from "nsh";
import { Button } from "nsh/base";
import { AppToastHost, ConfirmDialogHost } from "../../components/ui";
import { activeSpaceId, connectionMode } from "../../state/appStore";
import { seedDemoTeamP1State } from "../../state/teamP1Store";
import { seedDemoTeamP2State } from "../../state/teamP2Store";
import { seedDemoTeamSpaceSettings } from "../../state/teamSpaceSettingsStore";
import { seedDemoTeamDomain } from "../../state/teamStore";
import { seedDemoTeamWaveC } from "../../state/teamWaveCStore";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { TeamAutopilotsView } from "../../features/team/TeamAutopilotsView";
import { TeamGoalsView } from "../../features/team/TeamGoalsView";
import { TeamProjectsView } from "../../features/team/TeamProjectsView";
import { TeamSkillsView } from "../../features/team/TeamSkillsView";
import { TeamSquadsView } from "../../features/team/TeamSquadsView";
import { TeamUsageView } from "../../features/team/TeamUsageView";
import { resetOrgPagesPrefs } from "../../features/team/orgPagesModel";

type OrgTab = "goals" | "projects" | "autopilots" | "usage" | "squads" | "skills";
const tab = signal<OrgTab>("goals");

function seedAll(): void {
  connectionMode.set("demo");
  activeSpaceId.set("space-eng");
  resetOrgPagesPrefs();
  seedDemoTeamDomain("space-eng");
  seedDemoTeamSpaceSettings("space-eng");
  seedDemoTeamWaveC();
  seedDemoTeamP1State();
  seedDemoTeamP2State();
}

seedAll();

function HarnessRoot() {
  const tokens = () => activeTheme().tokens;
  const cardStyle = () => ({
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 8,
  });
  const inputStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 13,
    color: tokens().textPrimary,
  });

  return (
    <View
      testID="h-org-root"
      style={{ flex: 1, minHeight: 0, backgroundColor: themeColor("content-area", tokens().surfaceElevated) }}
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, padding: 8 }}>
        {(["goals", "projects", "autopilots", "usage", "squads", "skills"] as const).map((t) => (
          <Button testID={`h-org-tab-${t}`} onPress={() => tab.set(t)}>
            {t}
          </Button>
        ))}
        <Button testID="h-org-reset" onPress={seedAll}>
          Reset
        </Button>
      </View>

      <Scroll style={{ flex: 1, padding: 12 }}>
        <If when={tab() === "goals"}>
          <TeamGoalsView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>
        <If when={tab() === "projects"}>
          <TeamProjectsView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>
        <If when={tab() === "autopilots"}>
          <TeamAutopilotsView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>
        <If when={tab() === "usage"}>
          <TeamUsageView cardStyle={cardStyle} />
        </If>
        <If when={tab() === "squads"}>
          <TeamSquadsView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>
        <If when={tab() === "skills"}>
          <TeamSkillsView cardStyle={cardStyle} inputStyle={inputStyle} />
        </If>
      </Scroll>

      <ConfirmDialogHost />
      <AppToastHost />
    </View>
  );
}

mount(() => <HarnessRoot />, { title: "Team Org Pages Harness", width: 1280, height: 860 });
