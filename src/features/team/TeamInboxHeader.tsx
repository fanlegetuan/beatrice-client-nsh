/**
 * Team Inbox 46px list header bar (`LIST_PANE_HEADER`) + FilterMenu + More actions popover.
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/InboxPage.tsx:552-776,1332-1392`
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { AppPopover, beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  countInboxFilters,
  INBOX_LIST_HEADER_HEIGHT,
  inboxCompactMode,
  setInboxCompactPref,
  toggleFilterToken,
  type InboxBulkAction,
  type InboxFilterState,
  type InboxViewTab,
} from "./inboxModel";

const PRIORITY_OPTIONS = ["urgent", "high", "medium", "low", "none"] as const;
const TYPE_GROUP_OPTIONS = ["mention", "comment", "assign", "review", "change", "run", "system"] as const;

const VIEW_TABS: ReadonlyArray<{ id: InboxViewTab; icon: IconName; labelKey: string }> = [
  { id: "inbox", icon: "inbox", labelKey: "team.inbox.view.inbox" },
  { id: "snoozed", icon: "clock-3", labelKey: "team.inbox.view.snoozed" },
  { id: "archived", icon: "archive", labelKey: "team.inbox.view.archived" },
];

const BULK_ITEMS: ReadonlyArray<[InboxBulkAction, IconName, string]> = [
  ["mark-all-read", "check-check", "team.inbox.menu.markAllRead"],
  ["archive-all", "archive", "team.inbox.menu.archiveAll"],
  ["archive-all-read", "archive", "team.inbox.menu.archiveAllRead"],
  ["archive-completed", "archive", "team.inbox.menu.archiveCompleted"],
];

export interface TeamInboxHeaderProps {
  viewTab: InboxViewTab;
  filters: InboxFilterState;
  statusOptions: readonly string[];
  onSwitchView: (next: InboxViewTab) => void;
  onChangeFilters: (next: InboxFilterState) => void;
  onToggleUnreadOnly: (next: boolean) => void;
  onClearFilters: () => void;
  onBulkAction: (action: InboxBulkAction) => void;
}

export function TeamInboxHeader(props: TeamInboxHeaderProps) {
  const tokens = () => activeTheme().tokens;
  const filterOpen = signal(false);
  const moreOpen = signal(false);
  const activeFilterCount = () => countInboxFilters(props.filters, props.viewTab === "archived");

  const toggleNegated = (dim: string) =>
    props.onChangeFilters({
      ...props.filters,
      negated: toggleFilterToken(props.filters.negated, dim),
    });

  return (
    <View
      style={{
        height: INBOX_LIST_HEADER_HEIGHT,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: SPACE["3"],
        paddingRight: SPACE["2"],
        borderBottomWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        gap: SPACE["1"],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["0.5"], flex: 1, minWidth: 0 }}>
        <Each of={VIEW_TABS} key={(tab) => tab.id}>
          {(tab) => {
            const active = () => props.viewTab === tab().id;
            return (
              <Button
                testID={`team-inbox-view-${tab().id}`}
                accessibilityLabel={tr(tab().labelKey)}
                tooltip={beatriceTooltip(tr(tab().labelKey), undefined, "bottom")}
                onPress={() => props.onSwitchView(tab().id)}
                hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["1.5"],
                  borderRadius: RADIUS.md,
                  backgroundColor: active()
                    ? themeColor("sidebar-item-hover", tokens().sidebarItemHover)
                    : "transparent",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1.5"],
                  flexShrink: active() ? 1 : 0,
                }}
              >
                <Icon
                  name={tab().icon}
                  size={14}
                  color={
                    active()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("text-tertiary", tokens().textTertiary)
                  }
                />
                <If when={active()}>
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: WEIGHT.medium,
                      color: themeColor("text-primary", tokens().textPrimary),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {tr(tab().labelKey)}
                  </Text>
                </If>
              </Button>
            );
          }}
        </Each>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["0.5"], flexShrink: 0 }}>
        <AppPopover
          open={filterOpen()}
          onOpenChange={({ open }) => filterOpen.set(open)}
          placement="bottom"
          align="end"
          trigger={
            <Button
              testID="team-inbox-filter-trigger"
              accessibilityLabel={tr("team.inbox.filters.tooltip")}
              tooltip={beatriceTooltip(tr("team.inbox.filters.tooltip"), undefined, "bottom")}
              hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["1.5"],
                borderRadius: RADIUS.md,
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Icon
                name="filter"
                size={15}
                color={
                  activeFilterCount() > 0
                    ? themeColor("text-primary", tokens().textPrimary)
                    : themeColor("text-tertiary", tokens().textTertiary)
                }
              />
              <If when={activeFilterCount() > 0}>
                <Text
                  testID="team-inbox-filter-count"
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: WEIGHT.medium,
                    color: themeColor("text-primary", tokens().textPrimary),
                  }}
                >
                  {String(activeFilterCount())}
                </Text>
              </If>
            </Button>
          }
        >
          <View testID="team-inbox-filter-popover" style={{ width: 256, padding: SPACE["2"], gap: SPACE["2"] }}>
            <Button
              testID="team-inbox-filter-unread"
              onPress={() => props.onToggleUnreadOnly(!props.filters.unreadOnly)}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                height: 30,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.inbox.filters.unreadOnly")}
              </Text>
              <If when={props.filters.unreadOnly}>
                <Icon name="check" size={14} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
              </If>
            </Button>

            <If when={props.viewTab !== "archived"}>
              <Button
                testID="team-inbox-filter-idle"
                onPress={() =>
                  props.onChangeFilters({
                    ...props.filters,
                    idleOnly: !props.filters.idleOnly,
                    runningOnly: false,
                  })
                }
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 30,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.inbox.filters.noAgentsWorking")}
                </Text>
                <If when={props.filters.idleOnly}>
                  <Icon name="check" size={14} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                </If>
              </Button>
              <Button
                testID="team-inbox-filter-running"
                onPress={() =>
                  props.onChangeFilters({
                    ...props.filters,
                    runningOnly: !props.filters.runningOnly,
                    idleOnly: false,
                  })
                }
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 30,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.inbox.filters.agentsWorking")}
                </Text>
                <If when={props.filters.runningOnly}>
                  <Icon name="check" size={14} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                </If>
              </Button>
            </If>

            <View style={{ height: 1, backgroundColor: themeColor("border-default", tokens().borderDefault) }} />

            <If when={props.statusOptions.length > 0}>
              <View style={{ gap: SPACE["1"] }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("team.inbox.filters.status")}
                  </Text>
                  <Button
                    testID="team-inbox-filter-negate-statuses"
                    onPress={() => toggleNegated("statuses")}
                    style={{ paddingHorizontal: 4, paddingVertical: 1, borderRadius: RADIUS.sm }}
                  >
                    <Text
                      style={{
                        fontSize: FONT["10"],
                        color: props.filters.negated.includes("statuses")
                          ? themeColor("error-fg", tokens().destructive)
                          : themeColor("text-tertiary", tokens().textTertiary),
                      }}
                    >
                      {tr("team.inbox.filters.exclude")}
                    </Text>
                  </Button>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                  <Each of={[...props.statusOptions]} key={(st) => st}>
                    {(st) => {
                      const selected = () => props.filters.statuses.includes(st());
                      return (
                        <Button
                          testID={`team-inbox-filter-status-${st()}`}
                          onPress={() =>
                            props.onChangeFilters({
                              ...props.filters,
                              statuses: toggleFilterToken(props.filters.statuses, st()),
                            })
                          }
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: 3,
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: selected()
                              ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                              : themeColor("border-default", tokens().borderDefault),
                            backgroundColor: selected()
                              ? themeColor("surface-chip", tokens().accentSoft)
                              : "transparent",
                          }}
                        >
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                            {st()}
                          </Text>
                        </Button>
                      );
                    }}
                  </Each>
                </View>
              </View>
            </If>

            <View style={{ gap: SPACE["1"] }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {tr("team.inbox.filters.priority")}
                </Text>
                <Button
                  testID="team-inbox-filter-negate-priorities"
                  onPress={() => toggleNegated("priorities")}
                  style={{ paddingHorizontal: 4, paddingVertical: 1, borderRadius: RADIUS.sm }}
                >
                  <Text
                    style={{
                      fontSize: FONT["10"],
                      color: props.filters.negated.includes("priorities")
                        ? themeColor("error-fg", tokens().destructive)
                        : themeColor("text-tertiary", tokens().textTertiary),
                    }}
                  >
                    {tr("team.inbox.filters.exclude")}
                  </Text>
                </Button>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                <Each of={PRIORITY_OPTIONS} key={(p) => p}>
                  {(p) => {
                    const selected = () => props.filters.priorities.includes(p());
                    return (
                      <Button
                        testID={`team-inbox-filter-prio-${p()}`}
                        onPress={() =>
                          props.onChangeFilters({
                            ...props.filters,
                            priorities: toggleFilterToken(props.filters.priorities, p()),
                          })
                        }
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: 3,
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: selected()
                            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                            : themeColor("border-default", tokens().borderDefault),
                          backgroundColor: selected()
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : "transparent",
                        }}
                      >
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                          {tr(`team.inbox.priority.${p()}`)}
                        </Text>
                      </Button>
                    );
                  }}
                </Each>
              </View>
            </View>

            <View style={{ gap: SPACE["1"] }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {tr("team.inbox.filters.type")}
                </Text>
                <Button
                  testID="team-inbox-filter-negate-types"
                  onPress={() => toggleNegated("types")}
                  style={{ paddingHorizontal: 4, paddingVertical: 1, borderRadius: RADIUS.sm }}
                >
                  <Text
                    style={{
                      fontSize: FONT["10"],
                      color: props.filters.negated.includes("types")
                        ? themeColor("error-fg", tokens().destructive)
                        : themeColor("text-tertiary", tokens().textTertiary),
                    }}
                  >
                    {tr("team.inbox.filters.exclude")}
                  </Text>
                </Button>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                <Each of={TYPE_GROUP_OPTIONS} key={(g) => g}>
                  {(g) => {
                    const token = () => `group:${g()}`;
                    const selected = () => props.filters.types.includes(token());
                    return (
                      <Button
                        testID={`team-inbox-filter-type-${g()}`}
                        onPress={() =>
                          props.onChangeFilters({
                            ...props.filters,
                            types: toggleFilterToken(props.filters.types, token()),
                          })
                        }
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: 3,
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: selected()
                            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                            : themeColor("border-default", tokens().borderDefault),
                          backgroundColor: selected()
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : "transparent",
                        }}
                      >
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                          {tr(`team.inbox.filters.typeGroups.${g()}`)}
                        </Text>
                      </Button>
                    );
                  }}
                </Each>
              </View>
            </View>

            <If when={activeFilterCount() > 0}>
              <View style={{ height: 1, backgroundColor: themeColor("border-default", tokens().borderDefault) }} />
              <Button
                testID="team-inbox-filter-all"
                onPress={() => {
                  props.onClearFilters();
                  filterOpen.set(false);
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 28,
                  borderRadius: RADIUS.md,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.list.clearFilters")}
                </Text>
              </Button>
            </If>
          </View>
        </AppPopover>

        <AppPopover
          open={moreOpen()}
          onOpenChange={({ open }) => moreOpen.set(open)}
          placement="bottom"
          align="end"
          trigger={
            <Button
              testID="team-inbox-more-trigger"
              accessibilityLabel={tr("team.inbox.menu.more")}
              tooltip={beatriceTooltip(tr("team.inbox.menu.more"), undefined, "bottom")}
              hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }}
              style={{
                width: 28,
                height: 28,
                borderRadius: RADIUS.md,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="more-horizontal" size={15} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          }
        >
          <View testID="team-inbox-more-popover" style={{ width: 224, padding: SPACE["1.5"], gap: 2 }}>
            <Button
              testID="team-inbox-compact-toggle"
              onPress={() => void setInboxCompactPref(!inboxCompactMode())}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                height: 30,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.inbox.menu.compact")}
              </Text>
              <If when={inboxCompactMode()}>
                <Icon name="check" size={14} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
              </If>
            </Button>

            <If when={props.viewTab === "inbox"}>
              <View style={{ height: 1, backgroundColor: themeColor("border-default", tokens().borderDefault), marginVertical: SPACE["0.5"] }} />
              {BULK_ITEMS.map(([action, iconName, labelKey]) => (
                <Button
                  testID={`team-inbox-bulk-${action}`}
                  onPress={() => {
                    moreOpen.set(false);
                    props.onBulkAction(action);
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    height: 30,
                    paddingHorizontal: SPACE["2"],
                    borderRadius: RADIUS.md,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["2"],
                  }}
                >
                  <Icon name={iconName} size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr(labelKey)}
                  </Text>
                </Button>
              ))}
            </If>
          </View>
        </AppPopover>
      </View>
    </View>
  );
}
