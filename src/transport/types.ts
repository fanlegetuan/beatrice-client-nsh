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
  | "orca"
  | "resource-usage";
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

export interface ServerModelPricing {
  currency: "USD" | "CNY";
  inputPerMtok: number;
  outputPerMtok: number;
  cacheReadPerMtok?: number;
  cacheCreatePerMtok?: number;
  effectiveInputPerMtok?: number;
  effectiveOutputPerMtok?: number;
  effectiveCacheReadPerMtok?: number;
  effectiveCacheCreatePerMtok?: number;
  free?: boolean;
  source?: "gateway" | "reference" | "subscription-reference";
  approximate?: boolean;
}

export interface ServerModelInfo {
  id: string;
  label: string;
  engine: AgentEngine;
  isDefault?: boolean;
  supportsFastMode?: boolean;
  effortLevels?: string[];
  defaultEffort?: string | null;
  description?: string;
  contextWindow?: number;
  icon?: string;
  providerId?: string;
  providerName?: string;
  providerAccessKind?: "managed" | "subscription" | "api-key";
  sortOrder?: number;
  pricing?: ServerModelPricing;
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

import type { SoloTodoItem } from "../agent/types";
import type {
  AgentTaskCardData,
  GeneratedFileRef,
  SessionHandoffCardData,
  SystemCardPayload,
} from "../components/chat/chatCardsModel";
import type { SoloErrorRecord } from "../components/chat/chatErrorsModel";
import type { ChatMediaAttachment } from "../components/chat/chatMediaModel";
import type { AgentInputReference } from "../components/chat/inlineChipsModel";

export interface SoloMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  content: string;
  /** True when user message contains composer-encoded quote blocks (`<!-- cindy-composer-quote -->` or legacy leading blockquotes). */
  quotesEncoded?: boolean;
  thinking?: string;
  thinkingExpanded?: boolean;
  streaming?: boolean;
  toolCalls?: SoloToolCall[];
  approval?: SoloApprovalRequest;
  usage?: SoloMessageUsage;
  /** Structured local/lifecycle system card (help/cost/context/pwd/status/compact/goal/auto-resume/agent-switch/cmd/review/mcp-app). */
  systemCard?: SystemCardPayload;
  /** Clickable cross-session handoff card (upstream SessionHandoffCard). */
  handoff?: SessionHandoffCardData;
  /** Explicit turn-generated file chips & document artifacts (upstream GeneratedFilesCard). */
  generatedFiles?: GeneratedFileRef[];
  /** Inline Subagent / Workflow / Background Bash task cards (upstream AgentTaskCard). */
  agentTasks?: AgentTaskCardData[];
  /** In-stream collapsible plan snapshot (upstream InlinePlanCard). */
  inlinePlanTodos?: SoloTodoItem[];
  /** Persisted turn error record (upstream `role='error'` row rendered via `ErrorMessageCard` / `ErrorTailErrorBanner`). */
  errorRecord?: SoloErrorRecord;
  /** Inline image / video / audio / video-site media attachments rendered in the message stream. */
  mediaItems?: ChatMediaAttachment[];
  /** Persisted Composer agent references rendered as SentAgentReferenceChip (upstream M2 Batch 6b). */
  agentReferences?: AgentInputReference[];
  createdAt: number;
  /**
   * When the assistant turn stopped streaming (epoch ms). Drives the "Worked Xs" summary of the
   * work group (upstream `WorkGroupBlock` durationMs); absent for legacy rows → "Work details".
   */
  completedAt?: number;
  /** Work group (thinking + tool calls) expanded after the turn completed; view state. */
  workExpanded?: boolean;
}

export type SoloGoalStatus =
  | "active"
  | "paused"
  | "blocked"
  | "complete"
  | "achieved"
  | "budgetLimited"
  | "usageLimited";

