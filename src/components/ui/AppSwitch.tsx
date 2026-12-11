import { Switch } from "nsh/base";
import { activeTheme } from "../../theme/themeStore";

export interface AppSwitchProps {
  testID?: string;
  checked: boolean;
  accessibilityLabel?: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** Standard 40x22 Beatrice toggle switch backed by `nsh/base` Switch and synced theme tokens. */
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
        width: 40,
        height: 22,
        borderRadius: 11,
        padding: 2,
        backgroundColor: props.checked ? tokens().success : tokens().surfaceChip,
        justifyContent: "center",
        alignItems: props.checked ? "flex-end" : "flex-start",
      }}
      thumbStyle={{
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: "#ffffff",
      }}
    />
  );
}
