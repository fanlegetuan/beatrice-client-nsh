/**
 * Floating bulk actions bar (`BatchToolbar`) aligned with upstream:
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/BatchToolbar.tsx`
 * Preserves existing testIDs (`team-issues-batch-bar`, `team-batch-done-btn`,
 * `team-batch-urgent-btn`, `team-batch-delete-btn`) while adding status/priority/assignee pickers
 * with `computeCommonIssueFields` pre-checked indicators.
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { activeSpaceId } from "../../state/appStore";
import { spaceMembers, spaceStatuses } from "../../state/teamSpaceSettingsStore";
import { spaceEmployees, spaceSquads } from "../../state/teamStore";
import type { BatchIssuePatchFields } from "../../state/teamWaveCStore";
import { getSpaceCatalog } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamIssueSummary } from "../../transport/types";
import { computeCommonIssueFields } from "./issueViewsModel";

const BATCH_PRIORITIES = ["urgent", "high", "medium", "low", "none"] as const;

export interface IssueBatchFloatingBarProps {
  selectedIds: readonly string[];
  issues: readonly TeamIssueSummary[];
  busy?: boolean;
  onBatchPatch: (fields: BatchIssuePatchFields) => void;
  onBatchDelete: () => void;
  onClear: () => void;
}

export function IssueBatchFloatingBar(props: IssueBatchFloatingBarProps) {
  const tokens = () => activeTheme().tokens;
  const statusOpen = signal(false);
  const prioOpen = signal(false);
  const assigneeOpen = signal(false);

  const common = () => computeCommonIssueFields(props.selectedIds, props.issues);
  const statuses = () => {
    const list = spaceStatuses();
    if (list.length > 0) return list.map((s) => s.name);
    return ["Open", "In Progress", "In Review", "Done"];
  };
  const doneStatus = () => {
    const list = spaceStatuses();
    const match = list.find((s) => s.category === "done" || s.key === "done");
    return match ? { key: match.key || match.name, label: match.name } : { key: "done", label: "Done" };
  };

  const assignees = () => {
    const out: Array<{ type: "member" | "employee" | "squad" | null; id: string | null; name: string }> = [
      { type: null, id: null, name: tr("team.issues.filter.noAssignee") },
    ];
    const catalog = getSpaceCatalog(activeSpaceId());
    const catMembers = Object.values(catalog.members);
    if (catMembers.length > 0) {
      for (const m of catMembers) out.push({ type: "member", id: m.id, name: m.display_name || m.name });
    } else {
      for (const m of spaceMembers()) out.push({ type: "member", id: m.user_id, name: m.display_name || m.username });
    }
    for (const e of spaceEmployees()) out.push({ type: "employee", id: e.id, name: e.display_name || e.name });
    for (const s of spaceSquads()) out.push({ type: "squad", id: s.id, name: s.name });
    return out;
  };

  return (
    <View
      testID="team-issues-batch-bar"
      style={{
        flexShrink: 0,
        marginHorizontal: SPACE["4"],
        marginVertical: SPACE["2"],
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["1.5"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SPACE["2"],
      }}
    >
      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
        {trVars("team.issues.batch.selected", { count: props.selectedIds.length })}
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1"] }}>
        {/* Status Picker */}
        <AppPopover
          open={statusOpen()}
          onOpenChange={({ open }) => statusOpen.set(open)}
          align="end"
          placement="top"
          popupStyle={{ width: 176, padding: SPACE["1"], gap: 2 }}
          trigger={
            <Button
              testID="team-batch-status-menu-btn"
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
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {common().status ? `${tr("team.issues.batch.status")}: ${common().status}` : tr("team.issues.batch.status")}
              </Text>
              <Icon name="chevron-down" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          }
        >
          <Each of={statuses()} key={(s) => s}>
            {(s) => (
              <Button
                onPress={() => {
                  statusOpen.set(false);
                  props.onBatchPatch({ status: s() });
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.sm,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{s()}</Text>
                <If when={common().status === s()}>
                  <Icon name="check" size={12} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                </If>
              </Button>
            )}
          </Each>
        </AppPopover>

        {/* Priority Picker */}
        <AppPopover
          open={prioOpen()}
          onOpenChange={({ open }) => prioOpen.set(open)}
          align="end"
          placement="top"
          popupStyle={{ width: 164, padding: SPACE["1"], gap: 2 }}
          trigger={
            <Button
              testID="team-batch-priority-menu-btn"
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
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.issues.batch.priority")}
              </Text>
              <Icon name="chevron-down" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          }
        >
          <Each of={BATCH_PRIORITIES} key={(p) => p}>
            {(p) => (
              <Button
                onPress={() => {
                  prioOpen.set(false);
                  props.onBatchPatch({ priority: p() });
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["2"],
                  borderRadius: RADIUS.sm,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr(`team.inbox.priority.${p()}`)}
                </Text>
                <If when={common().priority === p()}>
                  <Icon name="check" size={12} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                </If>
              </Button>
            )}
          </Each>
        </AppPopover>

        {/* Assignee Picker */}
        <AppPopover
          open={assigneeOpen()}
          onOpenChange={({ open }) => assigneeOpen.set(open)}
          align="end"
          placement="top"
          popupStyle={{ width: 200, padding: SPACE["1"], gap: 2 }}
          trigger={
            <Button
              testID="team-batch-assignee-menu-btn"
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
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.issues.batch.assignee")}
              </Text>
              <Icon name="chevron-down" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          }
        >
          <Each of={assignees()} key={(a) => `${a.type ?? "none"}:${a.id ?? "none"}`}>
            {(a) => {
              const matched = () => {
                const c = common().assignee;
                if (!a().id) return c === "none";
                return Boolean(c && c !== "none" && c.type === a().type && c.id === a().id);
              };
              return (
                <Button
                  onPress={() => {
                    assigneeOpen.set(false);
                    props.onBatchPatch({
                      assignee_type: a().type,
                      assignee_id: a().id,
                      assignee_name: a().id ? a().name : "Unassigned",
                    });
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    height: 28,
                    paddingHorizontal: SPACE["2"],
                    borderRadius: RADIUS.sm,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: SPACE["2"],
                  }}
                >
                  <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {a().name}
                  </Text>
                  <If when={matched()}>
                    <Icon name="check" size={12} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                  </If>
                </Button>
              );
            }}
          </Each>
        </AppPopover>

        {/* Direct quick action shortcuts preserving App.test.tsx contracts */}
        <Button
          testID="team-batch-done-btn"
          disabled={props.busy}
          onPress={() => props.onBatchPatch({ status: doneStatus().key })}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            opacity: props.busy ? 0.5 : 1,
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {doneStatus().label}
          </Text>
        </Button>

        <Button
          testID="team-batch-urgent-btn"
          disabled={props.busy}
          onPress={() => props.onBatchPatch({ priority: "urgent" })}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            opacity: props.busy ? 0.5 : 1,
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("warning-fg", tokens().warning) }}>
            {tr("team.inbox.priority.urgent")}
          </Text>
        </Button>

        <Button
          testID="team-batch-delete-btn"
          disabled={props.busy}
          onPress={props.onBatchDelete}
          hoverStyle={{ opacity: 0.9 }}
          style={{
            height: 28,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            backgroundColor: themeColor("error-fg", tokens().destructive),
            opacity: props.busy ? 0.5 : 1,
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.batchDelete")}
          </Text>
        </Button>

        <Button
          testID="team-batch-clear-btn"
          disabled={props.busy}
          onPress={props.onClear}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            width: 26,
            height: 26,
            borderRadius: RADIUS.sm,
            opacity: props.busy ? 0.5 : 1,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon name="x" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
        </Button>
      </View>
    </View>
  );
}
