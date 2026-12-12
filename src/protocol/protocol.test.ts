import { expect, test } from "nsh/test";
import {
  buildClaudeApprovalResponse,
  buildClaudeQueryStartParams,
  buildClaudeRewindParams,
  buildClaudeSteerParams,
  translateClaudeEvent,
} from "../agent/claudeRuntime";
import {
  buildCodexThreadParams,
  buildCodexTurnStartParams,
  buildCodexTurnSteerParams,
  buildCodexUserInputResponse,
  translateCodexNotification,
} from "../agent/codexRuntime";
import { NdjsonParser } from "../agent/types";
import { resolveActorName, setSpaceCatalog } from "../team/spaceCatalog";
import {
  awbAttachmentWorkdir,
  awbServerWorkdir,
  claudeResumeSessionId,
  isAwbBackedSession,
  parseAwbWorkdir,
  parseSshProjectWorkingDir,
  sshScratchWorkspaceName,
} from "./awbProfile";
import { liveSessionNeedsModelRebuild, normalizeSessionModelId } from "./sessionModelStale";
import {
  assertRequiredAgentEngine,
  isSavepointSupportedForWorkdir,
  isWorktreeSupportedForWorkdir,
  validateAutomationConfig,
} from "./capabilityGates";
import { findSessionMatches } from "../state/findInPageStore";
import { clientLogs, reportSilentError, sanitizeLogText } from "../state/diagnosticsStore";
import { searchCommandPaletteItems, type CommandPaletteItem } from "../state/commandPaletteStore";
import {
  applyLiveAgentTaskUpdate,
  backgroundTasks,
  buildSkillDraftFromSession,
  clearExtrasForRealMode,
  resetRightSidebarExtrasDemo,
  subagentRuns,
  visibleBackgroundTasks,
} from "../state/rightSidebarExtrasStore";
import {
  allocateUniqueWorkspaceName,
  createWorkspaceDir,
  deleteWorkspacePath,
  fetchWorkflowProgress,
  sanitizeWorkspaceName,
  uploadWorkspaceFile,
} from "../transport/nodeM3Client";
import {
  buildBatchedGitApplyCommands,
  buildSessionBranchTree,
  encodeAskAnswer,
  extractPlanOutline,
  parseUnifiedDiffFiles,
  visibleAskOptions,
} from "../state/soloInteractionStore";
import {
  ORCA_HARD_LIMIT,
  createOrcaWorker,
  createOrcaWorkerWithRuntime,
  endOrcaTeam,
  startOrcaTeam,
} from "../state/orcaStore";
import { classifyPreRunHookExit } from "../state/schedulerHostStore";
import {
  buildGitCommitCommands,
  buildGitDiscardArgv,
  buildGitPushArgv,
  buildGitStageArgv,
  buildGitUnstageArgv,
} from "../state/gitReviewActions";
import { terminalWorkspaceKey } from "../state/terminalDockStore";
import { formatBrowserCommentsForSend } from "../state/browserCommentStore";
import {
  buildBlockedOnPatchBody,
  fetchSpaceProperties,
  fetchSpaceSystemWakeupConfig,
} from "../transport/teamP1Client";
import {
  addCustomMcpServer,
  buildClaudeCustomMcpWire,
  buildCodexCustomMcpConfigOverrides,
  customMcpServers,
  findShortcutConflict,
  hydrateSettingsP1ForAccount,
  isSystemReservedShortcut,
  resetSettingsP1State,
  sanitizeCustomMcpId,
} from "../state/settingsP1Store";
import {
  createDebouncedAccountPersister,
  getActivePersistenceOwner,
  hydrateSshWorkspaces,
  persistSshWorkspaces,
  scopedStorageKey,
  setActivePersistenceOwner,
} from "../state/persistence";
import { base64ToBytes, bytesToBase64, encodeUtf8Base64 } from "../utils/base64";
import {
  checkGitIgnoredPaths,
  checkNodeUsageAccess,
  fetchClaudeSubscriptionUsage,
  fetchCodexSubscriptionUsage,
  fetchNodeUsage,
  fetchPersonalUsageHistory,
  fetchPersonalUsageTaskRanking,
  fetchPersonalUsageTaskTotals,
  installPluginPackage,
  installSkillPackage,
  probeImageToolAttach,
  worktreeRemove,
  worktreeRestore,
} from "../transport/nodeP2Client";
import {
  TEAM_SSE_KEEPALIVE_TIMEOUT_MS,
  archiveTeamInboxItem,
  fetchTeamChatMessages,
  fetchTeamIssueDetail,
  markTeamInboxRead,
  startTeamEventStream,
  type TeamEventFrame,
} from "../transport/teamClient";
import {
  archiveTeamProject,
  assignProjectWorkflow,
  buildChatForkCommandBody,
  extractChatForkAnchors,
  fetchChatConversationEvents,
  fetchEmployeeRevisions,
  fetchEmployeeUsage,
  fetchSpaceIssueFacets,
  fetchSpaceShareLinks,
  isForkableChatAnchor,
  saveWorkflowColumnHandoff,
  submitChatCommand,
  updateTeamComment,
  updateTeamSkill,
} from "../transport/teamP2Client";
import {
  activeSpaceId,
  activeTeamNav,
  spaces,
  teamNewIssueFocusNonce,
  triggerTeamNewIssue,
} from "../state/appStore";
import {
  createTeamSseDispatcher,
  mergeRunMessagesBySeq,
  type TeamSseDispatcherDeps,
} from "../state/teamSseDispatcher";

test("awbProfile handles awb:// and ssh:// projects identically to desktop rules", () => {
  expect(parseSshProjectWorkingDir("ssh://dev-227/srv/app")).toEqual({
    host: "dev-227",
    dir: "/srv/app",
  });
  expect(parseSshProjectWorkingDir("ssh://awb/srv/app")).toBeNull();
  expect(isAwbBackedSession("awb://demo", "awb")).toBe(true);
  expect(isAwbBackedSession("ssh://dev-227/srv/app", "dev-227")).toBe(true);
  expect(isAwbBackedSession("/local/dir", null, "dev-link-1")).toBe(false);

  const scratch = sshScratchWorkspaceName("ssh://dev-227/srv/app");
  expect(scratch.startsWith("ssh-dev-227")).toBe(true);
  expect(awbServerWorkdir("ssh://dev-227/srv/app")).toBe(`awb://${scratch}`);
  expect(awbAttachmentWorkdir("/srv/app", "dev-227")).toBe(`awb://${scratch}`);

  expect(parseAwbWorkdir("awb://my-ws/src/main.ts")).toEqual({
    workspace: "my-ws",
    rel: "src/main.ts",
  });
  expect(claudeResumeSessionId("sess_abc-123")).toBe("abc-123");
  expect(claudeResumeSessionId("<pending>")).toBeNull();
});

test("sessionModelStale normalizes IDs and preserves legacy gpt-5 sentinel", () => {
  expect(normalizeSessionModelId("claude-sonnet-4-6-20250929[1m]")).toBe("claude-sonnet-4-6");
  expect(normalizeSessionModelId("gpt-5.3-codex")).toBe("gpt-5.3");
  expect(
    liveSessionNeedsModelRebuild({
      liveModel: "gpt-5",
      desiredModel: "gpt-5.4",
    }),
  ).toBe(false);
  expect(
    liveSessionNeedsModelRebuild({
      liveModel: "claude-sonnet-4-6-20250929",
      desiredModel: "claude-sonnet-4-6",
      catalogIds: ["claude-sonnet-4-6"],
    }),
  ).toBe(false);
  expect(
    liveSessionNeedsModelRebuild({
      liveModel: "claude-sonnet-4-6",
      desiredModel: "claude-opus-4-6",
      catalogIds: ["claude-sonnet-4-6", "claude-opus-4-6"],
    }),
  ).toBe(true);
});

test("NdjsonParser and dual-engine Claude / Codex translators parse deltas, tools, and errors", () => {
  const parser = new NdjsonParser();
  expect(parser.push('{"a":1}\n{"b":')).toEqual([{ a: 1 }]);
  expect(parser.push("2}\n")).toEqual([{ b: 2 }]);

  expect(
    translateClaudeEvent({
      type: "stream_event",
      event: { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "step 1" } },
    }),
  ).toEqual([{ type: "thinking_delta", text: "step 1" }]);

  expect(
    translateClaudeEvent({
      type: "result",
      is_error: false,
      total_cost_usd: 0.012,
      usage: { input_tokens: 100, output_tokens: 50 },
    }),
  ).toEqual([
    {
      type: "turn_complete",
      usage: { inputTokens: 100, outputTokens: 50, costUsd: 0.012 },
    },
  ]);

  expect(translateCodexNotification("item/agentMessage/delta", { delta: "hello" })).toEqual([
    { type: "text_delta", text: "hello" },
  ]);
  expect(
    translateCodexNotification("item/started", {
      item: { id: "cx-1", type: "commandExecution", command: "ls -la" },
    }),
  ).toEqual([{ type: "tool_start", id: "cx-1", name: "commandExecution", summary: "ls -la" }]);
  expect(
    translateCodexNotification("turn/completed", {
      turn: { id: "t1", status: "failed", error: { message: "bad command" } },
    }),
  ).toEqual([{ type: "error", message: "bad command" }]);
});

test("spaceCatalog resolves ADR-0030 actor display names by ID over stale snapshot", () => {
  setSpaceCatalog("sp-test", {
    members: [{ id: "u-1", name: "alice", display_name: "Alice Latest" }],
    employees: [{ id: "emp-1", name: "amadeus", display_name: "Amadeus Updated" }],
    squads: [{ id: "sq-1", name: "Core Squad Live" }],
    statuses: [],
    labels: [],
    projects: [],
  });

  expect(resolveActorName("sp-test", "employee", "emp-1", "Stale Snapshot Name")).toBe(
    "Amadeus Updated",
  );
  expect(resolveActorName("sp-test", "member", "u-1", "Old Alice")).toBe("Alice Latest");
  expect(resolveActorName("sp-test", "squad", "sq-1", "Old Squad")).toBe("Core Squad Live");
  expect(resolveActorName("sp-test", "employee", "deleted-emp", "Deleted Bot")).toBe(
    "Deleted Bot",
  );
});

