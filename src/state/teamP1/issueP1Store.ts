import { signal } from "nsh";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import {
  buildBlockedOnPatchBody,
  createSavedIssueView,
  deleteSavedIssueView,
  fetchIssueDeliverables,
  fetchIssueDuplicates,
  fetchIssueTimeline,
  fetchSavedIssueViews,
  markIssueDuplicate,
  patchIssueBlockedOn,
  resolveCommentThread,
  searchIssueTimeline,
  toggleCommentReaction,
  updateSavedIssueView,
  type IssueDeliverableFile,
  type IssueTimelineEntry,
  type SavedIssueViewRecord,
} from "../../transport/teamP1Client";
import type { AwbSessionCredentials, ConnectionMode } from "../../transport/types";

export const issueTimelineByIssue = signal<Record<string, IssueTimelineEntry[]>>({});
export const issueDeliverablesByIssue = signal<Record<string, IssueDeliverableFile[]>>({});
export const issueDuplicatesByIssue = signal<
  Record<
    string,
    {
      duplicate_of: { id: string; identifier: string; title: string } | null;
      duplicates: Array<{ id: string; identifier: string; title: string }>;
    }
  >
>({});
export const savedIssueViews = signal<SavedIssueViewRecord[]>([]);
export const ganttZoomLevel = signal<"day" | "week" | "month">("week");

// Item 11 Signals

export function resetIssueP1State(): void {
  issueTimelineByIssue.set({});
  issueDeliverablesByIssue.set({});
  issueDuplicatesByIssue.set({});
  savedIssueViews.set([]);
  ganttZoomLevel.set("week");
}

export function seedDemoIssueP1State(): void {
  savedIssueViews.set([]);
  ganttZoomLevel.set("week");
}

// Actions — Item 10
// ---------------------------------------------------------------------------

export async function loadIssueP1DetailsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo") {
    if (!issueTimelineByIssue()[issueId]) {
      issueTimelineByIssue.set({
        ...issueTimelineByIssue(),
        [issueId]: [
          {
            type: "activity",
            id: `act-${issueId}-1`,
            actor_type: "member",
            actor_id: "user-1",
            action: "created",
            created_at: "2h ago",
          },
          {
            type: "activity",
            id: `act-${issueId}-2`,
            actor_type: "employee",
            actor_id: "emp-1",
            action: "workflow_handoff",
            details: { to_status: "in_progress" },
            created_at: "1h ago",
          },
          {
            type: "comment",
            id: `cmt-tl-${issueId}-1`,
            author_type: "employee",
            author_id: "emp-1",
            content: "Completed wire-contract verification and attached updated deliverable bundle.",
            reactions: [{ emoji: "👍", count: 2, reacted: true }],
            created_at: "25m ago",
          },
        ],
      });
    }
    if (!issueDeliverablesByIssue()[issueId]) {
      issueDeliverablesByIssue.set({
        ...issueDeliverablesByIssue(),
        [issueId]: [
          {
            key: "parity-report.md",
            latest: {
              id: `att-${issueId}-1`,
              filename: "parity-report.md",
              content_type: "text/markdown",
              size_bytes: 5420,
              created_at: "25m ago",
            },
            versions: [{ id: "v1" }, { id: "v2" }],
            has_thumbnail: false,
          },
        ],
      });
    }
    if (!issueDuplicatesByIssue()[issueId]) {
      issueDuplicatesByIssue.set({
        ...issueDuplicatesByIssue(),
        [issueId]: { duplicate_of: null, duplicates: [] },
      });
    }
    return;
  }
  if (!creds) return;
  const [timelineRes, deliverables, duplicates] = await Promise.all([
    fetchIssueTimeline(creds, issueId, undefined, refreshToken).catch(() => ({ entries: [], next_cursor: null })),
    fetchIssueDeliverables(creds, issueId, refreshToken).catch(() => []),
    fetchIssueDuplicates(creds, issueId, refreshToken).catch(() => ({ duplicate_of: null, duplicates: [] })),
  ]);
  issueTimelineByIssue.set({ ...issueTimelineByIssue(), [issueId]: timelineRes.entries });
  issueDeliverablesByIssue.set({ ...issueDeliverablesByIssue(), [issueId]: deliverables });
  issueDuplicatesByIssue.set({ ...issueDuplicatesByIssue(), [issueId]: duplicates });
}

export async function searchIssueTimelineAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  query: string,
  refreshToken?: RefreshTokenFn,
): Promise<Array<{ id: string; content: string }>> {
  const clean = query.trim();
  if (!clean) return [];
  if (mode === "demo") {
    return (issueTimelineByIssue()[issueId] ?? [])
      .filter((e) => (e.content ?? e.action ?? "").toLowerCase().includes(clean.toLowerCase()))
      .map((e) => ({ id: e.id, content: e.content ?? e.action ?? "" }));
  }
  if (!creds) return [];
  return searchIssueTimeline(creds, issueId, clean, refreshToken);
}

