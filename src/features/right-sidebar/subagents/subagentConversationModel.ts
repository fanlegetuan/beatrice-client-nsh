/**
 * Pure model for Subagents conversation transcript projection & tool-card formatting (M4 Batch 3).
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/subagents/subagentConversation.ts`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/subagents/SubagentToolCard.tsx:41-48`
 *
 * Strictly scoped to Claude Code & Codex (zero Pi engine references per AWB-隐藏清单.md).
 */
import type { SubagentRunItem } from "../../../state/rightSidebarExtrasStore";

export type SubagentControlAction = "steer" | "follow_up" | "resume" | "stop";

export interface SubagentTranscriptEntry {
  id: string;
  role: "parent" | "subagent" | "tool" | "system";
  content: string;
  occurredAt: number;
  controlAction?: SubagentControlAction;
  toolCallId?: string;
  toolName?: string;
  toolPhase?: "start" | "end";
  toolInputJson?: string;
  isError?: boolean;
}

export interface SubagentMessageItem {
  kind: "parent" | "subagent";
  id: string;
  content: string;
  occurredAt: number;
  controlAction?: SubagentControlAction;
}

export interface SubagentToolItem {
  kind: "tool";
  id: string;
  toolName?: string;
  summary: string;
  inputJson?: string;
  result?: string;
  isError: boolean;
  done: boolean;
  occurredAt: number;
}

export type SubagentConversationItem = SubagentMessageItem | SubagentToolItem;

export interface SubagentConversation {
  items: SubagentConversationItem[];
  system: SubagentTranscriptEntry[];
}

const EMPTY_CONVERSATION: SubagentConversation = { items: [], system: [] };

/**
 * Upstream `subagentConversation.ts:58-142`:
 * Pairs `toolPhase: "start"` and `"end"` entries by (1) `toolCallId`, (2) nearest anonymous open,
 * (3) orphan `end` or legacy phase-less entry; routes `role: "system"` out of the reading flow.
 */
export function buildSubagentConversation(
  entries: readonly SubagentTranscriptEntry[],
): SubagentConversation {
  if (entries.length === 0) return EMPTY_CONVERSATION;
  const items: SubagentConversationItem[] = [];
  const system: SubagentTranscriptEntry[] = [];
  const openByCallId = new Map<string, SubagentToolItem>();
  const openAnonymous: SubagentToolItem[] = [];

  for (const entry of entries) {
    if (entry.role === "system") {
      system.push(entry);
      continue;
    }
    if (entry.role !== "tool") {
      items.push({
        kind: entry.role,
        id: entry.id,
        content: entry.content,
        occurredAt: entry.occurredAt,
        ...(entry.controlAction ? { controlAction: entry.controlAction } : {}),
      });
      continue;
    }
    if (entry.toolPhase === "end") {
      const paired = entry.toolCallId
        ? openByCallId.get(entry.toolCallId)
        : openAnonymous[openAnonymous.length - 1];
      if (paired) {
        paired.result = entry.content;
        paired.isError = entry.isError === true;
        paired.done = true;
        if (entry.toolName && !paired.toolName) paired.toolName = entry.toolName;
        if (entry.toolCallId) openByCallId.delete(entry.toolCallId);
        else openAnonymous.pop();
        continue;
      }
      items.push({
        kind: "tool",
        id: entry.id,
        ...(entry.toolName ? { toolName: entry.toolName } : {}),
        summary: entry.toolName ?? "",
        result: entry.content,
        isError: entry.isError === true,
        done: true,
        occurredAt: entry.occurredAt,
      });
      continue;
    }
    if (entry.toolPhase !== "start") {
      items.push({
        kind: "tool",
        id: entry.id,
        ...(entry.toolName ? { toolName: entry.toolName } : {}),
        summary: entry.toolName ?? "",
        ...(entry.toolInputJson ? { inputJson: entry.toolInputJson } : {}),
        result: entry.content,
        isError: entry.isError === true,
        done: true,
        occurredAt: entry.occurredAt,
      });
      continue;
    }
    const item: SubagentToolItem = {
      kind: "tool",
      id: entry.id,
      ...(entry.toolName ? { toolName: entry.toolName } : {}),
      summary: entry.content,
      ...(entry.toolInputJson ? { inputJson: entry.toolInputJson } : {}),
      isError: entry.isError === true,
      done: false,
      occurredAt: entry.occurredAt,
    };
    items.push(item);
    if (entry.toolCallId) openByCallId.set(entry.toolCallId, item);
    else openAnonymous.push(item);
  }

  return { items, system };
}

/** Upstream `subagentConversation.ts:145-151`: id of the trailing subagent prose item. */
export function lastAssistantItemId(items: readonly SubagentConversationItem[]): string | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (items[i].kind === "subagent") return items[i].id;
  }
  return null;
}

/** Upstream `SubagentToolCard.tsx:41-48`: pretty-print JSON input, falling back verbatim if truncated. */
export function prettySubagentJson(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value) as unknown, null, 2);
  } catch {
    return value;
  }
}

/** Formats harness display name for Claude Code / Codex (no Pi). */
export function subagentHarnessLabel(engine: SubagentRunItem["engine"]): string {
  return engine === "codex" ? "Codex" : "Claude Code";
}

/** Projects a `SubagentRunItem` into structured transcript entries when no external transcript array is passed. */
export function deriveTranscriptEntriesFromRun(run: SubagentRunItem): SubagentTranscriptEntry[] {
  if (run.transcript && run.transcript.length > 0) {
    return [...run.transcript];
  }
  const baseTs = Date.now();
  const entries: SubagentTranscriptEntry[] = [];
  if (run.summary.trim()) {
    entries.push({
      id: `${run.id}:assignment`,
      role: "parent",
      content: run.summary,
      occurredAt: baseTs - 2000,
    });
  }
  if (run.toolCalls && run.toolCalls.length > 0) {
    run.toolCalls.forEach((tc, idx) => {
      entries.push({
        id: `${run.id}:tool-start:${idx}`,
        role: "tool",
        toolCallId: tc.id,
        toolName: tc.toolName,
        toolPhase: "start",
        content: tc.summary,
        toolInputJson: tc.inputJson,
        occurredAt: baseTs - 1500 + idx * 100,
      });
      if (tc.done) {
        entries.push({
          id: `${run.id}:tool-end:${idx}`,
          role: "tool",
          toolCallId: tc.id,
          toolName: tc.toolName,
          toolPhase: "end",
          content: tc.result ?? "",
          isError: tc.isError,
          occurredAt: baseTs - 1400 + idx * 100,
        });
      }
    });
  }
  if (run.output.trim()) {
    entries.push({
      id: `${run.id}:reply`,
      role: "subagent",
      content: run.output,
      occurredAt: baseTs,
    });
  }
  return entries;
}
