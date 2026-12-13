import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import {
  ADMIN_ONLY_TABS,
  ALL_PROPERTY_TYPES,
  CHILD_DONE_MAX_BYTES,
  MANUAL_CREATE_FIELDS,
  NOTIFICATION_GROUPS,
  PROPERTY_MAX_ACTIVE,
  QUICK_CREATE_FIELDS,
  TEAM_SETTINGS_GROUPS,
  TEAM_SETTINGS_TAB_IDS,
  WORKFLOW_TEMPLATES,
  appendGuestMention,
  buildSettingsSearchDocs,
  canEditWorkflow,
  canManageSpace,
  classifyVcsConnectError,
  countUnreadGuestNotices,
  getSpaceCreateFields,
  isNotificationEnabled,
  loadTeamSpaceUiPrefsForAccount,
  mergeStatusValue,
  nextNotificationPrefs,
  propertyHasOptions,
  resetTeamSpaceUiPrefs,
  sanitizeGuestMentionText,
  saveTeamSpaceUiPrefs,
  searchSettingsDocs,
  setSpaceCreateFieldVisible,
  settingsTabScope,
  statusUsageInWorkflows,
  teamSpaceUiPrefs,
  utf8ByteLength,
  visibleWorkflowChain,
} from "../features/team/spaceSettingsModel";
import {
  createSpaceWorkflow,
  fetchSpaceLabels,
  fetchSpaceMembers,
  fetchSpaceQuickActions,
  fetchTeamTemplates,
  updateTeamSpace,
} from "../transport/team/spacesApi";
import {
  deleteGuestIssueComment,
  deleteTeamSpace,
  fetchGuestIssueDetail,
  fetchGuestIssues,
  fetchGuestNotices,
  fetchGuestProjectActivity,
  fetchGuestProjectProgress,
  fetchGuestProjects,
  fetchSpaceDetail,
  fetchSpaceGuestGrants,
  markGuestNoticeRead,
  patchGuestIssueComment,
  patchVcsConnectionNamespace,
  postGuestIssueComment,
  saveGuestNotificationPrefs,
  toggleGuestCommentReaction,
  updateGuestIssueSubscription,
  updateSpaceLabel,
  updateSpaceMcpServer,
  updateSpaceProperty,
  updateSpaceQuickAction,
  updateSpaceStatus,
} from "../transport/team/spaceSettingsGuestApi";
import type { AwbSessionCredentials } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.test.local",
  nodeId: "node-1",
  nodeUrl: "https://node.test.local",
  nodeAccessToken: "test-token",
  nodeExpiresAt: Date.now() + 3600_000,
  userId: "usr-1",
  username: "alice",
  displayName: "Alice",
};