export async function resolveOrReactTimelineComment(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  commentId: string,
  action: { kind: "resolve"; reopen: boolean } | { kind: "react"; emoji: string; remove: boolean },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    if (action.kind === "resolve") {
      await resolveCommentThread(creds, commentId, action.reopen, refreshToken);
    } else {
      await toggleCommentReaction(creds, commentId, action.emoji, action.remove, refreshToken);
    }
  }
  const current = issueTimelineByIssue()[issueId] ?? [];
  issueTimelineByIssue.set({
    ...issueTimelineByIssue(),
    [issueId]: current.map((e) => {
      if (e.id !== commentId) return e;
      if (action.kind === "resolve") {
        return { ...e, resolved_at: action.reopen ? null : new Date().toISOString() };
      }
      const list = [...(e.reactions ?? [])];
      const hit = list.find((r) => r.emoji === action.emoji);
      if (hit) {
        hit.count = Math.max(0, hit.count + (action.remove ? -1 : 1));
        hit.reacted = !action.remove;
      } else if (!action.remove) {
        list.push({ emoji: action.emoji, count: 1, reacted: true });
      }
      return { ...e, reactions: list.filter((r) => r.count > 0) };
    }),
  });
}

export async function setIssueBlockedOnAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  input: Parameters<typeof buildBlockedOnPatchBody>[0],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const body = buildBlockedOnPatchBody(input);
  if (mode === "real" && creds) {
    await patchIssueBlockedOn(creds, issueId, body, refreshToken);
  }
}

export async function markIssueDuplicateAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  issueId: string,
  targetId: string | null,
  expectedRevision: number,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await markIssueDuplicate(creds, issueId, targetId, expectedRevision, refreshToken);
  }
  const cur = issueDuplicatesByIssue()[issueId] ?? { duplicate_of: null, duplicates: [] };
  issueDuplicatesByIssue.set({
    ...issueDuplicatesByIssue(),
    [issueId]: {
      ...cur,
      duplicate_of: targetId ? { id: targetId, identifier: targetId, title: `Duplicate of ${targetId}` } : null,
    },
  });
}

export async function loadSavedViewsAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const views = await fetchSavedIssueViews(creds, spaceId, refreshToken).catch(() => []);
  savedIssueViews.set(views);
}

export async function createSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  spaceId: string,
  name: string,
  shared: boolean,
  config: Record<string, unknown>,
  refreshToken?: RefreshTokenFn,
): Promise<SavedIssueViewRecord | null> {
  const clean = name.trim().slice(0, 80);
  if (!clean) return null;
  if (mode === "real" && creds) {
    const created = await createSavedIssueView(creds, spaceId, { name: clean, shared, config }, refreshToken);
    savedIssueViews.set([...savedIssueViews(), created]);
    return created;
  }
  const created: SavedIssueViewRecord = {
    id: `sv-${Date.now()}`,
    space_id: spaceId,
    name: clean,
    shared,
    config,
    position: savedIssueViews().length,
    revision: 1,
  };
  savedIssueViews.set([...savedIssueViews(), created]);
  return created;
}

export async function updateSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  view: SavedIssueViewRecord,
  patch: { name?: string; shared?: boolean; config?: Record<string, unknown> },
  refreshToken?: RefreshTokenFn,
): Promise<SavedIssueViewRecord> {
  if (mode === "real" && creds) {
    const updated = await updateSavedIssueView(
      creds,
      view.id,
      { ...patch, expected_revision: view.revision },
      refreshToken,
    );
    savedIssueViews.set(savedIssueViews().map((v) => (v.id === view.id ? updated : v)));
    return updated;
  }
  const next: SavedIssueViewRecord = {
    ...view,
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.shared !== undefined ? { shared: patch.shared } : {}),
    ...(patch.config !== undefined ? { config: patch.config } : {}),
    revision: view.revision + 1,
  };
  savedIssueViews.set(savedIssueViews().map((v) => (v.id === view.id ? next : v)));
  return next;
}

export async function renameSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  view: SavedIssueViewRecord,
  newName: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  const clean = newName.trim().slice(0, 80);
  if (!clean) return;
  await updateSavedViewAction(mode, creds, view, { name: clean }, refreshToken);
}

export async function deleteSavedViewAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  viewId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteSavedIssueView(creds, viewId, refreshToken);
  }
  savedIssueViews.set(savedIssueViews().filter((v) => v.id !== viewId));
}

// ---------------------------------------------------------------------------
