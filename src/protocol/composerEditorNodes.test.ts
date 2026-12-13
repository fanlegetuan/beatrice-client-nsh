import { expect, test } from "nsh/test";
import { StarterKit, createRichEditor, type RichNodeJSON } from "nsh/base";
import {
  COMPOSER_QUOTE_NODE_TYPE,
  LONG_PASTE_CHAR_THRESHOLD,
  LONG_PASTE_LINE_THRESHOLD,
  LONG_PASTE_MAX_CHARS,
  MENTION_CHIP_NODE_TYPE,
  PASTED_TEXT_CHIP_NODE_TYPE,
  appendQuoteToComposerDocJson,
  composerDocJsonIsEmpty,
  composerQuoteAttrsToChatQuote,
  computeListContinuation,
  computeTextareaBackspace,
  computeTextareaContinuation,
  countPasteLines,
  detectComposerTriggers,
  docJsonContainsAtomChip,
  docJsonContainsStructuredList,
  formatMentionRef,
  hasUserVisibleText,
  htmlCarriesOwnChipMarkup,
  insertMentionChipInDocJson,
  isLongPasteText,
  matchListPrefix,
  mentionChipDisplayLabel,
  mentionChipIconName,
  parseMentionToken,
  pastedProjectChipAttrs,
  pastedSessionChipAttrs,
  plainNewlineEdit,
  plainTextToComposerDocJson,
  quoteSegmentsToComposerDocJson,
  sanitizeSessionChipTitle,
  scanBlockCaretLine,
  segmentPastedContent,
  serializeComposerDocJson,
  serializeProjectChipText,
  serializeSessionChipText,
  toWorkdirRelativePath,
  trimPathCandidate,
  withinMaxLength,
} from "../components/new-chat/composerEditorNodesModel";
import { createComposerQuoteExtension } from "../components/new-chat/ComposerQuoteNode";
import { createMentionChipExtension } from "../components/new-chat/MentionChipNode";
import {
  applyPastedTextChipEditAtPos,
  createPastedTextChipExtension,
  replacePastedTextChipAtPos,
} from "../components/new-chat/PastedTextChipNode";
import {
  composerDocJson,
  composerHasAtomChips,
} from "../components/new-chat/composerEditorBus";
import { insertComposerMentionChip } from "../components/new-chat/composerEditorCommands";
import { parseChatQuoteSegments } from "../components/chat/chatQuotesModel";
import { composerDraft } from "../state/appStore";
import { resetM3AccountState } from "../state/m3Store";

test("composerPasteListModel: list continuation, textarea Shift/Alt+Enter & Backspace, and maxLength", () => {
  // Zero-width format chars and control chars are invisible
  expect(hasUserVisibleText("")).toBe(false);
  expect(hasUserVisibleText("   \t\n\u200B\u200D\x00")).toBe(false);
  expect(hasUserVisibleText("a")).toBe(true);
  expect(hasUserVisibleText("中文")).toBe(true);

  // Prefix ordering: checkbox matches before bullet
  expect(matchListPrefix("- [x] done")).toEqual({ prefixLength: 6, nextPrefix: "- [ ] " });
  expect(matchListPrefix("- [ ]")).toEqual({ prefixLength: 5, nextPrefix: "- [ ] " });
  expect(matchListPrefix("  * item")).toEqual({ prefixLength: 4, nextPrefix: "  * " });
  expect(matchListPrefix("9. ninth")).toEqual({ prefixLength: 3, nextPrefix: "10. " });
  expect(matchListPrefix("3) third")).toEqual({ prefixLength: 3, nextPrefix: "4) " });
  expect(matchListPrefix("2、中文")).toEqual({ prefixLength: 2, nextPrefix: "3、" });
  expect(matchListPrefix("100、too-long")).toBeNull();
  expect(matchListPrefix("> quote")).toEqual({ prefixLength: 2, nextPrefix: "> " });

  // Empty-item detection checks both sides of caret (`1. |todo` splits instead of exiting)
  expect(computeListContinuation("1. ", "")).toEqual({ action: "exit" });
  expect(computeListContinuation("1. ", "todo")).toEqual({ action: "continue", insert: "2. " });
  expect(computeListContinuation("- [ ] \u200B", "")).toEqual({ action: "exit" });

  // Textarea Shift/Alt+Enter continuation & exit
  const cont = computeTextareaContinuation("1. first", 8, 8);
  expect(cont).toEqual({ value: "1. first\n2. ", caret: 12 });

  const split = computeTextareaContinuation("1. todo", 3, 3);
  expect(split).toEqual({ value: "1. \n2. todo", caret: 7 });

  const exitOnEnter = computeTextareaContinuation("1. first\n2. ", 12, 12);
  expect(exitOnEnter).toEqual({ value: "1. first\n", caret: 9 });

  // Non-collapsed selection passes through
  expect(computeTextareaContinuation("1. first", 2, 8)).toBeNull();

  // Single Backspace at end of empty list item removes prefix while keeping newline
  const bsExit = computeTextareaBackspace("1. first\n2. ", 12, 12);
  expect(bsExit).toEqual({ value: "1. first\n", caret: 9 });
  // Mid-line or non-empty item passes through
  expect(computeTextareaBackspace("1. first\n2. x", 12, 12)).toBeNull();
  expect(computeTextareaBackspace("1. first\n2. x", 13, 13)).toBeNull();

  expect(withinMaxLength(undefined, "abc")).toBe(true);
  expect(withinMaxLength(5, "12345")).toBe(true);
  expect(withinMaxLength(5, "123456")).toBe(false);
  expect(plainNewlineEdit("hello world", 5, 6)).toEqual({ value: "hello\nworld", caret: 6 });
});

