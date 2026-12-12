import { Image, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeSession,
  appMode,
  createSoloSession,
  openSettingsAt,
  pinnedSessionsList,
  selectSoloSession,
  setLeftSidebarRail,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { FONT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon, type IconName } from "../Icon";
import { beatriceTooltip } from "../ui";
import { pinnedTileLabel } from "./railModel";

/** Upstream `SIDEBAR_RAIL_ICON_BUTTON_CLASS`: 36px round button, titlebar-icon glyph, hover item bg. */
function RailIconButton(props: {
  testID: string;
  icon: IconName;
  label: string;
  shortcut?: string;
  onPress: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <Button
      testID={props.testID}
      tooltip={beatriceTooltip(props.label, props.shortcut)}
      accessibilityLabel={props.label}
      onPress={props.onPress}
      hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={props.icon} size={18} color={themeColor("titlebar-icon", tokens().textSecondary)} />
    </Button>
  );
}

/**
 * Rail column of the left sidebar (upstream `CCAgentSidebarUpper` collapsed branch + `RailNav`):
 * new / search round buttons, a 22px divider, pinned session tiles (36px circle + 10px short label),
 * then the Projects / Dialogues entries.
 *
 * Deviation: upstream opens hover panels from Search / Projects / Dialogues; the port has no
 * floating panel host, so those buttons leave rail mode and reveal the full sidebar instead.
 */
export function SidebarRailNav() {
  const tokens = () => activeTheme().tokens;
  const expand = () => setLeftSidebarRail(false);
  const isActive = (id: string) => soloView() === "chat" && activeSession()?.id === id;

  return (
    <View
      testID="sidebar-rail-nav"
      style={{ flex: 1, minHeight: 0, alignItems: "center", gap: 3, paddingHorizontal: 8, paddingTop: 12, paddingBottom: 8 }}
    >
      <If when={appMode() === "solo"}>
        <RailIconButton
          testID="rail-new-session-btn"
          icon="circle-plus"
          label={tr("solo.newSession")}
          onPress={() => createSoloSession()}
        />
      </If>
      <RailIconButton testID="rail-search-btn" icon="search" label={tr("solo.searchPlaceholder")} onPress={expand} />

      <View
        style={{
          width: 22,
          height: 1,
          marginVertical: 7,
          flexShrink: 0,
          backgroundColor: themeColor("sidebar-border", tokens().sidebarBorder),
        }}
      />

      <If when={appMode() === "solo"}>
        <Each of={pinnedSessionsList()} key={(s) => s.id}>
          {(sess) => (
            <Button
              testID={`rail-pinned-${sess().id}`}
              tooltip={beatriceTooltip(sess().title)}
              accessibilityLabel={sess().title}
              onPress={() => selectSoloSession(sess().id)}
              style={{ width: "100%", flexShrink: 0, alignItems: "center", gap: 2, paddingVertical: 2 }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: isActive(sess().id) ? 1 : 0,
                  borderColor: themeColor("sidebar-item-active-border", tokens().borderSubtle),
                  backgroundColor: isActive(sess().id) ? tokens().sidebarItemActive : "transparent",
                }}
              >
                <Icon
                  name="bot"
                  size={15}
                  color={
                    isActive(sess().id)
                      ? tokens().sidebarItemActiveFg
                      : themeColor("titlebar-icon", tokens().textSecondary)
                  }
                />
              </View>
              <Text
                style={{
                  maxWidth: 56,
                  fontSize: FONT["10"],
                  lineHeight: 12,
                  fontWeight: isActive(sess().id) ? "600" : "500",
                  color: isActive(sess().id) ? tokens().textPrimary : tokens().textSecondary,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {pinnedTileLabel(sess().title)}
              </Text>
            </Button>
          )}
        </Each>
      </If>

      <RailIconButton testID="rail-projects-btn" icon="folder" label={tr("solo.workspaces")} onPress={expand} />
      <RailIconButton testID="rail-dialogues-btn" icon="message-circle" label={tr("sidebar.rail.dialogues")} onPress={expand} />
    </View>
  );
}

/** Upstream `UserInfoSection` collapsed branch: a centred 32px round avatar in a 66px footer. */
export function SidebarRailFooter() {
  const tokens = () => activeTheme().tokens;
  return (
    <View style={{ height: 66, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
      <Button
        testID="rail-avatar-btn"
        tooltip={beatriceTooltip(tr("settings.title"), "Mod+,")}
        accessibilityLabel={tr("settings.title")}
        onPress={() => openSettingsAt("account")}
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: tokens().borderDefault,
        }}
      >
        <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 32, height: 32, objectFit: "cover" }} />
      </Button>
    </View>
  );
}
