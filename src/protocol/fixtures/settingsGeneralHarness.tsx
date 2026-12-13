/**
 * Headless test harness for M5 Batch 1 Settings components:
 *   - `NotificationSection` (3-way ChibiNotifyMode + reactive hint text)
 *   - `WindowBehaviorSection` (reactive platform switching: windows / macos / linux; zero keepAwake)
 *   - `LinkOpenSection` (Rule-20 override badge + RotateCcw reset + toast)
 */
import { mount, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { AppToastHost } from "../../components/ui";
import { LinkOpenSection } from "../../features/settings/LinkOpenSection";
import { NotificationSection } from "../../features/settings/NotificationSection";
import { WindowBehaviorSection } from "../../features/settings/WindowBehaviorSection";
import {
  resetSettingsGeneralPrefs,
  type SettingsDesktopPlatform,
} from "../../features/settings/settingsGeneralModel";

resetSettingsGeneralPrefs();

function HarnessRoot() {
  const plat = signal<SettingsDesktopPlatform>("windows");

  return (
    <View testID="m5-batch1-harness" style={{ width: "100%", height: "100%", padding: 14, gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <Button testID="harness-plat-windows" onPress={() => plat.set("windows")}>
          <Text>Windows</Text>
        </Button>
        <Button testID="harness-plat-macos" onPress={() => plat.set("macos")}>
          <Text>macOS</Text>
        </Button>
        <Button testID="harness-plat-linux" onPress={() => plat.set("linux")}>
          <Text>Linux</Text>
        </Button>
      </View>

      <NotificationSection />
      <WindowBehaviorSection platform={plat()} />
      <LinkOpenSection />

      <AppToastHost />
    </View>
  );
}

mount(() => <HarnessRoot />);
