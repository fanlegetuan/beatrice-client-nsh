/**
 * SidebarTopNav — unified pill-row top action/navigation list for Solo expanded sidebar.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/sidebar/SidebarTopNav.tsx`
 *
 * Visual spec:
 *   - Unified row: `h-8 (32px) w-full rounded-full px-3 (12px) gap-2.5 (10px) text-sm (14px)`
 *     using `sidebar-nav-text` and hover `sidebar-item-hover`.
 *   - Active row: inverted pill `sidebar-item-active` + `sidebar-item-active-border` +
 *     `sidebar-item-active-foreground` (`font-medium`) without hover flicker.
 *   - Active search query hides Automations & Plugins rows so matching sessions sit right under search.
 *   - Strictly excludes Ghost plugin unread badges per AWB hide list.
 */
import { Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { tr } from "../../i18n";
import { createSoloSession, sidebarSearchQuery } from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { TaskTagFilterBar } from "../../features/solo/TaskTagComponents";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";

export function SidebarTopNav() {
  const tokens = () => activeTheme().tokens;
  const searching = () => sidebarSearchQuery().trim().length > 0;
  const isAutomations = () => soloView() === "automations";
  const isPlugins = () => soloView() === "plugins";

  const navText = () => themeColor("sidebar-nav-text", tokens().textPrimary);
  const itemHover = () => themeColor("sidebar-item-hover", tokens().sidebarItemHover);
  const activeBg = () => themeColor("sidebar-item-active", tokens().sidebarItemActive);
  const activeBorder = () => themeColor("sidebar-item-active-border", tokens().borderDefault);
  const activeFg = () => themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg);

  return (
    <View
      testID="sidebar-top-nav"
      style={{
        paddingTop: SPACE["1"],
        paddingHorizontal: SPACE["3"],
        paddingBottom: SPACE["2.5"],
        gap: SPACE["0.5"],
        flexShrink: 0,
      }}
    >
      {/* New Session row with trailing `C` shortcut badge */}
      <Button
        testID="solo-new-session-btn"
        accessibilityLabel={tr("solo.newSession")}
        onPress={() => createSoloSession()}
        hoverStyle={{ backgroundColor: itemHover() }}
        style={{
          height: 32,
          width: "100%",
          paddingHorizontal: SPACE["3"],
          borderRadius: RADIUS.full,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2.5"],
        }}
      >
        <Icon name="circle-plus" size={15} color={navText()} />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.sm,
            fontWeight: WEIGHT.normal,
            color: navText(),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {tr("solo.newSession")}
        </Text>
        <View
          style={{
            paddingHorizontal: 5,
            paddingVertical: 1,
            borderRadius: RADIUS.DEFAULT,
            borderWidth: 1,
            borderColor: themeColor("sidebar-border", tokens().borderSubtle),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
          }}
        >
          <Text
            style={{
              fontSize: FONT["10"],
              fontWeight: WEIGHT.semibold,
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            C
          </Text>
        </View>
      </Button>

      {/* Inline search pill */}
      <View
        testID="sidebar-inline-search"
        style={{
          height: 32,
          width: "100%",
          paddingHorizontal: SPACE["3"],
          borderRadius: RADIUS.full,
          borderWidth: 1,
          borderColor: searching()
            ? themeColor("sidebar-item-active-border", tokens().borderDefault)
            : themeColor("sidebar-border", tokens().borderSubtle),
          backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
        }}
      >
        <Icon
          name="search"
          size={14}
          color={themeColor("text-tertiary", tokens().textTertiary)}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            testID="solo-search-input"
            value={sidebarSearchQuery()}
            placeholder={tr("solo.searchPlaceholder")}
            onChange={({ value }) => sidebarSearchQuery.set(value)}
            style={{
              backgroundColor: "transparent",
              borderWidth: 0,
              paddingVertical: 2,
              fontSize: FONT["13"],
              color: themeColor("foreground", tokens().textPrimary),
              placeholderColor: themeColor("text-tertiary", tokens().textTertiary),
              caretColor: themeColor("caret-accent", tokens().accentBg),
            }}
          />
        </View>
        <If when={searching()}>
          <Button
            testID="solo-search-clear-btn"
            accessibilityLabel={tr("sidebar.searchClear")}
            onPress={() => sidebarSearchQuery.set("")}
            hoverStyle={{ backgroundColor: itemHover() }}
            style={{
              width: 18,
              height: 18,
              borderRadius: RADIUS.full,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="x"
              size={11}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
          </Button>
        </If>
      </View>

      <TaskTagFilterBar />

      {/* Upstream SidebarTopNav.tsx:90: hide Automations / Plugins rows while search query is active */}
      <If when={!searching()}>
        <View style={{ gap: SPACE["0.5"], paddingTop: SPACE["0.5"] }}>
          <Button
            testID="solo-nav-automations"
            accessibilityLabel={tr("solo.nav.automations")}
            accessibilityState={{ selected: isAutomations() }}
            onPress={() => soloView.set("automations")}
            hoverStyle={
              isAutomations()
                ? { backgroundColor: activeBg() }
                : { backgroundColor: itemHover() }
            }
            style={{
              height: 32,
              width: "100%",
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: isAutomations() ? activeBorder() : "transparent",
              backgroundColor: isAutomations() ? activeBg() : "transparent",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2.5"],
            }}
          >
            <Icon
              name="timer"
              size={15}
              color={isAutomations() ? activeFg() : navText()}
            />
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.sm,
                fontWeight: isAutomations() ? WEIGHT.medium : WEIGHT.normal,
                color: isAutomations() ? activeFg() : navText(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {tr("solo.nav.automations")}
            </Text>
          </Button>

          <Button
            testID="solo-nav-plugins"
            accessibilityLabel={tr("solo.nav.plugins")}
            accessibilityState={{ selected: isPlugins() }}
            onPress={() => soloView.set("plugins")}
            hoverStyle={
              isPlugins()
                ? { backgroundColor: activeBg() }
                : { backgroundColor: itemHover() }
            }
            style={{
              height: 32,
              width: "100%",
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: isPlugins() ? activeBorder() : "transparent",
              backgroundColor: isPlugins() ? activeBg() : "transparent",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2.5"],
            }}
          >
            <Icon
              name="plug"
              size={15}
              color={isPlugins() ? activeFg() : navText()}
            />
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.sm,
                fontWeight: isPlugins() ? WEIGHT.medium : WEIGHT.normal,
                color: isPlugins() ? activeFg() : navText(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {tr("solo.nav.plugins")}
            </Text>
          </Button>
        </View>
      </If>
    </View>
  );
}
