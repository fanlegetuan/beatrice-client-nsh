/**
 * M2 Batch 1 unit tests: MarkdownDiffBlock, MarkdownTable, Mermaid autofix,
 * streaming markdown repair, and stream-fade preference persistence.
 */
import { Storage } from "nsh";
import { expect, test } from "nsh/test";
import {
  DIFF_MAX_PREVIEW_ROWS,
  buildMarkdownDiffView,
  parseDiffText,
} from "../components/chat/markdownDiffModel";
import {
  compareCells,
  filterAndSortRowIndexes,
  inlineNodesToText,
  nextTableSort,
  normalizeTextViewTable,
  sortRowIndexes,
  tableToCsv,
  tableToMarkdown,
} from "../components/chat/markdownTableModel";
import {
  MAX_REPAIR_LINE_LENGTH,
  findUnterminatedFenceBody,
  repairMermaidSource,
  repairStreamingMarkdown,
} from "../components/chat/mermaidAutofixModel";
import { isStreamFadeActive } from "../components/chat/MarkdownRenderer";
import { Mermaid } from "beatrice-native";
import { resetAccountScopedStores } from "../state/app/coreSignals";
import { mediaLightboxState, openMermaidLightbox } from "../state/lightboxStore";
import { loadPersonalPrefsFromStorage, setPersonalPref, streamFadeEnabled } from "../state/m3Store";
import { activeMarkdownTableModal, openMarkdownTableModal } from "../state/markdownTableModalStore";
import { setActivePersistenceOwner } from "../state/persistence";

test("parseDiffText classifies headers as ctx, strips +/- markers, and caps streaming rows at DIFF_MAX_PREVIEW_ROWS", () => {
  const sample = [
    "",
    "--- a/src/theme/scale.ts",
    "+++ b/src/theme/scale.ts",
    "@@ -10,3 +10,3 @@",
    " export const FONT = {",
    "-  sm: 13,",
    "+  sm: 14,",
    "-tight",
    "+tight2",
    "",
  ].join("\n");

  const lines = parseDiffText(sample);
  expect(lines).toHaveLength(8);
  expect(lines[0]).toEqual({ type: "ctx", text: "--- a/src/theme/scale.ts", lineNum: 1 });
  expect(lines[1]).toEqual({ type: "ctx", text: "+++ b/src/theme/scale.ts", lineNum: 2 });
  expect(lines[2]).toEqual({ type: "ctx", text: "@@ -10,3 +10,3 @@", lineNum: 3 });
  expect(lines[3]).toEqual({ type: "ctx", text: " export const FONT = {", lineNum: 4 });
  expect(lines[4]).toEqual({ type: "del", text: " sm: 13,", lineNum: 5 });
  expect(lines[5]).toEqual({ type: "add", text: " sm: 14,", lineNum: 6 });
  expect(lines[6]).toEqual({ type: "del", text: "tight", lineNum: 7 });
  expect(lines[7]).toEqual({ type: "add", text: "tight2", lineNum: 8 });

  // Streaming cap: 700 lines truncates to DIFF_MAX_PREVIEW_ROWS (600)
  const bigDiff = Array.from({ length: 700 }, (_, i) => `+ line ${i}`).join("\n");
  const streamingView = buildMarkdownDiffView(bigDiff, true);
  expect(streamingView.lines).toHaveLength(DIFF_MAX_PREVIEW_ROWS);
  expect(streamingView.totalLines).toBe(700);
  expect(streamingView.truncated).toBe(true);
  expect(streamingView.gutterDigits).toBe(3);

  const settledView = buildMarkdownDiffView(bigDiff, false);
  expect(settledView.lines).toHaveLength(700);
  expect(settledView.truncated).toBe(false);
});

