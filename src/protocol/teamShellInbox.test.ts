import { Storage } from "nsh";
import { expect, open, test } from "nsh/test";
import {
  classifyInboxFailure,
  clampInboxListWidth,
  countInboxFilters,
  EMPTY_INBOX_FILTERS,
  filterInboxEntries,
  formatInboxRelativeTime,
  formatInboxSnoozeTime,
  INBOX_COMPACT_ROW_HEIGHT,
  INBOX_LIST_DEFAULT_WIDTH,
  INBOX_LIST_MAX_WIDTH,
  INBOX_LIST_MIN_WIDTH,
  INBOX_ROW_HEIGHT,
  inboxCompactMode,
  inboxListWidth,
  loadTeamInboxPrefs,
  presetSnoozeTime,
  resetTeamInboxPrefs,
  selectAdjacentInboxIssueId,
  setInboxCompactPref,
  setInboxListWidthPref,
} from "../features/team/inboxModel";
import {
  buildPinReorderWirePayload,
  closedTeamNavGroups,
  computeOtherSpacesUnread,
  formatUnreadCount,
  isTeamNavGroupClosed,
  loadTeamShellPrefs,
  movePinByDelta,
  PINNED_PREVIEW_LIMIT,
  reorderTeamSpacesWithinGroup,
  reorderVisiblePins,
  resetTeamShellPrefs,
  saveTeamSpaceOrder,
  sliceVisiblePins,
  sortTeamSpaces,
  teamSpaceOrder,
  toggleTeamNavGroup,
} from "../features/team/teamShellModel";
import { scopedStorageKey, setActivePersistenceOwner } from "../state/persistence";
import {
  fetchSpacePins,
  fetchTeamInbox,
  fetchTeamSpaces,
  markTeamInboxRead,
  pinTeamSpace,
  unpinSpaceItem,
} from "../transport/teamClient";
import { bulkTeamInboxAction, fetchSnoozedInbox, reorderSpacePins } from "../transport/teamP2Client";
import type { AwbSessionCredentials, TeamInboxEntry, TeamPinRecord, TeamSpaceItem } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.example.test",
  userId: "u-m6b1",
  username: "operator",
  displayName: "Operator",
  nodeId: "node-1",
  nodeUrl: "https://node.example.test",
  nodeAccessToken: "tok-test",
  nodeExpiresAt: Date.now() + 3600_000,
};

test("M6 Batch 1 pure models: TeamShell unread, space sorting/reordering, and PinnedNav slice/reorder", () => {
  expect(PINNED_PREVIEW_LIMIT).toBe(5);
  expect(formatUnreadCount(0)).toBe("");
  expect(formatUnreadCount(-3)).toBe("");
  expect(formatUnreadCount(7)).toBe("7");
  expect(formatUnreadCount(99)).toBe("99");
  expect(formatUnreadCount(100)).toBe("99+");

  const spaces: TeamSpaceItem[] = [
    { id: "s1", name: "Alpha", slug: "alpha", role: "owner", issue_prefix: "ALP", pinned: false },
    { id: "s2", name: "Beta", slug: "beta", role: "member", issue_prefix: "BET", pinned: true },
    { id: "s3", name: "Gamma", slug: "gamma", role: "member", issue_prefix: "GAM", pinned: false },
    { id: "s4", name: "Delta", slug: "delta", role: "member", issue_prefix: "DEL", pinned: true },
  ];
  expect(sortTeamSpaces(spaces, ["s4", "s2", "s3", "s1"]).map((s) => s.id)).toEqual(["s4", "s2", "s3", "s1"]);
  // Cross-partition reorder (pinned -> unpinned) must be rejected
  expect(reorderTeamSpacesWithinGroup(spaces, [], "s2", "s1")).toBeNull();
  // Same-partition reorder succeeds
  expect(reorderTeamSpacesWithinGroup(spaces, ["s2", "s4", "s1", "s3"], "s3", "s1")).toEqual(["s2", "s4", "s3", "s1"]);

  // Other-space unread excludes active space in Team mode, sums all in Solo mode
  const unreadMap = { s1: 4, s2: 2, s3: 0, s4: 5 };
  expect(computeOtherSpacesUnread(spaces, null, unreadMap).total).toBe(11);
  const teamOther = computeOtherSpacesUnread(spaces, "s1", unreadMap);
  expect(teamOther.total).toBe(7);
  expect(teamOther.breakdown.map((b) => b.id)).toEqual(["s2", "s4"]);

  const pins: TeamPinRecord[] = Array.from({ length: 7 }, (_, i) => ({
    id: `iss-${i + 1}`,
    pin_id: `pin-${i + 1}`,
    item_type: "issue",
    identifier: `BEA-${i + 1}`,
    title: `Pin ${i + 1}`,
  }));
  const collapsed = sliceVisiblePins(pins, false);
  expect(collapsed.shown.length).toBe(5);
  expect(collapsed.hiddenCount).toBe(2);

  // Reordering visible slice preserves hidden tail (iss-6, iss-7)
  const reordered = reorderVisiblePins(pins, ["iss-2", "iss-1", "iss-3", "iss-4", "iss-5"], false);
  expect(reordered.map((p) => p.id)).toEqual(["iss-2", "iss-1", "iss-3", "iss-4", "iss-5", "iss-6", "iss-7"]);
  expect(movePinByDelta(pins, "iss-1", -1, false)).toBeNull();
  const moved = movePinByDelta(pins, "iss-2", -1, false)!;
  expect(moved[0].id).toBe("iss-2");
  expect(moved[6].id).toBe("iss-7");
  expect(buildPinReorderWirePayload(moved.slice(0, 2))).toEqual([
    { id: "pin-2", position: 1 },
    { id: "pin-1", position: 2 },
  ]);
});

