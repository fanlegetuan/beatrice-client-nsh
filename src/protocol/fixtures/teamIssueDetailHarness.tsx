import { mount, Text, View } from "nsh";
import { Button } from "nsh/base";
import { ConfirmDialogHost } from "../../components/ui";
import { IssueDetailPane } from "../../features/team/IssueDetailPane";
import { resetIssueDetailPrefs } from "../../features/team/issueDetailModel";
import {
  activeIssueId,
  activeSpaceId,
  connectionMode,
  issuesById,
} from "../../state/appStore";
import { seedDemoTeamP1State } from "../../state/teamP1Store";
import { seedDemoTeamP2State } from "../../state/teamP2Store";
import { seedDemoTeamSpaceSettings } from "../../state/teamSpaceSettingsStore";
import { runsByIssue, seedDemoTeamDomain, spaceIssues } from "../../state/teamStore";
import { seedDemoTeamWaveC } from "../../state/teamWaveCStore";
import type { TeamIssueDetail } from "../../transport/types";

function seedHarnessData(): void {
  connectionMode.set("demo");
  activeSpaceId.set("space-eng");
  resetIssueDetailPrefs();
  seedDemoTeamDomain("space-eng");
  seedDemoTeamSpaceSettings("space-eng");
  seedDemoTeamWaveC();
  seedDemoTeamP1State();
  seedDemoTeamP2State();

  const detail: TeamIssueDetail = {
    id: "iss-h1",
    space_id: "space-eng",
    identifier: "BEA-901",
    title: "Harness Issue Detail Title",
    description: "Initial line 1\nSecond line for find needle",
    status_key: "in_progress",
    status_name: "In Progress",
    status_category: "started",
    priority: "high",
    assignee_id: "emp-amadeus",
    assignee_type: "employee",
    assignee_name: "Amadeus (数字员工)",
    creator_id: "usr-demo-1",
    creator_type: "member",
    project_id: "proj-nsh",
    parent_issue_id: "iss-101",
    start_date: "2026-12-10",
    due_date: "2026-12-20",
    revision: 3,
    created_at: "2026-12-09",
    updated_at: "just now",
    comments: [
      {
        id: "c-h1",
        issue_id: "iss-h1",
        author_id: "emp-amadeus",
        author_name: "Amadeus (数字员工)",
        author_type: "employee",
        content: "Root comment with needle mention [@Allen](mention://member/usr-demo-1)",
        revision: 1,
        created_at: "2m ago",
      },
    ],
  };

  issuesById.set({
    ...issuesById(),
    "iss-h1": detail,
  });
  spaceIssues.set([
    ...spaceIssues(),
    {
      id: "iss-h1",
      space_id: "space-eng",
      identifier: "BEA-901",
      title: detail.title,
      status_key: "in_progress",
      status_name: "In Progress",
      priority: "high",
      assignee_id: "emp-amadeus",
      assignee_type: "employee",
      assignee_name: "Amadeus (数字员工)",
      project_id: "proj-nsh",
      parent_issue_id: "iss-101",
      updated_at: "just now",
    },
    {
      id: "iss-h1-sub",
      space_id: "space-eng",
      identifier: "BEA-902",
      title: "Harness sub-issue needle",
      status_key: "done",
      status_name: "Done",
      status_category: "completed",
      priority: "medium",
      assignee_name: "Allen",
      parent_issue_id: "iss-h1",
      updated_at: "1m ago",
    },
  ]);
  runsByIssue.set({
    ...runsByIssue(),
    "iss-h1": [
      {
        id: "run-h1-active",
        issue_id: "iss-h1",
        employee_id: "emp-amadeus",
        employee_name: "Amadeus (数字员工)",
        status: "running",
        started_at: "1m ago",
        summary: "Working on harness task",
      },
    ],
  });
  activeIssueId.set("iss-h1");
}

seedHarnessData();

export default function TeamIssueDetailHarness() {
  return (
    <View testID="m6-batch3-harness" style={{ width: "100%", height: "100%", flexDirection: "column" }}>
      <View style={{ flexDirection: "row", gap: 8, padding: 6 }}>
        <Button
          testID="h-simulate-server-title-bump"
          onPress={() => {
            const cur = issuesById()["iss-h1"];
            if (!cur) return;
            issuesById.set({
              ...issuesById(),
              "iss-h1": { ...cur, title: "Server Edited Title", revision: (cur.revision ?? 1) + 1 },
            });
          }}
        >
          <Text>bump-server-title</Text>
        </Button>
        <Button
          testID="h-mark-done"
          onPress={() => {
            const cur = issuesById()["iss-h1"];
            if (!cur) return;
            issuesById.set({
              ...issuesById(),
              "iss-h1": { ...cur, status_key: "done", status_name: "Done", status_category: "done" },
            });
          }}
        >
          <Text>mark-done</Text>
        </Button>
      </View>
      <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
        <IssueDetailPane />
      </View>
      <ConfirmDialogHost />
    </View>
  );
}

mount(() => <TeamIssueDetailHarness />);
