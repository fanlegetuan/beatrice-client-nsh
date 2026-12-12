import { Image, Text, View, signal } from "nsh";
import { Button, Input, Select } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  appMode,
  createNewTeamSpace,
  spaces,
  switchActiveSpace,
  teamInbox,
  togglePinActiveSpace,
} from "../../state/appStore";
import { deriveSpaceSlug, normalizeSpacePrefix } from "../../state/teamSpaceSettingsStore";
import { activeTheme } from "../../theme/themeStore";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon } from "../Icon";
import { AppPopover, showToast } from "../ui";

/** Solo / Team space switcher anchored inside the left sidebar header slot. */
export function ModeSwitcher() {
  const tokens = () => activeTheme().tokens;
  const unreadCount = () => teamInbox().filter((item) => item.unread).length;
  const spaceItems = () =>
    spaces().map((s) => ({
      value: s.id,
      title: s.pinned ? `★ ${s.name}` : s.name,
    }));

  const newSpaceOpen = signal(false);
  const newSpaceName = signal("");
  const newSpacePrefix = signal("");
  const newSpaceError = signal<string | null>(null);
  const derivedSlug = () => deriveSpaceSlug(newSpaceName() || "new-space");

  async function handleCreateSpace(): Promise<void> {
    newSpaceError.set(null);
    const res = await createNewTeamSpace({
      name: newSpaceName(),
      slug: derivedSlug(),
      issue_prefix: newSpacePrefix().trim()
        ? normalizeSpacePrefix(newSpacePrefix(), derivedSlug())
        : undefined,
    });
    if (!res.ok) {
      newSpaceError.set(res.error);
      return;
    }
    newSpaceName.set("");
    newSpacePrefix.set("");
    newSpaceOpen.set(false);
    showToast({ title: tr("team.spaceCreated"), description: res.space.name, tone: "success" });
  }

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
            borderRadius: 8,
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
            borderRadius: 8,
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
                  color: tokens().accentFg,
                }}
              >
                {String(unreadCount())}
              </Text>
            </View>
          </If>
        </Button>
      </View>

      <If when={appMode() === "team" && spaceItems().length > 0}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Select
              testID="team-space-select"
              items={spaceItems()}
              value={activeSpaceId()}
              onChange={({ value }) => {
                if (value) void switchActiveSpace(value);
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
                    gap: 4,
                  }}
                >
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: 12,
                      fontWeight: "500",
                      color: tokens().textPrimary,
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {activeSpace()?.name ?? tr("team.spaces")}
                  </Text>
                  <Icon name="chevron-down" size={13} color={tokens().textTertiary} />
                </View>
              }
            />
          </View>

          <Button
            testID="team-pin-space-btn"
            onPress={() => {
              void togglePinActiveSpace().then((pinned) => {
                showToast({
                  title: pinned ? tr("team.spacePinned") : tr("team.spaceUnpinned"),
                  tone: "info",
                });
              });
            }}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{
              width: 30,
              height: 32,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: activeSpace()?.pinned ? tokens().warning : tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="pin"
              size={13}
              color={activeSpace()?.pinned ? tokens().warning : tokens().textSecondary}
            />
          </Button>

          <AppPopover
            open={newSpaceOpen()}
            onOpenChange={({ open }) => newSpaceOpen.set(open)}
            placement="bottom"
            trigger={
              <Button
                testID="team-new-space-btn"
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  width: 30,
                  height: 32,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="plus" size={14} color={tokens().textPrimary} />
              </Button>
            }
          >
            <View testID="team-new-space-popover" style={{ width: 248, padding: 10, gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("team.newSpaceTitle")}
              </Text>
              <Input
                testID="team-new-space-name"
                value={newSpaceName()}
                placeholder={tr("team.newSpaceNamePlaceholder")}
                onChange={({ value }) => newSpaceName.set(value)}
                onSubmit={() => {
                  void handleCreateSpace();
                }}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
              <Input
                testID="team-new-space-prefix"
                value={newSpacePrefix()}
                placeholder={tr("team.newSpacePrefixPlaceholder")}
                onChange={({ value }) => newSpacePrefix.set(value)}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
              <Text testID="team-new-space-slug" style={{ fontSize: 10, color: tokens().textTertiary }}>
                {`slug: ${derivedSlug()}`}
              </Text>
              <If when={newSpaceError()}>
                {(err) => <Text style={{ fontSize: 11, color: tokens().destructive }}>{err()}</Text>}
              </If>
              <Button
                testID="team-new-space-submit"
                onPress={() => {
                  void handleCreateSpace();
                }}
                style={{
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: tokens().accentBg,
                  alignItems: "center",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("team.newSpaceCreate")}
                </Text>
              </Button>
            </View>
          </AppPopover>
        </View>
      </If>
    </View>
  );
}
