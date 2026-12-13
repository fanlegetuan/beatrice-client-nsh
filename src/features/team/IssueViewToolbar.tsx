/**
 * Team Issues & My Issues header, toolbar, FilterChipsBar, and quick-create strip
 * (`M6:team/IssuesPage` + `M6:team/MyIssuesPage`).
 */
import { Text, View, type ViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SavedIssueViewRecord } from "../../transport/teamP1Client";
import type { TeamIssueViewMode } from "../../transport/types";
import { IssueDisplayPopover, IssueFilterPopover } from "./IssueFilterDisplayPopovers";
import { IssuesBoardQuickCreateP2Bar } from "./IssueP2Panels";
import { IssueSavedViewsStrip } from "./IssueSavedViewsStrip";
import {
  countActiveIssueFilters,
  ISSUE_SCOPE_TABS,
  ISSUE_VIEW_MODES,
  MY_ISSUES_SCOPES,
  type IssueScopeTab,
  type IssueViewConfig,
  type MyIssuesScope,
} from "./issueViewsModel";

const VIEW_MODE_META: Record<TeamIssueViewMode, { icon: IconName; labelKey: string }> = {
  board: { icon: "columns-2", labelKey: "team.viewBoard" },
  list: { icon: "list", labelKey: "team.viewList" },
  table: { icon: "layout-grid", labelKey: "team.viewTable" },
  swimlanes: { icon: "rows-2", labelKey: "team.viewSwimlanes" },
  gantt: { icon: "calendar", labelKey: "team.viewGantt" },
};

export interface IssueViewToolbarProps {
  isMyIssues: boolean;
  myScope: MyIssuesScope;
  onChangeMyScope: (scope: MyIssuesScope) => void;
  shownCount: number;
  config: IssueViewConfig;
  onPatchConfig: (patch: Partial<IssueViewConfig>) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  workingCount: number;
  failedCount: number;
  failedOnly: boolean;
  onToggleFailedOnly: () => void;
  onClearAllFilters: () => void;
  activeSavedView: SavedIssueViewRecord | null;
  savedViewDirty: boolean;
  onSelectSavedView: (view: SavedIssueViewRecord | null) => void;
  onSavedViewUpdated: (view: SavedIssueViewRecord) => void;
  newTitleDraft: string;
  onNewTitleChange: (v: string) => void;
  onCreateIssue: () => void;
  onBindNewIssueInput: (ref: ViewRef | null) => void;
  onFocusCreate: () => void;
}

