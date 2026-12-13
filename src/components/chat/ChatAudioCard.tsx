/**
 * ChatAudioCard — 1:1 port of upstream `components/chat/ChatAudioCard.tsx` using NSH
 * `AudioPlayer`, `Slider` scrubber, and global `registerMediaPlayback` mutual-exclusion bus.
 *
 * Tailwind -> token mapping:
 * - Card: `max-w-[640px] w-full flex-row items-center gap-4 rounded-xl p-4 border
 *   border-[var(--msg-tool-card-border)] bg-[var(--msg-tool-card-bg)]`
 * - Cover: `96x96 rounded-[8px]` (fallback muted chip surface + 32px `Music` icon)
 * - Title: `text-15 font-semibold text-[var(--msg-tool-card-text)] truncate`
 * - Tags: `text-12 leading-[1.45] line-clamp-2 text-[var(--msg-tool-card-chevron)]`
 * - Copy description button: `h-7 w-7 rounded-full`, `Copy` 16px
 * - Player row: `32x32` circular Play/Pause button + `11px` current time + `<Slider>` + `11px` duration
 */
import { AudioPlayer, Clipboard, Image, Text, View, effect, openUrl, signal } from "nsh";
import { Button, Slider, type SliderValue } from "nsh/base";
import { Menu } from "nsh/desktop";
import { tr } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { registerMediaPlayback } from "../../state/lightboxStore";
import { compositeHexOver, withHexAlpha } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import {
  AUDIO_CARD_MAX_WIDTH,
  AUDIO_COVER_SIZE,
  formatAudioDuration,
  isHttpOrHttpsUrl,
  type ToolAudioTrack,
} from "./chatMediaModel";

