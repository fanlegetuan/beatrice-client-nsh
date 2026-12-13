/**
 * Appearance panel layout reset control (M5 Batch 2).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/LayoutResetControl.tsx`
 *   - `client/apps/desktop/src/renderer/components/settings/AppearanceSection.tsx:1114-1184`
 */
import { Storage, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { Spinner } from "../../components/Spinner";
import { resetSidebarWindowState } from "../../components/layout/sidebarWindowModel";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  getNativeStore,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  rightSidebarMaximized,
  rightSidebarOpen,
  rightSidebarTab,
  rightSidebarWidth,
} from "../../state/app/coreSignals";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import {
  TERMINAL_DOCK_DEFAULT,
  TERMINAL_DOCK_DEFAULT_HEIGHT,
  terminalBottomHeight,
  terminalBottomOpen,
  terminalDockMode,
} from "../../state/terminalDockStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { resetRightSidebarChromeState } from "../right-sidebar/rightSidebarChromeModel";
import {
  SETTINGS_ROW_PAD,
  SETTINGS_SECTION_GAP,
  SettingsCardContainer,
  SettingsSectionHeading,
} from "./settingsRowStyles";

export const DEFAULT_LEFT_SIDEBAR_WIDTH = 260;
export const DEFAULT_RIGHT_SIDEBAR_WIDTH = 380;

export interface LayoutResetPersistenceAdapter {
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  setNativePref?: (key: string, value: string) => void;
}

const DEFAULT_STORAGE_ADAPTER: LayoutResetPersistenceAdapter = {
  setItem: (k, v) => Storage.setItem(k, v),
  removeItem: (k) => Storage.removeItem(k),
  setNativePref: (k, v) => {
    getNativeStore()?.setPreference(k, v);
  },
};

/**
 * Atomically restores left sidebar, right sidebar (inline + detached/popout + open tabs),
 * and terminal dock dimensions/modes back to startup defaults and awaits EVERY persisted
 * layout write so callers only get `{ persisted: true }` when persistence genuinely succeeded.
 */
export async function resetPanelLayoutAction(
  explicitOwner?: string,
  adapter: LayoutResetPersistenceAdapter = DEFAULT_STORAGE_ADAPTER,
): Promise<{ persisted: boolean }> {
  leftSidebarCollapsed.set(false);
  leftSidebarRail.set(false);
  leftSidebarWidth.set(DEFAULT_LEFT_SIDEBAR_WIDTH);

  rightSidebarWidth.set(DEFAULT_RIGHT_SIDEBAR_WIDTH);
  rightSidebarMaximized.set(false);
  rightSidebarOpen.set(true);
  rightSidebarTab.set("diff");

  resetSidebarWindowState({ clearDetachedPref: true });
  resetRightSidebarChromeState();

  terminalDockMode.set(TERMINAL_DOCK_DEFAULT);
  terminalBottomOpen.set(false);
  terminalBottomHeight.set(TERMINAL_DOCK_DEFAULT_HEIGHT);

  const prefEntries: ReadonlyArray<readonly [string, string]> = [
    ["leftSidebarWidth", String(DEFAULT_LEFT_SIDEBAR_WIDTH)],
    ["leftSidebarRail", "0"],
    ["rightSidebarWidth", String(DEFAULT_RIGHT_SIDEBAR_WIDTH)],
    ["rightSidebarDetached", "0"],
    ["rightSidebarWindowLastOpen", "0"],
  ];

  let nativeFailed = false;
  for (const [key, value] of prefEntries) {
    try {
      adapter.setNativePref?.(key, value);
    } catch (err) {
      nativeFailed = true;
      reportSilentError("settings.layoutReset.nativePref", err);
    }
  }

  try {
    const writes: Promise<void>[] = [
      ...prefEntries.map(([key, value]) => adapter.setItem(`beatrice.pref.${key}`, value)),
      adapter.setItem("beatrice.terminal.dockMode", TERMINAL_DOCK_DEFAULT),
    ];
    const rsbTabsKey = scopedStorageKey("rsbOpenTabs", explicitOwner);
    if (rsbTabsKey) {
      writes.push(adapter.removeItem(rsbTabsKey));
    }
    await Promise.all(writes);
    return { persisted: !nativeFailed };
  } catch (err) {
    reportSilentError("settings.layoutReset.persist", err);
    return { persisted: false };
  }
}

export function LayoutResetControl(props: {
  highlighted?: boolean;
  onReset?: () => Promise<{ persisted: boolean }>;
}) {
  const tokens = () => activeTheme().tokens;
  const resetting = signal(false);

  const handleReset = async (): Promise<void> => {
    if (resetting()) return;
    resetting.set(true);
    try {
      const result = await (props.onReset ? props.onReset() : resetPanelLayoutAction());
      if (result.persisted) {
        showToast({ title: tr("settings.appearance.layout.resetSuccess"), tone: "success" });
      } else {
        showToast({ title: tr("settings.appearance.layout.resetFailed"), tone: "error" });
      }
    } catch (err) {
      reportSilentError("settings.layoutReset", err);
      showToast({ title: tr("settings.appearance.layout.resetFailed"), tone: "error" });
    } finally {
      resetting.set(false);
    }
  };

  return (
    <View testID="settings-layout-reset-section" style={{ gap: SETTINGS_SECTION_GAP }}>
      <SettingsSectionHeading title={tr("settings.appearance.sidebarAndPanels")} />

      <SettingsCardContainer highlighted={props.highlighted}>
        <View
          testID="settings-layout-reset-row"
          style={{
            padding: SETTINGS_ROW_PAD,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
            <Text
              style={{
                fontSize: FONT["13"],
                fontWeight: WEIGHT.medium,
                letterSpacing: 0.12,
                color: themeColor("settings-section-sublabel", tokens().textPrimary),
              }}
            >
              {tr("settings.appearance.layout.label")}
            </Text>
            <Text
              style={{
                fontSize: FONT.xs,
                lineHeight: 17,
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("settings.appearance.layout.hint")}
            </Text>
          </View>

          <Button
            testID="settings-layout-reset-btn"
            disabled={resetting()}
            accessibilityLabel={tr("settings.appearance.layout.reset")}
            onPress={() => void handleReset()}
            hoverStyle={
              resetting()
                ? undefined
                : { backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover) }
            }
            activeStyle={
              resetting()
                ? undefined
                : { backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover) }
            }
            style={{
              height: SPACE["8"],
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: themeColor("settings-input-border", tokens().borderDefault),
              backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: SPACE["1.5"],
              flexShrink: 0,
              opacity: resetting() ? 0.5 : 1,
            }}
          >
            <If
              when={resetting()}
              else={
                <Icon
                  name="rotate-ccw"
                  size={14}
                  color={themeColor("settings-input-text", tokens().textPrimary)}
                />
              }
            >
              <Spinner
                size={14}
                color={themeColor("settings-input-text", tokens().textPrimary)}
              />
            </If>
            <Text
              style={{
                fontSize: FONT["13"],
                fontWeight: WEIGHT.medium,
                color: themeColor("settings-input-text", tokens().textPrimary),
              }}
            >
              {tr("settings.appearance.layout.reset")}
            </Text>
          </Button>
        </View>
      </SettingsCardContainer>
    </View>
  );
}
