/**
 * ChatMediaViews — unified media preview primitives for Solo & Team chat messages:
 * - `ImageMissingPlaceholder` (loading / missing / unavailable + Retry)
 * - `ChatImageView` (`user-attached` 280x180 + >3:1 long-image 240x240 top crop & pill badge;
 *   `tool-output` 480x420 bordered; click -> ImageLightbox; right-click Menu.popup)
 * - `ChatVideoView` (`tool-output` 480x420 poster/cover + 56px translucent Play badge;
 *   error -> VideoMissingPlaceholder; click -> VideoLightbox; right-click Menu.popup)
 * - `VideoSitePreview` (YouTube click-to-load poster + WebView gated on `!hasOpenModal()`
 *   and `WebView.available()` + external watch URL)
 *
 * Upstream sources (read-only reference):
 * - components/chat/ImageMissingPlaceholder.tsx
 * - components/chat/ChatImageView.tsx
 * - components/chat/ChatVideoView.tsx
 * - components/chat/VideoSitePreview.tsx
 */
import { Clipboard, Image, Text, Video, View, WebView, effect, openUrl, signal } from "nsh";
import { Button } from "nsh/base";
import { Menu } from "nsh/desktop";
import { tr } from "../../i18n";
import { composerDraft, hasOpenModal } from "../../state/app/coreSignals";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  openImageLightbox,
  openVideoLightbox,
  type LightboxImageItem,
} from "../../state/lightboxStore";
import { compositeHexOver, modalOverlayColor, themeShadow, withHexAlpha } from "../../theme/elevation";
import { FONT, FONT_CODE, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { beatriceTooltip, showToast } from "../ui";
import { ds8CompactButtonAppearance } from "./ErrorNotice";
import {
  LONG_IMAGE_THUMB_SIZE,
  MISSING_MEDIA_MAX_WIDTH,
  MISSING_MEDIA_MIN_HEIGHT,
  TOOL_OUTPUT_MEDIA_MAX_HEIGHT,
  TOOL_OUTPUT_MEDIA_MAX_WIDTH,
  USER_ATTACHED_MAX_HEIGHT,
  USER_ATTACHED_MAX_WIDTH,
  computeBoundedImageBox,
  isHttpOrHttpsUrl,
  isLongAttachedImage,
  youtubeVideo,
  type ChatImageVariant,
  type ChatVideoVariant,
} from "./chatMediaModel";

// ---------------------------------------------------------------------------
// 1. ImageMissingPlaceholder (upstream ImageMissingPlaceholder.tsx)
// ---------------------------------------------------------------------------

export function ImageMissingPlaceholder(props: {
  testID?: string;
  status?: "loading" | "missing" | "unavailable";
  filename: string;
  maxWidth?: number;
  onRetry?: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const status = () => props.status ?? "unavailable";
  const borderColor = () => themeColor("border-default", tokens().borderDefault);
  const bgColor = () => themeColor("surface-elevated", tokens().surfaceCard);
  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);
  const textTertiary = () => themeColor("text-tertiary", tokens().textTertiary);
  const secondaryBtn = () => ds8CompactButtonAppearance("secondary");

  const titleKey = () =>
    status() === "missing"
      ? "chat.imageMissing.title"
      : status() === "loading"
        ? "chat.imageMissing.loading"
        : "chat.imageMissing.unavailable";

  return (
    <View
      testID={props.testID ?? "chat-image-missing"}
      style={{
        maxWidth: props.maxWidth ?? MISSING_MEDIA_MAX_WIDTH,
        minHeight: MISSING_MEDIA_MIN_HEIGHT,
        width: "100%",
        alignItems: "center",
        justifyContent: "center",
        gap: SPACE["2"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: borderColor(),
        backgroundColor: bgColor(),
        padding: SPACE["4"],
      }}
    >
      <If
        when={status() === "loading"}
        else={<Icon name="image-off" size={32} color={textTertiary()} />}
      >
        <Spinner size={32} color={textTertiary()} />
      </If>
      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: textSecondary() }}>
        {tr(titleKey())}
      </Text>
      <Button
        tooltip={beatriceTooltip(props.filename)}
        onPress={() => {
          void Clipboard.writeText(props.filename).catch((err) =>
            reportSilentError("ChatImageView.copyMissingName", err),
          );
        }}
        style={{ maxWidth: "100%", paddingHorizontal: SPACE["1"] }}
      >
        <Text
          style={{
            fontFamily: FONT_CODE,
            fontSize: FONT["11"],
            color: textTertiary(),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {props.filename}
        </Text>
      </Button>
      <If when={status() === "unavailable" && Boolean(props.onRetry)}>
        <Button
          testID="chat-image-missing-retry"
          onPress={() => props.onRetry?.()}
          hoverStyle={secondaryBtn().hoverStyle}
          activeStyle={secondaryBtn().activeStyle}
          style={secondaryBtn().style}
        >
          <Text style={secondaryBtn().textStyle}>{tr("chat.errorBanner.retry")}</Text>
        </Button>
      </If>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 2. ChatImageView (upstream ChatImageView.tsx)
// ---------------------------------------------------------------------------

export function ChatImageView(props: {
  testID?: string;
  src: string;
  filename: string;
  variant: ChatImageVariant;
  gallery?: LightboxImageItem[];
  galleryIndex?: number;
  workspaceRelPath?: string;
  onRevealInFiles?: (relPath: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const imageSize = signal<{ src: string; width: number; height: number } | null>(null);
  const loadFailed = signal(false);
  const retryEpoch = signal(0);

  const isLong = () => {
    const sz = imageSize();
    if (!sz || sz.src !== props.src) return false;
    return isLongAttachedImage(props.variant, sz.width, sz.height);
  };

  const openPreview = () => {
    openImageLightbox(props.src, props.filename, props.gallery, props.galleryIndex ?? 0);
  };

  const handleCopyRef = () => {
    void Clipboard.writeText(props.src)
      .then(() => showToast({ title: tr("chat.media.imageCopied"), tone: "success" }))
      .catch((err) => {
        reportSilentError("ChatImageView.copyImage", err);
        showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
      });
  };

  const handleSendToChat = () => {
    const refText = `\n[Image: ${props.filename}]\n`;
    composerDraft.set(`${composerDraft()}${refText}`.trimStart());
    showToast({ title: tr("lightbox.sentToChat"), tone: "success" });
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    const items: Array<{ label: string; onSelect: () => void }> = [
      { label: tr("chat.media.copyImage"), onSelect: handleCopyRef },
      { label: tr("chat.media.sendToChat"), onSelect: handleSendToChat },
    ];
    if (isHttpOrHttpsUrl(props.src)) {
      items.push({
        label: tr("chat.media.openInBrowser"),
        onSelect: () => {
          void openUrl(props.src).catch((err) =>
            reportSilentError("ChatImageView.openInBrowser", err),
          );
        },
      });
    }
    if (props.workspaceRelPath && props.onRevealInFiles) {
      const targetRel = props.workspaceRelPath;
      items.push({
        label: tr("chat.media.revealImageSidebar"),
        onSelect: () => props.onRevealInFiles?.(targetRel),
      });
    }
    void Menu.popup(items, e.pagePosition).catch((err) =>
      reportSilentError("ChatImageView.contextMenu", err),
    );
  };

  const borderToolCard = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const surfaceElevated = () => themeColor("surface-elevated", tokens().surfaceCard);
  const textPrimary = () => themeColor("text-primary", tokens().textPrimary);

  return (
    <If
      when={!loadFailed()}
      else={
        <ImageMissingPlaceholder
          testID={props.testID ? `${props.testID}-missing` : "chat-image-missing"}
          filename={props.filename}
          status="unavailable"
          onRetry={() => {
            loadFailed.set(false);
            retryEpoch.set(retryEpoch() + 1);
          }}
        />
      }
    >
      <Button
        testID={props.testID ?? "chat-image-view"}
        tooltip={beatriceTooltip(`${props.filename} · ${tr("chat.media.clickToZoom")}`)}
        onPress={openPreview}
        onContextMenu={handleContextMenu}
        hoverStyle={{ opacity: 0.9 }}
        style={{
          alignSelf: "flex-start",
          position: "relative",
          maxWidth: "100%",
          overflow: "hidden",
          borderRadius: RADIUS.xl,
          ...(isLong()
            ? { width: LONG_IMAGE_THUMB_SIZE, height: LONG_IMAGE_THUMB_SIZE }
            : props.variant === "user-attached"
              ? { maxWidth: USER_ATTACHED_MAX_WIDTH, maxHeight: USER_ATTACHED_MAX_HEIGHT }
              : {
                  maxWidth: TOOL_OUTPUT_MEDIA_MAX_WIDTH,
                  maxHeight: TOOL_OUTPUT_MEDIA_MAX_HEIGHT,
                  borderWidth: 1,
                  borderColor: borderToolCard(),
                }),
        }}
      >
        <Image
          src={retryEpoch() > 0 ? props.src : props.src}
          onLoad={({ size }) => {
            imageSize.set({ src: props.src, width: size.width, height: size.height });
          }}
          onError={() => loadFailed.set(true)}
          style={(() => {
            if (isLong()) {
              return {
                width: LONG_IMAGE_THUMB_SIZE,
                height: LONG_IMAGE_THUMB_SIZE,
                objectFit: "cover" as const,
                objectPosition: "top" as const,
              };
            }
            const sz = imageSize();
            const validSz = sz && sz.src === props.src ? sz : null;
            if (props.variant === "user-attached") {
              const box = computeBoundedImageBox(
                validSz?.width,
                validSz?.height,
                USER_ATTACHED_MAX_WIDTH,
                USER_ATTACHED_MAX_HEIGHT,
                USER_ATTACHED_MAX_WIDTH,
                USER_ATTACHED_MAX_HEIGHT,
              );
              return {
                width: box.width,
                height: box.height,
                maxWidth: "100%" as const,
                objectFit: "contain" as const,
              };
            }
            const box = computeBoundedImageBox(
              validSz?.width,
              validSz?.height,
              TOOL_OUTPUT_MEDIA_MAX_WIDTH,
              TOOL_OUTPUT_MEDIA_MAX_HEIGHT,
              320,
              220,
            );
            return {
              width: box.width,
              height: box.height,
              maxWidth: "100%" as const,
              maxHeight: TOOL_OUTPUT_MEDIA_MAX_HEIGHT,
              objectFit: "contain" as const,
            };
          })()}
        />

        <If when={isLong()}>
          <View
            testID="chat-image-long-badge"
            style={{
              position: "absolute",
              left: SPACE["2"],
              bottom: SPACE["2"],
              maxWidth: LONG_IMAGE_THUMB_SIZE - SPACE["4"],
              borderRadius: RADIUS.full,
              backgroundColor: surfaceElevated(),
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              boxShadow: themeShadow("menu"),
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                lineHeight: 16,
                color: textPrimary(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {tr("chat.media.longImagePreview")}
            </Text>
          </View>
        </If>
      </Button>
    </If>
  );
}

// ---------------------------------------------------------------------------
// 3. ChatVideoView + VideoMissingPlaceholder (upstream ChatVideoView.tsx)
// ---------------------------------------------------------------------------

function VideoMissingPlaceholder(props: { testID?: string; filename: string }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID={props.testID ?? "chat-video-missing"}
      style={{
        maxWidth: MISSING_MEDIA_MAX_WIDTH,
        minHeight: MISSING_MEDIA_MIN_HEIGHT,
        width: "100%",
        alignItems: "center",
        justifyContent: "center",
        gap: SPACE["2"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
        padding: SPACE["4"],
      }}
    >
      <Icon name="video-off" size={32} color={themeColor("text-tertiary", tokens().textTertiary)} />
      <Text
        style={{
          fontSize: FONT.xs,
          fontWeight: WEIGHT.medium,
          color: themeColor("text-secondary", tokens().textSecondary),
        }}
      >
        {tr("chat.media.videoUnavailable")}
      </Text>
      <Button
        tooltip={beatriceTooltip(props.filename)}
        onPress={() => {
          void Clipboard.writeText(props.filename).catch((err) =>
            reportSilentError("ChatVideoView.copyMissingName", err),
          );
        }}
        style={{ maxWidth: "100%", paddingHorizontal: SPACE["1"] }}
      >
        <Text
          style={{
            maxWidth: "100%",
            fontFamily: FONT_CODE,
            fontSize: FONT["11"],
            color: themeColor("text-tertiary", tokens().textTertiary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {props.filename}
        </Text>
      </Button>
    </View>
  );
}

export function ChatVideoView(props: {
  testID?: string;
  src: string;
  filename: string;
  poster?: string;
  variant?: ChatVideoVariant;
}) {
  const tokens = () => activeTheme().tokens;
  const errored = signal(false);

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    const items: Array<{ label: string; onSelect: () => void }> = [
      {
        label: tr("chat.media.copyVideo"),
        onSelect: () => {
          void Clipboard.writeText(props.src)
            .then(() => showToast({ title: tr("chat.media.videoCopied"), tone: "success" }))
            .catch((err) => {
              reportSilentError("ChatVideoView.copyVideo", err);
              showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
            });
        },
      },
    ];
    if (isHttpOrHttpsUrl(props.src)) {
      items.push({
        label: tr("chat.media.openInBrowser"),
        onSelect: () => {
          void openUrl(props.src).catch((err) =>
            reportSilentError("ChatVideoView.openInBrowser", err),
          );
        },
      });
    }
    void Menu.popup(items, e.pagePosition).catch((err) =>
      reportSilentError("ChatVideoView.contextMenu", err),
    );
  };

  return (
    <If
      when={!errored()}
      else={
        <VideoMissingPlaceholder
          testID={props.testID ? `${props.testID}-missing` : "chat-video-missing"}
          filename={props.filename}
        />
      }
    >
      <Button
        testID={props.testID ?? "chat-video-view"}
        tooltip={beatriceTooltip(props.filename)}
        onPress={() => openVideoLightbox(props.src, props.filename)}
        onContextMenu={handleContextMenu}
        hoverStyle={{ opacity: 0.9 }}
        style={{
          alignSelf: "flex-start",
          position: "relative",
          width: TOOL_OUTPUT_MEDIA_MAX_WIDTH,
          maxWidth: "100%",
          height: 270,
          maxHeight: TOOL_OUTPUT_MEDIA_MAX_HEIGHT,
          overflow: "hidden",
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("msg-tool-card-border", tokens().borderDefault),
          backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
        }}
      >
        <Video
          src={props.src}
          poster={props.poster}
          paused
          muted
          controls={false}
          onError={() => errored.set(true)}
          style={{ width: "100%", height: "100%" }}
        />

        {/* Upstream ChatVideoView.tsx:154-162: centered 56x56 circular play badge */}
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: RADIUS.full,
              backgroundColor: modalOverlayColor(),
              alignItems: "center",
              justifyContent: "center",
              boxShadow: themeShadow("menu"),
            }}
          >
            <Icon
              name="play"
              size={28}
              color={themeColor("accent-pure-cta-fg", tokens().accentFg)}
            />
          </View>
        </View>
      </Button>
    </If>
  );
}

// ---------------------------------------------------------------------------
// 4. VideoSitePreview (upstream VideoSitePreview.tsx)
// ---------------------------------------------------------------------------

/**
 * Click-to-load YouTube preview using NSH `<WebView>` gated strictly on `!hasOpenModal()`
 * and `WebView.available()` so native WebViews never paint over modals or crash headless hosts.
 */
export function VideoSitePreview(props: { testID?: string; src: string; title: string }) {
  const tokens = () => activeTheme().tokens;
  const active = signal(false);
  const webViewReady = signal(false);
  const video = () => youtubeVideo(props.src);

  effect(() => {
    let cancelled = false;
    if (typeof WebView?.available === "function") {
      void WebView.available()
        .then((ok) => {
          if (!cancelled) webViewReady.set(Boolean(ok));
        })
        .catch(() => {
          if (!cancelled) webViewReady.set(false);
        });
    }
    return () => {
      cancelled = true;
    };
  });

  const canMountWebView = () => active() && !hasOpenModal() && webViewReady();

  const surfaceHover = () =>
    compositeHexOver(
      themeColor("surface-elevated", tokens().surfaceCard),
      withHexAlpha(themeColor("text-primary", tokens().textPrimary), 0.06),
    );

  return (
    <If when={video()}>
      {(vid) => (
        <View
          testID={props.testID ?? "video-site-preview"}
          style={{ width: "100%", maxWidth: TOOL_OUTPUT_MEDIA_MAX_WIDTH, gap: SPACE["2"] }}
        >
          <If
            when={canMountWebView()}
            else={
              <Button
                testID="video-site-poster-btn"
                onPress={() => {
                  if (webViewReady()) {
                    active.set(true);
                  } else {
                    void openUrl(vid().watch).catch((err) =>
                      reportSilentError("VideoSitePreview.openFallback", err),
                    );
                  }
                }}
                hoverStyle={{ backgroundColor: surfaceHover() }}
                style={{
                  width: "100%",
                  borderRadius: RADIUS.xl,
                  borderWidth: 1,
                  borderColor: themeColor("msg-tool-card-border", tokens().borderDefault),
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
                  overflow: "hidden",
                  gap: SPACE["2"],
                }}
              >
                <View style={{ position: "relative", width: "100%", height: 220 }}>
                  <Image
                    src={vid().poster}
                    style={{ width: "100%", height: 220, objectFit: "cover" }}
                  />
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <View
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: RADIUS.full,
                        backgroundColor: modalOverlayColor(),
                        alignItems: "center",
                        justifyContent: "center",
                        boxShadow: themeShadow("menu"),
                      }}
                    >
                      <Icon
                        name="play"
                        size={26}
                        color={themeColor("accent-pure-cta-fg", tokens().accentFg)}
                      />
                    </View>
                  </View>
                </View>
                <View style={{ paddingHorizontal: SPACE["3"], paddingBottom: SPACE["2.5"] }}>
                  <Text
                    style={{
                      fontSize: FONT["13"],
                      fontWeight: WEIGHT.medium,
                      lineHeight: LINE_HEIGHT.sm,
                      color: themeColor("text-primary", tokens().textPrimary),
                    }}
                  >
                    {tr("richAnswer.playVideo")}
                  </Text>
                </View>
              </Button>
            }
          >
            <View
              testID="video-site-webview-host"
              style={{
                width: "100%",
                height: 270,
                borderRadius: RADIUS.xl,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: themeColor("msg-tool-card-border", tokens().borderDefault),
              }}
            >
              <WebView
                src={vid().embed}
                onError={() => active.set(false)}
                style={{ width: "100%", height: 270 }}
              />
            </View>
          </If>

          <Button
            testID="video-site-source-link"
            onPress={() => {
              void openUrl(vid().watch).catch((err) =>
                reportSilentError("VideoSitePreview.openWatch", err),
              );
            }}
            hoverStyle={{ opacity: 0.75 }}
            style={{ alignSelf: "flex-start" }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                color: themeColor("text-secondary", tokens().textSecondary),
                textDecorationLine: "underline",
              }}
            >
              {tr("richAnswer.openVideoSource")}
            </Text>
          </Button>
        </View>
      )}
    </If>
  );
}
