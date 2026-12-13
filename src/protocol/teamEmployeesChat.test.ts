import { expect, test } from "nsh/test";
import { open } from "nsh/test";
import {
  DEFAULT_EMP_LIST_VIEW,
  EMP_DESC_MAX,
  EMP_EMPTY_FILTERS,
  EMP_NAME_MAX,
  MAX_PINNED_EMPLOYEES,
  chatBlockedReason,
  clearTeamChatDraft,
  concurrencyValid,
  defaultChatEmployee,
  employeeScopeCounts,
  employeeSectionOf,
  employeeSectionViews,
  employeeVisibleSections,
  filterEmployeeRows,
  formatChatListTime,
  getEmployeeListView,
  getLastChatEmployee,
  getOrCreateChatRequestId,
  getTeamChatDraft,
  groupTeamChats,
  headChatRuns,
  identityTooLong,
  lastActiveDays,
  loadEmployeesChatPrefs,
  matchesEmployeeSearch,
  nextChatAfterArchive,
  pickChatStage,
  rememberChatEmployee,
  resetEmployeesChatPrefs,
  saveEmployeeListView,
  saveTeamChatDraft,
  sortEmployeeRows,
  splitChatIssueRef,
  successRate,
  teamChatDraftKey,
  toChatPreview,
  usableChatEmployees,
  windowSummary,
  withChatIssueRef,
  workloadOf,
} from "../features/team/employeesChatModel";
import {
  fetchTeamChats,
  patchTeamEmployee,
  renameTeamChat,
  sendTeamChatMessage,
  updateTeamChatProject,
} from "../transport/team/employeesChatsApi";
import {
  chatMessagesById,
  sendChatMessageAction,
  teamChats,
} from "../state/teamStore";
import { regenerateTeamChatTitleAction } from "../state/teamWaveCStore";
import type { AwbSessionCredentials, TeamChatSession, TeamEmployeeDetail } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.example.test",
  userId: "usr-1",
  username: "allen",
  displayName: "Allen",
  nodeId: "node-1",
  nodeUrl: "https://node.example.test",
  nodeAccessToken: "tok-test",
  nodeExpiresAt: Date.now() + 60_000,
};

