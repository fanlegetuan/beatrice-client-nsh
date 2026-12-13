/**
 * Upstream-aligned Swimlane (`IssueSwimlaneCanvas`) & Gantt (`IssueGanttCanvas`) views for M6 Batch 2.
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/IssueSwimlaneView.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/IssueGanttView.tsx`
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { activeIssueId, activeSpaceId } from "../../state/appStore";
import { spaceStatuses } from "../../state/teamSpaceSettingsStore";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamIssueSummary } from "../../transport/types";
import {
  buildGanttBars,
  buildGanttTicks,
  buildIssueGroups,
  buildSwimlanes,
  clampGanttDay,
  descriptionPreview,
  GANTT_DAY_MS,
  GANTT_DAY_WIDTH,
  GANTT_LABEL_COL_WIDTH,
  GANTT_PAD_DAYS,
  GANTT_ZOOMS,
  ganttIsoOfDay,
  isIssueOverdue,
  mergeLaneOrder,
  type GanttZoom,
  type IssueViewConfig,
} from "./issueViewsModel";
import { IssueChildProgress, issuePriorityVisual, issueStatusVisual } from "./IssueBoardAndListViews";
import { TeamAvatarBadge } from "./TeamNavBits";

// ---------------------------------------------------------------------------
// 2. Swimlane View (`IssueSwimlaneCanvas`)
// ---------------------------------------------------------------------------

export interface IssueSwimlaneCanvasProps {
  issues: readonly TeamIssueSummary[];
  allIssues: readonly TeamIssueSummary[];
  config: IssueViewConfig;
  onPatchConfig: (patch: Partial<IssueViewConfig>) => void;
  onOpenIssue: (issueId: string) => void;
  onQuickMoveStatus: (issue: TeamIssueSummary, targetStatusName: string) => void;
}

export function IssueSwimlaneCanvas(props: IssueSwimlaneCanvasProps) {
  const tokens = () => activeTheme().tokens;
  const collapsedLanes = signal<Record<string, boolean>>({});
  const spId = () => activeSpaceId();
  const catalog = () => getSpaceCatalog(spId());

  const lanes = () =>
    buildSwimlanes(
      props.issues,
      props.config.swimlane,
      props.config.swimlane_order?.[props.config.swimlane] ?? [],
    );

  const movableKeys = () => lanes().filter((l) => l.key !== "none").map((l) => l.key);

  const laneLabel = (key: string): string => {
    const by = props.config.swimlane;
    if (key === "none") {
      if (by === "assignee") return tr("team.issues.swimlane.noneAssignee");
      if (by === "project") return tr("team.issues.swimlane.noneProject");
      return tr("team.issues.swimlane.noneParent");
    }
    if (by === "assignee") {
      const [type, ...rest] = key.split(":");
      return resolveActorName(spId(), type as "member" | "employee" | "squad", rest.join(":"), key);
    }
    if (by === "project") return catalog().projects[key]?.name ?? key;
    const parent = props.allIssues.find((i) => i.id === key);
    return parent ? `${parent.identifier} ${parent.title}` : tr("team.issues.swimlane.parentUnknown");
  };

  function moveLane(key: string, delta: -1 | 1): void {
    const vis = movableKeys();
    const idx = vis.indexOf(key);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= vis.length) return;
    const stored = props.config.swimlane_order?.[props.config.swimlane] ?? [];
    const next = mergeLaneOrder(vis, stored, key, vis[targetIdx]);
    if (!next) return;
    props.onPatchConfig({
      swimlane_order: { ...props.config.swimlane_order, [props.config.swimlane]: next },
    });
  }

  return (
    <Scroll testID="team-issues-swimlanes" style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: SPACE["3"], gap: SPACE["2.5"] }}>
      <Each of={lanes()} key={(lane) => lane.key}>
        {(lane) => {
          const isCollapsed = () => Boolean(collapsedLanes()[lane().key]);
          const movableIdx = () => movableKeys().indexOf(lane().key);
          const statusBuckets = () =>
            buildIssueGroups(lane().issues, "status", {
              statuses: spaceStatuses(),
              projectTitle: (id) => catalog().projects[id]?.name ?? id,
              actorName: (it) =>
                resolveActorName(it.space_id || spId(), it.assignee_type ?? "member", it.assignee_id, it.assignee_name),
              labels: {
                noAssignee: tr("team.issues.filter.noAssignee"),
                noProject: tr("team.issues.filter.noProject"),
              },
              hiddenStatuses: props.config.hidden_statuses,
              explicitStatusFilter: props.config.filters.status,
            });
          return (
            <View
              testID={`team-swimlane-${lane().key}`}
              style={{
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                overflow: "hidden",
              }}
            >
              {/* Swimlane Header */}
              <View
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["2"],
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["2"],
                }}
              >
                <Button
                  testID={`team-swimlane-toggle-${lane().key}`}
                  onPress={() =>
                    collapsedLanes.set({ ...collapsedLanes(), [lane().key]: !isCollapsed() })
                  }
                  style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
                >
                  <Icon
                    name={isCollapsed() ? "chevron-right" : "chevron-down"}
                    size={14}
                    color={themeColor("text-tertiary", tokens().textTertiary)}
                  />
                  <If when={props.config.swimlane === "assignee" && lane().key !== "none"}>
                    <TeamAvatarBadge name={laneLabel(lane().key)} size="sm" />
                  </If>
                  <If when={props.config.swimlane === "project" && lane().key !== "none"}>
                    <Icon name="folder-kanban" size={14} color={themeColor("text-tertiary", tokens().textTertiary)} />
                  </If>
                  <Text
                    style={{
                      fontSize: FONT.sm,
                      fontWeight: WEIGHT.medium,
                      color:
                        lane().key === "none"
                          ? themeColor("text-tertiary", tokens().textTertiary)
                          : themeColor("text-primary", tokens().textPrimary),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {laneLabel(lane().key)}
                  </Text>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {String(lane().issues.length)}
                  </Text>
                </Button>

                <If when={lane().key !== "none" && movableKeys().length > 1}>
                  <View style={{ flexDirection: "row", gap: 2 }}>
                    <If when={movableIdx() > 0}>
                      <Button
                        testID={`team-swimlane-up-${lane().key}`}
                        onPress={() => moveLane(lane().key, -1)}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        style={{ width: 22, height: 22, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" }}
                      >
                        <Icon name="chevron-up" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
                      </Button>
                    </If>
                    <If when={movableIdx() >= 0 && movableIdx() + 1 < movableKeys().length}>
                      <Button
                        testID={`team-swimlane-down-${lane().key}`}
                        onPress={() => moveLane(lane().key, 1)}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        style={{ width: 22, height: 22, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" }}
                      >
                        <Icon name="chevron-down" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
                      </Button>
                    </If>
                  </View>
                </If>
              </View>

              {/* Swimlane horizontal status columns */}
              <If when={!isCollapsed()}>
                <Scroll horizontal contentStyle={{ paddingHorizontal: SPACE["2.5"], paddingBottom: SPACE["2.5"], gap: SPACE["2"] }}>
                  <Each of={statusBuckets()} key={(col) => col.key}>
                    {(col, colIdx) => {
                      const prevCol = () => {
                        const list = statusBuckets();
                        return colIdx() > 0 ? list[colIdx() - 1].label : null;
                      };
                      const nextCol = () => {
                        const list = statusBuckets();
                        return colIdx() + 1 < list.length ? list[colIdx() + 1].label : null;
                      };
                      const vis = () => issueStatusVisual(col().label, col().statusCategory);
                      return (
                        <View
                          style={{
                            width: 228,
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: themeColor("border-default", tokens().borderDefault),
                            backgroundColor: themeColor("surface-hover-soft", tokens().surfaceElevated),
                            padding: SPACE["2"],
                            gap: SPACE["1.5"],
                          }}
                        >
                          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                            <Icon name={vis().icon} size={12} color={themeColor(vis().colorKey, tokens().textTertiary)} />
                            <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {col().label}
                            </Text>
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                              {String(col().issues.length)}
                            </Text>
                          </View>
                          <Each of={col().issues} key={(it) => it.id}>
                            {(it) => (
                              <View
                                style={{
                                  borderRadius: RADIUS.md,
                                  borderWidth: 1,
                                  borderColor:
                                    activeIssueId() === it().id
                                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                                      : themeColor("border-default", tokens().borderDefault),
                                  backgroundColor:
                                    activeIssueId() === it().id
                                      ? themeColor("surface-chip", tokens().accentSoft)
                                      : themeColor("surface-elevated", tokens().surfaceElevated),
                                  padding: SPACE["2"],
                                  gap: 4,
                                }}
                              >
                                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
                                    <If when={props.config.card.priority}>
                                      <Text
                                        style={{
                                          fontSize: FONT["11"],
                                          fontWeight: WEIGHT.semibold,
                                          color: themeColor(issuePriorityVisual(it().priority).colorKey, tokens().textTertiary),
                                        }}
                                      >
                                        {issuePriorityVisual(it().priority).label}
                                      </Text>
                                    </If>
                                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                      {it().identifier}
                                    </Text>
                                  </View>
                                  <View style={{ flexDirection: "row", gap: 2 }}>
                                    <If when={Boolean(prevCol())}>
                                      <Button
                                        onPress={() => {
                                          const target = prevCol();
                                          if (target) props.onQuickMoveStatus(it(), target);
                                        }}
                                        style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}
                                      >
                                        <Icon name="chevron-left" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                                      </Button>
                                    </If>
                                    <If when={Boolean(nextCol())}>
                                      <Button
                                        onPress={() => {
                                          const target = nextCol();
                                          if (target) props.onQuickMoveStatus(it(), target);
                                        }}
                                        style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}
                                      >
                                        <Icon name="chevron-right" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                                      </Button>
                                    </If>
                                  </View>
                                </View>
                                <Button
                                  testID={`team-issue-lane-${it().id}`}
                                  onPress={() => props.onOpenIssue(it().id)}
                                  style={{ alignItems: "flex-start" }}
                                >
                                  <Text
                                    style={{
                                      fontSize: FONT["13"],
                                      fontWeight: WEIGHT.medium,
                                      color: themeColor("text-primary", tokens().textPrimary),
                                      numberOfLines: 2,
                                      textOverflow: "ellipsis",
                                    }}
                                  >
                                    {it().title}
                                  </Text>
                                </Button>
                                <If when={Boolean(props.config.card.description && descriptionPreview(it().description))}>
                                  <Text
                                    style={{
                                      fontSize: FONT["11"],
                                      color: themeColor("text-secondary", tokens().textSecondary),
                                      numberOfLines: 2,
                                      textOverflow: "ellipsis",
                                    }}
                                  >
                                    {descriptionPreview(it().description)}
                                  </Text>
                                </If>
                                <If
                                  when={Boolean(
                                    (props.config.card.startDate && it().start_date) ||
                                      (props.config.card.dueDate && it().due_date) ||
                                      (props.config.card.childProgress && it().child_progress && it().child_progress!.total > 0),
                                  )}
                                >
                                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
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
                              </View>
                            )}
                          </Each>
                        </View>
                      );
                    }}
                  </Each>
                </Scroll>
              </If>
            </View>
          );
        }}
      </Each>
    </Scroll>
  );
}