test("M6 Batch 6 pure models: groups, search, AWB zero-channels, workflows, notifications, VCS, guest helpers", () => {
  // 4 groups, 12 AWB-safe tabs, strictly ZERO channels (AWB Hide List / ADR-0039)
  expect(TEAM_SETTINGS_GROUPS.length).toBe(4);
  expect(TEAM_SETTINGS_TAB_IDS.length).toBe(12);
  expect((TEAM_SETTINGS_TAB_IDS as readonly string[]).includes("channels")).toBe(false);
  expect(ADMIN_ONLY_TABS.has("general")).toBe(true);
  expect(ADMIN_ONLY_TABS.has("preferences")).toBe(false);
  expect(canManageSpace("owner")).toBe(true);
  expect(canManageSpace("admin")).toBe(true);
  expect(canManageSpace("member")).toBe(false);
  expect(canManageSpace("guest")).toBe(false);
  expect(settingsTabScope("preferences")).toBe("device");
  expect(settingsTabScope("general")).toBe("space");

  // Search docs rank label matches before hint/tabLabel and exclude channels
  const dict: Record<string, string> = {
    "team.settings.tab.general": "Workspace General",
    "team.settings.tab.preferences": "Preferences",
    "team.settings.general.autoArchive": "Auto Archive",
    "team.settings.general.autoArchiveHint": "Archive after N days",
    "team.settings.prefs.sticky": "Sticky comment bar",
  };
  const docs = buildSettingsSearchDocs((k) => dict[k] ?? k, TEAM_SETTINGS_TAB_IDS);
  expect(docs.some((d) => (d.tab as string) === "channels")).toBe(false);
  const hits = searchSettingsDocs(docs, "auto archive");
  expect(hits[0]?.id).toBe("general#auto-archive");
  expect(searchSettingsDocs(docs, "   ").length).toBe(0);

  // Workflows & StatusLibrary helpers
  expect(WORKFLOW_TEMPLATES.map((t) => t.id)).toEqual(["delivery", "content", "community"]);
  expect(canEditWorkflow({ is_default: true, owner_id: null }, "member", "u1")).toBe(false);
  expect(canEditWorkflow({ is_default: true, owner_id: null }, "admin", "u1")).toBe(true);
  expect(canEditWorkflow({ is_default: false, owner_id: "u1" }, "member", "u1")).toBe(true);
  expect(canEditWorkflow({ is_default: false, owner_id: "u2" }, "member", "u1")).toBe(false);

  const chain = visibleWorkflowChain(
    {
      steps: [
        { status_key: "open", handler_type: "none" },
        { status_key: "in_progress", handler: { type: "employee", id: "e1" } },
        { status_key: "blocked", handler_type: "none" },
        { status_key: "done", handler_type: "none" },
        { status_key: "cancelled", handler_type: "none" },
      ],
    },
    [
      { id: "s1", key: "open", name: "Open", category: "unstarted" },
      { id: "s2", key: "in_progress", name: "In Progress", category: "started" },
      { id: "s3", key: "blocked", name: "Blocked", category: "started" },
      { id: "s4", key: "done", name: "Done", category: "done" },
      { id: "s5", key: "cancelled", name: "Cancelled", category: "closed" },
    ],
  );
  expect(chain.map((c) => c.status_key)).toEqual(["open", "in_progress", "done"]);
  expect(statusUsageInWorkflows("qa", [
    { id: "w1", space_id: "s1", name: "Default", description: "", is_default: true, steps: [{ status_key: "qa" }] },
    { id: "w2", space_id: "s1", name: "Custom", description: "", is_default: false, steps: [{ status_key: "qa" }] },
  ])).toBe(1);

  // Properties, Wakeups UTF-8 byte cap (4000 bytes per triggers.py:92)
  expect(ALL_PROPERTY_TYPES.length).toBe(11);
  expect(PROPERTY_MAX_ACTIVE).toBe(20);
  expect(propertyHasOptions("select")).toBe(true);
  expect(propertyHasOptions("multi_select")).toBe(true);
  expect(propertyHasOptions("multi_url")).toBe(false);
  expect(CHILD_DONE_MAX_BYTES).toBe(4000);
  expect(utf8ByteLength("你好")).toBe(6);

  // Notifications defaults & next PUT map (upstream NotificationsSettings.tsx:34-35,69-70)
  expect(NOTIFICATION_GROUPS.length).toBe(8);
  expect(isNotificationEnabled({}, "assignments")).toBe(true);
  expect(isNotificationEnabled({}, "status_changes")).toBe(false);
  expect(isNotificationEnabled({}, "auto_archive_agent_trigger")).toBe(false);
  expect(nextNotificationPrefs({}, "status_changes", true)).toEqual({ status_changes: "all" });
  expect(nextNotificationPrefs({ status_changes: "all" }, "status_changes", false)).toEqual({ status_changes: "muted" });
  expect(nextNotificationPrefs({ assignments: "muted" }, "assignments", true)).toEqual({});

  // Code / VCS merge status & error classifier
  expect(mergeStatusValue(undefined)).toBe("done");
  expect(mergeStatusValue({ pr_merge_status: "" })).toBe("none");
  expect(mergeStatusValue({ pr_merge_status: " In_Review " })).toBe("in_review");
  expect(classifyVcsConnectError({ code: "team_vcs_unauthorized", message: "401" }).kind).toBe("token");
  expect(classifyVcsConnectError({ code: "team_vcs_instance_invalid", message: "bad url" }).kind).toBe("invalidUrl");
  expect(classifyVcsConnectError({ code: "team_vcs_unreachable", message: "cannot reach GitLab at https://x: getaddrinfo failed" }).kind).toBe("dns");
  expect(classifyVcsConnectError({ code: "team_vcs_unreachable", message: "cannot reach GitLab at https://x: HTTP 404" }).kind).toBe("notGitlab");

  // Guest helpers
  expect(sanitizeGuestMentionText("Hi [@Allen](mention://member/usr-1) check this")).toBe("Hi @Allen check this");
  expect(appendGuestMention("Hello", { id: "usr-2", name: "Linus [QA]" })).toBe("Hello [@Linus QA](mention://member/usr-2) ");
  expect(countUnreadGuestNotices([{ read: false }, { read: true }, { read: false }])).toBe(2);
  expect(MANUAL_CREATE_FIELDS.length).toBe(7);
  expect(QUICK_CREATE_FIELDS.length).toBe(3);
});

