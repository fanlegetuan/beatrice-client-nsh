import { Clipboard, Image, Scroll, Text, View } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { composerDraft } from "../../state/appStore";
import {
  closeMediaLightbox,
  mediaLightboxState,
  resetMediaLightboxZoom,
  stepLightboxGallery,
  zoomMediaLightbox,
} from "../../state/lightboxStore";
import { activeTheme } from "../../theme/themeStore";

/** Fullscreen Image & Mermaid Lightbox modal with zoom, gallery navigation, copy, export, and send-to-chat. */
export function MediaLightboxModal() {
  const tokens = () => activeTheme().tokens;
  const state = () => mediaLightboxState();

  function handleCopySource(): void {
    const st = state();
    if (!st) return;
    const payload = st.kind === "mermaid" && st.mermaidSource ? st.mermaidSource : st.src;
    void Clipboard.writeText(payload).catch((err) => reportSilentError("features.solo.MediaLightboxModal", err));
    showToast({ title: tr("lightbox.copied"), tone: "success" });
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
        : `\n[Image: ${st.title}]\n`;
    composerDraft.set(`${composerDraft()}${refText}`.trimStart());
    closeMediaLightbox();
    showToast({ title: tr("lightbox.sentToChat"), tone: "success" });
  }

  return (
    <If when={state()}>
      {(st) => (
        <View
          testID="media-lightbox-modal"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.78)",
            padding: 24,
            gap: 12,
            zIndex: 80,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 10,
              backgroundColor: tokens().surfaceElevated,
              borderWidth: 1,
              borderColor: tokens().borderDefault,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
              <Icon name="maximize-2" size={14} color={tokens().accentBg} />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: 14,
                  fontWeight: "600",
                  color: tokens().textPrimary,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {st().title}
              </Text>
              <If when={(st().gallery?.length ?? 0) > 1}>
                <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                  {`${st().galleryIndex + 1} / ${st().gallery?.length ?? 1}`}
                </Text>
              </If>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <If when={(st().gallery?.length ?? 0) > 1}>
                <Button
                  testID="lightbox-prev-btn"
                  onPress={() => stepLightboxGallery(-1)}
                  style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                >
                  <Icon name="arrow-left" size={12} color={tokens().textPrimary} />
                </Button>
                <Button
                  testID="lightbox-next-btn"
                  onPress={() => stepLightboxGallery(1)}
                  style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                >
                  <Icon name="chevron-right" size={12} color={tokens().textPrimary} />
                </Button>
              </If>

              <Button
                testID="lightbox-zoom-out"
                onPress={() => zoomMediaLightbox(1 / 1.2)}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Icon name="zoom-out" size={12} color={tokens().textPrimary} />
              </Button>
              <Button
                testID="lightbox-zoom-reset"
                onPress={() => resetMediaLightboxZoom()}
                style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                  {`${Math.round(st().scale * 100)}%`}
                </Text>
              </Button>
              <Button
                testID="lightbox-zoom-in"
                onPress={() => zoomMediaLightbox(1.2)}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Icon name="zoom-in" size={12} color={tokens().textPrimary} />
              </Button>

              <Button
                testID="lightbox-copy-btn"
                onPress={handleCopySource}
                style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                  {st().kind === "mermaid" ? tr("lightbox.copyMmd") : tr("solo.msg.copy")}
                </Text>
              </Button>
              <If when={st().kind === "mermaid"}>
                <Button
                  testID="lightbox-export-svg-btn"
                  onPress={handleExportSvg}
                  style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>SVG</Text>
                </Button>
              </If>
              <Button
                testID="lightbox-send-chat-btn"
                onPress={handleSendToChat}
                style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("lightbox.sendToChat")}
                </Text>
              </Button>
              <Button
                testID="lightbox-close-btn"
                onPress={closeMediaLightbox}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Icon name="x" size={13} color={tokens().textPrimary} />
              </Button>
            </View>
          </View>

          <Scroll
            style={{
              flex: 1,
              minHeight: 0,
              borderRadius: 12,
              backgroundColor: tokens().surfaceCard,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
            }}
            contentStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 }}
          >
            <Image
              testID="lightbox-preview-image"
              src={st().src}
              style={{
                width: Math.round(640 * st().scale),
                height: Math.round(420 * st().scale),
                objectFit: "contain",
              }}
            />
          </Scroll>
        </View>
      )}
    </If>
  );
}
