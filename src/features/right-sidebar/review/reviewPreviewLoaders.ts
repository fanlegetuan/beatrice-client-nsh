/**
 * Workspace preview loaders for `MarkdownDiffPreview` and `ImageDiffPreview`.
 *
 * Upstream reference:
 *   - `client/apps/desktop/src/main/git-review/markdownReader.ts`
 *   - `client/apps/desktop/src/main/git-review/imageReader.ts`
 *
 * Deviation (AWB / Node RPC):
 *   Execution Node `git_exec` returns UTF-8 text stdout (not raw binary buffers), so Real-mode
 *   `loadReviewImagePreview` fetches working-tree image bytes via `downloadWorkspaceFile` for the
 *   `new` side and marks the historical `old` git-object side as unavailable unless binary git
 *   blob RPC is exposed on the Node.
 */
import { parseSshProjectWorkingDir } from "../../../protocol/awbProfile";
import { DEMO_FILE_CONTENTS } from "../../../transport/mockScenario";
import { readWorkspaceFile, type RefreshTokenFn } from "../../../transport/nodeClient";
import { downloadWorkspaceFile, execWorkspaceGit } from "../../../transport/nodeM3Client";
import type { AwbSessionCredentials, ConnectionMode } from "../../../transport/types";
import { bytesToBase64 } from "../../../utils/base64";
import {
  getRasterMimeForPath,
  IMAGE_PREVIEW_MAX_BYTES,
  isReviewMarkdownPath,
  MARKDOWN_PREVIEW_MAX_BYTES,
  type ReviewFileDiff,
  type ReviewImagePreviewData,
  type ReviewMarkdownPreviewData,
} from "./reviewDiffModel";

const DEMO_PNG_1X1_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

export interface ReviewPreviewLoaderContext {
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  workdir: string;
  refreshToken: RefreshTokenFn;
}

