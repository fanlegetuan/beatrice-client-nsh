import { expect, test } from "nsh/test";
import { BeatriceStore } from "beatrice-native";
import {
  QUOTE_BLOCK_MARKER_LINE,
  QUOTE_MAX_CHARS,
  appendQuoteToTextDraft,
  computeSelectionQuotePosition,
  formatQuoteForSend,
  formatQuotesForSend,
  hasExplicitQuoteMarkers,
  joinChatQuoteTextSegments,
  normalizeSelectionQuoteText,
  parseChatQuoteSegments,
  parseLeadingBlockquotes,
  quoteSourceBasename,
  quoteSourceDisplayLabel,
  quoteSourceLineRangeLabel,
  stripChatQuoteMarkerLines,
} from "../components/chat/chatQuotesModel";
import {
  LONG_USER_MESSAGE_VISUAL_LINE_THRESHOLD,
  buildMessageDeepLink,
  buildUsageTooltipLines,
  formatAbsoluteTime,
  formatCompactTokens,
  formatRelativeTime,
  formatTurnCostUsd,
  shouldAutoCollapseUserMessageContent,
  totalUsageTokens,
} from "../components/chat/messageActionBarModel";
import {
  activeSessionId,
  activeWorkspaceId,
  connectionMode,
  deleteSoloMessage,
  editLastUserMessageAndResend,
  isStreaming,
  messagesBySession,
  resetAccountScopedStores,
  sessions,
  workspaces,
} from "../state/appStore";
import { hydrateRealAccountState, persistRealAccountState } from "../state/persistence";
import { sideChatDraft } from "../state/rightSidebarExtrasStore";
import {
  editingMessageDraft,
  editingMessageId,
  editingMessageSubmitting,
} from "../state/soloInteractionStore";
import { compositeHexOver } from "../theme/elevation";

const mockTranslate = (key: string, vars?: Record<string, string | number>): string => {
  const dict: Record<string, string> = {
    "chat.messageActionBar.relative.justNow": "just now",
    "chat.messageActionBar.relative.minutesAgoOne": "{count} minute ago",
    "chat.messageActionBar.relative.minutesAgoOther": "{count} minutes ago",
    "chat.messageActionBar.relative.hoursAgoOne": "{count} hour ago",
    "chat.messageActionBar.relative.hoursAgoOther": "{count} hours ago",
    "chat.messageActionBar.relative.daysAgoOne": "{count} day ago",
    "chat.messageActionBar.relative.daysAgoOther": "{count} days ago",
    "usageDetails.costLine": "Cost this turn: {cost}",
    "usageDetails.tokenLine": "Tokens: {total} total · input {input} · output {output}",
    "usageDetails.noBilledCost": "Cost unavailable for this turn; showing usage only",
  };
  const tpl = dict[key] ?? key;
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? ""));
};

test("chatQuotesModel roundtrips interleaved quotes, multiline blanks, and source line ranges", () => {
  const q1 = {
    text: "\nfirst line\n\nsecond line\n",
    sourcePath: "src/components/chat/QuoteChip.tsx",
    startLine: 12,
    endLine: 25,
  };
  const q2 = {
    text: "single line excerpt",
    sourcePath: "src/App.tsx",
    startLine: 7,
  };

  const formatted1 = formatQuoteForSend(q1);
  expect(hasExplicitQuoteMarkers(formatted1)).toBe(true);
  expect(formatted1).toContain(QUOTE_BLOCK_MARKER_LINE);
  expect(formatted1).toContain("> first line\n>\n> second line");
  expect(formatted1).toContain("> — source: src/components/chat/QuoteChip.tsx#L12-L25");

  const combined = `${formatted1}\n\nExplain this part.\n\n${formatQuoteForSend(q2)}\n\nAnd this too.`;
  const segments = parseChatQuoteSegments(combined);
  expect(segments.length).toBe(4);
  expect(segments[0]).toEqual({
    kind: "quote",
    quote: {
      text: "first line\n\nsecond line",
      sourcePath: "src/components/chat/QuoteChip.tsx",
      startLine: 12,
      endLine: 25,
    },
  });
  expect(segments[1]).toEqual({ kind: "text", text: "Explain this part." });
  expect(segments[2]).toEqual({
    kind: "quote",
    quote: {
      text: "single line excerpt",
      sourcePath: "src/App.tsx",
      startLine: 7,
      endLine: 7,
    },
  });
  expect(segments[3]).toEqual({ kind: "text", text: "And this too." });
  expect(joinChatQuoteTextSegments(segments)).toBe("Explain this part.\n\nAnd this too.");

  const stripped = stripChatQuoteMarkerLines(formatted1);
  expect(stripped).not.toContain(QUOTE_BLOCK_MARKER_LINE);
  expect(stripped).toContain("> first line");
  expect(stripped).toContain("> — source: src/components/chat/QuoteChip.tsx#L12-L25");
});

