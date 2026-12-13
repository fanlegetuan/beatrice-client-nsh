import { expect, open, test } from "nsh/test";
import {
  DEFAULT_AUTOPILOT_LIST_VIEW,
  DEFAULT_PROJECT_LIST_VIEW,
  DEFAULT_SKILL_LIST_VIEW,
  DEFAULT_SQUAD_LIST_VIEW,
  USAGE_MIN_RATE_SAMPLE,
  autopilotScopeCounts,
  bucketizeUsage,
  dayKeysWindow,
  defaultUsageMetric,
  filterAndSortAutopilots,
  filterAndSortProjects,
  filterAndSortSkills,
  filterAndSortSquads,
  formatBytes,
  formatCompactTokens,
  formatUsageDuration,
  formatUsageUsd,
  getAutopilotListView,
  getProjectListView,
  getSkillListView,
  getSquadListView,
  goalDaysUntil,
  grainsForDays,
  groupGoals,
  groupProjects,
  isBrowsableProjectResource,
  isGoalHalted,
  isSkillUpdatable,
  isValidProjectFileName,
  loadOrgPagesPrefs,
  niceUsageScale,
  projectFileBreadcrumbs,
  projectProgressRatio,
  resetOrgPagesPrefs,
  runBreakdownParts,
  saveAutopilotListView,
  saveProjectListView,
  saveSkillListView,
  saveSquadListView,
  sortFailureOffenders,
  sortProjectFileEntries,
  squadScopeCounts,
  sumUsageTotals,
  visibleFileVersions,
} from "../features/team/orgPagesModel";
import {
  buildGoalCreateWireBody,
  createSpaceGoal,
  createSpaceProject,
  deleteSpaceAutopilot,
  fetchSpaceProjects,
  fetchSpaceSquads,
  fetchSpaceWakeups,
  patchAutopilot,
  previewAutopilotCron,
} from "../transport/teamClient";
import { archiveTeamProject } from "../transport/teamP2/employeesProjectsApi";
import { fetchSpaceUsageOverview } from "../transport/teamP1Client";
import type {
  AwbSessionCredentials,
  TeamAutopilotItem,
  TeamGoalItem,
  TeamProjectDetail,
  TeamSkillItem,
  TeamSquadDetail,
} from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.example.test",
  userId: "u-me",
  username: "tester",
  displayName: "Tester",
  nodeId: "node-1",
  nodeUrl: "https://node.example.test",
  nodeAccessToken: "node-tok-test",
  nodeExpiresAt: Date.now() + 3600_000,
};

// ---------------------------------------------------------------------------
// 1. Pure Model Tests (Goals, Projects, ProjectFiles, Autopilots, Squads, Skills, Usage)
// ---------------------------------------------------------------------------

test("M6 Batch 5 pure models: Goals grouping, halted precedence & calendar daysUntil", () => {
  const goals: TeamGoalItem[] = [
    { id: "g-done", title: "Achieved", status: "achieved", progress: 100, owner_name: "A", summary: "", updated_at: "2026-12-10T10:00:00Z" },
    { id: "g-run", title: "Running", status: "running", progress: 50, owner_name: "A", summary: "", updated_at: "2026-12-12T10:00:00Z" },
    { id: "g-halted", title: "Needs You", status: "running", paused: true, progress: 30, owner_name: "A", summary: "", updated_at: "2026-12-11T10:00:00Z" },
    { id: "g-sit", title: "Stalled Situation", status: "running", situation: "stalled", progress: 20, owner_name: "A", summary: "", updated_at: "2026-12-13T10:00:00Z" },
  ];
  expect(isGoalHalted(goals[2])).toBe(true);
  expect(isGoalHalted(goals[3])).toBe(true);
  expect(isGoalHalted(goals[1])).toBe(false);

  const grouped = groupGoals(goals);
  expect(grouped.map((g) => g.group)).toEqual(["paused", "running", "achieved"]);
  expect(grouped[0].goals.map((g) => g.id)).toEqual(["g-sit", "g-halted"]);

  const refDate = new Date(Date.UTC(2026, 11, 13));
  expect(goalDaysUntil("2026-12-13", refDate)).toBe(0);
  expect(goalDaysUntil("2026-12-15", refDate)).toBe(2);
  expect(goalDaysUntil("2026-12-10", refDate)).toBe(-3);
  expect(goalDaysUntil("invalid", refDate)).toBeNull();
});

