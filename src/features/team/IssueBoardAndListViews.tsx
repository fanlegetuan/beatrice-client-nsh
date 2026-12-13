/**
 * Upstream-aligned Kanban Board (`IssueBoardCanvas`) & Grouped Collapsible List (`IssueListCanvas`)
 * for M6 Batch 2 (`M6:team/IssuesPage`, `M6:team/MyIssuesPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/issues/IssueViews.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/display.tsx`
 *
 * Deviation from upstream:
 *   NSH lacks `@dnd-kit` pointer drag across board columns / list groups; cards preserve explicit
 *   `<` / `>` quick-move status controls (`team-issue-move-prev-*` / `team-issue-move-next-*`)
 *   calling the exact same `PATCH /team/v1/issues/{id}` wire contract.
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { AppPopover, beatriceTooltip } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { activeIssueId, activeSpaceId } from "../../state/appStore";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamIssueSummary } from "../../transport/types";
import {
  BOARD_COLLAPSED_STRIP_WIDTH,
  BOARD_COL_MAX_WIDTH,
  BOARD_COL_MIN_WIDTH,
  descriptionPreview,
  isIssueOverdue,
  LIST_GROUP_HEADER_HEIGHT,
  LIST_ROW_HEIGHT,
  type IssueGroupBucket,
  type IssueViewConfig,
} from "./issueViewsModel";
import { TeamAvatarBadge } from "./TeamNavBits";

export function issueStatusVisual(
  statusName: string,
  statusCategory?: string | null,
): { icon: IconName; colorKey: BeatriceColorKey } {
  const cat = (statusCategory ?? "").toLowerCase();
  const low = statusName.toLowerCase();
  if (cat === "done" || cat === "completed" || low === "done" || low === "completed") {
    return { icon: "circle-check", colorKey: "card-status-done" };
  }
  if (cat === "closed" || cat === "cancelled" || low.includes("cancel")) {
    return { icon: "circle-stop", colorKey: "text-tertiary" };
  }
  if (low.includes("block")) {
    return { icon: "circle-alert", colorKey: "error-fg" };
  }
  if (cat === "started" || low.includes("progress") || low.includes("review")) {
    return { icon: "circle-dot", colorKey: "warning-fg" };
  }
  return { icon: "circle-dashed", colorKey: "text-tertiary" };
}

export function issuePriorityVisual(priority: TeamIssueSummary["priority"]): {
  label: string;
  colorKey: BeatriceColorKey;
} {
  if (priority === "urgent") return { label: "!!!", colorKey: "error-fg" };
  if (priority === "high") return { label: "!!", colorKey: "warning-fg" };
  if (priority === "medium") return { label: "!", colorKey: "text-secondary" };
  if (priority === "low") return { label: "↓", colorKey: "text-tertiary" };
  return { label: "—", colorKey: "text-tertiary" };
}

export function IssueSelectCheckbox(props: {
  issueId: string;
  checked: boolean;
  onToggle: (issueId: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <Button
      testID={`team-issue-select-${props.issueId}`}
      onPress={() => props.onToggle(props.issueId)}
      style={{
        width: 16,
        height: 16,
        flexShrink: 0,
        borderRadius: RADIUS.sm,
        borderWidth: 1,
        borderColor: props.checked
          ? themeColor("accent-cta-bg-pure", tokens().accentBg)
          : themeColor("border-default", tokens().borderDefault),
        backgroundColor: props.checked
          ? themeColor("accent-cta-bg-pure", tokens().accentBg)
          : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <If when={props.checked}>
        <Icon name="check" size={10} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
      </If>
    </Button>
  );
}

/** Upstream `display.tsx:46-63`: compact 32px progress bar + `done/total`. */
export function IssueChildProgress(props: { progress: { done: number; total: number } | null | undefined }) {
  const tokens = () => activeTheme().tokens;
  return (
    <If when={Boolean(props.progress && props.progress.total > 0)}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
        <View
          style={{
            width: 32,
            height: 4,
            borderRadius: RADIUS.full,
            backgroundColor: themeColor("todo-bar-track", tokens().borderDefault),
            overflow: "hidden",
          }}
        >
          <View
            style={{
              height: 4,
              width: `${Math.min(100, Math.round(((props.progress?.done ?? 0) / Math.max(1, props.progress?.total ?? 1)) * 100))}%`,
              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
            }}
          />
        </View>
        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {`${props.progress?.done ?? 0}/${props.progress?.total ?? 0}`}
        </Text>
      </View>
    </If>
  );
}

