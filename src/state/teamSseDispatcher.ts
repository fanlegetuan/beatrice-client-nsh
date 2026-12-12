/**
 * Coalesced Team SSE Event Dispatcher aligned with Beatrice `query/realtime.ts`,
 * `query/pageRealtime.ts`, `query/runMessages.ts`, and `query/chatSync.ts`.
 *
 * Guarantees:
 * - `run:message` NEVER triggers HTTP refetches; messages are seq-merged into `activeRunTranscript`
 *   in 100ms coalesced batches when the active transcript matches `run_id`.
 * - `chat:engine_event` NEVER refetches inbox or full team domain; throttled to active chat only.
 * - `space_id` multi-space routing prevents non-active space events from refetching active space state.
 * - Coalescing buckets UNION dirty refresh flags & targets across consecutive events in the same window
 *   (100ms entity debounce / 1000ms state fixed-window coalescing) — never overwriting/dropping earlier events.
 * - Guest spaces (`isActiveSpaceGuest()`) only refresh spaces + Guest Portal on `reset` / `project_access:changed`.
 */
import type { TeamEventFrame } from "../transport/teamClient";
import type { TeamRunMessageEntry } from "../transport/teamP2Client";

export const SSE_ENTITY_DEBOUNCE_MS = 100;
export const SSE_STATE_COALESCE_MS = 1000;
export const SSE_RUN_MSG_FLUSH_MS = 100;