test("markdownTableModel sorts numerically with empty cells last, filters case-insensitively, and exports Markdown & CSV", () => {
  expect(compareCells("9", "10")).toBeLessThan(0);
  expect(compareCells("2", "beta")).toBeLessThan(0);
  expect(compareCells("alpha", "Beta")).toBeLessThan(0);

  const rows = [
    ["Beta", "10", "x"],
    ["Alpha", "", "y"],
    ["Gamma", "2", "z"],
    ["Delta", "2", "w"],
  ];

  // Empty cell stays last in BOTH asc and desc; ties break stably by original index
  expect(sortRowIndexes(rows, { column: 1, dir: "asc" })).toEqual([2, 3, 0, 1]);
  expect(sortRowIndexes(rows, { column: 1, dir: "desc" })).toEqual([0, 2, 3, 1]);
  expect(sortRowIndexes(rows, null)).toEqual([0, 1, 2, 3]);

  expect(nextTableSort(null, 1)).toEqual({ column: 1, dir: "asc" });
  expect(nextTableSort({ column: 1, dir: "asc" }, 1)).toEqual({ column: 1, dir: "desc" });
  expect(nextTableSort({ column: 1, dir: "desc" }, 1)).toBeNull();
  expect(nextTableSort({ column: 1, dir: "asc" }, 0)).toEqual({ column: 0, dir: "asc" });

  expect(filterAndSortRowIndexes(rows, { column: 0, dir: "asc" }, "al")).toEqual([1]);

  const md = tableToMarkdown(["Col|A", "B\\C"], [["a|b", "c\\d"]]);
  expect(md).toBe("| Col\\|A | B\\\\C |\n| --- | --- |\n| a\\|b | c\\\\d |");

  const csv = tableToCsv(["Name", "Notes"], [["Alice", 'Hi, "Bob"\nLine2']]);
  expect(csv).toBe('Name,Notes\nAlice,"Hi, ""Bob""\nLine2"');

  const inlineText = inlineNodesToText([
    { type: "strong", content: [{ type: "text", text: "Bold" }] },
    { type: "text", text: " " },
    { type: "code", code: "x=1" },
  ]);
  expect(inlineText).toBe("Bold x=1");

  const normalized = normalizeTextViewTable({
    head: [{ content: [{ type: "text", text: "Module" }] }],
    rows: [[{ content: [{ type: "code", code: "TextView" }] }]],
    align: ["left"],
  });
  expect(normalized.headerText).toEqual(["Module"]);
  expect(normalized.rowText).toEqual([["TextView"]]);
  expect(normalized.align).toEqual(["left"]);
});

test("repairMermaidSource repairs flowchart syntax safely while preserving sequence diagrams and scale guards", () => {
  const brokenFlow = [
    "flowchart LR",
    "  // comment line",
    "  subgraph Core[Main Core]",
    "    A[http://api:8080/v1] →|calls API| B(step: 1/2)",
    "    C[(Database)] --> D{a/b?}",
    "  end",
  ].join("\n");

  const fixed = repairMermaidSource(brokenFlow);
  expect(fixed).toContain("  %% comment line");
  expect(fixed).toContain("  subgraph Core [Main Core]");
  expect(fixed).toContain('A["http://api:8080/v1"] -->|"calls API"| B("step: 1/2")');
  // Shape modifier [(Database)] must not be quoted
  expect(fixed).toContain('C[(Database)] --> D{"a/b?"}');

  // Non-flowchart diagram: only // -> %% applies, arrows stay untouched
  const seq = "sequenceDiagram\n  // note\n  A->>B: hello → world";
  expect(repairMermaidSource(seq)).toBe("sequenceDiagram\n  %% note\n  A->>B: hello → world");

  // Scale guard bails out without backtracking
  const hugeLine = `flowchart LR\n  A[${"x:".repeat(MAX_REPAIR_LINE_LENGTH)}]`;
  expect(repairMermaidSource(hugeLine)).toBe(hugeLine);
});

