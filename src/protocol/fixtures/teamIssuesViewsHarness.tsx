import { mount, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { IssueBatchFloatingBar } from "../../features/team/IssueBatchFloatingBar";
import { IssueBoardCanvas, IssueListCanvas } from "../../features/team/IssueBoardAndListViews";
import { IssueGanttCanvas, IssueSwimlaneCanvas } from "../../features/team/IssueSwimlaneGanttViews";
import { IssueTableCanvas } from "../../features/team/IssueTableViewCanvas";
import {
  buildIssueGroups,
  DEFAULT_ISSUE_VIEW_CONFIG,
  type IssueViewConfig,
} from "../../features/team/issueViewsModel";
import type { TeamIssueSummary, TeamStatusEntry } from "../../transport/types";

const STATUSES: TeamStatusEntry[] = [
  { id: "s1", key: "todo", name: "Open", category: "unstarted" },
  { id: "s2", key: "in_progress", name: "In Progress", category: "started" },
  { id: "s3", key: "done", name: "Done", category: "done" },
];

const INITIAL_ISSUES: TeamIssueSummary[] = [
  {
    id: "i1",
    space_id: "sp-h",
    identifier: "HAR-1",
    title: "Parent epic task",
    description: "**Bold** description preview",
    status_key: "in_progress",
    status_name: "In Progress",
    status_category: "started",
    priority: "high",
    assignee_id: "u1",
    assignee_type: "member",
    assignee_name: "Alice",
    project_id: "p1",
    start_date: "2026-12-10",
    due_date: "2026-12-18",
    updated_at: "1m ago",
    position: 1,
    child_progress: { done: 1, total: 2 },
  },
  {
    id: "i2",
    space_id: "sp-h",
    identifier: "HAR-2",
    title: "Child sub-issue",
    status_key: "todo",
    status_name: "Open",
    status_category: "unstarted",
    priority: "urgent",
    assignee_id: "e1",
    assignee_type: "employee",
    assignee_name: "Amadeus",
    project_id: "p1",
    parent_issue_id: "i1",
    updated_at: "5m ago",
    position: 2,
  },
];

export default function TeamIssuesViewsHarness() {
  const issues = signal<TeamIssueSummary[]>(INITIAL_ISSUES);
  const config = signal<IssueViewConfig>({ ...DEFAULT_ISSUE_VIEW_CONFIG, collapse_empty: true });
  const selected = signal<string[]>([]);
  const groupOpen = signal<Record<string, boolean>>({});
  const lastEvent = signal("none");

  const patchCfg = (patch: Partial<IssueViewConfig>) =>
    config.set({ ...config(), ...patch });

  const groups = () =>
    buildIssueGroups(issues(), config().grouping, {
      statuses: STATUSES,
      projectTitle: (id) => (id === "p1" ? "Core Platform" : id),
      actorName: (it) => it.assignee_name,
      labels: { noAssignee: "No assignee", noProject: "No project" },
      hiddenStatuses: config().hidden_statuses,
    });

  return (
    <View testID="m6-batch2-harness" style={{ width: "100%", height: "100%", padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <Button testID="h-mode-board" onPress={() => patchCfg({ mode: "board" })}>
          <Text>board</Text>
        </Button>
        <Button testID="h-mode-list" onPress={() => patchCfg({ mode: "list" })}>
          <Text>list</Text>
        </Button>
        <Button testID="h-mode-table" onPress={() => patchCfg({ mode: "table" })}>
          <Text>table</Text>
        </Button>
        <Button testID="h-mode-swimlanes" onPress={() => patchCfg({ mode: "swimlanes" })}>
          <Text>swimlanes</Text>
        </Button>
        <Button testID="h-mode-gantt" onPress={() => patchCfg({ mode: "gantt" })}>
          <Text>gantt</Text>
        </Button>
        <Text testID="h-event">{`event:${lastEvent()}`}</Text>
      </View>

      <View style={{ flex: 1, minHeight: 0 }}>
        <If when={config().mode === "board"}>
          <IssueBoardCanvas
            groups={groups()}
            config={config()}
            selectedIds={selected()}
            activeRunIssueIds={new Set(["i1"])}
            failedRunIssueIds={new Set(["i2"])}
            onOpenIssue={(id) => lastEvent.set(`open:${id}`)}
            onToggleSelect={(id) =>
              selected.set(selected().includes(id) ? selected().filter((x) => x !== id) : [...selected(), id])
            }
            onQuickMoveStatus={(it, target) => lastEvent.set(`move:${it.id}:${target}`)}
            onHideStatus={(st) => patchCfg({ hidden_statuses: [...config().hidden_statuses, st] })}
            onFocusCreate={() => lastEvent.set("create")}
          />
        </If>

        <If when={config().mode === "list"}>
          <IssueListCanvas
            groups={groups()}
            groupOpenState={groupOpen()}
            onToggleGroupOpen={(k, v) => groupOpen.set({ ...groupOpen(), [k]: v })}
            config={config()}
            selectedIds={selected()}
            activeRunIssueIds={new Set(["i1"])}
            failedRunIssueIds={new Set(["i2"])}
            hiddenWindowCount={0}
            onShowMore={() => undefined}
            onOpenIssue={(id) => lastEvent.set(`open:${id}`)}
            onToggleSelect={(id) =>
              selected.set(selected().includes(id) ? selected().filter((x) => x !== id) : [...selected(), id])
            }
            onSelectMany={(ids, on) =>
              selected.set(on ? [...new Set([...selected(), ...ids])] : selected().filter((x) => !ids.includes(x)))
            }
            onFocusCreate={() => lastEvent.set("create")}
          />
        </If>

        <If when={config().mode === "table"}>
          <IssueTableCanvas
            issues={issues()}
            config={config()}
            selectedIds={selected()}
            hiddenWindowCount={0}
            onShowMore={() => undefined}
            onPatchConfig={patchCfg}
            onOpenIssue={(id) => lastEvent.set(`open:${id}`)}
            onToggleSelect={(id) =>
              selected.set(selected().includes(id) ? selected().filter((x) => x !== id) : [...selected(), id])
            }
            onSelectMany={(ids, on) =>
              selected.set(on ? [...new Set([...selected(), ...ids])] : selected().filter((x) => !ids.includes(x)))
            }
            onRenameIssue={(it, title) => {
              issues.set(issues().map((row) => (row.id === it.id ? { ...row, title } : row)));
              lastEvent.set(`rename:${it.id}:${title}`);
            }}
          />
        </If>

        <If when={config().mode === "swimlanes"}>
          <IssueSwimlaneCanvas
            issues={issues()}
            allIssues={issues()}
            config={config()}
            onPatchConfig={patchCfg}
            onOpenIssue={(id) => lastEvent.set(`open:${id}`)}
            onQuickMoveStatus={(it, target) => lastEvent.set(`move:${it.id}:${target}`)}
          />
        </If>

        <If when={config().mode === "gantt"}>
          <IssueGanttCanvas
            issues={issues()}
            zoom={config().gantt_zoom}
            onChangeZoom={(z) => patchCfg({ gantt_zoom: z })}
            onOpenIssue={(id) => lastEvent.set(`open:${id}`)}
          />
        </If>
      </View>

      <If when={selected().length > 0}>
        <IssueBatchFloatingBar
          selectedIds={selected()}
          issues={issues()}
          onBatchPatch={(fields) => {
            lastEvent.set(`batch:${JSON.stringify(fields)}`);
            selected.set([]);
          }}
          onBatchDelete={() => {
            lastEvent.set("batch-delete");
            selected.set([]);
          }}
          onClear={() => selected.set([])}
        />
      </If>
    </View>
  );
}

mount(() => <TeamIssuesViewsHarness />);
