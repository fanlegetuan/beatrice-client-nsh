import { expect, test } from "nsh/test";
import { translateClaudeEvent } from "../agent/claudeRuntime";
import { translateCodexNotification } from "../agent/codexRuntime";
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