test("capabilityGates enforce dual-scheme ssh:// vs awb:// rules and dual-engine validation", () => {
  expect(isWorktreeSupportedForWorkdir("awb://beatrice-client-nsh").supported).toBe(true);
  expect(isWorktreeSupportedForWorkdir("awb://default").supported).toBe(false);
  expect(isWorktreeSupportedForWorkdir("ssh://dev-227/srv/app").supported).toBe(false);

  expect(isSavepointSupportedForWorkdir("awb://beatrice-client-nsh").supported).toBe(true);
  expect(isSavepointSupportedForWorkdir("ssh://dev-227/srv/app").supported).toBe(false);

  expect(assertRequiredAgentEngine("claude-code")).toEqual({ ok: true, engine: "claude-code" });
  expect(assertRequiredAgentEngine("codex")).toEqual({ ok: true, engine: "codex" });
  expect(assertRequiredAgentEngine("pi").ok).toBe(false);
  expect(assertRequiredAgentEngine("").ok).toBe(false);

  expect(
    validateAutomationConfig({
      name: "ssh script check",
      workspaceUri: "ssh://dev-227/srv/app",
      engine: "claude-code",
      mode: "script",
      cron: "0 * * * *",
      prompt: "echo hi",
    }).ok,
  ).toBe(false);

  expect(
    validateAutomationConfig({
      name: "ssh agent check",
      workspaceUri: "ssh://dev-227/srv/app",
      engine: "codex",
      mode: "agent",
      cron: "0 * * * *",
      prompt: "check logs",
    }),
  ).toEqual({ ok: true, engine: "codex" });
});

test("sanitizeWorkspaceName and allocateUniqueWorkspaceName enforce AWB slug rules", () => {
  expect(sanitizeWorkspaceName(" My App Pack! (v2) ")).toBe("My-App-Pack-v2");
  expect(sanitizeWorkspaceName("...")).toBe("imported-workspace");
  expect(allocateUniqueWorkspaceName("demo app", ["other"])).toBe("demo-app");
  expect(allocateUniqueWorkspaceName("demo app", ["demo-app", "DEMO-APP-2"])).toBe("demo-app-3");
});

test("findSessionMatches handles case sensitivity and ordering across messages", () => {
  const sample = [
    { id: "m1", text: "Hello Mermaid diagram" },
    { id: "m2", text: "mermaid in lowercase and Mermaid again" },
  ];
  expect(findSessionMatches(sample, "", false)).toEqual([]);
  const insensitive = findSessionMatches(sample, "Mermaid", false);
  expect(insensitive.length).toBe(3);
  expect(insensitive.map((m) => m.messageId)).toEqual(["m1", "m2", "m2"]);

  const sensitive = findSessionMatches(sample, "Mermaid", true);
  expect(sensitive.length).toBe(2);
  expect(sensitive.map((m) => [m.messageId, m.start])).toEqual([
    ["m1", 6],
    ["m2", 25],
  ]);
});

test("sanitizeLogText redacts Bearer tokens and credential key-value secrets", () => {
  const raw =
    'Authorization: Bearer secret-jwt.123_abc token=tok_99 password="my pass" api_key=sk_live_42';
  const cleaned = sanitizeLogText(raw);
  expect(cleaned).not.toContain("secret-jwt.123_abc");
  expect(cleaned).not.toContain("tok_99");
  expect(cleaned).not.toContain("my pass");
  expect(cleaned).not.toContain("sk_live_42");
  expect(cleaned).toContain("Bearer [REDACTED]");
  expect(cleaned).toContain("password=[REDACTED]");
});

test("searchCommandPaletteItems filters case-insensitively across fields and caps empty query at 24", () => {
  const noop = () => undefined;
  const items: CommandPaletteItem[] = Array.from({ length: 30 }, (_, idx) => ({
    id: `item-${idx}`,
    group: "action",
    title: idx === 28 ? "Deploy NSH Bundle" : `Command ${idx}`,
    subtitle: idx === 27 ? "Worktree Helper" : `Sub ${idx}`,
    icon: "sparkles",
    keywords: idx === 26 ? "tag-release priority-urgent" : "misc",
    run: noop,
  }));

  expect(searchCommandPaletteItems("", items).length).toBe(24);
  expect(searchCommandPaletteItems("  ", items).length).toBe(24);
  expect(searchCommandPaletteItems("nsh bundle", items).map((i) => i.id)).toEqual(["item-28"]);
  expect(searchCommandPaletteItems("WORKTREE", items).map((i) => i.id)).toEqual(["item-27"]);
  expect(searchCommandPaletteItems("TAG-RELEASE", items).map((i) => i.id)).toEqual(["item-26"]);
});

test("visibleBackgroundTasks strictly excludes kind === agent rows per AWB hide list", () => {
  const rows = visibleBackgroundTasks([
    { id: "t1", title: "Build", kind: "command", status: "running", startedAt: "now" },
    { id: "t2", title: "Subagent", kind: "agent", status: "running", startedAt: "now" },
    { id: "t3", title: "Pipeline", kind: "workflow", status: "completed", startedAt: "1m" },
  ]);
  expect(rows.map((r) => r.id)).toEqual(["t1", "t3"]);
  expect(rows.some((r) => r.kind === "agent")).toBe(false);
});

import {
  deriveSpaceSlug,
  normalizeSpacePrefix,
  SPACE_SLUG_RE,
  validateEmployeeCreateInput,
} from "../state/teamSpaceSettingsStore";
import { fromTeamEmployeeWireEngine, toTeamEmployeeWireEngine } from "../transport/teamClient";

test("buildSkillDraftFromSession sanitizes kebab-case slug and builds structured SKILL.md", () => {
  const draft = buildSkillDraftFromSession(
    "NSH Parity & Test Fix! (v2)",
    "Keep dual-engine invariants verified",
    [
      { role: "user", content: "Check protocol tests and fix edge cases." },
      { role: "assistant", content: "Verified awb:// and ssh:// gates with 100% pass rate." },
    ],
  );
  expect(draft.name).toBe("nsh-parity-test-fix-v2");
  expect(draft.content).toContain("name: nsh-parity-test-fix-v2");
  expect(draft.content).toContain("Keep dual-engine invariants verified");
  expect(draft.content).toContain("## Distilled Steps");

  const cjkFallback = buildSkillDraftFromSession("纯中文会话标题", null, []);
  expect(cjkFallback.name).toBe("learned-session-skill");
});

test("deriveSpaceSlug and normalizeSpacePrefix enforce Control Plane space creation contracts", () => {
  expect(deriveSpaceSlug("AI Platform Core")).toBe("ai-platform-core");
  expect(deriveSpaceSlug("  Beatrice / NSH 2.0!! ")).toBe("beatrice-nsh-2-0");
  const cjkSlug = deriveSpaceSlug("核心研发空间");
  expect(SPACE_SLUG_RE.test(cjkSlug)).toBe(true);
  expect(cjkSlug.startsWith("space-")).toBe(true);

  expect(normalizeSpacePrefix("inf-ra_01", "ai-platform")).toBe("INFRA01");
  expect(normalizeSpacePrefix("", "ai-platform")).toBe("AIPL");
});

import { groupIssuesBySwimlane, previewCronLocal } from "../state/teamWaveCStore";

test("validateEmployeeCreateInput and wire engine mapping enforce dual-engine Team employee contracts", () => {
  expect(validateEmployeeCreateInput({ name: "", engine: "claude-code", model: "claude-sonnet-4-6" }).ok).toBe(false);
  expect(validateEmployeeCreateInput({ name: "Reviewer", engine: "claude-code", model: "" }).ok).toBe(false);
  expect(validateEmployeeCreateInput({ name: "Reviewer", engine: "codex", model: "gpt-5.4" }).ok).toBe(true);

  expect(toTeamEmployeeWireEngine("claude-code")).toBe("claude");
  expect(toTeamEmployeeWireEngine("codex")).toBe("codex");
  expect(fromTeamEmployeeWireEngine("claude")).toBe("claude-code");
  expect(fromTeamEmployeeWireEngine("claude-code")).toBe("claude-code");
  expect(fromTeamEmployeeWireEngine("codex")).toBe("codex");
});

test("groupIssuesBySwimlane groups by assignee and sorts by priority weight", () => {
  const lanes = groupIssuesBySwimlane([
    { id: "1", space_id: "s1", identifier: "B-1", title: "Low task", status_name: "Open", priority: "low", assignee_name: "Alice", updated_at: "" },
    { id: "2", space_id: "s1", identifier: "B-2", title: "Urgent task", status_name: "Open", priority: "urgent", assignee_name: "Alice", updated_at: "" },
    { id: "3", space_id: "s1", identifier: "B-3", title: "Other", status_name: "Open", priority: "medium", assignee_name: "Bob", updated_at: "" },
  ]);
  expect(lanes.length).toBe(2);
  expect(lanes[0].lane).toBe("Alice");
  expect(lanes[0].items.map((i) => i.id)).toEqual(["2", "1"]);
});

import { aggregateOperatorUsage, searchSettingsSections } from "../state/settingsWaveDStore";

test("previewCronLocal validates 5-field cron expressions and generates deterministic previews", () => {
  expect(previewCronLocal("invalid").valid).toBe(false);
  const ok = previewCronLocal("30 9 * * 1-5", 3);
  expect(ok.valid).toBe(true);
  expect(ok.runs.length).toBe(3);
  expect(ok.runs[0]).toContain("09:30 UTC");
});

test("searchSettingsSections finds deep AWB sub-sections and strictly excludes hidden features", () => {
  expect(searchSettingsSections("transcript").some((s) => s.tab === "about")).toBe(true);
  expect(searchSettingsSections("compact").some((s) => s.id === "chat-density")).toBe(true);
  expect(searchSettingsSections("team_solo").some((s) => s.tab === "general")).toBe(true);

  // Strictly empty for AWB-隐藏清单.md excluded features
  for (const hidden of ["im-bot", "voice", "billing", "feishu", "wechat", "slack", "keep awake", "lsp", "cshare", "svn"]) {
    expect(searchSettingsSections(hidden)).toEqual([]);
  }
});

test("aggregateOperatorUsage filters by engine and computes sorted model percentages", () => {
  const records = [
    { id: "1", date: "2026-12-11", engine: "claude-code" as const, model: "claude-sonnet-4-6", inputTokens: 600, outputTokens: 400, costUsd: 0.2 },
    { id: "2", date: "2026-12-11", engine: "codex" as const, model: "gpt-5.4", inputTokens: 200, outputTokens: 300, costUsd: 0.1 },
  ];
  const all = aggregateOperatorUsage(records, "all");
  expect(all.totalTokens).toBe(1500);
  expect(all.byModel[0].model).toBe("claude-sonnet-4-6");
  expect(all.byModel[0].percent).toBe(67);

  const codexOnly = aggregateOperatorUsage(records, "codex");
  expect(codexOnly.totalTokens).toBe(500);
  expect(codexOnly.byModel.length).toBe(1);
  expect(codexOnly.byModel[0].percent).toBe(100);
});

import { BeatriceStore } from "beatrice-native";
import {
  accountNamespace,
  deletePersistedRealSession,
  hydrateRealAccountState,
  persistRealAccountState,
} from "../state/persistence";
import {
  buildAutopilotCreateWireBody,
  buildGoalCreateWireBody,
  buildIssuePatchWireBody,
  buildSquadCreateWireBody,
  statusNameToWireKey,
} from "../transport/teamClient";