test("composerPasteListModel: long-paste thresholds, own-chip HTML guard, and deep-link/path segmentation", () => {
  expect(LONG_PASTE_LINE_THRESHOLD).toBe(24);
  expect(LONG_PASTE_CHAR_THRESHOLD).toBe(4000);
  expect(LONG_PASTE_MAX_CHARS).toBe(2_000_000);

  const lines23 = Array.from({ length: 23 }, (_, i) => `line ${i + 1}`).join("\n");
  const lines24 = Array.from({ length: 24 }, (_, i) => `line ${i + 1}`).join("\n");
  expect(countPasteLines(lines23)).toBe(23);
  expect(countPasteLines(lines24)).toBe(24);
  expect(isLongPasteText(lines23)).toBe(false);
  expect(isLongPasteText(lines24)).toBe(true);
  expect(isLongPasteText("x".repeat(3999))).toBe(false);
  expect(isLongPasteText("x".repeat(4000))).toBe(true);
  expect(isLongPasteText("x".repeat(LONG_PASTE_MAX_CHARS + 1))).toBe(false);

  expect(htmlCarriesOwnChipMarkup('<span data-pasted-text-chip="">x</span>')).toBe(true);
  expect(htmlCarriesOwnChipMarkup('<span data-mention-chip="">x</span>')).toBe(true);
  expect(htmlCarriesOwnChipMarkup('<span data-composer-quote="">x</span>')).toBe(true);
  expect(htmlCarriesOwnChipMarkup("<p>ordinary html</p>")).toBe(false);

  // Path candidate trimming & workdir relative conversion
  expect(trimPathCandidate("/srv/app/src/index.ts:42:7,")).toBe("/srv/app/src/index.ts");
  expect(trimPathCandidate("/srv/app/dir/):12.")).toBe("/srv/app/dir");
  expect(toWorkdirRelativePath("/srv/app/src/App.tsx", "/srv/app/")).toBe("src/App.tsx");

  // Deep link segmentation: markdown balanced brackets + bare links + trailing punctuation
  const deepSegs = segmentPastedContent(
    "Check [[WIP] Plan](beatrice://session/sess-1) and cindy://project/%2Fsrv%2Fdemo.",
  );
  expect(deepSegs).toEqual([
    { kind: "text", text: "Check " },
    { kind: "session", href: "beatrice://session/sess-1", label: "[WIP] Plan" },
    { kind: "text", text: " and " },
    { kind: "project", href: "cindy://project/%2Fsrv%2Fdemo", label: null },
    { kind: "text", text: "." },
  ]);

  // Single standalone workspace path (including trailing slash) upgrades; diagnostic suffix or prose stays plain text
  expect(
    segmentPastedContent("  /srv/app/src/  ", { workingDir: "/srv/app" }),
  ).toEqual([
    { kind: "text", text: "  " },
    { kind: "path", path: "/srv/app/src" },
    { kind: "text", text: "  " },
  ]);
  expect(
    segmentPastedContent("/srv/app/src/App.tsx:10", { workingDir: "/srv/app" }),
  ).toBeNull();
  expect(
    segmentPastedContent("Error at /srv/app/src/App.tsx:10", { workingDir: "/srv/app" }),
  ).toBeNull();
  expect(
    segmentPastedContent("/etc/passwd", { workingDir: "/srv/app" }),
  ).toBeNull();

  // Windows case-insensitive + slash normalization
  const winSegs = segmentPastedContent("c:/Code/App/src/main.ts", { workingDir: "C:\\Code\\App" });
  expect(winSegs).toEqual([{ kind: "path", path: "c:/Code/App/src/main.ts" }]);

  // Session & project chip attrs + serialization + `@`/`[]` sanitization
  expect(sanitizeSessionChipTitle("Fix [bug] @src/App.tsx")).toBe("Fix bug ＠src/App.tsx");
  const sessAttrs = pastedSessionChipAttrs({
    href: "beatrice://session/sess-1234567890",
    label: "Review [PR] @core",
  });
  expect(sessAttrs.titled).toBe(true);
  expect(serializeSessionChipText(sessAttrs)).toBe(
    "[Review PR ＠core](beatrice://session/sess-1234567890)",
  );
  const msgAnchorAttrs = pastedSessionChipAttrs({
    href: "beatrice://session/sess-1?message=msg-abcdef1234",
    label: "Ignored title",
  });
  expect(msgAnchorAttrs.titled).toBe(false);
  expect(serializeSessionChipText(msgAnchorAttrs)).toBe(
    "beatrice://session/sess-1?message=msg-abcdef1234",
  );

  const projAttrs = pastedProjectChipAttrs({
    href: "beatrice://project/%2Fsrv%2Fbeatrice",
    label: null,
  });
  expect(projAttrs.label).toBe("beatrice");
  expect(serializeProjectChipText(projAttrs)).toBe("beatrice://project/%2Fsrv%2Fbeatrice");
});

