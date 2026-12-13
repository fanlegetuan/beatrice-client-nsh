/**
 * FilterMenu & DisplayMenu popovers for Team Issues / My Issues (`M6:team/IssuesPage`).
 * Upstream references:
 *   - `client/apps/desktop/src/renderer/features/team/issues/IssuesView.tsx:692-774`
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/DisplayMenu.tsx`
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover } from "../../components/ui";
import { tr } from "../../i18n";
import { activeSpaceId, connectionMode } from "../../state/appStore";
import { spaceLabels, spaceMembers, spaceStatuses } from "../../state/teamSpaceSettingsStore";
import { spaceEmployees, spaceProjects, spaceSquads } from "../../state/teamStore";
import { getSpaceCatalog } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { statusNameToWireKey } from "../../transport/teamClient";
import {
  BOARD_GROUPINGS,
  effectiveIssueSort,
  isManualSortIgnored,
  ISSUE_CARD_PROPS,
  ISSUE_SORTS,
  ISSUE_TABLE_COLUMNS,
  SWIMLANE_GROUPINGS,
  TABLE_GROUPINGS,
  toggleStringIn,
  type IssueViewConfig,
} from "./issueViewsModel";

const PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;

/** Upstream `DisplayMenu.tsx:48-63`: full-row clickable switch row (28x16 pill track + 12x12 thumb). */
function DisplayToggleRow(props: {
  testID: string;
  label: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <Button
      testID={props.testID}
      onPress={() => props.onToggle(!props.checked)}
      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
      style={{
        height: 28,
        paddingHorizontal: SPACE["1.5"],
        borderRadius: RADIUS.sm,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SPACE["2"],
      }}
    >
      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
        {props.label}
      </Text>
      <View
        style={{
          width: 28,
          height: 16,
          borderRadius: RADIUS.full,
          padding: 2,
          backgroundColor: props.checked
            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
            : themeColor("todo-bar-track", tokens().borderDefault),
          justifyContent: "center",
          alignItems: props.checked ? "flex-end" : "flex-start",
        }}
      >
        <View
          style={{
            width: 12,
            height: 12,
            borderRadius: RADIUS.full,
            backgroundColor: props.checked
              ? themeColor("accent-pure-cta-fg", tokens().accentFg)
              : themeColor("surface", tokens().surfaceElevated),
          }}
        />
      </View>
    </Button>
  );
}

