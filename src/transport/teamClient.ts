import { buildCpFetchTarget } from "./controlPlane";
import type { RefreshTokenFn } from "./nodeClient";
import type {
  AwbSessionCredentials,
  TeamActorEntry,
  TeamCommentEntry,
  TeamInboxEntry,
  TeamIssueDetail,
  TeamLabelEntry,
  TeamProjectEntry,
  TeamSpaceItem,
  TeamSquadEntry,
  TeamStatusEntry,
} from "./types";

export type TeamEventFrame =
  | { type: "connection"; state: "open" | "closed" }
  | { type: "reset" }
  | { type: string; space_id?: string; payload?: Record<string, unknown>; [key: string]: unknown };

/** Pure SSE text stream frame parser matching server/control-plane `/team/v1/events`. */
export function parseSseChunk(
  buffer: string,
  onFrame: (frame: TeamEventFrame) => void,
): string {
  let rest = buffer;
  for (;;) {
    const idx = rest.indexOf("\n\n");
    if (idx < 0) return rest;
    const block = rest.slice(0, idx);
    rest = rest.slice(idx + 2);
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (!dataLines.length) continue;
    try {
      const parsed = JSON.parse(dataLines.join("\n")) as TeamEventFrame;
      onFrame(parsed);
    } catch {
      // Ignore malformed SSE payload
    }
  }
}

export async function teamRequest<T>(
  creds: AwbSessionCredentials,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  refreshToken?: RefreshTokenFn,
): Promise<T> {
  const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, path);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${creds.nodeAccessToken}`,
    ...extraHeaders,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && refreshToken) {
    const next = await refreshToken();
    return teamRequest<T>(next, method, path, body);
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new Error(json?.detail?.error || json?.error || `Team HTTP ${res.status}`);
  }
  if (json && typeof json === "object" && !Array.isArray(json) && "result" in json) {
    return (json as { result: T }).result;
  }
  return json as T;
}

export async function fetchTeamSpaces(
  creds: AwbSessionCredentials,
  refreshToken?: RefreshTokenFn,
): Promise<TeamSpaceItem[]> {
  const raw = await teamRequest<{ spaces?: TeamSpaceItem[] } | TeamSpaceItem[]>(
    creds,
    "GET",
    "/team/v1/spaces",
    undefined,
    refreshToken,
  );
  return Array.isArray(raw) ? raw : (raw.spaces ?? []);
}

function extractList<T>(raw: unknown, key: string): T[] {
  if (Array.isArray(raw)) return raw as T[];
  if (raw && typeof raw === "object") {
    const val = (raw as Record<string, unknown>)[key];
    if (Array.isArray(val)) return val as T[];
  }
  return [];
}

export async function fetchSpaceCatalog(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<{
  members: TeamActorEntry[];
  employees: TeamActorEntry[];
  squads: TeamSquadEntry[];
  statuses: TeamStatusEntry[];
  labels: TeamLabelEntry[];
  projects: TeamProjectEntry[];
}> {
  const id = encodeURIComponent(spaceId);
  const [membersRaw, empRaw, squadsRaw, statusesRaw, labelsRaw, projectsRaw] = await Promise.all([
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/members`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/employees`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/squads`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/statuses`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/labels`, undefined, refreshToken).catch(() => []),
    teamRequest(creds, "GET", `/team/v1/spaces/${id}/projects`, undefined, refreshToken).catch(() => []),
  ]);

  return {
    members: extractList<TeamActorEntry>(membersRaw, "members"),
    employees: extractList<TeamActorEntry>(empRaw, "employees"),
    squads: extractList<TeamSquadEntry>(squadsRaw, "squads"),
    statuses: extractList<TeamStatusEntry>(statusesRaw, "statuses"),
    labels: extractList<TeamLabelEntry>(labelsRaw, "labels"),
    projects: extractList<TeamProjectEntry>(projectsRaw, "projects"),
  };
}

