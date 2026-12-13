/**
 * Windows First-Close Behavior Prompt (`M7 Batch 2`).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/title-bar/WindowControls.tsx:189-208`
 *
 * Semantics:
 *   - Shown on Windows the very first time the user clicks the main window close button
 *     while `windowsCloseBehavior() === null`.
 *   - Offers two explicit actions: "Minimize to tray" (`"tray"`) and "Quit {appTitle}" (`"quit"`).
 *   - Pressing Escape or clicking the modal backdrop dismisses WITHOUT saving a default or
 *     closing the window (matching upstream line 192).
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import {
  commitWindowsCloseBehaviorChoice,
  dismissWindowsCloseBehaviorPrompt,
  windowsCloseBehaviorDialogOpen,
  windowsCloseBehaviorSaving,
} from "../../app/trayController";
import type { WindowsCloseBehavior } from "../../features/settings/settingsGeneralModel";
import { tr } from "../../i18n";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { requestMainWindowClose } from "./WindowControls";

export function WindowsCloseBehaviorDialog() {
  const tokens = () => activeTheme().tokens;

  const choose = (behavior: WindowsCloseBehavior): void => {
    const winRef = commitWindowsCloseBehaviorChoice(behavior);
    if (!winRef) return;
    void requestMainWindowClose(winRef);
  };

  return (
    <If when={windowsCloseBehaviorDialogOpen()}>
      <View
        testID="windows-close-behavior-dialog"
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          zIndex: 9900,
          backgroundColor: modalOverlayColor(),
          alignItems: "center",
          justifyContent: "center",
          padding: SPACE["4"],
        }}
      >
        <View
          style={{
            width: 440,
            maxWidth: "100%",
            borderRadius: RADIUS["2xl"],
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderSubtle),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            padding: SPACE["5"],
            gap: SPACE["3"],
            boxShadow: themeShadow("menu"),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
            <Text
              testID="windows-close-behavior-title"
              style={{
                fontSize: FONT.base,
                fontWeight: WEIGHT.semibold,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {tr("settings.windowBehavior.closePrompt.title")}
            </Text>
            <Button
              testID="windows-close-behavior-dismiss"
              disabled={windowsCloseBehaviorSaving()}
              accessibilityLabel={tr("common.cancel")}
              onPress={() => dismissWindowsCloseBehaviorPrompt()}
              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                ✕
              </Text>
            </Button>
          </View>

          <Text
            style={{
              fontSize: FONT["13"],
              fontWeight: WEIGHT.medium,
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {tr("settings.windowBehavior.closePrompt.message")}
          </Text>

          <Text
            style={{
              fontSize: FONT.xs,
              lineHeight: 18,
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("settings.windowBehavior.closePrompt.detail")}
          </Text>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              gap: SPACE["2"],
              paddingTop: SPACE["2"],
            }}
          >
            <Button
              testID="windows-close-behavior-quit-btn"
              disabled={windowsCloseBehaviorSaving()}
              onPress={() => choose("quit")}
              style={{
                height: 34,
                paddingHorizontal: SPACE["3.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderSubtle),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("settings.windowBehavior.closeBehavior.quit")}
              </Text>
            </Button>

            <Button
              testID="windows-close-behavior-tray-btn"
              disabled={windowsCloseBehaviorSaving()}
              onPress={() => choose("tray")}
              style={{
                height: 34,
                paddingHorizontal: SPACE["3.5"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("settings.windowBehavior.closeBehavior.tray")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}