test("Team REST wire payload builders match verified Beatrice Control Plane contracts", () => {
  const statuses = [
    { id: "st-1", key: "todo", name: "Open", category: "unstarted" },
    { id: "st-2", key: "in_progress", name: "In Progress", category: "started" },
    { id: "st-3", key: "qa_review", name: "QA Review", category: "started" },
  ];
  expect(statusNameToWireKey("In Progress", statuses)).toBe("in_progress");
  expect(statusNameToWireKey("QA Review", statuses)).toBe("qa_review");
  expect(statusNameToWireKey("Done")).toBe("done");

  const issuePatch = buildIssuePatchWireBody({ status_name: "In Progress", priority: "urgent", revision: 4 }, statuses);
  expect(issuePatch).toEqual({ status: "in_progress", priority: "urgent", revision: 4 });
  expect("status_name" in issuePatch).toBe(false);

  const goalBody = buildGoalCreateWireBody({ title: "Ship NSH Parity", summary: "All 6 gates green" }, "usr-42");
  expect(goalBody).toEqual({
    objective: "Ship NSH Parity",
    done_when: "All 6 gates green",
    owner_type: "member",
    owner_id: "usr-42",
    due_date: null,
    token_budget: null,
  });

  const apBody = buildAutopilotCreateWireBody(
    { name: "Nightly Audit", schedule: "0 2 * * *", prompt: "Run parity audit", assignee_id: "emp-1" },
    "usr-42",
  );
  expect(apBody.title).toBe("Nightly Audit");
  expect(apBody.description).toBe("Run parity audit");
  expect(apBody.assignee_type).toBe("employee");
  expect(apBody.assignee_id).toBe("emp-1");
  expect(apBody.execution_mode).toBe("create_issue");
  expect(Array.isArray(apBody.triggers)).toBe(true);
  expect((apBody.triggers as Array<Record<string, unknown>>)[0]).toEqual({
    kind: "schedule",
    cron_expression: "0 2 * * *",
    timezone: "Asia/Shanghai",
  });

  const squadBody = buildSquadCreateWireBody({ name: "Core Squad", description: "Parity team" }, "emp-1");
  expect(squadBody).toEqual({
    name: "Core Squad",
    description: "Parity team",
    leader_id: "emp-1",
    avatar: "",
  });
  expect("member_ids" in squadBody).toBe(false);
});

test("Claude and Codex runtime wire builders forward effort, fastMode, and systemPrompt cleanly", () => {
  const claudeDefault = buildClaudeQueryStartParams({
    awbSessionId: "s-1",
    cwd: "/ws/demo",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    fastMode: false,
  });
  expect(claudeDefault.env).toEqual({});
  expect(claudeDefault.extraOptions).toEqual({ includePartialMessages: true });
  expect("systemPrompt" in claudeDefault).toBe(false);

  const claudeFull = buildClaudeQueryStartParams({
    awbSessionId: "s-1",
    cwd: "/ws/demo",
    model: "claude-sonnet-4-6",
    permissionMode: "plan",
    effort: "high",
    fastMode: true,
    userSystemPrompt: "Always write concise Chinese summaries.",
  });
  expect(claudeFull.extraOptions).toEqual({
    includePartialMessages: true,
    effort: "high",
    settings: { fastMode: true },
  });
  expect(claudeFull.systemPrompt).toEqual({
    type: "preset",
    preset: "claude_code",
    append: "Always write concise Chinese summaries.",
  });

  const codexLegacy = buildCodexThreadParams({
    model: "gpt-5",
    cwd: "/ws/demo",
    permissionMode: "default",
    awbSessionId: "s-2",
    fastMode: false,
  });
  expect("model" in codexLegacy).toBe(false);
  expect("serviceTier" in codexLegacy).toBe(false);

  const codexFast = buildCodexThreadParams({
    model: "gpt-5.4",
    cwd: "/ws/demo",
    permissionMode: "acceptEdits",
    awbSessionId: "s-2",
    fastMode: true,
    userSystemPrompt: "Use strict TypeScript.",
  });
  expect(codexFast.model).toBe("gpt-5.4");
  expect(codexFast.serviceTier).toBe("fast");
  expect(codexFast.developerInstructions).toBe("Use strict TypeScript.");

  const codexTurn = buildCodexTurnStartParams({
    threadId: "thr-1",
    text: "Check parity",
    cwd: "/ws/demo",
    model: "gpt-5.4",
    permissionMode: "default",
    effort: "high",
    fastMode: true,
  });
  expect(codexTurn.effort).toBe("high");
  expect(codexTurn.serviceTier).toBe("fast");
});

test("Real-mode SQLite persistence isolates accounts and hydrates sessions, resumeIds, and messages across cold restart", async () => {
  const store = BeatriceStore.openPath(":memory:");
  const wsList = [{ id: "ws-1", name: "ws-1", kind: "awb" as const, rootUri: "awb://ws-1", updatedAt: 100 }];
  const ownerA = accountNamespace({ controlPlaneUrl: "https://cp.example.com/", username: "alice" });
  const ownerB = accountNamespace({ controlPlaneUrl: "https://cp.example.com", username: "bob" });

  const sessA = {
    id: "sess-a1",
    workspaceId: "ws-1",
    title: "Alice Session",
    engine: "claude-code" as const,
    model: "claude-sonnet-4-6",
    permissionMode: "plan" as const,
    pinned: true,
    serverSessionId: "srv-sess-a1",
    resumeId: "sdk-resume-a1",
    effort: "high",
    fastMode: true,
    updatedAt: 200,
  };
  const msgA = {
    id: "msg-a1",
    sessionId: "sess-a1",
    role: "assistant" as const,
    content: "Hydrated answer",
    thinking: "Checked contract",
    createdAt: 210,
  };
  const sessB = {
    id: "sess-b1",
    workspaceId: "ws-1",
    title: "Bob Private Session",
    engine: "codex" as const,
    model: "gpt-5.4",
    permissionMode: "default" as const,
    pinned: false,
    serverSessionId: "srv-sess-b1",
    updatedAt: 220,
  };

  persistRealAccountState(ownerA, store, [sessA], { "sess-a1": [msgA] });
  persistRealAccountState(ownerB, store, [sessB], { "sess-b1": [] });

  const restoredA = await hydrateRealAccountState(ownerA, store, wsList);
  expect(restoredA?.sessions.map((s) => s.id)).toEqual(["sess-a1"]);
  expect(restoredA?.sessions[0].serverSessionId).toBe("srv-sess-a1");
  expect(restoredA?.sessions[0].resumeId).toBe("sdk-resume-a1");
  expect(restoredA?.sessions[0].effort).toBe("high");
  expect(restoredA?.sessions[0].fastMode).toBe(true);
  expect(restoredA?.messagesBySession["sess-a1"]?.[0].thinking).toBe("Checked contract");

  const restoredB = await hydrateRealAccountState(ownerB, store, wsList);
  expect(restoredB?.sessions.map((s) => s.id)).toEqual(["sess-b1"]);

  deletePersistedRealSession(ownerA, store, "sess-a1", [], {});
  const afterDeleteA = await hydrateRealAccountState(ownerA, store, wsList);
  expect(afterDeleteA).toBe(null);
});

test("P1 Claude & Codex wire contracts: checkpointing, steer, approvals, rewind, sticky plan mode, custom MCP", () => {
  const customServers = [
    {
      id: "custom_linear",
      name: "linear",
      transport: "http" as const,
      url: "https://mcp.linear.app/mcp",
      bearerToken: "tok-abc",
      enabled: true,
    },
    {
      id: "custom_local",
      name: "local-tool",
      transport: "stdio" as const,
      command: "npx",
      args: ["-y", "mcp-server"],
      enabled: true,
    },
    {
      id: "custom_disabled",
      name: "disabled",
      transport: "http" as const,
      url: "https://disabled.invalid",
      enabled: false,
    },
  ];
  const claudeMcp = buildClaudeCustomMcpWire(customServers);
  expect(Object.keys(claudeMcp)).toEqual(["custom_linear", "custom_local"]);
  expect((claudeMcp.custom_linear.headers as Record<string, string>).Authorization).toBe("Bearer tok-abc");

  const codexMcp = buildCodexCustomMcpConfigOverrides(customServers);
  expect(codexMcp["mcp_servers.custom_linear.url"]).toBe("https://mcp.linear.app/mcp");
  expect(codexMcp["mcp_servers.custom_local.url"]).toBeUndefined();

  const claudeStart = buildClaudeQueryStartParams({
    awbSessionId: "srv-1",
    cwd: "/srv/ws",
    model: "claude-sonnet-4-6",
    permissionMode: "default",
    forkSession: true,
    resumeSessionAt: "u-uuid-1",
    mcpServers: claudeMcp,
  });
  expect(claudeStart.enableFileCheckpointing).toBe(true);
  expect(claudeStart.captureFileChanges).toBe(true);
  expect(claudeStart.forkSession).toBe(true);
  expect(claudeStart.resumeSessionAt).toBe("u-uuid-1");
  expect((claudeStart.mcpServers as Record<string, unknown>).custom_linear).toBeTruthy();

  const steer = buildClaudeSteerParams("srv-1", "Pivot to tests", "u-steer-1");
  expect((steer.message as Record<string, unknown>).parent_tool_use_id).toBeNull();
  expect((steer.message as Record<string, unknown>).uuid).toBe("u-steer-1");

  const askReply = buildClaudeApprovalResponse("ask_user_question", {
    behavior: "allow",
    answers: { "Scope?": "All" },
  });
  expect(askReply.kind).toBe("ask_user_question");
  expect((askReply.answers as Record<string, string>)["Scope?"]).toBe("All");

  const planReply = buildClaudeApprovalResponse("plan_review", {
    behavior: "allow",
    editedPlan: "# Approved Plan",
  });
  expect(planReply.kind).toBe("plan_review");
  expect(planReply.behavior).toBe("allow");
  expect(planReply.editedPlan).toBe("# Approved Plan");

  const rewind = buildClaudeRewindParams("srv-1", "u-uuid-1", true);
  expect(rewind).toEqual({ sessionId: "srv-1", userUuid: "u-uuid-1", dryRun: true });

  const codexThread = buildCodexThreadParams({
    model: "gpt-5.4",
    cwd: "/srv/ws",
    permissionMode: "default",
    awbSessionId: "srv-2",
    configOverrides: codexMcp,
  });
  expect((codexThread.config as Record<string, unknown>)["mcp_servers.custom_linear.url"]).toBe(
    "https://mcp.linear.app/mcp",
  );

  // Sticky collaborationMode: exiting plan emits explicit default mode
  const exitPlanTurn = buildCodexTurnStartParams({
    threadId: "th-1",
    text: "Implement now",
    cwd: "/srv/ws",
    model: "gpt-5.4",
    permissionMode: "default",
    hadPlanMode: true,
  });
  expect((exitPlanTurn.collaborationMode as { mode: string }).mode).toBe("default");

  const codexSteer = buildCodexTurnSteerParams("th-1", "turn-9", "Check edge cases");
  expect(codexSteer.expectedTurnId).toBe("turn-9");

  // Codex requestUserInput refuses isSecret questions with empty answers[]
  const codexInputResp = buildCodexUserInputResponse(
    [
      { id: "q1", question: "Mode?", options: [], isSecret: false },
      { id: "q2", question: "API Key?", options: [], isSecret: true },
    ],
    { q1: "Fast", q2: "sk-secret" },
  );
  expect(codexInputResp.answers.q1.answers).toEqual(["Fast"]);
  expect(codexInputResp.answers.q2.answers).toEqual([]);

  // Claude TodoWrite + system task_started translation
  const todoEvents = translateClaudeEvent({
    type: "assistant",
    message: {
      content: [
        {
          type: "tool_use",
          id: "tu-todo",
          name: "TodoWrite",
          input: { todos: [{ content: "Ship P1", status: "in_progress" }] },
        },
      ],
    },
  });
  expect(todoEvents.some((e) => e.type === "todo_update")).toBe(true);

  const taskEvents = translateClaudeEvent({
    type: "system",
    subtype: "task_started",
    task_id: "bg-bash-1",
    task_type: "local_bash",
    description: "Run cargo test",
  });
  expect(taskEvents[0]?.type).toBe("agent_task_update");
});

