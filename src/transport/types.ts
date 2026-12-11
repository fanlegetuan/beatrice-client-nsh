export type AppMode = "solo" | "team";
export type ConnectionMode = "real" | "demo";
export type AgentEngine = "claude-code" | "codex";
export type PermissionMode = "default" | "acceptEdits" | "plan" | "auto" | "bypassPermissions";
export type RightSidebarTab = "terminal" | "diff" | "files" | "savepoints" | "webview";
export type SoloViewMode = "chat" | "automations" | "plugins";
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
  | "skills"
  | "usage";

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

export interface ServerModelInfo {
  id: string;
  label: string;
  engine: AgentEngine;
  isDefault?: boolean;
  supportsFastMode?: boolean;
  effortLevels?: string[];
  description?: string;
}

export interface AgentCapabilitiesSummary {
  engine: AgentEngine;
  availableModels: ServerModelInfo[];
  defaultModel: string;
  permissionModes: PermissionMode[];
  hasFastMode: boolean;
  effortLevels: string[];
  authMode?: string;
  error?: string | null;
}

export interface QuotaStatusInfo {
  limit: number | null;
  used: number;
  resetsAt: number | null;
  exceeded: boolean;
}

export interface SshHostItem {
  id: string;
  host: string;
  port: number;
  user: string;
  auth: "key" | "password";
}

export interface WorkspaceFsEntry {
  name: string;
  path: string;
  type: "file" | "dir" | "symlink";
  size: number;
  mtime?: string | number;
}

export interface ReviewDiffFile {
  path: string;
  stagedDiff: string;
  unstagedDiff: string;
  status: string;
}

export interface ReviewEvidenceResult {
  isGitRepo: boolean;
  dirty: boolean;
  branch: string;
  stagedFiles: string[];
  unstagedFiles: string[];
  untrackedFiles: string[];
  stagedDiff: string;
  unstagedDiff: string;
  disabledReason?: string | null;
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
  requestId?: string;
  kind?: "permission" | "ask_user_question" | "plan_review";
  toolName: string;
  commandOrPath: string;
  reason: string;
  status: "pending" | "approved" | "approved_session" | "denied";
}

export interface SoloMessageUsage {
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
}

export interface SoloMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  thinking?: string;
  thinkingExpanded?: boolean;
  streaming?: boolean;
  toolCalls?: SoloToolCall[];
  approval?: SoloApprovalRequest;
  usage?: SoloMessageUsage;
  createdAt: number;
}

export interface SoloGoalInfo {
  objective: string;
  status: "active" | "achieved" | "paused";
  updatedAt: number;
}

export interface SoloSessionItem {
  id: string;
  workspaceId: string;
  title: string;
  engine: AgentEngine;
  model: string;
  permissionMode: PermissionMode;
  pinned?: boolean;
  archived?: boolean;
  worktreeBranch?: string | null;
  worktreePath?: string | null;
  goal?: SoloGoalInfo | null;
  effort?: string;
  fastMode?: boolean;
  serverSessionId?: string | null;
  resumeId?: string | null;
  updatedAt: number;
}

export interface ComposerAttachment {
  id: string;
  name: string;
  remotePath: string;
  size: number;
  mimeType: string;
}

export interface WorktreeDetectResult {
  gitInstalled: boolean;
  isGitRepo: boolean;
  isInsideWorktree: boolean;
  repoRel?: string;
}

export interface SavepointEntry {
  commit: string;
  kind: string;
  label: string;
  created_at: string;
  anchor?: string | null;
}

export interface SavepointChangedPaths {
  paths: string[];
  insertions: number;
  deletions: number;
}

export interface AwbPluginItem {
  name: string;
  marketplace?: string;
  description?: string;
  version?: string;
  enabled: boolean;
  sourceUrl?: string;
}

export interface AwbSkillItem {
  name: string;
  scope: "user" | "project";
  description?: string;
  content?: string;
  enabled: boolean;
}

export interface SoloAutomationItem {
  id: string;
  name: string;
  workspaceUri: string;
  engine: AgentEngine;
  mode: "agent" | "script";
  cron: string;
  prompt: string;
  enabled: boolean;
  lastRunAt?: string | null;
}

export interface SubagentSettings {
  defaultModel?: string;
}

export interface SubscriptionUsageWindow {
  label: string;
  utilization: number;
  resetsAt?: string | null;
}

export interface TeamUsageOverview {
  totalRuns: number;
  completedRuns: number;
  activeEmployees: number;
  avgDurationSec: number;
  employeeActivity: Array<{
    employeeId: string;
    employeeName: string;
    runs: number;
  }>;
}

export interface TeamSpaceItem {
  id: string;
  name: string;
  slug: string;
  role: string;
  issue_prefix: string;
  unread_count?: number;
}

export interface TeamActorEntry {
  id: string;
  name: string;
  display_name?: string;
  avatar_url?: string | null;
  role?: string;
  status?: string;
}

export interface TeamSquadEntry {
  id: string;
  name: string;
  member_ids?: string[];
}

export interface TeamStatusEntry {
  id: string;
  name: string;
  category?: string;
  color?: string;
}

export interface TeamLabelEntry {
  id: string;
  name: string;
  color?: string;
}

export interface TeamProjectEntry {
  id: string;
  name: string;
  status?: string;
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
  author_id?: string;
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
  status_id?: string;
  status_name: string;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  assignee_id?: string;
  assignee_type?: "member" | "employee" | "squad";
  assignee_name: string;
  updated_at: string;
  comments: TeamCommentEntry[];
}

export type TeamIssueViewMode = "board" | "list" | "table";

export interface TeamIssueSummary {
  id: string;
  space_id: string;
  identifier: string;
  title: string;
  status_id?: string;
  status_name: string;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  assignee_id?: string;
  assignee_type?: "member" | "employee" | "squad";
  assignee_name: string;
  project_id?: string;
  updated_at: string;
}

export interface TeamGoalItem {
  id: string;
  title: string;
  status: "waiting" | "active" | "achieved" | "cancelled" | "paused";
  progress: number;
  owner_name: string;
  summary: string;
}

export interface TeamProjectDetail {
  id: string;
  name: string;
  status: string;
  lead_name: string;
  open_issues: number;
  summary: string;
}

export interface TeamAutopilotItem {
  id: string;
  name: string;
  schedule: string;
  enabled: boolean;
  last_run_status: string;
  employee_name: string;
}

export interface TeamEmployeeDetail {
  id: string;
  name: string;
  display_name: string;
  engine: AgentEngine;
  model: string;
  role: string;
  status: "online" | "busy" | "idle" | "archived";
}

export interface TeamSquadDetail {
  id: string;
  name: string;
  description: string;
  member_ids: string[];
  leader_id?: string;
}

export interface TeamSkillItem {
  id: string;
  name: string;
  description: string;
  content: string;
  updated_at: string;
}

export interface TeamChatSession {
  id: string;
  employee_id: string;
  employee_name: string;
  title: string;
  unread_count: number;
  updated_at: string;
}

export interface TeamChatMessage {
  id: string;
  chat_id: string;
  role: "user" | "assistant";
  author_name: string;
  content: string;
  created_at: string;
}
