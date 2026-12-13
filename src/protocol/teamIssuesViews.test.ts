import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import {
  buildGanttBars,
  buildGanttTicks,
  buildHierarchyRows,
  buildIssueGroups,
  buildSwimlanes,
  clampTableColumnWidth,
  computeCommonIssueFields,
  DEFAULT_ISSUE_VIEW_CONFIG,
  descriptionPreview,
  effectiveIssueSort,
  filterIssuesForView,
  GANTT_MAX_DAY,
  GANTT_MIN_DAY,
  getIssueViewConfig,
  isIssueOverdue,
  isManualSortIgnored,
  issueListGroupOpenByKey,
  loadIssueViewsPrefs,
  mergeLaneOrder,
  moveTableColumn,
  myIssuesActiveScope,
  normalizeIssueViewConfig,
  resetIssueViewsPrefs,
  sameIssueViewConfig,
  saveIssueViewConfigPref,
  setIssueListGroupOpenPref,
  setMyIssuesScopePref,
  toWireSavedViewConfig,
} from "../features/team/issueViewsModel";
import { scopedStorageKey, setActivePersistenceOwner } from "../state/persistence";
import { spaceStatuses } from "../state/teamSpaceSettingsStore";
import {
  loadRealTeamDomain,
  myIssues,
  patchIssueAction,
  resetTeamDomainState,
  seedDemoTeamDomain,
  spaceIssues,
  teamIssuesError,
} from "../state/teamStore";
import { batchUpdateSelectedIssuesAction, selectedIssueIds } from "../state/teamWaveCStore";
import { batchUpdateSpaceIssues, fetchSpaceIssues, teamRequest } from "../transport/teamClient";
import { updateSavedIssueView } from "../transport/teamP1Client";
import type { AwbSessionCredentials, TeamIssueSummary, TeamStatusEntry } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.example.test",
  userId: "u-m6b2",
  username: "operator",
  displayName: "Operator",
  nodeId: "node-1",
  nodeUrl: "https://node.example.test",
  nodeAccessToken: "tok-test",
  nodeExpiresAt: Date.now() + 3600_000,
};

const SAMPLE_STATUSES: TeamStatusEntry[] = [
  { id: "st-1", key: "todo", name: "Open", category: "unstarted" },
  { id: "st-2", key: "in_progress", name: "In Progress", category: "started" },
  { id: "st-3", key: "done", name: "Done", category: "done" },
  { id: "st-4", key: "cancelled", name: "Cancelled", category: "closed" },
];

const SAMPLE_ISSUES: TeamIssueSummary[] = [
  {
    id: "i1",
    space_id: "sp-1",
    identifier: "BEA-1",
    title: "Parent feature",
    description: "# Header\nSee **bold** [doc](https://example.com) ![img](x.png)",
    status_key: "in_progress",
    status_name: "In Progress",
    status_category: "started",
    priority: "high",
    assignee_id: "u1",
    assignee_type: "member",
    assignee_name: "Alice",
    creator_id: "u1",
    project_id: "p1",
    start_date: "2026-12-10",
    due_date: "2026-12-15",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-12T10:00:00Z",
    position: 2,
  },
  {
    id: "i2",
    space_id: "sp-1",
    identifier: "BEA-2",
    title: "Child bug",
    status_key: "todo",
    status_name: "Open",
    status_category: "unstarted",
    priority: "urgent",
    assignee_id: "e1",
    assignee_type: "employee",
    assignee_name: "Amadeus",
    creator_id: "u2",
    parent_issue_id: "i1",
    created_at: "2026-12-02T10:00:00Z",
    updated_at: "2026-12-12T08:00:00Z",
    position: 1,
  },
  {
    id: "i3",
    space_id: "sp-1",
    identifier: "BEA-3",
    title: "Cancelled item",
    status_key: "cancelled",
    status_name: "Cancelled",
    status_category: "closed",
    priority: "low",
    assignee_name: "Unassigned",
    due_date: "2020-01-01",
    created_at: "2026-12-03T10:00:00Z",
    updated_at: "2026-12-12T05:00:00Z",
    position: 3,
  },
];