test("findUnterminatedFenceBody and repairStreamingMarkdown handle unclosed fences, backticks, links, and emphasis", () => {
  expect(findUnterminatedFenceBody("```mermaid\nflowchart LR\n  A --> B")).toBe(
    "flowchart LR\n  A --> B",
  );
  expect(findUnterminatedFenceBody("```mermaid\nflowchart LR\n  A --> B\n```")).toBeNull();

  // Unclosed fence gets temporarily closed
  expect(repairStreamingMarkdown("```ts\nconst a = 1")).toBe("```ts\nconst a = 1\n```");
  // Odd inline backtick skips inline emphasis repair
  expect(repairStreamingMarkdown("code `**unclosed")).toBe("code `**unclosed");
  // Trailing partial image/link falls back to visible text
  expect(repairStreamingMarkdown("See ![diagram](https://ex.com/img")).toBe("See diagram");
  expect(repairStreamingMarkdown("Read [docs](https://ex.com/doc")).toBe("Read docs");
  // Unbalanced bold/italic on active line closes cleanly
  expect(repairStreamingMarkdown("Hello **world")).toBe("Hello **world**");
  expect(repairStreamingMarkdown("Hello *world")).toBe("Hello *world*");
  // Bullet list marker does not trigger italic closing
  expect(repairStreamingMarkdown("* item one")).toBe("* item one");
});

test("streamFadeEnabled combines with reducedMotion and persists via Storage", async () => {
  expect(isStreamFadeActive(true, false)).toBe(true);
  expect(isStreamFadeActive(true, true)).toBe(false);
  expect(isStreamFadeActive(false, false)).toBe(false);

  setPersonalPref("streamFadeEnabled", "false");
  expect(streamFadeEnabled()).toBe(false);
  expect(await Storage.getItem("beatrice.pref.streamFadeEnabled")).toBe("false");

  streamFadeEnabled.set(true);
  loadPersonalPrefsFromStorage();
  await new Promise((r) => setTimeout(r, 10));
  expect(streamFadeEnabled()).toBe(false);

  setPersonalPref("streamFadeEnabled", "true");
  expect(streamFadeEnabled()).toBe(true);
});

test("multi-account isolation keeps streamFadeEnabled independent per account namespace", async () => {
  setActivePersistenceOwner("acct-alpha");
  setPersonalPref("streamFadeEnabled", "false");
  expect(streamFadeEnabled()).toBe(false);

  setActivePersistenceOwner("acct-beta");
  setPersonalPref("streamFadeEnabled", "true");
  expect(streamFadeEnabled()).toBe(true);

  setActivePersistenceOwner("acct-alpha");
  loadPersonalPrefsFromStorage();
  await new Promise((r) => setTimeout(r, 15));
  expect(streamFadeEnabled()).toBe(false);

  setActivePersistenceOwner("acct-beta");
  loadPersonalPrefsFromStorage();
  await new Promise((r) => setTimeout(r, 15));
  expect(streamFadeEnabled()).toBe(true);

  setActivePersistenceOwner(null);
});

test("resetAccountScopedStores clears MarkdownTableModal and MediaLightboxModal on logout", () => {
  openMarkdownTableModal({ headerText: ["Col"], align: ["left"], rowText: [["Val"]] });
  openMermaidLightbox("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=", "flowchart LR\n  A --> B", "Diagram");
  expect(activeMarkdownTableModal()).not.toBeNull();
  expect(mediaLightboxState()).not.toBeNull();

  resetAccountScopedStores();
  expect(activeMarkdownTableModal()).toBeNull();
  expect(mediaLightboxState()).toBeNull();
});

test("Mermaid.renderDataUri throws on irremediably broken syntax so MarkdownMermaidBlock shows error fallback", () => {
  const broken = "not_a_valid_diagram_type\n  %%% ??? <<<";
  expect(repairMermaidSource(broken)).toBe(broken);
  let threw = false;
  try {
    Mermaid.renderDataUri(broken);
  } catch {
    threw = true;
  }
  expect(threw).toBe(true);
});

