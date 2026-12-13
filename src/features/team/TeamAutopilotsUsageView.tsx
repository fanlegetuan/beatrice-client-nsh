import { View } from "nsh";
import { activeTeamNav } from "../../state/appStore";
import { SPACE } from "../../theme/scale";
import { TeamAutopilotsView } from "./TeamAutopilotsView";
import { TeamUsageView } from "./TeamUsageView";

/** Thin router delegating Team Autopilots (`M6:team/AutopilotsPage`) and Usage (`M6:team/UsagePage`). */
export function TeamAutopilotsUsageView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  return (
    <View style={{ gap: SPACE["3.5"] }}>
      <If when={activeTeamNav() === "autopilots"}>
        <TeamAutopilotsView cardStyle={props.cardStyle} inputStyle={props.inputStyle} />
      </If>
      <If when={activeTeamNav() === "usage"}>
        <TeamUsageView cardStyle={props.cardStyle} />
      </If>
    </View>
  );
}