test("P1 Solo interactions, Orca hard limit, Scheduler hooks, Right Sidebar git/terminal/webview, Team blockers, and Settings shortcuts", () => {
  // Ask wizard filters free-text 'Other'/'其他' option
  const filtered = visibleAskOptions([
    { label: "Option A" },
    { label: "Other" },
    { label: "其他" },
  ]);
  expect(filtered.map((o) => o.label)).toEqual(["Option A"]);
  expect(encodeAskAnswer(["A", "B"], "Custom", true)).toBe(JSON.stringify(["A", "B", "Custom"]));

  // Plan outline & unified diff parsing + batched git apply
  const headings = extractPlanOutline("# Root\n## Step 1\n### Detail");
  expect(headings.map((h) => h.text)).toEqual(["Root", "Step 1", "Detail"]);
  const rawDiff =
    "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n a\n+b\n";
  const diffFiles = parseUnifiedDiffFiles(rawDiff);
  expect(diffFiles[0].path).toBe("src/a.ts");
  expect(diffFiles[0].insertions).toBe(1);
  const applyCmds = buildBatchedGitApplyCommands(rawDiff, true);
  expect(applyCmds[0].argv).toContain("-R");

  // Session branch tree hierarchy
  const tree = buildSessionBranchTree(
    [
      { id: "s1", workspaceId: "w1", title: "Root", engine: "claude-code", model: "claude-sonnet-4-6", permissionMode: "default", pinned: false, updatedAt: 1 },
      { id: "s2", workspaceId: "w1", title: "Fork", engine: "claude-code", model: "claude-sonnet-4-6", permissionMode: "default", pinned: false, updatedAt: 2 },
    ],
    { s2: { parentSessionId: "s1", forkedAtMessageId: "m1" } },
    "s2",
  );
  expect(tree?.session.id).toBe("s1");
  expect(tree?.children[0]?.session.id).toBe("s2");
  expect(tree?.children[0]?.depth).toBe(1);

  // Orca hard limit 8 & worker cannot nest
  const leadId = "sess-orca-test";
  endOrcaTeam(leadId);
  expect(startOrcaTeam(leadId).ok).toBe(true);
  let firstWorkerSessionId = "";
  for (let i = 1; i <= ORCA_HARD_LIMIT; i += 1) {
    const res = createOrcaWorker(leadId, {
      label: `w${i}`,
      role: "worker",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
    });
    expect(res.ok).toBe(true);
    if (res.ok && i === 1) firstWorkerSessionId = res.worker.sessionId;
  }
  const overLimit = createOrcaWorker(leadId, {
    label: "w9",
    role: "worker",
    engine: "claude-code",
    model: "claude-sonnet-4-6",
  });
  expect(overLimit.ok).toBe(false);
  const nested = startOrcaTeam(firstWorkerSessionId);
  expect(nested.ok).toBe(false);
  endOrcaTeam(leadId);

  // Scheduler pre-run hook exit classification (0 pass, 2 skip, non-zero/timeout fail)
  expect(classifyPreRunHookExit(0, false)).toBe("passed");
  expect(classifyPreRunHookExit(2, false)).toBe("skipped");
  expect(classifyPreRunHookExit(1, false)).toBe("failed");
  expect(classifyPreRunHookExit(0, true)).toBe("failed");

  // Right Sidebar Git argv builders, Terminal workspace scoping, Browser comments
  expect(buildGitStageArgv("src/app.ts")).toEqual(["add", "--", ":(top,literal)src/app.ts"]);
  expect(buildGitUnstageArgv("src/app.ts")).toEqual([
    "restore",
    "--staged",
    "--",
    ":(top,literal)src/app.ts",
  ]);
  expect(buildGitDiscardArgv("new.ts", true)).toEqual(["clean", "-fdq", "--", ":(literal)new.ts"]);
  expect(buildGitDiscardArgv("old.ts", false)).toEqual(["restore", "--", ":(top,literal)old.ts"]);
  const commitCmds = buildGitCommitCommands("feat: ship P1", true);
  expect(commitCmds.map((c) => c.argv[0])).toEqual(["add", "commit", "rev-parse"]);
  expect(buildGitPushArgv("origin", "main", false)).toEqual([
    "push",
    "--porcelain",
    "--set-upstream",
    "origin",
    "refs/heads/main:refs/heads/main",
  ]);
  expect(terminalWorkspaceKey("awb://ws-alpha")).toBe("awb://ws-alpha");
  expect(
    formatBrowserCommentsForSend(
      [
        {
          id: "c1",
          markerNumber: 1,
          kind: "element",
          pageUrl: "https://example.test",
          themeVariant: "dark",
          targetSelector: ".cta",
          targetTag: "button",
          comment: "Center button",
          createdAt: 1,
        },
      ],
      "Please fix",
    ),
  ).toContain(".cta");

  // Team Blocked-On wire contract & Settings MCP/Shortcut validation
  const blockIssues = buildBlockedOnPatchBody({ mode: "issues", issueIds: ["iss-1"], expectedRevision: 4 });
  expect(blockIssues).toEqual({ status: "blocked", unblock: { issue_ids: ["iss-1"] }, expected_revision: 4 });
  const blockActor = buildBlockedOnPatchBody({
    mode: "actor",
    ownerType: "member",
    ownerId: "u-9",
    ask: "Approve deploy",
    expectedRevision: 5,
  });
  expect((blockActor.unblock as Record<string, unknown>).ask).toBe("Approve deploy");
  expect(buildBlockedOnPatchBody({ mode: "clear", expectedRevision: 6 }).unblock).toBeNull();

  expect(sanitizeCustomMcpId("Linear MCP!")).toBe("custom_linear_mcp");
  expect(isSystemReservedShortcut("Mod+Q")).toBe(true);
  expect(isSystemReservedShortcut("Mod+Shift+K")).toBe(false);
  expect(findShortcutConflict("toggle-sidebar", "Mod+K", {})?.id).toBe("command-palette");
  expect(findShortcutConflict("browser-focus-url", "C", {})).toBeNull();
});

