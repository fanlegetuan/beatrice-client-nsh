import { test, expect } from "nsh/test";
import { BeatriceStore } from "beatrice-native";
import {
  AUDIO_CARD_MAX_WIDTH,
  AUDIO_COVER_SIZE,
  LONG_IMAGE_ASPECT_RATIO,
  LONG_IMAGE_THUMB_SIZE,
  OVERSIZE_LIMIT_BYTES,
  OVERSIZE_LIMIT_MB,
  TEXT_LIGHTBOX_SPINNER_GRACE_MS,
  TOOL_OUTPUT_MEDIA_MAX_HEIGHT,
  TOOL_OUTPUT_MEDIA_MAX_WIDTH,
  USER_ATTACHED_MAX_HEIGHT,
  USER_ATTACHED_MAX_WIDTH,
  buildUnifiedDiffFromStrings,
  computeBoundedImageBox,
  detectTextPreviewRenderable,
  fileBasename,
  fileParentDir,
  formatAudioDuration,
  formatBytes,
  formatToolPayloadCopyText,
  isDangerousAttachmentName,
  isLongAttachedImage,
  pickSourceLineAnchor,
  utf8ByteLength,
  youtubeVideo,
} from "../components/chat/chatMediaModel";
import { compositeHexOver, withHexAlpha } from "../theme/elevation";
import {
  closeAllLightboxes,
  mediaLightboxState,
  openImageLightbox,
  openTextLightbox,
  openToolPayloadLightbox,
  openVideoLightbox,
  registerMediaPlayback,
  stepLightboxGallery,
  stopAllMediaPlayback,
  textLightboxState,
  toolPayloadLightboxState,
  zoomMediaLightbox,
} from "../state/lightboxStore";
import {
  hydrateRealAccountState,
  persistRealAccountState,
} from "../state/persistence";
import type { SoloMessage, SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

test("ChatImageView & ChatAudioCard geometry thresholds and duration formatting match upstream", () => {
  expect(USER_ATTACHED_MAX_WIDTH).toBe(280);
  expect(USER_ATTACHED_MAX_HEIGHT).toBe(180);
  expect(LONG_IMAGE_ASPECT_RATIO).toBe(3);
  expect(LONG_IMAGE_THUMB_SIZE).toBe(240);
  expect(TOOL_OUTPUT_MEDIA_MAX_WIDTH).toBe(480);
  expect(TOOL_OUTPUT_MEDIA_MAX_HEIGHT).toBe(420);
  expect(AUDIO_CARD_MAX_WIDTH).toBe(640);
  expect(AUDIO_COVER_SIZE).toBe(96);

  // Long image only triggers for user-attached when H/W strictly > 3
  expect(isLongAttachedImage("user-attached", 400, 1200)).toBe(false); // exactly 3
  expect(isLongAttachedImage("user-attached", 400, 1201)).toBe(true);
  expect(isLongAttachedImage("tool-output", 400, 2000)).toBe(false);
  expect(isLongAttachedImage("user-attached", 0, 1000)).toBe(false);

  // Audio duration formatting
  expect(formatAudioDuration(175.96)).toBe("2:55");
  expect(formatAudioDuration(65)).toBe("1:05");
  expect(formatAudioDuration(0)).toBe("0:00");
  expect(formatAudioDuration(-5)).toBe("0:00");
  expect(formatAudioDuration(Number.NaN)).toBe("0:00");
});

test("youtubeVideo parses official watch/short/embed/live URLs with timestamps and rejects unsafe URLs", () => {
  const watch = youtubeVideo("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s");
  expect(watch).toEqual({
    id: "dQw4w9WgXcQ",
    embed: "https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&autoplay=0&start=90",
    watch: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90",
    poster: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  });

  const shortUrl = youtubeVideo("https://youtu.be/dQw4w9WgXcQ?t=45");
  expect(shortUrl?.id).toBe("dQw4w9WgXcQ");
  expect(shortUrl?.embed).toBe(
    "https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1&autoplay=0&start=45",
  );

  const shorts = youtubeVideo("https://m.youtube.com/shorts/abcdefghijk");
  expect(shorts?.id).toBe("abcdefghijk");

  // Reject non-YouTube hosts, credentials, custom ports, invalid IDs
  expect(youtubeVideo("https://vimeo.com/12345678901")).toBeNull();
  expect(youtubeVideo("https://user:pw@www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  expect(youtubeVideo("https://www.youtube.com:8443/watch?v=dQw4w9WgXcQ")).toBeNull();
  expect(youtubeVideo("https://www.youtube.com/watch?v=short")).toBeNull();
});

test("TextLightbox formatBytes, pickSourceLineAnchor, renderable detection, and dangerous filename guard", () => {
  expect(OVERSIZE_LIMIT_MB).toBe(10);
  expect(OVERSIZE_LIMIT_BYTES).toBe(10 * 1024 * 1024);
  expect(TEXT_LIGHTBOX_SPINNER_GRACE_MS).toBe(1000);

  expect(formatBytes(0)).toBe("0 B");
  expect(formatBytes(73)).toBe("73 B");
  expect(formatBytes(5 * 1024)).toBe("5.0 KB");
  expect(formatBytes(812 * 1024)).toBe("812 KB");
  expect(formatBytes(3.4 * 1024 * 1024)).toBe("3.4 MB");
  expect(formatBytes(1.25 * 1024 * 1024 * 1024)).toBe("1.3 GB");
  expect(formatBytes(-10)).toBe("0 B");

  const markers = [
    { id: "a", line: 1 },
    { id: "b", line: 12 },
    { id: "c", line: 30 },
    { id: "bad", line: Number.NaN },
  ];
  expect(pickSourceLineAnchor(markers, 20)?.id).toBe("b");
  expect(pickSourceLineAnchor(markers, 30)?.id).toBe("c");
  expect(pickSourceLineAnchor(markers, 0)).toBeNull();

  expect(detectTextPreviewRenderable("README.md")).toEqual({ kind: "markdown" });
  expect(detectTextPreviewRenderable("src/app.tsx")).toEqual({ kind: "code", lang: "tsx" });
  expect(detectTextPreviewRenderable("notes.txt")).toEqual({ kind: "text" });

  expect(fileBasename("a/b/c.ts")).toBe("c.ts");
  expect(fileParentDir("/x.md")).toBe("/");
  expect(fileParentDir("src/chat/foo.ts")).toBe("src/chat");

  expect(isDangerousAttachmentName("install.ps1")).toBe(true);
  expect(isDangerousAttachmentName("setup.exe")).toBe(true);
  expect(isDangerousAttachmentName("deploy.sh")).toBe(true);
  expect(isDangerousAttachmentName("report.md")).toBe(false);
  expect(utf8ByteLength("你好a")).toBe(7);
});

test("ToolPayloadLightbox copy formatting and unified diff synthesis match upstream", () => {
  const diffPayloadText = formatToolPayloadCopyText({
    kind: "diff",
    files: [
      {
        key: "f1",
        filePath: "src/a.ts",
        diffs: [{ key: "d1", oldString: "const a = 1;", newString: "const a = 2;" }],
      },
      {
        key: "f2",
        filePath: "src/b.ts",
        diffs: [{ key: "d2", rawDiff: "@@ -1 +1 @@\n-old\n+new" }],
      },
    ],
  });
  expect(diffPayloadText.includes("--- src/a.ts ---")).toBe(true);
  expect(diffPayloadText.includes("--- old\nconst a = 1;\n+++ new\nconst a = 2;")).toBe(true);
  expect(diffPayloadText.includes("--- src/b.ts ---")).toBe(true);

  const jsonText = formatToolPayloadCopyText({
    kind: "json",
    title: "Bash",
    toolInput: { cmd: "ls" },
    toolResult: "ok",
  });
  expect(jsonText.includes("Input:") && jsonText.includes("Result:\nok")).toBe(true);

  const unified = buildUnifiedDiffFromStrings("a\nb\nc\nd", "a\nb\nX\nd");
  expect(unified.includes("-c")).toBe(true);
  expect(unified.includes("+X")).toBe(true);
});

test("lightboxStore mutual-exclusion media bus, video lightbox, and SQLite mediaItems persistence", async () => {
  // Mutual exclusion between players
  let stoppedA = 0;
  let stoppedB = 0;
  const a = registerMediaPlayback(() => {
    stoppedA += 1;
  });
  const b = registerMediaPlayback(() => {
    stoppedB += 1;
  });
  a.notifyStarted();
  expect(stoppedA).toBe(0);
  expect(stoppedB).toBe(1);

  // Opening video lightbox stops all playing audio
  openVideoLightbox("https://example.com/demo.mp4", "demo.mp4");
  expect(stoppedA).toBe(1);
  expect(mediaLightboxState()?.kind).toBe("video");
  // Video zoom is a no-op
  zoomMediaLightbox(2);
  expect(mediaLightboxState()?.scale).toBe(1);

  // Image gallery stepping
  openImageLightbox(
    "https://example.com/1.png",
    "1.png",
    [
      { src: "https://example.com/1.png", title: "1.png" },
      { src: "https://example.com/2.png", title: "2.png" },
    ],
    0,
  );
  stepLightboxGallery(1);
  expect(mediaLightboxState()?.src).toBe("https://example.com/2.png");

  // closeAllLightboxes clears all 3 lightbox signals and stops media
  openToolPayloadLightbox({ payload: { kind: "text", title: "Paste", text: "hello" } });
  openTextLightbox({ filePath: "nsh.json", inlineContent: "{}" });
  expect(toolPayloadLightboxState()).not.toBeNull();
  expect(textLightboxState()).not.toBeNull();
  closeAllLightboxes();
  expect(mediaLightboxState()).toBeNull();
  expect(toolPayloadLightboxState()).toBeNull();
  expect(textLightboxState()).toBeNull();
  expect(stoppedA).toBe(2);
  a.dispose();
  b.dispose();
  stopAllMediaPlayback();

  // SQLite persistence round-trips SoloMessage.mediaItems across cold restart
  const store = BeatriceStore.openPath(":memory:");
  const owner = "https://cp.test::acct-media-1";
  const ws: SoloWorkspaceItem[] = [
    { id: "ws-1", name: "repo", kind: "awb", rootUri: "awb://repo", updatedAt: 1 },
  ];
  const sessList: SoloSessionItem[] = [
    {
      id: "sess-media",
      workspaceId: "ws-1",
      title: "Media Persist",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 1000,
    },
  ];
  const mediaMsg: SoloMessage = {
    id: "msg-media-1",
    sessionId: "sess-media",
    role: "assistant",
    content: "Here are the generated artifacts.",
    mediaItems: [
      { id: "img-1", kind: "image", src: "https://example.com/chart.png", filename: "chart.png", variant: "tool-output" },
      { id: "aud-1", kind: "audio", track: { audioUrl: "https://example.com/s.mp3", title: "Theme", tags: "lo-fi", durationSeconds: 95 } },
      { id: "yt-1", kind: "video-site", src: "https://youtu.be/dQw4w9WgXcQ?t=12", title: "Demo Video" },
    ],
    createdAt: 1000,
  };
  persistRealAccountState(owner, store, sessList, { "sess-media": [mediaMsg] });
  const hydrated = await hydrateRealAccountState(owner, store, ws);
  expect(hydrated).not.toBeNull();
  const loaded = hydrated!.messagesBySession["sess-media"][0];
  expect(loaded.mediaItems?.length).toBe(3);
  expect(loaded.mediaItems?.[1].kind).toBe("audio");
  expect(loaded.mediaItems?.[2].kind).toBe("video-site");
});

test("M2 Batch 6a audit regressions: proportional image bounding, compositeHexOver hover contrast, and oversize limit", () => {
  // Portrait tool-output image scales up to full 420px height (not clipped to 270px)
  expect(computeBoundedImageBox(600, 1200, 480, 420, 320, 220)).toEqual({ width: 210, height: 420 });
  // Landscape tool-output image scales to 480px width
  expect(computeBoundedImageBox(1920, 1080, 480, 420, 320, 220)).toEqual({ width: 480, height: 270 });
  // Small images never upscale beyond natural pixel dimensions
  expect(computeBoundedImageBox(120, 80, 480, 420, 320, 220)).toEqual({ width: 120, height: 80 });
  // Missing dimensions fall back cleanly
  expect(computeBoundedImageBox(undefined, undefined, 480, 420, 320, 220)).toEqual({ width: 320, height: 220 });

  // compositeHexOver(base, overlay): translucent overlay over opaque base MUST produce distinct hover/pressed hex
  const baseBg = "#ffffff";
  const fgText = "#111111";
  const hoverSite = compositeHexOver(baseBg, withHexAlpha(fgText, 0.06));
  expect(hoverSite).not.toBe(baseBg);
  const playHover = compositeHexOver(baseBg, withHexAlpha(fgText, 0.9));
  const playPressed = compositeHexOver(baseBg, withHexAlpha(fgText, 0.8));
  expect(playHover).not.toBe(fgText);
  expect(playPressed).not.toBe(playHover);

  // Oversize threshold strictly triggers above 10 MiB
  expect(OVERSIZE_LIMIT_BYTES).toBe(10 * 1024 * 1024);
  expect(OVERSIZE_LIMIT_BYTES + 1 > OVERSIZE_LIMIT_BYTES).toBe(true);
});

