import { describe, expect, test } from "nsh/test";
import { open } from "nsh/test";
import {
  COMMENT_DRAFT_TTL_MS,
  DESCRIPTION_AUTOSAVE_MS,
  EDITOR_DEBOUNCE_MS,
  HANDOFF_WINDOW_MS,
  ISSUE_SIDEBAR_SECTION_IDS,
  MAX_RAIL_TICKS,
  QUICK_EMOJI,
  TRIGGER_PREVIEW_DEBOUNCE_MS,
  buildIssueMinimapItems,
  canArchiveIssue,
  clearCommentRequestId,
  commentDraftKeys,
  commentTitle,
  computeLineDiff,
  displayMentions,
  findMatchesInIssue,
  getCommentDraft,
  getOrCreateCommentRequestId,
  isCommentNote,
  issueSidebarLayout,
  loadIssueDetailPrefs,
  mentionMarkdown,
  mentionQueryAt,
  mergeRepeatedRunErrors,
  mergeTimelineHandoffs,
  moveIssueSidebarSection,
  paragraphizeCommentText,
  parseMentions,
  resetIssueDetailPrefs,
  resetIssueSidebarLayoutPref,
  revisionConflictRows,
  saveIssueTextField,
  setCommentDraft,
  setTeamComposerPrefs,
  slashQueryAt,
  teamComposerPrefs,
  toggleIssueSidebarSection,
} from "../features/team/issueDetailModel";
import {
  buildIssuePatchWireBody,
  deleteTeamIssue,
  fetchCommentTriggerPreview,
  fetchIssueRuns,
  fetchTeamIssueDetail,
  patchTeamIssue,
  postTeamCommentRich,
} from "../transport/team/issuesApi";
import type { AwbSessionCredentials, TeamCommentEntry, TeamIssueDetail } from "../transport/types";

const MOCK_CREDS: AwbSessionCredentials = {
  controlPlaneUrl: "https://cp.test.local",
  userId: "u-alice",
  username: "alice",
  displayName: "Alice",
  nodeId: "node-1",
  nodeUrl: "https://node.test.local",
  nodeAccessToken: "tok-batch3",
  nodeExpiresAt: Date.now() + 3_600_000,
};

function makeIssue(overrides?: Partial<TeamIssueDetail>): TeamIssueDetail {
  return {
    id: "iss-1",
    space_id: "sp-1",
    identifier: "ENG-42",
    title: "Original title",
    description: "Line 1\nLine 2\nLine 3",
    status_key: "in_progress",
    status_name: "In Progress",
    priority: "high",
    assignee_name: "Alice",
    revision: 4,
    updated_at: "2026-12-12T10:00:00Z",
    comments: [],
    ...overrides,
  };
}