test("M6 Batch 2 pure model: viewConfig normalization, sort fallback, filtering, hidden statuses, and descriptionPreview", () => {
  // Upstream wire "swimlane" normalizes to "swimlanes" and back to "swimlane"
  const norm = normalizeIssueViewConfig({ mode: "swimlane", columns: ["priority", "title"], card_version: 1, card: { project: true, description: true } });
  expect(norm.mode).toBe("swimlanes");
  expect(norm.columns[0]).toBe("title");
  expect(norm.card.project).toBe(false); // card_version < 2 migration
  expect(norm.card.description).toBe(false); // card_version < 4 migration
  expect(toWireSavedViewConfig(norm, { scope: "issues" }).mode).toBe("swimlane");
  expect(sameIssueViewConfig(norm, normalizeIssueViewConfig(norm))).toBe(true);

  // Manual sort ignored on non-status board/list grouping -> falls back to created_at desc
  expect(isManualSortIgnored({ mode: "board", grouping: "status", sort: "position" })).toBe(false);
  expect(isManualSortIgnored({ mode: "board", grouping: "assignee", sort: "position" })).toBe(true);
  expect(effectiveIssueSort({ mode: "board", grouping: "assignee", sort: "position", direction: "asc" })).toEqual({
    sort: "created_at",
    direction: "desc",
  });

  // descriptionPreview strips Markdown syntax cleanly
  expect(descriptionPreview(SAMPLE_ISSUES[0].description)).toBe("Header See bold doc");

  // isIssueOverdue ignores done/closed statuses
  expect(isIssueOverdue("2026-12-01", "started", "2026-12-13")).toBe(true);
  expect(isIssueOverdue("2026-12-01", "done", "2026-12-13")).toBe(false);
  expect(isIssueOverdue("2026-12-01", "closed", "2026-12-13")).toBe(false);

  // Hidden statuses hide "cancelled" by default, unless explicitly filtered or Gantt mode
  const defRes = filterIssuesForView(SAMPLE_ISSUES, DEFAULT_ISSUE_VIEW_CONFIG, { statuses: SAMPLE_STATUSES });
  expect(defRes.visible.map((i) => i.id)).toEqual(["i2", "i1"]); // sorted by position asc
  expect(defRes.hiddenCount).toBe(1);
  expect(defRes.hiddenStatusKeys).toEqual(["cancelled"]);

  const explicitRes = filterIssuesForView(
    SAMPLE_ISSUES,
    { ...DEFAULT_ISSUE_VIEW_CONFIG, filters: { status: ["cancelled"] } },
    { statuses: SAMPLE_STATUSES },
  );
  expect(explicitRes.visible.map((i) => i.id)).toEqual(["i3"]);
  expect(explicitRes.hiddenCount).toBe(0);

  // MyIssuesScope filtering & show_sub_issues=false
  const assignedRes = filterIssuesForView(SAMPLE_ISSUES, DEFAULT_ISSUE_VIEW_CONFIG, {
    statuses: SAMPLE_STATUSES,
    myScope: "assigned",
    viewerUserId: "u1",
  });
  expect(assignedRes.visible.map((i) => i.id)).toEqual(["i1"]);

  const noSubs = filterIssuesForView(
    SAMPLE_ISSUES,
    { ...DEFAULT_ISSUE_VIEW_CONFIG, show_sub_issues: false },
    { statuses: SAMPLE_STATUSES },
  );
  expect(noSubs.visible.map((i) => i.id)).toEqual(["i1"]);
});