test("chatQuotesModel handles legacy leading quotes without hijacking mid-body hand-typed blockquotes", () => {
  const legacy = "> Quoted snippet\n> — source: docs/spec.md#L4\n\nAnswer below\n\n> Hand-typed quote";
  const segments = parseChatQuoteSegments(legacy);
  expect(segments.length).toBe(2);
  expect(segments[0]).toEqual({
    kind: "quote",
    quote: { text: "Quoted snippet", sourcePath: "docs/spec.md", startLine: 4, endLine: 4 },
  });
  expect(segments[1]).toEqual({ kind: "text", text: "Answer below\n\n> Hand-typed quote" });

  // Bare leading `>` without space is ignored by parseLeadingBlockquotes guard.
  expect(parseLeadingBlockquotes(">\nhello")).toEqual({ quotes: [], body: ">\nhello" });

  const leading = formatQuotesForSend([{ text: "alpha" }, { text: "beta" }], "body text");
  const parsed = parseLeadingBlockquotes(leading);
  expect(parsed.quotes).toEqual([{ text: "alpha" }, { text: "beta" }]);
  expect(parsed.body).toBe("body text");
});

test("chatQuotesModel normalizes selection quotes, source labels, draft append, and floating bounds", () => {
  expect(normalizeSelectionQuoteText("   ")).toBe("");
  // Preserves leading indentation spaces while trimming outer CR/LF.
  expect(normalizeSelectionQuoteText("\r\n  const x = 1;\n\n")).toBe("  const x = 1;");
  const huge = "a".repeat(QUOTE_MAX_CHARS + 50);
  const clipped = normalizeSelectionQuoteText(huge);
  expect(clipped.length).toBe(QUOTE_MAX_CHARS + 1);
  expect(clipped.endsWith("…")).toBe(true);

  expect(quoteSourceBasename("a/b/c.ts")).toBe("c.ts");
  expect(quoteSourceLineRangeLabel({ text: "x", startLine: 5 })).toBe("L5");
  expect(quoteSourceLineRangeLabel({ text: "x", startLine: 5, endLine: 9 })).toBe("L5-L9");
  expect(quoteSourceDisplayLabel({ text: "x", sourcePath: "src/foo.ts", startLine: 3, endLine: 8 })).toBe(
    "foo.ts:L3-L8",
  );

  const d1 = appendQuoteToTextDraft("", { text: "hello" });
  expect(hasExplicitQuoteMarkers(d1)).toBe(true);
  expect(d1.endsWith("\n\n")).toBe(true);
  const d2 = appendQuoteToTextDraft("Initial note", { text: "hello" });
  expect(d2.startsWith("Initial note\n\n> <!-- cindy-composer-quote -->")).toBe(true);

  const above = computeSelectionQuotePosition({ x: 200, y: 200, width: 120, height: 24 }, { width: 900, height: 700 });
  expect(above.placement).toBe("above");
  expect(above.top).toBe(164);

  const below = computeSelectionQuotePosition({ x: 10, y: 30, width: 80, height: 20 }, { width: 900, height: 700 });
  expect(below.placement).toBe("below");
  expect(below.left).toBeGreaterThanOrEqual(8);
  expect(below.top).toBe(58);
});

