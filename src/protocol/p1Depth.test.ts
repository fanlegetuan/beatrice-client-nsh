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
} from "../agent/codexRuntime";
import {
  applyLiveAgentTaskUpdate,
  backgroundTasks,
  clearExtrasForRealMode,
  resetRightSidebarExtrasDemo,
  subagentRuns,
  visibleBackgroundTasks,
} from "../state/rightSidebarExtrasStore";
import { fetchWorkflowProgress } from "../transport/nodeM3Client";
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
  buildClaudeCustomMcpWire,
  buildCodexCustomMcpConfigOverrides,
  findShortcutConflict,
  isSystemReservedShortcut,
  sanitizeCustomMcpId,
} from "../state/settingsP1Store";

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