test("M6 Batch 2 pure model: Board groups, Table hierarchy/columns, Swimlanes, Gantt clamping, and CommonBatchFields", () => {
  // Board assignee grouping orders member -> employee -> squad -> unassigned
  const byAssignee = buildIssueGroups(SAMPLE_ISSUES, "assignee", {
    statuses: SAMPLE_STATUSES,
    projectTitle: (id) => id,
    actorName: (i) => i.assignee_name,
    labels: { noAssignee: "No assignee", noProject: "No project" },
  });
  expect(byAssignee.map((g) => g.key)).toEqual(["member:u1", "employee:e1", "none"]);

  // Board project grouping places "none" first
  const byProject = buildIssueGroups(SAMPLE_ISSUES, "project", {
    statuses: SAMPLE_STATUSES,
    projectTitle: (id) => `Proj ${id}`,
    actorName: (i) => i.assignee_name,
    labels: { noAssignee: "No assignee", noProject: "No project" },
  });
  expect(byProject.map((g) => g.key)).toEqual(["none", "p1"]);

  // Table column clamp & move (title stays fixed at 0)
  expect(clampTableColumnWidth("title", 100)).toBe(260);
  expect(clampTableColumnWidth("status", 50)).toBe(96);
  expect(clampTableColumnWidth("status", 999)).toBe(640);
  expect(moveTableColumn(["title", "status", "priority"], "title", "priority")).toEqual(["title", "status", "priority"]);
  expect(moveTableColumn(["title", "status", "priority"], "priority", "status")).toEqual(["title", "priority", "status"]);

  // Table hierarchy indents i2 under i1 and collapses when i1 is collapsed
  const expandedRows = buildHierarchyRows(SAMPLE_ISSUES.slice(0, 2), new Set());
  expect(expandedRows.map((r) => [r.issue.id, r.depth, r.hasChildren])).toEqual([
    ["i1", 0, true],
    ["i2", 1, false],
  ]);
  const collapsedRows = buildHierarchyRows(SAMPLE_ISSUES.slice(0, 2), new Set(["i1"]));
  expect(collapsedRows.map((r) => r.issue.id)).toEqual(["i1"]);

  // Swimlanes pin "none" last & mergeLaneOrder preserves hidden lanes
  const lanes = buildSwimlanes(SAMPLE_ISSUES, "assignee", ["employee:e1", "member:u1"]);
  expect(lanes.map((l) => l.key)).toEqual(["employee:e1", "member:u1", "none"]);
  expect(mergeLaneOrder(["b", "c"], ["a", "b", "hidden", "c"], "c", "b")).toEqual(["a", "c", "hidden", "b"]);

  // Gantt clamps extreme dates (0001 / 9999), swaps reversed start > end, separates undated
  const extremeIssues: TeamIssueSummary[] = [
    { ...SAMPLE_ISSUES[0], id: "g1", start_date: "9999-12-31", due_date: "0001-01-01" },
    { ...SAMPLE_ISSUES[1], id: "g2", start_date: "2026-12-12", due_date: null },
    { ...SAMPLE_ISSUES[1], id: "g3", start_date: null, due_date: null },
  ];
  const gantt = buildGanttBars(extremeIssues);
  expect(gantt.bars.length).toBe(2);
  expect(gantt.bars[0].start).toBe(GANTT_MIN_DAY);
  expect(gantt.bars[0].end).toBe(GANTT_MAX_DAY);
  expect(gantt.bars[1].start).toBe(gantt.bars[1].end); // single-date -> 1-day bar
  expect(gantt.undated.map((u) => u.id)).toEqual(["g3"]);
  expect(buildGanttTicks(20800, 20814, "week").length).toBeGreaterThanOrEqual(2);

  // Batch common fields detect uniform vs mixed values
  expect(computeCommonIssueFields(["i1", "i2"], SAMPLE_ISSUES)).toEqual({
    status: null,
    priority: null,
    assignee: null,
    projectId: null,
  });
  expect(computeCommonIssueFields(["i1"], SAMPLE_ISSUES)).toEqual({
    status: "In Progress",
    priority: "high",
    assignee: { type: "member", id: "u1" },
    projectId: "p1",
  });
});

