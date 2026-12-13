import { View } from "nsh";
import { activeTeamNav } from "../../state/appStore";
import { SPACE } from "../../theme/scale";
import { TeamEmployeesView } from "./TeamEmployeesView";
import { TeamSkillsView } from "./TeamSkillsView";
import { TeamSquadsView } from "./TeamSquadsView";

/** Thin router delegating Team Employees (`M6:team/EmployeesPage`), Squads (`M6:team/SquadsPage`), and Skills (`M6:team/SkillsPage`). */
export function TeamAiDirectoryView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  return (
    <View style={{ gap: SPACE["3.5"] }}>
      <If when={activeTeamNav() === "employees"}>
        <TeamEmployeesView cardStyle={props.cardStyle} inputStyle={props.inputStyle} />
      </If>
      <If when={activeTeamNav() === "squads"}>
        <TeamSquadsView cardStyle={props.cardStyle} inputStyle={props.inputStyle} />
      </If>
      <If when={activeTeamNav() === "skills"}>
        <TeamSkillsView cardStyle={props.cardStyle} inputStyle={props.inputStyle} />
      </If>
    </View>
  );
}
