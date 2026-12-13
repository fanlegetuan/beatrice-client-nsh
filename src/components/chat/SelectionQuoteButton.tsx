/**
 * SelectionQuoteButton — floating action pill shown near selected chat text with
 * "Add to current task" and "Ask in side chat".
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/SelectionQuoteButton.tsx
 *
 * Intentional NSH deviations:
 *   1. Upstream inspects `window.getSelection()` on document `mouseup` and portals to `document.body`.
 *      NSH `TextView` emits `onSelectionChange({ text, bounds, pageBounds, dragging })`; the parent
 *      stream passes the settled non-empty selection anchor here, rendered as an absolute overlay
 *      clamped inside the stream viewport (`zIndex: 60`) and cleared on scroll / session change / click.
 *   2. Upstream uses Lucide `MessagesSquare` for the side-chat button; `nsh-icon-lucide` bundles
 *      `MessageSquare` (`message-square`), used here at the exact 14px (`h-3.5 w-3.5`) size.
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { compositeHexOver, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import {
  computeSelectionQuotePosition,
  normalizeSelectionQuoteText,
  type ChatQuote,
  type SelectionRect,
} from "./chatQuotesModel";

export interface SelectionQuoteAnchor {
  rawText: string;
  rect: SelectionRect | null;
  sourcePath?: string;
  startLine?: number;
  endLine?: number;
}

export interface SelectionQuoteButtonProps {
  anchor: () => SelectionQuoteAnchor | null;
  viewportWidth: () => number;
  viewportHeight: () => number;
  /** True in Team conversation context ("Add to current chat"); false in Solo ("Add to current task"). */
  isConversation?: boolean;
  onAddToChat: (quote: ChatQuote) => void;
  onAskInSideChat?: (quote: ChatQuote) => void;
  onDismiss: () => void;
}

export function SelectionQuoteButton(props: SelectionQuoteButtonProps) {
  const tokens = () => activeTheme().tokens;
  const barBg = () => themeColor("surface-elevated", tokens().surfaceElevated);
  const hoverBg = () =>
    compositeHexOver(barBg(), themeColor("surface-hover", tokens().surfaceHover));
  const fg = () => themeColor("text-primary", tokens().textPrimary);

  function buildQuote(a: SelectionQuoteAnchor): ChatQuote | null {
    const text = normalizeSelectionQuoteText(a.rawText);
    if (!text) return null;
    if (a.sourcePath) {
      return {
        text,
        sourcePath: a.sourcePath,
        ...(a.startLine !== undefined ? { startLine: a.startLine } : {}),
        ...(a.endLine !== undefined ? { endLine: a.endLine } : {}),
      };
    }
    return { text };
  }

  return (
    <If when={props.anchor()}>
      {(active) => {
        const estimatedWidth = () => (props.onAskInSideChat ? 290 : 160);
        const pos = () =>
          computeSelectionQuotePosition(
            active().rect,
            { width: props.viewportWidth(), height: props.viewportHeight() },
            estimatedWidth(),
          );
        const btnStyle = () => ({
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: SPACE["1.5"],
          borderRadius: RADIUS.full,
          paddingHorizontal: SPACE["2.5"],
          paddingVertical: SPACE["1"],
        });

        return (
          <View
            testID="selection-quote-toolbar"
            style={{
              position: "absolute",
              zIndex: 60,
              left: pos().left,
              top: pos().top,
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["0.5"],
              padding: SPACE["0.5"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: barBg(),
              boxShadow: themeShadow("menu"),
            }}
          >
            <Button
              testID="selection-quote-add-btn"
              onPress={() => {
                const quote = buildQuote(active());
                if (quote) props.onAddToChat(quote);
                props.onDismiss();
              }}
              hoverStyle={{ backgroundColor: hoverBg() }}
              activeStyle={{ opacity: 0.9 }}
              focusVisibleStyle={{ borderWidth: 1, borderColor: themeColor("focus-ring", tokens().accentBg) }}
              style={btnStyle()}
            >
              <Icon name="message-square-plus" size={14} color={fg()} />
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.normal, color: fg(), numberOfLines: 1 }}>
                {tr(props.isConversation ? "chat.quote.addToConversation" : "chat.quote.addToChat")}
              </Text>
            </Button>

            <If when={Boolean(props.onAskInSideChat)}>
              <Button
                testID="selection-quote-sidechat-btn"
                onPress={() => {
                  const quote = buildQuote(active());
                  if (quote) props.onAskInSideChat?.(quote);
                  props.onDismiss();
                }}
                hoverStyle={{ backgroundColor: hoverBg() }}
                activeStyle={{ opacity: 0.9 }}
                focusVisibleStyle={{ borderWidth: 1, borderColor: themeColor("focus-ring", tokens().accentBg) }}
                style={btnStyle()}
              >
                <Icon name="message-square" size={14} color={fg()} />
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.normal, color: fg(), numberOfLines: 1 }}>
                  {tr("chat.quote.askInSideChat")}
                </Text>
              </Button>
            </If>
          </View>
        );
      }}
    </If>
  );
}