export function ChatAudioCard(props: { testID?: string; track: ToolAudioTrack }) {
  const tokens = () => activeTheme().tokens;
  const coverFailed = signal(false);
  const playing = signal(false);
  const currentTime = signal(0);
  const duration = signal(
    props.track.durationSeconds && props.track.durationSeconds > 0
      ? props.track.durationSeconds
      : 0,
  );
  const unavailable = signal(false);

  let player: AudioPlayer | null = null;
  let unsubs: Array<() => void> = [];

  const stopPlayer = () => {
    if (player) {
      try {
        player.pause();
      } catch {
        // Ignore disposed host player
      }
    }
    playing.set(false);
  };

  const busHandle = registerMediaPlayback(stopPlayer);

  const disposePlayer = () => {
    for (const off of unsubs) {
      try {
        off();
      } catch {
        // Ignore
      }
    }
    unsubs = [];
    if (player) {
      try {
        player.dispose();
      } catch {
        // Ignore
      }
      player = null;
    }
  };

  effect(() => () => {
    busHandle.dispose();
    disposePlayer();
  });

  const ensurePlayer = (): AudioPlayer | null => {
    if (player) return player;
    if (!props.track.audioUrl) return null;
    try {
      const next = new AudioPlayer(props.track.audioUrl);
      unsubs = [
        next.on("load", (ev) => {
          if (Number.isFinite(ev.duration) && ev.duration > 0) {
            duration.set(ev.duration);
          }
        }),
        next.on("progress", (ev) => {
          if (Number.isFinite(ev.currentTime)) currentTime.set(ev.currentTime);
          if (Number.isFinite(ev.duration) && ev.duration > 0) duration.set(ev.duration);
        }),
        next.on("end", () => {
          playing.set(false);
          currentTime.set(0);
        }),
        next.on("error", () => {
          playing.set(false);
          unavailable.set(true);
          showToast({ title: tr("chat.media.audioUnavailable"), tone: "warning" });
        }),
      ];
      player = next;
      return next;
    } catch (err) {
      reportSilentError("ChatAudioCard.createPlayer", err);
      unavailable.set(true);
      showToast({ title: tr("chat.media.audioUnavailable"), tone: "warning" });
      return null;
    }
  };

  const handleTogglePlay = () => {
    if (playing()) {
      stopPlayer();
      return;
    }
    const p = ensurePlayer();
    if (!p) return;
    busHandle.notifyStarted();
    playing.set(true);
    void p.play().catch((err) => {
      playing.set(false);
      reportSilentError("ChatAudioCard.play", err);
    });
  };

  const handleSeek = (val: SliderValue) => {
    const sec = Array.isArray(val) ? val[0] : val;
    if (!Number.isFinite(sec) || sec < 0) return;
    currentTime.set(sec);
    const p = player;
    if (p) {
      try {
        p.seek(sec);
      } catch (err) {
        reportSilentError("ChatAudioCard.seek", err);
      }
    }
  };

  const handleCopyDescription = () => {
    const text = props.track.tags?.trim();
    if (!text) return;
    void Clipboard.writeText(text)
      .then(() => showToast({ title: tr("chat.media.audioDescriptionCopied"), tone: "success" }))
      .catch((err) => {
        reportSilentError("ChatAudioCard.copyDescription", err);
        showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
      });
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    const items: Array<{ label: string; onSelect: () => void }> = [];
    if (props.track.tags?.trim()) {
      items.push({ label: tr("chat.media.audioCopyDescription"), onSelect: handleCopyDescription });
    }
    if (isHttpOrHttpsUrl(props.track.audioUrl)) {
      items.push({
        label: tr("chat.media.openInBrowser"),
        onSelect: () => {
          void openUrl(props.track.audioUrl).catch((err) =>
            reportSilentError("ChatAudioCard.openInBrowser", err),
          );
        },
      });
    }
    if (items.length === 0) return;
    void Menu.popup(items, e.pagePosition).catch((err) =>
      reportSilentError("ChatAudioCard.contextMenu", err),
    );
  };

  const cardBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const cardMuted = () => themeColor("msg-tool-card-chevron", tokens().textSecondary);
  const inlineBg = () => themeColor("msg-code-inline-bg", tokens().surfaceHover);
  const surfaceChip = () => themeColor("surface-chip", tokens().surfaceChip);
  // Upstream chatChrome.ts:31-32: inverted msg-tool-card-text/bg with 90% hover and 80% pressed mix.
  const playBtnBg = () => cardText();
  const playBtnHover = () => compositeHexOver(cardBg(), withHexAlpha(cardText(), 0.9));
  const playBtnPressed = () => compositeHexOver(cardBg(), withHexAlpha(cardText(), 0.8));

  const title = () => props.track.title?.trim() || tr("chat.media.audioUntitled");
  const maxSeconds = () => (duration() > 0 ? duration() : 1);

  return (
    <View
      testID={props.testID ?? "chat-audio-card"}
      onContextMenu={handleContextMenu}
      style={{
        width: "100%",
        maxWidth: AUDIO_CARD_MAX_WIDTH,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["4"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: cardBorder(),
        backgroundColor: cardBg(),
        padding: SPACE["4"],
      }}
    >
      {/* 96x96 Cover thumbnail or muted Music placeholder */}
      <View
        style={{
          width: AUDIO_COVER_SIZE,
          height: AUDIO_COVER_SIZE,
          borderRadius: RADIUS.lg,
          overflow: "hidden",
          flexShrink: 0,
          backgroundColor: surfaceChip(),
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <If
          when={Boolean(props.track.coverUrl) && !coverFailed()}
          else={<Icon name="music" size={32} color={cardMuted()} />}
        >
          <Image
            src={props.track.coverUrl ?? ""}
            onError={() => coverFailed.set(true)}
            style={{ width: AUDIO_COVER_SIZE, height: AUDIO_COVER_SIZE, objectFit: "cover" }}
          />
        </If>
      </View>

      {/* Body */}
      <View style={{ flex: 1, minWidth: 0, gap: SPACE["2"] }}>
        {/* Top row: title + copy description */}
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE["3"] }}>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["15"],
              fontWeight: WEIGHT.semibold,
              color: cardText(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {title()}
          </Text>
          <If when={Boolean(props.track.tags?.trim())}>
            <Button
              testID="chat-audio-copy-desc-btn"
              tooltip={beatriceTooltip(tr("chat.media.audioCopyDescription"))}
              onPress={handleCopyDescription}
              hoverStyle={{ backgroundColor: inlineBg() }}
              style={{
                width: SPACE["7"],
                height: SPACE["7"],
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Icon name="copy" size={16} color={cardMuted()} />
            </Button>
          </If>
        </View>

        {/* 2-line clamped tags */}
        <If when={Boolean(props.track.tags?.trim())}>
          <Text
            style={{
              fontSize: FONT.xs,
              lineHeight: 17,
              color: cardMuted(),
              numberOfLines: 2,
              textOverflow: "ellipsis",
            }}
          >
            {props.track.tags ?? ""}
          </Text>
        </If>

        {/* Player row: 32px circular play/pause + timestamps + Slider */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"] }}>
          <Button
            testID="chat-audio-play-btn"
            disabled={unavailable()}
            tooltip={beatriceTooltip(
              playing() ? tr("chat.media.audioPause") : tr("chat.media.audioPlay"),
            )}
            onPress={handleTogglePlay}
            hoverStyle={{ backgroundColor: playBtnHover() }}
            activeStyle={{ backgroundColor: playBtnPressed() }}
            style={{
              width: SPACE["7"],
              height: SPACE["7"],
              borderRadius: RADIUS.full,
              backgroundColor: playBtnBg(),
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              opacity: unavailable() ? 0.5 : 1,
            }}
          >
            <Icon name={playing() ? "pause" : "play"} size={13} color={cardBg()} />
          </Button>

          <Text
            testID="chat-audio-current-time"
            style={{
              fontSize: FONT["11"],
              fontWeight: WEIGHT.medium,
              color: cardMuted(),
              flexShrink: 0,
            }}
          >
            {formatAudioDuration(currentTime())}
          </Text>

          <View style={{ flex: 1, minWidth: 60 }}>
            <Slider
              accessibilityLabel={tr("chat.media.audioProgress")}
              min={0}
              max={maxSeconds()}
              step={0.5}
              value={Math.min(maxSeconds(), currentTime())}
              disabled={unavailable() || duration() <= 0}
              onChange={({ value }) => handleSeek(value)}
              trackStyle={{ height: 20, justifyContent: "center" }}
              indicatorStyle={{
                height: 4,
                borderRadius: RADIUS.full,
                backgroundColor: inlineBg(),
              }}
              rangeStyle={{
                borderRadius: RADIUS.full,
                backgroundColor: cardText(),
              }}
              thumbStyle={{
                width: 10,
                height: 10,
                borderRadius: RADIUS.full,
                backgroundColor: cardText(),
              }}
            />
          </View>

          <Text
            testID="chat-audio-duration"
            style={{
              fontSize: FONT["11"],
              fontWeight: WEIGHT.medium,
              color: cardMuted(),
              flexShrink: 0,
            }}
          >
            {formatAudioDuration(duration())}
          </Text>
        </View>
      </View>
    </View>
  );
}
