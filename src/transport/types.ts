export type AppMode = "solo" | "team";
export type ConnectionMode = "real" | "demo";
export type AgentEngine = "claude-code" | "codex";
export type PermissionMode = "default" | "acceptEdits" | "plan";
export type RightSidebarTab = "terminal" | "diff" | "files" | "webview";
export type TeamNavPage =
  | "inbox"
  | "my-issues"
  | "chat"
  | "goals"
  | "issues"
  | "projects"
  | "autopilots"
  | "employees"
  | "squads"
  | "skills";

export type AwbSignedOutReason = "expired" | "account-unavailable" | "session-revoked";

export interface AwbSessionCredentials {
  controlPlaneUrl: string;
  userId: string;
  username: string;
  displayName: string;
  nodeId: string;
  nodeUrl: string;
  nodeAccessToken: string;
  nodeExpiresAt: number;
}

export interface SoloWorkspaceItem {
  id: string;
  name: string;
  kind: "awb" | "ssh";
  rootUri: string;
  updatedAt: number;
}

export interface SoloToolCall {
  id: string;
  name: string;
  summary: string;
  output: string;
  expanded: boolean;
}

export interface SoloApprovalRequest {
  id: string;
  toolName: string;
  commandOrPath: string;
  reason: string;
  status: "pending" | "approved" | "denied";
}

export interface SoloMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  toolCalls?: SoloToolCall[];
  approval?: SoloApprovalRequest;
  createdAt: number;
}

export interface SoloSessionItem {
  id: string;
  workspaceId: string;
  title: string;
  engine: AgentEngine;
  model: string;
  permissionMode: PermissionMode;
  updatedAt: number;
}

export interface TeamSpaceItem {
  id: string;
  name: string;
  slug: string;
  role: string;
  issue_prefix: string;
}

export interface TeamInboxEntry {
  id: string;
  issue_id: string;
  title: string;
  identifier: string;
  status_name: string;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  unread: boolean;
  summary: string;
  updated_at: string;
}

export interface TeamCommentEntry {
  id: string;
  issue_id: string;
  author_name: string;
  author_type: "member" | "employee" | "squad" | "system";
  content: string;
  created_at: string;
}

export interface TeamIssueDetail {
  id: string;
  space_id: string;
  identifier: string;
  title: string;
  description: string;
  status_name: string;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  assignee_name: string;
  updated_at: string;
  comments: TeamCommentEntry[];
}
