/**
 * SidebarTabOverview — pinned far-left "▾" tab overview popover outside the horizontal tab scroll
 * container (`[▾] [tabs...] [+]`), listing all open tabs for instant search, jump, and close.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/TabOverview.tsx`
 */
import { effect, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { WINDOW_NO_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { AppPopover, beatriceTooltip } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  filterTabOverviewItems,
  formatOpenedAgo,
  TAB_OVERVIEW_ANCHOR_GAP,
  TAB_OVERVIEW_WIDTH,
  TAB_PILL_HEIGHT,
} from "./rightSidebarChromeModel";

export interface TabOverviewItem {
  id: string;
  icon: IconName;
  title: string;
  searchText: string;
  active: boolean;
  /** Epoch ms when explicitly opened; null when unknown (never fabricate timestamps). */
  openedAt: number | null;
  onActivate: () => void;
  onClose: () => void;
}

export interface SidebarTabOverviewProps {
  items: readonly TabOverviewItem[];
  testIDPrefix?: string;
}

export function SidebarTabOverview(props: SidebarTabOverviewProps) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const query = signal("");
  const triggerHovered = signal(false);
  const nowTick = signal(Date.now());
  const prefix = () => props.testIDPrefix ?? "rsb";

  // Upstream TabOverview.tsx:69-71 & 259-262: clear search query on close, refresh OpenedAgo every 60s while open.
  effect(() => {
    if (!open()) {
      query.set("");
      return undefined;
    }
    nowTick.set(Date.now());
    const timer = setInterval(() => nowTick.set(Date.now()), 60_000);
    return () => clearInterval(timer);
  });

  const filtered = () => filterTabOverviewItems(props.items, query());

  function renderOpenedAgo(openedAt: number): string {
    const label = formatOpenedAgo(openedAt, nowTick());
    return label.count !== undefined
      ? trVars(label.key, { count: label.count })
      : tr(label.key);
  }

  return (
    <View desktop={WINDOW_NO_DRAG_DESKTOP} style={{ flexShrink: 0, justifyContent: "center" }}>
      <AppPopover
        testID={`${prefix()}-tab-overview-popover`}
        open={open()}
        onOpenChange={({ open: next }) => open.set(next)}
        placement="bottom"
        align="start"
        offset={TAB_OVERVIEW_ANCHOR_GAP}
        popupStyle={{
          width: TAB_OVERVIEW_WIDTH,
          maxHeight: 360,
          padding: SPACE["1"],
          borderRadius: RADIUS.xl,
        }}
        trigger={
          <Button
            testID={`${prefix()}-tab-overview-btn`}
            desktop={WINDOW_NO_DRAG_DESKTOP}
            accessibilityLabel={tr("rightSidebar.tabs.overview.aria")}
            tooltip={beatriceTooltip(tr("rightSidebar.tabs.overview.aria"), undefined, "bottom")}
            onMouseEnter={() => triggerHovered.set(true)}
            onMouseLeave={() => triggerHovered.set(false)}
            hoverStyle={{
              backgroundColor: open()
                ? themeColor("surface", tokens().surfaceCard)
                : themeColor("surface-hover", tokens().surfaceHover),
            }}
            style={{
              width: 28,
              height: TAB_PILL_HEIGHT,
              flexShrink: 0,
              borderRadius: RADIUS.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: open()
                ? themeColor("surface", tokens().surfaceCard)
                : "transparent",
            }}
          >
            <Icon
              name="chevron-down"
              size={13}
              color={
                open() || triggerHovered()
                  ? themeColor("text-primary", tokens().textPrimary)
                  : themeColor("text-tertiary", tokens().textTertiary)
              }
            />
          </Button>
        }
      >
        <View testID="sidebar-tab-overview" style={{ width: "100%", maxHeight: 344 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
            }}
          >
            <Icon
              name="search"
              size={12}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
            <Input
              testID="sidebar-tab-overview-search"
              autoFocus
              value={query()}
              onChange={({ value }) => query.set(value)}
              placeholder={tr("rightSidebar.tabs.overview.searchPlaceholder")}
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.xs,
                color: themeColor("text-primary", tokens().textPrimary),
                placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                backgroundColor: "transparent",
                borderWidth: 0,
                paddingHorizontal: 0,
                paddingVertical: 0,
                height: 20,
              }}
            />
          </View>

          <Text
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingTop: SPACE["2"],
              paddingBottom: SPACE["1"],
              fontSize: FONT["10"],
              fontWeight: "500",
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {tr("rightSidebar.tabs.overview.openTabs")}
          </Text>

          <Scroll style={{ maxHeight: 268, minHeight: 0 }}>
            <If
              when={filtered().length > 0}
              else={
                <Text
                  testID="sidebar-tab-overview-empty"
                  style={{
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["3"],
                    fontSize: FONT.xs,
                    color: themeColor("text-tertiary", tokens().textTertiary),
                  }}
                >
                  {tr("rightSidebar.tabs.overview.noTabsFound")}
                </Text>
              }
            >
              <View style={{ gap: 2 }}>
                <Each of={filtered()} key={(item) => item.id}>
                  {(item) => (
                    <OverviewRow
                      item={item()}
                      openedAgoText={
                        item().openedAt !== null ? renderOpenedAgo(item().openedAt!) : null
                      }
                      onActivate={() => {
                        item().onActivate();
                        open.set(false);
                      }}
                    />
                  )}
                </Each>
              </View>
            </If>
          </Scroll>
        </View>
      </AppPopover>
    </View>
  );
}

function OverviewRow(props: {
  item: TabOverviewItem;
  openedAgoText: string | null;
  onActivate: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const hovered = signal(false);
  const closeHovered = signal(false);

  const closeLabel = () =>
    trVars("rightSidebar.tabs.overview.closeTab", { title: props.item.searchText });

  return (
    <View
      testID={`sidebar-tab-overview-row-${props.item.id}`}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["2"],
        borderRadius: RADIUS.lg,
        paddingHorizontal: SPACE["2.5"],
        paddingVertical: SPACE["1.5"],
        backgroundColor:
          props.item.active || hovered()
            ? themeColor("surface-hover", tokens().surfaceHover)
            : "transparent",
      }}
    >
      <Button
        testID={`sidebar-tab-overview-select-${props.item.id}`}
        onPress={props.onActivate}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
        }}
      >
        <Icon
          name={props.item.icon}
          size={14}
          color={themeColor("text-tertiary", tokens().textTertiary)}
        />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT["13"],
            color: themeColor("text-primary", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {props.item.title}
        </Text>
        <If when={Boolean(props.openedAgoText)}>
          <Text
            style={{
              flexShrink: 0,
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {props.openedAgoText ?? ""}
          </Text>
        </If>
      </Button>

      <View
        onMouseEnter={() => closeHovered.set(true)}
        onMouseLeave={() => closeHovered.set(false)}
        style={{
          flexShrink: 0,
          opacity: hovered() ? 1 : 0,
        }}
      >
        <Button
          testID={`sidebar-tab-overview-close-${props.item.id}`}
          accessibilityLabel={closeLabel()}
          tooltip={beatriceTooltip(closeLabel(), undefined, "bottom")}
          onPress={() => props.item.onClose()}
          style={{
            width: 16,
            height: 16,
            borderRadius: RADIUS.full,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="x"
            size={10}
            color={
              closeHovered()
                ? themeColor("text-primary", tokens().textPrimary)
                : themeColor("text-tertiary", tokens().textTertiary)
            }
          />
        </Button>
      </View>
    </View>
  );
}
