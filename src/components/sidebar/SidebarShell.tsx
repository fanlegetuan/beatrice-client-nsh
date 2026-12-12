import { Image, Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { leftSidebarCollapsed, leftSidebarRail } from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { ModeSwitcher } from "./ModeSwitcher";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarRailFooter, SidebarRailNav } from "./SidebarRail";

/** Full-height Beatrice left rail chrome shared across Solo and Team modes. */
export function SidebarShell(props: { testID?: string; children?: JSX.Element }) {
  return (
    <If when={!leftSidebarRail()} else={<SidebarShellRail testID={props.testID} />}>
      <SidebarShellExpanded testID={props.testID}>{props.children}</SidebarShellExpanded>
    </If>
  );
}

/**
 * Rail (78px) variant — upstream `Sidebar` with `isRail`: the 46px chrome row stays, the mode
 * switcher / top nav / list are replaced by the rail column and the footer by a centred avatar.
 */
function SidebarShellRail(props: { testID?: string }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID={props.testID ?? "beatrice-sidebar"}
      style={{
        flex: 1,
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        backgroundColor: withBackdropAlpha(tokens().sidebarBg, wallpaperMode(), "e6"),
      }}
    >
      <View testID="sidebar-rail" style={{ height: 46, alignItems: "center", justifyContent: "center" }}>
        <Button
          testID="toggle-left-sidebar-btn"
          tooltip={beatriceTooltip(tr("tooltip.collapseSidebar"), "Mod+B")}
          onPress={() => leftSidebarCollapsed.set(true)}
          hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
          style={{ width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="panel-left" size={15} color={tokens().textSecondary} />
        </Button>
      </View>
      <SidebarRailNav />
      <SidebarRailFooter />
    </View>
  );
}

function SidebarShellExpanded(props: { testID?: string; children?: JSX.Element }) {
  const tokens = () => activeTheme().tokens;
  const dark = () => activeTheme().type === "dark";

  return (
    <View
      testID={props.testID ?? "beatrice-sidebar"}
      style={{
        flex: 1,
        width: "100%",
        minHeight: 0,
        minWidth: 0,
        backgroundColor: withBackdropAlpha(tokens().sidebarBg, wallpaperMode(), "e6"),
      }}
    >
      <View
        style={{
          height: 46,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: 12,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
            }}
          >
            <Image
              src={dark() ? BRAND_ASSETS.headDark : BRAND_ASSETS.headLight}
              style={{ width: 22, height: 22, objectFit: "cover" }}
            />
          </View>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("app.title")}
          </Text>
        </View>

        <Button
          testID="toggle-left-sidebar-btn"
          tooltip={beatriceTooltip(tr("tooltip.collapseSidebar"), "Mod+B")}
          onPress={() => leftSidebarCollapsed.set(true)}
          hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="panel-left" size={15} color={tokens().textSecondary} />
        </Button>
      </View>

      <View style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
        <ModeSwitcher />
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>{props.children}</View>

      <SidebarFooter />
    </View>
  );
}
