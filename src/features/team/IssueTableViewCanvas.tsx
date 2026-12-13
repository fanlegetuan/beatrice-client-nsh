/**
 * Upstream-aligned Table (`IssueTableCanvas`), Swimlane (`IssueSwimlaneCanvas`), and
 * Gantt (`IssueGanttCanvas`) views for M6 Batch 2 (`M6:team/IssuesPage`, `M6:team/MyIssuesPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/IssueTableView.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/IssueSwimlaneView.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/IssueGanttView.tsx`
 *
 * Deviation from upstream:
 *   NSH lacks HTML5 column header drag-reorder & `@dnd-kit` vertical swimlane drag; we provide
 *   explicit `<`/`>` column reorder arrows and Up/Down swimlane reorder buttons persisting the
 *   exact same `columns` and `swimlane_order` config fields.
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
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
  buildHierarchyRows,
  buildIssueGroups,
  getTableColumnWidth,
  isIssueOverdue,
  moveTableColumn,
  TABLE_GROUP_ROW_HEIGHT,
  TABLE_ROW_HEIGHT,
  TABLE_SORTABLE_COLUMNS,
  type IssueTableColumn,
  type IssueViewConfig,
} from "./issueViewsModel";
import {
  IssueChildProgress,
  IssueSelectCheckbox,
  issuePriorityVisual,
  issueStatusVisual,
} from "./IssueBoardAndListViews";
import { TeamAvatarBadge } from "./TeamNavBits";

// ---------------------------------------------------------------------------
// 1. Table View (`IssueTableCanvas`)
// ---------------------------------------------------------------------------

export interface IssueTableCanvasProps {
  issues: readonly TeamIssueSummary[];
  config: IssueViewConfig;
  selectedIds: readonly string[];
  hiddenWindowCount: number;
  onShowMore: () => void;
  onPatchConfig: (patch: Partial<IssueViewConfig>) => void;
  onOpenIssue: (issueId: string) => void;
  onToggleSelect: (issueId: string) => void;
  onSelectMany: (ids: readonly string[], on: boolean) => void;
  onRenameIssue: (issue: TeamIssueSummary, newTitle: string) => void;
}

export function IssueTableCanvas(props: IssueTableCanvasProps) {
  const tokens = () => activeTheme().tokens;
  const collapsedGroups = signal<Record<string, boolean>>({});
  const collapsedParents = signal<Record<string, boolean>>({});
  const renamingId = signal<string | null>(null);
  const renameDraft = signal("");

  const selectedSet = () => new Set(props.selectedIds);
  const allSelected = () => props.issues.length > 0 && props.issues.every((i) => selectedSet().has(i.id));
  const spId = () => activeSpaceId();
  const catalog = () => getSpaceCatalog(spId());

  const collapsedParentSet = () =>
    new Set(Object.entries(collapsedParents()).filter(([, v]) => v).map(([k]) => k));

  const sections = () => {
    if (props.config.table_grouping === "none") {
      return [{ key: "__all", label: "", issues: [...props.issues] }];
    }
    return buildIssueGroups(props.issues, props.config.table_grouping, {
      statuses: spaceStatuses(),
      projectTitle: (id) => catalog().projects[id]?.name ?? id,
      actorName: (it) =>
        resolveActorName(it.space_id || spId(), it.assignee_type ?? "member", it.assignee_id, it.assignee_name),
      labels: {
        noAssignee: tr("team.issues.filter.noAssignee"),
        noProject: tr("team.issues.filter.noProject"),
      },
    }).filter((g) => g.issues.length > 0);
  };

  function toggleSort(col: IssueTableColumn): void {
    const field = TABLE_SORTABLE_COLUMNS[col];
    if (!field) return;
    const defaultDir =
      field === "due_date" || field === "start_date" || field === "created_at" || field === "updated_at"
        ? "desc"
        : "asc";
    if (props.config.sort === field) {
      props.onPatchConfig({ direction: props.config.direction === "asc" ? "desc" : "asc" });
    } else {
      props.onPatchConfig({ sort: field, direction: defaultDir });
    }
  }

  function shiftColumn(col: IssueTableColumn, delta: -1 | 1): void {
    const idx = props.config.columns.indexOf(col);
    const targetIdx = idx + delta;
    if (idx <= 0 || targetIdx <= 0 || targetIdx >= props.config.columns.length) return;
    const next = moveTableColumn(props.config.columns, col, props.config.columns[targetIdx]);
    props.onPatchConfig({ columns: next });
  }

  function commitRename(issue: TeamIssueSummary): void {
    const clean = renameDraft().trim();
    renamingId.set(null);
    if (clean && clean !== issue.title) {
      props.onRenameIssue(issue, clean);
    }
  }

  function renderCell(col: IssueTableColumn, issue: TeamIssueSummary) {
    const width = getTableColumnWidth(props.config, col);
    if (col === "identifier") {
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], justifyContent: "center" }}>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {issue.identifier}
          </Text>
        </View>
      );
    }
    if (col === "status") {
      const vis = issueStatusVisual(issue.status_name, issue.status_category);
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <Icon name={vis.icon} size={12} color={themeColor(vis.colorKey, tokens().textTertiary)} />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
            {issue.status_name}
          </Text>
        </View>
      );
    }
    if (col === "priority") {
      const p = issuePriorityVisual(issue.priority);
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor(p.colorKey, tokens().textTertiary) }}>
            {p.label}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr(`team.inbox.priority.${issue.priority}`)}
          </Text>
        </View>
      );
    }
    if (col === "assignee") {
      const name = issue.assignee_id
        ? resolveActorName(issue.space_id || spId(), issue.assignee_type ?? "member", issue.assignee_id, issue.assignee_name)
        : "";
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <If
            when={Boolean(name)}
            else={
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.issues.card.unassigned")}
              </Text>
            }
          >
            <TeamAvatarBadge name={name} size="sm" />
            <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
              {name}
            </Text>
          </If>
        </View>
      );
    }
    if (col === "project") {
      const title = issue.project_id ? (catalog().projects[issue.project_id]?.name ?? issue.project_id) : "—";
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], justifyContent: "center" }}>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
            {title}
          </Text>
        </View>
      );
    }
    if (col === "labels") {
      const lbls = (issue.label_ids ?? [])
        .map((id) => catalog().labels[id]?.name)
        .filter((n): n is string => Boolean(n));
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], justifyContent: "center" }}>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
            {lbls.length > 0 ? lbls.join(", ") : "—"}
          </Text>
        </View>
      );
    }
    if (col === "child_progress") {
      return (
        <View style={{ width, paddingHorizontal: SPACE["2"], justifyContent: "center" }}>
          <IssueChildProgress progress={issue.child_progress} />
        </View>
      );
    }
    const rawDate =
      col === "start_date"
        ? issue.start_date
        : col === "due_date"
          ? issue.due_date
          : col === "created_at"
            ? issue.created_at?.slice(0, 10)
            : issue.updated_at;
    const overdue = col === "due_date" && isIssueOverdue(issue.due_date, issue.status_category);
    return (
      <View style={{ width, paddingHorizontal: SPACE["2"], justifyContent: "center" }}>
        <Text
          style={{
            fontSize: FONT.xs,
            color: overdue
              ? themeColor("error-fg", tokens().destructive)
              : themeColor("text-secondary", tokens().textSecondary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {rawDate || "—"}
        </Text>
      </View>
    );
  }

  const inlineId = () => !props.config.columns.includes("identifier");

  return (
    <Scroll testID="team-issues-table" style={{ flex: 1, minHeight: 0 }}>
      <Scroll horizontal>
        <View style={{ minWidth: "100%" }}>
          {/* Table Header (h-8 = 32px) */}
          <View
            style={{
              height: TABLE_GROUP_ROW_HEIGHT,
              flexDirection: "row",
              alignItems: "center",
              borderBottomWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface", tokens().surfaceElevated),
            }}
          >
            <View style={{ width: 32, alignItems: "center", justifyContent: "center" }}>
              <Button
                testID="team-table-select-all"
                accessibilityLabel={tr("team.issues.table.selectAll")}
                onPress={() => props.onSelectMany(props.issues.map((i) => i.id), !allSelected())}
                style={{
                  width: 15,
                  height: 15,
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
            </View>
            <Each of={props.config.columns} key={(c) => c}>
              {(col, idx) => {
                const sortable = () => Boolean(TABLE_SORTABLE_COLUMNS[col()]);
                const sorted = () => TABLE_SORTABLE_COLUMNS[col()] === props.config.sort;
                return (
                  <View
                    style={{
                      width: getTableColumnWidth(props.config, col()),
                      height: TABLE_GROUP_ROW_HEIGHT,
                      paddingHorizontal: SPACE["2"],
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 4,
                    }}
                  >
                    <Button
                      testID={`team-table-col-hdr-${col()}`}
                      disabled={!sortable()}
                      onPress={() => toggleSort(col())}
                      style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {tr(`team.issues.col.${col()}`)}
                      </Text>
                      <If when={sorted()}>
                        <Icon
                          name={props.config.direction === "desc" ? "arrow-down" : "arrow-up"}
                          size={11}
                          color={themeColor("text-secondary", tokens().textSecondary)}
                        />
                      </If>
                    </Button>
                    <If when={col() !== "title"}>
                      <View style={{ flexDirection: "row", gap: 1 }}>
                        <If when={idx() > 1}>
                          <Button onPress={() => shiftColumn(col(), -1)} style={{ padding: 2 }}>
                            <Icon name="chevron-left" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                          </Button>
                        </If>
                        <If when={idx() + 1 < props.config.columns.length}>
                          <Button onPress={() => shiftColumn(col(), 1)} style={{ padding: 2 }}>
                            <Icon name="chevron-right" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                          </Button>
                        </If>
                      </View>
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>

          {/* Table Groups + Rows */}
          <Each of={sections()} key={(sec) => sec.key}>
            {(sec) => {
              const isCollapsed = () => Boolean(collapsedGroups()[sec().key]);
              const rows = () =>
                props.config.table_hierarchy
                  ? buildHierarchyRows(sec().issues, collapsedParentSet())
                  : sec().issues.map((issue) => ({ issue, depth: 0, hasChildren: false }));

              return (
                <View>
                  <If when={sec().key !== "__all"}>
                    <Button
                      testID={`team-table-group-${sec().key}`}
                      onPress={() =>
                        collapsedGroups.set({ ...collapsedGroups(), [sec().key]: !isCollapsed() })
                      }
                      style={{
                        height: TABLE_GROUP_ROW_HEIGHT,
                        paddingHorizontal: SPACE["3"],
                        borderBottomWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                        backgroundColor: themeColor("surface-hover-soft", tokens().surfaceElevated),
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["2"],
                      }}
                    >
                      <Icon
                        name={isCollapsed() ? "chevron-right" : "chevron-down"}
                        size={12}
                        color={themeColor("text-tertiary", tokens().textTertiary)}
                      />
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary) }}>
                        {sec().label}
                      </Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {String(sec().issues.length)}
                      </Text>
                    </Button>
                  </If>

                  <If when={!isCollapsed()}>
                    <Each of={rows()} key={(r) => r.issue.id}>
                      {(row) => {
                        const it = () => row().issue;
                        const isSel = () => selectedSet().has(it().id);
                        const isAct = () => activeIssueId() === it().id;
                        const isParentCollapsed = () => Boolean(collapsedParents()[it().id]);
                        return (
                          <View
                            style={{
                              height: TABLE_ROW_HEIGHT,
                              flexDirection: "row",
                              alignItems: "center",
                              borderBottomWidth: 1,
                              borderColor: themeColor("border-default", tokens().borderDefault),
                              backgroundColor:
                                isSel() || isAct()
                                  ? themeColor("surface-chip", tokens().accentSoft)
                                  : "transparent",
                            }}
                          >
                            <View style={{ width: 32, alignItems: "center", justifyContent: "center" }}>
                              <IssueSelectCheckbox
                                issueId={it().id}
                                checked={isSel()}
                                onToggle={props.onToggleSelect}
                              />
                            </View>
                            <Each of={props.config.columns} key={(c) => c}>
                              {(col) => (
                                <If when={col() === "title"} else={renderCell(col(), it())}>
                                  <View
                                    style={{
                                      width: getTableColumnWidth(props.config, "title"),
                                      height: TABLE_ROW_HEIGHT,
                                      paddingLeft: SPACE["2"] + row().depth * 16,
                                      paddingRight: SPACE["2"],
                                      flexDirection: "row",
                                      alignItems: "center",
                                      gap: SPACE["1.5"],
                                    }}
                                  >
                                    <If when={row().hasChildren}>
                                      <Button
                                        testID={`team-table-expand-${it().id}`}
                                        onPress={() =>
                                          collapsedParents.set({
                                            ...collapsedParents(),
                                            [it().id]: !isParentCollapsed(),
                                          })
                                        }
                                        style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center" }}
                                      >
                                        <Icon
                                          name={isParentCollapsed() ? "chevron-right" : "chevron-down"}
                                          size={11}
                                          color={themeColor("text-tertiary", tokens().textTertiary)}
                                        />
                                      </Button>
                                    </If>
                                    <If when={inlineId()}>
                                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), flexShrink: 0 }}>
                                        {it().identifier}
                                      </Text>
                                    </If>
                                    <If
                                      when={renamingId() === it().id}
                                      else={
                                        <>
                                          <Button
                                            testID={`team-issue-tbl-${it().id}`}
                                            onPress={() => props.onOpenIssue(it().id)}
                                            style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}
                                          >
                                            <Text
                                              style={{
                                                fontSize: FONT["13"],
                                                color: themeColor("text-primary", tokens().textPrimary),
                                                numberOfLines: 1,
                                                textOverflow: "ellipsis",
                                              }}
                                            >
                                              {it().title}
                                            </Text>
                                          </Button>
                                          <Button
                                            testID={`team-table-rename-${it().id}`}
                                            tooltip={beatriceTooltip(tr("team.issues.table.rename"))}
                                            onPress={() => {
                                              renamingId.set(it().id);
                                              renameDraft.set(it().title);
                                            }}
                                            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                                            style={{ width: 22, height: 22, borderRadius: RADIUS.sm, alignItems: "center", justifyContent: "center" }}
                                          >
                                            <Icon name="pencil" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                                          </Button>
                                        </>
                                      }
                                    >
                                      <View style={{ flex: 1, minWidth: 0 }}>
                                        <Input
                                          testID={`team-table-rename-input-${it().id}`}
                                          value={renameDraft()}
                                          onChange={({ value }) => renameDraft.set(value)}
                                          onSubmit={() => commitRename(it())}
                                          style={{
                                            height: 26,
                                            paddingHorizontal: SPACE["1.5"],
                                            borderRadius: RADIUS.sm,
                                            borderWidth: 1,
                                            borderColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                                            backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                                            fontSize: FONT["13"],
                                            color: themeColor("text-primary", tokens().textPrimary),
                                          }}
                                        />
                                      </View>
                                      <Button onPress={() => commitRename(it())} style={{ padding: 2 }}>
                                        <Icon name="check" size={12} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                                      </Button>
                                      <Button onPress={() => renamingId.set(null)} style={{ padding: 2 }}>
                                        <Icon name="x" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
                                      </Button>
                                    </If>
                                  </View>
                                </If>
                              )}
                            </Each>
                          </View>
                        );
                      }}
                    </Each>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </Scroll>

      <If when={props.hiddenWindowCount > 0}>
        <View style={{ paddingVertical: SPACE["2"], alignItems: "center" }}>
          <Button
            testID="team-issues-table-more-btn"
            onPress={props.onShowMore}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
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
        </View>
      </If>
    </Scroll>
  );
}