/** Merges incoming live run messages into an ordered list deduplicated by `seq`. */
export function mergeRunMessagesBySeq(
  existing: readonly TeamRunMessageEntry[],
  incoming: readonly TeamRunMessageEntry[],
): TeamRunMessageEntry[] {
  if (!incoming.length) return [...existing];
  const bySeq = new Map<number, TeamRunMessageEntry>();
  for (const m of existing) {
    if (typeof m.seq === "number") bySeq.set(m.seq, m);
  }
  let changed = false;
  for (const m of incoming) {
    if (typeof m.seq !== "number") continue;
    if (!bySeq.has(m.seq)) {
      bySeq.set(m.seq, m);
      changed = true;
    }
  }
  if (!changed) return [...existing];
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export interface TeamSseDispatcherDeps {
  getActiveSpaceId: () => string;
  getActiveIssueId: () => string;
  getActiveChatId: () => string;
  getActiveRunId: () => string | null;
  isActiveSpaceGuest?: () => boolean;
  appendRunMessages: (runId: string, batch: readonly TeamRunMessageEntry[]) => void;
  setSseConnectionState: (state: "open" | "closed") => void;
  onSessionRevoked: () => void;
  refreshQuotaAndSubscriptions: () => void;
  refreshPersonalUsage: () => void;
  refreshNodeUsage: () => void;
  refreshFeedbackUpdates: () => void;
  refreshModelCatalog: () => void;
  refreshSpaces: () => void;
  refreshCatalog: (spaceId: string) => void;
  refreshInbox: (spaceId: string) => void;
  refreshInboxUnreadSummary: () => void;
  refreshChatUnreadSummary: () => void;
  refreshTeamDomain: (spaceId: string) => void;
  refreshSpaceSettings: (spaceId: string) => void;
  refreshSavedViews: (spaceId: string) => void;
  refreshUsageOverview: (spaceId: string) => void;
  refreshTemplates: (spaceId: string) => void;
  refreshShareLinks: (spaceId: string) => void;
  refreshIssueDetail: (issueId: string) => void;
  refreshIssueRuns: (issueId: string) => void;
  refreshChat: (spaceId: string, chatId: string, includeP2: boolean) => void;
  refreshProjectResourceFiles: (resourceId: string) => void;
  refreshEmployeeRevisions: (employeeId: string) => void;
  refreshGuestPortal: (spaceId: string) => void;
  entityDebounceMs?: number;
  stateCoalesceMs?: number;
  runMsgFlushMs?: number;
}

export interface TeamSseDispatcher {
  handle: (frame: TeamEventFrame) => void;
  flushNow: () => void;
  dispose: () => void;
}

/** Accumulated dirty flags & targeted entity IDs inside a coalescing bucket (never overwrites). */
interface CoalesceBucket {
  spaceId: string;
  quota: boolean;
  personalUsage: boolean;
  nodeUsage: boolean;
  feedback: boolean;
  modelCatalog: boolean;
  spaces: boolean;
  catalog: boolean;
  inbox: boolean;
  inboxUnread: boolean;
  chatUnread: boolean;
  teamDomain: boolean;
  spaceSettings: boolean;
  savedViews: boolean;
  usageOverview: boolean;
  templates: boolean;
  shareLinks: boolean;
  guestPortal: boolean;
  /** Refresh active issue detail if currently open (matched by ID or wildcard "*"). */
  issueDetailTargets: Set<string>;
  /** Refresh active issue runs if currently open (matched by ID or wildcard "*"). */
  issueRunTargets: Set<string>;
  /** chatId -> includeP2 (true wins over false when coalesced). */
  chatTargets: Map<string, boolean>;
  projectResourceFiles: Set<string>;
  employeeRevisions: Set<string>;
}

function createEmptyBucket(spaceId: string): CoalesceBucket {
  return {
    spaceId,
    quota: false,
    personalUsage: false,
    nodeUsage: false,
    feedback: false,
    modelCatalog: false,
    spaces: false,
    catalog: false,
    inbox: false,
    inboxUnread: false,
    chatUnread: false,
    teamDomain: false,
    spaceSettings: false,
    savedViews: false,
    usageOverview: false,
    templates: false,
    shareLinks: false,
    guestPortal: false,
    issueDetailTargets: new Set(),
    issueRunTargets: new Set(),
    chatTargets: new Map(),
    projectResourceFiles: new Set(),
    employeeRevisions: new Set(),
  };
}

function extractPayload(frame: TeamEventFrame): Record<string, unknown> {
  if ("payload" in frame && frame.payload && typeof frame.payload === "object") {
    return frame.payload as Record<string, unknown>;
  }
  return {};
}

function extractEventSpaceId(frame: TeamEventFrame, payload: Record<string, unknown>): string | null {
  if ("space_id" in frame && typeof frame.space_id === "string" && frame.space_id) {
    return frame.space_id;
  }
  if (typeof payload.space_id === "string" && payload.space_id) {
    return payload.space_id;
  }
  return null;
}

function extractIssueId(payload: Record<string, unknown>): string {
  if (typeof payload.issue_id === "string" && payload.issue_id) return payload.issue_id;
  const issue = payload.issue as { id?: unknown } | undefined;
  if (issue && typeof issue.id === "string" && issue.id) return issue.id;
  return "";
}

export function createTeamSseDispatcher(deps: TeamSseDispatcherDeps): TeamSseDispatcher {
  const entityMs = deps.entityDebounceMs ?? SSE_ENTITY_DEBOUNCE_MS;
  const stateMs = deps.stateCoalesceMs ?? SSE_STATE_COALESCE_MS;
  const runMsgMs = deps.runMsgFlushMs ?? SSE_RUN_MSG_FLUSH_MS;

  let disposed = false;
  const pendingBuckets = new Map<string, CoalesceBucket>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  // Buffered live run:message batches keyed by runId
  const runMsgBuffers = new Map<string, TeamRunMessageEntry[]>();
  let runMsgTimer: ReturnType<typeof setTimeout> | null = null;

  const isGuestSpace = (): boolean => Boolean(deps.isActiveSpaceGuest?.());

  const flushRunMessages = () => {
    runMsgTimer = null;
    if (disposed) return;
    const activeRun = deps.getActiveRunId();
    for (const [runId, batch] of [...runMsgBuffers.entries()]) {
      runMsgBuffers.delete(runId);
      if (activeRun && activeRun === runId && batch.length > 0) {
        deps.appendRunMessages(runId, batch);
      }
    }
  };

  const executeBucket = (b: CoalesceBucket) => {
    if (b.quota) deps.refreshQuotaAndSubscriptions();
    if (b.personalUsage) deps.refreshPersonalUsage();
    if (b.nodeUsage) deps.refreshNodeUsage();
    if (b.feedback) deps.refreshFeedbackUpdates();
    if (b.modelCatalog) deps.refreshModelCatalog();
    if (b.spaces) deps.refreshSpaces();
    if (b.inboxUnread) deps.refreshInboxUnreadSummary();
    if (b.chatUnread) deps.refreshChatUnreadSummary();

    const sp = b.spaceId || deps.getActiveSpaceId();
    if (b.templates) deps.refreshTemplates(sp);
    if (sp) {
      if (b.guestPortal) deps.refreshGuestPortal(sp);
      if (!isGuestSpace()) {
        if (b.catalog) deps.refreshCatalog(sp);
        if (b.inbox) deps.refreshInbox(sp);
        if (b.teamDomain) deps.refreshTeamDomain(sp);
        if (b.spaceSettings) deps.refreshSpaceSettings(sp);
        if (b.savedViews) deps.refreshSavedViews(sp);
        if (b.usageOverview) deps.refreshUsageOverview(sp);
        if (b.shareLinks) deps.refreshShareLinks(sp);
      }
    }

    const openIssueId = deps.getActiveIssueId();
    if (openIssueId && !isGuestSpace()) {
      if (b.issueDetailTargets.has("*") || b.issueDetailTargets.has(openIssueId)) {
        deps.refreshIssueDetail(openIssueId);
      }
      if (b.issueRunTargets.has("*") || b.issueRunTargets.has(openIssueId)) {
        deps.refreshIssueRuns(openIssueId);
      }
    }

    if (sp && !isGuestSpace()) {
      const activeChat = deps.getActiveChatId();
      for (const [cid, includeP2] of b.chatTargets.entries()) {
        if (!cid) continue;
        // chat:engine_event (includeP2=false) only refreshes if still viewing that chat
        if (!includeP2 && activeChat && cid !== activeChat) continue;
        deps.refreshChat(sp, cid, includeP2);
      }
    }

    for (const resId of b.projectResourceFiles) {
      deps.refreshProjectResourceFiles(resId);
    }
    for (const empId of b.employeeRevisions) {
      deps.refreshEmployeeRevisions(empId);
    }
  };

  /**
   * Merges dirty flags into a coalescing bucket without overwriting earlier events in the same window.
   * `fixedWindow = true` preserves the first-event timer (1s coalescing for high-churn state events).
   */
  const scheduleBucket = (
    key: string,
    spaceId: string,
    delayMs: number,
    mutate: (bucket: CoalesceBucket) => void,
    fixedWindow = false,
  ) => {
    if (disposed) return;
    let bucket = pendingBuckets.get(key);
    if (!bucket) {
      bucket = createEmptyBucket(spaceId);
      pendingBuckets.set(key, bucket);
    } else if (spaceId && !bucket.spaceId) {
      bucket.spaceId = spaceId;
    }
    mutate(bucket);

    const existing = timers.get(key);
    if (existing) {
      if (fixedWindow) return;
      clearTimeout(existing);
    }
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        const ready = pendingBuckets.get(key);
        pendingBuckets.delete(key);
        if (!disposed && ready) executeBucket(ready);
      }, delayMs),
    );
  };

  const cancelAllPending = () => {
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
    pendingBuckets.clear();
    if (runMsgTimer) {
      clearTimeout(runMsgTimer);
      runMsgTimer = null;
    }
    runMsgBuffers.clear();
  };

  const runFullSpaceReset = (spaceId: string) => {
    deps.refreshSpaces();
    deps.refreshQuotaAndSubscriptions();
    deps.refreshFeedbackUpdates();
    deps.refreshInboxUnreadSummary();
    deps.refreshChatUnreadSummary();
    if (!spaceId) return;
    if (isGuestSpace()) {
      deps.refreshGuestPortal(spaceId);
      return;
    }
    deps.refreshCatalog(spaceId);
    deps.refreshInbox(spaceId);
    deps.refreshTeamDomain(spaceId);
    deps.refreshSpaceSettings(spaceId);
    deps.refreshSavedViews(spaceId);
    deps.refreshUsageOverview(spaceId);
    deps.refreshTemplates(spaceId);
    deps.refreshShareLinks(spaceId);
    const openId = deps.getActiveIssueId();
    if (openId) {
      deps.refreshIssueDetail(openId);
      deps.refreshIssueRuns(openId);
    }
    const cid = deps.getActiveChatId();
    if (cid) {
      deps.refreshChat(spaceId, cid, true);
    }
  };

  return {
    handle(frame: TeamEventFrame) {
      if (disposed) return;
      const type = frame.type;
      const payload = extractPayload(frame);

      // 1. Connection & Auth lifecycle
      if (type === "connection") {
        const st = "state" in frame && frame.state === "open" ? "open" : "closed";
        deps.setSseConnectionState(st);
        return;
      }
      if (type === "session:revoked") {
        deps.onSessionRevoked();
        return;
      }

      // 2. High-frequency live run transcript messages — ZERO HTTP refetches!
      if (type === "run:message") {
        const runId = typeof payload.run_id === "string" ? payload.run_id : "";
        const seq = typeof payload.seq === "number" ? payload.seq : -1;
        if (!runId || seq < 0) return;
        const activeRun = deps.getActiveRunId();
        if (!activeRun || activeRun !== runId) return;
        const entry: TeamRunMessageEntry = {
          run_id: runId,
          seq,
          type: String(payload.type ?? "assistant"),
          tool: typeof payload.tool === "string" ? payload.tool : null,
          call_id: typeof payload.call_id === "string" ? payload.call_id : null,
          content: typeof payload.content === "string" ? payload.content : null,
          input: payload.input ?? null,
          output: typeof payload.output === "string" ? payload.output : null,
          created_at: typeof payload.created_at === "string" ? payload.created_at : undefined,
          output_truncated: typeof payload.output_truncated === "boolean" ? payload.output_truncated : undefined,
        };
        const list = runMsgBuffers.get(runId) ?? [];
        list.push(entry);
        runMsgBuffers.set(runId, list);
        if (!runMsgTimer) {
          runMsgTimer = setTimeout(flushRunMessages, runMsgMs);
        }
        return;
      }

      // 3. Reconnect reset — full recovery (guest-safe)
      if (type === "reset") {
        cancelAllPending();
        runFullSpaceReset(deps.getActiveSpaceId());
        return;
      }

      // 4. Global account/node events (independent of space_id)
      if (type === "personal_quota:changed") {
        scheduleBucket("global:quota", "", entityMs, (b) => {
          b.quota = true;
        });
        return;
      }
      if (type === "personal_usage:changed") {
        scheduleBucket(
          "global:personal-usage",
          "",
          stateMs,
          (b) => {
            b.personalUsage = true;
          },
          true,
        );
        return;
      }
      if (type === "node_usage:changed") {
        scheduleBucket(
          "global:node-usage",
          "",
          stateMs,
          (b) => {
            b.nodeUsage = true;
          },
          true,
        );
        return;
      }
      if (type === "feedback_updates:changed") {
        scheduleBucket("global:feedback", "", entityMs, (b) => {
          b.feedback = true;
        });
        return;
      }
      if (type === "model_catalog:changed") {
        scheduleBucket("global:models", "", entityMs, (b) => {
          b.modelCatalog = true;
        });
        return;
      }
      if (type.startsWith("template:")) {
        scheduleBucket("global:templates", deps.getActiveSpaceId(), entityMs, (b) => {
          b.templates = true;
        });
        return;
      }

      const activeSp = deps.getActiveSpaceId();
      const eventSp = extractEventSpaceId(frame, payload);

      // 5. Multi-space routing: non-active space events only refresh cross-space badges/spaces
      if (eventSp && activeSp && eventSp !== activeSp) {
        if (type.startsWith("inbox:")) {
          scheduleBucket("xsp:inbox-summary", "", entityMs, (b) => {
            b.inboxUnread = true;
          });
        } else if (type.startsWith("chat:")) {
          scheduleBucket("xsp:chat-summary", "", entityMs, (b) => {
            b.chatUnread = true;
          });
        } else if (type.startsWith("space:") || type.startsWith("member:") || type.startsWith("guest:")) {
          scheduleBucket("xsp:spaces", "", entityMs, (b) => {
            b.spaces = true;
          });
        }
        return;
      }

      const sp = eventSp || activeSp;
      if (!sp) {
        if (type.startsWith("space:") || type.startsWith("member:") || type.startsWith("guest:")) {
          scheduleBucket("xsp:spaces", "", entityMs, (b) => {
            b.spaces = true;
          });
        }
        return;
      }

      // 6. Isolated targeted events (zero unrelated refetches)
      if (type === "project_files:changed") {
        const resId = typeof payload.resource_id === "string" ? payload.resource_id : "";
        if (resId) {
          scheduleBucket(`pfiles:${resId}`, sp, entityMs, (b) => {
            b.projectResourceFiles.add(resId);
          });
        }
        return;
      }

      if (type === "employee_revision:created") {
        const rev = payload.revision as { employee_id?: unknown } | undefined;
        const empId =
          (typeof rev?.employee_id === "string" && rev.employee_id) ||
          (typeof payload.employee_id === "string" ? payload.employee_id : "");
        if (empId) {
          scheduleBucket(`emp-rev:${empId}`, sp, entityMs, (b) => {
            b.employeeRevisions.add(empId);
          });
        }
        return;
      }

      // 7. Streaming chat engine event — throttled active chat only, NEVER refetches inbox/domain
      if (type === "chat:engine_event") {
        const chatId = typeof payload.chat_id === "string" ? payload.chat_id : "";
        const activeChat = deps.getActiveChatId();
        if (chatId && activeChat && chatId === activeChat) {
          scheduleBucket(
            `chat-engine:${chatId}`,
            sp,
            stateMs,
            (b) => {
              if (!b.chatTargets.has(chatId)) {
                b.chatTargets.set(chatId, false);
              }
            },
            true,
          );
        }
        return;
      }

      // 8. Display name/avatar snapshot invalidation (1s coalesced)
      if (type === "display:changed") {
        scheduleBucket(
          `display:${sp}`,
          sp,
          stateMs,
          (b) => {
            b.catalog = true;
            b.spaces = true;
            b.teamDomain = true;
            b.issueDetailTargets.add("*");
          },
          true,
        );
        return;
      }

      // 9. Permission / project access boundary reset (guest-safe)
      if (type === "project_access:changed") {
        cancelAllPending();
        deps.refreshSpaces();
        if (isGuestSpace()) {
          deps.refreshGuestPortal(sp);
          return;
        }
        deps.refreshInbox(sp);
        deps.refreshTeamDomain(sp);
        const openId = deps.getActiveIssueId();
        if (openId) deps.refreshIssueDetail(openId);
        return;
      }

      // 10. Space, member & guest membership events
      if (type.startsWith("space:") || type.startsWith("member:") || type.startsWith("guest:")) {
        scheduleBucket(`space-meta:${sp}`, sp, entityMs, (b) => {
          b.spaces = true;
          b.spaceSettings = true;
          b.inboxUnread = true;
          b.chatUnread = true;
          if (type.startsWith("member:")) b.catalog = true;
          if (type === "member:added" || type.startsWith("space:")) b.shareLinks = true;
          if (type.startsWith("guest:")) b.guestPortal = true;
          if (type === "space:updated") b.teamDomain = true;
        });
        return;
      }

      // 11. Space configuration entities (workflow, status, label, property, quick_action)
      if (
        type.startsWith("workflow:") ||
        type.startsWith("status:") ||
        type.startsWith("label:") ||
        type.startsWith("issue_labels:") ||
        type.startsWith("property:") ||
        type.startsWith("quick_action:")
      ) {
        scheduleBucket(`space-cfg:${sp}`, sp, entityMs, (b) => {
          b.spaceSettings = true;
          if (type.startsWith("label:") || type.startsWith("issue_labels:") || type.startsWith("workflow:") || type.startsWith("status:")) {
            b.teamDomain = true;
          }
          if (type.startsWith("label:") || type.startsWith("issue_labels:") || type.startsWith("property:")) {
            b.issueDetailTargets.add("*");
          }
        });
        return;
      }

      // 12. Pins & Saved Views
      if (type.startsWith("pin:") || type.startsWith("issue_view:")) {
        scheduleBucket(`views-pins:${sp}`, sp, entityMs, (b) => {
          b.savedViews = true;
          b.teamDomain = true;
        });
        return;
      }

      // 13. Inbox notifications
      if (type.startsWith("inbox:")) {
        scheduleBucket(`inbox:${sp}`, sp, entityMs, (b) => {
          b.inbox = true;
          b.inboxUnread = true;
        });
        return;
      }

      // 14. Chat lifecycle events (non-engine_event)
      if (type.startsWith("chat:")) {
        const chatId = typeof payload.chat_id === "string" ? payload.chat_id : deps.getActiveChatId();
        scheduleBucket(`chat:${sp}:${chatId}`, sp, entityMs, (b) => {
          if (chatId) b.chatTargets.set(chatId, true);
          b.chatUnread = true;
          if (type === "chat:session_created" || type === "chat:session_updated" || type === "chat:session_deleted") {
            b.teamDomain = true;
          }
        });
        return;
      }

      // 15. High-churn employee & run state transitions — 1000ms coalescing (union dirty flags!)
      if (type.startsWith("employee:") || type.startsWith("run:")) {
        const isTerminalRun = type === "run:completed" || type === "run:failed" || type === "run:cancelled";
        const issueId = extractIssueId(payload);
        const chatId = typeof payload.chat_id === "string" ? payload.chat_id : "";
        scheduleBucket(
          `state:${sp}`,
          sp,
          stateMs,
          (b) => {
            b.teamDomain = true;
            b.issueRunTargets.add(issueId || "*");
            if (isTerminalRun || type === "run:context") {
              b.issueDetailTargets.add(issueId || "*");
            }
            if (chatId && chatId === deps.getActiveChatId()) {
              b.chatTargets.set(chatId, true);
            }
            if (isTerminalRun) {
              b.usageOverview = true;
            }
          },
          true,
        );
        return;
      }

      // 16. Issue detail & social/activity events (union dirty flags!)
      if (
        type.startsWith("issue:") ||
        type.startsWith("comment:") ||
        type.startsWith("reaction:") ||
        type === "activity:created" ||
        type === "supplement:updated" ||
        type.startsWith("subscriber:") ||
        type.startsWith("issue_unread:") ||
        type.startsWith("wakeup:") ||
        type.startsWith("pull_request:")
      ) {
        const targetIssueId = extractIssueId(payload);
        scheduleBucket(`issue-domain:${sp}`, sp, entityMs, (b) => {
          if (type.startsWith("issue:") || type.startsWith("pull_request:") || type.startsWith("issue_unread:")) {
            b.teamDomain = true;
          }
          if (type.startsWith("issue:") || type.startsWith("comment:") || type.startsWith("issue_unread:")) {
            b.inbox = true;
          }
          b.issueDetailTargets.add(targetIssueId || "*");
        });
        return;
      }

      // 17. Domain collections (goals, projects, project_resource, autopilots, squads, skills)
      if (
        type.startsWith("goal:") ||
        type.startsWith("goal_") ||
        type.startsWith("project:") ||
        type.startsWith("project_") ||
        type.startsWith("autopilot:") ||
        type.startsWith("squad:") ||
        type.startsWith("skill:")
      ) {
        scheduleBucket(`domain:${sp}`, sp, entityMs, (b) => {
          b.teamDomain = true;
          if (type.startsWith("goal:")) {
            b.inbox = true;
          }
        });
      }
    },

    flushNow() {
      if (runMsgTimer) {
        clearTimeout(runMsgTimer);
        flushRunMessages();
      }
      const keys = [...timers.keys()];
      for (const k of keys) {
        const t = timers.get(k);
        if (t) clearTimeout(t);
        timers.delete(k);
        const bucket = pendingBuckets.get(k);
        pendingBuckets.delete(k);
        if (!disposed && bucket) executeBucket(bucket);
      }
    },

    dispose() {
      disposed = true;
      cancelAllPending();
    },
  };
}