test("messageActionBarModel formats relative/absolute time, compact tokens, cost, deep links, and collapse threshold", () => {
  const now = new Date(2026, 5, 15, 14, 30, 0).getTime();
  expect(formatRelativeTime(now - 20_000, now, mockTranslate)).toBe("just now");
  expect(formatRelativeTime(now - 60_000, now, mockTranslate)).toBe("1 minute ago");
  expect(formatRelativeTime(now - 5 * 60_000, now, mockTranslate)).toBe("5 minutes ago");
  expect(formatRelativeTime(now - 3_600_000, now, mockTranslate)).toBe("1 hour ago");
  expect(formatRelativeTime(now - 3 * 3_600_000, now, mockTranslate)).toBe("3 hours ago");
  expect(formatRelativeTime(now - 86_400_000, now, mockTranslate)).toBe("1 day ago");
  expect(formatRelativeTime(now - 4 * 86_400_000, now, mockTranslate)).toBe("4 days ago");
  // >= 7 days same year → MM-DD HH:mm
  const sameYear = new Date(2026, 2, 4, 9, 5, 0).getTime();
  expect(formatRelativeTime(sameYear, now, mockTranslate)).toBe("03-04 09:05");
  // Different year → YYYY-MM-DD HH:mm
  const prevYear = new Date(2025, 11, 31, 23, 59, 0).getTime();
  expect(formatRelativeTime(prevYear, now, mockTranslate)).toBe("2025-12-31 23:59");
  expect(formatAbsoluteTime(prevYear)).toBe("2025-12-31 23:59:00");
  expect(formatAbsoluteTime(undefined)).toBe("");

  // Compact tokens including UNIT_CARRY_THRESHOLD = 999.95
  expect(formatCompactTokens(0)).toBe("0");
  expect(formatCompactTokens(999)).toBe("999");
  expect(formatCompactTokens(1_000)).toBe("1.0k");
  expect(formatCompactTokens(999_949)).toBe("999.9k");
  expect(formatCompactTokens(999_950)).toBe("1.0M");
  expect(formatCompactTokens(2_450_000)).toBe("2.5M");
  expect(formatCompactTokens(1_200_000_000)).toBe("1.2B");

  expect(formatTurnCostUsd(0.004)).toBe("<$0.01");
  expect(formatTurnCostUsd(0.01)).toBe("$0.01");
  expect(formatTurnCostUsd(1.236)).toBe("$1.24");

  expect(buildMessageDeepLink("sess 1/2", "msg#3")).toBe(
    "beatrice://session/sess%201%2F2?message=msg%233",
  );

  expect(totalUsageTokens({ inputTokens: 1200, outputTokens: 400 })).toBe(1600);
  expect(buildUsageTooltipLines({ inputTokens: 1200, outputTokens: 400, costUsd: 0.02 }, mockTranslate)).toEqual([
    "Cost this turn: $0.02",
    "Tokens: 1.6k total · input 1.2k · output 400",
  ]);
  expect(buildUsageTooltipLines({ inputTokens: 500, outputTokens: 100 }, mockTranslate)).toEqual([
    "Tokens: 600 total · input 500 · output 100",
    "Cost unavailable for this turn; showing usage only",
  ]);

  const shortMsg = Array.from({ length: LONG_USER_MESSAGE_VISUAL_LINE_THRESHOLD }, (_, i) => `L${i + 1}`).join("\n");
  const longMsg = Array.from({ length: LONG_USER_MESSAGE_VISUAL_LINE_THRESHOLD + 1 }, (_, i) => `L${i + 1}`).join("\n");
  expect(shouldAutoCollapseUserMessageContent(shortMsg)).toBe(false);
  expect(shouldAutoCollapseUserMessageContent(longMsg)).toBe(true);
});

