import { Text, View, mount, signal } from "nsh";
import { Button } from "nsh/base";
import { notificationPermissionState } from "../../app/notificationsController";
import { openWindowsCloseBehaviorPrompt, resetTrayControllerState } from "../../app/trayController";
import { availableAppUpdate, updaterError, updaterStatus } from "../../app/updaterModel";
import { WindowsCloseBehaviorDialog } from "../../components/layout/WindowsCloseBehaviorDialog";
import { SplashScreen } from "../../components/splash/SplashScreen";
import {
  appBootstrapHydrated,
  appHasPersistedSessionHint,
  splashPhaseFixture,
  type SplashPhaseFixtureValue,
} from "../../components/splash/splashModel";
import { AppToastHost, ConfirmDialogHost } from "../../components/ui";
import { AppUpdaterCard } from "../../features/settings/AppUpdaterCard";
import { NotificationSection } from "../../features/settings/NotificationSection";
import { resetSettingsGeneralPrefs } from "../../features/settings/settingsGeneralModel";
import { TeamOnboardingView } from "../../features/team/TeamOnboardingView";
import {
  openTeamOnboarding,
  resetTeamOnboardingState,
  teamOnboardingOpen,
} from "../../features/team/teamOnboardingModel";
import { initI18n } from "../../i18n";
import { capabilitiesByEngine, connectionMode, spaces } from "../../state/appStore";
import { seedDemoTeamWaveC } from "../../state/teamWaveCStore";
import { activeTheme } from "../../theme/themeStore";

initI18n();

const activePanel = signal<"updater" | "notifications" | "splash" | "splash-live" | "onboarding">("updater");
const forceSplash = signal(false);

function seedDemoM7(): void {
  connectionMode.set("demo");
  appBootstrapHydrated.set(true);
  appHasPersistedSessionHint.set(false);
  splashPhaseFixture.set(null);
  forceSplash.set(false);
  resetTeamOnboardingState();
  resetTrayControllerState();
  resetSettingsGeneralPrefs();
  notificationPermissionState.set("default");
  spaces.set([]);
  capabilitiesByEngine.set({
    "claude-code": {
      engine: "claude-code",
      defaultModel: "claude-sonnet-4-6",
      availableModels: [
        { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6", engine: "claude-code" },
        { id: "claude-opus-4-6", label: "Claude Opus 4.6", engine: "claude-code" },
      ],
      permissionModes: ["default", "acceptEdits", "plan"],
      hasFastMode: true,
      effortLevels: ["low", "medium", "high"],
    },
    codex: {
      engine: "codex",
      defaultModel: "gpt-5.4",
      availableModels: [{ id: "gpt-5.4", label: "GPT-5.4", engine: "codex" }],
      permissionModes: ["default", "acceptEdits", "plan"],
      hasFastMode: true,
      effortLevels: ["low", "medium", "high"],
    },
  });
  seedDemoTeamWaveC();
}

seedDemoM7();

function M7PlatformHarness() {
  const tokens = () => activeTheme().tokens;
  const cardStyle = () => ({
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 10,
  });

  function showSplashFixture(fix: SplashPhaseFixtureValue | null): void {
    activePanel.set("splash");
    splashPhaseFixture.set(fix);
    forceSplash.set(fix !== null);
  }

  return (
    <View testID="m7-platform-harness" style={{ flex: 1, minHeight: 0, padding: 12, gap: 10 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Button testID="m7-tab-updater" onPress={() => { splashPhaseFixture.set(null); forceSplash.set(false); activePanel.set("updater"); }}>
          <Text>Updater</Text>
        </Button>
        <Button
          testID="m7-tab-notifications"
          onPress={() => {
            splashPhaseFixture.set(null);
            forceSplash.set(false);
            notificationPermissionState.set("default");
            activePanel.set("notifications");
          }}
        >
          <Text>Notifications</Text>
        </Button>
        <Button
          testID="m7-open-close-prompt"
          onPress={() => {
            splashPhaseFixture.set(null);
            forceSplash.set(false);
            openWindowsCloseBehaviorPrompt(null);
          }}
        >
          <Text>Win Close Prompt</Text>
        </Button>
        <Button
          testID="m7-updater-error-url"
          onPress={() => {
            splashPhaseFixture.set(null);
            forceSplash.set(false);
            activePanel.set("updater");
            availableAppUpdate.set({
              version: "0.3.0",
              notes: "Fix",
              url: "https://downloads.beatrice.test/0.3.0",
              canInstall: true,
              shell: false,
            });
            updaterError.set({ kind: "download", message: "checksum mismatch" });
            updaterStatus.set("error");
          }}
        >
          <Text>Updater Error URL</Text>
        </Button>
        <Button testID="m7-splash-updating" onPress={() => showSplashFixture("updating")}>
          <Text>Splash Updating</Text>
        </Button>
        <Button testID="m7-splash-manifest-failed" onPress={() => showSplashFixture("manifest_failed")}>
          <Text>Splash Manifest Failed</Text>
        </Button>
        <Button testID="m7-splash-spawn-failed" onPress={() => showSplashFixture("spawn_failed")}>
          <Text>Splash Spawn Failed</Text>
        </Button>
        <Button
          testID="m7-splash-live-returning"
          onPress={() => {
            splashPhaseFixture.set(null);
            appHasPersistedSessionHint.set(false);
            appBootstrapHydrated.set(false);
            activePanel.set("splash-live");
            setTimeout(() => {
              appHasPersistedSessionHint.set(true);
              appBootstrapHydrated.set(true);
            }, 10);
          }}
        >
          <Text>Splash Live Returning</Text>
        </Button>
        <Button testID="m7-splash-clear" onPress={() => showSplashFixture(null)}>
          <Text>Clear Splash</Text>
        </Button>
        <Button
          testID="m7-open-onboarding"
          onPress={() => {
            splashPhaseFixture.set(null);
            forceSplash.set(false);
            activePanel.set("onboarding");
            openTeamOnboarding("solo");
          }}
        >
          <Text>Open Onboarding</Text>
        </Button>
      </View>

      <View style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <If when={activePanel() === "updater"}>
          <AppUpdaterCard cardStyle={cardStyle} />
        </If>

        <If when={activePanel() === "notifications"}>
          <NotificationSection />
        </If>

        <If when={teamOnboardingOpen()}>
          <TeamOnboardingView />
        </If>

        <If when={activePanel() === "splash"}>
          <SplashScreen forceActive={forceSplash()} minDisplayMsOverride={0} fadeMsOverride={10} />
        </If>

        <If when={activePanel() === "splash-live"}>
          <SplashScreen forceActive minDisplayMsOverride={30} fadeMsOverride={10} />
        </If>
      </View>

      <WindowsCloseBehaviorDialog />
      <ConfirmDialogHost />
      <AppToastHost />
    </View>
  );
}

mount(() => <M7PlatformHarness />, { title: "M7 Platform Harness", width: 1280, height: 860 });