export interface SoloGoalInfo {
  objective: string;
  status: SoloGoalStatus;
  updatedAt: number;
  /** Goal start epoch ms (drives live 1s elapsed timer while status === "active"). */
  startedAt?: number;
  /** Number of turns executed under this goal. */
  turnsUsed?: number;
  /** Total tokens consumed under this goal. */
  tokensUsed?: number;
  /** Optional safety cap on autonomous turns (`null` = unlimited). */
  maxTurns?: number | null;
  /** Optional safety cap on token budget (`null` = unlimited). */
  budgetTokens?: number | null;
  /** Optional consecutive no-progress turn cap (`null` = unlimited; default 3). */
  noProgressLimit?: number | null;
  /** Unix ms when usage/capacity limit resets or retries (`null` outside usageLimited). */
  usageResetAt?: number | null;
  /** Last status transition reason (used for blocked notice & capacity backoff detection). */
  lastReason?: string | null;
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
  notificationsMuted?: boolean;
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
  fastMode?: boolean;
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
  icon?: string;
  description?: string;
  context?: string;
  settings?: Record<string, unknown>;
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
  description?: string;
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
  usage_count?: number;
  updated_at?: string;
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
  status_key?: string;
  status_category?: string | null;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  unread: boolean;
  summary: string;
  updated_at: string;
  created_at?: string;
  type?: string;
  actor_type?: string | null;
  actor_id?: string | null;
  actor_name?: string;
  failed?: boolean;
  failure_text?: string;
  snoozed_until?: string | null;
  can_unsubscribe_archive?: boolean;
  goal_id?: string | null;
  goal_title?: string | null;
}

export interface TeamCommentEntry {
  id: string;
  issue_id: string;
  author_id?: string;
  author_name: string;
  author_type: "member" | "employee" | "squad" | "system";
  content: string;
  revision?: number;
  parent_id?: string | null;
  thread_root_id?: string | null;
  resolved_at?: string | null;
  deleted_at?: string | null;
  reactions?: Record<string, number>;
  reacted_emojis?: string[];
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
  status_key?: string;
  status_name: string;
  status_category?: string | null;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  assignee_id?: string;
  assignee_type?: "member" | "employee" | "squad";
  assignee_name: string;
  creator_id?: string;
  creator_type?: "member" | "employee" | "system";
  project_id?: string | null;
  goal_id?: string | null;
  parent_issue_id?: string | null;
  start_date?: string | null;
  due_date?: string | null;
  label_ids?: string[];
  meta?: Record<string, string>;
  revision?: number;
  attachments?: TeamIssueAttachmentItem[];
  reactions?: Record<string, number>;
  archived_at?: string | null;
  unblock?: {
    owner_type?: string;
    owner_id?: string;
    owner_name?: string;
    ask?: string;
    issues?: Array<{ issue_id: string; identifier: string; title?: string; status?: string }>;
  } | null;
  created_at?: string;
  updated_at: string;
  comments: TeamCommentEntry[];
}

export type TeamIssueViewMode = "board" | "list" | "table" | "swimlanes" | "gantt";

export interface TeamIssueSummary {
  id: string;
  space_id: string;
  identifier: string;
  title: string;
  description?: string;
  status_id?: string;
  status_key?: string;
  status_name: string;
  status_category?: string | null;
  priority: "urgent" | "high" | "medium" | "low" | "none";
  assignee_id?: string;
  assignee_type?: "member" | "employee" | "squad";
  assignee_name: string;
  creator_id?: string;
  creator_type?: "member" | "employee" | "squad";
  project_id?: string;
  parent_issue_id?: string | null;
  label_ids?: string[];
  start_date?: string | null;
  due_date?: string | null;
  created_at?: string;
  updated_at: string;
  position?: number;
  child_progress?: { done: number; total: number } | null;
  archived_at?: string | null;
}