test("composerEditorNodesModel: mentionRefFormat, chip icons, QuoteNode doc transforms, and serialization", () => {
  // Mention quoting preserves Windows backslashes symmetrically
  expect(formatMentionRef("src/App.tsx")).toBe("src/App.tsx");
  expect(formatMentionRef("docs/My File.md")).toBe('"docs/My File.md"');
  expect(parseMentionToken('@"C:\\Users\\My Docs\\a.md"')).toEqual({
    ref: "C:\\Users\\My Docs\\a.md",
    quoted: true,
  });
  expect(parseMentionToken('@"say \\"hi\\".txt"')).toEqual({
    ref: 'say "hi".txt',
    quoted: true,
  });

  // Display label & icon mapping across all 9 kinds
  expect(mentionChipDisplayLabel({ kind: "dir", label: "src", path: "src" })).toBe("src/");
  expect(mentionChipDisplayLabel({ kind: "slash", label: "plan", path: "plan" })).toBe("/plan");
  expect(mentionChipIconName({ kind: "slash", label: "plan", path: "plan" })).toBeNull();
  expect(mentionChipIconName({ kind: "file", label: "App.tsx", path: "src/App.tsx" })).toBe("file-code");
  expect(mentionChipIconName({ kind: "dir", label: "src", path: "src" })).toBe("folder");
  expect(mentionChipIconName({ kind: "agent", label: "Explore", path: "Explore" })).toBe("sparkles");
  expect(mentionChipIconName({ kind: "project", label: "ws", path: "beatrice://project/ws" })).toBe("folder-open");
  expect(mentionChipIconName({ kind: "browser-tab", label: "Tab", path: "https://a.test" })).toBe("globe");
  expect(mentionChipIconName({ kind: "desktop-window", label: "Win", path: "win://1" })).toBe("monitor");
  expect(mentionChipIconName({ kind: "plugin-resource", label: "Res", path: "plug://1" })).toBe("plug");
  expect(
    mentionChipIconName({ kind: "session", label: "S1", path: "beatrice://session/s1" }),
  ).toBe("corner-down-right");
  expect(
    mentionChipIconName({ kind: "session", label: "M1", path: "beatrice://session/s1?message=m1" }),
  ).toBe("message-square-quote");

  // Empty doc checks are chip-aware and structured-list-aware
  const emptyDoc: RichNodeJSON = { type: "doc", content: [{ type: "paragraph" }] };
  expect(composerDocJsonIsEmpty(emptyDoc)).toBe(true);

  const quoteOnlyDoc = appendQuoteToComposerDocJson(emptyDoc, {
    text: "const x = 1;",
    sourcePath: "src/a.ts",
    startLine: 10,
    endLine: 12,
  });
  expect(docJsonContainsAtomChip(quoteOnlyDoc)).toBe(true);
  expect(composerDocJsonIsEmpty(quoteOnlyDoc)).toBe(false);

  const listOnlyDoc: RichNodeJSON = {
    type: "doc",
    content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }],
  };
  expect(docJsonContainsStructuredList(listOnlyDoc)).toBe(true);
  expect(composerDocJsonIsEmpty(listOnlyDoc)).toBe(false);

  // Full serialization with interleaved quote, mention (file with spaces + session anchor), pastedText, and list
  const richDoc: RichNodeJSON = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: COMPOSER_QUOTE_NODE_TYPE,
            attrs: { text: "line one", sourcePath: "src/App.tsx", startLine: 1, endLine: 2 },
          },
          { type: "text", text: "Please inspect " },
          {
            type: MENTION_CHIP_NODE_TYPE,
            attrs: { kind: "file", label: "My Spec.md", path: "docs/My Spec.md" },
          },
          { type: "text", text: " and " },
          {
            type: MENTION_CHIP_NODE_TYPE,
            attrs: {
              kind: "session",
              label: "msg-1",
              path: "beatrice://session/s1?message=msg-1",
              agentText: "Referenced reply",
            },
          },
          { type: "text", text: ":\n" },
          {
            type: PASTED_TEXT_CHIP_NODE_TYPE,
            attrs: { text: "RAW_PASTE_BODY", display: "Pasted text (24 lines)" },
          },
        ],
      },
      {
        type: "orderedList",
        attrs: { start: 1 },
        content: [
          {
            type: "listItem",
            content: [{ type: "paragraph", content: [{ type: "text", text: "Verify wire" }] }],
          },
        ],
      },
    ],
  };

  const serialized = serializeComposerDocJson(richDoc);
  expect(serialized.hasQuotes).toBe(true);
  expect(serialized.text).toContain("<!-- cindy-composer-quote -->");
  expect(serialized.text).toContain("> — source: src/App.tsx#L1-L2");
  expect(serialized.text).toContain('@"docs/My Spec.md"');
  expect(serialized.text).toContain("beatrice://session/s1?message=msg-1");
  expect(serialized.text).toContain("RAW_PASTE_BODY");
  expect(serialized.text).toContain("1. Verify wire");
  expect(serialized.mentions).toEqual([
    { type: "file", name: "My Spec.md", path: "docs/My Spec.md" },
  ]);
  expect(serialized.agentReferences.length).toBe(1);
  expect(serialized.agentReferences[0]).toMatchObject({
    kind: "message",
    sessionId: "s1",
    messageClientId: "msg-1",
    text: "Referenced reply",
  });

  // Verify global agentReferences offset points to the exact serialized wire slice even after a quote block
  const ref0 = serialized.agentReferences[0];
  expect(serialized.text.slice(ref0.start, ref0.end)).toBe("beatrice://session/s1?message=msg-1");

  // Slash trailing space, dir trailing `/`, agent `.md` stripping, and consecutive-quote pureLineBreakIsland guard
  const edgeDoc: RichNodeJSON = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: MENTION_CHIP_NODE_TYPE, attrs: { kind: "slash", label: "plan", path: "plan" } },
          { type: MENTION_CHIP_NODE_TYPE, attrs: { kind: "dir", label: "src", path: "src" } },
          { type: "text", text: " " },
          { type: MENTION_CHIP_NODE_TYPE, attrs: { kind: "agent", label: "Explore", path: "Explore.md" } },
          { type: "text", text: " " },
          { type: MENTION_CHIP_NODE_TYPE, attrs: { kind: "agent", label: "Nested", path: "agents/Nested.md" } },
        ],
      },
      {
        type: "paragraph",
        content: [
          { type: COMPOSER_QUOTE_NODE_TYPE, attrs: { text: "Q1" } },
          { type: "hardBreak" },
          { type: COMPOSER_QUOTE_NODE_TYPE, attrs: { text: "Q2" } },
        ],
      },
    ],
  };
  const edgeSerialized = serializeComposerDocJson(edgeDoc);
  expect(edgeSerialized.text.startsWith("/plan @src/ @Explore @agents/Nested.md")).toBe(true);
  // Upstream `composerQuoteDocument.ts:285-289`: pure hardBreak island between two quotes emits
  // `\n\n` + `\n` (`\n\n\n`) instead of inflating blank lines on both sides (`\n\n\n\n\n`).
  expect(edgeSerialized.text).toContain("> Q1\n\n\n> <!-- cindy-composer-quote -->\n> Q2");
  expect(edgeSerialized.text).not.toContain("\n\n\n\n");

  // Round-trip quote segments <-> composer doc JSON
  const segments = parseChatQuoteSegments(serialized.text);
  const restoredDoc = quoteSegmentsToComposerDocJson(segments);
  expect(docJsonContainsAtomChip(restoredDoc)).toBe(true);
  expect(composerQuoteAttrsToChatQuote({ text: "hi", sourcePath: null, startLine: null, endLine: null })).toEqual({
    text: "hi",
  });

  // Trigger detection & mention/slash chip insertion (no double space on slash!)
  const mentionTriggerDoc = plainTextToComposerDocJson("Check @App");
  expect(detectComposerTriggers(mentionTriggerDoc)).toEqual({
    slashOpen: false,
    slashQuery: "",
    mentionOpen: true,
    mentionQuery: "App",
  });
  const afterInsert = insertMentionChipInDocJson(
    mentionTriggerDoc,
    { kind: "file", label: "App.tsx", path: "src/App.tsx" },
    "@",
  );
  expect(serializeComposerDocJson(afterInsert).text).toBe("Check @src/App.tsx ");
  const afterSlash = insertMentionChipInDocJson(
    plainTextToComposerDocJson("/pl focus"),
    { kind: "slash", label: "plan", path: "plan" },
    "/",
  );
  expect(serializeComposerDocJson(afterSlash).text).toBe("/plan focus");

  // scanBlockCaretLine: mid-paragraph, hardBreak lines, atom chip `\uFFFC`, and exact lineStartAbsPos
  const multiLinePara: RichNodeJSON = {
    type: "paragraph",
    content: [
      { type: "text", text: "1. first" },
      { type: "hardBreak" },
      { type: "text", text: "2. " },
      { type: "hardBreak" },
      { type: "text", text: "tail" },
    ],
  };
  // Caret at end of `"2. "` (offset = 8 + 1 + 3 = 12), content starts at absPos 1
  const atEmptyItemEnd = scanBlockCaretLine(multiLinePara, 12, 1);
  expect(atEmptyItemEnd).toEqual({
    lineBeforeCaret: "2. ",
    lineAfterCaret: "",
    lineStartOffset: 9,
    lineStartAbsPos: 10,
    atLineEnd: true,
  });
  // Caret mid-line (`1. |first`, offset = 3)
  const midFirstLine = scanBlockCaretLine(multiLinePara, 3, 1);
  expect(midFirstLine.lineBeforeCaret).toBe("1. ");
  expect(midFirstLine.lineAfterCaret).toBe("first");
  expect(midFirstLine.atLineEnd).toBe(false);

  // Bus fallback & logout reset
  const prevDraft = composerDraft();
  try {
    composerDraft.set("hello @sr");
    insertComposerMentionChip({ kind: "file", label: "App.tsx", path: "src/App.tsx" }, "@");
    expect(composerDraft()).toBe("hello @src/App.tsx ");
    composerDocJson.set(afterInsert);
    composerHasAtomChips.set(true);
    resetM3AccountState();
    expect(composerDocJson()).toBeNull();
    expect(composerHasAtomChips()).toBe(false);
  } finally {
    composerDraft.set(prevDraft);
    resetM3AccountState();
  }
});

