/**
 * AddTabDropdown — "+" button dropdown menu in Right Sidebar TabStrip (F5 dropdown).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/AddTabDropdown.tsx`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/TabBar.tsx:528-558`
 */
import { signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { WINDOW_NO_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { AppPopover, beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { RightSidebarTab } from "../../transport/types";
import { buildAddTabMenuEntries } from "./rightSidebarChromeModel";

export interface AddTabDropdownProps {
  existingTabs: ReadonlySet<RightSidebarTab>;
  hiddenTabs?: ReadonlySet<RightSidebarTab>;
  onSelect: (tabId: RightSidebarTab) => void;
  testIDPrefix?: string;
}

export function AddTabDropdown(props: AddTabDropdownProps) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const triggerHovered = signal(false);
  const prefix = () => props.testIDPrefix ?? "rsb";

  const entries = () =>
    buildAddTabMenuEntries({
      existingTabs: props.existingTabs,
      hiddenTabs: props.hiddenTabs,
    });

  return (
    <View
      desktop={WINDOW_NO_DRAG_DESKTOP}
      style={{
        height: 30,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <AppPopover
        testID={`${prefix()}-add-tab-popover`}
        open={open()}
        onOpenChange={({ open: next }) => open.set(next)}
        placement="bottom"
        align="start"
        offset={4}
        popupStyle={{
          padding: SPACE["1"],
          minWidth: 204,
          borderRadius: RADIUS.xl,
          backgroundColor: themeColor("cmd-palette-bg", tokens().surfaceElevated),
          borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
        }}
        trigger={
          <Button
            testID={`${prefix()}-add-tab-btn`}
            desktop={WINDOW_NO_DRAG_DESKTOP}
            accessibilityLabel={tr("rightSidebar.tabs.addAria")}
            tooltip={beatriceTooltip(tr("rightSidebar.tabs.addAria"), undefined, "bottom")}
            onMouseEnter={() => triggerHovered.set(true)}
            onMouseLeave={() => triggerHovered.set(false)}
            hoverStyle={{
              backgroundColor: open()
                ? themeColor("surface-chip", tokens().surfaceCard)
                : themeColor("surface-hover", tokens().surfaceHover),
            }}
            style={{
              width: 24,
              height: 24,
              flexShrink: 0,
              borderRadius: RADIUS.full,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: open()
                ? themeColor("surface-chip", tokens().surfaceCard)
                : "transparent",
            }}
          >
            <Icon
              name="plus"
              size={13}
              color={
                open() || triggerHovered()
                  ? themeColor("text-primary", tokens().textPrimary)
                  : themeColor("titlebar-icon", tokens().textSecondary)
              }
            />
          </Button>
        }
      >
        <View style={{ gap: 2 }}>
          <Text
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingTop: SPACE["1.5"],
              paddingBottom: SPACE["1"],
              fontSize: FONT["11"],
              fontWeight: "600",
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {tr("rightSidebar.tabs.menu.addLabel")}
          </Text>

          <Each of={entries()} key={(item) => item.tabId}>
            {(item) => (
              <Button
                testID={`${prefix()}-add-tab-item-${item().tabId}`}
                onPress={() => {
                  open.set(false);
                  props.onSelect(item().tabId);
                }}
                hoverStyle={{
                  backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover),
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["2"],
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                }}
              >
                <Icon
                  name={item().icon}
                  size={14}
                  color={themeColor("cmd-palette-item-text", tokens().textSecondary)}
                />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: FONT.sm,
                    color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {tr(item().labelKey)}
                </Text>
                <If when={item().alreadyOpen}>
                  <Text
                    testID={`${prefix()}-add-tab-open-badge-${item().tabId}`}
                    style={{
                      paddingLeft: SPACE["4"],
                      fontSize: FONT.xs,
                      fontWeight: "400",
                      color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                      flexShrink: 0,
                    }}
                  >
                    {tr("rightSidebar.tabs.menu.alreadyOpen")}
                  </Text>
                </If>
              </Button>
            )}
          </Each>
        </View>
      </AppPopover>
    </View>
  );
}