export interface TeamGoalItem {
  id: string;
  title: string;
  status: "waiting" | "active" | "running" | "achieved" | "cancelled" | "paused";
  progress: number;
  owner_name: string;
  owner_type?: "employee" | "squad" | "member";
  owner_id?: string;
  summary: string;
  paused?: boolean;
  situation?: "stalled" | "waiting" | null;
  evaluated?: { met: number; total: number } | null;
  due_date?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface TeamProjectDetail {
  id: string;
  name: string;
  status: string;
  priority?: "urgent" | "high" | "medium" | "low" | "none";
  lead_name: string;
  lead_type?: "member" | "employee" | null;
  lead_id?: string | null;
  visibility?: "workspace" | "private";
  open_issues: number;
  issue_count?: number;
  done_count?: number;
  cancelled_count?: number;
  resource_count?: number;
  start_date?: string | null;
  due_date?: string | null;
  created_at?: string;
  last_activity_at?: string;
  archived_at?: string | null;
  summary: string;
}

export interface TeamAutopilotItem {
  id: string;
  name: string;
  schedule: string;
  enabled: boolean;
  status?: "active" | "paused" | "archived";
  execution_mode?: "create_issue" | "run_only";
  assignee_type?: "employee" | "squad" | "member";
  assignee_id?: string;
  creator_id?: string;
  creator_name?: string;
  trigger_kinds?: Array<"schedule" | "webhook">;
  last_run_at?: string | null;
  next_run_at?: string | null;
  last_run_status: string;
  last_run_issue_id?: string | null;
  last_run_failure_reason?: string | null;
  last_run_active?: boolean;
  created_at?: string;
  can_write?: boolean;
  employee_name: string;
}

export interface TeamEmployeeStarter {
  label: string;
  prompt: string;
}

export interface TeamEmployeeDetail {
  id: string;
  name: string;
  display_name: string;
  engine: AgentEngine;
  model: string;
  role: string;
  status: "online" | "busy" | "idle" | "archived";
  number?: number;
  owner_id?: string;
  owner_name?: string;
  is_owner?: boolean;
  can_manage?: boolean;
  can_invoke?: boolean;
  is_space_admin?: boolean;
  description?: string;
  instructions?: string;
  effort?: string;
  access?: "private" | "space" | "members";
  access_members?: string[];
  max_concurrent?: number;
  memory_enabled?: boolean;
  ssh_enabled?: boolean;
  docs_enabled?: boolean;
  host_enabled?: boolean;
  allow_manage_employees?: boolean;
  system_key?: "beatrice" | null;
  starters?: TeamEmployeeStarter[];
  archived_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface TeamSquadDetail {
  id: string;
  name: string;
  description: string;
  member_ids: string[];
  leader_id?: string;
  leader_name?: string;
  creator_id?: string;
  creator_name?: string;
  member_count?: number;
  archived_at?: string | null;
  created_at?: string;
}

export interface TeamSkillItem {
  id: string;
  name: string;
  description: string;
  content: string;
  version?: number;
  origin?: { type: "manual" | "github" | "skills_sh" | "clawhub" | "runtime_local" | "solo"; source_url?: string } | null;
  created_by?: string;
  created_by_name?: string;
  created_at?: string;
  employee_count?: number;
  can_manage?: boolean;
  labels?: Array<{ id: string; name: string; color?: string }>;
  updated_at: string;
}

export interface TeamChatSession {
  id: string;
  employee_id: string;
  employee_name: string;
  employee_archived?: boolean;
  can_invoke?: boolean;
  title: string;
  project_id?: string | null;
  issue_id?: string | null;
  status?: "active" | "archived";
  unread_count: number;
  has_unread?: boolean;
  pinned?: boolean;
  pinned_at?: string | null;
  archived?: boolean;
  last_message?: {
    role: string;
    content: string;
    failure_reason?: string | null;
    created_at?: string;
  } | null;
  created_at?: string;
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
  failure_dismissed?: boolean;
  elapsed_ms?: number | null;
  quick_actions?: Array<{ label: string; prompt: string; primary?: boolean }>;
  created_at: string;
}

export interface TeamSpaceMember {
  user_id: string;
  username: string;
  display_name: string;
  role: "owner" | "admin" | "member" | "guest";
  kind?: "human" | "ai";
  avatar?: string | null;
  created_at?: string;
}

export interface TeamWorkflowItem {
  id: string;
  space_id: string;
  name: string;
  description: string;
  is_default?: boolean;
  owner_id?: string | null;
  project_ids?: string[];
  steps: Array<{
    status_key: string;
    handler_type?: string;
    handler?: { type: "none" | "employee" | "member" | "squad" | "project_lead"; id?: string };
    instructions?: string;
    next_status_key?: string;
    back_status_key?: string;
  }>;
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
  target_missing?: boolean;
  target_public?: boolean;
  created_by?: string;
  use_count?: number;
  updated_at?: string;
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
  version?: number;
  source_space_id?: string;
  source_space_name?: string;
  published_by?: string;
  published_by_name?: string;
  can_withdraw?: boolean;
  install_count?: number;
  summary?: Partial<Record<string, number>>;
}

export interface TeamTemplatePreview {
  template_id: string;
  version?: number;
  items: Array<{ kind: string; key?: string; name: string; new_name?: string; conflict?: boolean }>;
}

export interface TeamTemplateInstallRecord {
  id: string;
  template_id: string;
  template_name: string;
  template_version?: number;
  latest_version?: number | null;
  installed_by_name?: string;
  installed_at: string;
  undone?: boolean;
  items?: Array<{ kind: string; id: string; name: string; present: boolean }>;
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
  unread?: boolean;
  status?: string;
  status_category?: string | null;
  status_color?: string;
  icon?: string;
  visibility?: "workspace" | "private";
  view_scope?: "issues" | "my";
}

export interface TeamIssueRunItem {
  id: string;
  issue_id: string;
  employee_id?: string;
  employee_name: string;
  status: "queued" | "running" | "dispatched" | "completed" | "failed" | "cancelled" | string;
  started_at: string;
  duration_ms?: number;
  tokens?: number;
  summary?: string;
}