test("deleteSoloMessage enforces user-only vs assistant-turn semantics and logout resets edit/sidechat drafts", () => {
  const sid = "sess-del-unit";
  messagesBySession.set({
    ...messagesBySession(),
    [sid]: [
      { id: "u1", sessionId: sid, role: "user", content: "Q1", createdAt: 1000 },
      { id: "a1", sessionId: sid, role: "assistant", content: "A1a", createdAt: 1001 },
      { id: "a2", sessionId: sid, role: "assistant", content: "A1b", createdAt: 1002 },
      { id: "u2", sessionId: sid, role: "user", content: "Q2", createdAt: 1003 },
      { id: "a3", sessionId: sid, role: "assistant", content: "A2", createdAt: 1004 },
    ],
  });

  // Blocked while streaming
  isStreaming.set(true);
  expect(deleteSoloMessage(sid, "u1")).toBe(false);
  expect(messagesBySession()[sid].length).toBe(5);
  isStreaming.set(false);

  // Deleting assistant message removes the entire assistant turn (a1 + a2), preserving u1, u2, a3.
  expect(deleteSoloMessage(sid, "a1")).toBe(true);
  expect(messagesBySession()[sid].map((m) => m.id)).toEqual(["u1", "u2", "a3"]);

  // Deleting user message removes only that user row.
  expect(deleteSoloMessage(sid, "u1")).toBe(true);
  expect(messagesBySession()[sid].map((m) => m.id)).toEqual(["u2", "a3"]);

  // Logout reset clears sideChatDraft and editingMessage* state (account isolation).
  sideChatDraft.set("> <!-- cindy-composer-quote -->\n> leaked quote");
  editingMessageId.set("u2");
  editingMessageDraft.set("leaked edit");
  editingMessageSubmitting.set(true);
  resetAccountScopedStores();
  expect(sideChatDraft()).toBe("");
  expect(editingMessageId()).toBeNull();
  expect(editingMessageDraft()).toBe("");
  expect(editingMessageSubmitting()).toBe(false);
});

test("compositeHexOver handles translucent base surfaces (surface-chip) accurately without washing out to white/black", () => {
  // Dark theme: surface-chip (#ffffff0f) over background (#191919), then surface-hover (#ffffff14)
  const darkChip = compositeHexOver("#191919", "#ffffff0f");
  const darkHover = compositeHexOver(darkChip, "#ffffff14");
  expect(darkChip).not.toBe("#ffffff");
  expect(darkHover).not.toBe("#ffffff");
  // Dark surface + ~6% white + ~8% white stays dark grey (~#373737)
  const rDark = parseInt(darkHover.slice(1, 3), 16);
  expect(rDark).toBeGreaterThan(30);
  expect(rDark).toBeLessThan(80);

  // Light theme: surface-chip (#0000000d) over background (#ffffff), then surface-hover (#00000014)
  const lightChip = compositeHexOver("#ffffff", "#0000000d");
  const lightHover = compositeHexOver(lightChip, "#00000014");
  expect(lightChip).not.toBe("#000000");
  expect(lightHover).not.toBe("#000000");
  const rLight = parseInt(lightHover.slice(1, 3), 16);
  expect(rLight).toBeGreaterThan(200);
  expect(rLight).toBeLessThan(250);
});

