/**
 * CenteredState — unified centered empty/loading/error placeholder for Right Sidebar panels.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/CenteredState.tsx`
 */
import { createMotion, effect, reduceMotion, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { FONT, MOTION, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

export interface CenteredStateProps {
  testID?: string;
  icon: IconName;
  label: string;
  detail?: string;
  spinning?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

export function CenteredState(props: CenteredStateProps) {
  const tokens = () => activeTheme().tokens;
  const spinMotion = createMotion();

  effect(() => {
    if (props.spinning && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  return (
    <View
      testID={props.testID ?? "rsb-centered-state"}
      style={{
        flex: 1,
        minHeight: 0,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: SPACE["8"],
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          alignItems: "center",
          justifyContent: "center",
          ...spinMotion.style,
        }}
      >
        <Icon
          name={props.icon}
          size={20}
          color={themeColor("text-tertiary", tokens().textTertiary)}
        />
      </View>

      <Text
        style={{
          marginTop: SPACE["3"],
          fontSize: FONT["13"],
          fontWeight: "500",
          textAlign: "center",
          color: themeColor("text-secondary", tokens().textSecondary),
        }}
      >
        {props.label}
      </Text>

      <If when={Boolean(props.detail)}>
        <Text
          style={{
            marginTop: SPACE["1"],
            maxWidth: 280,
            fontSize: FONT.xs,
            lineHeight: 20,
            textAlign: "center",
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {props.detail ?? ""}
        </Text>
      </If>

      <If when={Boolean(props.actionLabel && props.onAction)}>
        <Button
          testID="rsb-centered-state-action"
          onPress={() => props.onAction?.()}
          hoverStyle={{
            backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
          }}
          style={{
            marginTop: SPACE["3"],
            height: 32,
            paddingHorizontal: SPACE["3"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: FONT.xs,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {props.actionLabel ?? ""}
          </Text>
        </Button>
      </If>
    </View>
  );
}
