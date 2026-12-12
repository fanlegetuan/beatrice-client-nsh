import { View, createMotion, effect } from "nsh";
import { MOTION } from "../theme/scale";
import { Icon } from "./Icon";

/**
 * Upstream `components/ui/spinner.tsx`: a loader glyph turning once per `--motion-spinner-cycle`
 * (1000ms), forever. Uses the nsh `spin` loop preset so it runs natively.
 */
export function Spinner(props: { size?: number; color: string; testID?: string }) {
  const size = () => props.size ?? 13;
  const motion = createMotion();
  effect(() => {
    void motion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
    return () => motion.stop();
  });
  return (
    <View
      testID={props.testID}
      style={{ width: size(), height: size(), alignItems: "center", justifyContent: "center", ...motion.style }}
    >
      <Icon name="loader" size={size()} color={props.color} />
    </View>
  );
}
