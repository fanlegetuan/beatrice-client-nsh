/**
 * QuoteChip — compact single-line quote capsule shared by composer and sent user messages.
 * Shows collapsed summary in the pill and expands full quote + optional source path in tooltip.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/QuoteChip.tsx
 *   - client/apps/desktop/src/renderer/components/chat/UserMessage.tsx:1624 (`max-w-[min(240px,55vw)]`)
 */
import { Scroll, Text, View } from "nsh";
import { Tooltip } from "nsh/base";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { InlineReferenceChip } from "./InlineReferenceChip";
import { quoteSourceDisplayLabel, type ChatQuote } from "./chatQuotesModel";

export interface QuoteChipProps {
  quote: ChatQuote;
  selected?: boolean;
  testID?: string;
}

export function QuoteChip(props: QuoteChipProps) {
  const tokens = () => activeTheme().tokens;
  const compactText = () => props.quote.text.replace(/\s+/g, " ").trim();
  const sourceLabel = () => quoteSourceDisplayLabel(props.quote);

  const tooltip = () => (
    <Tooltip
      delay={300}
      offset={6}
      placement="top"
      style={{
        maxWidth: 320,
        maxHeight: 256,
        overflow: "hidden",
        paddingHorizontal: SPACE["2.5"],
        paddingVertical: SPACE["2"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
        gap: SPACE["1"],
      }}
    >
      <Scroll style={{ maxHeight: 212 }}>
        <Text
          style={{
            fontSize: FONT.xs,
            lineHeight: 18,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {`“${props.quote.text}”`}
        </Text>
      </Scroll>
      <If when={sourceLabel() ?? null}>
        {(src) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], minWidth: 0 }}>
            <Icon
              name="file-text"
              size={12}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
            <Text
              style={{
                minWidth: 0,
                flexShrink: 1,
                fontSize: FONT["11"],
                color: themeColor("text-tertiary", tokens().textTertiary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {src()}
            </Text>
          </View>
        )}
      </If>
    </Tooltip>
  );

  return (
    <InlineReferenceChip
      testID={props.testID ?? "chat-quote-chip"}
      label={compactText()}
      icon={
        <Icon
          name="message-square-quote"
          size={14}
          color={themeColor("text-primary", tokens().textPrimary)}
        />
      }
      tooltip={tooltip()}
      selected={props.selected}
      maxWidth={240}
      accessibilityLabel={props.quote.text}
    />
  );
}
