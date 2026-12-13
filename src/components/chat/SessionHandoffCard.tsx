/**
 * SessionHandoffCard — 1:1 port of upstream `components/chat/SessionHandoffCard.tsx`.
 *
 * Clickable session handoff card displaying:
 * - 36x36 circular `CornerDownRight` icon badge (inverts on hover)
 * - Session title + `NEW` / `RESUMED` (solid `send-btn-bg`/`send-btn-icon`) or
 *   `ALREADY ACTIVE` (outlined `cmd-palette-bg`/`send-btn-bg`) wake badge
 * - Relative `lastActive` timestamp with `History` icon (or italic `neverActive`) + `·` +
 *   mono `shortSessionId`
 * - Right `ArrowUpRight` navigation affordance when interactive
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { FONT, FONT_CODE, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import {
  classifyHandoffLastActive,
  shortSessionId,
  type SessionHandoffCardData,
} from "./chatCardsModel";

export interface SessionHandoffCardProps {
  handoff: SessionHandoffCardData;
  interactive?: boolean;
  onNavigate?: (sessionId: string) => void;
  testID?: string;
}

export function SessionHandoffCard(props: SessionHandoffCardProps) {
  const tokens = () => activeTheme().tokens;
  const hovered = signal(false);

  const isInteractive = () => props.interactive !== false && Boolean(props.onNavigate);
  const displayTitle = () =>
    props.handoff.title?.trim() || tr("ccAgent.handoff.card.unnamedSession");
  const solidBadge = () =>
    props.handoff.wake === "created" || props.handoff.wake === "resumed";
  const badgeLabel = () => {
    if (props.handoff.wake === "created") return tr("ccAgent.handoff.card.wake.created");
    if (props.handoff.wake === "resumed") return tr("ccAgent.handoff.card.wake.resumed");
    return tr("ccAgent.handoff.card.wake.alreadyActive");
  };

  const lastActiveText = () => {
    const raw = props.handoff.lastActive;
    if (!raw) return null;
    const classified = classifyHandoffLastActive(raw);
    if ("count" in classified) {
      return trVars(`ccAgent.handoff.card.lastActive.${classified.key}`, {
        count: classified.count,
      });
    }
    return tr(`ccAgent.handoff.card.lastActive.${classified.key}`);
  };

  const cardBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const cardBorder = () =>
    hovered() && isInteractive()
      ? themeColor("msg-assistant-text", tokens().textPrimary)
      : themeColor("msg-tool-card-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const contentArea = () => themeColor("content-area", tokens().surface);
  const fg = () => themeColor("text-primary", tokens().textPrimary);
  const bg = () => themeColor("background", tokens().surface);
  const sendBg = () => themeColor("send-btn-bg", tokens().accentBg);
  const sendIcon = () => themeColor("send-btn-icon", tokens().accentFg);
  const paletteBg = () => themeColor("cmd-palette-bg", tokens().surfaceElevated);
  const descColor = () => themeColor("settings-section-desc", tokens().textSecondary);
  const metaColor = () => themeColor("cmd-palette-item-meta", tokens().textTertiary);

  const renderCardInner = () => (
    <View
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["3.5"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: cardBorder(),
        backgroundColor: cardBg(),
        padding: SPACE["4"],
      }}
    >
      <View
        style={{
          width: SPACE["9"],
          height: SPACE["9"],
          borderRadius: RADIUS.full,
          backgroundColor: hovered() && isInteractive() ? fg() : contentArea(),
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon
          name="corner-down-right"
          size={18}
          strokeWidth={2}
          color={hovered() && isInteractive() ? bg() : fg()}
        />
      </View>

      <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], minWidth: 0 }}>
          <Text
            style={{
              flexShrink: 1,
              minWidth: 0,
              fontSize: FONT.sm,
              fontWeight: WEIGHT.semibold,
              lineHeight: LINE_HEIGHT.sm,
              color: cardText(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {displayTitle()}
          </Text>
          <View
            style={{
              flexShrink: 0,
              borderRadius: RADIUS.full,
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["0.5"],
              backgroundColor: solidBadge() ? sendBg() : paletteBg(),
              borderWidth: solidBadge() ? 0 : 1,
              borderColor: sendBg(),
            }}
          >
            <Text
              style={{
                fontSize: FONT["10"],
                fontWeight: WEIGHT.medium,
                lineHeight: LINE_HEIGHT.xs,
                color: solidBadge() ? sendIcon() : sendBg(),
              }}
            >
              {badgeLabel()}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], minWidth: 0 }}>
          <If
            when={Boolean(lastActiveText())}
            else={
              <Text
                style={{
                  flexShrink: 1,
                  minWidth: 0,
                  fontSize: FONT.xs,
                  lineHeight: LINE_HEIGHT.xs,
                  fontStyle: "italic",
                  color: metaColor(),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr("ccAgent.handoff.card.neverActive")}
              </Text>
            }
          >
            <Icon name="history" size={12} strokeWidth={2} color={descColor()} />
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                fontSize: FONT.xs,
                lineHeight: LINE_HEIGHT.xs,
                color: descColor(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {lastActiveText()!}
            </Text>
          </If>
          <Text style={{ fontSize: FONT.xs, lineHeight: LINE_HEIGHT.xs, color: metaColor(), flexShrink: 0 }}>
            ·
          </Text>
          <Text
            style={{
              fontFamily: FONT_CODE,
              fontSize: FONT["11"],
              lineHeight: LINE_HEIGHT.xs,
              color: metaColor(),
              flexShrink: 0,
            }}
          >
            {shortSessionId(props.handoff.sessionId)}
          </Text>
        </View>
      </View>

      <If when={isInteractive()}>
        <View
          style={{
            width: SPACE["6"],
            height: SPACE["6"],
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Icon
            name="arrow-up-right"
            size={16}
            strokeWidth={2}
            color={hovered() ? fg() : descColor()}
          />
        </View>
      </If>
    </View>
  );

  return (
    <View style={{ marginVertical: SPACE["2"], width: "100%" }}>
      <If
        when={isInteractive()}
        else={
          <View testID={props.testID ?? `solo-handoff-card-${props.handoff.sessionId}`}>
            {renderCardInner()}
          </View>
        }
      >
        <Button
          testID={props.testID ?? `solo-handoff-card-${props.handoff.sessionId}`}
          onMouseEnter={() => hovered.set(true)}
          onMouseLeave={() => hovered.set(false)}
          onPress={() => props.onNavigate?.(props.handoff.sessionId)}
          style={{ width: "100%" }}
        >
          {renderCardInner()}
        </Button>
      </If>
    </View>
  );
}