test("M6 Batch 5 pure models: Projects filter/sort/group & ProjectFiles strict ZERO SVN", () => {
  const projects: TeamProjectDetail[] = [
    { id: "p1", name: "Beta", status: "in_progress", priority: "high", lead_name: "Alice", open_issues: 2, issue_count: 10, done_count: 8, cancelled_count: 0, summary: "core", due_date: "2026-12-20" },
    { id: "p2", name: "Alpha", status: "planned", priority: "urgent", lead_name: "Bob", open_issues: 5, issue_count: 5, done_count: 0, cancelled_count: 0, summary: "plan", due_date: null },
    { id: "p3", name: "Old", status: "completed", priority: "low", lead_name: "Alice", open_issues: 0, issue_count: 4, done_count: 4, cancelled_count: 0, summary: "done", archived_at: "2026-11-01T00:00:00Z" },
  ];
  expect(Math.round(projectProgressRatio(projects[0]) * 10)).toBe(8);
  const activeByDue = filterAndSortProjects(projects, "", { ...DEFAULT_PROJECT_LIST_VIEW, sort: "due_date", dir: "asc" }, false);
  expect(activeByDue.map((p) => p.id)).toEqual(["p1", "p2"]); // null due_date last
  const archivedOnly = filterAndSortProjects(projects, "", DEFAULT_PROJECT_LIST_VIEW, true);
  expect(archivedOnly.map((p) => p.id)).toEqual(["p3"]);
  expect(groupProjects(activeByDue, "status").find((g) => g.key === "in_progress")?.rows.map((p) => p.id)).toEqual(["p1"]);

  // ADR-0039 red line: SVN resources strictly rejected
  expect(isBrowsableProjectResource({ kind: "svn" as unknown as "awb", ref: { source: "svn" } })).toBe(false);
  expect(isBrowsableProjectResource({ kind: "awb", ref: { source: "shared" } })).toBe(true);
  expect(isBrowsableProjectResource({ kind: "awb", ref: { source: "git" } })).toBe(true);
  expect(isBrowsableProjectResource({ kind: "ssh", ref: {} })).toBe(true);

  expect(isValidProjectFileName("notes.md")).toBe(true);
  expect(isValidProjectFileName("a/b")).toBe(false);
  expect(isValidProjectFileName("a\\b")).toBe(false);
  expect(isValidProjectFileName("   ")).toBe(false);
  expect(projectFileBreadcrumbs("docs/specs/v1")).toEqual(["docs", "specs", "v1"]);
  expect(
    sortProjectFileEntries([
      { path: "b.md", name: "b.md", kind: "file" },
      { path: "zdir", name: "zdir", kind: "dir" },
      { path: "adir", name: "adir", kind: "dir" },
      { path: "a.md", name: "a.md", kind: "file" },
    ]).map((e) => e.name),
  ).toEqual(["adir", "zdir", "a.md", "b.md"]);
  expect(
    visibleFileVersions([
      { id: "v1", path: "notes.md", action: "create", created_at: "2026-12-01" },
      { id: "v2", path: "notes.md", action: "delete", created_at: "2026-12-02" },
      { id: "v3", path: "notes.md", action: "moved", created_at: "2026-12-03" },
      { id: "v4", path: "notes.md", action: "update", created_at: "2026-12-04" },
    ]).map((v) => v.id),
  ).toEqual(["v1", "v4"]);
  expect(formatBytes(512)).toBe("512 B");
  expect(formatBytes(2048)).toBe("2.0 KB");
});