test("M6 Batch 1 pure models: Inbox widths, snooze presets, failure classifier, and filter engine", () => {
  expect(INBOX_ROW_HEIGHT).toBe(56);
  expect(INBOX_COMPACT_ROW_HEIGHT).toBe(40);
  expect(clampInboxListWidth(120)).toBe(INBOX_LIST_MIN_WIDTH);
  expect(clampInboxListWidth(900)).toBe(INBOX_LIST_MAX_WIDTH);
  expect(clampInboxListWidth(Number.NaN)).toBe(INBOX_LIST_DEFAULT_WIDTH);

  // Snooze hour preset adds exact ms; late-night day preset snaps to 09:00 local time
  const lateNight = new Date(2026, 11, 13, 23, 30, 0, 0);
  const plus1h = new Date(presetSnoozeTime(lateNight, 1, 0));
  expect(plus1h.getTime() - lateNight.getTime()).toBe(3_600_000);
  const nextDay = new Date(presetSnoozeTime(lateNight, 0, 1));
  expect(nextDay.getHours()).toBe(9);
  expect(nextDay.getMinutes()).toBe(0);
  expect(nextDay.getDate()).toBe(14);

  const afternoon = new Date(2026, 11, 13, 14, 15, 0, 0);
  const nextDayAfternoon = new Date(presetSnoozeTime(afternoon, 0, 1));
  expect(nextDayAfternoon.getHours()).toBe(14);
  expect(nextDayAfternoon.getMinutes()).toBe(15);

  // Failure classifier matches upstream regex order verbatim
  expect(classifyInboxFailure("Node error [quota.window_exhausted resets_at=10:00]")).toBe("window");
  expect(classifyInboxFailure("HTTP 402 insufficient balance")).toBe("quota");
  expect(classifyInboxFailure("429 Too Many Requests")).toBe("rate_limit");
  expect(classifyInboxFailure("fatal: repository not found")).toBe("repo");
  expect(classifyInboxFailure("401 unauthorized invalid api key")).toBe("auth");
  expect(classifyInboxFailure("HTTP 503 overloaded")).toBe("model_api");
  expect(classifyInboxFailure("run timed out after 30m")).toBe("timeout");
  expect(classifyInboxFailure("unexpected crash")).toBe("generic");

  // Relative time falls back to pre-formatted Demo strings; snooze time formats future ISO without "just now"/"刚刚"
  expect(formatInboxRelativeTime("2 分钟前")).toBe("2 分钟前");
  const now = Date.now();
  expect(formatInboxRelativeTime(new Date(now - 20_000).toISOString(), now)).toBeTruthy();
  const futureSnooze = formatInboxSnoozeTime("2027-01-15T09:30:00Z", "en-US");
  expect(futureSnooze.length).toBeGreaterThan(4);
  expect(futureSnooze).not.toBe("just now");
  expect(futureSnooze).not.toBe("刚刚");

  const entries: TeamInboxEntry[] = [
    { id: "i1", issue_id: "iss-1", identifier: "BEA-1", title: "T1", status_name: "In Progress", priority: "urgent", unread: true, summary: "s1", updated_at: "", type: "mentioned" },
    { id: "i2", issue_id: "iss-2", identifier: "BEA-2", title: "T2", status_name: "Done", priority: "low", unread: false, summary: "s2", updated_at: "", type: "task_failed" },
    { id: "i3", issue_id: "iss-3", identifier: "BEA-3", title: "T3", status_name: "Todo", priority: "medium", unread: true, summary: "s3", updated_at: "", type: "new_comment" },
  ];
  expect(selectAdjacentInboxIssueId(entries, "iss-1", "iss-1")).toBe("iss-2");
  expect(selectAdjacentInboxIssueId(entries, "iss-3", "iss-3")).toBe("iss-2");
  expect(selectAdjacentInboxIssueId(entries, "iss-2", "iss-1")).toBe("iss-1");
  expect(selectAdjacentInboxIssueId([entries[0]], "iss-1", "iss-1")).toBe("");
  const running = new Set(["iss-1"]);
  expect(countInboxFilters({ ...EMPTY_INBOX_FILTERS, unreadOnly: true, idleOnly: true, priorities: ["urgent"] }, false)).toBe(3);
  expect(countInboxFilters({ ...EMPTY_INBOX_FILTERS, unreadOnly: true, idleOnly: true, priorities: ["urgent"] }, true)).toBe(2);

  // idleOnly excludes running iss-1 unless openGroupKey pins it open
  expect(filterInboxEntries(entries.slice(0, 2), { ...EMPTY_INBOX_FILTERS, idleOnly: true }, { activeIssueIds: running }).map((e) => e.id)).toEqual(["i2"]);
  expect(filterInboxEntries(entries.slice(0, 2), { ...EMPTY_INBOX_FILTERS, idleOnly: true }, { activeIssueIds: running, openGroupKey: "iss-1" }).map((e) => e.id)).toEqual(["i1", "i2"]);
  // negated priority excludes urgent
  expect(filterInboxEntries(entries.slice(0, 2), { ...EMPTY_INBOX_FILTERS, priorities: ["urgent"], negated: ["priorities"] }).map((e) => e.id)).toEqual(["i2"]);
  // type group matching
  expect(filterInboxEntries(entries.slice(0, 2), { ...EMPTY_INBOX_FILTERS, types: ["group:run"] }).map((e) => e.id)).toEqual(["i2"]);
});

