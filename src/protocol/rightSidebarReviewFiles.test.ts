import { expect, open, test } from "nsh/test";
import {
  buildDiffRows,
  buildSingleHunkPatch,
  buildSplitRows,
  buildUnifiedRows,
  collectInlineDiffRanges,
  computeInlineDiffRanges,
  DIFF_ROW_MAX_MIN_WIDTH_CH,
  DIFF_ROW_VIRTUAL_THRESHOLD,
  formatPreviewBytes,
  getRasterMimeForPath,
  getRichMarkdownPreviewEligibility,
  IMAGE_PREVIEW_MAX_BYTES,
  INLINE_DIFF_MAX_LINE_LENGTH,
  INLINE_DIFF_MAX_PAIR_COUNT,
  INLINE_DIFF_MAX_TOTAL_CHARS,
  INLINE_DIFF_MIN_COMMON_RATIO,
  isPreviewableImageDiff,
  isPreviewableRasterPath,
  isReviewMarkdownPath,
  MARKDOWN_PREVIEW_MAX_BYTES,
  parseUnifiedPatchToFileDiffs,
  partialAllowed,
  REVIEW_IMAGE_RASTER_MIME_BY_EXT,
  splitInlineDiffSegments,
  type ReviewFileDiff,
} from "../features/right-sidebar/review/reviewDiffModel";
import {
  loadReviewImagePreview,
  loadReviewMarkdownPreview,
} from "../features/right-sidebar/review/reviewPreviewLoaders";
import {
  buildInlineHtmlDataUrl,
  chunkDirectoryEntries,
  computeDirectoryGridColumns,
  DIRECTORY_GRID_MIN_COL_WIDTH,
  DIRECTORY_GRID_ROW_HEIGHT,
  DIRECTORY_LIST_ROW_HEIGHT,
  directoryDisplayName,
  formatDirectoryBytes,
  INLINE_HTML_MAX_BYTES,
  isHtmlFilePath,
  pickFileTypeIconName,
  sortAndFilterDirectoryEntries,
} from "../features/right-sidebar/files/fileBrowserViewsModel";
import {
  applyReviewHunkAction,
  buildGitApplyHunkArgv,
  diffWordDiff,
} from "../state/gitReviewActions";
import type { AwbSessionCredentials } from "../transport/types";
import { encodeUtf8Base64 } from "../utils/base64";

