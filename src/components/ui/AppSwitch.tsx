import { Switch } from "nsh/base";
import { activeTheme, themeColor } from "../../theme/themeStore";

export interface AppSwitchProps {
  testID?: string;
  checked: boolean;
  accessibilityLabel?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Upstream `components/ui/switch.tsx`: 36x20 track (`h-5 w-9`, 2px inset), 16px round thumb,
 * `--switch-track-on/off` + `--switch-thumb-on/off` theme colours.
 */
export function AppSwitch(props: AppSwitchProps) {
  const tokens = () => activeTheme().tokens;
  return (
    <Switch
      testID={props.testID}
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      onChange={({ checked }) => props.onChange(checked)}
      trackStyle={{
        width: 36,
        height: 20,
        borderRadius: 10,
        padding: 2,
        backgroundColor: props.checked
          ? themeColor("switch-track-on", tokens().success)
          : themeColor("switch-track-off", tokens().surfaceChip),
        justifyContent: "center",
        alignItems: props.checked ? "flex-end" : "flex-start",
      }}
      thumbStyle={{
        width: 16,
        height: 16,
        borderRadius: 8,
        backgroundColor: props.checked
          ? themeColor("switch-thumb-on", "#ffffff")
          : themeColor("switch-thumb-off", "#ffffff"),
      }}
    />
  );
}
