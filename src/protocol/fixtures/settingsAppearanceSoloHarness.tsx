/**
 * Headless test harness for M5 Batch 2 Settings components:
 *   - `AppearanceFontsSection` (`FontFamilyPicker` + Slider/Input font sizes + resets)
 *   - `LayoutResetControl` (default reset + simulated failure toast path)
 *   - `SoloTaskPreferencesSection` (default project + idle archive days)
 */
import { mount, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { AppToastHost } from "../../components/ui";
import { AppearanceFontsSection } from "../../features/settings/AppearanceFontsSection";
import { LayoutResetControl } from "../../features/settings/LayoutResetControl";
import { SoloTaskPreferencesSection } from "../../features/settings/SoloTaskPreferencesSection";
import { resetSettingsAppearanceSoloPrefs } from "../../features/settings/settingsAppearanceSoloModel";
import { workspaces } from "../../state/app/coreSignals";

resetSettingsAppearanceSoloPrefs();
workspaces.set([
  {
    id: "ws-alpha",
    name: "alpha-project",
    kind: "awb",
    rootUri: "awb://alpha-project",
    updatedAt: Date.now(),
  },
  {
    id: "ws-beta",
    name: "beta-ssh",
    kind: "ssh",
    rootUri: "ssh://dev-box/srv/beta",
    updatedAt: Date.now(),
  },
]);

function HarnessRoot() {
  const simulateFail = signal(false);
  const sweepCount = signal(0);

  return (
    <View testID="m5-batch2-harness" style={{ width: "100%", height: "100%" }}>
      <Scroll style={{ flex: 1 }}>
        <View style={{ padding: 14, gap: 14 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Button
              testID="harness-toggle-reset-fail"
              onPress={() => simulateFail.set(!simulateFail())}
            >
              <Text>{simulateFail() ? "fail:on" : "fail:off"}</Text>
            </Button>
            <Text testID="harness-sweep-count">{`sweeps:${sweepCount()}`}</Text>
          </View>

          <LayoutResetControl
            onReset={simulateFail() ? async () => ({ persisted: false }) : undefined}
          />

          <SoloTaskPreferencesSection
            onIdleArchiveDaysChanged={() => sweepCount.set(sweepCount() + 1)}
          />

          <AppearanceFontsSection />
        </View>
      </Scroll>
      <AppToastHost />
    </View>
  );
}

mount(() => <HarnessRoot />);