export interface IssueBoardCanvasProps {
  groups: readonly IssueGroupBucket[];
  config: IssueViewConfig;
  selectedIds: readonly string[];
  activeRunIssueIds: ReadonlySet<string>;
  failedRunIssueIds: ReadonlySet<string>;
  onOpenIssue: (issueId: string) => void;
  onToggleSelect: (issueId: string) => void;
  onQuickMoveStatus: (issue: TeamIssueSummary, targetStatusName: string) => void;
  onHideStatus: (statusKey: string) => void;
  onFocusCreate: () => void;
}

export function IssueBoardCanvas(props: IssueBoardCanvasProps) {
  const tokens = () => activeTheme().tokens;
  const expandedEmpty = signal<Record<string, boolean>>({});
  const colMenuKey = signal<string | null>(null);

  const selectedSet = () => new Set(props.selectedIds);
  const statusCols = () => props.groups.filter((g) => Boolean(g.statusKey)).map((g) => g.label);

  const isCollapsedEmpty = (col: IssueGroupBucket) =>
    props.config.collapse_empty && col.issues.length === 0 && !expandedEmpty()[col.key];

  return (
    <Scroll horizontal testID="team-issues-board" style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: SPACE["3"], gap: SPACE["3"], alignItems: "stretch" }}>
      <Each of={props.groups} key={(col) => col.key}>
        {(col, colIdx) => {
          const prevStatus = () => {
            if (!col().statusKey) return null;
            const list = statusCols();
            const i = list.indexOf(col().label);
            return i > 0 ? list[i - 1] : null;
          };
          const nextStatus = () => {
            if (!col().statusKey) return null;
            const list = statusCols();
            const i = list.indexOf(col().label);
            return i >= 0 && i + 1 < list.length ? list[i + 1] : null;
          };
          const visual = () => issueStatusVisual(col().label, col().statusCategory);

          return (
            <If
              when={isCollapsedEmpty(col())}
              else={
                <View
                  testID={`team-board-col-${col().key}`}
                  style={{
                    width: Math.min(BOARD_COL_MAX_WIDTH, Math.max(BOARD_COL_MIN_WIDTH, 268)),
                    minWidth: BOARD_COL_MIN_WIDTH,
                    maxWidth: BOARD_COL_MAX_WIDTH,
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-hover-soft", tokens().surfaceElevated),
                    flexShrink: 0,
                  }}
                >
                  {/* Column header: h-9 (36px), icon + label + count + hide menu + quick add */}
                  <View
                    style={{
                      height: 36,
                      paddingLeft: SPACE["3"],
                      paddingRight: SPACE["1.5"],
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["1.5"],
                    }}
                  >
                    <If when={Boolean(col().statusKey)}>
                      <Icon name={visual().icon} size={13} color={themeColor(visual().colorKey, tokens().textTertiary)} />
                    </If>
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.medium,
                        color: themeColor("text-secondary", tokens().textSecondary),
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {col().label}
                    </Text>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {String(col().issues.length)}
                    </Text>
                    <View style={{ flex: 1 }} />
                    <If when={Boolean(col().statusKey)}>
                      <AppPopover
                        open={colMenuKey() === col().key}
                        onOpenChange={({ open }) => colMenuKey.set(open ? col().key : null)}
                        align="end"
                        placement="bottom"
                        popupStyle={{ width: 148, padding: SPACE["1"] }}
                        trigger={
                          <Button
                            testID={`team-board-col-menu-${col().key}`}
                            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                            style={{ width: 24, height: 24, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center" }}
                          >
                            <Icon name="more-horizontal" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
                          </Button>
                        }
                      >
                        <Button
                          testID={`team-board-col-hide-${col().key}`}
                          onPress={() => {
                            colMenuKey.set(null);
                            if (col().statusKey) props.onHideStatus(col().statusKey!);
                          }}
                          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                          style={{ height: 28, paddingHorizontal: SPACE["2"], borderRadius: RADIUS.sm, justifyContent: "center" }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {tr("team.issues.group.hideColumn")}
                          </Text>
                        </Button>
                      </AppPopover>
                    </If>
                    <Button
                      testID={`team-board-col-add-${col().key}`}
                      tooltip={beatriceTooltip(tr("team.issues.group.addInGroup"))}
                      onPress={props.onFocusCreate}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      style={{ width: 24, height: 24, borderRadius: RADIUS.md, alignItems: "center", justifyContent: "center" }}
                    >
                      <Icon name="plus" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    </Button>
                  </View>

                  {/* Column cards */}
                  <View style={{ paddingHorizontal: SPACE["2"], paddingBottom: SPACE["2"], gap: SPACE["2"] }}>
                    <If
                      when={col().issues.length > 0}
                      else={
                        <View style={{ paddingVertical: SPACE["6"], alignItems: "center", justifyContent: "center" }}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                            {tr("team.issues.group.emptyColumn")}
                          </Text>
                        </View>
                      }
                    >
                      <Each of={col().issues} key={(it) => it.id}>
                        {(it) => {
                          const isSelected = () => selectedSet().has(it().id);
                          const isActive = () => activeIssueId() === it().id;
                          const isWorking = () => props.activeRunIssueIds.has(it().id);
                          const isFailed = () => props.failedRunIssueIds.has(it().id);
                          const prio = () => issuePriorityVisual(it().priority);
                          const preview = () =>
                            props.config.card.description ? descriptionPreview(it().description) : "";
                          const assigneeLabel = () =>
                            it().assignee_id
                              ? resolveActorName(
                                  it().space_id || activeSpaceId(),
                                  it().assignee_type ?? "member",
                                  it().assignee_id,
                                  it().assignee_name,
                                )
                              : "";
                          const catalog = () => getSpaceCatalog(it().space_id || activeSpaceId());
                          const projectTitle = () =>
                            it().project_id ? (catalog().projects[it().project_id!]?.name ?? it().project_id) : "";
                          const labelTags = () =>
                            (it().label_ids ?? [])
                              .map((lid) => catalog().labels[lid])
                              .filter((l): l is NonNullable<typeof l> => Boolean(l))
                              .slice(0, 2);

                          return (
                            <View
                              style={{
                                borderRadius: RADIUS.md,
                                borderWidth: 1,
                                borderColor: isFailed()
                                  ? themeColor("error-fg", tokens().destructive)
                                  : isSelected() || isActive()
                                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                                    : themeColor("border-default", tokens().borderDefault),
                                backgroundColor:
                                  isSelected() || isActive()
                                    ? themeColor("surface-chip", tokens().accentSoft)
                                    : themeColor("surface-elevated", tokens().surfaceElevated),
                                padding: SPACE["2.5"],
                                gap: SPACE["1.5"],
                              }}
                            >
                              {/* Row 1: Checkbox + Priority + Identifier + Working + Move arrows */}
                              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                                <IssueSelectCheckbox
                                  issueId={it().id}
                                  checked={isSelected()}
                                  onToggle={props.onToggleSelect}
                                />
                                <If when={props.config.card.priority}>
                                  <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor(prio().colorKey, tokens().textTertiary) }}>
                                    {prio().label}
                                  </Text>
                                </If>
                                <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                  {it().identifier}
                                </Text>
                                <View style={{ flex: 1 }} />
                                <If when={isWorking()}>
                                  <View
                                    style={{
                                      paddingHorizontal: 5,
                                      paddingVertical: 1,
                                      borderRadius: RADIUS.full,
                                      backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated),
                                    }}
                                  >
                                    <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("warning-fg", tokens().warning) }}>
                                      {tr("team.inbox.list.activityRunning")}
                                    </Text>
                                  </View>
                                </If>
                                <If when={Boolean(prevStatus())}>
                                  <Button
                                    testID={`team-issue-move-prev-${it().id}`}
                                    tooltip={beatriceTooltip(tr("team.board.movePrev"))}
                                    onPress={() => {
                                      const target = prevStatus();
                                      if (target) props.onQuickMoveStatus(it(), target);
                                    }}
                                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                                    style={{ width: 18, height: 18, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" }}
                                  >
                                    <Icon name="chevron-left" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                                  </Button>
                                </If>
                                <If when={Boolean(nextStatus())}>
                                  <Button
                                    testID={`team-issue-move-next-${it().id}`}
                                    tooltip={beatriceTooltip(tr("team.board.moveNext"))}
                                    onPress={() => {
                                      const target = nextStatus();
                                      if (target) props.onQuickMoveStatus(it(), target);
                                    }}
                                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                                    style={{ width: 18, height: 18, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" }}
                                  >
                                    <Icon name="chevron-right" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                                  </Button>
                                </If>
                              </View>

                              {/* Row 2: Clickable 15px Title (3-line clamp) */}
                              <Button
                                testID={`team-issue-card-${it().id}`}
                                onPress={() => props.onOpenIssue(it().id)}
                                style={{ alignItems: "flex-start" }}
                              >
                                <Text
                                  style={{
                                    fontSize: FONT["15"],
                                    fontWeight: WEIGHT.medium,
                                    color: themeColor("text-primary", tokens().textPrimary),
                                    numberOfLines: 3,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {it().title}
                                </Text>
                              </Button>

                              {/* Optional Description preview */}
                              <If when={Boolean(preview())}>
                                <Text
                                  style={{
                                    fontSize: FONT.xs,
                                    color: themeColor("text-secondary", tokens().textSecondary),
                                    numberOfLines: 1,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {preview()}
                                </Text>
                              </If>

                              {/* Optional Start/Due Dates + Child Progress */}
                              <If
                                when={Boolean(
                                  (props.config.card.startDate && it().start_date) ||
                                    (props.config.card.dueDate && it().due_date) ||
                                    (props.config.card.childProgress && it().child_progress && it().child_progress!.total > 0),
                                )}
                              >
                                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"] }}>
                                  <If when={Boolean(props.config.card.startDate && it().start_date)}>
                                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                      {it().start_date ?? ""}
                                    </Text>
                                  </If>
                                  <If when={Boolean(props.config.card.dueDate && it().due_date)}>
                                    <Text
                                      style={{
                                        fontSize: FONT["11"],
                                        color: isIssueOverdue(it().due_date, it().status_category)
                                          ? themeColor("error-fg", tokens().destructive)
                                          : themeColor("text-tertiary", tokens().textTertiary),
                                      }}
                                    >
                                      {it().due_date ?? ""}
                                    </Text>
                                  </If>
                                  <If when={props.config.card.childProgress}>
                                    <IssueChildProgress progress={it().child_progress} />
                                  </If>
                                </View>
                              </If>

                              {/* Optional Project + Label chips */}
                              <If
                                when={Boolean(
                                  (props.config.card.project && props.config.grouping !== "project" && projectTitle()) ||
                                    (props.config.card.labels && labelTags().length > 0),
                                )}
                              >
                                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1"] }}>
                                  <If when={Boolean(props.config.card.project && props.config.grouping !== "project" && projectTitle())}>
                                    <View
                                      style={{
                                        paddingHorizontal: 5,
                                        paddingVertical: 1,
                                        borderRadius: RADIUS.sm,
                                        backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                                      }}
                                    >
                                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                                        {projectTitle()}
                                      </Text>
                                    </View>
                                  </If>
                                  <If when={props.config.card.labels}>
                                    <Each of={labelTags()} key={(lbl) => lbl.id}>
                                      {(lbl) => (
                                        <View
                                          style={{
                                            flexDirection: "row",
                                            alignItems: "center",
                                            gap: 4,
                                            paddingHorizontal: 5,
                                            paddingVertical: 1,
                                            borderRadius: RADIUS.full,
                                            borderWidth: 1,
                                            borderColor: themeColor("border-default", tokens().borderDefault),
                                          }}
                                        >
                                          <View style={{ width: 6, height: 6, borderRadius: RADIUS.full, backgroundColor: lbl().color || themeColor("text-tertiary", tokens().textTertiary) }} />
                                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                                            {lbl().name}
                                          </Text>
                                        </View>
                                      )}
                                    </Each>
                                  </If>
                                </View>
                              </If>

                              {/* Footer row: Assignee + Failed tag or updated_at */}
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], minHeight: 20 }}>
                                <If when={props.config.card.assignee && props.config.grouping !== "assignee"}>
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flex: 1, minWidth: 0 }}>
                                    <If
                                      when={Boolean(assigneeLabel())}
                                      else={
                                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                          {tr("team.issues.card.unassigned")}
                                        </Text>
                                      }
                                    >
                                      <TeamAvatarBadge name={assigneeLabel()} size="sm" />
                                      <Text
                                        style={{
                                          flex: 1,
                                          minWidth: 0,
                                          fontSize: FONT.xs,
                                          color: themeColor("text-secondary", tokens().textSecondary),
                                          numberOfLines: 1,
                                          textOverflow: "ellipsis",
                                        }}
                                      >
                                        {assigneeLabel()}
                                      </Text>
                                    </If>
                                  </View>
                                </If>

                                <If
                                  when={isFailed()}
                                  else={
                                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary), flexShrink: 0 }}>
                                      {it().updated_at}
                                    </Text>
                                  }
                                >
                                  <View
                                    style={{
                                      paddingHorizontal: 5,
                                      paddingVertical: 1,
                                      borderRadius: RADIUS.full,
                                      backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
                                      flexDirection: "row",
                                      alignItems: "center",
                                      gap: 3,
                                    }}
                                  >
                                    <Icon name="triangle-alert" size={10} color={themeColor("error-fg", tokens().destructive)} />
                                    <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("error-fg", tokens().destructive) }}>
                                      {tr("team.issues.filter.failed")}
                                    </Text>
                                  </View>
                                </If>
                              </View>
                            </View>
                          );
                        }}
                      </Each>
                    </If>
                  </View>
                </View>
              }
            >
              {/* Collapsed empty column 44px strip (upstream IssueViews.tsx:1335-1353) */}
              <Button
                testID={`team-board-col-collapsed-${col().key}`}
                tooltip={beatriceTooltip(trVars("team.issues.group.expandColumn", { name: col().label }))}
                onPress={() => expandedEmpty.set({ ...expandedEmpty(), [col().key]: true })}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  width: BOARD_COLLAPSED_STRIP_WIDTH,
                  flexShrink: 0,
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface-hover-soft", tokens().surfaceElevated),
                  paddingVertical: SPACE["2.5"],
                  alignItems: "center",
                  gap: SPACE["2"],
                }}
              >
                <If when={Boolean(col().statusKey)}>
                  <Icon name={visual().icon} size={13} color={themeColor(visual().colorKey, tokens().textTertiary)} />
                </If>
                <Text
                  style={{
                    fontSize: FONT["11"],
                    fontWeight: WEIGHT.medium,
                    color: themeColor("text-secondary", tokens().textSecondary),
                    textAlign: "center",
                    numberOfLines: 2,
                    textOverflow: "ellipsis",
                    paddingHorizontal: 2,
                  }}
                >
                  {col().label}
                </Text>
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>0</Text>
              </Button>
            </If>
          );
        }}
      </Each>
    </Scroll>
  );
}