export function IssueFilterPopover(props: {
  config: IssueViewConfig;
  filterCount: number;
  onPatchConfig: (patch: Partial<IssueViewConfig>) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  const statusChoices = () => {
    const dynamic = spaceStatuses();
    if (dynamic.length > 0) {
      return dynamic.map((s) => ({ key: s.key ?? statusNameToWireKey(s.name), name: s.name }));
    }
    return [
      { key: "todo", name: "Open" },
      { key: "in_progress", name: "In Progress" },
      { key: "in_review", name: "In Review" },
      { key: "done", name: "Done" },
      { key: "cancelled", name: "Cancelled" },
    ];
  };

  const assigneeChoices = () => {
    const out: Array<{ value: string; label: string }> = [{ value: "none", label: tr("team.issues.filter.noAssignee") }];
    const catalog = getSpaceCatalog(spId());
    const members = Object.values(catalog.members);
    if (members.length > 0) {
      for (const m of members) out.push({ value: `member:${m.id}`, label: m.display_name || m.name });
    } else {
      for (const m of spaceMembers()) out.push({ value: `member:${m.user_id}`, label: m.display_name || m.username });
    }
    for (const e of spaceEmployees()) out.push({ value: `employee:${e.id}`, label: e.display_name || e.name });
    for (const s of spaceSquads()) out.push({ value: `squad:${s.id}`, label: s.name });
    return out;
  };

  const labelChoices = () => {
    const catalog = getSpaceCatalog(spId());
    const fromCat = Object.values(catalog.labels);
    const list = fromCat.length > 0 ? fromCat : spaceLabels();
    return [{ id: "none", name: tr("team.issues.filter.unlabeled"), color: "" }, ...list];
  };

  return (
    <AppPopover
      open={open()}
      onOpenChange={({ open: next }) => open.set(next)}
      align="end"
      placement="bottom"
      popupStyle={{ width: 256, padding: SPACE["2"], gap: SPACE["2"] }}
      trigger={
        <Button
          testID="team-issues-filter-btn"
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            backgroundColor: props.filterCount > 0 ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
          }}
        >
          <Icon name="filter" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: props.filterCount > 0 ? WEIGHT.medium : WEIGHT.normal,
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {props.filterCount > 0 ? `${tr("team.issues.filter.label")} ${props.filterCount}` : tr("team.issues.filter.label")}
          </Text>
        </Button>
      }
    >
      <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
        {tr("team.issues.filter.priority")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
        <Each of={PRIORITIES} key={(p) => p}>
          {(p) => {
            const active = () => (props.config.filters.priority ?? []).includes(p());
            return (
              <Button
                testID={`team-filter-prio-${p()}`}
                onPress={() =>
                  props.onPatchConfig({
                    filters: {
                      ...props.config.filters,
                      priority: toggleStringIn(props.config.filters.priority, p()),
                    },
                  })
                }
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["1.5"],
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  justifyContent: "center",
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

      <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
        {tr("team.issues.filter.status")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
        <Each of={statusChoices()} key={(s) => s.key}>
          {(s) => {
            const active = () => (props.config.filters.status ?? []).includes(s().key);
            return (
              <Button
                testID={`team-filter-status-${s().key}`}
                onPress={() =>
                  props.onPatchConfig({
                    filters: {
                      ...props.config.filters,
                      status: toggleStringIn(props.config.filters.status, s().key),
                    },
                  })
                }
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["1.5"],
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {s().name}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>

      <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
        {tr("team.issues.filter.assignee")}
      </Text>
      <Scroll style={{ maxHeight: 112 }} contentStyle={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
        <Each of={assigneeChoices()} key={(a) => a.value}>
          {(a) => {
            const active = () => (props.config.filters.assignee ?? []).includes(a().value);
            return (
              <Button
                testID={`team-filter-assignee-${a().value}`}
                onPress={() =>
                  props.onPatchConfig({
                    filters: {
                      ...props.config.filters,
                      assignee: toggleStringIn(props.config.filters.assignee, a().value),
                    },
                  })
                }
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["1.5"],
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                  {a().label}
                </Text>
              </Button>
            );
          }}
        </Each>
      </Scroll>

      <If when={spaceProjects().length > 0}>
        <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.filter.project")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
          <Each
            of={[{ id: "none", name: tr("team.issues.filter.noProject") }, ...spaceProjects().map((p) => ({ id: p.id, name: p.name }))]}
            key={(p) => p.id}
          >
            {(p) => {
              const active = () => (props.config.filters.project ?? []).includes(p().id);
              return (
                <Button
                  testID={`team-filter-project-${p().id}`}
                  onPress={() =>
                    props.onPatchConfig({
                      filters: {
                        ...props.config.filters,
                        project: toggleStringIn(props.config.filters.project, p().id),
                      },
                    })
                  }
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["1.5"],
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {p().name}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>

      <If when={labelChoices().length > 1}>
        <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.filter.labels")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
          <Each of={labelChoices()} key={(l) => l.id}>
            {(l) => {
              const active = () => (props.config.filters.label ?? []).includes(l().id);
              return (
                <Button
                  testID={`team-filter-label-${l().id}`}
                  onPress={() =>
                    props.onPatchConfig({
                      filters: {
                        ...props.config.filters,
                        label: toggleStringIn(props.config.filters.label, l().id),
                      },
                    })
                  }
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["1.5"],
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {l().name}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>

      <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
        {tr("team.issues.filter.agentStatus")}
      </Text>
      <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
        <Button
          testID="team-filter-agent-working"
          onPress={() =>
            props.onPatchConfig({
              filters: {
                ...props.config.filters,
                working: !props.config.filters.working || undefined,
                idle: undefined,
              },
            })
          }
          style={{
            flex: 1,
            height: 24,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: props.config.filters.working ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.issues.filter.working")}
          </Text>
        </Button>
        <Button
          testID="team-filter-agent-idle"
          onPress={() =>
            props.onPatchConfig({
              filters: {
                ...props.config.filters,
                idle: !props.config.filters.idle || undefined,
                working: undefined,
              },
            })
          }
          style={{
            flex: 1,
            height: 24,
            borderRadius: RADIUS.sm,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: props.config.filters.idle ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.issues.filter.idle")}
          </Text>
        </Button>
      </View>
    </AppPopover>
  );
}

export function IssueDisplayPopover(props: {
  config: IssueViewConfig;
  onPatchConfig: (patch: Partial<IssueViewConfig>) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);
  const sortInfo = () => effectiveIssueSort(props.config);
  const manualOff = () => isManualSortIgnored({ ...props.config, sort: "position" });
  const supportsCardProps = () =>
    props.config.mode === "board" || props.config.mode === "list" || props.config.mode === "swimlanes";

  const statusChoices = () => {
    const dynamic = spaceStatuses();
    if (dynamic.length > 0) {
      return dynamic.map((s) => ({ key: s.key ?? statusNameToWireKey(s.name), name: s.name }));
    }
    return [
      { key: "todo", name: "Open" },
      { key: "in_progress", name: "In Progress" },
      { key: "in_review", name: "In Review" },
      { key: "done", name: "Done" },
      { key: "cancelled", name: "Cancelled" },
    ];
  };

  return (
    <AppPopover
      open={open()}
      onOpenChange={({ open: next }) => open.set(next)}
      align="end"
      placement="bottom"
      popupStyle={{ width: 288, padding: SPACE["2"], gap: SPACE["2"] }}
      trigger={
        <Button
          testID="team-issues-display-btn"
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
          }}
        >
          <Icon name="sliders" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.issues.display.label")}
          </Text>
        </Button>
      }
    >
      <If when={props.config.mode === "board" || props.config.mode === "list"}>
        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.display.grouping")}
        </Text>
        <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
          <Each of={BOARD_GROUPINGS} key={(g) => g}>
            {(g) => (
              <Button
                testID={`team-display-group-${g()}`}
                onPress={() => props.onPatchConfig({ grouping: g() })}
                style={{
                  flex: 1,
                  height: 26,
                  borderRadius: RADIUS.sm,
                  backgroundColor: props.config.grouping === g() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr(`team.issues.group.${g()}`)}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </If>

      <If when={props.config.mode === "table"}>
        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.display.grouping")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
          <Each of={TABLE_GROUPINGS} key={(g) => g}>
            {(g) => (
              <Button
                testID={`team-display-table-group-${g()}`}
                onPress={() => props.onPatchConfig({ table_grouping: g() })}
                style={{
                  height: 26,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.sm,
                  backgroundColor: props.config.table_grouping === g() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr(`team.issues.group.${g()}`)}
                </Text>
              </Button>
            )}
          </Each>
        </View>
        <DisplayToggleRow
          testID="team-display-table-hierarchy"
          label={tr("team.issues.display.hierarchy")}
          checked={props.config.table_hierarchy}
          onToggle={(checked) => props.onPatchConfig({ table_hierarchy: checked })}
        />
      </If>

      <If when={props.config.mode === "swimlanes"}>
        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.display.swimlane")}
        </Text>
        <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
          <Each of={SWIMLANE_GROUPINGS} key={(g) => g}>
            {(g) => (
              <Button
                testID={`team-display-swimlane-${g()}`}
                onPress={() => props.onPatchConfig({ swimlane: g() })}
                style={{
                  flex: 1,
                  height: 26,
                  borderRadius: RADIUS.sm,
                  backgroundColor: props.config.swimlane === g() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr(`team.issues.group.${g()}`)}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </If>

      <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
        {tr("team.issues.display.sort")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
        <Each of={ISSUE_SORTS.filter((s) => s !== "position" || !manualOff())} key={(s) => s}>
          {(s) => (
            <Button
              testID={`team-display-sort-${s()}`}
              onPress={() => props.onPatchConfig({ sort: s(), direction: sortInfo().direction })}
              style={{
                height: 24,
                paddingHorizontal: SPACE["1.5"],
                borderRadius: RADIUS.sm,
                backgroundColor: sortInfo().sort === s() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(`team.issues.sort.${s()}`)}
              </Text>
            </Button>
          )}
        </Each>
        <If when={sortInfo().sort !== "position"}>
          <Button
            testID="team-display-sort-direction"
            onPress={() =>
              props.onPatchConfig({
                sort: sortInfo().sort,
                direction: sortInfo().direction === "desc" ? "asc" : "desc",
              })
            }
            style={{
              height: 24,
              paddingHorizontal: SPACE["2"],
              borderRadius: RADIUS.sm,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {sortInfo().direction === "desc" ? tr("team.issues.display.desc") : tr("team.issues.display.asc")}
            </Text>
          </Button>
        </If>
      </View>

      <DisplayToggleRow
        testID="team-display-show-subissues"
        label={tr("team.issues.display.showSubIssues")}
        checked={props.config.show_sub_issues}
        onToggle={(checked) => props.onPatchConfig({ show_sub_issues: checked })}
      />
      <If when={props.config.mode === "board"}>
        <DisplayToggleRow
          testID="team-display-collapse-empty"
          label={tr("team.issues.display.collapseEmpty")}
          checked={props.config.collapse_empty}
          onToggle={(checked) => props.onPatchConfig({ collapse_empty: checked })}
        />
      </If>

      <If when={supportsCardProps()}>
        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.display.cardProperties")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
          <Each of={ISSUE_CARD_PROPS} key={(prop) => prop}>
            {(prop) => {
              const active = () => Boolean(props.config.card[prop()]);
              return (
                <Button
                  testID={`team-display-card-${prop()}`}
                  onPress={() =>
                    props.onPatchConfig({
                      card: { ...props.config.card, [prop()]: !active() },
                    })
                  }
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["1.5"],
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr(`team.issues.card.${prop()}`)}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>

      <If when={props.config.mode === "table"}>
        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.issues.display.columns")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
          <Each of={ISSUE_TABLE_COLUMNS.filter((c) => c !== "title")} key={(c) => c}>
            {(col) => {
              const active = () => props.config.columns.includes(col());
              return (
                <Button
                  testID={`team-display-col-${col()}`}
                  onPress={() =>
                    props.onPatchConfig({
                      columns: [
                        "title",
                        ...(active()
                          ? props.config.columns.filter((c) => c !== "title" && c !== col())
                          : [...props.config.columns.filter((c) => c !== "title"), col()]),
                      ],
                    })
                  }
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["1.5"],
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr(`team.issues.col.${col()}`)}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>

      <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
        {tr("team.issues.display.shownStatuses")}
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
        <Each of={statusChoices()} key={(s) => s.key}>
          {(s) => {
            const shown = () => !props.config.hidden_statuses.includes(s().key);
            return (
              <Button
                testID={`team-display-status-${s().key}`}
                onPress={() =>
                  props.onPatchConfig({
                    hidden_statuses: toggleStringIn(props.config.hidden_statuses, s().key),
                  })
                }
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["1.5"],
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: shown() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {s().name}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>
    </AppPopover>
  );
}