// ---------------------------------------------------------------------------
// 3. Gantt Timeline View (`IssueGanttCanvas`)
// ---------------------------------------------------------------------------

export interface IssueGanttCanvasProps {
  issues: readonly TeamIssueSummary[];
  zoom: GanttZoom;
  onChangeZoom: (zoom: GanttZoom) => void;
  onOpenIssue: (issueId: string) => void;
}

export function IssueGanttCanvas(props: IssueGanttCanvasProps) {
  const tokens = () => activeTheme().tokens;
  const ganttData = () => buildGanttBars(props.issues);
  const todayDay = Math.floor(Date.now() / GANTT_DAY_MS);

  const bounds = () => {
    const { bars } = ganttData();
    const pad = GANTT_PAD_DAYS[props.zoom];
    const minStart = bars.length > 0 ? Math.min(todayDay, ...bars.map((b) => b.start)) : todayDay;
    const maxEnd = bars.length > 0 ? Math.max(todayDay, ...bars.map((b) => b.end)) : todayDay + 14;
    const from = clampGanttDay(minStart - pad);
    const to = clampGanttDay(maxEnd + pad);
    const dw = GANTT_DAY_WIDTH[props.zoom];
    return { from, to, dw, width: Math.max(360, (to - from + 1) * dw) };
  };

  const axisTicks = () => buildGanttTicks(bounds().from, bounds().to, props.zoom);

  return (
    <View testID="team-issues-gantt-view" style={{ flex: 1, minHeight: 0 }}>
      {/* Zoom bar (upstream IssueGanttView.tsx:130-152) */}
      <View
        style={{
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["1.5"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
        }}
      >
        <Each of={GANTT_ZOOMS} key={(z) => z}>
          {(z) => {
            const active = () => props.zoom === z();
            return (
              <Button
                testID={`team-gantt-zoom-${z()}`}
                onPress={() => props.onChangeZoom(z())}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 24,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.md,
                  backgroundColor: active() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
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
                  {tr(`team.issues.gantt.${z()}`)}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        {/* Dated Gantt timeline */}
        <If when={ganttData().bars.length > 0}>
          <Scroll horizontal>
            <View style={{ width: GANTT_LABEL_COL_WIDTH + bounds().width }}>
              {/* Axis header (h-7 = 28px) */}
              <View
                style={{
                  height: 28,
                  flexDirection: "row",
                  alignItems: "center",
                  borderBottomWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface", tokens().surfaceElevated),
                }}
              >
                <View style={{ width: GANTT_LABEL_COL_WIDTH, paddingHorizontal: SPACE["4"] }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("team.issues.gantt.issue")}
                  </Text>
                </View>
                <View style={{ width: bounds().width, height: 28, position: "relative" }}>
                  <Each of={axisTicks()} key={(t) => String(t.day)}>
                    {(tick) => (
                      <View
                        style={{
                          position: "absolute",
                          top: 0,
                          bottom: 0,
                          left: (tick().day - bounds().from) * bounds().dw,
                          borderLeftWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          paddingLeft: 4,
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {tick().label}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
              </View>

              {/* Today vertical accent marker + rows */}
              <View style={{ position: "relative" }}>
                <If when={todayDay >= bounds().from && todayDay <= bounds().to}>
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      bottom: 0,
                      left: GANTT_LABEL_COL_WIDTH + (todayDay - bounds().from) * bounds().dw + Math.floor(bounds().dw / 2),
                      width: 1,
                      backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                    }}
                  />
                </If>
                <Each of={ganttData().bars} key={(b) => b.issue.id}>
                  {(bar) => {
                    const isDone = () => {
                      const cat = (bar().issue.status_category ?? "").toLowerCase();
                      return cat === "done" || cat === "closed" || cat === "completed";
                    };
                    const vis = () => issueStatusVisual(bar().issue.status_name, bar().issue.status_category);
                    const leftPx = () => Math.max(0, (bar().start - bounds().from) * bounds().dw);
                    const widthPx = () => Math.max(8, (bar().end - bar().start + 1) * bounds().dw);
                    return (
                      <View
                        style={{
                          height: 32,
                          flexDirection: "row",
                          alignItems: "center",
                          borderBottomWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                        }}
                      >
                        <Button
                          testID={`team-gantt-row-${bar().issue.id}`}
                          onPress={() => props.onOpenIssue(bar().issue.id)}
                          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                          style={{
                            width: GANTT_LABEL_COL_WIDTH,
                            height: 32,
                            paddingHorizontal: SPACE["4"],
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["1.5"],
                          }}
                        >
                          <Icon name={vis().icon} size={12} color={themeColor(vis().colorKey, tokens().textTertiary)} />
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), flexShrink: 0 }}>
                            {bar().issue.identifier}
                          </Text>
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
                            {bar().issue.title}
                          </Text>
                        </Button>
                        <View style={{ width: bounds().width, height: 32, position: "relative" }}>
                          <Button
                            tooltip={beatriceTooltip(`${bar().issue.title} · ${ganttIsoOfDay(bar().start)} → ${ganttIsoOfDay(bar().end)}`)}
                            onPress={() => props.onOpenIssue(bar().issue.id)}
                            style={{
                              position: "absolute",
                              top: 6,
                              left: leftPx(),
                              width: widthPx(),
                              height: 20,
                              borderRadius: RADIUS.sm,
                              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                              opacity: isDone() ? 0.4 : 1,
                            }}
                          />
                        </View>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </View>
          </Scroll>
        </If>

        {/* Undated issues bucket (upstream IssueGanttView.tsx:225-235) */}
        <If when={ganttData().undated.length > 0}>
          <View testID="team-gantt-undated" style={{ paddingTop: SPACE["2"], paddingBottom: SPACE["4"] }}>
            <View style={{ paddingHorizontal: SPACE["4"], paddingVertical: SPACE["1.5"], flexDirection: "row", gap: SPACE["1.5"] }}>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.issues.gantt.undated")}
              </Text>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {String(ganttData().undated.length)}
              </Text>
            </View>
            <Each of={ganttData().undated} key={(it) => it.id}>
              {(it) => {
                const vis = () => issueStatusVisual(it().status_name, it().status_category);
                return (
                  <Button
                    testID={`team-gantt-row-${it().id}`}
                    onPress={() => props.onOpenIssue(it().id)}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      height: 36,
                      marginHorizontal: SPACE["2"],
                      paddingHorizontal: SPACE["3"],
                      borderRadius: RADIUS.lg,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["2"],
                    }}
                  >
                    <Icon name={vis().icon} size={13} color={themeColor(vis().colorKey, tokens().textTertiary)} />
                    <Text style={{ width: 64, fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {it().identifier}
                    </Text>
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
                  </Button>
                );
              }}
            </Each>
          </View>
        </If>
      </Scroll>
    </View>
  );
}