export function IssueViewToolbar(props: IssueViewToolbarProps) {
  const tokens = () => activeTheme().tokens;
  const filterCount = () => countActiveIssueFilters(props.config.filters) + (props.failedOnly ? 1 : 0);
  const hasChips = () => filterCount() > 0 || Boolean(props.searchQuery.trim());

  return (
    <View style={{ flexShrink: 0 }}>
      {/* 1. Page list header bar */}
      <View
        testID="team-issues-page-header"
        style={{
          minHeight: 46,
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["2"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], minWidth: 0 }}>
          <Icon name="list-todo" size={16} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.base, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {props.isMyIssues ? tr("team.nav.my-issues") : tr("team.nav.issues")}
          </Text>
          <Text
            testID="team-issues-total-count"
            style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}
          >
            {trVars("team.issues.count", { count: props.shownCount })}
          </Text>
        </View>

        <If
          when={props.isMyIssues}
          else={
            <Button
              testID="team-issues-header-new-btn"
              onPress={props.onFocusCreate}
              hoverStyle={{ opacity: 0.9 }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.md,
                backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Icon name="plus" size={13} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("team.newIssue")}
              </Text>
            </Button>
          }
        >
          <View
            testID="team-my-issues-scope-tabs"
            style={{
              height: 30,
              padding: 2,
              borderRadius: RADIUS.md,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Each of={MY_ISSUES_SCOPES} key={(sc) => sc}>
              {(sc) => {
                const active = () => props.myScope === sc();
                return (
                  <Button
                    testID={`team-my-scope-${sc()}`}
                    onPress={() => props.onChangeMyScope(sc())}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      height: 24,
                      paddingHorizontal: SPACE["2"],
                      borderRadius: RADIUS.sm,
                      backgroundColor: active()
                        ? themeColor("surface-chip", tokens().accentSoft)
                        : "transparent",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                        color: active()
                          ? themeColor("text-primary", tokens().textPrimary)
                          : themeColor("text-secondary", tokens().textSecondary),
                      }}
                    >
                      {tr(`team.issues.my.${sc()}`)}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </If>
      </View>

      {/* 2. Toolbar row */}
      <View
        style={{
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["2"],
        }}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"], minWidth: 0 }}>
          <If when={!props.isMyIssues}>
            <View testID="team-issues-scope-tabs" style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
              <Each of={ISSUE_SCOPE_TABS} key={(s) => s}>
                {(s) => {
                  const active = () => props.config.tab === s();
                  return (
                    <Button
                      testID={`team-scope-tab-${s()}`}
                      onPress={() => props.onPatchConfig({ tab: s() as IssueScopeTab })}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      style={{
                        height: 28,
                        paddingHorizontal: SPACE["2"],
                        borderRadius: RADIUS.md,
                        backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: FONT.xs,
                          fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                          color: active()
                            ? themeColor("text-primary", tokens().textPrimary)
                            : themeColor("text-secondary", tokens().textSecondary),
                        }}
                      >
                        {tr(`team.issues.scope.${s()}`)}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </If>

          <View style={{ width: 170 }}>
            <Input
              testID="team-issue-search"
              value={props.searchQuery}
              placeholder={tr("team.searchPlaceholder")}
              onChange={({ value }) => props.onSearchChange(value)}
              style={{
                height: 28,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT.xs,
                color: themeColor("text-primary", tokens().textPrimary),
                placeholderColor: themeColor("text-tertiary", tokens().textTertiary),
              }}
            />
          </View>

          {/* RunsChip */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
            <Button
              testID="team-issues-runs-working-chip"
              onPress={() =>
                props.onPatchConfig({
                  filters: {
                    ...props.config.filters,
                    working: !props.config.filters.working || undefined,
                    idle: undefined,
                  },
                })
              }
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: props.config.filters.working
                  ? themeColor("warning-fg", tokens().warning)
                  : themeColor("border-default", tokens().borderDefault),
                backgroundColor: props.config.filters.working
                  ? themeColor("warning-bg-soft", tokens().surfaceElevated)
                  : "transparent",
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Icon
                name="bot"
                size={12}
                color={
                  props.workingCount > 0
                    ? themeColor("warning-fg", tokens().warning)
                    : themeColor("text-tertiary", tokens().textTertiary)
                }
              />
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {props.workingCount > 0
                  ? trVars("team.issues.filter.runsWorking", { count: props.workingCount })
                  : tr("team.issues.filter.runsIdle")}
              </Text>
            </Button>
            <If when={props.failedCount > 0}>
              <Button
                testID="team-issues-runs-failed-chip"
                onPress={props.onToggleFailedOnly}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: themeColor("error-fg", tokens().destructive),
                  backgroundColor: props.failedOnly
                    ? themeColor("error-bg", tokens().surfaceElevated)
                    : "transparent",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1"],
                }}
              >
                <Icon name="triangle-alert" size={12} color={themeColor("error-fg", tokens().destructive)} />
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("error-fg", tokens().destructive) }}>
                  {trVars("team.issues.filter.runsFailed", { count: props.failedCount })}
                </Text>
              </Button>
            </If>
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1"], minWidth: 0, maxWidth: "100%" }}>
          <IssueFilterPopover
            config={props.config}
            filterCount={filterCount()}
            onPatchConfig={props.onPatchConfig}
          />
          <IssueDisplayPopover config={props.config} onPatchConfig={props.onPatchConfig} />

          {/* 5 View Mode Switcher */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 2,
              padding: 2,
              borderRadius: RADIUS.md,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              maxWidth: "100%",
            }}
          >
            <Each of={ISSUE_VIEW_MODES} key={(m) => m}>
              {(m) => {
                const active = () => props.config.mode === m();
                return (
                  <Button
                    testID={`team-view-${m()}`}
                    tooltip={beatriceTooltip(tr(VIEW_MODE_META[m()].labelKey), undefined, "bottom")}
                    onPress={() => props.onPatchConfig({ mode: m() })}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      height: 24,
                      paddingHorizontal: SPACE["1.5"],
                      borderRadius: RADIUS.sm,
                      backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["1"],
                    }}
                  >
                    <Icon
                      name={VIEW_MODE_META[m()].icon}
                      size={12}
                      color={
                        active()
                          ? themeColor("text-primary", tokens().textPrimary)
                          : themeColor("text-tertiary", tokens().textTertiary)
                      }
                    />
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                        color: active()
                          ? themeColor("text-primary", tokens().textPrimary)
                          : themeColor("text-secondary", tokens().textSecondary),
                      }}
                    >
                      {tr(VIEW_MODE_META[m()].labelKey)}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </View>
      </View>

      {/* 3. Active FilterChipsBar */}
      <If when={hasChips()}>
        <View
          testID="team-issues-filter-chips"
          style={{
            paddingHorizontal: SPACE["4"],
            paddingVertical: SPACE["1.5"],
            borderBottomWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: SPACE["1.5"],
          }}
        >
          {(
            [
              ["priority", props.config.filters.priority, "team.issues.filter.priority"],
              ["status", props.config.filters.status, "team.issues.filter.status"],
              ["assignee", props.config.filters.assignee, "team.issues.filter.assignee"],
              ["project", props.config.filters.project, "team.issues.filter.project"],
              ["label", props.config.filters.label, "team.issues.filter.labels"],
            ] as const
          ).map(([dim, vals, labelKey]) => (
            <If when={Boolean(vals?.length)}>
              <Button
                testID={`team-chip-clear-${dim}`}
                onPress={() => props.onPatchConfig({ filters: { ...props.config.filters, [dim]: undefined } })}
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface-chip", tokens().accentSoft),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1"],
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${tr(labelKey)}: ${(vals ?? []).length}`}
                </Text>
                <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
              </Button>
            </If>
          ))}
          <If when={Boolean(props.config.filters.working)}>
            <Button
              testID="team-chip-clear-working"
              onPress={() => props.onPatchConfig({ filters: { ...props.config.filters, working: undefined } })}
              style={{
                height: 24,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("warning-fg", tokens().warning),
                backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated),
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("warning-fg", tokens().warning) }}>
                {tr("team.issues.filter.working")}
              </Text>
              <Icon name="x" size={10} color={themeColor("warning-fg", tokens().warning)} />
            </Button>
          </If>
          <If when={Boolean(props.config.filters.idle)}>
            <Button
              testID="team-chip-clear-idle"
              onPress={() => props.onPatchConfig({ filters: { ...props.config.filters, idle: undefined } })}
              style={{
                height: 24,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-chip", tokens().accentSoft),
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.issues.filter.idle")}
              </Text>
              <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          </If>
          <If when={props.failedOnly}>
            <Button
              testID="team-chip-clear-failed"
              onPress={props.onToggleFailedOnly}
              style={{
                height: 24,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("error-fg", tokens().destructive),
                backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("error-fg", tokens().destructive) }}>
                {tr("team.issues.filter.failed")}
              </Text>
              <Icon name="x" size={10} color={themeColor("error-fg", tokens().destructive)} />
            </Button>
          </If>
          <Button
            testID="team-clear-filters-btn"
            onPress={props.onClearAllFilters}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ height: 24, paddingHorizontal: SPACE["2"], borderRadius: RADIUS.sm, justifyContent: "center" }}
          >
            <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>
              {tr("team.board.clearFilters")}
            </Text>
          </Button>
        </View>
      </If>

      {/* 4. Saved Views strip */}
      <IssueSavedViewsStrip
        isMyIssues={props.isMyIssues}
        myScope={props.myScope}
        config={props.config}
        activeSavedView={props.activeSavedView}
        savedViewDirty={props.savedViewDirty}
        onSelectSavedView={props.onSelectSavedView}
        onSavedViewUpdated={props.onSavedViewUpdated}
      />

      {/* 5. Quick create + P2 Agent Quick-Create strip */}
      <View
        style={{
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          gap: SPACE["2"],
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Input
              testID="team-new-issue-title"
              ref={(node) => props.onBindNewIssueInput(node)}
              value={props.newTitleDraft}
              placeholder={tr("team.newIssuePlaceholder")}
              onChange={({ value }) => props.onNewTitleChange(value)}
              onSubmit={props.onCreateIssue}
              style={{
                height: 30,
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT["13"],
                color: themeColor("text-primary", tokens().textPrimary),
                placeholderColor: themeColor("text-tertiary", tokens().textTertiary),
              }}
            />
          </View>
          <Button
            testID="team-new-issue-submit"
            onPress={props.onCreateIssue}
            hoverStyle={{ opacity: 0.9 }}
            style={{
              height: 30,
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.md,
              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
              {tr("team.newIssue")}
            </Text>
          </Button>
        </View>
        <IssuesBoardQuickCreateP2Bar />
      </View>
    </View>
  );
}