test("M6 Batch 5 pure models: Autopilots null-nextRun-last, Squads scope & Skills refreshable", () => {
  const aps: TeamAutopilotItem[] = [
    { id: "a1", name: "NoNext", schedule: "manual", enabled: false, status: "paused", last_run_status: "idle", employee_name: "E", next_run_at: null },
    { id: "a2", name: "Early", schedule: "0 9 * * *", enabled: true, status: "active", last_run_status: "succeeded", employee_name: "E", next_run_at: "2026-12-14T09:00:00Z" },
    { id: "a3", name: "Late", schedule: "0 18 * * *", enabled: true, status: "active", last_run_status: "failed", employee_name: "E", next_run_at: "2026-12-14T18:00:00Z" },
  ];
  expect(autopilotScopeCounts(aps)).toEqual({ all: 3, active: 2, paused: 1 });
  // Null next_run_at ALWAYS sorts last in both asc and desc
  expect(filterAndSortAutopilots(aps, { ...DEFAULT_AUTOPILOT_LIST_VIEW, sort: "nextRun", dir: "asc" }).map((x) => x.id)).toEqual(["a2", "a3", "a1"]);
  expect(filterAndSortAutopilots(aps, { ...DEFAULT_AUTOPILOT_LIST_VIEW, sort: "nextRun", dir: "desc" }).map((x) => x.id)).toEqual(["a3", "a2", "a1"]);

  const squads: TeamSquadDetail[] = [
    { id: "s1", name: "Core", description: "", member_ids: ["e1", "e2"], creator_id: "u-me", member_count: 2 },
    { id: "s2", name: "Ops", description: "", member_ids: ["e1"], creator_id: "u-other", member_count: 1 },
    { id: "s3", name: "Legacy", description: "", member_ids: [], creator_id: "u-me", archived_at: "2026-10-01T00:00:00Z" },
  ];
  expect(squadScopeCounts(squads, "u-me")).toEqual({ mine: 1, all: 2, archived: 1 });
  expect(filterAndSortSquads(squads, "mine", DEFAULT_SQUAD_LIST_VIEW, "u-me").map((s) => s.id)).toEqual(["s1"]);
  expect(filterAndSortSquads(squads, "archived", DEFAULT_SQUAD_LIST_VIEW, "u-me").map((s) => s.id)).toEqual(["s3"]);

  const skills: TeamSkillItem[] = [
    { id: "k1", name: "Manual", description: "d", content: "", updated_at: "2026-12-01", origin: { type: "manual" }, can_manage: true, employee_count: 0 },
    { id: "k2", name: "GitHubSkill", description: "d", content: "", updated_at: "2026-12-05", origin: { type: "github" }, can_manage: true, employee_count: 3 },
    { id: "k3", name: "ReadOnlyGH", description: "d", content: "", updated_at: "2026-12-03", origin: { type: "github" }, can_manage: false, employee_count: 1 },
  ];
  expect(isSkillUpdatable(skills[0])).toBe(false);
  expect(isSkillUpdatable(skills[1])).toBe(true);
  expect(isSkillUpdatable(skills[2])).toBe(false);
  expect(filterAndSortSkills(skills, "", { ...DEFAULT_SKILL_LIST_VIEW, usageFilter: "used", sort: "usedBy", dir: "desc" }).map((s) => s.id)).toEqual(["k2", "k3"]);
});