test("M6 Batch 1 account-isolated persistence: closedGroups, spaceOrder, inboxCompact, inboxListWidth", async () => {
  const ownerA = "cp.test|m6b1-a";
  const ownerB = "cp.test|m6b1-b";
  const keysA = [
    scopedStorageKey("team.nav.closedGroups.v1", ownerA)!,
    scopedStorageKey("team.spaceOrder", ownerA)!,
    scopedStorageKey("team.inbox.compact", ownerA)!,
    scopedStorageKey("team.listWidth", ownerA)!,
  ];
  await Promise.all(keysA.map((k) => Storage.removeItem(k)));

  setActivePersistenceOwner(ownerA);
  resetTeamShellPrefs();
  resetTeamInboxPrefs();

  await toggleTeamNavGroup("work", ownerA);
  await saveTeamSpaceOrder(["s2", "s1"], ownerA);
  await setInboxCompactPref(true, ownerA);
  await setInboxListWidthPref(380, ownerA);
  expect(isTeamNavGroupClosed("work")).toBe(true);
  expect(teamSpaceOrder()).toEqual(["s2", "s1"]);
  expect(inboxCompactMode()).toBe(true);
  expect(inboxListWidth()).toBe(380);

  // Account B stays isolated at defaults
  resetTeamShellPrefs();
  resetTeamInboxPrefs();
  setActivePersistenceOwner(ownerB);
  await Promise.all([loadTeamShellPrefs(ownerB), loadTeamInboxPrefs(ownerB)]);
  expect(closedTeamNavGroups()).toEqual([]);
  expect(teamSpaceOrder()).toEqual([]);
  expect(inboxCompactMode()).toBe(false);
  expect(inboxListWidth()).toBe(INBOX_LIST_DEFAULT_WIDTH);

  // Cold-restart reload under Account A restores all 4 prefs
  resetTeamShellPrefs();
  resetTeamInboxPrefs();
  setActivePersistenceOwner(ownerA);
  await Promise.all([loadTeamShellPrefs(ownerA), loadTeamInboxPrefs(ownerA)]);
  expect(closedTeamNavGroups()).toEqual(["work"]);
  expect(teamSpaceOrder()).toEqual(["s2", "s1"]);
  expect(inboxCompactMode()).toBe(true);
  expect(inboxListWidth()).toBe(380);

  await Promise.all(keysA.map((k) => Storage.removeItem(k)));
  setActivePersistenceOwner(null);
  resetTeamShellPrefs();
  resetTeamInboxPrefs();
});

