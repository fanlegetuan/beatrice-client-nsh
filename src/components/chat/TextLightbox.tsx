/**
 * TextLightbox — full-screen workspace file preview modal ported from upstream
 * `components/chat/TextLightbox.tsx`.
 *
 * Implements:
 * - Centered 80% x 80% (max 1600x1200) Doc Card over `--overlay-lightbox`
 * - 56px toolbar: file icon + clickable filename (copies full path) + `·` + size (`—` while loading)
 *   + optional `staleBadge` + Reveal in Files tab + Copy All + Close
 * - 1-second spinner grace period (`TEXT_LIGHTBOX_SPINNER_GRACE_MS = 1000`)
 * - Oversize guard (`> 10 MB`): warning icon + title + dynamic size copy + pill CTA
 * - Markdown rendering via shared `MarkdownRenderer`; code/text via monospace read-only view
 * - Dangerous attachment extension guard (reveals in file browser instead of executing)
 * - Backdrop click & Escape close + bottom Esc hint footer
 */
import { Clipboard, Scroll, Text, View, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  ensureRightSidebarVisible,
  openWorkspaceFile,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { closeTextLightbox, textLightboxState } from "../../state/lightboxStore";
import { lightboxOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, FONT_CODE, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { DEMO_FILE_CONTENTS } from "../../transport/mockScenario";
import { readWorkspaceFile } from "../../transport/nodeClient";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { beatriceTooltip, showToast } from "../ui";
import { MarkdownRenderer } from "./MarkdownRenderer";
import {
  OVERSIZE_LIMIT_BYTES,
  OVERSIZE_LIMIT_MB,
  TEXT_LIGHTBOX_SPINNER_GRACE_MS,
  detectTextPreviewRenderable,
  fileBasename,
  formatBytes,
  isDangerousAttachmentName,
  utf8ByteLength,
} from "./chatMediaModel";

type TextLoadState =
  | { phase: "loading" }
  | { phase: "ready"; content: string; size: number }
  | { phase: "oversize"; size: number; limitMb: number }
  | { phase: "error"; message: string };

export function TextLightbox() {
  const tokens = () => activeTheme().tokens;
  const state = () => textLightboxState();
  const loadState = signal<TextLoadState>({ phase: "loading" });
  const showSpinner = signal(false);

  let loadSeq = 0;
  let spinnerTimer: ReturnType<typeof setTimeout> | null = null;

  const clearSpinnerTimer = () => {
    if (spinnerTimer !== null) {
      clearTimeout(spinnerTimer);
      spinnerTimer = null;
    }
  };

  effect(() => {
    const st = state();
    clearSpinnerTimer();
    showSpinner.set(false);
    const seq = ++loadSeq;
    if (!st) {
      loadState.set({ phase: "loading" });
      return;
    }

    // Immediate oversize check when caller already knows sizeOverride.
    if (st.sizeOverride !== undefined && st.sizeOverride > OVERSIZE_LIMIT_BYTES) {
      loadState.set({ phase: "oversize", size: st.sizeOverride, limitMb: OVERSIZE_LIMIT_MB });
      return;
    }

    if (st.inlineContent !== undefined) {
      const size = st.sizeOverride ?? utf8ByteLength(st.inlineContent);
      if (size > OVERSIZE_LIMIT_BYTES) {
        loadState.set({ phase: "oversize", size, limitMb: OVERSIZE_LIMIT_MB });
      } else {
        loadState.set({ phase: "ready", content: st.inlineContent, size });
      }
      return;
    }

    loadState.set({ phase: "loading" });
    spinnerTimer = setTimeout(() => {
      if (seq === loadSeq && loadState().phase === "loading") {
        showSpinner.set(true);
      }
    }, TEXT_LIGHTBOX_SPINNER_GRACE_MS);

    const mode = connectionMode();
    const creds = credentials();
    const ws = activeWorkspace();

    if (mode === "demo" || !creds || !ws) {
      const demo = DEMO_FILE_CONTENTS[st.filePath];
      clearSpinnerTimer();
      if (demo !== undefined) {
        loadState.set({ phase: "ready", content: demo, size: utf8ByteLength(demo) });
      } else {
        loadState.set({ phase: "error", message: tr("chat.textLightbox.unreadable") });
      }
      return;
    }

    void readWorkspaceFile(creds, ws.rootUri, st.filePath, refreshCurrentCredentials)
      .then((res) => {
        if (seq !== loadSeq) return;
        clearSpinnerTimer();
        const size = res.size > 0 ? res.size : utf8ByteLength(res.content);
        if (size > OVERSIZE_LIMIT_BYTES) {
          loadState.set({ phase: "oversize", size, limitMb: OVERSIZE_LIMIT_MB });
        } else {
          loadState.set({ phase: "ready", content: res.content, size });
        }
      })
      .catch((err) => {
        if (seq !== loadSeq) return;
        clearSpinnerTimer();
        loadState.set({
          phase: "error",
          message: err instanceof Error ? err.message : tr("chat.textLightbox.unreadable"),
        });
      });
  });

  effect(() => () => {
    loadSeq += 1;
    clearSpinnerTimer();
  });

  const cardBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const cardMuted = () => themeColor("msg-tool-card-chevron", tokens().textSecondary);
  const metaDot = () => themeColor("cmd-palette-item-meta", tokens().textTertiary);
  const inlineHover = () => themeColor("msg-code-inline-bg", tokens().surfaceHover);
  const codeBg = () => themeColor("msg-code-block-bg", tokens().surfaceElevated);
  const codeBorder = () => themeColor("msg-code-block-border", tokens().borderSubtle);
  const ctaBg = () => themeColor("lightbox-cta-bg", tokens().accentBg);
  const ctaFg = () => themeColor("lightbox-cta-fg", tokens().accentFg);
  const ctaHover = () => themeColor("lightbox-cta-hover", tokens().accentBg);
  const toolbarFg = () => themeColor("lightbox-toolbar-fg", tokens().textSecondary);
  const toolbarBorder = () => themeColor("lightbox-toolbar-border", tokens().borderDefault);

  const iconBtnStyle = (disabled = false) => ({
    width: SPACE["8"],
    height: SPACE["8"],
    borderRadius: RADIUS.full,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    opacity: disabled ? 0.4 : 1,
  });

  return (
    <If when={state()}>
      {(st) => {
        const displayName = () => st().fileName ?? fileBasename(st().filePath);
        const renderable = () => detectTextPreviewRenderable(st().filePath);
        const phase = () => loadState();

        const displaySize = () => {
          const cur = phase();
          if (cur.phase === "ready" || cur.phase === "oversize") return formatBytes(cur.size);
          if (cur.phase === "loading") return "—";
          return null;
        };

        const handleCopyPath = () => {
          void Clipboard.writeText(st().filePath)
            .then(() => showToast({ title: tr("chat.lightbox.pathCopied"), tone: "success" }))
            .catch((err) => {
              reportSilentError("TextLightbox.copyPath", err);
              showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
            });
        };

        const handleCopyAll = () => {
          const cur = phase();
          if (cur.phase !== "ready") return;
          void Clipboard.writeText(cur.content)
            .then(() => showToast({ title: tr("chat.lightbox.contentCopied"), tone: "success" }))
            .catch((err) => {
              reportSilentError("TextLightbox.copyAll", err);
              showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
            });
        };

        const handleRevealInFiles = () => {
          const targetPath = st().filePath;
          if (isDangerousAttachmentName(targetPath)) {
            showToast({
              title: trVars("chat.remoteFile.dangerousRevealOnly", {
                name: fileBasename(targetPath),
              }),
              tone: "info",
            });
          }
          const customReveal = st().onRevealInFiles;
          closeTextLightbox();
          if (customReveal) {
            customReveal(targetPath);
            return;
          }
          ensureRightSidebarVisible("files");
          void openWorkspaceFile(targetPath).catch((err) => {
            reportSilentError("TextLightbox.openInFiles", err);
            showToast({ title: tr("chat.textLightbox.openSystemFailed"), tone: "error" });
          });
        };

        return (
          <View
            testID="text-lightbox"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: lightboxOverlayColor(),
              alignItems: "center",
              justifyContent: "center",
              padding: SPACE["6"],
              zIndex: 83,
            }}
          >
            {/* Backdrop click-to-close */}
            <Button
              testID="text-lightbox-backdrop"
              accessibilityLabel={tr("chat.lightbox.close")}
              onPress={closeTextLightbox}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: "transparent",
              }}
            >
              <View />
            </Button>

            {/* Doc Card: 80% x 80%, max 1600 x 1200 */}
            <View
              testID="text-lightbox-card"
              style={{
                width: "80%",
                height: "80%",
                maxWidth: 1600,
                maxHeight: 1200,
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: cardBorder(),
                backgroundColor: cardBg(),
                overflow: "hidden",
                boxShadow: themeShadow("softPanel"),
              }}
            >
              {/* Toolbar: h-14 (56px) px-5 */}
              <View
                style={{
                  height: 56,
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingHorizontal: SPACE["5"],
                  borderBottomWidth: 1,
                  borderBottomColor: cardBorder(),
                  gap: SPACE["3"],
                }}
              >
                <Button
                  testID="text-lightbox-path-btn"
                  tooltip={beatriceTooltip(tr("chat.lightbox.clickToCopyPath"))}
                  onPress={handleCopyPath}
                  hoverStyle={{ backgroundColor: inlineHover() }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["2"],
                    borderRadius: RADIUS.full,
                    paddingHorizontal: SPACE["1.5"],
                    paddingVertical: SPACE["0.5"],
                  }}
                >
                  <Icon
                    name={renderable().kind === "code" ? "file-code" : "file-text"}
                    size={16}
                    color={cardMuted()}
                  />
                  <Text
                    style={{
                      flexShrink: 1,
                      minWidth: 0,
                      fontSize: FONT.sm,
                      fontWeight: WEIGHT.semibold,
                      color: cardText(),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {displayName()}
                  </Text>
                  <If when={Boolean(displaySize())}>
                    <Text style={{ fontSize: FONT.sm, color: metaDot(), flexShrink: 0 }}>·</Text>
                    <Text
                      testID="text-lightbox-size"
                      style={{ fontSize: FONT.xs, color: cardMuted(), flexShrink: 0 }}
                    >
                      {displaySize() ?? ""}
                    </Text>
                  </If>
                  <If when={Boolean(st().stale)}>
                    <View
                      style={{
                        borderRadius: RADIUS.sm,
                        borderWidth: 1,
                        borderColor: cardBorder(),
                        paddingHorizontal: SPACE["1.5"],
                        paddingVertical: 1,
                        flexShrink: 0,
                      }}
                    >
                      <Text style={{ fontSize: FONT["11"], color: cardMuted() }}>
                        {tr("chat.remoteFile.staleBadge")}
                      </Text>
                    </View>
                  </If>
                </Button>

                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexShrink: 0 }}>
                  <Button
                    testID="text-lightbox-reveal-btn"
                    tooltip={beatriceTooltip(tr("chat.remoteFile.revealInSidebarBrowser"))}
                    onPress={handleRevealInFiles}
                    hoverStyle={{ backgroundColor: inlineHover() }}
                    style={iconBtnStyle(false)}
                  >
                    <Icon name="folder" size={18} color={cardMuted()} />
                  </Button>

                  <Button
                    testID="text-lightbox-copy-btn"
                    disabled={phase().phase !== "ready"}
                    tooltip={beatriceTooltip(tr("chat.textLightbox.copyAll"))}
                    onPress={handleCopyAll}
                    hoverStyle={{ backgroundColor: inlineHover() }}
                    style={iconBtnStyle(phase().phase !== "ready")}
                  >
                    <Icon name="copy" size={18} color={cardMuted()} />
                  </Button>

                  <Button
                    testID="text-lightbox-close-btn"
                    tooltip={beatriceTooltip(tr("chat.lightbox.close"))}
                    onPress={closeTextLightbox}
                    hoverStyle={{ backgroundColor: inlineHover() }}
                    style={iconBtnStyle(false)}
                  >
                    <Icon name="x" size={20} color={cardMuted()} />
                  </Button>
                </View>
              </View>

              {/* Loading phase (1s grace period before spinner) */}
              <If when={phase().phase === "loading"}>
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: SPACE["3"] }}>
                  <If when={showSpinner()}>
                    <Spinner size={32} color={cardMuted()} />
                    <Text style={{ fontSize: FONT["13"], color: cardMuted() }}>
                      {tr("chat.textLightbox.loading")}
                    </Text>
                  </If>
                </View>
              </If>

              {/* Error phase */}
              <If when={phase().phase === "error"}>
                <View
                  testID="text-lightbox-error"
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: SPACE["3"],
                    padding: SPACE["6"],
                  }}
                >
                  <Icon name="triangle-alert" size={32} color={cardMuted()} />
                  <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: cardText() }}>
                    {tr("chat.textLightbox.cannotRead")}
                  </Text>
                  <Text style={{ fontSize: FONT["13"], color: cardMuted() }}>
                    {phase().phase === "error" ? (phase() as { phase: "error"; message: string }).message : ""}
                  </Text>
                </View>
              </If>

              {/* Oversize phase (>10 MB) */}
              <If when={phase().phase === "oversize"}>
                <View
                  testID="text-lightbox-oversize"
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: SPACE["4"],
                    padding: SPACE["6"],
                  }}
                >
                  <Icon name="triangle-alert" size={40} color={cardMuted()} />
                  <Text style={{ fontSize: FONT.base, fontWeight: WEIGHT.semibold, color: cardText() }}>
                    {tr("chat.textLightbox.oversizeTitle")}
                  </Text>
                  <Text
                    style={{
                      maxWidth: 480,
                      fontSize: FONT["13"],
                      lineHeight: 21,
                      color: cardMuted(),
                      textAlign: "center",
                    }}
                  >
                    {phase().phase === "oversize"
                      ? trVars("chat.textLightbox.oversizeBody", {
                          size: formatBytes((phase() as { phase: "oversize"; size: number }).size),
                          limit: (phase() as { phase: "oversize"; limitMb: number }).limitMb,
                        })
                      : ""}
                  </Text>
                  <Button
                    testID="text-lightbox-oversize-open-btn"
                    onPress={handleRevealInFiles}
                    hoverStyle={{ backgroundColor: ctaHover() }}
                    style={{
                      marginTop: SPACE["2"],
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["2"],
                      borderRadius: RADIUS.full,
                      backgroundColor: ctaBg(),
                      paddingHorizontal: SPACE["5"],
                      paddingVertical: SPACE["2.5"],
                    }}
                  >
                    <Icon name="external-link" size={14} color={ctaFg()} />
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: ctaFg() }}>
                      {tr("chat.textLightbox.openInSystem")}
                    </Text>
                  </Button>
                </View>
              </If>

              {/* Ready phase: Markdown OR code/text */}
              <If when={phase().phase === "ready"}>
                <If
                  when={renderable().kind === "markdown"}
                  else={
                    <Scroll
                      testID="text-lightbox-code-body"
                      style={{ flex: 1, minHeight: 0, padding: SPACE["4"] }}
                    >
                      <View
                        style={{
                          borderRadius: RADIUS.lg,
                          borderWidth: 1,
                          borderColor: codeBorder(),
                          backgroundColor: codeBg(),
                          padding: SPACE["4"],
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: FONT_CODE,
                            fontSize: FONT["13"],
                            lineHeight: LINE_HEIGHT.sm,
                            color: cardText(),
                          }}
                        >
                          {phase().phase === "ready"
                            ? (phase() as { phase: "ready"; content: string }).content
                            : ""}
                        </Text>
                      </View>
                    </Scroll>
                  }
                >
                  <Scroll
                    testID="text-lightbox-markdown-body"
                    style={{ flex: 1, minHeight: 0 }}
                    contentStyle={{ paddingHorizontal: SPACE["6"], paddingVertical: SPACE["5"] }}
                  >
                    <View style={{ width: "100%", maxWidth: 1024, alignSelf: "center" }}>
                      <MarkdownRenderer
                        content={
                          phase().phase === "ready"
                            ? (phase() as { phase: "ready"; content: string }).content
                            : ""
                        }
                      />
                    </View>
                  </Scroll>
                </If>
              </If>
            </View>

            {/* Bottom Esc hint footer */}
            <View
              style={{
                marginTop: SPACE["5"],
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["2"],
              }}
            >
              <View
                style={{
                  borderRadius: RADIUS.sm,
                  borderWidth: 1,
                  borderColor: toolbarBorder(),
                  paddingHorizontal: SPACE["1.5"],
                  paddingVertical: 2,
                }}
              >
                <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: toolbarFg() }}>
                  Esc
                </Text>
              </View>
              <Text style={{ fontSize: FONT.xs, color: toolbarFg() }}>
                {tr("chat.textLightbox.closeHint")}
              </Text>
            </View>
          </View>
        );
      }}
    </If>
  );
}