function makeTestDiff(overrides: Partial<ReviewFileDiff> & { id: string; path: string }): ReviewFileDiff {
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

test("reviewDiffModel upstream constants, raster image filter (SVG excluded), partialAllowed, and Markdown eligibility", () => {
  expect(IMAGE_PREVIEW_MAX_BYTES).toBe(4 * 1024 * 1024);
  expect(MARKDOWN_PREVIEW_MAX_BYTES).toBe(Math.floor(4.4 * 1024 * 1024));
  expect(DIFF_ROW_VIRTUAL_THRESHOLD).toBe(200);
  expect(DIFF_ROW_MAX_MIN_WIDTH_CH).toBe(240);
  expect(INLINE_DIFF_MIN_COMMON_RATIO).toBe(0.3);
  expect(INLINE_DIFF_MAX_PAIR_COUNT).toBe(150);
  expect(INLINE_DIFF_MAX_TOTAL_CHARS).toBe(200_000);
  expect(INLINE_DIFF_MAX_LINE_LENGTH).toBe(1000);
  expect(diffWordDiff()).toBe(false);

  // 10 raster extensions supported; SVG strictly excluded (upstream reviewImageExts.ts)
  expect([...REVIEW_IMAGE_RASTER_MIME_BY_EXT.keys()].sort()).toEqual([
    ".apng",
    ".avif",
    ".bmp",
    ".gif",
    ".ico",
    ".jfif",
    ".jpeg",
    ".jpg",
    ".png",
    ".webp",
  ]);
  expect(isPreviewableRasterPath("assets/hero.PNG")).toBe(true);
  expect(getRasterMimeForPath("assets/icon.webp")).toBe("image/webp");
  expect(isPreviewableRasterPath("assets/logo.svg")).toBe(false);
  expect(isPreviewableRasterPath("README.md")).toBe(false);

  const imgDiff = makeTestDiff({ id: "d1", path: "a.png", kind: "binary", isBinary: true });
  expect(isPreviewableImageDiff(imgDiff)).toBe(true);
  expect(isPreviewableImageDiff({ path: imgDiff.path, oldPath: imgDiff.oldPath, kind: "text" })).toBe(false);
  expect(isPreviewableImageDiff({ path: "a.svg", oldPath: "a.svg", kind: "binary" })).toBe(false);

  // partialAllowed rules (upstream ReviewTabBody.tsx:3054-3065)
  const baseText = makeTestDiff({ id: "p1", path: "file.ts" });
  expect(partialAllowed(baseText)).toBe(true);
  expect(partialAllowed({ ...baseText, status: "added" })).toBe(true);
  expect(partialAllowed({ ...baseText, status: "deleted" })).toBe(false);
  expect(partialAllowed({ ...baseText, status: "renamed" })).toBe(false);
  expect(partialAllowed({ ...baseText, status: "copied" })).toBe(false);
  expect(partialAllowed({ ...baseText, status: "typechange" })).toBe(false);
  expect(partialAllowed({ ...baseText, modeOld: "100644", modeNew: "100755" })).toBe(false);
  expect(partialAllowed({ ...baseText, isBinary: true })).toBe(false);
  expect(partialAllowed({ ...baseText, isSubmodule: true })).toBe(false);

  // Markdown eligibility gates (upstream markdownPreview.ts:15-50)
  expect(isReviewMarkdownPath("docs/README.md")).toBe(true);
  expect(isReviewMarkdownPath("docs/guide.MDX")).toBe(true);
  expect(isReviewMarkdownPath("src/index.ts")).toBe(false);

  const mdDiff = makeTestDiff({ id: "m1", path: "README.md", additions: 2, deletions: 1 });
  expect(getRichMarkdownPreviewEligibility(mdDiff, true)).toEqual({ canPreview: true, reason: null });
  expect(getRichMarkdownPreviewEligibility(mdDiff, false)).toEqual({ canPreview: false, reason: "disabled" });
  expect(getRichMarkdownPreviewEligibility({ ...mdDiff, path: "a.ts" }, true)).toEqual({
    canPreview: false,
    reason: "not-markdown",
  });
  expect(getRichMarkdownPreviewEligibility({ ...mdDiff, status: "deleted" }, true)).toEqual({
    canPreview: false,
    reason: "deleted",
  });
  expect(getRichMarkdownPreviewEligibility({ ...mdDiff, kind: "binary", isBinary: true }, true)).toEqual({
    canPreview: false,
    reason: "unsupported-kind",
  });
  expect(getRichMarkdownPreviewEligibility({ ...mdDiff, kind: "too-large", isTooLarge: true }, true)).toEqual({
    canPreview: false,
    reason: "too-large",
  });

  // Upstream formatBytes semantics (MarkdownDiffPreview.tsx:15-22: mb >= 10 ? 1 : 2)
  expect(formatPreviewBytes(512)).toBe("512 B");
  expect(formatPreviewBytes(1536)).toBe("1.5 KB");
  expect(formatPreviewBytes(4 * 1024 * 1024)).toBe("4.00 MB");
  expect(formatPreviewBytes(12 * 1024 * 1024)).toBe("12.0 MB");
});

test("reviewDiffModel parses multi-file patches (including mode change & added), computes inline word-diff, and builds stage vs added-unstage hunk patches", () => {
  const samplePatch = [
    "diff --git a/src/foo.ts b/src/foo.ts",
    "index 1111111..2222222 100644",
    "--- a/src/foo.ts",
    "+++ b/src/foo.ts",
    "@@ -1,3 +1,3 @@",
    " const alpha = 1;",
    "-const greeting = 'hello world';",
    "+const greeting = 'hello nsh';",
    " export { alpha, greeting };",
    "\\ No newline at end of file",
    "@@ -20,2 +20,3 @@",
    " function tail() {",
    "+  return 42;",
    " }",
    "diff --git a/assets/pic.png b/assets/pic.png",
    "Binary files a/assets/pic.png and b/assets/pic.png differ",
    "diff --git a/scripts/run.sh b/scripts/run.sh",
    "old mode 100644",
    "new mode 100755",
    "diff --git a/src/brandNew.ts b/src/brandNew.ts",
    "new file mode 100644",
    "--- /dev/null",
    "+++ b/src/brandNew.ts",
    "@@ -0,0 +1,2 @@",
    "+export const a = 1;",
    "+export const b = 2;",
  ].join("\n");

  const parsed = parseUnifiedPatchToFileDiffs(samplePatch, "unstaged");
  expect(parsed.length).toBe(4);
  expect(parsed[0].path).toBe("src/foo.ts");
  expect(parsed[0].kind).toBe("text");
  expect(parsed[0].additions).toBe(2);
  expect(parsed[0].deletions).toBe(1);
  expect(parsed[0].hunks.length).toBe(2);
  expect(parsed[0].hunks[0].lines[3].noTrailingNewLine).toBe(true);
  expect(parsed[1].path).toBe("assets/pic.png");
  expect(parsed[1].kind).toBe("binary");
  expect(parsed[2].modeOld).toBe("100644");
  expect(parsed[2].modeNew).toBe("100755");
  expect(partialAllowed(parsed[2])).toBe(false);

  const unified = buildUnifiedRows(parsed[0].hunks);
  expect(unified.some((r) => r.type === "separator" && r.count === 16)).toBe(true);
  const hunk0Anchors = unified.filter((r) => r.type === "line" && r.hunkActionAnchor && r.hunk.index === 0);
  expect(hunk0Anchors.length).toBe(1);

  const split = buildSplitRows(parsed[0].hunks);
  expect(split.some((r) => r.type === "separator")).toBe(true);
  expect(buildDiffRows(parsed[0].hunks, "split").length).toBe(split.length);

  // Inline word-diff ranges (high similarity highlights changed token; low similarity < 0.3 suppresses)
  const ranges = computeInlineDiffRanges("const greeting = 'hello world';", "const greeting = 'hello nsh';");
  expect(ranges).not.toBeNull();
  const segs = splitInlineDiffSegments("const greeting = 'hello world';", ranges!.deleteRanges);
  expect(segs.some((s) => s.highlighted && s.text.includes("world"))).toBe(true);
  expect(computeInlineDiffRanges("aaaaaaaaaaaa", "zzzzzzzzzzzz")).toBeNull();

  const collected = collectInlineDiffRanges(parsed[0].hunks);
  expect(collected.size).toBeGreaterThan(0);

  // Single-hunk patch reconstruction (including added-file stage vs partial unstage headers)
  const hunkPatch = buildSingleHunkPatch(parsed[0], 0);
  expect(hunkPatch).toContain("--- a/src/foo.ts");
  expect(hunkPatch).toContain("+++ b/src/foo.ts");
  expect(hunkPatch).toContain("@@ -1,3 +1,3 @@");
  expect(hunkPatch).toContain("\\ No newline at end of file");
  expect(hunkPatch).not.toContain("@@ -20,2 +20,3 @@");

  const addedStagePatch = buildSingleHunkPatch(parsed[3], 0, "stage");
  expect(addedStagePatch).toContain("new file mode 100644");
  expect(addedStagePatch).toContain("--- /dev/null");
  const addedUnstagePatch = buildSingleHunkPatch(parsed[3], 0, "unstage");
  expect(addedUnstagePatch).not.toContain("--- /dev/null");
  expect(addedUnstagePatch).toContain("--- a/src/brandNew.ts\n+++ b/src/brandNew.ts");
});

test("gitReviewActions hunk wire contract & reviewPreviewLoaders staged git-index / untracked image RPCs", async () => {
  // Exact upstream main/git-review/stageOps.ts:378-381 argv
  expect(buildGitApplyHunkArgv("stage")).toEqual(["apply", "--cached", "--unidiff-zero", "--whitespace=nowarn", "-"]);
  expect(buildGitApplyHunkArgv("unstage")).toEqual([
    "apply",
    "--cached",
    "-R",
    "--unidiff-zero",
    "--whitespace=nowarn",
    "-",
  ]);
  expect(buildGitApplyHunkArgv("discard")).toEqual(["apply", "-R", "--unidiff-zero", "--whitespace=nowarn", "-"]);

  const patch = "--- a/a.ts\n+++ b/a.ts\n@@ -1,1 +1,1 @@\n-old\n+new\n";
  // Strictly refuse ssh:// workspaces
  const sshRefused = await applyReviewHunkAction("stage", patch, {
    mode: "real",
    creds: null,
    workdir: "ssh://devbox/home/user/repo",
  });
  expect(sshRefused.ok).toBe(false);
  expect(sshRefused.message).toContain("ssh://");

  // Real-mode RPC contract verification against mocked fetch
  const captured: Array<{ url: string; method: string; body: Record<string, unknown> }> = [];
  let nextCatFileSize = "24";
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const parsedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    captured.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: parsedBody,
    });
    const params = (parsedBody.params ?? {}) as { argv?: string[] };
    const argv0 = params.argv?.[0];
    if (argv0 === "cat-file") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { exitCode: 0, stdoutBase64: encodeUtf8Base64(`${nextCatFileSize}\n`), stderr: "" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (argv0 === "show") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { exitCode: 0, stdoutBase64: encodeUtf8Base64("# Staged Index Doc\n"), stderr: "" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        result: { exitCode: 0, stdoutBase64: "", stderr: "" },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const fakeCreds: AwbSessionCredentials = {
      controlPlaneUrl: "https://cp.test",
      nodeUrl: "https://node.test",
      nodeId: "node-1",
      username: "alice",
      userId: "u-1",
      displayName: "Alice",
      nodeAccessToken: "node-tok",
      nodeExpiresAt: Date.now() + 600_000,
    };
    const res = await applyReviewHunkAction("unstage", patch, {
      mode: "real",
      creds: fakeCreds,
      workdir: "awb://node-1/repo",
    });
    expect(res.ok).toBe(true);
    expect(captured.length).toBe(1);
    expect(captured[0].url).toBe("https://node.test/rpc");
    expect(captured[0].method).toBe("POST");
    expect(captured[0].body.method).toBe("git_exec");
    const params = captured[0].body.params as Record<string, unknown>;
    expect(params.argv).toEqual(["apply", "--cached", "-R", "--unidiff-zero", "--whitespace=nowarn", "-"]);
    expect(params.stdin).toBe(patch);
    expect(params.workspace).toBe("node-1");
    expect(params.cwd).toBe("repo");
    expect(params.timeout_sec).toBe(120);

    // Staged Markdown reads git index (`cat-file -s :docs/guide.md` then `show :docs/guide.md`)
    const loaderCtx = {
      mode: "real" as const,
      creds: fakeCreds,
      workdir: "awb://node-1/repo",
      refreshToken: async () => fakeCreds,
    };
    const stagedMd = makeTestDiff({ id: "s-md", path: "docs/guide.md", source: "staged" });
    const stagedRes = await loadReviewMarkdownPreview(stagedMd, loaderCtx);
    expect(stagedRes.reason).toBeNull();
    expect(stagedRes.content).toBe("# Staged Index Doc\n");
    const stagedCalls = captured.slice(1).map((c) => (c.body.params as { argv?: string[] }).argv);
    expect(stagedCalls).toEqual([
      ["cat-file", "-s", ":docs/guide.md"],
      ["show", ":docs/guide.md"],
    ]);

    // Staged Markdown > 4.4MB aborts at `cat-file -s` without calling `git show`
    nextCatFileSize = String(MARKDOWN_PREVIEW_MAX_BYTES + 100);
    const beforeHugeCount = captured.length;
    const hugeStaged = await loadReviewMarkdownPreview(stagedMd, loaderCtx);
    expect(hugeStaged.reason).toBe("too-large");
    expect(captured.length).toBe(beforeHugeCount + 1);

    // Unstaged Markdown with known oversize diff.size short-circuits before any RPC
    const beforePrecheckCount = captured.length;
    const oversizeUnstaged = await loadReviewMarkdownPreview(
      makeTestDiff({ id: "u-big", path: "docs/huge.md", size: MARKDOWN_PREVIEW_MAX_BYTES + 1 }),
      loaderCtx,
    );
    expect(oversizeUnstaged.reason).toBe("too-large");
    expect(captured.length).toBe(beforePrecheckCount);

    // Untracked image preview sets old=null (not a broken empty before panel)
    const untrackedImg = await loadReviewImagePreview(
      makeTestDiff({ id: "img-u", path: "assets/new.png", status: "untracked", kind: "binary", isBinary: true }),
      { ...loaderCtx, mode: "demo" },
    );
    expect(untrackedImg.old).toBeNull();
    expect(untrackedImg.new?.present).toBe(true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("fileBrowserViewsModel constants, sorting, filtering, grid chunking, icons, and inline HTML data URL", () => {
  expect(DIRECTORY_GRID_MIN_COL_WIDTH).toBe(148);
  expect(DIRECTORY_GRID_ROW_HEIGHT).toBe(144);
  expect(DIRECTORY_LIST_ROW_HEIGHT).toBe(52);
  expect(INLINE_HTML_MAX_BYTES).toBe(2 * 1024 * 1024);

  expect(isHtmlFilePath("demo/index.html")).toBe(true);
  expect(isHtmlFilePath("demo/page.HTM")).toBe(true);
  expect(isHtmlFilePath("demo/page.xhtml")).toBe(true);
  expect(isHtmlFilePath("demo/app.tsx")).toBe(false);

  expect(computeDirectoryGridColumns(500, false)).toBe(1);
  expect(computeDirectoryGridColumns(500, true)).toBe(3); // floor(500/148) = 3
  expect(computeDirectoryGridColumns(100, true)).toBe(1);

  const entries = [
    { name: "b.ts", path: "b.ts", type: "file" as const, size: 100, mtimeMs: 10 },
    { name: "src", path: "src", type: "dir" as const, size: 0, mtimeMs: 5 },
    { name: "a.html", path: "a.html", type: "file" as const, size: 2048, mtimeMs: 20 },
    { name: "docs", path: "docs", type: "dir" as const, size: 0, mtimeMs: 30 },
  ];
  const sorted = sortAndFilterDirectoryEntries(entries, "");
  // Directories first (mtime desc: docs then src), then files (mtime desc: a.html then b.ts)
  expect(sorted.map((e) => e.name)).toEqual(["docs", "src", "a.html", "b.ts"]);
  expect(sortAndFilterDirectoryEntries(entries, "HTML").map((e) => e.name)).toEqual(["a.html"]);
  expect(chunkDirectoryEntries(sorted, 2).map((row) => row.length)).toEqual([2, 2]);

  expect(formatDirectoryBytes(0)).toBe("0 B");
  expect(formatDirectoryBytes(1536)).toBe("1.5 KB");
  expect(formatDirectoryBytes(2 * 1024 * 1024)).toBe("2.00 MB");

  expect(pickFileTypeIconName("src", "dir")).toBe("folder");
  expect(pickFileTypeIconName("latest", "symlink")).toBe("external-link");
  expect(pickFileTypeIconName("index.html", "file")).toBe("globe");
  expect(pickFileTypeIconName("pkg.json", "file")).toBe("file-json");
  expect(pickFileTypeIconName("logo.png", "file")).toBe("file-image");
  expect(pickFileTypeIconName("main.ts", "file")).toBe("file-code");

  expect(directoryDisplayName("")).toBe("/");
  expect(directoryDisplayName("/src/features/")).toBe("features");

  const okHtml = buildInlineHtmlDataUrl("<h1>Hi</h1>", 0);
  expect(okHtml.ok).toBe(true);
  if (okHtml.ok) {
    expect(okHtml.dataUrl.startsWith("data:text/html;charset=utf-8,")).toBe(true);
  }
  const reloaded = buildInlineHtmlDataUrl("<h1>Hi</h1>", 2);
  expect(reloaded.ok).toBe(true);
  if (reloaded.ok) {
    expect(decodeURIComponent(reloaded.dataUrl)).toContain("nsh-reload:2");
  }
  const huge = buildInlineHtmlDataUrl("x".repeat(INLINE_HTML_MAX_BYTES + 1), 0);
  expect(huge.ok).toBe(false);
  if (!huge.ok) expect(huge.reason).toBe("too-large");
});

test("M4 Batch 2 components handle reactive prop transitions across all state branches in headless harness", async () => {
  const app = await open("./fixtures/rightSidebarReviewFilesHarness.tsx", {
    width: 920,
    height: 640,
    platform: "windows",
  });
  await app.waitFor("id:review-files-harness-root");

  // 1) ImageDiffPreview (single mounted instance switching diff prop reactively)
  await app.waitFor("id:review-image-side-old");
  await app.waitFor("id:review-image-side-new");
  await app.press("id:mode-image-too-large");
  await app.waitFor("id:review-image-side-empty-old");
  await app.press("id:mode-image-error");
  await app.waitFor("id:review-image-diff-error");
  await app.press("id:mode-image-missing");
  await app.waitFor("id:review-image-diff-missing");

  // 2) MarkdownDiffPreview (single mounted instance switching diff prop reactively)
  await app.press("id:mode-md-loaded");
  await app.waitFor("id:review-markdown-preview-body");
  await app.press("id:mode-md-too-large");
  await app.waitFor("id:review-markdown-fallback-notice");
  await app.waitFor("id:md-fallback-sentinel");
  await app.press("id:mode-md-error");
  await app.waitFor("id:review-markdown-fallback-notice");
  await app.waitFor("id:md-fallback-sentinel");

  // 3) PlainUnifiedDiff (single mounted instance: unified -> reactive content update -> split -> too-large -> Open File)
  await app.press("id:mode-plain-unified");
  await app.waitFor("id:review-plain-unified-diff");
  await app.waitUntil(() => app.texts().join("\n").includes("world"));
  await app.hover("id:review-plain-unified-diff");
  await app.press("id:review-hunk-action-plus-0");
  await app.waitUntil(() => app.texts().join("\n").includes("hunk:stage:0"));
  await app.press("id:mode-plain-updated");
  await app.waitUntil(() => app.texts().join("\n").includes("reactive-update"));
  await app.press("id:mode-plain-split");
  await app.waitFor("id:review-plain-unified-diff");
  await app.press("id:mode-plain-too-large");
  await app.waitFor("id:review-diff-kind-notice");
  await app.press("id:review-diff-open-file-btn");
  await app.waitUntil(() => app.texts().join("\n").includes("open:dist/bundle.js"));

  // 4) InlineHtmlPreview: ready + reload -> modal guard -> >2MB error fallback
  await app.press("id:mode-html-ready");
  await app.waitFor("id:rsb-inline-html-webview");
  await app.press("id:rsb-inline-html-reload-btn");
  await app.waitFor("id:rsb-inline-html-webview");
  await app.press("id:mode-html-modal-guard");
  await app.waitFor("id:rsb-inline-html-modal-guard");
  await app.press("id:mode-html-too-large");
  await app.waitFor("id:rsb-inline-html-failed");
});
