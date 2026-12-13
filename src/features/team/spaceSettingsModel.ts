import { Storage, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { scopedStorageKey } from "../../state/persistence";
import type { TeamSpaceSettingsTab } from "../../state/teamSpaceSettingsStore";
import type { TeamStatusEntry, TeamWorkflowItem } from "../../transport/types";

/**
 * Pure models & account-isolated preferences for Team Space Settings (`M6:team/SpaceSettingsLayout`,
 * `M6:team/TemplatesSettings`, `M6:team/WorkflowsSettings`) and Guest Space Portal (`guests/GuestSpace.tsx`).
 *
 * Strictly omits `ChannelsSettings` (IM bot channels / `/channels/*`) per AWB Hide List & ADR-0039.
 */

export type SettingsScope = "account" | "device" | "space";

/** Upstream `features/team/components/motion.ts`: search jump highlight duration. */
export const LOCATE_FLASH_MS = 1600;

export interface TeamSettingsGroupDef {
  id: "workspace" | "issues" | "personal" | "connections";
  tabs: ReadonlyArray<TeamSpaceSettingsTab>;
}

/** Upstream `TeamSettingsSection.tsx:72-106` (strictly omitting `channels` per AWB Hide List). */
export const TEAM_SETTINGS_GROUPS: ReadonlyArray<TeamSettingsGroupDef> = [
  { id: "workspace", tabs: ["general", "members", "templates"] },
  { id: "issues", tabs: ["workflows", "wakeups", "labels", "properties", "quick-actions"] },
  { id: "personal", tabs: ["preferences", "notifications"] },
  { id: "connections", tabs: ["code", "mcp"] },
];

export const TEAM_SETTINGS_TAB_IDS: ReadonlyArray<TeamSpaceSettingsTab> = TEAM_SETTINGS_GROUPS.flatMap(
  (g) => [...g.tabs],
);

/** Upstream `TeamSettingsSection.tsx:117`: tabs restricted to owner / admin. */
export const ADMIN_ONLY_TABS: ReadonlySet<TeamSpaceSettingsTab> = new Set<TeamSpaceSettingsTab>([
  "general",
  "members",
  "templates",
  "properties",
  "code",
  "mcp",
]);

/** Upstream `templates/model.ts:482`. */
export function canManageSpace(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** Upstream `TeamSettingsSection.tsx:127-128`. */
export function settingsTabScope(tab: TeamSpaceSettingsTab): SettingsScope {
  return tab === "preferences" ? "device" : "space";
}

/** Upstream `TeamSettingsSection.tsx:112-114`. */
export function resolveTeamSettingsTab(raw: string | null | undefined): TeamSpaceSettingsTab {
  if (raw && (TEAM_SETTINGS_TAB_IDS as readonly string[]).includes(raw)) {
    return raw as TeamSpaceSettingsTab;
  }
  return TEAM_SETTINGS_TAB_IDS[0];
}

// ---------------------------------------------------------------------------
// Settings Search Index (Upstream `pages/settings/searchIndex.ts`)
// ---------------------------------------------------------------------------

export interface SettingsSearchRowDef {
  tab: TeamSpaceSettingsTab;
  anchor: string;
  labelKey: string;
  hintKey?: string;
}

/** Upstream `searchIndex.ts:9-23` (13 anchored rows across general, members, preferences). */
export const SETTINGS_SEARCH_ROWS: ReadonlyArray<SettingsSearchRowDef> = [
  { tab: "general", anchor: "icon", labelKey: "team.settings.general.icon", hintKey: "team.settings.general.iconHint" },
  { tab: "general", anchor: "name", labelKey: "team.settings.spaceName" },
  { tab: "general", anchor: "description", labelKey: "team.settings.spaceDesc", hintKey: "team.settings.spaceDescPlaceholder" },
  { tab: "general", anchor: "context", labelKey: "team.settings.general.context", hintKey: "team.settings.general.contextHint" },
  { tab: "general", anchor: "slug", labelKey: "team.settings.general.slug" },
  { tab: "general", anchor: "prefix", labelKey: "team.settings.spacePrefix" },
  { tab: "general", anchor: "auto-archive", labelKey: "team.settings.general.autoArchive", hintKey: "team.settings.general.autoArchiveHint" },
  { tab: "members", anchor: "add", labelKey: "team.settings.addMember" },
  { tab: "preferences", anchor: "sticky-comment-bar", labelKey: "team.settings.prefs.sticky" },
  { tab: "preferences", anchor: "running-employee-reply", labelKey: "team.p1.prefRunningReply" },
  { tab: "preferences", anchor: "comment-image-layout", labelKey: "team.settings.prefs.imageLayout" },
  { tab: "preferences", anchor: "floating-chat", labelKey: "team.settings.prefs.floatingChat" },
  { tab: "preferences", anchor: "quick-chat-employee", labelKey: "team.settings.prefs.quickChatEmployee" },
];

export interface SettingsSearchDoc {
  id: string;
  tab: TeamSpaceSettingsTab;
  anchor?: string;
  label: string;
  hint: string;
  tabLabel: string;
}

/** Builds searchable docs for all allowed AWB-safe tabs + anchored setting rows (`searchIndex.ts:36-50`). */
export function buildSettingsSearchDocs(
  translate: (key: string) => string,
  tabIds: ReadonlyArray<TeamSpaceSettingsTab> = TEAM_SETTINGS_TAB_IDS,
): SettingsSearchDoc[] {
  const allowed = new Set<string>(tabIds);
  const docs: SettingsSearchDoc[] = tabIds.map((tab) => ({
    id: tab,
    tab,
    label: translate(`team.settings.tab.${tab}`),
    hint: "",
    tabLabel: "",
  }));
  for (const row of SETTINGS_SEARCH_ROWS) {
    if (!allowed.has(row.tab)) continue;
    docs.push({
      id: `${row.tab}#${row.anchor}`,
      tab: row.tab,
      anchor: row.anchor,
      label: translate(row.labelKey),
      hint: row.hintKey ? translate(row.hintKey) : "",
      tabLabel: translate(`team.settings.tab.${row.tab}`),
    });
  }
  return docs;
}

/** Label matches rank ahead of hint/tabLabel matches; empty query yields `[]` (`searchIndex.ts:53-60`). */
export function searchSettingsDocs(docs: ReadonlyArray<SettingsSearchDoc>, query: string): SettingsSearchDoc[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const named = docs.filter((d) => d.label.toLowerCase().includes(q));
  const namedIds = new Set(named.map((d) => d.id));
  const rest = docs.filter(
    (d) =>
      !namedIds.has(d.id) &&
      (d.hint.toLowerCase().includes(q) || d.tabLabel.toLowerCase().includes(q)),
  );
  return [...named, ...rest];
}

// ---------------------------------------------------------------------------
// General, Members, Share Links, Labels, Properties Constants
// ---------------------------------------------------------------------------

/** Upstream `GeneralSettings.tsx:87`: 24 preset space emoji icons. */
export const SPACE_ICONS: ReadonlyArray<string> = [
  "🚀", "🎯", "🧩", "🛠️", "🧪", "📦", "📝", "📊", "💡", "🔬", "🌐", "🔒",
  "🎨", "📚", "🧠", "⚡", "🐞", "⭐", "🏠", "🌱", "🔥", "🤖", "💼", "🎮",
];

/** Upstream `GeneralSettings.tsx:85`: auto-archive completed issues days (server accepts 1–365 or null). */
export const AUTO_ARCHIVE_DAYS: ReadonlyArray<number> = [7, 14, 30, 90, 180];

/** Upstream `MembersSettings.tsx:209`: share link expiry options in hours (`""` = never). */
export const SHARE_LINK_EXPIRY_HOURS = ["24", "168", "720", ""] as const;
export type ShareLinkExpiry = (typeof SHARE_LINK_EXPIRY_HOURS)[number];

/** Upstream `issues/pickers.ts` / `LabelsSettings.tsx` label swatch palette (user data colors). */
export const LABEL_COLOR_PALETTE: ReadonlyArray<string> = [
  "#64748b", "#ef4444", "#f97316", "#f59e0b", "#22c55e", "#10b981",
  "#06b6d4", "#3b82f6", "#6366f1", "#a855f7", "#ec4899", "#f43f5e",
];

/** Upstream `PropertiesSettings.tsx:45-47`: all 11 custom property types and active cap. */
export const ALL_PROPERTY_TYPES = [
  "text",
  "number",
  "select",
  "multi_select",
  "date",
  "checkbox",
  "url",
  "actor",
  "multi_actor",
  "multi_text",
  "multi_url",
] as const;
export type SpacePropertyType = (typeof ALL_PROPERTY_TYPES)[number];

export const PROPERTY_MAX_ACTIVE = 20;

export function propertyHasOptions(type: string): boolean {
  return type === "select" || type === "multi_select";
}

/** Upstream `triggers.py:92` & `WakeupsSettings.tsx:6,53`. */
export const CHILD_DONE_MAX_BYTES = 4000;

/** QuickJS-safe UTF-8 byte length calculation. */
export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== "undefined") {
    try {
      return new TextEncoder().encode(text).length;
    } catch {
      // Fallback below
    }
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

// ---------------------------------------------------------------------------
// Workflows & Status Library (Upstream `workflows/model.ts`, `WorkflowsSettings.tsx`, `StatusLibrary.tsx`)
// ---------------------------------------------------------------------------

export const STATUS_CATEGORIES = ["unstarted", "started", "done", "closed"] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

export const STATUS_NAME_MAX = 64;
export const STATUS_DESCRIPTION_MAX = 256;

export const STATUS_DEFAULT_COLORS: Record<StatusCategory, string> = {
  unstarted: "#64748b",
  started: "#3b82f6",
  done: "#22c55e",
  closed: "#94a3b8",
};

export type WorkflowTemplateId = "delivery" | "content" | "community";

export interface WorkflowTemplateDef {
  id: WorkflowTemplateId;
  columns: ReadonlyArray<{ status: string } | { name: string; category: "unstarted" | "started" }>;
}

/** Upstream `workflows/model.ts:122-143`. */
export const WORKFLOW_TEMPLATES: ReadonlyArray<WorkflowTemplateDef> = [
  { id: "delivery", columns: [{ status: "in_progress" }, { status: "in_review" }, { name: "qa", category: "started" }] },
  {
    id: "content",
    columns: [
      { name: "drafting", category: "started" },
      { name: "editing", category: "started" },
      { name: "scheduled", category: "started" },
    ],
  },
  {
    id: "community",
    columns: [
      { name: "triage", category: "unstarted" },
      { name: "replying", category: "started" },
      { name: "waiting", category: "started" },
    ],
  },
];

/** Upstream `workflows/model.ts:51-58`: owner/admin or named workflow owner can edit. */
export function canEditWorkflow(
  workflow: Pick<TeamWorkflowItem, "is_default" | "owner_id">,
  role: string | null | undefined,
  myId: string | null | undefined,
): boolean {
  if (role === "owner" || role === "admin") return true;
  return !workflow.is_default && Boolean(myId) && workflow.owner_id === myId;
}

/** Upstream `WorkflowsSettings.tsx:38`: hide side-tracks (`blocked` and `closed` category) from StepChain. */
export function visibleWorkflowChain(
  workflow: Pick<TeamWorkflowItem, "steps">,
  statuses: ReadonlyArray<TeamStatusEntry>,
): Array<{ status_key: string; handler_type: string; handler_id?: string; status?: TeamStatusEntry }> {
  const byKey = new Map<string, TeamStatusEntry>();
  for (const s of statuses) {
    if (s.key) byKey.set(s.key, s);
  }
  return workflow.steps
    .filter((step) => {
      if (step.status_key === "blocked") return false;
      const meta = byKey.get(step.status_key);
      return meta?.category !== "closed";
    })
    .map((step) => ({
      status_key: step.status_key,
      handler_type: step.handler?.type ?? step.handler_type ?? "none",
      handler_id: step.handler?.id,
      status: byKey.get(step.status_key),
    }));
}

/** Upstream `StatusLibrary.tsx:362`: count non-default workflows referencing a status key. */
export function statusUsageInWorkflows(statusKey: string, workflows: ReadonlyArray<TeamWorkflowItem>): number {
  return workflows.filter((w) => !w.is_default && w.steps.some((s) => s.status_key === statusKey)).length;
}

// ---------------------------------------------------------------------------
// Notifications (Upstream `NotificationsSettings.tsx:22-71`)
// ---------------------------------------------------------------------------

export const NOTIFICATION_GROUPS = [
  "assignments",
  "status_changes",
  "comments",
  "mentions",
  "updates",
  "agent_activity",
  "reactions",
  "new_issues",
] as const;

export type NotificationPrefKey =
  | (typeof NOTIFICATION_GROUPS)[number]
  | "squad_handoffs"
  | "system_notifications"
  | "chat_replies"
  | "auto_archive_completed"
  | "auto_archive_agent_trigger";

/** Upstream `NotificationsSettings.tsx:34-35`: `status_changes` & `auto_archive_agent_trigger` default to muted; others default to all. */
export function isNotificationEnabled(
  prefs: Record<string, "all" | "muted" | "key_updates" | undefined>,
  key: NotificationPrefKey,
): boolean {
  const fallback = key === "status_changes" || key === "auto_archive_agent_trigger" ? "muted" : "all";
  return (prefs[key] ?? fallback) === "all";
}

/** Upstream `NotificationsSettings.tsx:69-70`: computes full PUT payload for toggling one notification key. */
export function nextNotificationPrefs(
  current: Record<string, "all" | "muted" | "key_updates">,
  key: NotificationPrefKey,
  enabled: boolean,
): Record<string, "all" | "muted" | "key_updates"> {
  const next = { ...current };
  const value = enabled
    ? key === "status_changes" || key === "auto_archive_agent_trigger"
      ? "all"
      : undefined
    : "muted";
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

// ---------------------------------------------------------------------------
// Code / VCS Settings (Upstream `CodeSettings.tsx:57-97`)
// ---------------------------------------------------------------------------

/** Upstream `CodeSettings.tsx:57-61`. */
export function mergeStatusValue(settings: Record<string, unknown> | undefined): string {
  const raw = settings?.pr_merge_status;
  if (raw === undefined || raw === null) return "done";
  return typeof raw === "string" && raw.trim() ? raw.trim().toLowerCase() : "none";
}

export interface VcsConnectError {
  field: "url" | "token";
  kind:
    | "token"
    | "tokenRequired"
    | "invalidUrl"
    | "dns"
    | "timeout"
    | "refused"
    | "tls"
    | "notGitlab"
    | "http"
    | "unreachable"
    | "unknown";
  httpCode?: string;
  detail?: string;
}

/** Upstream `CodeSettings.tsx:72-97`: maps backend VCS error code & message to field + localized error kind. */
export function classifyVcsConnectError(error: unknown): VcsConnectError {
  const rec = error && typeof error === "object" ? (error as Record<string, unknown>) : null;
  const code = typeof rec?.code === "string" ? rec.code : "";
  const detail = error instanceof Error ? error.message : typeof rec?.message === "string" ? rec.message : "";
  const raw = detail.toLowerCase().replace(/^cannot reach gitlab at \S+?: /, "");
  if (code === "team_vcs_unauthorized" || /401|unauthorized/i.test(raw)) {
    return { field: "token", kind: "token", detail };
  }
  if (code === "team_vcs_token_required") {
    return { field: "token", kind: "tokenRequired" };
  }
  if (code === "team_vcs_instance_invalid") {
    return { field: "url", kind: "invalidUrl", detail };
  }
  if (code && code !== "team_vcs_unreachable") {
    return { field: "url", kind: "unknown", detail };
  }
  const http = /http (\d{3})/.exec(raw);
  const kind: VcsConnectError["kind"] =
    /name or service not known|nodename nor servname|getaddrinfo|temporary failure in name resolution|errno -[235]\b|errno 1100[14]/.test(
      raw,
    )
      ? "dns"
      : /timed out|timeout/.test(raw)
        ? "timeout"
        : /connection refused|errno 111\b|errno 10061/.test(raw)
          ? "refused"
          : /certificate|ssl|tls/.test(raw)
            ? "tls"
            : http?.[1] === "404"
              ? "notGitlab"
              : http
                ? "http"
                : detail
                  ? "unreachable"
                  : "unknown";
  return { field: "url", kind, httpCode: http?.[1], detail: detail || undefined };
}

// ---------------------------------------------------------------------------
// Preferences — Create Fields Matrix & Composer/Floating Chat Prefs (Account-Isolated Storage)
// ---------------------------------------------------------------------------

/** Upstream `issues/createFields.ts:9-15`. */
export const MANUAL_CREATE_FIELDS = [
  "status",
  "priority",
  "assignee",
  "labels",
  "project",
  "due_date",
  "start_date",
] as const;
export type ManualCreateField = (typeof MANUAL_CREATE_FIELDS)[number];

export const QUICK_CREATE_FIELDS = ["project", "priority", "due_date"] as const;
export type QuickCreateField = (typeof QUICK_CREATE_FIELDS)[number];

export interface SpaceCreateFields {
  manual: ManualCreateField[];
  quick: QuickCreateField[];
}

export interface PersistedSpaceUiPrefs {
  stickyCommentBar: boolean;
  floatingChatEnabled: boolean;
  floatingChatEmployeeBySpace: Record<string, string>;
  createFieldsBySpace: Record<string, SpaceCreateFields>;
}

const DEFAULT_SPACE_UI_PREFS: PersistedSpaceUiPrefs = {
  stickyCommentBar: true,
  floatingChatEnabled: true,
  floatingChatEmployeeBySpace: {},
  createFieldsBySpace: {},
};

const SPACE_UI_PREFS_SUFFIX = "team.spaceSettingsUiPrefs.v1";

export const teamSpaceUiPrefs = signal<PersistedSpaceUiPrefs>({ ...DEFAULT_SPACE_UI_PREFS });

let spaceUiPrefsLoadGen = 0;

function normalizeCreateFields(raw: unknown): SpaceCreateFields {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const manual = Array.isArray(obj.manual)
    ? MANUAL_CREATE_FIELDS.filter((f) => (obj.manual as unknown[]).includes(f))
    : [...MANUAL_CREATE_FIELDS];
  const quick = Array.isArray(obj.quick)
    ? QUICK_CREATE_FIELDS.filter((f) => (obj.quick as unknown[]).includes(f))
    : [...QUICK_CREATE_FIELDS];
  return { manual, quick };
}

export function getSpaceCreateFields(spaceId: string): SpaceCreateFields {
  const existing = teamSpaceUiPrefs().createFieldsBySpace[spaceId];
  return existing ? existing : { manual: [...MANUAL_CREATE_FIELDS], quick: [...QUICK_CREATE_FIELDS] };
}

export function resetTeamSpaceUiPrefs(): void {
  spaceUiPrefsLoadGen += 1;
  teamSpaceUiPrefs.set({
    stickyCommentBar: true,
    floatingChatEnabled: true,
    floatingChatEmployeeBySpace: {},
    createFieldsBySpace: {},
  });
}

export async function loadTeamSpaceUiPrefsForAccount(owner?: string): Promise<void> {
  const gen = ++spaceUiPrefsLoadGen;
  const key = scopedStorageKey(SPACE_UI_PREFS_SUFFIX, owner);
  if (!key) {
    resetTeamSpaceUiPrefs();
    return;
  }
  try {
    const raw = await Storage.getItem(key);
    if (gen !== spaceUiPrefsLoadGen) return;
    if (!raw) {
      teamSpaceUiPrefs.set({
        stickyCommentBar: true,
        floatingChatEnabled: true,
        floatingChatEmployeeBySpace: {},
        createFieldsBySpace: {},
      });
      return;
    }
    const parsed = JSON.parse(raw) as Partial<PersistedSpaceUiPrefs>;
    const cfMap: Record<string, SpaceCreateFields> = {};
    if (parsed.createFieldsBySpace && typeof parsed.createFieldsBySpace === "object") {
      for (const [spId, val] of Object.entries(parsed.createFieldsBySpace)) {
        cfMap[spId] = normalizeCreateFields(val);
      }
    }
    const empMap: Record<string, string> = {};
    if (parsed.floatingChatEmployeeBySpace && typeof parsed.floatingChatEmployeeBySpace === "object") {
      for (const [spId, val] of Object.entries(parsed.floatingChatEmployeeBySpace)) {
        if (typeof val === "string") empMap[spId] = val;
      }
    }
    teamSpaceUiPrefs.set({
      stickyCommentBar: parsed.stickyCommentBar !== false,
      floatingChatEnabled: parsed.floatingChatEnabled !== false,
      floatingChatEmployeeBySpace: empMap,
      createFieldsBySpace: cfMap,
    });
  } catch (err) {
    reportSilentError("features.team.spaceSettingsModel.load", err);
  }
}

export function saveTeamSpaceUiPrefs(
  updater: (prev: PersistedSpaceUiPrefs) => PersistedSpaceUiPrefs,
  owner?: string,
): void {
  const next = updater(teamSpaceUiPrefs());
  teamSpaceUiPrefs.set(next);
  const key = scopedStorageKey(SPACE_UI_PREFS_SUFFIX, owner);
  if (key) {
    void Storage.setItem(key, JSON.stringify(next)).catch((err) =>
      reportSilentError("features.team.spaceSettingsModel.save", err),
    );
  }
}

export function setSpaceCreateFieldVisible(
  spaceId: string,
  mode: "manual" | "quick",
  field: string,
  visible: boolean,
  owner?: string,
): void {
  saveTeamSpaceUiPrefs((prev) => {
    const cur = prev.createFieldsBySpace[spaceId] ?? {
      manual: [...MANUAL_CREATE_FIELDS],
      quick: [...QUICK_CREATE_FIELDS],
    };
    const nextFields: SpaceCreateFields =
      mode === "manual"
        ? {
            ...cur,
            manual: MANUAL_CREATE_FIELDS.filter((f) => (f === field ? visible : cur.manual.includes(f))),
          }
        : {
            ...cur,
            quick: QUICK_CREATE_FIELDS.filter((f) => (f === field ? visible : cur.quick.includes(f))),
          };
    return {
      ...prev,
      createFieldsBySpace: {
        ...prev.createFieldsBySpace,
        [spaceId]: nextFields,
      },
    };
  }, owner);
}

// ---------------------------------------------------------------------------
// Guest Space Portal Pure Helpers (Upstream `guests/GuestSpace.tsx`)
// ---------------------------------------------------------------------------

export const GUEST_COMMENT_MAX_LENGTH = 10000;
export const GUEST_SEARCH_MAX_LENGTH = 256;
export const GUEST_REACTION_EMOJIS: ReadonlyArray<string> = ["👍", "❤️", "🎉", "👀", "🚀", "😄"];

/** Upstream `GuestSpace.tsx:182`: display sanitized mention text. */
export function sanitizeGuestMentionText(content: string): string {
  return content.replace(/\[(@?[^\]]+)\]\(mention:\/\/member\/[\w-]+\)/g, "$1");
}

/** Upstream `GuestSpace.tsx:229-231`: append formatted mention token respecting 10000-char limit. */
export function appendGuestMention(currentText: string, member: { id: string; name: string }): string {
  const cleanName = member.name.replace(/[\[\]\n]/g, "");
  const mention = `[@${cleanName}](mention://member/${member.id})`;
  const next = `${currentText}${currentText ? " " : ""}${mention} `;
  return next.length <= GUEST_COMMENT_MAX_LENGTH ? next : currentText;
}

export function countUnreadGuestNotices(notices: ReadonlyArray<{ read: boolean }>): number {
  let n = 0;
  for (const item of notices) {
    if (!item.read) n += 1;
  }
  return n;
}

export function buildDemoGuestDetail<T extends { id: string; identifier: string; title: string; status: string }>(issue: T) {
  return {
    ...issue,
    description: "Guest-scoped issue preview. Only granted projects, discussions, and notifications are accessible.",
    subscribed: true,
    can_undo_unsubscribe: false,
    active_employee: { name: "Amadeus", started_at: new Date().toISOString() },
    mention_candidates: [
      { id: "usr-demo-1", name: "Allen" },
      { id: "usr-demo-2", name: "Linus QA" },
    ],
    comments: [
      {
        id: "gc-demo-1",
        content: "Welcome [@Guest](mention://member/usr-guest-1)! Please review the shared deliverables.",
        author: "Allen",
        mine: false,
        deleted: false,
        revision: 1,
        reactions: [{ emoji: "👍", count: 1, mine: false }],
        attachments: [],
      },
    ],
  };
}
