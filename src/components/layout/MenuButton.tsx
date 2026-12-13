/**
 * MenuButton — top-left 28×28 hamburger menu inside ChromeActions with unread feedback dot.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/title-bar/MenuButton.tsx`
 */
import { Text, View, openUrl, signal } from "nsh";
import { Button, MenuItem } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeSpace,
  activeTeamNav,
  appMode,
  credentials,
  loginCpUrl,
  openSettingsAt,
} from "../../state/appStore";
import { feedbackUpdatesList } from "../../state/teamP2Store";
import { withHexAlpha } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { AppMenu, beatriceTooltip, showToast } from "../ui";
import { resolveHelpManualUrl } from "./chromeLayoutModel";
import { WINDOW_NO_DRAG_DESKTOP } from "./windowDrag";

export function MenuButton() {
  const tokens = () => activeTheme().tokens;
  const menuOpen = signal(false);

  const unreadCount = () => {
    const nums = new Set<string | number>();
    for (const ev of feedbackUpdatesList()) {
      nums.add(ev.number ?? ev.id);
    }
    return nums.size;
  };

  function handleOpenSettings(): void {
    // Upstream `MenuButton.tsx:28`: in Team mode with a non-guest space, jump to Space Settings;
    // in Solo or Guest space (where GuestSpaceView ignores activeTeamNav), open App Settings.
    if (appMode() === "team" && activeSpace() && activeSpace()?.role !== "guest") {
      activeTeamNav.set("settings");
      return;
    }
    openSettingsAt("general");
  }

  function handleOpenHelpManual(): void {
    const url = resolveHelpManualUrl(credentials()?.controlPlaneUrl ?? loginCpUrl());
    if (!url) {
      showToast({ title: tr("titleBar.helpManualOpenFailed"), tone: "error" });
      return;
    }
    try {
      openUrl(url);
    } catch {
      showToast({ title: tr("titleBar.helpManualOpenFailed"), tone: "error" });
    }
  }

  const rowStyle = () => ({
    height: 30,
    paddingHorizontal: SPACE["2.5"],
    borderRadius: RADIUS.md,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: SPACE["2"],
  });

  const menuAriaLabel = () =>
    unreadCount() > 0 ? `${tr("titleBar.menu")} (${unreadCount()})` : tr("titleBar.menu");

  return (
    <AppMenu
      testID="chrome-menu-popover"
      open={menuOpen()}
      onOpenChange={({ open }) => menuOpen.set(open)}
      placement="bottom"
      align="start"
      trigger={
        <Button
          testID="chrome-menu-btn"
          desktop={WINDOW_NO_DRAG_DESKTOP}
          tooltip={menuOpen() ? undefined : beatriceTooltip(tr("titleBar.menu"), undefined, "bottom")}
          accessibilityLabel={menuAriaLabel()}
          hoverStyle={{
            backgroundColor: themeColor("titlebar-button-hover", tokens().surfaceHover),
          }}
          style={{
            position: "relative",
            width: 28,
            height: 28,
            borderRadius: RADIUS.md,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="menu" size={15} color={themeColor("titlebar-icon", tokens().textSecondary)} />
          <If when={unreadCount() > 0}>
            <View
              testID="chrome-menu-unread-dot"
              style={{
                position: "absolute",
                top: 4,
                right: 3,
                width: 6,
                height: 6,
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("fast-accent", tokens().info),
              }}
            />
          </If>
        </Button>
      }
    >
      <MenuItem
        testID="chrome-menu-settings"
        onSelect={handleOpenSettings}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={rowStyle()}
      >
        <Text
          style={{
            fontSize: FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("titleBar.menuItems.settings")}
        </Text>
      </MenuItem>

      <MenuItem
        testID="chrome-menu-help"
        onSelect={() => openSettingsAt("about")}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={rowStyle()}
      >
        <Text
          style={{
            fontSize: FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("titleBar.menuItems.help")}
        </Text>
      </MenuItem>

      <MenuItem
        testID="chrome-menu-help-manual"
        onSelect={handleOpenHelpManual}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={rowStyle()}
      >
        <Text
          style={{
            fontSize: FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("titleBar.menuItems.helpManual")}
        </Text>
        <Icon
          name="external-link"
          size={13}
          color={themeColor("text-tertiary", tokens().textTertiary)}
        />
      </MenuItem>

      <MenuItem
        testID="chrome-menu-issues"
        onSelect={() => openSettingsAt("about")}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={rowStyle()}
      >
        <Text
          style={{
            fontSize: FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("titleBar.menuItems.issues")}
        </Text>
        <If when={unreadCount() > 0}>
          <View
            testID="chrome-menu-issues-badge"
            style={{
              paddingHorizontal: SPACE["1.5"],
              paddingVertical: 1,
              borderRadius: RADIUS.full,
              backgroundColor: withHexAlpha(themeColor("fast-accent", tokens().info), 0.15),
            }}
          >
            <Text
              style={{
                fontSize: FONT["11"],
                fontVariant: "tabular-nums",
                color: themeColor("fast-accent", tokens().info),
              }}
            >
              {String(unreadCount())}
            </Text>
          </View>
        </If>
      </MenuItem>

      <MenuItem
        testID="chrome-menu-check-updates"
        onSelect={() => {
          showToast({ title: tr("titleBar.updateCheckToast.alreadyLatest"), tone: "info" });
        }}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={rowStyle()}
      >
        <Text
          style={{
            fontSize: FONT["13"],
            fontWeight: WEIGHT.normal,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("titleBar.menuItems.checkForUpdates")}
        </Text>
      </MenuItem>
    </AppMenu>
  );
}
