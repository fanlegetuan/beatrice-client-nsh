/**
 * Headless test harness for M4 Batch 2 UI components:
 *   - `ImageDiffPreview` (single mounted instance across reactive diff prop changes)
 *   - `MarkdownDiffPreview` (single mounted instance across reactive diff prop changes)
 *   - `PlainUnifiedDiff` (single mounted instance across unified/mutated/split/too-large transitions)
 *   - `InlineHtmlPreview` (ready, reload, modal guard, >2MB fallback)
 */
import { mount, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { ImageDiffPreview } from "../../features/right-sidebar/review/ImageDiffPreview";
import { MarkdownDiffPreview } from "../../features/right-sidebar/review/MarkdownDiffPreview";
import { PlainUnifiedDiff } from "../../features/right-sidebar/review/PlainUnifiedDiff";
import {
  IMAGE_PREVIEW_MAX_BYTES,
  MARKDOWN_PREVIEW_MAX_BYTES,
  type ReviewDiffHunk,
  type ReviewFileDiff,
  type ReviewImagePreviewData,
  type ReviewMarkdownPreviewData,
} from "../../features/right-sidebar/review/reviewDiffModel";
import { InlineHtmlPreview } from "../../features/right-sidebar/files/InlineHtmlPreview";
import { settingsOpen } from "../../state/appStore";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function makeDiff(overrides: Partial<ReviewFileDiff> & { id: string; path: string }): ReviewFileDiff {
  return {
    source: "unstaged",
    oldPath: overrides.path,
    status: "modified",
    kind: "text",
    size: 128,
    additions: 0,
    deletions: 0,
    isBinary: false,
    isSubmodule: false,
    isTooLarge: false,
    rawHeader: "",
    rawPatch: "",
    hunks: [],
    error: null,
    ...overrides,
  };
}

const SAMPLE_IMAGE_DIFF: ReviewFileDiff = makeDiff({
  id: "img-1",
  path: "assets/logo.png",
  kind: "binary",
  isBinary: true,
});

const MD_HUNK: ReviewDiffHunk = {
  index: 0,
  header: "@@ -1,1 +1,1 @@",
  oldStart: 1,
  oldLines: 1,
  newStart: 1,
  newLines: 1,
  section: "",
  selectableLines: [0, 1],
  raw: "@@ -1,1 +1,1 @@\n-# Old Title\n+# New Title",
  lines: [
    {
      index: 0,
      type: "delete",
      content: "# Old Title",
      raw: "-# Old Title",
      oldLineNumber: 1,
      newLineNumber: null,
      originalLineNumber: 1,
      selectable: true,
      noTrailingNewLine: false,
    },
    {
      index: 1,
      type: "add",
      content: "# New Title",
      raw: "+# New Title",
      oldLineNumber: null,
      newLineNumber: 1,
      originalLineNumber: 2,
      selectable: true,
      noTrailingNewLine: false,
    },
  ],
};

const SAMPLE_MD_DIFF: ReviewFileDiff = makeDiff({
  id: "md-1",
  path: "docs/guide.md",
  additions: 1,
  deletions: 1,
  hunks: [MD_HUNK],
});

function buildTextHunk(addedLine: string): ReviewDiffHunk {
  return {
    index: 0,
    header: "@@ -1,2 +1,2 @@",
    oldStart: 1,
    oldLines: 2,
    newStart: 1,
    newLines: 2,
    section: "",
    selectableLines: [1, 2],
    raw: `@@ -1,2 +1,2 @@\n const x = 1;\n-const msg = 'hello';\n+${addedLine}`,
    lines: [
      {
        index: 0,
        type: "context",
        content: "const x = 1;",
        raw: " const x = 1;",
        oldLineNumber: 1,
        newLineNumber: 1,
        originalLineNumber: 1,
        selectable: false,
        noTrailingNewLine: false,
      },
      {
        index: 1,
        type: "delete",
        content: "const msg = 'hello';",
        raw: "-const msg = 'hello';",
        oldLineNumber: 2,
        newLineNumber: null,
        originalLineNumber: 2,
        selectable: true,
        noTrailingNewLine: false,
      },
      {
        index: 2,
        type: "add",
        content: addedLine,
        raw: `+${addedLine}`,
        oldLineNumber: null,
        newLineNumber: 2,
        originalLineNumber: 3,
        selectable: true,
        noTrailingNewLine: false,
      },
    ],
  };
}

const SAMPLE_TEXT_DIFF: ReviewFileDiff = makeDiff({
  id: "txt-1",
  path: "src/app.ts",
  additions: 1,
  deletions: 1,
  hunks: [buildTextHunk("const msg = 'world';")],
});

const SAMPLE_TEXT_DIFF_UPDATED: ReviewFileDiff = makeDiff({
  id: "txt-1",
  path: "src/app.ts",
  additions: 1,
  deletions: 1,
  hunks: [buildTextHunk("const msg = 'reactive-update';")],
});

const SAMPLE_LARGE_DIFF: ReviewFileDiff = makeDiff({
  id: "large-1",
  path: "dist/bundle.js",
  kind: "too-large",
  isTooLarge: true,
  size: 10_000_000,
});

type Mode =
  | "image-loaded"
  | "image-too-large"
  | "image-error"
  | "image-missing"
  | "md-loaded"
  | "md-too-large"
  | "md-error"
  | "plain-unified"
  | "plain-updated"
  | "plain-split"
  | "plain-too-large"
  | "html-ready"
  | "html-modal-guard"
  | "html-too-large";

export default function RightSidebarReviewFilesHarness() {
  const mode = signal<Mode>("image-loaded");
  const hunkClicked = signal<string>("");
  const openedFile = signal<string>("");

  const isImageGroup = () =>
    mode() === "image-loaded" ||
    mode() === "image-too-large" ||
    mode() === "image-error" ||
    mode() === "image-missing";

  const isMdGroup = () =>
    mode() === "md-loaded" || mode() === "md-too-large" || mode() === "md-error";

  const isPlainGroup = () =>
    mode() === "plain-unified" ||
    mode() === "plain-updated" ||
    mode() === "plain-split" ||
    mode() === "plain-too-large";

  async function loadImage(diff: ReviewFileDiff): Promise<ReviewImagePreviewData> {
    if (diff.id === "img-err") throw new Error("network boom");
    if (diff.id === "img-miss") {
      return { diffId: diff.id, old: null, new: null, maxBytes: IMAGE_PREVIEW_MAX_BYTES };
    }
    if (diff.id === "img-big") {
      return {
        diffId: diff.id,
        maxBytes: IMAGE_PREVIEW_MAX_BYTES,
        old: { present: true, oid: "a", mime: "image/png", size: 5_000_000, tooLarge: true },
        new: { present: true, oid: "b", mime: "image/png", size: 1024, dataUrl: TINY_PNG },
      };
    }
    return {
      diffId: diff.id,
      maxBytes: IMAGE_PREVIEW_MAX_BYTES,
      old: { present: true, oid: "a", mime: "image/png", size: 512, dataUrl: TINY_PNG },
      new: { present: true, oid: "b", mime: "image/png", size: 768, dataUrl: TINY_PNG },
    };
  }

  async function loadMd(diff: ReviewFileDiff): Promise<ReviewMarkdownPreviewData> {
    if (diff.id === "md-err") throw new Error("disk read failed");
    if (diff.id === "md-big") {
      return {
        diffId: diff.id,
        content: null,
        size: MARKDOWN_PREVIEW_MAX_BYTES + 1024,
        baseDir: "/ws",
        maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
        reason: "too-large",
        error: null,
      };
    }
    return {
      diffId: diff.id,
      content: "# New Title\n\nRendered rich preview content.",
      size: 42,
      baseDir: "/ws",
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: null,
      error: null,
    };
  }

  const activeImageDiff = (): ReviewFileDiff => ({
    ...SAMPLE_IMAGE_DIFF,
    id:
      mode() === "image-error"
        ? "img-err"
        : mode() === "image-missing"
          ? "img-miss"
          : mode() === "image-too-large"
            ? "img-big"
            : "img-ok",
  });

  const activeMdDiff = (): ReviewFileDiff => ({
    ...SAMPLE_MD_DIFF,
    id: mode() === "md-error" ? "md-err" : mode() === "md-too-large" ? "md-big" : "md-ok",
  });

  const activePlainDiff = (): ReviewFileDiff => {
    if (mode() === "plain-too-large") return SAMPLE_LARGE_DIFF;
    if (mode() === "plain-updated") return SAMPLE_TEXT_DIFF_UPDATED;
    return SAMPLE_TEXT_DIFF;
  };

  function setHarnessMode(next: Mode): void {
    settingsOpen.set(next === "html-modal-guard");
    mode.set(next);
  }

  return (
    <View testID="review-files-harness-root" style={{ flex: 1, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
        <Button testID="mode-image-loaded" onPress={() => setHarnessMode("image-loaded")}><Text>img-ok</Text></Button>
        <Button testID="mode-image-too-large" onPress={() => setHarnessMode("image-too-large")}><Text>img-big</Text></Button>
        <Button testID="mode-image-error" onPress={() => setHarnessMode("image-error")}><Text>img-err</Text></Button>
        <Button testID="mode-image-missing" onPress={() => setHarnessMode("image-missing")}><Text>img-miss</Text></Button>
        <Button testID="mode-md-loaded" onPress={() => setHarnessMode("md-loaded")}><Text>md-ok</Text></Button>
        <Button testID="mode-md-too-large" onPress={() => setHarnessMode("md-too-large")}><Text>md-big</Text></Button>
        <Button testID="mode-md-error" onPress={() => setHarnessMode("md-error")}><Text>md-err</Text></Button>
        <Button testID="mode-plain-unified" onPress={() => setHarnessMode("plain-unified")}><Text>plain-u</Text></Button>
        <Button testID="mode-plain-updated" onPress={() => setHarnessMode("plain-updated")}><Text>plain-upd</Text></Button>
        <Button testID="mode-plain-split" onPress={() => setHarnessMode("plain-split")}><Text>plain-s</Text></Button>
        <Button testID="mode-plain-too-large" onPress={() => setHarnessMode("plain-too-large")}><Text>plain-big</Text></Button>
        <Button testID="mode-html-ready" onPress={() => setHarnessMode("html-ready")}><Text>html-ok</Text></Button>
        <Button testID="mode-html-modal-guard" onPress={() => setHarnessMode("html-modal-guard")}><Text>html-modal</Text></Button>
        <Button testID="mode-html-too-large" onPress={() => setHarnessMode("html-too-large")}><Text>html-big</Text></Button>
      </View>

      <Text testID="harness-status">{`hunk:${hunkClicked()}|open:${openedFile()}`}</Text>

      <View style={{ flex: 1, minHeight: 0 }}>
        {/* Single mounted instances testing reactive prop switches without unmount/remount */}
        <If when={isImageGroup()}>
          <ImageDiffPreview diff={activeImageDiff()} loadImagePreview={loadImage} />
        </If>

        <If when={isMdGroup()}>
          <MarkdownDiffPreview
            diff={activeMdDiff()}
            loadMarkdownPreview={loadMd}
            fallback={<View testID="md-fallback-sentinel"><Text>fallback</Text></View>}
          />
        </If>

        <If when={isPlainGroup()}>
          <PlainUnifiedDiff
            diff={activePlainDiff()}
            viewMode={mode() === "plain-split" ? "split" : "unified"}
            wordDiff
            wordWrap={false}
            hunkActions={[
              {
                label: "Stage Hunk",
                icon: "plus",
                disabled: false,
                isPending: () => false,
                onClick: (idx) => hunkClicked.set(`stage:${idx}`),
              },
            ]}
            onOpenFile={(d) => openedFile.set(d.path)}
          />
        </If>

        <If when={mode() === "html-ready" || mode() === "html-modal-guard"}>
          <InlineHtmlPreview
            relPath="demo/index.html"
            htmlContent="<!doctype html><html><body><h1>Hello NSH</h1></body></html>"
          />
        </If>
        <If when={mode() === "html-too-large"}>
          <InlineHtmlPreview
            relPath="demo/huge.html"
            htmlContent={"a".repeat(2 * 1024 * 1024 + 64)}
          />
        </If>
      </View>
    </View>
  );
}

mount(() => <RightSidebarReviewFilesHarness />);
