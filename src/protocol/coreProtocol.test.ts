import { expect, test } from "nsh/test";
import { buildClaudeQueryStartParams, translateClaudeEvent } from "../agent/claudeRuntime";
import {
  buildCodexThreadParams,
  buildCodexTurnStartParams,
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
import { sanitizeLogText } from "../state/diagnosticsStore";
import { searchCommandPaletteItems, type CommandPaletteItem } from "../state/commandPaletteStore";
import { buildSkillDraftFromSession, visibleBackgroundTasks } from "../state/rightSidebarExtrasStore";
import { allocateUniqueWorkspaceName, sanitizeWorkspaceName } from "../transport/nodeM3Client";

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