test("composerEditorNodes: RichEditor parseDOM/toDOM HTML round-trip and pos-targeted PastedTextChip edits", () => {
  const makeEditor = (content: RichNodeJSON) =>
    createRichEditor({
      content,
      format: "json",
      extensions: [
        StarterKit.configure({
          heading: false,
          blockquote: false,
          codeBlock: false,
          horizontalRule: false,
          bold: false,
          italic: false,
          strike: false,
          code: false,
          underline: false,
          highlight: false,
          subscript: false,
          superscript: false,
          link: false,
          image: false,
          taskList: false,
          taskItem: false,
          typography: false,
          trailingNode: false,
        }),
        createMentionChipExtension(),
        createPastedTextChipExtension(),
        createComposerQuoteExtension(),
      ],
    });

  // 1. HTML round-trip preserves all 3 custom inline atoms and their attributes
  const srcEditor = makeEditor({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: MENTION_CHIP_NODE_TYPE,
            attrs: {
              kind: "session",
              label: "Release Plan",
              path: "beatrice://session/sess-9",
              titled: true,
              agentText: "Summary body",
            },
          },
          { type: "text", text: " " },
          {
            type: PASTED_TEXT_CHIP_NODE_TYPE,
            attrs: { text: "lineA\nlineB", display: "Pasted text (2 lines)" },
          },
          { type: "text", text: " " },
          {
            type: COMPOSER_QUOTE_NODE_TYPE,
            attrs: { text: "quoted snippet", sourcePath: "src/a.ts", startLine: 5, endLine: 8 },
          },
        ],
      },
    ],
  });

  const html = srcEditor.getHTML();
  expect(htmlCarriesOwnChipMarkup(html)).toBe(true);
  expect(html).toContain("data-mention-chip");
  expect(html).toContain("data-pasted-text-chip");
  expect(html).toContain("data-composer-quote");

  const dstEditor = makeEditor({ type: "doc", content: [{ type: "paragraph" }] });
  dstEditor.pasteHTML(html);
  const roundTripped = serializeComposerDocJson(dstEditor.getJSON());
  expect(roundTripped.text).toContain("[Release Plan](beatrice://session/sess-9)");
  expect(roundTripped.text).toContain("lineA\nlineB");
  expect(roundTripped.text).toContain("> — source: src/a.ts#L5-L8");
  expect(roundTripped.hasQuotes).toBe(true);

  srcEditor.dispose();
  dstEditor.dispose();

  // 2. Duplicate identical PastedTextChip nodes: editing/replacing the second chip by exact pos
  //    leaves the first identical chip untouched!
  const dupEditor = makeEditor({
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: PASTED_TEXT_CHIP_NODE_TYPE,
            attrs: { text: "SAME_BODY", display: "Pasted text (1 line)" },
          },
          { type: "text", text: "|" },
          {
            type: PASTED_TEXT_CHIP_NODE_TYPE,
            attrs: { text: "SAME_BODY", display: "Pasted text (1 line)" },
          },
        ],
      },
    ],
  });
  // Positions inside doc: 0=<p>, 1=chip#1 (size 1), 2="|" (size 1), 3=chip#2 (size 1)
  expect(applyPastedTextChipEditAtPos(dupEditor, 3, "SAME_BODY", {
    text: "UPDATED_SECOND",
    display: "Pasted text (1 line)",
  })).toBe(true);
  expect(serializeComposerDocJson(dupEditor.getJSON()).text).toBe("SAME_BODY|UPDATED_SECOND");

  expect(replacePastedTextChipAtPos(dupEditor, 3, "UPDATED_SECOND", "plain\nlines")).toBe(true);
  expect(serializeComposerDocJson(dupEditor.getJSON()).text).toBe("SAME_BODY|plain\nlines");
  // First chip at pos 1 is still a pastedTextChip atom!
  expect(dupEditor.nodeAt(1)?.type).toBe(PASTED_TEXT_CHIP_NODE_TYPE);
  dupEditor.dispose();
});
