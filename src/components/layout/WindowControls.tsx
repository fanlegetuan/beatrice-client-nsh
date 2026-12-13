/**
 * WindowControls — Windows / Linux top-right minimize, maximize/restore, and close controls
 * with Windows first-close tray-vs-quit prompt, hide-to-tray support, in-flight turn
 * confirmation guard, and full-screen ClosingOverlay feedback.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/title-bar/WindowControls.tsx`
 */
import { Text, View, platform, signal } from "nsh";
import { Button } from "nsh/base";
import { currentWindow, type WindowRef } from "nsh/desktop";
import {
  hideMainWindowToTray,
  openWindowsCloseBehaviorPrompt,
  performMainWindowAppQuit,
  windowsCloseBehaviorDialogOpen,
} from "../../app/trayController";
import { flushMainWindowPersistence } from "../../app/windowStateModel";
import {
  windowsCloseBehavior,
  type WindowsCloseBehavior,
} from "../../features/settings/settingsGeneralModel";
import { tr } from "../../i18n";
import { isStreaming } from "../../state/appStore";
import { setHexAlpha, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { requestConfirm } from "../ui";
import { resolveWindowCloseAction } from "./chromeLayoutModel";
import { WINDOW_NO_DRAG_DESKTOP } from "./windowDrag";

/** Global non-cancellable closing state shared with AppShell's WindowClosingOverlay. */
export const windowClosing = signal(false);
let closePromptInFlight = false;

export function resetWindowClosingState(): void {
  closePromptInFlight = false;
  windowClosing.set(false);
}

/**
 * Unified close guard invoked by `<Window id="main" closeOnPress={false} onClosePress>`
 * and the main window's close caption button. Re-entrancy guarded across ALL paths
 * (`prompt-close-behavior`, `hide-to-tray`, `confirm-in-flight`, `begin-closing`) so
 * desktop native `windowControl: "close"` + `onClosePress` never double-trigger.
 */
export async function requestMainWindowClose(
  winRef: WindowRef | null,
  onWindowClose?: () => void,
  options?: {
    isSecondaryWindow?: boolean;
    confirmClose?: () => Promise<boolean>;
    platformOs?: string;
    windowsCloseBehavior?: WindowsCloseBehavior | null;
  },
): Promise<void> {
  if (closePromptInFlight || (!options?.isSecondaryWindow && windowsCloseBehaviorDialogOpen())) {
    return;
  }
  const effectivePlatform = options?.platformOs ?? platform.os;
  const effectiveCloseBehavior =
    options && "windowsCloseBehavior" in options
      ? options.windowsCloseBehavior
      : windowsCloseBehavior();
  const resolution = resolveWindowCloseAction({
    isSecondaryWindow: Boolean(options?.isSecondaryWindow),
    hasInFlightTurn: isStreaming(),
    closing: windowClosing(),
    platformOs: effectivePlatform,
    windowsCloseBehavior: effectiveCloseBehavior,
  });
  if (resolution === "noop") return;

  if (resolution === "prompt-close-behavior") {
    openWindowsCloseBehaviorPrompt(winRef);
    return;
  }

  closePromptInFlight = true;
  try {
    if (resolution === "hide-to-tray") {
      await hideMainWindowToTray(winRef);
      return;
    }

    const performClose = async (showOverlay: boolean): Promise<void> => {
      if (showOverlay) {
        if (windowClosing()) return;
        windowClosing.set(true);
        await flushMainWindowPersistence();
        performMainWindowAppQuit(winRef, onWindowClose);
        return;
      }
      if (onWindowClose) {
        onWindowClose();
        return;
      }
      try {
        winRef?.close();
      } catch {
        // Non-desktop or headless surface without OS window handle.
      }
    };

    if (resolution === "close-immediate") {
      await performClose(false);
      return;
    }

    if (resolution === "confirm-in-flight") {
      const confirmed = options?.confirmClose
        ? await options.confirmClose()
        : await requestConfirm({
            testID: "window-close-confirm-dialog",
            title: tr("titleBar.closeConfirm.title"),
            description: tr("titleBar.closeConfirm.description"),
            confirmLabel: tr("titleBar.closeConfirm.confirm"),
            cancelLabel: tr("titleBar.closeConfirm.cancel"),
            destructive: true,
          });
      if (!confirmed) return;
      await performClose(true);
      return;
    }

    await performClose(true);
  } finally {
    closePromptInFlight = false;
  }
}

export interface WindowControlsProps {
  /** Secondary / detached windows close immediately without in-flight confirmation or ClosingOverlay. */
  isSecondaryWindow?: boolean;
  /** Optional override for icon color (e.g. splash screen). */
  iconColor?: string;
  /** Optional custom close hook (used in headless tests or detached windows). */
  onWindowClose?: () => void;
}

export function WindowControls(props: WindowControlsProps = {}) {
  const tokens = () => activeTheme().tokens;
  const closeHovered = signal(false);

  let winRef: WindowRef | null = null;
  try {
    winRef = currentWindow();
  } catch {
    winRef = null;
  }

  const fgColor = () => props.iconColor ?? themeColor("titlebar-icon", tokens().textSecondary);
  const controlHover = () => themeColor("titlebar-control-hover", tokens().surfaceHover);

  return (
    <View
      testID="window-controls"
      desktop={WINDOW_NO_DRAG_DESKTOP}
      style={{ flexDirection: "row", alignItems: "center", gap: SPACE["0.5"] }}
    >
      {/* NSH `desktop={{ windowControl }}` natively carries out minimize & maximize (including
          Windows 11 Snap Layouts); omit duplicate `onPress` handlers to prevent double-toggle. */}
      <Button
        testID="window-control-minimize"
        desktop={{ windowDrag: false, windowControl: "minimize" }}
        accessibilityLabel={tr("titleBar.minimize")}
        hoverStyle={{ backgroundColor: controlHover() }}
        style={{
          width: 28,
          height: 28,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="minus" size={14} color={fgColor()} />
      </Button>

      <Button
        testID="window-control-maximize"
        desktop={{ windowDrag: false, windowControl: "maximize" }}
        accessibilityLabel={tr("titleBar.maximize")}
        hoverStyle={{ backgroundColor: controlHover() }}
        style={{
          width: 28,
          height: 28,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="square" size={14} color={fgColor()} />
      </Button>

      <View
        onMouseEnter={() => closeHovered.set(true)}
        onMouseLeave={() => closeHovered.set(false)}
      >
        <Button
          testID="window-control-close"
          desktop={
            props.onWindowClose
              ? WINDOW_NO_DRAG_DESKTOP
              : { windowDrag: false, windowControl: "close" }
          }
          accessibilityLabel={tr("titleBar.close")}
          disabled={windowClosing()}
          onPress={() => {
            void requestMainWindowClose(winRef, props.onWindowClose, {
              isSecondaryWindow: props.isSecondaryWindow,
            });
          }}
          hoverStyle={{
            backgroundColor: themeColor("destructive", tokens().destructive),
          }}
          style={{
            width: 28,
            height: 28,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="x"
            size={14}
            color={
              closeHovered()
                ? themeColor("plan-action-approve-icon-fg", tokens().accentFg)
                : fgColor()
            }
          />
        </Button>
      </View>
    </View>
  );
}

/**
 * Full-screen closing feedback capsule (upstream `WindowControls.tsx:241-265`):
 * subtle 20% window dim + centered elevated pill with spinner and "Closing…".
 */
export function WindowClosingOverlay(props: { visible: boolean }) {
  const tokens = () => activeTheme().tokens;
  return (
    <If when={props.visible}>
      <View
        testID="window-closing-overlay"
        desktop={WINDOW_NO_DRAG_DESKTOP}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 10000,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: setHexAlpha(themeColor("overlay-modal", tokens().surface), 0.2),
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
            paddingHorizontal: SPACE["4"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            boxShadow: themeShadow("softPanel"),
          }}
        >
          <Spinner size={16} color={themeColor("text-primary", tokens().textPrimary)} />
          <Text
            style={{
              fontSize: FONT.sm,
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {tr("titleBar.closing.title")}
          </Text>
        </View>
      </View>
    </If>
  );
}