function makeEmp(overrides: Partial<TeamEmployeeDetail>): TeamEmployeeDetail {
  return {
    id: "emp-1",
    name: "amadeus",
    display_name: "Amadeus",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
    role: "architect",
    status: "online",
    owner_id: "usr-1",
    owner_name: "Allen",
    is_owner: true,
    can_manage: true,
    can_invoke: true,
    access: "space",
    max_concurrent: 6,
    archived_at: null,
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

function makeChat(overrides: Partial<TeamChatSession>): TeamChatSession {
  return {
    id: "chat-1",
    employee_id: "emp-1",
    employee_name: "Amadeus",
    title: "Sprint sync",
    status: "active",
    archived: false,
    pinned: false,
    pinned_at: null,
    unread_count: 0,
    has_unread: false,
    can_invoke: true,
    updated_at: "2026-12-12T10:00:00Z",
    ...overrides,
  };
}

test("M6 Batch 4 pure logic: employee validation, workload, activity stats, sorting & strict AWB section exclusion", () => {
  expect(concurrencyValid(1)).toBe(true);
  expect(concurrencyValid(50)).toBe(true);
  expect(concurrencyValid(0)).toBe(false);
  expect(concurrencyValid(51)).toBe(false);
  expect(concurrencyValid(3.5)).toBe(false);
  expect(concurrencyValid(Number.NaN)).toBe(false);

  expect(identityTooLong({ name: "a".repeat(EMP_NAME_MAX), description: "b".repeat(EMP_DESC_MAX) })).toBe(false);
  expect(identityTooLong({ name: "a".repeat(EMP_NAME_MAX + 1), description: "" })).toBe(true);
  expect(identityTooLong({ name: "ok", description: "b".repeat(EMP_DESC_MAX + 1) })).toBe(true);

  const wlWorking = workloadOf(
    [
      { employee_id: "emp-1", status: "running" },
      { employee_id: "emp-1", status: "queued" },
      { employee_id: "emp-2", status: "dispatched" },
    ],
    "emp-1",
  );
  expect(wlWorking).toEqual({ state: "working", running: 1, queued: 1 });
  expect(workloadOf([{ employee_id: "emp-1", status: "deferred" }], "emp-1")).toEqual({
    state: "queued",
    running: 0,
    queued: 1,
  });
  expect(workloadOf([], "emp-1")).toEqual({ state: "idle", running: 0, queued: 0 });

  expect(successRate(0, 0)).toBeNull();
  expect(successRate(3, 1)).toBe(75);
  const act = {
    buckets: [
      { total: 0, failed: 0, completed: 0, cancelled: 0 },
      { total: 4, failed: 1, completed: 2, cancelled: 1 },
      { total: 0, failed: 0, completed: 0, cancelled: 0 },
    ],
  };
  expect(lastActiveDays(act)).toBe(1);
  expect(windowSummary(act, 7)).toEqual({ runs: 4, rate: 67 });

  const e1 = makeEmp({ id: "e1", display_name: "Beta", engine: "codex", is_owner: true, created_at: "2026-12-02T00:00:00Z" });
  const e2 = makeEmp({ id: "e2", display_name: "Alpha", engine: "claude-code", is_owner: false, owner_id: "usr-2", created_at: "2026-12-05T00:00:00Z" });
  const e3 = makeEmp({ id: "e3", display_name: "Old", status: "archived", archived_at: "2026-12-06T00:00:00Z" });
  expect(employeeScopeCounts([e1, e2, e3], "usr-1")).toEqual({ mine: 1, all: 2, archived: 1 });
  expect(filterEmployeeRows([e1, e2, e3], "mine", EMP_EMPTY_FILTERS, "", "usr-1").map((e) => e.id)).toEqual(["e1"]);
  expect(filterEmployeeRows([e1, e2, e3], "archived", EMP_EMPTY_FILTERS, "", "usr-1").map((e) => e.id)).toEqual(["e3"]);
  expect(filterEmployeeRows([e1, e2, e3], "all", { ...EMP_EMPTY_FILTERS, engine: "codex" }, "", "usr-1").map((e) => e.id)).toEqual(["e1"]);
  expect(matchesEmployeeSearch(e2, "alp")).toBe(true);

  const sorted = sortEmployeeRows(
    [
      { employee: e1, activity: undefined, runCount: 5, lastActive: 2 },
      { employee: e2, activity: undefined, runCount: 12, lastActive: 0 },
    ],
    "lastActive",
    "desc",
  );
  expect(sorted.map((r) => r.employee.id)).toEqual(["e2", "e1"]);

  // AWB Hide List / ADR-0039 red line: `integrations` MUST NEVER appear in capabilities sub-views!
  const capViews = employeeSectionViews("capabilities", true);
  expect(capViews).toEqual(["instructions", "skills", "mcp", "tools"]);
  expect((capViews as string[]).includes("integrations")).toBe(false);
  expect(employeeSectionViews("settings", true)).toEqual(["general", "access", "env", "ssh", "history"]);
  expect(employeeSectionViews("settings", false)).toEqual(["general", "access", "history"]);
  expect(employeeVisibleSections(true)).toEqual(["overview", "work", "capabilities", "workspace", "settings"]);
  expect(employeeVisibleSections(false)).toEqual(["overview", "work", "capabilities", "settings"]);
  expect(employeeSectionOf("mcp")).toBe("capabilities");
  expect(employeeSectionOf("ssh")).toBe("settings");
});

test("M6 Batch 4 pure logic: Team Chat grouping, issue refs, preview, stages, archive neighbor & blocked states", () => {
  expect(MAX_PINNED_EMPLOYEES).toBe(5);
  const empBeatrice = makeEmp({ id: "emp-b", system_key: "beatrice" });
  const empCodex = makeEmp({ id: "emp-c", engine: "codex" });
  const empArch = makeEmp({ id: "emp-a", status: "archived", archived_at: "2026-12-01T00:00:00Z" });
  const empNoInvoke = makeEmp({ id: "emp-n", can_invoke: false });
  expect(usableChatEmployees([empBeatrice, empCodex, empArch, empNoInvoke]).map((e) => e.id)).toEqual(["emp-b", "emp-c"]);
  expect(defaultChatEmployee("sp-1", [empCodex, empBeatrice], null)).toBe("emp-b");
  expect(defaultChatEmployee("sp-1", [empCodex, empBeatrice], "emp-c")).toBe("emp-c");
  expect(defaultChatEmployee("sp-1", [empCodex, empBeatrice], "emp-a")).toBe("emp-b");

  const c1 = makeChat({ id: "c1", pinned: true, pinned_at: "2026-12-12T11:00:00Z", updated_at: "2026-12-12T08:00:00Z" });
  const c2 = makeChat({ id: "c2", pinned: false, updated_at: "2026-12-12T12:00:00Z" });
  const c3 = makeChat({ id: "c3", pinned: false, updated_at: "2026-12-12T09:00:00Z" });
  const cArch = makeChat({ id: "c4", status: "archived", archived: true, updated_at: "2026-12-12T13:00:00Z" });
  const grouped = groupTeamChats([c3, cArch, c1, c2]);
  expect(grouped.pinned.map((c) => c.id)).toEqual(["c1"]);
  expect(grouped.recent.map((c) => c.id)).toEqual(["c2", "c3"]);
  expect(grouped.archived.map((c) => c.id)).toEqual(["c4"]);
  expect(nextChatAfterArchive([c1, c2, c3], "c2")?.id).toBe("c3");
  expect(nextChatAfterArchive([c1, c2, c3], "c3")?.id).toBe("c2");

  const runs = headChatRuns([
    { run_id: "r-q", status: "queued", chat_id: "c1" },
    { run_id: "r-run", status: "running", chat_id: "c1" },
    { run_id: "r-q2", status: "queued", chat_id: "c2" },
  ]);
  expect(runs.get("c1")).toBe("r-run");
  expect(runs.get("c2")).toBe("r-q2");

  expect(pickChatStage("deferred", null)).toBe("retrying");
  expect(pickChatStage("waiting_local_directory", null)).toBe("waiting");
  expect(pickChatStage("queued", null)).toBe("queued");
  expect(pickChatStage("running", null)).toBe("starting");
  expect(pickChatStage("running", "thinking")).toBe("agent");

  const withRef = withChatIssueRef({ id: "iss-101", identifier: "BEA-101", title: "Fix IME" }, "Please review");
  const split = splitChatIssueRef(withRef);
  expect(split.ref).toEqual({ id: "iss-101", label: "BEA-101 Fix IME" });
  expect(split.text).toBe("Please review");

  expect(toChatPreview("Hi [@Amadeus](mention://employee/emp-1) use [/audit](slash://skill/sk-1) **now**")).toBe(
    "Hi Amadeus use /audit now",
  );
  expect(formatChatListTime("2026-12-12T08:30:00Z", "en-US", new Date("2026-12-12T12:00:00Z"))).not.toBe("");

  expect(chatBlockedReason(cArch, empBeatrice)).toBe("archived");
  expect(chatBlockedReason(c2, empArch)).toBe("employeeArchived");
  expect(chatBlockedReason(c2, empNoInvoke)).toBe("noAccess");
  expect(chatBlockedReason(null, undefined)).toBe("noEmployee");
  expect(chatBlockedReason(c2, empBeatrice)).toBeNull();
});

test("M6 Batch 4 persistence: account-isolated view prefs, last chat employee & chat drafts cold-reload", async () => {
  resetEmployeesChatPrefs();
  await saveEmployeeListView(
    "space-1",
    { sortField: "runs", sortDirection: "asc", hidden: ["created", "owner"] },
    "acct-a",
  );
  await rememberChatEmployee("space-1", "emp-codex", "acct-a");
  const dk = teamChatDraftKey("space-1", "chat-99");
  await saveTeamChatDraft(dk, "Unsent prompt A", "acct-a");
  const req1 = await getOrCreateChatRequestId(dk, "sig-1", "acct-a");
  const req2 = await getOrCreateChatRequestId(dk, "sig-1", "acct-a");
  expect(req2).toBe(req1);

  // Switch to account B: must be isolated
  resetEmployeesChatPrefs();
  await loadEmployeesChatPrefs("acct-b");
  expect(getEmployeeListView("space-1")).toEqual(DEFAULT_EMP_LIST_VIEW);
  expect(getLastChatEmployee("space-1")).toBeNull();
  expect(getTeamChatDraft(dk)).toBeNull();

  // Cold-reload account A: must hydrate everything
  resetEmployeesChatPrefs();
  await loadEmployeesChatPrefs("acct-a");
  expect(getEmployeeListView("space-1")).toEqual({
    sortField: "runs",
    sortDirection: "asc",
    hidden: ["created", "owner"],
  });
  expect(getLastChatEmployee("space-1")).toBe("emp-codex");
  expect(getTeamChatDraft(dk)?.content).toBe("Unsent prompt A");
  expect(getTeamChatDraft(dk)?.pendingRequestId).toBe(req1);

  await clearTeamChatDraft(dk, "acct-a");
  expect(getTeamChatDraft(dk)).toBeNull();
});

test("M6 Batch 4 wire contracts: patchTeamEmployee, renameTeamChat, updateTeamChatProject & sendTeamChatMessage", async () => {
  const calls: Array<{ method: string; url: string; body: Record<string, unknown> | null }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ method, url, body });
    return new Response(JSON.stringify({ id: "ok-1", engine: "claude", name: "Renamed", title: "Renamed Chat", project_id: "proj-1", run_id: "run-9" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await patchTeamEmployee(MOCK_CREDS, "emp-42", {
      name: "  Architect Bot  ",
      engine: "claude-code",
      access: "space",
      access_members: ["usr-should-clear"],
      max_concurrent: 12,
      starters: [
        { label: "  Start  ", prompt: "  Go  " },
        { label: "   ", prompt: "ignored" },
      ],
    });
    expect(calls[0].method).toBe("PATCH");
    expect(calls[0].url).toBe("https://cp.example.test/team/v1/employees/emp-42");
    expect(calls[0].body).toEqual({
      name: "Architect Bot",
      engine: "claude",
      access: "space",
      access_members: [],
      max_concurrent: 12,
      starters: [{ label: "Start", prompt: "Go" }],
    });

    await renameTeamChat(MOCK_CREDS, "chat-7", "  Weekly Plan  ");
    expect(calls[1].method).toBe("PATCH");
    expect(calls[1].url).toBe("https://cp.example.test/team/v1/chats/chat-7");
    expect(calls[1].body).toEqual({ title: "Weekly Plan" });

    await updateTeamChatProject(MOCK_CREDS, "chat-7", "proj-nsh");
    expect(calls[2].method).toBe("PATCH");
    expect(calls[2].url).toBe("https://cp.example.test/team/v1/chats/chat-7");
    expect(calls[2].body).toEqual({ project_id: "proj-nsh" });

    await sendTeamChatMessage(MOCK_CREDS, "chat-7", "Hello team", undefined, {
      attachmentIds: ["att-1"],
      locale: "zh-CN",
      requestId: "req-fixed-1",
      steer: true,
    });
    expect(calls[3].method).toBe("POST");
    expect(calls[3].url).toBe("https://cp.example.test/team/v1/chats/chat-7/messages");
    expect(calls[3].body).toEqual({
      content: "Hello team",
      attachment_ids: ["att-1"],
      locale: "zh-CN",
      request_id: "req-fixed-1",
      steer: true,
    });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("M6 Batch 4 headless UI: Employees scopes/detail/dirty-guard & Chat rename/project/starters/inline-confirm/mentions", async () => {
  const app = await open("./fixtures/teamEmployeesChatHarness.tsx", { width: 1160, height: 820 });
  await app.waitFor("id:team-employees-list");

  // 1. Scope tabs, engine filter, display popover
  await app.press("id:team-emp-filter-engine");
  expect(app.shows("id:team-employee-emp-amadeus")).toBe(true);
  expect(app.shows("id:team-employee-emp-codex")).toBe(false);
  await app.press("id:team-emp-scope-mine"); // upstream: selecting mine clears filters
  expect(app.shows("id:team-employee-emp-codex")).toBe(true);

  await app.press("id:team-emp-display-btn");
  await app.waitFor("id:team-emp-display-panel");
  await app.press("id:team-emp-sort-name");
  await app.press("id:team-emp-display-btn");

  // 2. Employee Detail: 5 sections, NO integrations sub-tab, Work tab, dirty instructions discard guard
  await app.press("id:team-emp-manage-emp-amadeus");
  await app.waitFor("id:team-emp-detail-panel");
  await app.press("id:team-emp-sec-capabilities");
  await app.waitFor("id:team-emp-sub-tabs");
  expect(app.shows("id:team-emp-sub-instructions")).toBe(true);
  expect(app.shows("id:team-emp-sub-tools")).toBe(true);
  expect(app.shows("id:team-emp-sub-integrations")).toBe(false);

  // Dirty instructions -> switch tab -> confirm discard dialog appears -> cancel stays, confirm switches
  await app.type("id:team-emp-instructions-editor", " extra rule");
  await app.press("id:team-emp-sub-tools");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-confirm");
  await app.waitFor("id:team-emp-view-tools");

  // General settings validation error on out-of-range concurrency
  await app.press("id:team-emp-sec-settings");
  await app.waitFor("id:team-emp-view-general");
  await app.clear("id:team-emp-edit-concurrency");
  await app.type("id:team-emp-edit-concurrency", "99");
  await app.press("id:team-emp-general-save");
  await app.waitFor("id:team-emp-edit-error");

  // 3. Switch to Team Chat: QuickEmployeeBar, click-to-rename, project context, onboarding starters, live stage & restore
  await app.press("id:h-mode-chat");
  await app.waitFor("id:team-chat-view");
  await app.waitFor("id:team-chat-quick-bar");
  await app.press("id:team-chat-title-btn");
  await app.waitFor("id:team-chat-rename-input");
  await app.clear("id:team-chat-rename-input");
  await app.type("id:team-chat-rename-input", "Renamed Sync Thread");
  await app.press("id:team-chat-rename-save");
  expect(app.texts().join("\n")).toContain("Renamed Sync Thread");

  await app.press("id:team-chat-project-btn");
  await app.waitFor("id:team-chat-project-picker");
  await app.press("id:team-chat-project-opt-none");

  // Onboarding starters fill input without auto-sending
  await app.press("id:h-seed-empty-chat");
  await app.waitFor("id:team-chat-onboarding");
  await app.press("id:team-chat-starter-0");
  expect(app.shows("id:team-chat-onboarding")).toBe(true);

  // Live run stage + restore banner + inline stop confirm
  await app.press("id:h-seed-running-and-restore");
  await app.waitFor("id:team-chat-live-stage");
  await app.waitFor("id:team-chat-restore-banner");
  await app.press("id:team-chat-restore-apply-btn");

  // Structured @ mention emits mention:// Markdown without duplicate handle
  await app.clear("id:team-chat-input");
  await app.type("id:team-chat-input", "@ama");
  await app.waitFor("id:team-chat-mention-palette");
  await app.press("id:team-chat-mention-item-emp-amadeus");
  await app.press("id:team-chat-send-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("已收到指令"), { timeout: 2000 });
  expect(app.texts().join("\n")).toContain("@Amadeus (数字员工)");
  expect(app.texts().join("\n")).not.toContain("@amadeus");

  // Compact list toggle button collapses and restores thread list pane
  await app.press("id:team-chat-back-btn");
  expect(app.shows("id:team-chat-list-panel")).toBe(false);
  await app.press("id:team-chat-back-btn");
  await app.waitFor("id:team-chat-list-panel");

  // 4. Audit regressions: Display columns, dirty close guard, owner-only Access & batch archive confirm skipping built-in
  await app.press("id:h-seed-audit-employees");
  await app.waitFor("id:team-employee-emp-builtin");
  await app.waitFor("id:team-employee-emp-foreign");

  // Toggle created column visible in Display and verify cell renders
  await app.press("id:team-emp-display-btn");
  await app.waitFor("id:team-emp-col-toggle-created");
  await app.press("id:team-emp-col-toggle-created");
  await app.waitFor("id:team-emp-col-emp-amadeus-created");
  await app.press("id:team-emp-display-btn");

  // Non-owner Access tab shows ownerOnly hint
  await app.press("id:team-emp-manage-emp-foreign");
  await app.waitFor("id:team-emp-detail-panel");
  await app.press("id:team-emp-sec-settings");
  await app.press("id:team-emp-sub-access");
  await app.waitFor("id:team-emp-access-owner-only");

  // Dirty close guard on detail panel X button
  await app.press("id:team-emp-sec-capabilities");
  await app.type("id:team-emp-instructions-editor", " unsaved");
  await app.press("id:team-emp-detail-close-btn");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-confirm");
  expect(app.shows("id:team-emp-detail-panel")).toBe(false);

  // Batch archive skips built-in beatrice and requires confirm for normal employee
  await app.press("id:team-emp-select-emp-builtin");
  await app.press("id:team-emp-select-emp-foreign");
  await app.waitFor("id:team-emp-batch-archive");
  await app.press("id:team-emp-batch-archive");
  await app.waitFor("id:confirm-dialog");
  await app.press("id:confirm-dialog-confirm");
  expect(app.shows("id:team-employee-emp-builtin")).toBe(true);
  expect(app.shows("id:team-employee-emp-foreign")).toBe(false);
}, 30_000);

test("M6 Batch 4 P0 audit regressions: archived chats query, title regenerate persist & Real send rollback", async () => {
  const calls: Array<{ method: string; url: string; body: Record<string, unknown> | null }> = [];
  const origFetch = globalThis.fetch;
  let failSend = false;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ method, url, body });
    if (failSend && url.endsWith("/messages")) {
      return new Response(JSON.stringify({ message: "server exploded" }), { status: 500 });
    }
    if (url.endsWith("/title/regenerate")) {
      return new Response(JSON.stringify({ title: "AI Generated Title" }), { status: 200 });
    }
    if (url.includes("/chats?status=archived")) {
      return new Response(
        JSON.stringify([
          { id: "chat-arch-1", employee_id: "emp-1", title: "Old Thread", status: "archived" },
        ]),
        { status: 200 },
      );
    }
    return new Response(JSON.stringify({ id: "chat-7", title: "AI Generated Title" }), { status: 200 });
  }) as typeof fetch;

  try {
    // 1. fetchTeamChats with status="archived" passes ?status=archived
    const archived = await fetchTeamChats(MOCK_CREDS, "sp-1", undefined, "archived");
    expect(archived.length).toBe(1);
    expect(archived[0].archived).toBe(true);
    expect(calls[0].url).toBe("https://cp.example.test/team/v1/spaces/sp-1/chats?status=archived");

    // 2. regenerateTeamChatTitleAction sends { locale } AND persists via PATCH /chats/{id}
    teamChats.set([makeChat({ id: "chat-7", title: "Original" })]);
    await regenerateTeamChatTitleAction({
      mode: "real",
      creds: MOCK_CREDS,
      chatId: "chat-7",
      refreshToken: async () => MOCK_CREDS,
    });
    expect(teamChats()[0].title).toBe("AI Generated Title");
    expect(calls[1].method).toBe("POST");
    expect(calls[1].url).toBe("https://cp.example.test/team/v1/chats/chat-7/title/regenerate");
    expect(typeof calls[1].body?.locale).toBe("string");
    expect(calls[2].method).toBe("PATCH");
    expect(calls[2].url).toBe("https://cp.example.test/team/v1/chats/chat-7");
    expect(calls[2].body).toEqual({ title: "AI Generated Title" });

    // 3. sendChatMessageAction rolls back optimistic bubble & last_message when Real POST fails
    failSend = true;
    teamChats.set([
      makeChat({
        id: "chat-7",
        last_message: { role: "assistant", content: "Prev preview" },
        updated_at: "2026-12-12T10:00:00Z",
      }),
    ]);
    chatMessagesById.set({
      "chat-7": [
        {
          id: "m-1",
          chat_id: "chat-7",
          role: "assistant",
          author_name: "Amadeus",
          content: "Prev preview",
          created_at: "10:00",
        },
      ],
    });
    let threw = false;
    try {
      await sendChatMessageAction({
        creds: MOCK_CREDS,
        mode: "real",
        chatId: "chat-7",
        content: "Will fail",
        refreshToken: async () => MOCK_CREDS,
      });
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
    expect(chatMessagesById()["chat-7"].length).toBe(1);
    expect(chatMessagesById()["chat-7"][0].id).toBe("m-1");
    expect(teamChats()[0].last_message?.content).toBe("Prev preview");
  } finally {
    globalThis.fetch = origFetch;
  }
});