test("M6 Batch 6 persistence: createFields & composer/floating-chat prefs isolate accounts and survive cold reload", async () => {
  await Storage.clear();
  resetTeamSpaceUiPrefs();

  saveTeamSpaceUiPrefs((prev) => ({
    ...prev,
    stickyCommentBar: false,
    floatingChatEnabled: false,
    floatingChatEmployeeBySpace: { "sp-1": "emp-amadeus" },
  }), "acct-space-a");
  setSpaceCreateFieldVisible("sp-1", "manual", "start_date", false, "acct-space-a");
  setSpaceCreateFieldVisible("sp-1", "quick", "due_date", false, "acct-space-a");

  // Wait a microtask for Storage.setItem
  await Promise.resolve();
  resetTeamSpaceUiPrefs();
  expect(teamSpaceUiPrefs().stickyCommentBar).toBe(true);

  // Cold reload account A
  await loadTeamSpaceUiPrefsForAccount("acct-space-a");
  expect(teamSpaceUiPrefs().stickyCommentBar).toBe(false);
  expect(teamSpaceUiPrefs().floatingChatEnabled).toBe(false);
  expect(teamSpaceUiPrefs().floatingChatEmployeeBySpace["sp-1"]).toBe("emp-amadeus");
  expect(getSpaceCreateFields("sp-1").manual.includes("start_date")).toBe(false);
  expect(getSpaceCreateFields("sp-1").quick.includes("due_date")).toBe(false);

  // Account B isolation
  await loadTeamSpaceUiPrefsForAccount("acct-space-b");
  expect(teamSpaceUiPrefs().stickyCommentBar).toBe(true);
  expect(getSpaceCreateFields("sp-1").manual.includes("start_date")).toBe(true);
});