test("M6 Batch 5 pure models: Usage grains, default metric, bucketize & MIN_RATE_SAMPLE=10 failure sorting", () => {
  expect(grainsForDays(1)).toEqual(["daily"]);
  expect(grainsForDays(7)).toEqual(["daily"]);
  expect(grainsForDays(30)).toEqual(["daily", "weekly"]);
  expect(grainsForDays(180)).toEqual(["weekly"]);

  const onlyRuns = sumUsageTotals([{ run_count: 5, input_tokens: 0, output_tokens: 0, cost_usd: 0, total_seconds: 0, failed_count: 1, cancelled_count: 1 }]);
  expect(defaultUsageMetric(onlyRuns)).toBe("runs");
  expect(runBreakdownParts(onlyRuns)).toEqual([3, 1, 1]);

  const keysUtc = dayKeysWindow(1, new Date("2026-12-13T18:00:00Z"), "UTC");
  const keysCst = dayKeysWindow(1, new Date("2026-12-13T18:00:00Z"), "Asia/Shanghai");
  expect(keysUtc).toEqual(["2026-12-13"]);
  expect(keysCst).toEqual(["2026-12-14"]);

  const keys = dayKeysWindow(14, new Date(Date.UTC(2026, 11, 13)), "UTC");
  expect(keys.length).toBe(14);
  const weekly = bucketizeUsage(keys, () => 2, "weekly", () => [1, 1, 0]);
  expect(weekly.length).toBe(2);
  expect(weekly[0].value).toBe(14);
  expect(weekly[0].parts).toEqual([7, 7, 0]);

  expect(USAGE_MIN_RATE_SAMPLE).toBe(10);
  const offenders = sortFailureOffenders(
    [
      { id: "small-100pct", failed: 2, total: 2 },
      { id: "big-40pct", failed: 8, total: 20 },
      { id: "big-60pct", failed: 6, total: 10 },
    ],
    "rate",
  );
  // >=10 sample rows ranked before <10 sample rows even when <10 has 100% failure rate!
  expect(offenders.map((x) => x.id)).toEqual(["big-60pct", "big-40pct", "small-100pct"]);

  expect(niceUsageScale(27, true).top).toBeGreaterThanOrEqual(27);
  expect(formatCompactTokens(1_500_000)).toBe("1.5M");
  expect(formatUsageUsd(0.0042)).toBe("$0.0042");
  expect(formatUsageUsd(3.5)).toBe("$3.50");
  expect(formatUsageDuration(3720, false)).toBe("1h 2m");
  expect(formatUsageDuration(45, true)).toBe("<1 分钟");
});

// ---------------------------------------------------------------------------
// 2. Account-Isolated Cold-Reload Persistence Test
// ---------------------------------------------------------------------------

test("M6 Batch 5 persistence: cold-reload hydration & account namespace isolation", async () => {
  const ownerA = "acct-org-a";
  const ownerB = "acct-org-b";
  resetOrgPagesPrefs();

  await saveProjectListView("sp-1", { ...DEFAULT_PROJECT_LIST_VIEW, mode: "board", sort: "priority" }, ownerA);
  await saveAutopilotListView("sp-1", { ...DEFAULT_AUTOPILOT_LIST_VIEW, scope: "paused", sort: "nextRun" }, ownerA);
  await saveSquadListView("sp-1", { ...DEFAULT_SQUAD_LIST_VIEW, sort: "members", dir: "desc" }, ownerA);
  await saveSkillListView("sp-1", { ...DEFAULT_SKILL_LIST_VIEW, usageFilter: "used", hidden: ["created", "source"] }, ownerA);

  // Cold restart
  resetOrgPagesPrefs();
  expect(getProjectListView("sp-1").mode).toBe("table");

  // Account B sees clean defaults (strict isolation)
  await loadOrgPagesPrefs(ownerB);
  expect(getProjectListView("sp-1").mode).toBe("table");
  expect(getAutopilotListView("sp-1").scope).toBe("all");

  // Account A restores persisted views
  await loadOrgPagesPrefs(ownerA);
  expect(getProjectListView("sp-1").mode).toBe("board");
  expect(getProjectListView("sp-1").sort).toBe("priority");
  expect(getAutopilotListView("sp-1").scope).toBe("paused");
  expect(getSquadListView("sp-1").sort).toBe("members");
  expect(getSkillListView("sp-1").usageFilter).toBe("used");
  expect(getSkillListView("sp-1").hidden).toContain("source");
});

// ---------------------------------------------------------------------------
// 3. Real Control Plane Wire Contract Tests
// ---------------------------------------------------------------------------