export async function fetchTeamInbox(
  creds: AwbSessionCredentials,
  spaceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamInboxEntry[]> {
  const raw = await teamRequest<
    | { items?: Array<Record<string, unknown>> }
    | Array<Record<string, unknown>>
  >(creds, "GET", `/team/v1/spaces/${encodeURIComponent(spaceId)}/inbox`, undefined, refreshToken);
  const list = Array.isArray(raw) ? raw : (raw.items ?? []);
  return list.map((item) => {
    const issue = (item.issue && typeof item.issue === "object"
      ? item.issue
      : item) as Record<string, unknown>;
    return {
      id: String(item.id ?? issue.id ?? ""),
      issue_id: String(item.issue_id ?? issue.id ?? ""),
      title: String(issue.title ?? item.title ?? "Untitled Issue"),
      identifier: String(issue.identifier ?? item.identifier ?? "TEAM"),
      status_name: String(issue.status_name ?? "Open"),
      priority: (issue.priority as TeamInboxEntry["priority"]) ?? "medium",
      unread: Boolean(item.unread ?? true),
      summary: String(item.summary ?? issue.description ?? "").slice(0, 120),
      updated_at: String(item.updated_at ?? issue.updated_at ?? ""),
    };
  });
}

export async function fetchTeamIssueDetail(
  creds: AwbSessionCredentials,
  issueId: string,
  refreshToken?: RefreshTokenFn,
): Promise<TeamIssueDetail> {
  const [issue, commentsRaw] = await Promise.all([
    teamRequest<Record<string, unknown>>(
      creds,
      "GET",
      `/team/v1/issues/${encodeURIComponent(issueId)}`,
      undefined,
      refreshToken,
    ),
    teamRequest<{ comments?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(
      creds,
      "GET",
      `/team/v1/issues/${encodeURIComponent(issueId)}/comments`,
      undefined,
      refreshToken,
    ),
  ]);
  const commentsList = Array.isArray(commentsRaw) ? commentsRaw : (commentsRaw.comments ?? []);
  const comments: TeamCommentEntry[] = commentsList.map((c) => ({
    id: String(c.id ?? ""),
    issue_id: String(c.issue_id ?? issueId),
    author_id: c.author_id ? String(c.author_id) : undefined,
    author_name: String(c.author_name ?? c.author_id ?? "Member"),
    author_type: (c.author_type as TeamCommentEntry["author_type"]) ?? "member",
    content: String(c.content ?? ""),
    created_at: String(c.created_at ?? ""),
  }));
  return {
    id: String(issue.id ?? issueId),
    space_id: String(issue.space_id ?? ""),
    identifier: String(issue.identifier ?? "TEAM"),
    title: String(issue.title ?? ""),
    description: String(issue.description ?? ""),
    status_id: issue.status_id ? String(issue.status_id) : undefined,
    status_name: String(issue.status_name ?? "Open"),
    priority: (issue.priority as TeamIssueDetail["priority"]) ?? "medium",
    assignee_id: issue.assignee_id ? String(issue.assignee_id) : undefined,
    assignee_type: issue.assignee_type as TeamIssueDetail["assignee_type"],
    assignee_name: String(issue.assignee_name ?? issue.assignee_id ?? "Unassigned"),
    updated_at: String(issue.updated_at ?? ""),
    comments,
  };
}

export async function fetchPersonalUsageHistory(
  creds: AwbSessionCredentials,
  days = 30,
  refreshToken?: RefreshTokenFn,
): Promise<Record<string, unknown> | null> {
  try {
    return await teamRequest<Record<string, unknown>>(
      creds,
      "POST",
      "/me/usage-history",
      { days },
      refreshToken,
    );
  } catch {
    return null;
  }
}

export function startTeamEventStream(
  getCreds: () => AwbSessionCredentials | null,
  refreshToken: RefreshTokenFn,
  onFrame: (frame: TeamEventFrame) => void,
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let backoffMs = 500;
  let needsReset = false;

  const connect = async () => {
    while (!stopped) {
      const creds = getCreds();
      if (!creds) return;
      controller = new AbortController();
      try {
        const { url, extraHeaders } = buildCpFetchTarget(creds.controlPlaneUrl, "/team/v1/events");
        const res = await fetch(url, {
          method: "GET",
          headers: {
            Accept: "text/event-stream",
            Authorization: `Bearer ${creds.nodeAccessToken}`,
            ...extraHeaders,
          },
          signal: controller.signal,
        });
        if (res.status === 401) {
          await refreshToken();
          continue;
        }
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        backoffMs = 500;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done || stopped) break;
          buffer = parseSseChunk(buffer + decoder.decode(value, { stream: true }), (frame) => {
            if (frame.type === "ready") {
              onFrame({ type: "connection", state: "open" });
              if (needsReset) {
                needsReset = false;
                onFrame({ type: "reset" });
              }
            } else {
              onFrame(frame);
            }
          });
        }
      } catch {
        // Reconnect with exponential backoff below
      }
      if (stopped) break;
      needsReset = true;
      onFrame({ type: "connection", state: "closed" });
      await new Promise((r) => setTimeout(r, backoffMs));
      backoffMs = Math.min(backoffMs * 2, 10_000);
    }
  };

  void connect();
  return () => {
    stopped = true;
    controller?.abort();
  };
}
