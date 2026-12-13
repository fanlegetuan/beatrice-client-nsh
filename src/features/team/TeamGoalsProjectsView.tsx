import { View } from "nsh";
import { activeTeamNav } from "../../state/appStore";
import { TeamGoalsView } from "./TeamGoalsView";
import { TeamProjectsView } from "./TeamProjectsView";

/** Team Goals (`M6:team/GoalsPage`) & Projects (`M6:team/ProjectsPage`, zero SVN per ADR-0039) router. */
export function TeamGoalsProjectsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  return (
    <View>
      <If when={activeTeamNav() === "goals"}>
        <TeamGoalsView cardStyle={props.cardStyle} inputStyle={props.inputStyle} />
      </If>
      <If when={activeTeamNav() === "projects"}>
        <TeamProjectsView cardStyle={props.cardStyle} inputStyle={props.inputStyle} />
      </If>
    </View>
  );
}