export interface IssueListCanvasProps {
  groups: readonly IssueGroupBucket[];
  groupOpenState: Readonly<Record<string, boolean>>;
  onToggleGroupOpen: (groupKey: string, nextOpen: boolean) => void;
  config: IssueViewConfig;
  selectedIds: readonly string[];
  activeRunIssueIds: ReadonlySet<string>;
  failedRunIssueIds: ReadonlySet<string>;
  hiddenWindowCount: number;
  onShowMore: () => void;
  onOpenIssue: (issueId: string) => void;
  onToggleSelect: (issueId: string) => void;
  onSelectMany: (ids: readonly string[], on: boolean) => void;
  onFocusCreate: () => void;
}

export function IssueListCanvas(props: IssueListCanvasProps) {
  const tokens = () => activeTheme().tokens;
  const selectedSet = () => new Set(props.selectedIds);

  return (
    <Scroll testID="team-issues-list" style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: SPACE["2"], gap: SPACE["2"] }}>
      <Each of={props.groups} key={(g) => g.key}>
        {(g) => {
          const isExpanded = () => props.groupOpenState[g().key] ?? g().issues.length > 0;
          const allSelected = () =>
            g().issues.length > 0 && g().issues.every((it) => selectedSet().has(it.id));
          const visual = () => issueStatusVisual(g().label, g().statusCategory);

          return (
            <View testID={`team-list-group-${g().key}`} style={{ gap: 2 }}>
              {/* Group header: h-10 (40px) */}
              <View
                style={{
                  height: LIST_GROUP_HEADER_HEIGHT,
                  paddingLeft: SPACE["3"],
                  paddingRight: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("surface-hover-soft", tokens().surfaceElevated),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["2"],
                }}
              >
                <If when={g().issues.length > 0}>
                  <Button
                    testID={`team-list-group-select-${g().key}`}
                    onPress={() => props.onSelectMany(g().issues.map((i) => i.id), !allSelected())}
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: RADIUS.sm,
                      borderWidth: 1,
                      borderColor: allSelected()
                        ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                        : themeColor("border-default", tokens().borderDefault),
                      backgroundColor: allSelected()
                        ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                        : "transparent",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <If when={allSelected()}>
                      <Icon name="check" size={10} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
                    </If>
                  </Button>
                </If>
                <Button
                  testID={`team-list-group-toggle-${g().key}`}
                  onPress={() => props.onToggleGroupOpen(g().key, !isExpanded())}
                  style={{ flex: 1, minWidth: 0, height: LIST_GROUP_HEADER_HEIGHT, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
                >
                  <Icon
                    name={isExpanded() ? "chevron-down" : "chevron-right"}
                    size={13}
                    color={themeColor("text-tertiary", tokens().textTertiary)}
                  />
                  <If when={Boolean(g().statusKey)}>
                    <Icon name={visual().icon} size={13} color={themeColor(visual().colorKey, tokens().textTertiary)} />
                  </If>
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {g().label}
                  </Text>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {String(g().issues.length)}
                  </Text>
                </Button>
                <Button
                  onPress={props.onFocusCreate}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{ width: 26, height: 26, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="plus" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
                </Button>
              </View>

              <If when={isExpanded()}>
                <If
                  when={g().issues.length > 0}
                  else={
                    <View style={{ paddingVertical: SPACE["4"], alignItems: "center" }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {tr("team.issues.group.emptyGroup")}
                      </Text>
                    </View>
                  }
                >
                  <Each of={g().issues} key={(it) => it.id}>
                    {(it) => {
                      const isSel = () => selectedSet().has(it().id);
                      const isAct = () => activeIssueId() === it().id;
                      const prio = () => issuePriorityVisual(it().priority);
                      const stVis = () => issueStatusVisual(it().status_name, it().status_category);
                      const catalog = () => getSpaceCatalog(it().space_id || activeSpaceId());
                      const assigneeLabel = () =>
                        it().assignee_id
                          ? resolveActorName(
                              it().space_id || activeSpaceId(),
                              it().assignee_type ?? "member",
                              it().assignee_id,
                              it().assignee_name,
                            )
                          : "";
                      const projectLabel = () =>
                        it().project_id ? (catalog().projects[it().project_id!]?.name ?? it().project_id!) : "";
                      const firstLabel = () => {
                        const firstId = it().label_ids?.[0];
                        return firstId ? catalog().labels[firstId] ?? null : null;
                      };
                      return (
                        <View
                          style={{
                            height: LIST_ROW_HEIGHT,
                            marginHorizontal: SPACE["1.5"],
                            paddingHorizontal: SPACE["2.5"],
                            borderRadius: RADIUS.lg,
                            backgroundColor:
                              isSel() || isAct()
                                ? themeColor("surface-chip", tokens().accentSoft)
                                : "transparent",
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["2"],
                          }}
                        >
                          <IssueSelectCheckbox
                            issueId={it().id}
                            checked={isSel()}
                            onToggle={props.onToggleSelect}
                          />
                          <Button
                            testID={`team-issue-row-${it().id}`}
                            onPress={() => props.onOpenIssue(it().id)}
                            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              height: LIST_ROW_HEIGHT,
                              borderRadius: RADIUS.md,
                              flexDirection: "row",
                              alignItems: "center",
                              gap: SPACE["2"],
                            }}
                          >
                            <If when={props.config.card.priority}>
                              <Text style={{ width: 18, fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor(prio().colorKey, tokens().textTertiary) }}>
                                {prio().label}
                              </Text>
                            </If>
                            <Text style={{ width: 64, flexShrink: 0, fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                              {it().identifier}
                            </Text>
                            <Icon name={stVis().icon} size={13} color={themeColor(stVis().colorKey, tokens().textTertiary)} />
                            <Text
                              style={{
                                flex: 1,
                                minWidth: 0,
                                fontSize: FONT.sm,
                                color: themeColor("text-primary", tokens().textPrimary),
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {it().title}
                            </Text>
                            <If when={props.activeRunIssueIds.has(it().id)}>
                              <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("warning-fg", tokens().warning) }}>
                                {tr("team.inbox.list.activityRunning")}
                              </Text>
                            </If>
                            <If when={props.failedRunIssueIds.has(it().id)}>
                              <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("error-fg", tokens().destructive) }}>
                                {tr("team.issues.filter.failed")}
                              </Text>
                            </If>
                            <If when={Boolean(props.config.card.project && props.config.grouping !== "project" && projectLabel())}>
                              <Text style={{ maxWidth: 96, fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                                {projectLabel()}
                              </Text>
                            </If>
                            <If when={Boolean(props.config.card.labels && firstLabel())}>
                              <View
                                style={{
                                  paddingHorizontal: SPACE["1.5"],
                                  paddingVertical: 1,
                                  borderRadius: RADIUS.full,
                                  backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                                }}
                              >
                                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                                  {firstLabel()?.name ?? ""}
                                </Text>
                              </View>
                            </If>
                            <If when={props.config.card.childProgress}>
                              <IssueChildProgress progress={it().child_progress} />
                            </If>
                            <If when={Boolean(props.config.card.startDate && it().start_date)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), flexShrink: 0 }}>
                                {it().start_date ?? ""}
                              </Text>
                            </If>
                            <If when={Boolean(props.config.card.dueDate && it().due_date)}>
                              <Text
                                style={{
                                  fontSize: FONT.xs,
                                  color: isIssueOverdue(it().due_date, it().status_category)
                                    ? themeColor("error-fg", tokens().destructive)
                                    : themeColor("text-tertiary", tokens().textTertiary),
                                  flexShrink: 0,
                                }}
                              >
                                {it().due_date ?? ""}
                              </Text>
                            </If>
                            <If when={Boolean(props.config.card.assignee && props.config.grouping !== "assignee" && assigneeLabel())}>
                              <TeamAvatarBadge name={assigneeLabel()} size="sm" />
                            </If>
                          </Button>
                        </View>
                      );
                    }}
                  </Each>
                </If>
              </If>
            </View>
          );
        }}
      </Each>

      <If when={props.hiddenWindowCount > 0}>
        <Button
          testID="team-issues-show-more-btn"
          onPress={props.onShowMore}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            alignSelf: "center",
            height: 28,
            paddingHorizontal: SPACE["3"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>
            {`${tr("team.board.showMoreIssues")} (${props.hiddenWindowCount})`}
          </Text>
        </Button>
      </If>
    </Scroll>
  );
}