test("M6 Batch 2 account-isolated persistence: viewConfigs, listOpen, and myScope across cold reload", async () => {
  const ownerA = "cp.test|m6b2-a";
  const ownerB = "cp.test|m6b2-b";
  const keysA = [
    scopedStorageKey("team.issues.viewConfigs.v1", ownerA)!,
    scopedStorageKey("team.issues.listOpen.v1", ownerA)!,
    scopedStorageKey("team.issues.myScope.v1", ownerA)!,
  ];
  await Promise.all(keysA.map((k) => Storage.removeItem(k)));

  setActivePersistenceOwner(ownerA);
  resetIssueViewsPrefs();

  await saveIssueViewConfigPref(
    "team.issues.view.sp-1",
    { ...DEFAULT_ISSUE_VIEW_CONFIG, mode: "table", collapse_empty: true, gantt_zoom: "month" },
    ownerA,
  );
  await setIssueListGroupOpenPref("team.issues.view.sp-1", "in_progress", false, ownerA);
  await setMyIssuesScopePref("involved", ownerA);

  expect(getIssueViewConfig("team.issues.view.sp-1").mode).toBe("table");
  expect(myIssuesActiveScope()).toBe("involved");

  // Account B stays isolated at defaults
  resetIssueViewsPrefs();
  setActivePersistenceOwner(ownerB);
  await loadIssueViewsPrefs(ownerB);
  expect(getIssueViewConfig("team.issues.view.sp-1").mode).toBe("board");
  expect(issueListGroupOpenByKey()).toEqual({});
  expect(myIssuesActiveScope()).toBe("assigned");

  // Cold-restart reload under Account A restores everything
  resetIssueViewsPrefs();
  setActivePersistenceOwner(ownerA);
  await loadIssueViewsPrefs(ownerA);
  expect(getIssueViewConfig("team.issues.view.sp-1").mode).toBe("table");
  expect(getIssueViewConfig("team.issues.view.sp-1").collapse_empty).toBe(true);
  expect(getIssueViewConfig("team.issues.view.sp-1").gantt_zoom).toBe("month");
  expect(issueListGroupOpenByKey()["team.issues.view.sp-1"]?.in_progress).toBe(false);
  expect(myIssuesActiveScope()).toBe("involved");

  await Promise.all(keysA.map((k) => Storage.removeItem(k)));
  setActivePersistenceOwner(null);
  resetIssueViewsPrefs();
});