/** Loads rendered Markdown source for `MarkdownDiffPreview` with 4.4 MB cap & staged git-index support. */
export async function loadReviewMarkdownPreview(
  diff: ReviewFileDiff,
  ctx: ReviewPreviewLoaderContext,
): Promise<ReviewMarkdownPreviewData> {
  if (!isReviewMarkdownPath(diff.path)) {
    return {
      diffId: diff.id,
      content: null,
      size: null,
      baseDir: null,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: "not-markdown",
      error: null,
    };
  }
  if (diff.status === "deleted") {
    return {
      diffId: diff.id,
      content: null,
      size: null,
      baseDir: null,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: "deleted",
      error: null,
    };
  }
  if (typeof diff.size === "number" && diff.size > MARKDOWN_PREVIEW_MAX_BYTES) {
    return {
      diffId: diff.id,
      content: null,
      size: diff.size,
      baseDir: ctx.workdir || null,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: "too-large",
      error: null,
    };
  }
  if (ctx.mode === "demo") {
    const demo = DEMO_FILE_CONTENTS[diff.path];
    const reconstructed =
      demo ??
      diff.hunks
        .flatMap((h) => h.lines.filter((l) => l.type !== "delete").map((l) => l.content))
        .join("\n");
    const byteSize = new TextEncoder().encode(reconstructed).byteLength;
    if (byteSize > MARKDOWN_PREVIEW_MAX_BYTES) {
      return {
        diffId: diff.id,
        content: null,
        size: byteSize,
        baseDir: ctx.workdir,
        maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
        reason: "too-large",
        error: null,
      };
    }
    return {
      diffId: diff.id,
      content: reconstructed,
      size: byteSize,
      baseDir: ctx.workdir,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: null,
      error: null,
    };
  }
  if (!ctx.creds || !ctx.workdir) {
    return {
      diffId: diff.id,
      content: null,
      size: null,
      baseDir: null,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: "source-missing",
      error: null,
    };
  }
  try {
    // Upstream markdownReader.ts: staged diffs read git index (`:<path>`), pre-checking blob size via `cat-file -s`.
    if (diff.source === "staged") {
      if (parseSshProjectWorkingDir(ctx.workdir)) {
        return {
          diffId: diff.id,
          content: null,
          size: null,
          baseDir: ctx.workdir,
          maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
          reason: "source-missing",
          error: null,
        };
      }
      const indexSpec = `:${diff.path}`;
      const sizeRes = await execWorkspaceGit(
        ctx.creds,
        ctx.workdir,
        ["cat-file", "-s", indexSpec],
        ctx.refreshToken,
        { timeoutSec: 30 },
      );
      if (sizeRes.exitCode !== 0) {
        return {
          diffId: diff.id,
          content: null,
          size: null,
          baseDir: ctx.workdir,
          maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
          reason: "missing",
          error: sizeRes.stderr || null,
        };
      }
      const stagedSize = Number.parseInt(sizeRes.stdout.trim(), 10);
      if (Number.isFinite(stagedSize) && stagedSize > MARKDOWN_PREVIEW_MAX_BYTES) {
        return {
          diffId: diff.id,
          content: null,
          size: stagedSize,
          baseDir: ctx.workdir,
          maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
          reason: "too-large",
          error: null,
        };
      }
      const showRes = await execWorkspaceGit(
        ctx.creds,
        ctx.workdir,
        ["show", indexSpec],
        ctx.refreshToken,
        { timeoutSec: 60 },
      );
      if (showRes.exitCode !== 0) {
        return {
          diffId: diff.id,
          content: null,
          size: Number.isFinite(stagedSize) ? stagedSize : null,
          baseDir: ctx.workdir,
          maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
          reason: "read-error",
          error: showRes.stderr || null,
        };
      }
      const content = showRes.stdout;
      const byteSize = Number.isFinite(stagedSize)
        ? stagedSize
        : new TextEncoder().encode(content).byteLength;
      return {
        diffId: diff.id,
        content,
        size: byteSize,
        baseDir: ctx.workdir,
        maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
        reason: null,
        error: null,
      };
    }

    const fileRes = await readWorkspaceFile(ctx.creds, ctx.workdir, diff.path, ctx.refreshToken);
    const content = fileRes.content;
    const byteSize =
      typeof fileRes.size === "number" && fileRes.size >= 0
        ? fileRes.size
        : new TextEncoder().encode(content).byteLength;
    if (byteSize > MARKDOWN_PREVIEW_MAX_BYTES) {
      return {
        diffId: diff.id,
        content: null,
        size: byteSize,
        baseDir: ctx.workdir,
        maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
        reason: "too-large",
        error: null,
      };
    }
    return {
      diffId: diff.id,
      content,
      size: byteSize,
      baseDir: ctx.workdir,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: null,
      error: null,
    };
  } catch (err) {
    return {
      diffId: diff.id,
      content: null,
      size: null,
      baseDir: ctx.workdir,
      maxBytes: MARKDOWN_PREVIEW_MAX_BYTES,
      reason: "read-error",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Loads old/new raster image payloads for `ImageDiffPreview` with 4 MB cap enforcement. */
export async function loadReviewImagePreview(
  diff: ReviewFileDiff,
  ctx: ReviewPreviewLoaderContext,
): Promise<ReviewImagePreviewData> {
  const newMime = getRasterMimeForPath(diff.path);
  const oldMime = getRasterMimeForPath(diff.oldPath ?? diff.path);
  const hasOldSide = diff.status !== "added" && diff.status !== "untracked";
  if (ctx.mode === "demo") {
    return {
      diffId: diff.id,
      maxBytes: IMAGE_PREVIEW_MAX_BYTES,
      old: !hasOldSide
        ? null
        : {
            present: true,
            oid: "demo-old",
            mime: oldMime ?? "image/png",
            size: 1280,
            dataUrl: DEMO_PNG_1X1_DATA_URL,
          },
      new:
        diff.status === "deleted"
          ? null
          : {
              present: true,
              oid: "demo-new",
              mime: newMime ?? "image/png",
              size: 1536,
              dataUrl: DEMO_PNG_1X1_DATA_URL,
            },
    };
  }
  if (!ctx.creds || !ctx.workdir) {
    return { diffId: diff.id, old: null, new: null, maxBytes: IMAGE_PREVIEW_MAX_BYTES };
  }
  let newSide: ReviewImagePreviewData["new"] = null;
  if (diff.status !== "deleted" && newMime) {
    try {
      const res = await downloadWorkspaceFile(ctx.creds, ctx.workdir, diff.path, ctx.refreshToken);
      if (res.bytes.byteLength > IMAGE_PREVIEW_MAX_BYTES) {
        newSide = {
          present: true,
          oid: null,
          mime: newMime,
          size: res.bytes.byteLength,
          tooLarge: true,
        };
      } else {
        newSide = {
          present: true,
          oid: null,
          mime: newMime,
          size: res.bytes.byteLength,
          dataUrl: `data:${newMime};base64,${bytesToBase64(res.bytes)}`,
        };
      }
    } catch (err) {
      newSide = {
        present: false,
        oid: null,
        mime: newMime,
        size: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return {
    diffId: diff.id,
    old: !hasOldSide
      ? null
      : {
          present: false,
          oid: null,
          mime: oldMime,
          size: null,
        },
    new: newSide,
    maxBytes: IMAGE_PREVIEW_MAX_BYTES,
  };
}
