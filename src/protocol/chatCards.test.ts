/**
 * Contract & unit tests for M2 Batch 4 chat cards:
 *   - TodoListCard / InlinePlanCard (progress step math, snapshot signature, ProgressRing SVG)
 *   - GeneratedFilesCard (byte summary formatting, turn-window stat checks, tool derivation, file icons)
 *   - AgentTaskCard / WorkflowAgentStrip (model short labels, workflow state normalization, duration format)
 *   - SessionHandoffCard (shortSessionId, relative lastActive classification)
 *   - SystemCard (context tokens/percent, interruption summary, handoff terminator, local context estimate)
 *   - SQLite cold-restart persistence of systemCard, handoff, generatedFiles, agentTasks, inlinePlanTodos
 */
import { expect, test } from "nsh/test";
import {
  MAX_VISIBLE_FILES,
  TURN_START_SLACK_MS,
  buildLocalContextUsageEstimate,
  buildProgressRingSvgDataUri,
  classifyFileTypeIcon,
  classifyHandoffLastActive,
  computeTodoProgress,
  contextCategoryI18nSuffix,
  deriveGeneratedFilesFromToolCalls,
  fileStatusToTaskStatus,
  fmtCompactTokens,
  fmtContextTokens,
  fmtPercent,
  formatArtifactSummaryValue,
  formatCompactionDuration,
  formatModelShortLabel,
  formatShellDuration,
  formatTaskDuration,
  generatedFilesCheckKey,
  hasInterruptionContext,
  isEnglishSourceHandoff,
  isLocalGeneratedFileInTurn,
  planGeneratedFilesVisibility,
  readAutoResumeInfo,
  shortSessionId,
  summarizeInterruption,
  summarizeWorkflowProgress,
  todoSnapshotSignature,
  workflowAgentVisualState,
  type GeneratedFileRef,
} from "../components/chat/chatCardsModel";
import { hydrateRealAccountState, persistRealAccountState } from "../state/persistence";
import type { SoloMessage, SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

test("TodoListCard / InlinePlanCard: step math, snapshot signature, and ProgressRing SVG", () => {
  expect(computeTodoProgress([]).total).toBe(0);

  const inProgress = computeTodoProgress([
    { id: "1", content: "Done step", status: "completed" },
    { id: "2", content: "Active step", status: "in_progress" },
    { id: "3", content: "Next step", status: "pending" },
  ]);
  expect(inProgress.completed).toBe(1);
  expect(inProgress.total).toBe(3);
  expect(inProgress.allDone).toBe(false);
  expect(inProgress.currentStep).toBe(2);
  expect(inProgress.summary).toBe("Active step");
  expect(Math.abs(inProgress.stepProgress - 2 / 3) < 0.0001).toBe(true);

  const allDone = computeTodoProgress([
    { id: "1", content: "A", status: "completed" },
    { id: "2", content: "B", status: "completed" },
  ]);
  expect(allDone.allDone).toBe(true);
  expect(allDone.currentStep).toBe(2);
  expect(allDone.percent).toBe(100);

  const sigA = todoSnapshotSignature([{ id: "1", content: "A", status: "pending" }]);
  const sigB = todoSnapshotSignature([{ id: "1", content: "A", status: "completed" }]);
  expect(sigA).not.toBe(sigB);

  const svgUri = buildProgressRingSvgDataUri({
    progress: 0.5,
    strokeColor: "#111111",
    trackColor: "#999999",
  });
  expect(svgUri.startsWith("data:image/svg+xml;utf8,")).toBe(true);
  expect(decodeURIComponent(svgUri)).toContain("<svg");
  expect(decodeURIComponent(svgUri)).toContain("#111111");
});

test("GeneratedFilesCard: byte summary, turn window filtering, visibility plan, and tool derivation", () => {
  expect(MAX_VISIBLE_FILES).toBe(6);
  expect(TURN_START_SLACK_MS).toBe(120_000);
  expect(formatArtifactSummaryValue({ kind: "bytes", value: 512 })).toBe("512 B");
  expect(formatArtifactSummaryValue({ kind: "bytes", value: 15_360 })).toBe("15.0 KB");
  expect(formatArtifactSummaryValue({ kind: "bytes", value: 1_572_864 })).toBe("1.50 MB");
  expect(formatArtifactSummaryValue({ kind: "slides", value: 12 })).toBe(12);

  const toolFile: GeneratedFileRef = {
    path: "/ws/out.md",
    name: "out.md",
    source: "tool",
    ready: true,
  };
  const cmdFile: GeneratedFileRef = {
    path: "/ws/report.xlsx",
    name: "report.xlsx",
    source: "command",
    ready: true,
  };
  const turnStart = 1_000_000;
  const turnEnd = 1_050_000;

  expect(
    isLocalGeneratedFileInTurn(toolFile, { kind: "file", birthtimeMs: turnStart + 500 }, turnStart, turnEnd),
  ).toBe(true);
  // Tool source without birthtime is rejected unless artifactConfirmed
  expect(
    isLocalGeneratedFileInTurn(toolFile, { kind: "file", mtimeMs: turnStart + 500 }, turnStart, turnEnd),
  ).toBe(false);
  expect(
    isLocalGeneratedFileInTurn(
      { ...toolFile, artifactConfirmed: true },
      { kind: "file", mtimeMs: turnStart + 500 },
      turnStart,
      turnEnd,
    ),
  ).toBe(true);
  // Command source allows TURN_START_SLACK_MS buffer on mtime
  expect(
    isLocalGeneratedFileInTurn(
      cmdFile,
      { kind: "file", mtimeMs: turnStart - 60_000 },
      turnStart,
      turnEnd,
    ),
  ).toBe(true);
  expect(
    isLocalGeneratedFileInTurn(cmdFile, { kind: "file", mtimeMs: turnEnd + 10 }, turnStart, turnEnd),
  ).toBe(false);

  const checkA = generatedFilesCheckKey([toolFile, { ...cmdFile, ready: false }], turnStart, null, false);
  const checkB = generatedFilesCheckKey([toolFile, { ...cmdFile, ready: false }], turnStart, null, true);
  expect(checkA).not.toBe(checkB);

  const plan = planGeneratedFilesVisibility({
    previousVisible: [toolFile],
    candidates: [toolFile, cmdFile],
    turnEndMs: null,
    envChanged: false,
    turnWindowChanged: false,
  });
  expect(plan.visible?.map((f) => f.path)).toEqual(["/ws/out.md"]);
  expect(plan.toStat.map((f) => f.path)).toEqual(["/ws/report.xlsx"]);

  const derived = deriveGeneratedFilesFromToolCalls([
    { id: "1", name: "Read", summary: "README.md", output: "ok", expanded: false },
    { id: "2", name: "Write", summary: "src/new.ts", output: "ok", expanded: false },
    { id: "3", name: "Write", summary: "src/fail.ts", output: "<tool_use_error>denied</tool_use_error>", expanded: false },
    { id: "4", name: "mcp:docs:make_pptx", summary: "deck/q4.pptx", output: '{"ok":true}', expanded: false },
  ]);
  expect(derived.map((d) => d.name)).toEqual(["new.ts", "q4.pptx"]);
  expect(derived[1].artifact?.format).toBe("pptx");

  expect(classifyFileTypeIcon("budget.xlsx")).toBe("file-spreadsheet");
  expect(classifyFileTypeIcon("slides.pptx")).toBe("presentation");
  expect(classifyFileTypeIcon("diagram.png")).toBe("file-image");
  expect(classifyFileTypeIcon("main.ts")).toBe("file-code");
  expect(classifyFileTypeIcon("notes.md")).toBe("file-text");
});

test("AgentTaskCard & WorkflowAgentStrip: model short labels, workflow summary, and duration formatting", () => {
  expect(formatModelShortLabel("claude-haiku-4-5-20251001")).toBe("Haiku 4.5");
  expect(formatModelShortLabel("claude-opus-4-8[1m]")).toBe("Opus 4.8");
  expect(formatModelShortLabel("us.anthropic.claude-sonnet-4-6")).toBe("Sonnet 4.6");
  expect(formatModelShortLabel("codex/gpt-5.4-mini")).toBe("GPT-5.4 Mini");
  expect(formatModelShortLabel("some-future-model")).toBe("Some Future Model");
  expect(formatModelShortLabel("")).toBe("");

  expect(fileStatusToTaskStatus("done")).toBe("completed");
  expect(fileStatusToTaskStatus("error")).toBe("failed");
  expect(fileStatusToTaskStatus("killed")).toBe("stopped");
  expect(fileStatusToTaskStatus("running")).toBeNull();

  expect(workflowAgentVisualState("completed")).toBe("done");
  expect(workflowAgentVisualState("progress")).toBe("running");
  expect(workflowAgentVisualState("killed")).toBe("failed");
  expect(workflowAgentVisualState("start")).toBe("queued");

  const wf = summarizeWorkflowProgress([
    { type: "workflow_agent", state: "done", label: "a1", phaseTitle: "Phase 1" },
    { type: "workflow_agent", state: "running", label: "a2", phaseTitle: "Phase 2" },
    { type: "workflow_agent", state: "queued", label: "a3", phaseTitle: "Phase 2" },
    { type: "log", label: "ignored" },
  ]);
  expect(wf).toEqual({ phase: "Phase 2", done: 1, total: 3 });

  expect(formatTaskDuration(420)).toBe("420ms");
  expect(formatTaskDuration(14_500)).toBe("15s");
  expect(formatTaskDuration(125_000)).toBe("2m 5s");
  expect(formatShellDuration(850)).toBe("850ms");
  expect(formatCompactionDuration(1400)).toBe("1.4s");
  expect(formatCompactionDuration(1460)).toBe("1.5s");
});

test("SessionHandoffCard: shortSessionId and lastActive classification", () => {
  expect(shortSessionId("short-id")).toBe("short-id");
  expect(shortSessionId("83639512-1234-5678-90ab-cdef01237ed0")).toBe("83639512…7ed0");

  const now = 1_800_000_000_000;
  expect(classifyHandoffLastActive("not-a-date", now)).toEqual({ key: "recently" });
  expect(classifyHandoffLastActive(new Date(now - 20_000).toISOString(), now)).toEqual({ key: "justNow" });
  expect(classifyHandoffLastActive(new Date(now - 60_000).toISOString(), now)).toEqual({
    key: "minutesOne",
    count: 1,
  });
  expect(classifyHandoffLastActive(new Date(now - 5 * 60_000).toISOString(), now)).toEqual({
    key: "minutesOther",
    count: 5,
  });
  expect(classifyHandoffLastActive(new Date(now - 3 * 3_600_000).toISOString(), now)).toEqual({
    key: "hoursOther",
    count: 3,
  });
  expect(classifyHandoffLastActive(new Date(now - 2 * 86_400_000).toISOString(), now)).toEqual({
    key: "daysOther",
    count: 2,
  });
});

test("SystemCard: context formatting, interruption summary, handoff terminator, and local context estimate", () => {
  expect(fmtContextTokens(800)).toBe("800");
  expect(fmtContextTokens(12_000)).toBe("12K");
  expect(fmtContextTokens(12_500)).toBe("12.5K");
  expect(fmtContextTokens(1_500_000)).toBe("1.5M");
  expect(fmtCompactTokens(1620)).toBe("1.6k");
  expect(fmtPercent(25_000, 200_000)).toBe("12.5%");
  expect(fmtPercent(100, 0)).toBe("0.0%");

  expect(contextCategoryI18nSuffix("System prompt")).toBe("systemPrompt");
  expect(contextCategoryI18nSuffix("[ANT-ONLY] System tools")).toBe("systemTools");
  expect(contextCategoryI18nSuffix("Unknown")).toBeNull();

  expect(summarizeInterruption("API Error: Upstream 502 bad gateway. Retry later.")).toBe(
    "Upstream 502 bad gateway.",
  );
  const longReason = `API Error: ${"a".repeat(90)}`;
  const summarized = summarizeInterruption(longReason)!;
  expect(summarized.length).toBe(72);
  expect(summarized.endsWith("…")).toBe(true);

  const emptyInfo = readAutoResumeInfo({});
  expect(hasInterruptionContext(emptyInfo)).toBe(false);
  const fullInfo = readAutoResumeInfo({ error: "timeout", attempt: 2, maxAttempts: 5, outcome: "succeeded" });
  expect(hasInterruptionContext(fullInfo)).toBe(true);
  expect(fullInfo.attempt).toBe(2);

  expect(isEnglishSourceHandoff("== summary; the user's new message follows ==  ")).toBe(true);
  expect(isEnglishSourceHandoff("中文交接正文")).toBe(false);

  const estimate = buildLocalContextUsageEstimate(
    [
      { id: "u1", sessionId: "s1", role: "user", content: "hello world", createdAt: 1 },
      {
        id: "a1",
        sessionId: "s1",
        role: "assistant",
        content: "response text",
        usage: { inputTokens: 100, outputTokens: 50 },
        createdAt: 2,
      },
    ],
    "claude-sonnet-4-6",
  );
  expect(estimate.model).toBe("claude-sonnet-4-6");
  expect(estimate.totalTokens).toBeGreaterThan(7200);
  expect(estimate.apiUsage?.input_tokens).toBe(100);
  expect(estimate.apiUsage?.output_tokens).toBe(50);
});

test("SQLite persistence round-trips systemCard, handoff, generatedFiles, agentTasks, and inlinePlanTodos across reload", async () => {
  const prefs = new Map<string, string>();
  const sessionsMap = new Map<string, Record<string, unknown>>();
  const messagesBySess = new Map<string, Array<Record<string, unknown>>>();

  const mockStore = {
    getPreference: (k: string) => prefs.get(k) ?? null,
    setPreference: (k: string, v: string) => {
      prefs.set(k, v);
    },
    listSessionsJson: () => JSON.stringify([...sessionsMap.values()]),
    upsertSessionJson: (json: string) => {
      const row = JSON.parse(json) as Record<string, unknown>;
      sessionsMap.set(String(row.id), row);
    },
    deleteSession: (sid: string) => {
      sessionsMap.delete(sid);
      messagesBySess.delete(sid);
    },
    listMessagesJson: (sid: string) => JSON.stringify(messagesBySess.get(sid) ?? []),
    appendMessageJson: (json: string) => {
      const row = JSON.parse(json) as Record<string, unknown>;
      const sid = String(row.session_id);
      const list = messagesBySess.get(sid) ?? [];
      list.push(row);
      messagesBySess.set(sid, list);
    },
  } as unknown as Parameters<typeof persistRealAccountState>[1];

  const owner = "https://cp.example.com::alice";
  const wsList: SoloWorkspaceItem[] = [
    { id: "ws-1", name: "repo", kind: "awb", rootUri: "awb://repo", updatedAt: 1 },
  ];
  const sessionList: SoloSessionItem[] = [
    {
      id: "sess-cards-1",
      workspaceId: "ws-1",
      title: "Cards Persist",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 100,
    },
  ];
  const msgList: SoloMessage[] = [
    {
      id: "msg-sys-1",
      sessionId: "sess-cards-1",
      role: "assistant",
      content: "",
      systemCard: { cardType: "compact", data: { trigger: "manual", preTokens: 4000, postTokens: 1200 } },
      createdAt: 101,
    },
    {
      id: "msg-rich-1",
      sessionId: "sess-cards-1",
      role: "assistant",
      content: "Created artifacts.",
      inlinePlanTodos: [{ id: "t1", content: "Step 1", status: "completed" }],
      generatedFiles: [{ path: "src/a.ts", name: "a.ts", source: "tool", ready: true }],
      agentTasks: [
        {
          taskId: "sub-1",
          provider: "claude-code",
          taskType: "local_agent",
          status: "completed",
          title: "Research",
        },
      ],
      createdAt: 102,
    },
    {
      id: "msg-handoff-1",
      sessionId: "sess-cards-1",
      role: "assistant",
      content: "",
      handoff: {
        sessionId: "sess-target-99",
        title: "Target Task",
        wake: "created",
        lastActive: null,
      },
      createdAt: 103,
    },
  ];

  persistRealAccountState(owner, mockStore, sessionList, { "sess-cards-1": msgList });
  const hydrated = await hydrateRealAccountState(owner, mockStore, wsList);
  expect(hydrated).not.toBeNull();
  const restored = hydrated!.messagesBySession["sess-cards-1"];
  expect(restored.length).toBe(3);
  expect(restored[0].systemCard?.cardType).toBe("compact");
  expect(restored[1].inlinePlanTodos?.[0].content).toBe("Step 1");
  expect(restored[1].generatedFiles?.[0].name).toBe("a.ts");
  expect(restored[1].agentTasks?.[0].taskId).toBe("sub-1");
  expect(restored[2].handoff?.sessionId).toBe("sess-target-99");

  // Account isolation check
  const other = await hydrateRealAccountState("https://cp.example.com::bob", mockStore, wsList);
  expect(other).toBeNull();
});

test("Audit regressions: withHexAlpha 8-digit hex, mcp__* + JSON ok:false filtering, ReviewFailureCode, and SQLite messageIds order", async () => {
  const { withHexAlpha, compositeHexOver } = await import("../theme/elevation");
  const {
    REVIEW_FAILURE_I18N_KEY,
    isExplicitFailedToolResult,
    isStaleReviewFailureCode,
    readReviewFailureCode,
    reviewFailureCodeFromLegacyError,
  } = await import("../components/chat/chatCardsModel");

  // 1. 8-digit theme token alpha scaling produces valid 8-digit hex and blends over dark surface
  const scaled = withHexAlpha("#ffffffd1", 0.12);
  expect(scaled.length).toBe(9);
  const blended = compositeHexOver("#121212", scaled);
  expect(blended).not.toBe("#121212");

  // 2. JSON failure filtering and mcp__*__* normalization
  expect(isExplicitFailedToolResult('{"ok":false,"error":"disk full"}')).toBe(true);
  expect(isExplicitFailedToolResult('{"status":"failed"}')).toBe(true);
  expect(isExplicitFailedToolResult('{"ok":true}')).toBe(false);
  const derived = deriveGeneratedFilesFromToolCalls([
    { id: "1", name: "mcp__docs__make_docx", summary: "docs/spec.docx", output: '{"ok":true}', expanded: false },
    { id: "2", name: "mcp__docs__make_xlsx", summary: "docs/bad.xlsx", output: '{"ok":false}', expanded: false },
  ]);
  expect(derived.map((f) => f.name)).toEqual(["spec.docx"]);
  expect(derived[0].artifact?.format).toBe("docx");

  // 3. ReviewFailureCode & stale classification
  expect(readReviewFailureCode("source-files-changed")).toBe("source-files-changed");
  expect(isStaleReviewFailureCode("source-files-changed")).toBe(true);
  expect(isStaleReviewFailureCode("provider-failed")).toBe(false);
  expect(reviewFailureCodeFromLegacyError("Reviewer task failed")).toBe("provider-failed");
  expect(REVIEW_FAILURE_I18N_KEY["artifact-changed"]).toBe("chat.systemCard.review.failure.artifactChanged");
});