test("M6 Batch 2 wire contracts: my-issues?scope=..., enriched issue mapping, batch assignee/project, and PATCH saved view with expected_revision", async () => {
  const requests: Array<{ url: string; method: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | { url: string }, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, body });
    if (url.includes("/my-issues") && method === "GET") {
      return new Response(
        JSON.stringify({
          issues: [
            {
              id: "iss-9",
              space_id: "sp-1",
              identifier: "BEA-9",
              title: "Involved task",
              status: "in_progress",
              status_name: "In Progress",
              status_category: "started",
              priority: "high",
              parent_id: "iss-1",
              start_date: "2026-12-10",
              due_date: "2026-12-20",
              labels: [{ id: "lbl-1", name: "Core" }],
              child_progress: { done: 2, total: 5 },
              position: 7,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("/issue-views/sv-1") && method === "PATCH") {
      return new Response(
        JSON.stringify({ id: "sv-1", space_id: "sp-1", name: "Updated", shared: true, config: body.config, position: 0, revision: 4 }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  try {
    const rows = await fetchSpaceIssues(MOCK_CREDS, "sp-1", { mineOnly: true, scope: "involved" });
    expect(rows[0].status_key).toBe("in_progress");
    expect(rows[0].parent_issue_id).toBe("iss-1");
    expect(rows[0].label_ids).toEqual(["lbl-1"]);
    expect(rows[0].child_progress).toEqual({ done: 2, total: 5 });
    expect(rows[0].start_date).toBe("2026-12-10");

    await batchUpdateSpaceIssues(
      MOCK_CREDS,
      "sp-1",
      ["iss-9"],
      { status: "Done", assignee_type: "employee", assignee_id: "emp-1", project_id: "proj-1" },
      undefined,
      SAMPLE_STATUSES,
    );

    const updatedView = await updateSavedIssueView(MOCK_CREDS, "sv-1", {
      config: { mode: "swimlane", scope: "issues" },
      expected_revision: 3,
    });
    expect(updatedView.revision).toBe(4);

    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET https://cp.example.test/team/v1/spaces/sp-1/my-issues?scope=involved",
      "POST https://cp.example.test/team/v1/spaces/sp-1/issues/batch",
      "PATCH https://cp.example.test/team/v1/issue-views/sv-1",
    ]);
    expect(requests[1].body).toEqual({
      issue_ids: ["iss-9"],
      fields: { status: "done", assignee_type: "employee", assignee_id: "emp-1", project_id: "proj-1" },
    });
    expect(requests[2].body).toEqual({
      config: { mode: "swimlane", scope: "issues" },
      expected_revision: 3,
    });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("M6 Batch 2 UI harness: 5 views (Board collapse_empty, List, Table hierarchy+rename, Swimlane reorder, Gantt dated+undated) & BatchBar", async () => {
  const app = await open("./fixtures/teamIssuesViewsHarness.tsx", {
    width: 960,
    height: 700,
    platform: "macos",
  });
  await app.waitFor("id:m6-batch2-harness");

  // 1. Board: empty "done" column starts collapsed as 44px strip; clicking expands it
  expect(app.shows("id:team-board-col-collapsed-done")).toBe(true);
  await app.press("id:team-board-col-collapsed-done");
  await app.waitFor("id:team-board-col-done");

  // Select an issue -> BatchFloatingBar appears & clears on action
  await app.press("id:team-issue-select-i1");
  await app.waitFor("id:team-issues-batch-bar");
  await app.press("id:team-batch-done-btn");
  await app.waitUntil(() => !app.shows("id:team-issues-batch-bar"), { timeout: 2000 });

  // 2. List view: collapsible groups
  await app.press("id:h-mode-list");
  await app.waitFor("id:team-issues-list");
  expect(app.shows("id:team-issue-row-i1")).toBe(true);
  await app.press("id:team-list-group-toggle-in_progress");
  await app.waitUntil(() => !app.shows("id:team-issue-row-i1"), { timeout: 2000 });

  // 3. Table view: parent-child hierarchy collapse + inline rename
  await app.press("id:h-mode-table");
  await app.waitFor("id:team-issues-table");
  expect(app.shows("id:team-issue-tbl-i2")).toBe(true);
  await app.press("id:team-table-expand-i1");
  await app.waitUntil(() => !app.shows("id:team-issue-tbl-i2"), { timeout: 2000 });
  await app.press("id:team-table-rename-i1");
  await app.waitFor("id:team-table-rename-input-i1");
  await app.type("id:team-table-rename-input-i1", " v2");
  await app.keyboard.press("enter");
  await app.waitUntil(() => app.texts().join("\n").includes("event:rename:i1:Parent epic task v2"), { timeout: 2000 });

  // 4. Swimlanes view: assignee lanes rendered with Up/Down reorder
  await app.press("id:h-mode-swimlanes");
  await app.waitFor("id:team-issues-swimlanes");
  expect(app.shows("id:team-swimlane-member:u1")).toBe(true);
  expect(app.shows("id:team-swimlane-employee:e1")).toBe(true);
  await app.press("id:team-swimlane-up-employee:e1");

  // 5. Gantt view: dated bar (i1) + undated section (i2) + zoom switch
  await app.press("id:h-mode-gantt");
  await app.waitFor("id:team-issues-gantt-view");
  expect(app.shows("id:team-gantt-row-i1")).toBe(true);
  expect(app.shows("id:team-gantt-undated")).toBe(true);
  expect(app.shows("id:team-gantt-row-i2")).toBe(true);
  await app.press("id:team-gantt-zoom-day");
});

test("M6 Batch 2 audit regressions: status_key/category sync, batch skipped retention, HTTP 409 status, real my-issues scope, and full-span Gantt ticks", async () => {
  // 1. P0: patchIssueAction & batchUpdateSelectedIssuesAction sync status_key + status_category so cards move columns
  resetTeamDomainState();
  spaceStatuses.set([...SAMPLE_STATUSES]);
  seedDemoTeamDomain("space-eng");
  expect(myIssues().some((i) => i.id === "iss-103")).toBe(true);

  await patchIssueAction({
    creds: null,
    mode: "demo",
    issueId: "iss-101",
    patch: { status_name: "Done" },
    statuses: SAMPLE_STATUSES,
    refreshToken: async () => MOCK_CREDS,
    syncInboxAndDetail: () => undefined,
  });
  const moved = spaceIssues().find((i) => i.id === "iss-101");
  expect(moved?.status_key).toBe("done");
  expect(moved?.status_name).toBe("Done");
  expect(moved?.status_category).toBe("done");
  expect(isIssueOverdue("2020-01-01", moved?.status_category)).toBe(false);

  // Board grouping now places iss-101 in the "done" column, not "in_progress"
  const groupsAfterMove = buildIssueGroups(spaceIssues(), "status", {
    statuses: SAMPLE_STATUSES,
    projectTitle: (id) => id,
    actorName: (i) => i.assignee_name,
    labels: { noAssignee: "None", noProject: "None" },
  });
  expect(groupsAfterMove.find((g) => g.key === "done")?.issues.map((i) => i.id)).toContain("iss-101");
  expect(groupsAfterMove.find((g) => g.key === "in_progress")?.issues.map((i) => i.id) ?? []).not.toContain("iss-101");

  // 2. P1: batchUpdateSpaceIssues / batchUpdateSelectedIssuesAction parse skipped rows and retain skipped selection
  const origFetch = globalThis.fetch;
  const seenUrls: string[] = [];
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    seenUrls.push(url);
    if (url.endsWith("/issues/batch")) {
      return new Response(
        JSON.stringify({
          updated: 1,
          unchanged: 0,
          results: [
            { issue_id: "iss-102", outcome: "updated" },
            { issue_id: "iss-103", outcome: "skipped", message: "blocked" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/conflict-409")) {
      return new Response(
        JSON.stringify({ detail: { error: "revision mismatch", code: "saved_view_conflict" } }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/spaces/sp-real/issues") && !url.includes("my-issues")) {
      return new Response(JSON.stringify({ error: "db unavailable" }), { status: 500 });
    }
    if (url.includes("/spaces/sp-real/my-issues")) {
      return new Response(JSON.stringify({ issues: [] }), { status: 200 });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  }) as typeof fetch;

  try {
    selectedIssueIds.set(["iss-102", "iss-103"]);
    const batchRes = await batchUpdateSelectedIssuesAction({
      mode: "real",
      creds: MOCK_CREDS,
      spaceId: "space-eng",
      fields: { status: "done" },
      refreshToken: async () => MOCK_CREDS,
      updateDetailMap: () => undefined,
    });
    expect(batchRes).toEqual({ updated: 1, unchanged: 0, skipped: 1 });
    expect(selectedIssueIds()).toEqual(["iss-103"]);
    expect(spaceIssues().find((i) => i.id === "iss-102")?.status_key).toBe("done");
    expect(spaceIssues().find((i) => i.id === "iss-103")?.status_key).toBe("todo");

    // 3. P1: teamRequest attaches HTTP status=409 and code onto thrown error
    let caught: (Error & { status?: number; code?: string }) | null = null;
    try {
      await teamRequest(MOCK_CREDS, "PATCH", "/team/v1/conflict-409", {});
    } catch (err) {
      caught = err as Error & { status?: number; code?: string };
    }
    expect(caught?.status).toBe(409);
    expect(caught?.code).toBe("saved_view_conflict");

    // 4. P1: loadRealTeamDomain forwards myIssuesActiveScope() and surfaces error instead of swallowing
    await setMyIssuesScopePref("created");
    await loadRealTeamDomain(MOCK_CREDS, "sp-real", async () => MOCK_CREDS);
    expect(seenUrls.some((u) => u.endsWith("/team/v1/spaces/sp-real/my-issues?scope=created"))).toBe(true);
    expect(teamIssuesError()).toContain("db unavailable");
  } finally {
    globalThis.fetch = origFetch;
    resetTeamDomainState();
    resetIssueViewsPrefs();
  }

  // 5. P1: buildGanttTicks spans full [from, to] range without truncating recent dates
  const wideTicks = buildGanttTicks(19000, 21000, "day");
  expect(wideTicks[0].day).toBe(19000);
  expect(wideTicks[wideTicks.length - 1].day).toBeGreaterThanOrEqual(20950);
  expect(wideTicks.length).toBeLessThanOrEqual(120);
});