test("M6 Batch 5 wire contracts: Goals, Projects/Archive, Autopilots, Wakeups, Cron, Squads & Usage match upstream CP", async () => {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | { url: string }, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    if (url.includes("/usage/overview")) {
      return new Response(
        JSON.stringify({
          daily: [{ date: "2026-12-12", run_count: 5, input_tokens: 1000, output_tokens: 200, cost_usd: 0.12 }],
          by_employee: [],
          by_squad: [{ squad_id: "sq-1", run_count: 5, input_tokens: 1000, output_tokens: 200 }],
          failures_daily: [],
          failures_by_employee: [],
          failed_runs: { runs: [], hidden: [] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/wakeups")) {
      return new Response(
        JSON.stringify({
          wakeups: [{ id: "wk-1", issue_id: "iss-1", group: "active", instruction: "Check CI", enabled: true }],
          total: 1,
          counts: { active: 1, paused: 0, ended: 0 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/cron-preview")) {
      return new Response(JSON.stringify({ next_runs: ["2026-12-14T10:00:00Z"] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;

  try {
    await createSpaceProject(MOCK_CREDS, "sp-1", {
      name: "Roadmap Q4",
      summary: "Deliver parity",
      status: "in_progress",
      priority: "high",
      visibility: "workspace",
    });
    await fetchSpaceProjects(MOCK_CREDS, "sp-1", undefined, true);
    await archiveTeamProject(MOCK_CREDS, "proj-1", true);
    await archiveTeamProject(MOCK_CREDS, "proj-1", false);
    await createSpaceGoal(MOCK_CREDS, "sp-1", {
      title: "Ship Parity",
      done_when: "All 5 gates exit 0",
      stop_if: "Blocked > 48h",
    });
    await patchAutopilot(MOCK_CREDS, "ap-1", { enabled: false });
    await deleteSpaceAutopilot(MOCK_CREDS, "ap-1");
    const wk = await fetchSpaceWakeups(MOCK_CREDS, "sp-1", { scope: "active", limit: 50, search: "nightly" });
    expect(wk.total).toBe(1);
    expect(wk.items[0].group).toBe("active");
    expect(wk.items[0].instruction).toBe("Check CI");
    const nextRuns = await previewAutopilotCron(MOCK_CREDS, "sp-1", "0 10 * * *", 3, undefined, "UTC");
    expect(nextRuns).toEqual(["2026-12-14T10:00:00Z"]);
    await fetchSpaceSquads(MOCK_CREDS, "sp-1");
    const ov = await fetchSpaceUsageOverview(MOCK_CREDS, "sp-1", 90, "UTC", undefined, "proj-9");
    expect(ov.by_squad?.length).toBe(1);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 1. POST /projects sends { title, description, status, priority, visibility } — NEVER { name, summary } or svn
  expect(calls[0].method).toBe("POST");
  expect(calls[0].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/projects");
  expect(calls[0].body).toEqual({
    title: "Roadmap Q4",
    description: "Deliver parity",
    status: "in_progress",
    priority: "high",
    visibility: "workspace",
  });

  // 2. GET /projects?archived=true
  expect(calls[1].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/projects?archived=true");

  // 3-4. PUT /projects/{id}/archive sends { archived: true } for archive and { archived: false } for restore
  expect(calls[2].method).toBe("PUT");
  expect(calls[2].url).toBe("https://cp.example.test/team/v1/projects/proj-1/archive");
  expect(calls[2].body).toEqual({ archived: true });
  expect(calls[3].body).toEqual({ archived: false });

  // 5. POST /goals sends { title, done_when, stop_if, ... } — NEVER { objective, stop_conditions }
  expect(calls[4].method).toBe("POST");
  expect(calls[4].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/goals");
  expect(calls[4].body).toEqual({
    title: "Ship Parity",
    done_when: "All 5 gates exit 0",
    stop_if: "Blocked > 48h",
    owner_type: "member",
    owner_id: "u-me",
    due_date: null,
    token_budget: null,
  });
  expect("objective" in buildGoalCreateWireBody({ title: "X" }, "u-me")).toBe(false);

  // 6. PATCH /autopilots/ap-1 sends { status: "paused" } (NOT { enabled: false })
  expect(calls[5].method).toBe("PATCH");
  expect(calls[5].url).toBe("https://cp.example.test/team/v1/autopilots/ap-1");
  expect(calls[5].body).toEqual({ status: "paused" });

  // 7. DELETE /autopilots/ap-1
  expect(calls[6].method).toBe("DELETE");
  expect(calls[6].url).toBe("https://cp.example.test/team/v1/autopilots/ap-1");

  // 8. GET /spaces/sp-1/wakeups?scope=active&limit=50&search=nightly (only active|paused|ended accepted by wakeups.py)
  expect(calls[7].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/wakeups?scope=active&limit=50&search=nightly");

  // 9. POST /autopilots/cron-preview sends { cron_expression, timezone, count }
  expect(calls[8].method).toBe("POST");
  expect(calls[8].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/autopilots/cron-preview");
  expect(calls[8].body).toEqual({ cron_expression: "0 10 * * *", timezone: "UTC", count: 3 });

  // 10. GET /squads?include_archived=true
  expect(calls[9].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/squads?include_archived=true");

  // 11. GET /usage/overview?days=90&tz=UTC&project_id=proj-9
  expect(calls[10].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/usage/overview?days=90&tz=UTC&project_id=proj-9");
});

// ---------------------------------------------------------------------------
// 4. Headless UI E2E Tests across all 7 M6 Batch 5 Org Pages
// ---------------------------------------------------------------------------

test("M6 Batch 5 UI E2E: Goals, Projects (zero SVN), Autopilots/Wakeups, Usage/Errors, Squads, Skills", async () => {
  await using app = await open("./fixtures/teamOrgPagesHarness.tsx");
  await app.waitFor("id:h-org-root");

  // Goals (verify no client-side fake +10% button per ADR-0036/ADR-0042)
  await app.waitFor("id:team-goals-list");
  expect(app.shows("id:team-goal-step-goal-1")).toBe(false);
  await app.press("id:team-goal-detail-btn-goal-1");
  await app.waitFor("id:team-goal-detail-panel");

  // Projects & ProjectFiles (strictly zero SVN)
  await app.press("id:h-org-tab-projects");
  await app.waitFor("id:team-projects-list");
  expect(app.shows("id:team-proj-res-kind-svn")).toBe(false);
  await app.press("id:team-proj-mode-board");
  await app.press("id:team-proj-display-btn");
  await app.waitFor("id:team-proj-display-panel");
  await app.press("id:team-proj-mode-table");
  await app.press("id:team-project-detail-btn-proj-nsh");
  await app.waitFor("id:team-project-detail-panel");
  expect(app.shows("id:team-proj-res-kind-svn")).toBe(false);

  // Autopilots & Wakeups (verify active/paused/ended scopes)
  await app.press("id:h-org-tab-autopilots");
  await app.waitFor("id:team-autopilots-list");
  await app.press("id:team-ap-display-btn");
  await app.waitFor("id:team-ap-display-panel");
  await app.press("id:team-ap-select-ap-1");
  await app.waitFor("id:team-ap-batch-bar");
  await app.press("id:team-ap-tab-wakeups");
  await app.waitFor("id:team-wakeups-tab");
  await app.waitFor("id:team-wakeups-scope-active");
  await app.waitFor("id:team-wakeups-scope-paused");
  await app.waitFor("id:team-wakeups-scope-ended");

  // Usage Overview & Errors drill-down
  await app.press("id:h-org-tab-usage");
  await app.waitFor("id:team-usage-panel");
  await app.waitFor("id:team-usage-trend-chart");
  await app.press("id:team-usage-metric-runs");
  await app.press("id:team-usage-lb-kind-squads");
  await app.press("id:team-usage-lb-squad-sq-core");
  await app.press("id:team-usage-subtab-errors");
  await app.waitFor("id:team-usage-errors-panel");
  await app.press("id:team-errors-reason-quota_exceeded");
  await app.waitFor("id:team-errors-drill-clear");
  await app.press("id:team-errors-drill-clear");

  // Squads (verify Mine scope shows demo squad created by usr-demo-1)
  await app.press("id:h-org-tab-squads");
  await app.waitFor("id:team-squads-list");
  await app.press("id:team-squad-display-btn");
  await app.waitFor("id:team-squad-display-panel");
  await app.press("id:team-squad-scope-mine");
  await app.waitFor("id:team-squad-sq-core");
  await app.press("id:team-squad-scope-all");

  // Skills (verify runtime_local/solo origin filters & batch attach)
  await app.press("id:h-org-tab-skills");
  await app.waitFor("id:team-skills-panel");
  await app.waitFor("id:team-skill-origin-runtime_local");
  await app.waitFor("id:team-skill-origin-solo");
  await app.press("id:team-skill-select-sk-1");
  await app.waitFor("id:team-skill-batch-bar");
  await app.press("id:team-skill-batch-attach");
  await app.waitFor("id:team-skill-attach-emp-emp-amadeus");
});