test("Maker-Checker wire contracts: Claude query/start & task_updated, Codex collaborationMode, workflow_progress, Team wakeup/properties, and SSH Orca gate", async () => {
  // C1: Claude query/start includes env: {} and extraOptions.includePartialMessages: true
  const claudeStart = buildClaudeQueryStartParams({
    awbSessionId: "sess-mc-1",
    cwd: "/srv/ws",
    model: "claude-sonnet-4-6",
    permissionMode: "acceptEdits",
    forkSession: true,
    resumeId: "sdk-1",
    resumeSessionAt: "asst-9",
  });
  expect(claudeStart.env).toEqual({});
  expect((claudeStart.extraOptions as Record<string, unknown>).includePartialMessages).toBe(true);
  expect(claudeStart.forkSession).toBe(true);
  expect(claudeStart.resumeSessionAt).toBe("asst-9");

  // C2: Claude task_updated reads msg.patch, ignores description-only updates, and keeps subagents out of backgroundTasks
  const ignoredPatch = translateClaudeEvent({
    type: "system",
    subtype: "task_updated",
    task_id: "sub-mc-1",
    patch: { description: "Just updating title" },
  });
  expect(ignoredPatch).toEqual([]);

  const startedEvents = translateClaudeEvent({
    type: "system",
    subtype: "task_started",
    task_id: "sub-mc-1",
    tool_use_id: "tu-99",
    task_type: "in_process_teammate",
    description: "Audit wire contracts",
  });
  expect(startedEvents.length).toBe(1);
  expect(startedEvents[0].type).toBe("agent_task_update");

  const updatedEvents = translateClaudeEvent({
    type: "system",
    subtype: "task_updated",
    task_id: "sub-mc-1",
    patch: { status: "completed", description: "Audit complete" },
  });
  expect(updatedEvents.length).toBe(1);
  if (updatedEvents[0].type === "agent_task_update") {
    expect(updatedEvents[0].update.status).toBe("completed");
    expect(updatedEvents[0].update.description).toBe("Audit complete");
  }

  subagentRuns.set([]);
  backgroundTasks.set([]);
  applyLiveAgentTaskUpdate({
    provider: "claude-code",
    taskId: "sub-mc-1",
    taskType: "local_agent",
    description: "Subagent started",
    status: "running",
  });
  applyLiveAgentTaskUpdate({
    provider: "claude-code",
    taskId: "sub-mc-1",
    description: "Subagent finished",
    status: "completed",
  });
  expect(subagentRuns().find((r) => r.id === "sub-mc-1")?.status).toBe("completed");
  expect(backgroundTasks().some((t) => t.id === "sub-mc-1")).toBe(false);

  // C4: Codex collaborationMode always sets developer_instructions: null and settings.model
  const codexPlanTurn = buildCodexTurnStartParams({
    threadId: "th-1",
    cwd: "/srv/ws",
    text: "Plan this refactor",
    permissionMode: "plan",
    model: "gpt-5.4",
    effort: "high",
    hadPlanMode: false,
  });
  const cm = codexPlanTurn.collaborationMode as { mode: string; settings: Record<string, unknown> };
  expect(cm.mode).toBe("plan");
  expect(cm.settings.developer_instructions).toBeNull();
  expect(cm.settings.model).toBe("gpt-5.4");
  expect(cm.settings.reasoning_effort).toBe("high");

  const codexDefaultAfterPlan = buildCodexTurnStartParams({
    threadId: "th-1",
    cwd: "/srv/ws",
    text: "Implement now",
    permissionMode: "acceptEdits",
    model: "",
    hadPlanMode: true,
  });
  const cmDefault = codexDefaultAfterPlan.collaborationMode as {
    mode: string;
    settings: Record<string, unknown>;
  };
  expect(cmDefault.mode).toBe("default");
  expect(cmDefault.settings.developer_instructions).toBeNull();
  expect(cmDefault.settings.model).toBe("gpt-5.4");

  // C5, C6, C7: workflow_progress_get agents/phases, wakeup customized number, property archived_at normalization
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/rpc")) {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as { method?: string };
        if (parsed.method === "workflow_progress_get") {
          return new Response(
            JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              result: {
                progress: {
                  agents: [{ id: "ag-1", label: "Wire Auditor", phaseTitle: "Audit", state: "done" }],
                  phases: [{ id: "ph-1", title: "Verify REST", status: "running" }],
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
      }
      if (url.includes("/system-wakeups/child_done")) {
        return new Response(
          JSON.stringify({ builtin_instruction: "Built-in wakeup", customized: 3, instruction_max_bytes: 2000 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/properties")) {
        return new Response(
          JSON.stringify([
            {
              id: "p1",
              name: "Priority Wave",
              type: "select",
              archived_at: "2026-12-10T00:00:00Z",
              config: { options: [{ name: "Wave 1" }] },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const fakeCreds = {
      controlPlaneUrl: "https://control.test",
      userId: "u-1",
      username: "tester",
      displayName: "Tester",
      nodeId: "node-1",
      nodeUrl: "https://node.test",
      nodeAccessToken: "tok-n",
      nodeExpiresAt: Date.now() + 60_000,
    };

    const wfSteps = await fetchWorkflowProgress(fakeCreds, "sess-1", "task-1");
    expect(wfSteps.length).toBe(1);
    expect(wfSteps[0].step).toContain("Wire Auditor");
    expect(wfSteps[0].status).toBe("done");

    const wakeup = await fetchSpaceSystemWakeupConfig(fakeCreds, "sp-1");
    expect(wakeup.customized).toBe(3);

    const props = await fetchSpaceProperties(fakeCreds, "sp-1");
    expect(props[0].archived).toBe(true);
    expect(props[0].config?.options?.[0].name).toBe("Wave 1");
  } finally {
    globalThis.fetch = origFetch;
  }

  // C10: Orca worktree creation is rejected on ssh:// workspaces
  const sshOrcaRes = await createOrcaWorkerWithRuntime(
    "lead-ssh-mc",
    {
      label: "ssh-worker",
      role: "Remote Worker",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      worktreeBranch: "feat/ssh-wt",
    },
    {
      mode: "real",
      creds: null,
      workspaceRootUri: "ssh://dev-227/srv/app",
    },
  );
  expect(sshOrcaRes.ok).toBe(false);
});

test("clearExtrasForRealMode empties demo seeds while applyLiveAgentTaskUpdate populates live tasks", () => {
  resetRightSidebarExtrasDemo();
  expect(subagentRuns().length).toBeGreaterThan(0);
  expect(backgroundTasks().length).toBeGreaterThan(0);

  clearExtrasForRealMode();
  expect(subagentRuns()).toEqual([]);
  expect(backgroundTasks()).toEqual([]);

  applyLiveAgentTaskUpdate({
    taskId: "live-sub-1",
    provider: "codex",
    taskType: "local_agent",
    status: "running",
    summary: "Auditing contracts",
  });
  expect(subagentRuns().length).toBe(1);
  expect(subagentRuns()[0].id).toBe("live-sub-1");
  expect(visibleBackgroundTasks().length).toBe(0);

  applyLiveAgentTaskUpdate({
    taskId: "live-bg-1",
    provider: "claude-code",
    taskType: "local_bash",
    status: "running",
    summary: "cargo test",
    outputFile: "tasks/live-bg-1.output",
  });
  expect(visibleBackgroundTasks().length).toBe(1);
  expect(visibleBackgroundTasks()[0].outputFile).toBe("tasks/live-bg-1.output");

  resetRightSidebarExtrasDemo();
});

test("P2 Node RPCs, Control Plane /me/* usage REST, and Team P2 REST wire contracts", async () => {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  const origFetch = globalThis.fetch;
  const fakeCreds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-p2",
    username: "parity-tester",
    displayName: "Parity Tester",
    nodeId: "node-p2",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-p2",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      let parsedBody: unknown = undefined;
      if (typeof init?.body === "string") {
        try {
          parsedBody = JSON.parse(init.body);
        } catch {
          parsedBody = init.body;
        }
      } else if (init?.body) {
        parsedBody = "<binary>";
      }
      calls.push({ method, url, body: parsedBody });

      if (url.endsWith("/me/usage-history")) {
        return new Response(
          JSON.stringify({
            result: {
              daily_by_engine_model: [
                { day: "2026-12-11", engine: "claude-code", model: "claude-opus-4-6", input: 100, output: 50, cache_read: 0, cache_creation: 0, total: 150 },
              ],
              errors: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/usage-task-ranking")) {
        return new Response(
          JSON.stringify({
            result: { tasks: [{ session_id: "s-1", total: 150 }], coverage_start: "2026-12-01", errors: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/usage-task-totals")) {
        return new Response(
          JSON.stringify({ result: { totals: { "s-1": 4200 }, errors: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/node-usage/access")) {
        return new Response(
          JSON.stringify({ result: { allowed: true } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/me/node-usage")) {
        return new Response(
          JSON.stringify({ result: { members: [{ user_id: "u-1", display_name: "Alice" }], errors: [] } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/fs/upload")) {
        return new Response(
          JSON.stringify({ result: { path: "uploads/.skill-package-mock.zip", size: 4, written: true } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/employees/emp-1/revisions")) {
        return new Response(
          JSON.stringify({ revisions: [{ id: "rev-1", summary: "v1" }], has_more: false, next_cursor: null }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/rpc")) {
        const rpc = parsedBody as { method: string; params: Record<string, unknown> };
        if (rpc.method === "workspace_get") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { path: "/data/operators/u-p2/workspaces/default" } }), { status: 200 });
        }
        if (rpc.method === "claude_subscription_usage") {
          return new Response(
            JSON.stringify({ jsonrpc: "2.0", id: 1, result: { available: true, configured: true, fiveHour: { utilization: 18 } } }),
            { status: 200 },
          );
        }
        if (rpc.method === "codex_subscription_usage") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { available: true, planType: "pro" } }), { status: 200 });
        }
        if (rpc.method === "image_tool_attach") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { available: true } }), { status: 200 });
        }
        if (rpc.method === "skill_install_package") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { installed: true, name: "demo-skill", path: "/skills/demo-skill" } }), { status: 200 });
        }
        if (rpc.method === "plugin_install_package") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { installed: true, name: "demo-plugin" } }), { status: 200 });
        }
        if (rpc.method === "worktree_remove") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { removed: true } }), { status: 200 });
        }
        if (rpc.method === "worktree_restore") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { state: "present", branch: "feat/wt-1" } }), { status: 200 });
        }
        if (rpc.method === "git_check_ignore") {
          return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { paths: ["dist/"], truncated: false } }), { status: 200 });
        }
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: {} }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, id: "res-1", status: "accepted" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    // 1. Control Plane /me/* usage REST (NOT Node /rpc!) + { result } envelope unwrapping
    const hist = await fetchPersonalUsageHistory(fakeCreds, 14);
    expect(hist.daily_by_engine_model.length).toBe(1);
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/usage-history");
    expect(calls[calls.length - 1].body).toEqual({ days: 14 });

    const rank = await fetchPersonalUsageTaskRanking(fakeCreds, "2026-12-01", "2026-12-12");
    expect(rank.tasks[0].session_id).toBe("s-1");
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/usage-task-ranking");

    const totals = await fetchPersonalUsageTaskTotals(fakeCreds, ["s-1"], "2026-12-01", "2026-12-12");
    expect(totals.totals["s-1"]).toBe(4200);
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/usage-task-totals");

    const access = await checkNodeUsageAccess(fakeCreds);
    expect(access.allowed).toBe(true);
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/node-usage/access");

    await fetchNodeUsage(fakeCreds, { view: "quota" });
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/me/node-usage");
    expect(calls[calls.length - 1].body).toEqual({ view: "quota" });

    // 2. Node P2 RPCs: subscription usage, image_tool_attach, skill/plugin install, worktree & git_check_ignore
    const claudeSub = await fetchClaudeSubscriptionUsage(fakeCreds, true);
    expect(claudeSub.available).toBe(true);
    expect((calls[calls.length - 1].body as { method: string; params: Record<string, unknown> }).params).toEqual({ force: true });

    const codexSub = await fetchCodexSubscriptionUsage(fakeCreds);
    expect(codexSub.available).toBe(true);

    const imgAttach = await probeImageToolAttach(fakeCreds);
    expect(imgAttach.available).toBe(true);

    const skillRes = await installSkillPackage(fakeCreds, {
      archiveBytes: new Uint8Array([80, 75, 3, 4]),
      overwrite: true,
      name: "demo-skill",
    });
    expect(skillRes.installed).toBe(true);
    expect(calls.some((c) => c.url.includes("/fs/upload") && c.method === "POST")).toBe(true);
    expect(
      calls.some(
        (c) =>
          c.url.endsWith("/rpc") &&
          (c.body as { method?: string })?.method === "skill_install_package" &&
          (c.body as { params?: { archive_path?: string } })?.params?.archive_path ===
            "/data/operators/u-p2/workspaces/default/uploads/.skill-package-mock.zip",
      ),
    ).toBe(true);
    expect(
      calls.some((c) => c.url.endsWith("/rpc") && (c.body as { method?: string })?.method === "fs_delete"),
    ).toBe(true);

    const pluginRes = await installPluginPackage(fakeCreds, {
      agent: "claude-code",
      archiveBase64: "UEsDBA==",
      overwrite: false,
      name: "demo-plugin",
    });
    expect(pluginRes.installed).toBe(true);
    expect((calls[calls.length - 1].body as { params: Record<string, unknown> }).params).toEqual({
      agent: "claude-code",
      archive_base64: "UEsDBA==",
      overwrite: false,
      name: "demo-plugin",
    });

    // ssh:// capability gate rejection for worktree & git_check_ignore
    let sshRejected = false;
    try {
      await worktreeRemove(fakeCreds, "ssh://dev-227/srv/app", "wt-1");
    } catch {
      sshRejected = true;
    }
    expect(sshRejected).toBe(true);

    let sshRestoreRejected = false;
    try {
      await worktreeRestore(fakeCreds, "ssh://dev-227/srv/app", "wt-1", true);
    } catch {
      sshRestoreRejected = true;
    }
    expect(sshRestoreRejected).toBe(true);

    let defaultWsRejected = false;
    try {
      await worktreeRemove(fakeCreds, "awb://default", "wt-1");
    } catch {
      defaultWsRejected = true;
    }
    expect(defaultWsRejected).toBe(true);

    const sshIgnore = await checkGitIgnoredPaths(fakeCreds, "ssh://dev-227/srv/app", ["dist/"]);
    expect(sshIgnore.paths).toEqual([]);

    // awb://<project> allowed for worktree & git_check_ignore
    const wtRm = await worktreeRemove(fakeCreds, "awb://beatrice-client-nsh", "wt-1", { dir: ".beatrice-worktrees" });
    expect(wtRm.removed).toBe(true);
    const wtRs = await worktreeRestore(fakeCreds, "awb://beatrice-client-nsh", "wt-1", true, { dir: ".beatrice-worktrees" });
    expect(wtRs.state).toBe("present");
    const awbIgnore = await checkGitIgnoredPaths(fakeCreds, "awb://beatrice-client-nsh", ["dist/", "src/"]);
    expect(awbIgnore.paths).toEqual(["dist/"]);

    // 3. Team P2 REST wire contracts (exact HTTP verbs & paths)
    await updateTeamSkill(fakeCreds, "sk-1", { content: "# Skill", expected_version: 2 });
    expect(calls[calls.length - 1].method).toBe("PUT");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/skills/sk-1");
    expect(calls[calls.length - 1].body).toEqual({ content: "# Skill", expected_version: 2 });

    await archiveTeamProject(fakeCreds, "proj-1", true);
    expect(calls[calls.length - 1].method).toBe("PUT");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/projects/proj-1/archive");
    expect(calls[calls.length - 1].body).toEqual({ archived: true });

    await assignProjectWorkflow(fakeCreds, "proj-1", { workflow_id: "wf-2", dry_run: true });
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/projects/proj-1/workflow");
    expect(calls[calls.length - 1].body).toEqual({ workflow_id: "wf-2", dry_run: true });

    await submitChatCommand(fakeCreds, "chat-1", { kind: "fork" });
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/chats/chat-1/commands");
    expect(typeof (calls[calls.length - 1].body as { request_id?: string }).request_id).toBe("string");

    await updateTeamComment(fakeCreds, "cmt-1", { content: "Edited", expected_revision: 4 });
    expect(calls[calls.length - 1].method).toBe("PATCH");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/comments/cmt-1");
    expect(calls[calls.length - 1].body).toEqual({
      content: "Edited",
      expected_revision: 4,
      attachment_ids: [],
      inline_attachment_ids: [],
      suppress_employee_ids: [],
    });

    await markTeamInboxRead(fakeCreds, "sp-1", "inb-9");
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/inbox/inb-9/read");

    await archiveTeamInboxItem(fakeCreds, "sp-1", "inb-9");
    expect(calls[calls.length - 1].method).toBe("POST");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/inbox/inb-9/archive");

    await saveWorkflowColumnHandoff(fakeCreds, "wf-1", "in_review", {
      handler: { type: "employee", id: "emp-1" },
      instructions: "Check wire contracts",
    });
    expect(calls[calls.length - 1].method).toBe("PUT");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/workflows/wf-1/handoffs/in_review");

    const revs = await fetchEmployeeRevisions(fakeCreds, "emp-1");
    expect(revs.length).toBe(1);
    expect(revs[0].id).toBe("rev-1");
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/employees/emp-1/revisions?limit=50");

    await fetchEmployeeUsage(fakeCreds, "emp-1", 30, undefined, "Asia/Tokyo");
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/employees/emp-1/usage?days=30&tz=Asia%2FTokyo");

    await fetchSpaceIssueFacets(fakeCreds, "sp-1");
    expect(calls[calls.length - 1].method).toBe("GET");
    expect(calls[calls.length - 1].url).toBe("https://control.test/team/v1/spaces/sp-1/issues/facets");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("P3 SSH FS wire contracts: ssh_fs_mkdir, ssh_fs_delete, and ssh_fs_write_chunk use host + absolute POSIX path", async () => {
  const rpcCalls: Array<{ method: string; params: Record<string, unknown> }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body ?? "{}")) as {
      id?: number;
      method?: string;
      params?: Record<string, unknown>;
    };
    rpcCalls.push({ method: String(parsed.method ?? ""), params: parsed.params ?? {} });
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: parsed.id ?? 1, result: { ok: true } }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  const creds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-ssh-1",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    await createWorkspaceDir(creds, "ssh://dev-227/srv/app", "nested/dir");
    expect(rpcCalls[0].method).toBe("ssh_fs_mkdir");
    expect(rpcCalls[0].params).toEqual({ host: "dev-227", path: "/srv/app/nested/dir" });
    expect("cwd" in rpcCalls[0].params).toBe(false);

    await deleteWorkspacePath(creds, "ssh://dev-227/srv/app", "old/file.txt");
    expect(rpcCalls[1].method).toBe("ssh_fs_delete");
    expect(rpcCalls[1].params).toEqual({ host: "dev-227", path: "/srv/app/old/file.txt" });
    expect("cwd" in rpcCalls[1].params).toBe(false);

    // Leading slash and traversal segments must stay anchored under ssh.dir
    await deleteWorkspacePath(creds, "ssh://dev-227/srv/app", "/../../etc/passwd");
    expect(rpcCalls[2].method).toBe("ssh_fs_delete");
    expect(rpcCalls[2].params).toEqual({ host: "dev-227", path: "/srv/app/etc/passwd" });

    // AWB worktree rel subpath must be preserved for fs_mkdir
    await createWorkspaceDir(creds, "awb://proj/.beatrice-worktrees/wt-1", "src/new");
    expect(rpcCalls[3].method).toBe("fs_mkdir");
    expect(rpcCalls[3].params).toEqual({ workspace: "proj", path: ".beatrice-worktrees/wt-1/src/new" });

    const payload = new Uint8Array([72, 105, 33]); // "Hi!"
    const uploaded = await uploadWorkspaceFile(creds, "ssh://dev-227/srv/app", "hello.txt", payload, "text/plain");
    expect(rpcCalls[4].method).toBe("ssh_fs_write_chunk");
    expect(rpcCalls[4].params.host).toBe("dev-227");
    expect(String(rpcCalls[4].params.path).startsWith("/srv/app/uploads/")).toBe(true);
    expect(rpcCalls[4].params.offset).toBe(0);
    expect(rpcCalls[4].params.data_b64).toBe("SGkh");
    expect(rpcCalls[4].params.last).toBe(true);
    expect(uploaded.remotePath.startsWith("uploads/")).toBe(true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("P3 Account-scoped persistence isolates custom MCP bearerToken and SSH workspaces across accounts", async () => {
  const prevOwner = getActivePersistenceOwner();
  try {
    // Demo / signed-out mode writes no account-scoped key
    setActivePersistenceOwner(null);
    expect(scopedStorageKey("customMcpServers.v1")).toBeNull();

    const ownerA = "https://cp.test::alice";
    const ownerB = "https://cp.test::bob";

    // Account A saves a custom MCP server with a secret bearerToken
    setActivePersistenceOwner(ownerA);
    resetSettingsP1State();
    const added = addCustomMcpServer({
      name: "Linear Private",
      transport: "http",
      url: "https://mcp.linear.test/sse",
      bearerToken: "secret-alice-bearer-token",
    });
    expect(added.ok).toBe(true);
    expect(customMcpServers().length).toBe(1);
    expect(customMcpServers()[0].bearerToken).toBe("secret-alice-bearer-token");

    // Persist SSH workspaces for Account A (awb:// must be excluded)
    persistSshWorkspaces(ownerA, [
      { id: "ws-local", name: "local", rootUri: "awb://local", kind: "awb", updatedAt: 1 },
      { id: "ws-ssh-a", name: "dev-227:/srv/app", rootUri: "ssh://dev-227/srv/app", kind: "ssh", updatedAt: 2 },
    ]);

    // Allow microtask Storage.setItem promises to flush
    await new Promise((r) => setTimeout(r, 20));

    // Sign out & switch to Account B: ZERO cross-account bleed
    resetSettingsP1State();
    expect(customMcpServers().length).toBe(0);
    setActivePersistenceOwner(ownerB);
    await hydrateSettingsP1ForAccount(ownerB);
    expect(customMcpServers().length).toBe(0);
    const bobSsh = await hydrateSshWorkspaces(ownerB);
    expect(bobSsh.length).toBe(0);

    // Switch back to Account A: restores Account A's secret MCP server and SSH workspace
    setActivePersistenceOwner(ownerA);
    await hydrateSettingsP1ForAccount(ownerA);
    expect(customMcpServers().length).toBe(1);
    expect(customMcpServers()[0].bearerToken).toBe("secret-alice-bearer-token");
    const aliceSsh = await hydrateSshWorkspaces(ownerA);
    expect(aliceSsh.length).toBe(1);
    expect(aliceSsh[0].rootUri).toBe("ssh://dev-227/srv/app");
  } finally {
    resetSettingsP1State();
    setActivePersistenceOwner(prevOwner);
  }
});

test("P3 Team REST contracts: share-links GET and preservation of revision, attachments, reactions, run_id, failure_reason", async () => {
  const calls: Array<{ method: string; url: string }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url });

    if (url.endsWith("/team/v1/spaces/sp-1/share-links")) {
      return new Response(
        JSON.stringify([{ id: "sl-1", token: "tok-share-1", role: "guest", expires_at: "2027-01-01T00:00:00Z" }]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/issues/iss-1")) {
      return new Response(
        JSON.stringify({
          id: "iss-1",
          space_id: "sp-1",
          identifier: "ENG-42",
          title: "Verify wire preservation",
          status_name: "in_progress",
          priority: 2,
          attachments: [{ id: "att-1", blob_id: "blob-9", filename: "spec.pdf", size_bytes: 1234 }],
          reactions: [{ emoji: "👍" }, { emoji: "👍" }, { emoji: "🚀" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/issues/iss-1/comments")) {
      return new Response(
        JSON.stringify({
          comments: [
            { id: "cmt-1", issue_id: "iss-1", content: "First comment", revision: 7, created_at: "2026-12-01T00:00:00Z" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.endsWith("/team/v1/chats/chat-1/messages")) {
      return new Response(
        JSON.stringify({
          messages: [
            {
              id: "msg-1",
              role: "assistant",
              content: "Done with failure metadata",
              run_id: "run-77",
              failure_reason: "rate_limited",
              created_at: "2026-12-01T00:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  const creds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-team-p3",
    nodeExpiresAt: Date.now() + 60_000,
  };

  try {
    const links = await fetchSpaceShareLinks(creds, "sp-1");
    expect(links.length).toBe(1);
    expect(links[0].id).toBe("sl-1");
    expect(calls[0]).toEqual({ method: "GET", url: "https://control.test/team/v1/spaces/sp-1/share-links" });

    const detail = await fetchTeamIssueDetail(creds, "iss-1");
    expect(detail.comments?.[0]?.revision).toBe(7);
    expect(detail.attachments?.[0]?.id).toBe("att-1");
    expect(detail.attachments?.[0]?.blob_id).toBe("blob-9");
    expect(detail.reactions).toEqual({ "👍": 2, "🚀": 1 });

    const msgs = await fetchTeamChatMessages(creds, "chat-1");
    expect(msgs.length).toBe(1);
    expect(msgs[0].run_id).toBe("run-77");
    expect(msgs[0].failure_reason).toBe("rate_limited");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("P3 Coalesced Team SSE dispatcher routes all families with zero-HTTP run:message & keepalive watchdog", async () => {
  // 1. mergeRunMessagesBySeq sorts and deduplicates by seq
  const mkMsg = (seq: number, content: string) => ({
    run_id: "run-active",
    seq,
    type: "text",
    tool: null,
    call_id: null,
    content,
    input: null,
    output: null,
  });
  const merged = mergeRunMessagesBySeq([mkMsg(2, "two")], [mkMsg(1, "one"), mkMsg(2, "dup-two"), mkMsg(3, "three")]);
  expect(merged.map((m) => m.seq)).toEqual([1, 2, 3]);
  expect(merged[1].content).toBe("two");

  // 2. Coalesced dispatcher routing assertions
  const counts: Record<string, number> = {};
  const bump = (k: string) => {
    counts[k] = (counts[k] ?? 0) + 1;
  };
  const appended: Array<{ runId: string; seqs: number[] }> = [];
  const chatRefreshes: Array<{ spaceId: string; chatId: string; includeP2: boolean }> = [];
  const projectFileRefreshes: string[] = [];
  const empRevRefreshes: string[] = [];

  const deps: TeamSseDispatcherDeps = {
    getActiveSpaceId: () => "sp-active",
    getActiveIssueId: () => "iss-active",
    getActiveChatId: () => "chat-active",
    getActiveRunId: () => "run-active",
    appendRunMessages: (runId, batch) => {
      appended.push({ runId, seqs: batch.map((b) => b.seq) });
    },
    setSseConnectionState: () => bump("connState"),
    onSessionRevoked: () => bump("sessionRevoked"),
    refreshQuotaAndSubscriptions: () => bump("quota"),
    refreshPersonalUsage: () => bump("personalUsage"),
    refreshNodeUsage: () => bump("nodeUsage"),
    refreshFeedbackUpdates: () => bump("feedback"),
    refreshModelCatalog: () => bump("modelCatalog"),
    refreshSpaces: () => bump("spaces"),
    refreshCatalog: () => bump("catalog"),
    refreshInbox: () => bump("inbox"),
    refreshInboxUnreadSummary: () => bump("inboxUnread"),
    refreshChatUnreadSummary: () => bump("chatUnread"),
    refreshTeamDomain: () => bump("domain"),
    refreshSpaceSettings: () => bump("spaceSettings"),
    refreshSavedViews: () => bump("savedViews"),
    refreshUsageOverview: () => bump("usageOverview"),
    refreshTemplates: () => bump("templates"),
    refreshShareLinks: () => bump("shareLinks"),
    refreshIssueDetail: () => bump("issueDetail"),
    refreshIssueRuns: () => bump("issueRuns"),
    refreshChat: (spaceId, chatId, includeP2) => {
      chatRefreshes.push({ spaceId, chatId, includeP2 });
    },
    refreshProjectResourceFiles: (resId) => {
      projectFileRefreshes.push(resId);
    },
    refreshEmployeeRevisions: (empId) => {
      empRevRefreshes.push(empId);
    },
    refreshGuestPortal: () => bump("guestPortal"),
    entityDebounceMs: 5,
    stateCoalesceMs: 10,
    runMsgFlushMs: 5,
  };

  const dispatcher = createTeamSseDispatcher(deps);
  try {
    // 2a. run:message streams into active run transcript with ZERO HTTP refetches
    dispatcher.handle({
      type: "run:message",
      space_id: "sp-active",
      payload: { run_id: "run-active", seq: 10, type: "text", content: "chunk A" },
    });
    dispatcher.handle({
      type: "run:message",
      space_id: "sp-active",
      payload: { run_id: "run-active", seq: 11, type: "text", content: "chunk B" },
    });
    dispatcher.flushNow();
    expect(appended.length).toBe(1);
    expect(appended[0]).toEqual({ runId: "run-active", seqs: [10, 11] });
    expect(counts.inbox ?? 0).toBe(0);
    expect(counts.domain ?? 0).toBe(0);
    expect(counts.issueDetail ?? 0).toBe(0);
    expect(counts.issueRuns ?? 0).toBe(0);

    // 2b. chat:engine_event refreshes active chat only (includeP2=false) and ZERO inbox/domain refetches
    dispatcher.handle({
      type: "chat:engine_event",
      space_id: "sp-active",
      payload: { chat_id: "chat-active" },
    });
    dispatcher.flushNow();
    expect(chatRefreshes).toEqual([{ spaceId: "sp-active", chatId: "chat-active", includeP2: false }]);
    expect(counts.inbox ?? 0).toBe(0);
    expect(counts.domain ?? 0).toBe(0);

    // 2c. Non-active space_id inbox event updates cross-space unread only, NEVER active space inbox/domain
    dispatcher.handle({
      type: "inbox:created",
      space_id: "sp-other",
      payload: { space_id: "sp-other" },
    });
    dispatcher.flushNow();
    expect(counts.inboxUnread).toBe(1);
    expect(counts.inbox ?? 0).toBe(0);
    expect(counts.domain ?? 0).toBe(0);

    // 2d. Missing global & space event families
    dispatcher.handle({ type: "feedback_updates:changed", payload: {} });
    dispatcher.handle({ type: "model_catalog:changed", payload: {} });
    dispatcher.handle({ type: "member:removed", space_id: "sp-active", payload: {} });
    dispatcher.handle({
      type: "project_files:changed",
      space_id: "sp-active",
      payload: { resource_id: "res-9" },
    });
    dispatcher.handle({
      type: "employee_revision:created",
      space_id: "sp-active",
      payload: { employee_id: "emp-7" },
    });
    dispatcher.flushNow();
    expect(counts.feedback).toBe(1);
    expect(counts.modelCatalog).toBe(1);
    expect(counts.spaces).toBe(1);
    expect(counts.catalog).toBe(1);
    expect(projectFileRefreshes).toEqual(["res-9"]);
    expect(empRevRefreshes).toEqual(["emp-7"]);

    // 2e. session:revoked fires immediately
    dispatcher.handle({ type: "session:revoked", payload: {} });
    expect(counts.sessionRevoked).toBe(1);

    // 2f. Coalescing bucket UNION: run:completed followed by employee:updated in same window must NOT drop issueDetail/usageOverview
    const prevDetail = counts.issueDetail ?? 0;
    const prevUsage = counts.usageOverview ?? 0;
    dispatcher.handle({ type: "run:completed", space_id: "sp-active", payload: { issue_id: "iss-active" } });
    dispatcher.handle({ type: "employee:updated", space_id: "sp-active", payload: {} });
    dispatcher.flushNow();
    expect(counts.issueDetail).toBe(prevDetail + 1);
    expect(counts.usageOverview).toBe(prevUsage + 1);

    // 2g. reset triggers full active-space recovery
    dispatcher.handle({ type: "reset" });
    expect(counts.shareLinks).toBe(1);
    expect(counts.templates).toBe(1);
    expect(counts.issueDetail).toBe(prevDetail + 2);
    expect(counts.issueRuns).toBeGreaterThanOrEqual(2);
  } finally {
    dispatcher.dispose();
  }

  // 2h. Guest space SSE reset MUST skip member-only endpoints and only refresh spaces + Guest Portal
  const guestCounts: Record<string, number> = {};
  const gbump = (k: string) => {
    guestCounts[k] = (guestCounts[k] ?? 0) + 1;
  };
  const guestDispatcher = createTeamSseDispatcher({
    ...deps,
    isActiveSpaceGuest: () => true,
    refreshSpaces: () => gbump("spaces"),
    refreshGuestPortal: () => gbump("guestPortal"),
    refreshInbox: () => gbump("inbox"),
    refreshTeamDomain: () => gbump("domain"),
    refreshCatalog: () => gbump("catalog"),
    refreshShareLinks: () => gbump("shareLinks"),
    refreshSpaceSettings: () => gbump("spaceSettings"),
  });
  try {
    guestDispatcher.handle({ type: "reset" });
    guestDispatcher.handle({ type: "project_access:changed", space_id: "sp-active", payload: {} });
    expect(guestCounts.spaces).toBe(2);
    expect(guestCounts.guestPortal).toBe(2);
    expect(guestCounts.inbox ?? 0).toBe(0);
    expect(guestCounts.domain ?? 0).toBe(0);
    expect(guestCounts.catalog ?? 0).toBe(0);
    expect(guestCounts.shareLinks ?? 0).toBe(0);
    expect(guestCounts.spaceSettings ?? 0).toBe(0);
  } finally {
    guestDispatcher.dispose();
  }

  // 3. Keepalive watchdog aborts stalled SSE stream & triggers reconnect reset
  expect(TEAM_SSE_KEEPALIVE_TIMEOUT_MS).toBe(45_000);
  const origFetch = globalThis.fetch;
  let attempts = 0;
  let abortedFirst = false;
  const frames: TeamEventFrame[] = [];
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    attempts += 1;
    if (attempts === 1) {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          abortedFirst = true;
          reject(new Error("aborted by watchdog"));
        });
      });
    }
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"ready"}\n\n'));
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }) as typeof fetch;

  const sseCreds = {
    controlPlaneUrl: "https://control.test",
    userId: "u-alice",
    username: "alice",
    displayName: "Alice",
    nodeId: "node-1",
    nodeUrl: "https://node.test",
    nodeAccessToken: "tok-sse",
    nodeExpiresAt: Date.now() + 60_000,
  };
  const stop = startTeamEventStream(
    () => sseCreds,
    async () => sseCreds,
    (f) => frames.push(f),
    35, // 35ms watchdog for fast deterministic test
  );

  try {
    await new Promise((r) => setTimeout(r, 700));
    expect(abortedFirst).toBe(true);
    expect(attempts >= 2).toBe(true);
    expect(frames.some((f) => f.type === "reset")).toBe(true);
  } finally {
    stop();
    globalThis.fetch = origFetch;
  }
});

test("Team chat fork anchor extraction (Claude & Codex) matches TeamConversationActions wire contract and C shortcut triggers Team new issue", async () => {
  // 1. Claude native events -> fork payload with session_id, user_uuid, assistant_uuid, seq, run_id
  const claudeExtracted = extractChatForkAnchors({
    revision: 9,
    generation: "gen-c",
    next_cursor: 4,
    high_watermark: 4,
    events: [
      {
        chat_id: "chat-c",
        run_id: "run-c1",
        engine: "claude",
        seq: 1,
        generation: "gen-c",
        direction: "inbound",
        event: { type: "system", session_id: "claude-sdk-sess-1" },
      },
      {
        chat_id: "chat-c",
        run_id: "run-c1",
        engine: "claude",
        seq: 2,
        generation: "gen-c",
        direction: "outbound",
        event: { type: "user", session_id: "claude-sdk-sess-1", uuid: "u-uuid-1", message: { content: "hi" } },
      },
      {
        chat_id: "chat-c",
        run_id: "run-c1",
        engine: "claude",
        seq: 3,
        generation: "gen-c",
        direction: "inbound",
        event: { type: "assistant", session_id: "claude-sdk-sess-1", uuid: "a-uuid-1", message: { content: "hello" } },
      },
    ],
  });
  const claudeAnchor = [...claudeExtracted.anchors].reverse().find((a) => isForkableChatAnchor(a));
  expect(Boolean(claudeAnchor)).toBe(true);
  expect(buildChatForkCommandBody(claudeExtracted.revision, claudeAnchor!)).toEqual({
    expected_revision: 9,
    type: "fork",
    anchor: {
      kind: "assistant",
      session_id: "claude-sdk-sess-1",
      user_uuid: "u-uuid-1",
      assistant_uuid: "a-uuid-1",
      turn_id: "u-uuid-1",
      thread_start: false,
      seq: 3,
      run_id: "run-c1",
    },
  });

  // 2. Codex native events -> root thread kept, subAgent child thread ignored, turn_id captured
  const codexExtracted = extractChatForkAnchors({
    revision: 12,
    generation: "gen-x",
    next_cursor: 5,
    high_watermark: 5,
    events: [
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 1,
        generation: "gen-x",
        direction: "outbound",
        event: { id: 1, method: "thread/start" },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 2,
        generation: "gen-x",
        direction: "inbound",
        event: { id: 1, result: { thread: { id: "codex-root-thread" } } },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 3,
        generation: "gen-x",
        direction: "inbound",
        event: { method: "thread/started", params: { thread: { id: "codex-child-thread", source: { subAgent: true } } } },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 4,
        generation: "gen-x",
        direction: "inbound",
        event: { method: "turn/completed", params: { threadId: "codex-child-thread", turn: { id: "child-turn-ignored" } } },
      },
      {
        chat_id: "chat-x",
        run_id: "run-x1",
        engine: "codex",
        seq: 5,
        generation: "gen-x",
        direction: "inbound",
        event: { method: "turn/completed", params: { threadId: "codex-root-thread", turn: { id: "native-turn-5" } } },
      },
    ],
  });
  const codexAnchor = [...codexExtracted.anchors].reverse().find((a) => isForkableChatAnchor(a));
  expect(Boolean(codexAnchor)).toBe(true);
  expect(buildChatForkCommandBody(codexExtracted.revision, codexAnchor!)).toEqual({
    expected_revision: 12,
    type: "fork",
    anchor: {
      kind: "assistant",
      session_id: "codex-root-thread",
      user_uuid: undefined,
      assistant_uuid: undefined,
      turn_id: "native-turn-5",
      thread_start: false,
      seq: 5,
      run_id: "run-x1",
    },
  });

  // 3. GET /team/v1/chats/:id/events?after_seq=0&limit=2000 route wire check
  const origFetch = globalThis.fetch;
  let requestedUrl = "";
  globalThis.fetch = (async (input: unknown) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({ events: [], next_cursor: 0, high_watermark: 0, generation: "g1", revision: 4 }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const page = await fetchChatConversationEvents(
      {
        controlPlaneUrl: "https://control.test",
        userId: "u-1",
        username: "alice",
        displayName: "Alice",
        nodeId: "node-1",
        nodeUrl: "https://node.test",
        nodeAccessToken: "tok-1",
        nodeExpiresAt: Date.now() + 60_000,
      },
      "chat-42",
      0,
    );
    expect(requestedUrl).toBe("https://control.test/team/v1/chats/chat-42/events?after_seq=0&limit=2000");
    expect(page.revision).toBe(4);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4. triggerTeamNewIssue navigates to issues & bumps focus nonce, while skipping read-only guest spaces
  const prevSpaces = spaces();
  const prevSpaceId = activeSpaceId();
  const prevNav = activeTeamNav();
  try {
    spaces.set([
      { id: "sp-mem", slug: "mem", name: "Member Space", role: "member", issue_prefix: "MEM" },
      { id: "sp-gst", slug: "gst", name: "Guest Space", role: "guest", issue_prefix: "GST" },
    ]);
    activeSpaceId.set("sp-mem");
    activeTeamNav.set("inbox");
    const before = teamNewIssueFocusNonce();
    triggerTeamNewIssue();
    expect(activeTeamNav()).toBe("issues");
    expect(teamNewIssueFocusNonce()).toBe(before + 1);

    // Guest space must NOT trigger new issue navigation or focus bump
    activeSpaceId.set("sp-gst");
    activeTeamNav.set("inbox");
    const guestBefore = teamNewIssueFocusNonce();
    triggerTeamNewIssue();
    expect(activeTeamNav()).toBe("inbox");
    expect(teamNewIssueFocusNonce()).toBe(guestBefore);
  } finally {
    spaces.set(prevSpaces);
    activeSpaceId.set(prevSpaceId);
    activeTeamNav.set(prevNav);
  }
});

test("Optimization: debounced incremental persistence, reportSilentError diagnostics, and chunked base64", async () => {
  // 1. Base64 round-trip: ASCII, CJK UTF-8, and >48 KiB multi-chunk payload
  const utf8Text = "Hello Beatrice 你好世界 🚀 123";
  const b64Utf8 = encodeUtf8Base64(utf8Text);
  const decodedText = new TextDecoder().decode(base64ToBytes(b64Utf8));
  expect(decodedText).toBe(utf8Text);

  const big = new Uint8Array(49_152);
  for (let i = 0; i < big.length; i += 1) {
    big[i] = (i * 31 + 7) & 0xff;
  }
  const bigRoundTrip = base64ToBytes(bytesToBase64(big));
  expect(bigRoundTrip.length).toBe(big.length);
  expect(bigRoundTrip[0]).toBe(big[0]);
  expect(bigRoundTrip[32_768]).toBe(big[32_768]);
  expect(bigRoundTrip[49_151]).toBe(big[49_151]);

  // 2. reportSilentError ignores AbortError/"aborted" and redacts Bearer tokens
  const prevLogs = clientLogs();
  try {
    const startCount = clientLogs().length;
    const abortErr = new Error("Request aborted");
    abortErr.name = "AbortError";
    reportSilentError("test.abort", abortErr);
    reportSilentError("test.abortObj", { name: "AbortError", message: "cancelled" });
    reportSilentError("test.abortedStr", "aborted");
    expect(clientLogs().length).toBe(startCount);

    reportSilentError(
      "test.net",
      new Error('500 failed with Bearer secret_token_xyz {"access_token":"secret_json_val"}'),
    );
    const last = clientLogs()[clientLogs().length - 1];
    expect(last.level).toBe("warn");
    expect(last.scope).toBe("test.net");
    expect(last.message).toContain("Bearer [REDACTED]");
    expect(last.message).not.toContain("secret_token_xyz");
    expect(last.message).not.toContain("secret_json_val");
  } finally {
    clientLogs.set(prevLogs);
  }

  // 3. createDebouncedAccountPersister coalesces calls & only upserts dirty sessions
  const upsertedSessionIds: string[] = [];
  const appendedMsgIds: string[] = [];
  const prefsWritten: string[] = [];
  type FakeStore = NonNullable<
    ReturnType<Parameters<typeof createDebouncedAccountPersister>[0]["getStore"]>
  >;
  const fakeStore = {
    upsertSessionJson: (raw: string) => {
      const parsed = JSON.parse(raw) as { id: string };
      upsertedSessionIds.push(parsed.id);
    },
    appendMessageJson: (raw: string) => {
      const parsed = JSON.parse(raw) as { id: string };
      appendedMsgIds.push(parsed.id);
    },
    setPreference: (key: string) => {
      prefsWritten.push(key);
    },
  } as unknown as FakeStore;

  let currentOwner: string | null = "https://cp.test::alice";
  const mockSessions = [
    {
      id: "s-1",
      workspaceId: "ws-1",
      title: "Session 1",
      engine: "claude-code" as const,
      model: "claude-sonnet-4-6",
      permissionMode: "default" as const,
      updatedAt: 1000,
    },
    {
      id: "s-2",
      workspaceId: "ws-1",
      title: "Session 2",
      engine: "codex" as const,
      model: "gpt-5.4",
      permissionMode: "default" as const,
      updatedAt: 2000,
    },
  ];
  const mockMessages = {
    "s-1": [{ id: "m-1", sessionId: "s-1", role: "user" as const, content: "hi", createdAt: 1001 }],
    "s-2": [{ id: "m-2", sessionId: "s-2", role: "user" as const, content: "yo", createdAt: 2001 }],
  };

  const persister = createDebouncedAccountPersister(
    {
      getOwner: () => currentOwner,
      getStore: () => fakeStore,
      getSessions: () => mockSessions,
      getMessagesBySession: () => mockMessages,
      getWorkspaces: () => [],
    },
    15,
  );

  // Rapid repeated schedule for s-2 should coalesce into ONE incremental write for ONLY s-2
  persister.schedule("s-2");
  persister.schedule("s-2");
  expect(persister.hasPending()).toBe(true);
  expect(upsertedSessionIds).toEqual([]);
  await new Promise((r) => setTimeout(r, 35));
  expect(persister.hasPending()).toBe(false);
  expect(upsertedSessionIds).toEqual(["s-2"]);
  expect(appendedMsgIds).toEqual(["m-2"]);

  // Immediate flush writes dirty session immediately
  upsertedSessionIds.length = 0;
  appendedMsgIds.length = 0;
  persister.schedule("s-1");
  persister.flush();
  expect(upsertedSessionIds).toEqual(["s-1"]);
  expect(appendedMsgIds).toEqual(["m-1"]);

  // Owner mismatch before flush MUST discard stale write (no cross-account leak!)
  upsertedSessionIds.length = 0;
  persister.schedule("s-1");
  currentOwner = "https://cp.test::bob";
  persister.flush();
  expect(upsertedSessionIds).toEqual([]);
  expect(persister.hasPending()).toBe(false);
});