describe("M6 Batch 3: issueDetailModel pure logic", () => {
  test("upstream constants & AWB exclusion (strictly zero svn section)", () => {
    expect(DESCRIPTION_AUTOSAVE_MS).toBe(1500);
    expect(EDITOR_DEBOUNCE_MS).toBe(100);
    expect(TRIGGER_PREVIEW_DEBOUNCE_MS).toBe(350);
    expect(COMMENT_DRAFT_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(MAX_RAIL_TICKS).toBe(80);
    expect(HANDOFF_WINDOW_MS).toBe(10_000);
    expect(QUICK_EMOJI.length).toBe(8);
    expect((ISSUE_SIDEBAR_SECTION_IDS as readonly string[]).includes("svn")).toBe(false);
    expect(ISSUE_SIDEBAR_SECTION_IDS[0]).toBe("properties");
  });

  test("mentions, slash queries, /note detection & paragraphize preserve fenced blocks/lists/tables/quotes", () => {
    const md = `${mentionMarkdown("employee", "emp-1", "Amadeus")} check ${mentionMarkdown("issue", "iss-2", "ENG-2")} with ${mentionMarkdown("skill", "sk-1", "review")}`;
    expect(md).toBe("[@Amadeus](mention://employee/emp-1) check [ENG-2](mention://issue/iss-2) with [/review](slash://skill/sk-1)");
    const parsed = parseMentions(md);
    expect(parsed.length).toBe(2);
    expect(parsed[0]).toEqual({ kind: "employee", id: "emp-1", label: "Amadeus" });
    expect(parsed[1]).toEqual({ kind: "issue", id: "iss-2", label: "ENG-2" });
    expect(displayMentions(md)).toBe("**@Amadeus** check **ENG-2** with `/review`");

    expect(isCommentNote("/note internal remark")).toBe(true);
    expect(isCommentNote("   /NOTE")).toBe(true);
    expect(isCommentNote("not a /note")).toBe(false);

    expect(mentionQueryAt("hello @ama", 10)).toEqual([6, "ama"]);
    expect(mentionQueryAt("foo@bar.com", 11)).toBeNull();
    expect(mentionQueryAt("你好@小助手", 6)).toEqual([2, "小助手"]);

    expect(slashQueryAt("/rev", 4)).toEqual({ from: 0, query: "rev" });
    expect(slashQueryAt("use /not", 8)).toEqual({ from: 4, query: "not" });
    expect(slashQueryAt("http://a/b", 10)).toBeNull();

    const para = paragraphizeCommentText("Line A\nLine B\n```ts\nconst x = 1;\nconst y = 2;\n```\n- item 1\n- item 2\n> q1\n> q2");
    expect(para).toBe("Line A\n\nLine B\n\n```ts\nconst x = 1;\nconst y = 2;\n```\n- item 1\n- item 2\n\n> q1\n> q2");
  });

  test("LCS line diff, RevisionConflict rows & saveIssueTextField 409 silent retry vs real conflict", async () => {
    const diff = computeLineDiff("a\nb\nc", "a\nB\nc\nd");
    expect(diff.map((d) => `${d.kind}:${d.text}`)).toEqual(["eq:a", "del:b", "add:B", "eq:c", "add:d"]);

    const rows = revisionConflictRows("line1\nserverOnly\nline3", "line1\nlocalOnly\nline3");
    expect(rows).toEqual([
      { server: { text: "line1", changed: false }, local: { text: "line1", changed: false } },
      { server: { text: "serverOnly", changed: true }, local: { text: "localOnly", changed: true } },
      { server: { text: "line3", changed: false }, local: { text: "line3", changed: false } },
    ]);

    // Case 1: another field bumped revision -> 409 -> fetches latest (same title) -> retries silently with new expected_revision
    let patchCalls = 0;
    const seenRevs: unknown[] = [];
    const retryRes = await saveIssueTextField(
      makeIssue({ revision: 4, title: "Old" }),
      "title",
      "New",
      "Old",
      {
        patch: async (_id, body) => {
          patchCalls++;
          seenRevs.push(body.expected_revision);
          if (patchCalls === 1) {
            throw Object.assign(new Error("409 conflict"), { status: 409, code: "team_issue_revision_conflict" });
          }
          return makeIssue({ revision: 6, title: "New" });
        },
        fetchLatest: async () => makeIssue({ revision: 5, title: "Old" }),
      },
    );
    expect(retryRes.conflict).toBe(false);
    expect(retryRes.issue.title).toBe("New");
    expect(seenRevs).toEqual([4, 5]);

    // Case 2: target field changed on server -> 409 -> fetches latest (different title) -> conflict: true
    const conflictRes = await saveIssueTextField(
      makeIssue({ revision: 4, title: "Old" }),
      "title",
      "Local Edit",
      "Old",
      {
        patch: async () => {
          throw Object.assign(new Error("409 conflict"), { status: 409, code: "team_issue_revision_conflict" });
        },
        fetchLatest: async () => makeIssue({ revision: 5, title: "Server Edit" }),
      },
    );
    expect(conflictRes.conflict).toBe(true);
    expect(conflictRes.issue.title).toBe("Server Edit");
  });

  test("Timeline handoff coalescing (10s window + details target + NaN guard), system-only repeated run errors, archive guard, minimap & Find", () => {
    const merged = mergeTimelineHandoffs([
      { id: "a1", type: "activity", action: "status_changed", actor_type: "employee", actor_id: "e1", details: { to: "in_review" }, created_at: "2026-12-12T10:00:02Z" },
      { id: "a1-diff", type: "activity", action: "status_changed", actor_type: "employee", actor_id: "e1", details: { to: "done" }, created_at: "2026-12-12T10:00:03Z" },
      { id: "a1-nan", type: "activity", action: "status_changed", actor_type: "employee", actor_id: "e1", details: { to: "in_review" }, created_at: "just now" },
      { id: "a2", type: "activity", action: "workflow_handoff", actor_type: "employee", actor_id: "e1", details: { status: "in_review" }, created_at: "2026-12-12T10:00:05Z" },
      { id: "a3", type: "activity", action: "status_changed", actor_type: "employee", actor_id: "e1", details: { to: "in_review" }, created_at: "2026-12-12T10:01:00Z" },
    ]);
    // Only a1 matches actor + 10s ISO window + matching details.to === h.details.status; a1-diff, a1-nan, a3 stay intact
    expect(merged.map((m) => m.id)).toEqual(["a1-diff", "a1-nan", "a2", "a3"]);

    const errs = mergeRepeatedRunErrors([
      // Normal employee comment mentioning "error" MUST NOT be collapsed
      { id: "emp-normal", type: "comment", author_type: "employee", content: "Fixed the error in build", created_at: "0m" },
      // System run-error root comment with a reply MUST NOT be collapsed
      { id: "replied-root", type: "comment", author_type: "employee", comment_type: "system", thread_root_id: "replied-root", content: "Run failed: timeout", created_at: "1m" },
      { id: "replied-child", type: "comment", author_type: "member", thread_root_id: "replied-root", content: "Checking", created_at: "1m" },
      // Two identical unreplied system run-error root comments collapse to the latest with count 2
      { id: "e1", type: "comment", author_type: "employee", comment_type: "system", thread_root_id: "e1", content: "Run failed: timeout", created_at: "2m" },
      { id: "e2", type: "comment", author_type: "employee", comment_type: "system", thread_root_id: "e2", content: "Run failed: timeout", created_at: "3m" },
    ]);
    expect(errs.entries.map((e) => e.id)).toEqual(["emp-normal", "replied-root", "replied-child", "e2"]);
    expect(errs.repeats.get("e2")).toBe(2);

    expect(canArchiveIssue(makeIssue({ status_key: "in_progress", status_name: "In Progress", archived_at: null }))).toBe(false);
    expect(canArchiveIssue(makeIssue({ status_key: "done", status_name: "Done", status_category: "done", archived_at: null }))).toBe(true);
    expect(canArchiveIssue(makeIssue({ status_key: "in_progress", status_name: "In Progress", archived_at: "2026-12-12T00:00:00Z" }))).toBe(true);

    expect(commentTitle("```ts\ncode\n```\n- **Summary** [link](https://x)")).toBe("Summary link");

    const manyComments: TeamCommentEntry[] = Array.from({ length: 85 }, (_, i) => ({
      id: `c-${i}`,
      issue_id: "iss-1",
      author_name: "Bot",
      author_type: "employee",
      content: `Msg ${i}`,
      parent_id: i % 2 === 1 ? `c-${i - 1}` : null,
      created_at: "now",
    }));
    const mm = buildIssueMinimapItems({
      issueTitle: "Big issue",
      subIssuesDone: 1,
      subIssuesTotal: 3,
      comments: manyComments,
    });
    expect(mm.items.length).toBe(87);
    expect(mm.railIndices.every((idx) => mm.items[idx].kind !== "reply")).toBe(true);

    const hits = findMatchesInIssue(
      makeIssue({
        title: "Alpha needle",
        description: "Body with NEEDLE twice: needle",
        comments: [{ id: "c1", issue_id: "iss-1", author_name: "Bob", author_type: "member", content: "Comment needle", created_at: "now" }],
      }),
      [{ id: "sub-1", space_id: "sp-1", identifier: "ENG-43", title: "Sub needle", status_name: "Open", priority: "low", assignee_name: "Bob", updated_at: "now" }],
      "needle",
    );
    expect(hits.length).toBe(5);
    expect(hits.map((h) => h.section)).toEqual(["title", "description", "description", "subIssue", "comment"]);
  });

  test("account-isolated persistence for sidebar layout, composer prefs, comment drafts & idempotent request_id", async () => {
    const ownerA = "acc-b3-a";
    const ownerB = "acc-b3-b";
    resetIssueDetailPrefs();

    // Sidebar layout: move & hide, verify properties cannot be hidden
    await moveIssueSidebarSection("details", -1, ownerA);
    await toggleIssueSidebarSection("wakeups", false, ownerA);
    await toggleIssueSidebarSection("properties", false, ownerA);
    expect(issueSidebarLayout().hidden).toEqual(["wakeups"]);

    await setTeamComposerPrefs({ sticky: false, runningReply: "after_run", imageLayout: "full" }, ownerA);
    const dk = commentDraftKeys.new("sp-1", "iss-1");
    await setCommentDraft(dk, "Unsent markdown draft", ownerA);
    const req1 = await getOrCreateCommentRequestId(dk, "sig-1", "Unsent markdown draft", ownerA);
    const req1Retry = await getOrCreateCommentRequestId(dk, "sig-1", "Unsent markdown draft", ownerA);
    expect(req1Retry).toBe(req1);

    // Cold reload for account A restores everything including pending idempotent request_id
    resetIssueDetailPrefs();
    expect(issueSidebarLayout().hidden).toEqual([]);
    expect(teamComposerPrefs().sticky).toBe(true);
    expect(getCommentDraft(dk)).toBe("");

    await loadIssueDetailPrefs(ownerA);
    expect(issueSidebarLayout().hidden).toEqual(["wakeups"]);
    expect(issueSidebarLayout().order.indexOf("details")).toBe(ISSUE_SIDEBAR_SECTION_IDS.length - 2);
    expect(teamComposerPrefs()).toEqual({ sticky: false, runningReply: "after_run", imageLayout: "full" });
    expect(getCommentDraft(dk)).toBe("Unsent markdown draft");
    const reqAfterReload = await getOrCreateCommentRequestId(dk, "sig-1", "Unsent markdown draft", ownerA);
    expect(reqAfterReload).toBe(req1);
    await clearCommentRequestId(dk, ownerA);
    const reqNew = await getOrCreateCommentRequestId(dk, "sig-2", "Edited draft", ownerA);
    expect(reqNew).not.toBe(req1);

    // Account B sees clean defaults (account namespace isolation)
    await loadIssueDetailPrefs(ownerB);
    expect(issueSidebarLayout().hidden).toEqual([]);
    expect(teamComposerPrefs().sticky).toBe(true);
    expect(getCommentDraft(dk)).toBe("");

    // Reset layout restores default order & clears hidden
    await loadIssueDetailPrefs(ownerA);
    await resetIssueSidebarLayoutPref(ownerA);
    expect(issueSidebarLayout().hidden).toEqual([]);
    expect(issueSidebarLayout().order).toEqual([...ISSUE_SIDEBAR_SECTION_IDS]);
  });
});

describe("M6 Batch 3: Control Plane wire contracts", () => {
  test("patchTeamIssue, deleteTeamIssue, fetchCommentTriggerPreview, postTeamCommentRich, comment reactions & run employee_id", async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({
        url,
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      });
      if (url.endsWith("/trigger-preview")) {
        return new Response(
          JSON.stringify({
            employees: [{ id: "emp-1", name: "Amadeus", source: "mention", reason: "@mention" }],
            blocked: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/comments") && (init?.method ?? "GET") === "GET") {
        return new Response(
          JSON.stringify({
            comments: [
              {
                id: "c-9",
                issue_id: "iss-1",
                author_name: "Alice",
                author_type: "member",
                content: "Checked",
                reactions: [
                  { emoji: "👍", count: 2, mine: true },
                  { emoji: "🚀", count: 1, mine: false },
                ],
                created_at: "2026-12-12T10:00:00Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/runs")) {
        return new Response(
          JSON.stringify({
            runs: [{ id: "run-7", issue_id: "iss-1", employee_id: "emp-1", employee_name: "Amadeus", status: "dispatched", started_at: "now" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ id: "iss-1", identifier: "ENG-1", title: "T", status_name: "Open", priority: "high", revision: 5 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    try {
      expect(
        buildIssuePatchWireBody({
          title: "Updated",
          description: "Body",
          expected_revision: 4,
          parent_id: null,
          start_date: "2026-12-10",
          due_date: "2026-12-18",
          archived: true,
        }),
      ).toEqual({
        title: "Updated",
        description: "Body",
        expected_revision: 4,
        parent_id: null,
        start_date: "2026-12-10",
        due_date: "2026-12-18",
        archived: true,
      });

      await patchTeamIssue(MOCK_CREDS, "iss-1", { title: "Updated", expected_revision: 4 });
      await deleteTeamIssue(MOCK_CREDS, "iss-1");
      const preview = await fetchCommentTriggerPreview(MOCK_CREDS, "iss-1", {
        content: "[@Amadeus](mention://employee/emp-1) check",
        parent_id: "c-root",
      });
      expect(preview.employees[0]?.id).toBe("emp-1");
      await postTeamCommentRich(MOCK_CREDS, "iss-1", {
        content: "[@Amadeus](mention://employee/emp-1) proceed",
        parent_id: "c-root",
        suppress_employee_ids: ["emp-2"],
        steer_run_ids: ["run-9"],
        request_id: "req-123",
      });
      const detail = await fetchTeamIssueDetail(MOCK_CREDS, "iss-1");
      expect(detail.comments[0]?.reactions).toEqual({ "👍": 2, "🚀": 1 });
      expect(detail.comments[0]?.reacted_emojis).toEqual(["👍"]);
      const runs = await fetchIssueRuns(MOCK_CREDS, "iss-1");
      expect(runs[0]?.employee_id).toBe("emp-1");
      expect(runs[0]?.status).toBe("dispatched");

      expect(calls[0]).toEqual({
        url: "https://cp.test.local/team/v1/issues/iss-1",
        method: "PATCH",
        body: { title: "Updated", expected_revision: 4 },
      });
      expect(calls[1]).toEqual({
        url: "https://cp.test.local/team/v1/issues/iss-1",
        method: "DELETE",
        body: undefined,
      });
      expect(calls[2]).toEqual({
        url: "https://cp.test.local/team/v1/issues/iss-1/comments/trigger-preview",
        method: "POST",
        body: { content: "[@Amadeus](mention://employee/emp-1) check", parent_id: "c-root" },
      });
      expect(calls[3]).toEqual({
        url: "https://cp.test.local/team/v1/issues/iss-1/comments",
        method: "POST",
        body: {
          content: "[@Amadeus](mention://employee/emp-1) proceed",
          parent_id: "c-root",
          suppress_employee_ids: ["emp-2"],
          steer_run_ids: ["run-9"],
          request_id: "req-123",
        },
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe("M6 Batch 3: Headless UI Harness", () => {
  test("Find bar, Sidebar Customizer (quickActions+details), 409 Conflict, terminal Archive guard, Comment reactions, Structured Mention Reply & Steer", async () => {
    const app = await open("./fixtures/teamIssueDetailHarness.tsx", {
      width: 960,
      height: 820,
      platform: "macos",
    });

    await app.waitFor("id:team-issue-detail");
    await app.waitFor("id:team-issue-working-chip");
    await app.waitFor("id:team-issue-parent-section");
    await app.waitFor("id:team-issue-minimap");
    await app.waitFor("id:team-issue-quickactions-section");

    // 1) In-page Find bar
    await app.press("id:team-issue-find-btn");
    await app.waitFor("id:team-issue-find-bar");
    await app.type("id:team-issue-find-input", "needle");
    await app.waitFor("id:team-issue-find-hit-preview");
    await app.press("id:team-issue-find-close");
    await app.waitUntil(() => !app.shows("id:team-issue-find-bar"), { timeout: 2000 });

    // 2) Sidebar Customize popover hides both quickActions and details, verifies no svn
    await app.press("id:team-issue-sidebar-customize-btn");
    await app.waitFor("id:team-issue-sidebar-customize-popover");
    expect(app.shows("id:team-sidebar-sec-toggle-svn")).toBe(false);
    await app.press("id:team-sidebar-sec-toggle-quickActions");
    await app.waitUntil(() => !app.shows("id:team-issue-quickactions-section"), { timeout: 2000 });
    await app.press("id:team-sidebar-sec-toggle-details");
    await app.waitUntil(() => !app.shows("id:team-issue-details-section"), { timeout: 2000 });
    await app.press("id:team-sidebar-sec-reset");
    await app.waitFor("id:team-issue-quickactions-section");
    await app.waitFor("id:team-issue-details-section");
    await app.press("id:team-issue-sidebar-customize-btn");

    // 3) Optimistic concurrency RevisionConflictCompare on title
    await app.press("id:team-issue-title-display");
    await app.waitFor("id:team-issue-title-input");
    await app.type("id:team-issue-title-input", " Local");
    await app.press("id:h-simulate-server-title-bump");
    await app.press("id:team-issue-title-save-btn");
    await app.waitFor("id:team-revision-conflict-title");
    await app.press("id:team-revision-keep-local-title");
    await app.waitUntil(() => !app.shows("id:team-revision-conflict-title"), { timeout: 2000 });

    // 4) Terminal-state Archive guard: disabled while In Progress, enabled once Done
    await app.press("id:team-issue-more-btn");
    await app.waitFor("id:team-issue-more-menu");
    let blockedErr = "";
    try {
      await app.press("id:team-issue-archive-btn");
    } catch (e) {
      blockedErr = String(e);
    }
    expect(blockedErr).toContain("disabled");
    expect(app.shows("id:team-issue-archived-banner")).toBe(false);
    await app.press("id:team-issue-more-btn"); // close menu
    await app.press("id:h-mark-done");
    await app.press("id:team-issue-more-btn");
    await app.waitFor("id:team-issue-more-menu");
    await app.press("id:team-issue-archive-btn");
    await app.waitFor("id:team-issue-archived-banner");
    await app.press("id:team-issue-unarchive-btn");
    await app.waitUntil(() => !app.shows("id:team-issue-archived-banner"), { timeout: 2000 });

    // 5) Comment reaction toggle updates issuesById count (0 -> 1 -> 0)
    await app.press("id:team-comment-react-c-h1-👍");
    await app.waitFor("👍 1", { timeout: 2000 });
    await app.press("id:team-comment-react-c-h1-👍");
    await app.waitUntil(() => !app.shows("👍 1"), { timeout: 2000 });

    // 6) Threaded Reply + Structured Mention + Trigger Preview + 3-Way Steer bar + Submit
    await app.press("id:team-comment-reply-c-h1");
    await app.waitFor("id:team-comment-reply-banner");
    await app.press("id:team-mention-chip-0");
    await app.waitFor("id:team-comment-trigger-preview", { timeout: 3000 });
    await app.waitFor("id:team-comment-steer-bar", { timeout: 2000 });
    await app.press("id:team-steer-mode-after_run");
    await app.press("id:team-comment-submit-btn");
    await app.waitFor("id:team-comment-thread-c-h1", { timeout: 2000 });

    // 7) /note hint suppresses trigger preview & Sticky toggle switches inline/footer
    await app.press("id:team-slash-note-btn");
    await app.waitFor("id:team-comment-note-hint");
    await app.waitFor("id:team-comment-sticky-footer");
    await app.press("id:team-comment-sticky-toggle");
    await app.waitUntil(() => !app.shows("id:team-comment-sticky-footer"), { timeout: 2000 });
  });
});
