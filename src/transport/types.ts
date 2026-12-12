export type AppMode = "solo" | "team";
export type ConnectionMode = "real" | "demo";
export type AgentEngine = "claude-code" | "codex";
export type PermissionMode = "default" | "acceptEdits" | "plan" | "auto" | "bypassPermissions";
export type RightSidebarTab =
  | "terminal"
  | "diff"
  | "files"
  | "savepoints"
  | "webview"
  | "subagents"
  | "tasks"
  | "sidechat"
  | "orca";
export type SoloViewMode = "chat" | "automations" | "plugins" | "workdir-browse";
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
  | "templates"
  | "usage"
  | "settings";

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
  /**
   * When the assistant turn stopped streaming (epoch ms). Drives the "Worked Xs" summary of the
   * work group (upstream `WorkGroupBlock` durationMs); absent for legacy rows → "Work details".
   */
  completedAt?: number;
  /** Work group (thinking + tool calls) expanded after the turn completed; view state. */
  workExpanded?: boolean;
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
  path?: string;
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
  description?: string;
  pinned?: boolean;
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
  key?: string;
  name: string;
  category?: "unstarted" | "started" | "done" | "closed" | string;
  color?: string;
  is_system?: boolean;
  position?: number;
}

export interface TeamLabelEntry {
  id: string;
  name: string;
  color?: string;
  description?: string;
  resource_type?: "issue" | "skill";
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
  revision?: number;
  created_at: string;
}

export interface TeamIssueAttachmentItem {
  id: string;
  blob_id?: string;
  filename: string;
  content_type?: string;
  size_bytes?: number;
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
  parent_issue_id?: string | null;
  label_ids?: string[];
  meta?: Record<string, string>;
  revision?: number;
  attachments?: TeamIssueAttachmentItem[];
  reactions?: Record<string, number>;
  updated_at: string;
  comments: TeamCommentEntry[];
}

export type TeamIssueViewMode = "board" | "list" | "table" | "swimlanes" | "gantt";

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
  parent_issue_id?: string | null;
  label_ids?: string[];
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
  description?: string;
  instructions?: string;
  effort?: string;
  access?: "private" | "space" | "members";
  archived_at?: string | null;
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
  version?: number;
  updated_at: string;
}

export interface TeamChatSession {
  id: string;
  employee_id: string;
  employee_name: string;
  title: string;
  unread_count: number;
  pinned?: boolean;
  archived?: boolean;
  updated_at: string;
}

export interface TeamChatMessage {
  id: string;
  chat_id: string;
  role: "user" | "assistant";
  author_name: string;
  content: string;
  run_id?: string | null;
  failure_reason?: string | null;
  created_at: string;
}

export interface TeamSpaceMember {
  user_id: string;
  username: string;
  display_name: string;
  role: "owner" | "admin" | "member" | "guest";
  kind?: "human" | "ai";
}

export interface TeamWorkflowItem {
  id: string;
  space_id: string;
  name: string;
  description: string;
  is_default?: boolean;
  steps: Array<{ status_key: string; handler_type?: string }>;
}

export type QuickActionVisibility = "private" | "public";
export type QuickActionTargetType = "" | "employee" | "squad";

export interface TeamQuickActionItem {
  id: string;
  space_id: string;
  name: string;
  description: string;
  visibility: QuickActionVisibility;
  target_type: QuickActionTargetType;
  target_id: string;
  target_name?: string;
  prompt: string;
  status?: "active" | "archived";
}

export interface TeamMcpServerItem {
  id: string;
  space_id: string;
  name: string;
  transport: string;
  config?: Record<string, unknown>;
  enabled?: boolean;
  employee_count?: number;
}

export interface TeamIssueWakeup {
  id: string;
  issue_id: string;
  schedule: string;
  instruction: string;
  enabled: boolean;
}

export interface TeamIssuePullRequest {
  id: string;
  title: string;
  url: string;
  state: "open" | "merged" | "closed" | string;
}

export interface TeamGoalRun {
  id: string;
  status: string;
  summary: string;
  created_at: string;
}

export interface TeamGoalComment {
  id: string;
  author_name: string;
  content: string;
  created_at: string;
}

export interface TeamProjectProgress {
  total: number;
  completed: number;
  in_progress: number;
  percent: number;
}

export interface TeamProjectActivity {
  id: string;
  actor_name: string;
  summary: string;
  created_at: string;
}

export interface TeamAutopilotRun {
  id: string;
  status: "running" | "succeeded" | "failed" | "stopped" | string;
  started_at: string;
  summary: string;
}

export interface TeamSkillFile {
  path: string;
  size: number;
}

export interface TeamSkillVersion {
  version: number;
  summary: string;
  created_at: string;
  content: string;
}

export interface TeamTemplateItem {
  id: string;
  name: string;
  description: string;
  category: string;
  employees_count: number;
  skills_count: number;
}

export interface TeamTemplatePreview {
  template_id: string;
  items: Array<{ kind: string; name: string; conflict?: boolean }>;
}

export interface TeamTemplateInstallRecord {
  id: string;
  template_id: string;
  template_name: string;
  installed_at: string;
  undone?: boolean;
}

export interface WorkspaceGrepMatch {
  path: string;
  line: number;
  text: string;
}

export type GitStatusDecorationKind = "untracked" | "added" | "modified" | "deleted" | "renamed";

export interface WorkspaceGitStatusFile {
  path: string;
  kind: GitStatusDecorationKind;
}

export interface WorkspaceGitStatusResult {
  isGitRepo: boolean;
  files: WorkspaceGitStatusFile[];
  truncated: boolean;
}

export interface InterruptedResumeCandidate {
  sessionId: string;
  title: string;
  workspaceName: string;
  engine: AgentEngine;
  updatedAt: string;
}

export interface TeamPinRecord {
  id: string;
  pin_id?: string;
  item_type?: "issue" | "project" | "view";
  identifier: string;
  title: string;
}

export interface TeamIssueRunItem {
  id: string;
  issue_id: string;
  employee_name: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" | string;
  started_at: string;
  duration_ms?: number;
  tokens?: number;
  summary?: string;
}

