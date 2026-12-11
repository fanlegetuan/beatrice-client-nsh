import { Image, Text, View } from "nsh";
import { Button, Select } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  appMode,
  spaces,
  teamInbox,
} from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon } from "../Icon";

/** Solo / Team space switcher anchored inside the left sidebar header slot. */
export function ModeSwitcher() {
  const tokens = () => activeTheme().tokens;
  const unreadCount = () => teamInbox().filter((item) => item.unread).length;
  const spaceItems = () => spaces().map((s) => ({ value: s.id, title: s.name }));

  return (
    <View style={{ gap: 8 }}>
      <View
        style={{
          flexDirection: "row",
          padding: 3,
          borderRadius: 10,
          backgroundColor: tokens().surfaceCard,
          borderWidth: 1,
          borderColor: tokens().borderSubtle,
          gap: 3,
        }}
      >
        <Button
          testID="mode-switch-solo"
          onPress={() => appMode.set("solo")}
          hoverStyle={
            appMode() === "solo" ? undefined : { backgroundColor: tokens().sidebarItemHover }
          }
          style={{
            flex: 1,
            height: 30,
            paddingHorizontal: 10,
            borderRadius: 7,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            backgroundColor: appMode() === "solo" ? tokens().accentBg : "transparent",
          }}
        >
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              overflow: "hidden",
            }}
          >
            <Image
              src={BRAND_ASSETS.accountAvatar}
              style={{ width: 16, height: 16, objectFit: "cover" }}
            />
          </View>
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: appMode() === "solo" ? tokens().accentFg : tokens().textSecondary,
            }}
          >
            {tr("app.mode.solo")}
          </Text>
        </Button>

        <Button
          testID="mode-switch-team"
          onPress={() => appMode.set("team")}
          hoverStyle={
            appMode() === "team" ? undefined : { backgroundColor: tokens().sidebarItemHover }
          }
          style={{
            flex: 1,
            height: 30,
            paddingHorizontal: 10,
            borderRadius: 7,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            backgroundColor: appMode() === "team" ? tokens().accentBg : "transparent",
          }}
        >
          <Icon
            name="users"
            size={14}
            color={appMode() === "team" ? tokens().accentFg : tokens().textSecondary}
          />
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: appMode() === "team" ? tokens().accentFg : tokens().textSecondary,
            }}
          >
            {tr("app.mode.team")}
          </Text>
          <If when={unreadCount() > 0}>
            <View
              style={{
                minWidth: 16,
                height: 16,
                paddingHorizontal: 4,
                borderRadius: 8,
                backgroundColor:
                  appMode() === "team" ? tokens().accentSoft : tokens().accentBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "700",
                  color: appMode() === "team" ? tokens().accentFg : tokens().accentFg,
                }}
              >
                {String(unreadCount())}
              </Text>
            </View>
          </If>
        </Button>
      </View>

      <If when={appMode() === "team" && spaceItems().length > 0}>
        <Select
          testID="team-space-select"
          items={spaceItems()}
          value={activeSpaceId()}
          onChange={({ value }) => {
            if (value) activeSpaceId.set(value);
          }}
          offset={4}
          popupStyle={{
            backgroundColor: tokens().surfaceElevated,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            borderRadius: 10,
            padding: 4,
          }}
          itemStyle={{
            paddingHorizontal: 10,
            paddingVertical: 7,
            borderRadius: 6,
            fontSize: 12,
            color: tokens().textPrimary,
          }}
          trigger={
            <View
              style={{
                height: 32,
                paddingHorizontal: 10,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text
                style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}
              >
                {activeSpace()?.name ?? tr("team.spaces")}
              </Text>
              <Icon name="chevron-down" size={13} color={tokens().textTertiary} />
            </View>
          }
        />
      </If>
    </View>
  );
}