test("editLastUserMessageAndResend rejects non-last user message keeping draft intact and preserves quotesEncoded on commit", async () => {
  const sid = "sess-edit-unit";
  const wsId = "ws-edit-unit";
  connectionMode.set("demo");
  workspaces.set([{ id: wsId, name: "edit-ws", kind: "awb", rootUri: "awb://edit-ws", updatedAt: 1000 }]);
  activeWorkspaceId.set(wsId);
  sessions.set([
    {
      id: sid,
      workspaceId: wsId,
      title: "Edit Test",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 1000,
    },
  ]);
  activeSessionId.set(sid);
  messagesBySession.set({
    [sid]: [
      { id: "u1", sessionId: sid, role: "user", content: "First", createdAt: 1000 },
      { id: "a1", sessionId: sid, role: "assistant", content: "Reply 1", createdAt: 1001 },
      { id: "u2", sessionId: sid, role: "user", content: "Second", createdAt: 1002 },
    ],
  });

  // Attempting to edit non-last user message throws and preserves active edit draft
  editingMessageId.set("u1");
  editingMessageDraft.set("Unsaved edit draft");
  let failed = false;
  try {
    await editLastUserMessageAndResend(sid, "u1", "Unsaved edit draft", true);
  } catch {
    failed = true;
  }
  expect(failed).toBe(true);
  expect(editingMessageId()).toBe("u1");
  expect(editingMessageDraft()).toBe("Unsaved edit draft");

  // Editing last user message with quotesEncoded preserves flag and clears edit state on success
  editingMessageId.set("u2");
  editingMessageDraft.set("> legacy quoted text\n\nStill short");
  await editLastUserMessageAndResend(sid, "u2", "> legacy quoted text\n\nStill short", true, {
    quotesEncoded: true,
  });
  expect(editingMessageId()).toBeNull();
  expect(editingMessageDraft()).toBe("");
  const updatedUsers = (messagesBySession()[sid] ?? []).filter((m) => m.role === "user");
  const lastUser = updatedUsers[updatedUsers.length - 1];
  expect(lastUser?.quotesEncoded).toBe(true);

  // Quote-excluded collapse: a 20-line quote chip + 1-line question must NOT auto-collapse
  const hugeQuote = Array.from({ length: 20 }, (_, i) => `Quoted line ${i + 1}`).join("\n");
  const quotedContent = formatQuotesForSend([{ text: hugeQuote }], "Explain this briefly.");
  const segs = parseChatQuoteSegments(quotedContent);
  expect(shouldAutoCollapseUserMessageContent(joinChatQuoteTextSegments(segs))).toBe(false);

  resetAccountScopedStores();
});

test("SQLite cold-restart persistence preserves quotesEncoded, usage, and does not resurrect deleted messages", async () => {
  const store = BeatriceStore.openPath(":memory:");
  const owner = "https://cp.test::operator";
  const ws = {
    id: "ws-sql-1",
    name: "sql-ws",
    kind: "awb" as const,
    rootUri: "awb://sql-ws",
    updatedAt: 1000,
  };
  const sess = {
    id: "sess-sql-1",
    workspaceId: ws.id,
    title: "SQLite Parity",
    engine: "claude-code" as const,
    model: "claude-sonnet-4-6",
    permissionMode: "default" as const,
    updatedAt: 1000,
  };
  const initialMsgs = [
    {
      id: "m-u1",
      sessionId: sess.id,
      role: "user" as const,
      content: "> <!-- cindy-composer-quote -->\n> quote body\n\nquestion",
      quotesEncoded: true,
      createdAt: 1000,
    },
    {
      id: "m-a1",
      sessionId: sess.id,
      role: "assistant" as const,
      content: "answer 1",
      usage: { inputTokens: 1200, outputTokens: 350, costUsd: 0.02 },
      createdAt: 1001,
    },
    {
      id: "m-u2",
      sessionId: sess.id,
      role: "user" as const,
      content: "to be deleted",
      createdAt: 1002,
    },
  ];

  // Initial write
  persistRealAccountState(owner, store, [sess], { [sess.id]: initialMsgs });

  // Delete m-u2 and re-persist dirty session
  const afterDelete = initialMsgs.filter((m) => m.id !== "m-u2");
  persistRealAccountState(owner, store, [sess], { [sess.id]: afterDelete }, new Set([sess.id]));

  // Simulate cold restart hydration from SQLite
  const hydrated = await hydrateRealAccountState(owner, store, [ws]);
  expect(hydrated).not.toBeNull();
  const restored = hydrated!.messagesBySession[sess.id] ?? [];
  expect(restored.map((m) => m.id)).toEqual(["m-u1", "m-a1"]);
  expect(restored[0].quotesEncoded).toBe(true);
  expect(restored[1].usage).toEqual({ inputTokens: 1200, outputTokens: 350, costUsd: 0.02 });
});