test("M6 Batch 1 wire contracts: space pinned_at, pin/unpin, standalone markRead, bulk inbox, snoozed, and 1-based pin reorder", async () => {
  const requests: Array<{ url: string; method: string; body: unknown }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | { url: string }, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" && init.body ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, body });
    if (url.endsWith("/team/v1/spaces") && method === "GET") {
      return new Response(
        JSON.stringify({
          spaces: [
            { id: "sp-1", name: "Core", slug: "core", role: "owner", issue_prefix: "COR", pinned_at: "2026-12-01T00:00:00Z" },
            { id: "sp-2", name: "Labs", slug: "labs", role: "member", issue_prefix: "LAB", pinned_at: null },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/spaces/sp-2/pin") && method === "PUT") {
      return new Response(
        JSON.stringify({ id: "sp-2", pinned_at: "2026-12-13T06:00:00Z" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/inbox") && method === "GET") {
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "inb-99",
              issue_id: "iss-99",
              issue_identifier: "BEA-99",
              issue_title: "Run failure alert",
              issue_status: "in_progress",
              issue_status_category: "started",
              issue_priority: "urgent",
              read: false,
              type: "task_failed",
              failed: true,
              failure_text: "HTTP 429 rate_limit exceeded",
              actor_type: "employee",
              actor_name: "Amadeus",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/inbox/snoozed") && method === "GET") {
      return new Response(
        JSON.stringify([{ id: "snz-1", issue_id: "iss-7", issue_title: "Snoozed item", snoozed_until: "2026-12-20T09:00:00Z" }]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/pins") && method === "GET") {
      return new Response(
        JSON.stringify({
          pins: [
            { id: "pin-9", item_type: "project", item_id: "proj-9", title: "Private Core", visibility: "private", unread: true },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  try {
    const spacesList = await fetchTeamSpaces(MOCK_CREDS);
    expect(spacesList.map((s) => [s.id, s.pinned])).toEqual([
      ["sp-1", true],
      ["sp-2", false],
    ]);

    const pinRes = await pinTeamSpace(MOCK_CREDS, "sp-2", true);
    expect(pinRes).toEqual({ id: "sp-2", pinned: true, pinned_at: "2026-12-13T06:00:00Z" });

    const inbox = await fetchTeamInbox(MOCK_CREDS, "sp-1");
    expect(inbox[0].unread).toBe(true);
    expect(inbox[0].failed).toBe(true);
    expect(inbox[0].status_category).toBe("started");
    expect(inbox[0].actor_name).toBe("Amadeus");

    const snoozed = await fetchSnoozedInbox(MOCK_CREDS, "sp-1");
    expect(snoozed.length).toBe(1);

    const pins = await fetchSpacePins(MOCK_CREDS, "sp-1");
    expect(pins[0].pin_id).toBe("pin-9");
    expect(pins[0].visibility).toBe("private");
    expect(pins[0].unread).toBe(true);

    await markTeamInboxRead(MOCK_CREDS, "sp-1", "inb-99");
    await bulkTeamInboxAction(MOCK_CREDS, "sp-1", "mark-all-read");
    await bulkTeamInboxAction(MOCK_CREDS, "sp-1", "archive-completed");
    await reorderSpacePins(MOCK_CREDS, "sp-1", [{ id: "pin-9", position: 1 }]);
    await unpinSpaceItem(MOCK_CREDS, "pin-9");

    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET https://cp.example.test/team/v1/spaces",
      "PUT https://cp.example.test/team/v1/spaces/sp-2/pin",
      "GET https://cp.example.test/team/v1/spaces/sp-1/inbox",
      "GET https://cp.example.test/team/v1/spaces/sp-1/inbox/snoozed",
      "GET https://cp.example.test/team/v1/spaces/sp-1/pins",
      "POST https://cp.example.test/team/v1/inbox/inb-99/read",
      "POST https://cp.example.test/team/v1/spaces/sp-1/inbox/mark-all-read",
      "POST https://cp.example.test/team/v1/spaces/sp-1/inbox/archive-completed",
      "PUT https://cp.example.test/team/v1/spaces/sp-1/pins/reorder",
      "DELETE https://cp.example.test/team/v1/pins/pin-9",
    ]);
    expect(requests[1].body).toEqual({ pinned: true });
    expect(requests[8].body).toEqual({ items: [{ id: "pin-9", position: 1 }] });
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("M6 Batch 1 UI harness: TeamPinnedNav 5-item cap/expand/space-reset, TeamUnreadBadge, TeamNoMatches & TeamEmptyState", async () => {
  const app = await open("./fixtures/teamShellInboxHarness.tsx", {
    width: 720,
    height: 760,
    platform: "macos",
  });
  await app.waitFor("id:m6-batch1-harness");

  // UnreadBadge: 0 hidden, 12 shown, 142 capped at 99+
  expect(app.shows("id:harness-badge-zero")).toBe(false);
  expect(app.shows("id:harness-badge-12")).toBe(true);
  expect(app.texts().join("\n")).toContain("99+");

  // TeamPinnedNav: first 5 pins visible, 6th/7th hidden until expanded
  expect(app.shows("id:team-pin-nav-iss-1")).toBe(true);
  expect(app.shows("id:team-pin-nav-iss-5")).toBe(true);
  expect(app.shows("id:team-pin-nav-iss-6")).toBe(false);
  expect(app.shows("id:team-pin-unread-iss-1")).toBe(true);
  expect(app.texts().join("\n")).toContain("再显示 2 项");

  // Expand shows 6th and 7th; switching space auto-collapses back to 5
  await app.press("id:team-pins-expand-toggle");
  await app.waitFor("id:team-pin-nav-iss-6");
  expect(app.shows("id:team-pin-nav-iss-7")).toBe(true);
  await app.press("id:harness-switch-space");
  await app.waitUntil(() => !app.shows("id:team-pin-nav-iss-6"), { timeout: 2000 });

  // Clicking a pinned view notifies parent with item_type="view"
  await app.press("id:team-pin-nav-view-3");
  await app.waitUntil(() => app.texts().join("\n").includes("selected:view:view-3"), { timeout: 2000 });

  // TeamNoMatches dynamic labels: filters -> filters+search -> search -> none
  expect(app.texts().join("\n")).toContain("清除筛选");
  await app.press("id:harness-toggle-search-flag");
  await app.waitUntil(() => app.texts().join("\n").includes("清除筛选和搜索"), { timeout: 2000 });
  await app.press("id:team-no-matches-reset");
  await app.waitUntil(() => app.texts().join("\n").includes("resets:1"), { timeout: 2000 });
  await app.press("id:harness-toggle-filter-flag");
  await app.waitUntil(() => app.texts().join("\n").includes("清除搜索"), { timeout: 2000 });
  await app.press("id:harness-toggle-search-flag");
  await app.waitUntil(() => !app.shows("id:team-no-matches-reset"), { timeout: 2000 });
});
