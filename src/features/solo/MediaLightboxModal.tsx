/**
 * MediaLightboxModal — Fullscreen Image & Mermaid Lightbox with zoom, gallery navigation,
 * Mermaid source/diagram toggle, copy source/SVG, and send-to-chat.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/MermaidLightbox.tsx
 *   - client/apps/desktop/src/renderer/components/chat/ImageLightbox.tsx
 */
import { Clipboard, Image, Scroll, Text, Video, View, computed, effect, keymap, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { composerDraft } from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  LIGHTBOX_MAX_SCALE,
  LIGHTBOX_MIN_IMAGE_SCALE,
  LIGHTBOX_MIN_MERMAID_SCALE,
  closeMediaLightbox,
  mediaLightboxState,
  registerMediaPlayback,
  resetMediaLightboxZoom,
  stepLightboxGallery,
  zoomMediaLightbox,
} from "../../state/lightboxStore";
import { lightboxOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, FONT_CODE, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

/** Upstream MermaidLightbox.tsx copy-check reset duration. */
const COPY_RESET_MS = 1500;

/** Fullscreen Image, Video & Mermaid Lightbox modal with zoom, gallery navigation, copy, source toggle, export, and send-to-chat. */
export function MediaLightboxModal() {
  const tokens = () => activeTheme().tokens;
  const state = () => mediaLightboxState();
  const isOpen = computed(() => Boolean(mediaLightboxState()));
  const showSource = signal(false);
  const copied = signal(false);
  const videoPaused = signal(false);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  // Bind zoom (+/=/-/0) & gallery (ArrowLeft/ArrowRight) shortcuts strictly while lightbox is open
  // (upstream ImageLightbox.tsx / MermaidLightbox.tsx keyboard navigation).
  effect(() => {
    if (!isOpen()) return;
    const disposers: Array<() => void> = [];
    const bindKey = (combo: string, fn: () => void) => {
      try {
        disposers.push(keymap.bind(combo, fn, { when: "notEditing" }));
      } catch {
        // Ignore keys unsupported by a host environment
      }
    };
    const canZoom = () => {
      const cur = mediaLightboxState();
      return Boolean(cur && cur.kind !== "video" && !showSource());
    };
    bindKey("plus", () => {
      if (canZoom()) zoomMediaLightbox(1.2);
    });
    bindKey("shift+plus", () => {
      if (canZoom()) zoomMediaLightbox(1.2);
    });
    bindKey("minus", () => {
      if (canZoom()) zoomMediaLightbox(1 / 1.2);
    });
    bindKey("0", () => {
      if (canZoom()) resetMediaLightboxZoom();
    });
    bindKey("left", () => {
      const cur = mediaLightboxState();
      if (cur && (cur.gallery?.length ?? 0) > 1) stepLightboxGallery(-1);
    });
    bindKey("right", () => {
      const cur = mediaLightboxState();
      if (cur && (cur.gallery?.length ?? 0) > 1) stepLightboxGallery(1);
    });
    return () => {
      for (const d of disposers) d();
    };
  });

  // Reset source/copy/video toggles whenever the active lightbox item changes.
  effect(() => {
    const st = state();
    void st?.src;
    showSource.set(false);
    copied.set(false);
    videoPaused.set(false);
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    if (st?.kind === "video") {
      const reg = registerMediaPlayback(() => {
        videoPaused.set(true);
      });
      reg.notifyStarted();
      return () => reg.dispose();
    }
  });

  effect(() => () => {
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
  });

  const surfaceBg = () => themeColor("msg-code-block-bg", tokens().surfaceCard);
  const surfaceBorder = () => themeColor("msg-code-block-border", tokens().borderDefault);
  const toolbarBg = () => themeColor("lightbox-toolbar-bg", tokens().surfaceElevated);
  const toolbarBorder = () => themeColor("lightbox-toolbar-border", tokens().borderDefault);
  const toolbarFg = () => themeColor("lightbox-toolbar-fg", tokens().textPrimary);
  const toolbarHoverBg = () => themeColor("lightbox-toolbar-hover-bg", tokens().surfaceHover);
  const primaryFg = () => themeColor("msg-assistant-text", tokens().textPrimary);

  async function handleCopySource(): Promise<void> {
    const st = state();
    if (!st) return;
    const payload = st.kind === "mermaid" && st.mermaidSource ? st.mermaidSource : st.src;
    try {
      await Clipboard.writeText(payload);
      copied.set(true);
      if (copyTimer !== null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied.set(false);
        copyTimer = null;
      }, COPY_RESET_MS);
      showToast({
        title: st.kind === "video" ? tr("chat.media.videoCopied") : tr("lightbox.copied"),
        tone: "success",
      });
    } catch (err) {
      reportSilentError("features.solo.MediaLightboxModal", err);
      showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
    }
  }

  function handleExportSvg(): void {
    const st = state();
    if (!st) return;
    void Clipboard.writeText(st.src).catch((err) => reportSilentError("features.solo.MediaLightboxModal#2", err));
    showToast({ title: tr("lightbox.exportedSvg"), tone: "success" });
  }

  function handleSendToChat(): void {
    const st = state();
    if (!st) return;
    const refText =
      st.kind === "mermaid" && st.mermaidSource
        ? `\n\`\`\`mermaid\n${st.mermaidSource}\n\`\`\`\n`
        : st.kind === "video"
          ? `\n[Video: ${st.title}]\n`
          : `\n[Image: ${st.title}]\n`;
    composerDraft.set(`${composerDraft()}${refText}`.trimStart());
    closeMediaLightbox();
    showToast({ title: tr("lightbox.sentToChat"), tone: "success" });
  }

  const ctrlBtnStyle = (isDisabled = false) => ({
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["1"],
    borderRadius: RADIUS.full,
    borderWidth: 1,
    borderColor: toolbarBorder(),
    backgroundColor: "transparent",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: SPACE["1"],
    opacity: isDisabled ? 0.4 : 1,
  });

  return (
    <If when={state()}>
      {(st) => {
        const minScale = () =>
          st().kind === "mermaid" ? LIGHTBOX_MIN_MERMAID_SCALE : LIGHTBOX_MIN_IMAGE_SCALE;
        const atMinZoom = () => st().scale <= minScale() + 0.001;
        const atMaxZoom = () => st().scale >= LIGHTBOX_MAX_SCALE - 0.001;

        return (
          <View
            testID="media-lightbox-modal"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: lightboxOverlayColor(),
              padding: SPACE["6"],
              gap: SPACE["3"],
              zIndex: 80,
            }}
          >
            {/* Backdrop click-to-close layer (upstream MermaidLightbox.tsx:265 handleOverlayClick) */}
            <Button
              testID="lightbox-backdrop"
              onPress={closeMediaLightbox}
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

            {/* Header toolbar using upstream --lightbox-toolbar-* tokens */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: SPACE["2.5"],
                paddingHorizontal: SPACE["3.5"],
                paddingVertical: SPACE["2"],
                borderRadius: RADIUS.full,
                backgroundColor: toolbarBg(),
                borderWidth: 1,
                borderColor: toolbarBorder(),
                boxShadow: themeShadow("menu"),
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flex: 1, minWidth: 0 }}>
                <Icon name="maximize-2" size={14} color={toolbarFg()} />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: FONT.sm,
                    fontWeight: WEIGHT.semibold,
                    color: toolbarFg(),
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {st().title}
                </Text>
                <If when={(st().gallery?.length ?? 0) > 1}>
                  <Text style={{ fontSize: FONT.xs, color: toolbarFg() }}>
                    {`${st().galleryIndex + 1} / ${st().gallery?.length ?? 1}`}
                  </Text>
                </If>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                <If when={(st().gallery?.length ?? 0) > 1}>
                  <Button
                    testID="lightbox-prev-btn"
                    tooltip={beatriceTooltip(tr("chat.media.prevImage"))}
                    onPress={() => stepLightboxGallery(-1)}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle()}
                  >
                    <Icon name="chevron-left" size={12} color={toolbarFg()} />
                  </Button>
                  <Button
                    testID="lightbox-next-btn"
                    tooltip={beatriceTooltip(tr("chat.media.nextImage"))}
                    onPress={() => stepLightboxGallery(1)}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle()}
                  >
                    <Icon name="chevron-right" size={12} color={toolbarFg()} />
                  </Button>
                </If>

                <If when={!showSource() && st().kind !== "video"}>
                  <Button
                    testID="lightbox-zoom-out"
                    disabled={atMinZoom()}
                    onPress={() => zoomMediaLightbox(1 / 1.2)}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle(atMinZoom())}
                  >
                    <Icon name="zoom-out" size={12} color={toolbarFg()} />
                  </Button>
                  <Button
                    testID="lightbox-zoom-reset"
                    onPress={() => resetMediaLightboxZoom()}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle()}
                  >
                    <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: toolbarFg() }}>
                      {`${Math.round(st().scale * 100)}%`}
                    </Text>
                  </Button>
                  <Button
                    testID="lightbox-zoom-in"
                    disabled={atMaxZoom()}
                    onPress={() => zoomMediaLightbox(1.2)}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle(atMaxZoom())}
                  >
                    <Icon name="zoom-in" size={12} color={toolbarFg()} />
                  </Button>
                </If>

                <If when={st().kind === "mermaid" && Boolean(st().mermaidSource)}>
                  <Button
                    testID="lightbox-toggle-source-btn"
                    onPress={() => showSource.set(!showSource())}
                    tooltip={beatriceTooltip(
                      showSource() ? tr("chat.mermaid.viewDiagram") : tr("chat.mermaid.viewSource"),
                    )}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle()}
                  >
                    <Icon name={showSource() ? "eye" : "code-2"} size={13} color={toolbarFg()} />
                    <Text style={{ fontSize: FONT.xs, color: toolbarFg() }}>
                      {showSource() ? tr("chat.mermaid.viewDiagram") : tr("chat.mermaid.viewSource")}
                    </Text>
                  </Button>
                </If>

                <Button
                  testID="lightbox-copy-btn"
                  onPress={() => void handleCopySource()}
                  hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                  style={ctrlBtnStyle()}
                >
                  <Icon name={copied() ? "check" : "copy"} size={12} color={toolbarFg()} />
                  <Text style={{ fontSize: FONT.xs, color: toolbarFg() }}>
                    {st().kind === "mermaid" ? tr("lightbox.copyMmd") : tr("solo.msg.copy")}
                  </Text>
                </Button>
                <If when={st().kind === "mermaid"}>
                  <Button
                    testID="lightbox-export-svg-btn"
                    onPress={handleExportSvg}
                    hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                    style={ctrlBtnStyle()}
                  >
                    <Text style={{ fontSize: FONT.xs, color: toolbarFg() }}>SVG</Text>
                  </Button>
                </If>
                <Button
                  testID="lightbox-send-chat-btn"
                  onPress={handleSendToChat}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["1"],
                    borderRadius: RADIUS.full,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: tokens().accentFg }}>
                    {tr("lightbox.sendToChat")}
                  </Text>
                </Button>
                <Button
                  testID="lightbox-close-btn"
                  onPress={closeMediaLightbox}
                  hoverStyle={{ backgroundColor: toolbarHoverBg() }}
                  style={ctrlBtnStyle()}
                >
                  <Icon name="x" size={13} color={toolbarFg()} />
                </Button>
              </View>
            </View>

            <Scroll
              style={{
                flex: 1,
                minHeight: 0,
                borderRadius: RADIUS.xl,
                backgroundColor: surfaceBg(),
                borderWidth: 1,
                borderColor: surfaceBorder(),
              }}
              contentStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: SPACE["6"] }}
            >
              <If
                when={st().kind === "video"}
                else={
                  <If
                    when={st().kind === "mermaid" && showSource() && Boolean(st().mermaidSource)}
                    else={
                      <Image
                        testID="lightbox-preview-image"
                        src={st().src}
                        onError={() => {
                          showToast({ title: tr("chat.imageMissing.unavailable"), tone: "warning" });
                          closeMediaLightbox();
                        }}
                        style={{
                          width: Math.round(640 * st().scale),
                          height: Math.round(420 * st().scale),
                          objectFit: "contain",
                        }}
                      />
                    }
                  >
                    <View
                      testID="lightbox-mermaid-source"
                      style={{
                        width: "100%",
                        maxWidth: 880,
                        padding: SPACE["4"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: surfaceBorder(),
                        backgroundColor: surfaceBg(),
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: FONT_CODE,
                          fontSize: FONT.sm,
                          lineHeight: 21,
                          color: primaryFg(),
                        }}
                      >
                        {st().mermaidSource ?? ""}
                      </Text>
                    </View>
                  </If>
                }
              >
                <Video
                  testID="lightbox-preview-video"
                  src={st().src}
                  controls
                  repeat
                  paused={videoPaused()}
                  onError={() => {
                    showToast({ title: tr("chat.media.videoUnavailable"), tone: "warning" });
                    closeMediaLightbox();
                  }}
                  style={{
                    width: 720,
                    height: 420,
                    maxWidth: "100%",
                    borderRadius: RADIUS.lg,
                  }}
                />
              </If>
            </Scroll>
          </View>
        );
      }}
    </If>
  );
}