test("M6 Batch 6 Real CP wire contracts: Space Settings mutations & full Guest Space Portal endpoints", async () => {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith("/members")) {
      return new Response(JSON.stringify([{ user_id: "u-g", username: "guest1", display_name: "Partner", role: "guest" }]), { status: 200 });
    }
    if (url.includes("/templates")) {
      return new Response(JSON.stringify([{ id: "t1", name: "Kit", description: "d", version: 2, summary: { employees: 3, skills: 4 }, can_withdraw: true }]), { status: 200 });
    }
    if (url.includes("/guest/issues/iss-9")) {
      return new Response(JSON.stringify({ id: "iss-9", identifier: "BEA-9", title: "T", status: "open", description: "", subscribed: true, can_undo_unsubscribe: false, active_employee: null, mention_candidates: [], comments: [] }), { status: 200 });
    }
    if (url.includes("/guest/projects/p1/activity")) {
      return new Response(JSON.stringify({ entries: [], next_cursor: null }), { status: 200 });
    }
    if (url.includes("/guests/u-g")) {
      return new Response(JSON.stringify({ project_ids: ["p1"] }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch;

  try {
    await fetchSpaceDetail(MOCK_CREDS, "sp-1");
    await updateTeamSpace(MOCK_CREDS, "sp-1", { icon: "🎯", context: "ctx", settings: { auto_archive_days: 30 } });
    await deleteTeamSpace(MOCK_CREDS, "sp-1");
    const members = await fetchSpaceMembers(MOCK_CREDS, "sp-1");
    expect(members[0]?.role).toBe("guest");
    await fetchSpaceLabels(MOCK_CREDS, "sp-1", undefined, "skill");
    await updateSpaceLabel(MOCK_CREDS, "lbl-1", { name: "Bug", description: "Desc", color: "#ef4444" });
    await updateSpaceStatus(MOCK_CREDS, "st-1", { name: "QA", color: "#22c55e", description: "Verify" });
    await createSpaceWorkflow(MOCK_CREDS, "sp-1", { name: "Delivery", steps: [{ status_key: "in_progress" }] });
    await updateSpaceProperty(MOCK_CREDS, "prop-1", { name: "Priority Tier", description: "d", config: { options: [{ name: "P0" }] } });
    await fetchSpaceQuickActions(MOCK_CREDS, "sp-1", undefined, true);
    await updateSpaceQuickAction(MOCK_CREDS, "qa-1", { status: "archived" });
    await updateSpaceMcpServer(MOCK_CREDS, "sp-1", "mcp-1", { name: "renamed-mcp" });
    await patchVcsConnectionNamespace(MOCK_CREDS, "vcs-1", "eng/apps");
    const grants = await fetchSpaceGuestGrants(MOCK_CREDS, "sp-1", "u-g");
    expect(grants.project_ids).toEqual(["p1"]);
    const templates = await fetchTeamTemplates(MOCK_CREDS);
    expect(templates[0]?.version).toBe(2);
    expect(templates[0]?.employees_count).toBe(3);

    // Guest Portal endpoints
    await fetchGuestProjects(MOCK_CREDS, "sp-1");
    await fetchGuestIssues(MOCK_CREDS, "sp-1", { project_id: "p1", q: "bug", participating: true });
    await fetchGuestIssueDetail(MOCK_CREDS, "sp-1", "iss-9");
    await postGuestIssueComment(MOCK_CREDS, "sp-1", "iss-9", "hello");
    await patchGuestIssueComment(MOCK_CREDS, "sp-1", "iss-9", "c-1", "edited", 2);
    await deleteGuestIssueComment(MOCK_CREDS, "sp-1", "iss-9", "c-1");
    await toggleGuestCommentReaction(MOCK_CREDS, "sp-1", "iss-9", "c-1", "👍", true);
    await updateGuestIssueSubscription(MOCK_CREDS, "sp-1", "iss-9", "subtree");
    await fetchGuestNotices(MOCK_CREDS, "sp-1");
    await markGuestNoticeRead(MOCK_CREDS, "sp-1", "n-1");
    await saveGuestNotificationPrefs(MOCK_CREDS, "sp-1", true);
    await fetchGuestProjectProgress(MOCK_CREDS, "sp-1", "p1");
    await fetchGuestProjectActivity(MOCK_CREDS, "sp-1", "p1", "cur-1");

    expect(calls.some((c) => c.method === "GET" && c.url.endsWith("/team/v1/spaces/sp-1"))).toBe(true);
    expect(calls.some((c) => c.method === "PATCH" && c.url.endsWith("/team/v1/spaces/sp-1") && (c.body as { settings?: { auto_archive_days?: number } })?.settings?.auto_archive_days === 30)).toBe(true);
    expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/team/v1/spaces/sp-1"))).toBe(true);
    expect(calls.some((c) => c.method === "GET" && c.url.endsWith("/team/v1/spaces/sp-1/labels?resource_type=skill"))).toBe(true);
    expect(calls.some((c) => c.method === "PATCH" && c.url.endsWith("/team/v1/labels/lbl-1"))).toBe(true);
    expect(calls.some((c) => c.method === "PATCH" && c.url.endsWith("/team/v1/statuses/st-1"))).toBe(true);
    expect(calls.some((c) => c.method === "GET" && c.url.endsWith("/team/v1/spaces/sp-1/quick-actions?include_archived=true"))).toBe(true);
    // CRITICAL verified wire contract: MCP update uses PUT, NOT PATCH!
    expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/team/v1/spaces/sp-1/mcp-servers/mcp-1") && (c.body as { name?: string })?.name === "renamed-mcp")).toBe(true);
    expect(calls.some((c) => c.method === "PATCH" && c.url.endsWith("/team/v1/vcs/connections/vcs-1") && (c.body as { repo_namespace?: string })?.repo_namespace === "eng/apps")).toBe(true);
    expect(calls.some((c) => c.method === "GET" && c.url.includes("/team/v1/spaces/sp-1/guest/issues?project_id=p1&q=bug&participating=true"))).toBe(true);
    expect(calls.some((c) => c.method === "PATCH" && c.url.endsWith("/guest/issues/iss-9/comments/c-1") && (c.body as { expected_revision?: number })?.expected_revision === 2)).toBe(true);
    expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/guest/issues/iss-9/comments/c-1/reaction") && (c.body as { emoji?: string; active?: boolean })?.active === true)).toBe(true);
    expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/guest/issues/iss-9/subscription") && (c.body as { action?: string })?.action === "subtree")).toBe(true);
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/guest/notices/n-1/read"))).toBe(true);
    expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/guest/notification-preferences") && (c.body as { archive_on_comment?: boolean })?.archive_on_comment === true)).toBe(true);
    expect(calls.some((c) => c.method === "GET" && c.url.endsWith("/guest/projects/p1/activity?before=cur-1"))).toBe(true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("M6 Batch 6 headless UI E2E: Space Settings shell, search, read-only member notice, tabs, zero channels", async () => {
  await using app = await open("./fixtures/teamSpaceSettingsHarness.tsx", {
    width: 1280,
    height: 860,
  });

  await app.waitFor("id:team-space-settings");
  // Verify 4 groups and STRICTLY ZERO IM channels tab (AWB Hide List)
  expect(app.shows("id:team-settings-group-workspace")).toBe(true);
  expect(app.shows("id:team-settings-group-issues")).toBe(true);
  expect(app.shows("id:team-settings-group-personal")).toBe(true);
  expect(app.shows("id:team-settings-group-connections")).toBe(true);
  expect(app.shows("id:team-settings-tab-channels")).toBe(false);
  expect(app.shows("id:team-settings-scope-space")).toBe(true);
  expect(app.shows("id:team-settings-danger-zone")).toBe(true);

  // Search jump to preferences sticky bar -> scope badge updates to device!
  await app.type("id:team-settings-search-input", "吸底");
  await app.waitFor("id:team-settings-search-hit-preferences#sticky-comment-bar");
  await app.press("id:team-settings-search-hit-preferences#sticky-comment-bar");
  await app.waitFor("id:team-settings-preferences-tab");
  expect(app.shows("id:team-settings-scope-device")).toBe(true);
  expect(app.shows("id:team-pref-create-fields-matrix")).toBe(true);

  // Labels dual-scope (Issue vs Skill)
  await app.press("id:team-settings-tab-labels");
  await app.waitFor("id:team-settings-labels");
  await app.press("id:team-labels-scope-skill");
  await app.type("id:team-settings-label-name", "Deploy-Skill");
  await app.press("id:team-settings-label-add-btn");

  // Workflows + StatusLibrary + template creation
  await app.press("id:team-settings-tab-workflows");
  await app.waitFor("id:team-settings-workflows");
  expect(app.shows("id:team-wf-template-delivery")).toBe(true);
  expect(app.shows("id:team-status-category-started")).toBe(true);

  // Properties all 11 types (check multi_url exists)
  await app.press("id:team-settings-tab-properties");
  await app.waitFor("id:team-settings-properties-tab");
  expect(app.shows("id:team-prop-type-multi_url")).toBe(true);

  // Code / GitLab MR linking section
  await app.press("id:team-settings-tab-code");
  await app.waitFor("id:team-settings-code-tab");
  expect(app.shows("id:team-vcs-linking-section")).toBe(true);

  // Switch to regular member role -> ReadOnlyNotice MUST appear on admin-only tab & admin-only P2 controls hidden!
  await app.press("id:harness-role-member");
  await app.waitFor("id:team-settings-readonly-notice");
  expect(app.shows("id:team-guest-uid-input")).toBe(false);
});

test("M6 Batch 6 headless UI E2E: Guest Space Portal strict boundary, notices, issue detail, comments & reactions", async () => {
  await using app = await open("./fixtures/teamSpaceSettingsHarness.tsx", {
    width: 1280,
    height: 860,
  });

  await app.press("id:harness-role-guest");
  await app.waitFor("id:team-guest-space-view");
  // Strict Guest permission boundary: NO space settings or member nav!
  expect(app.shows("id:team-space-settings")).toBe(false);
  expect(app.shows("id:guest-space-sidebar")).toBe(true);
  expect(app.shows("id:guest-nav-participating")).toBe(true);
  expect(app.shows("id:guest-nav-notices")).toBe(true);
  expect(app.shows("id:guest-nav-projects")).toBe(true);

  // Open Notices -> toggle archive_on_comment -> click notice to open Issue Detail
  await app.press("id:guest-nav-notices");
  await app.waitFor("id:guest-notices-view");
  await app.press("id:guest-archive-on-comment-switch");
  await app.press("id:guest-notice-row-gn-1");
  await app.waitFor("id:guest-issue-detail-view");

  // Unsubscribe -> Undo Unsubscribe appears
  await app.press("id:guest-issue-subscribe-btn");
  await app.waitFor("id:guest-issue-undo-unsub-btn");
  await app.press("id:guest-issue-undo-unsub-btn");

  // Insert @mention & post comment
  await app.press("id:guest-mention-usr-demo-1");
  await app.type("id:guest-comment-input", "Looks good!");
  await app.press("id:guest-comment-submit-btn");

  // Navigate back and open project -> Activity tab
  await app.press("id:guest-issue-back-btn");
  await app.waitFor("id:guest-issues-search-input");
  await app.press("id:guest-nav-project-proj-guest-1");
  await app.waitFor("id:guest-project-progress");
  await app.press("id:guest-project-tab-activity");
  await app.waitFor("id:guest-project-activity-list");
});

test("M6 Batch 6 audit regressions: wakeup partial PATCH + 4000B fallback, space.settings hydration, snapshot save sync, notif reset, templateInstalls & VCS secret", async () => {
  const { fetchSpaceSystemWakeupConfig, saveSpaceSystemWakeupConfig } = await import("../transport/teamP1Client");
  const {
    hydrateSpaceWakeupFromSettings,
    resetSpaceNotificationPrefsLoadState,
    spaceNotificationPrefsLoaded,
    spaceWakeupEnabled,
    spaceWakeupInstruction,
  } = await import("../state/teamP1Store");
  const { lastRotatedVcsSecret, manageSquadSkillTemplateSpaceP2Action } = await import("../state/teamP2Store");
  const { templateInstalls } = await import("../state/teamWaveCStore");
  const { activeSpaceId, connectionMode, saveActiveSpaceGeneral, spaces } = await import("../state/appStore");
  const { spaceDetailSnapshot } = await import("../state/teamSpaceSettingsStore");

  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method, url, body });
    if (url.endsWith("/system-wakeups/child_done")) {
      return new Response(JSON.stringify({ builtin_instruction: "Built-in", customized: 2 }), { status: 200 });
    }
    if (url.endsWith("/template-installs")) {
      return new Response(JSON.stringify([{ id: "inst-r1", template_id: "t1", template_name: "Kit", template_version: 1, latest_version: 2, installed_at: "2026-12-12" }]), { status: 200 });
    }
    if (url.endsWith("/rotate-webhook")) {
      return new Response(JSON.stringify({ webhook_secret: "whsec_rotated_once" }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  }) as typeof fetch;

  try {
    // 1. Wakeup fallback max bytes MUST be 4000, and partial PATCHes must not wipe untouched keys
    const cfg = await fetchSpaceSystemWakeupConfig(MOCK_CREDS, "sp-1");
    expect(cfg.instruction_max_bytes).toBe(4000);
    await saveSpaceSystemWakeupConfig(MOCK_CREDS, "sp-1", false, undefined);
    const toggleCall = calls.find((c) => c.method === "PATCH" && c.url.endsWith("/spaces/sp-1"));
    expect((toggleCall?.body as { settings?: Record<string, unknown> })?.settings).toEqual({ system_wakeup_child_done: false });
    calls.length = 0;
    await saveSpaceSystemWakeupConfig(MOCK_CREDS, "sp-1", undefined, "Custom wakeup rule");
    const instrCall = calls.find((c) => c.method === "PATCH" && c.url.endsWith("/spaces/sp-1"));
    expect((instrCall?.body as { settings?: Record<string, unknown> })?.settings).toEqual({
      system_wakeup_child_done_instruction: "Custom wakeup rule",
    });

    // 2. Wakeup hydrates from space.settings
    hydrateSpaceWakeupFromSettings({ system_wakeup_child_done: false, system_wakeup_child_done_instruction: "Persisted" });
    expect(spaceWakeupEnabled()).toBe(false);
    expect(spaceWakeupInstruction()).toBe("Persisted");

    // 3. saveActiveSpaceGeneral syncs spaceDetailSnapshot so General tab never reverts
    connectionMode.set("demo");
    spaces.set([{ id: "sp-sync", name: "Old Name", slug: "old", role: "owner", issue_prefix: "OLD", pinned: false }]);
    activeSpaceId.set("sp-sync");
    spaceDetailSnapshot.set({ id: "sp-sync", name: "Old Name", slug: "old", role: "owner", issue_prefix: "OLD", pinned: false });
    await saveActiveSpaceGeneral({ name: "New Name", context: "Updated ctx" });
    expect(spaceDetailSnapshot()?.name).toBe("New Name");
    expect(spaceDetailSnapshot()?.context).toBe("Updated ctx");

    // 4. Notification load state resets cleanly before cross-space fetch
    spaceNotificationPrefsLoaded.set(true);
    resetSpaceNotificationPrefsLoadState();
    expect(spaceNotificationPrefsLoaded()).toBe(false);

    // 5. Real template-installs syncs templateInstalls & vcs-rotate-webhook retains one-time webhook_secret
    await manageSquadSkillTemplateSpaceP2Action("real", MOCK_CREDS, { kind: "template-installs", spaceId: "sp-1" });
    expect(templateInstalls()[0]?.id).toBe("inst-r1");
    expect(templateInstalls()[0]?.latest_version).toBe(2);
    await manageSquadSkillTemplateSpaceP2Action("real", MOCK_CREDS, { kind: "vcs-rotate-webhook", connId: "vcs-1" });
    expect(lastRotatedVcsSecret()?.webhook_secret).toBe("whsec_rotated_once");
  } finally {
    globalThis.fetch = origFetch;
  }
});
