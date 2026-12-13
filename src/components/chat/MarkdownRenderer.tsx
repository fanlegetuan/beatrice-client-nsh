/**
 * MarkdownRenderer — shared Markdown surface for Solo chat, Team chat, Issues, and previews.
 *
 * Wraps `nsh/base` `TextView` with upstream DS-8 typography & theme tokens:
 *   - Headings (h1 20px/1.4, h2 18px/1.556, h3 16px/1.5, weight 500; optional md-hN-fg)
 *   - Strong (weight 700, optional md-strong-fg)
 *   - Inline code (`msg-md-inline-code-bg`, 6px radius, monospace)
 *   - Code blocks (`msg-code-block-bg` + `msg-code-block-border`, 12px radius, copy button)
 *   - Blockquotes (2px left rail `msg-blockquote-border`, `msg-blockquote-text`, non-italic for CJK)
 *   - Horizontal rules (`msg-hr-border`)
 *   - GFM tables (`msg-table-border` + `msg-table-header-bg`) with `MarkdownTableExpandAction`
 *   - Fenced ```diff blocks → `MarkdownDiffBlock`
 *   - Fenced ```mermaid blocks → `MarkdownMermaidBlock` (auto-repair + streaming fence guard)
 *   - Streaming temporary Markdown repair (`repairStreamingMarkdown`) gated on `isStreamFadeActive`
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/MarkdownRenderer.tsx
 *   - client/apps/desktop/src/renderer/components/chat/StreamingMarkdownChunk.tsx
 *   - client/apps/desktop/src/renderer/components/chat/StreamFadeSpan.tsx
 *
 * Intentional NSH deviation (StreamingMarkdownChunk / StreamFadeSpan):
 *   Upstream splits markdown into chunks and runs per-word CSS keyframe opacity fades on DOM spans.
 *   NSH `TextView` owns incremental block diffing natively in Rust and does not expose per-word
 *   inline CSS keyframe animations; instead, when `isStreamFadeActive(reduceMotion())` is true
 *   during streaming, we run upstream `repairStreamingMarkdown` to prevent token-boundary flips
 *   and render a subtle inline `streamingCaret` dot following the tail of the stream.
 */
import { View, computed, reduceMotion } from "nsh";
import {
  TextView,
  type MarkdownExtension,
  type TextViewCustomNode,
  type TextViewImage,
  type TextViewLinkPressEvent,
  type TextViewSelectionEvent,
  type TextViewStyles,
} from "nsh/base";
import { streamFadeEnabled } from "../../state/m3Store";
import { FONT, FONT_CODE, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { MarkdownDiffBlock } from "./MarkdownDiffBlock";
import { MarkdownMermaidBlock } from "./MarkdownMermaidBlock";
import { MarkdownTableExpandAction } from "./MarkdownTableModal";
import { findUnterminatedFenceBody, repairStreamingMarkdown } from "./mermaidAutofixModel";

const MARKDOWN_EXTENSIONS: MarkdownExtension[] = [
  { name: "mermaid", language: "mermaid" },
  { name: "diff", language: "diff" },
];

export interface MarkdownRendererProps {
  content: string;
  testID?: string;
  isStreaming?: boolean;
  selectable?: boolean;
  onLinkPress?: (event: TextViewLinkPressEvent) => void;
  onImagePress?: (event: { image: TextViewImage }) => void;
  onSelectionChange?: (event: TextViewSelectionEvent) => void;
}

/** Pure helper combining user stream-fade preference with system reduced-motion setting. */
export function isStreamFadeActive(prefEnabled: boolean, systemReducedMotion: boolean): boolean {
  return prefEnabled && !systemReducedMotion;
}

export function MarkdownRenderer(props: MarkdownRendererProps) {
  const tokens = () => activeTheme().tokens;
  const streaming = () => Boolean(props.isStreaming);
  const fadeActive = () => streaming() && isStreamFadeActive(streamFadeEnabled(), reduceMotion());

  // Apply upstream streaming syntax repair only while actively streaming with stream-fade enabled;
  // settled messages always render raw persisted Markdown verbatim.
  const renderedMarkdown = computed(() =>
    fadeActive() ? repairStreamingMarkdown(props.content) : props.content,
  );

  // Detect trailing unclosed code fence on raw content (before repair closes it) so streaming
  // Mermaid blocks stay in quiet source placeholder mode until their closing fence arrives.
  const unterminatedFenceBody = computed(() =>
    streaming() ? findUnterminatedFenceBody(props.content) : null,
  );

  const textViewStyles = (): TextViewStyles => {
    const baseText = themeColor("msg-assistant-text", tokens().textPrimary);
    const extraColors = activeTheme().colors as Record<string, string | undefined>;
    const optColor = (key: string): string => extraColors[key] || baseText;
    const codeBg = themeColor("msg-code-block-bg", tokens().surfaceCard);
    const codeBorder = themeColor("msg-code-block-border", tokens().borderDefault);
    const inlineCodeBg = themeColor("msg-md-inline-code-bg", tokens().surfaceElevated);
    const quoteBorder = themeColor("msg-blockquote-border", tokens().borderDefault);
    const quoteText = themeColor("msg-blockquote-text", tokens().textSecondary);
    const hrBorder = themeColor("msg-hr-border", tokens().borderSubtle);
    const tableBorder = themeColor("msg-table-border", tokens().borderSubtle);
    const tableHeaderBg = themeColor("msg-table-header-bg", tokens().surfaceElevated);

    return {
      // Upstream chatChrome.ts CHAT_BODY_CLASS = 'text-15 font-normal leading-[1.6]' (15px / 24px).
      root: {
        color: baseText,
        fontSize: FONT["15"],
        lineHeight: 24,
      },
      paragraph: {
        marginVertical: SPACE["1.5"],
        color: baseText,
      },
      heading1: {
        marginVertical: SPACE["3"],
        fontSize: FONT["20"],
        lineHeight: 28,
        fontWeight: WEIGHT.medium,
        color: optColor("md-h1-fg"),
      },
      heading2: {
        marginVertical: SPACE["3"],
        fontSize: FONT.lg,
        lineHeight: 28,
        fontWeight: WEIGHT.medium,
        color: optColor("md-h2-fg"),
      },
      heading3: {
        marginVertical: SPACE["2"],
        fontSize: FONT.base,
        lineHeight: 24,
        fontWeight: WEIGHT.medium,
        color: optColor("md-h3-fg"),
      },
      heading4: {
        color: optColor("md-h4-fg"),
      },
      heading5: {
        color: optColor("md-h5-fg"),
      },
      heading6: {
        color: optColor("md-h6-fg"),
      },
      strong: {
        fontWeight: "700",
        color: optColor("md-strong-fg"),
      },
      // Upstream MarkdownRenderer.tsx:361 INLINE_CODE_CLASS: text-14 rounded-[6px].
      code: {
        fontFamily: FONT_CODE,
        fontSize: FONT.sm,
        borderRadius: RADIUS.md,
        paddingHorizontal: SPACE["1.5"],
        paddingVertical: SPACE["0.5"],
        backgroundColor: inlineCodeBg,
      },
      codeBlock: {
        marginVertical: SPACE["3"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: codeBorder,
        backgroundColor: codeBg,
      },
      // Upstream tokens.css:6 --app-code-font-size: 14px, leading-[1.5] = 21px.
      codeBlockCode: {
        fontFamily: FONT_CODE,
        fontSize: FONT.sm,
        lineHeight: 21,
      },
      blockquote: {
        marginVertical: SPACE["2"],
        borderLeftWidth: 2,
        borderLeftColor: quoteBorder,
        paddingLeft: SPACE["4"],
        color: quoteText,
      },
      rule: {
        marginVertical: SPACE["4"],
        borderTopColor: hrBorder,
      },
      // Upstream DESIGN.md: clickable links use body text color + persistent underline.
      link: {
        color: baseText,
        textDecorationLine: "underline",
      },
      table: {
        marginVertical: SPACE["3"],
      },
      tableGrid: {
        borderColor: tableBorder,
      },
      tableHead: {
        backgroundColor: tableHeaderBg,
      },
      tableHeaderCell: {
        borderColor: tableBorder,
        backgroundColor: tableHeaderBg,
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["2"],
        fontSize: FONT.sm,
        fontWeight: WEIGHT.medium,
        color: baseText,
      },
      tableCell: {
        borderColor: tableBorder,
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["2"],
        fontSize: FONT.sm,
        color: baseText,
      },
    };
  };

  function renderCustomNode(node: TextViewCustomNode) {
    if (node.name === "diff") {
      return <MarkdownDiffBlock raw={node.text ?? ""} streaming={streaming()} />;
    }
    if (node.name === "mermaid") {
      return (
        <MarkdownMermaidBlock
          raw={node.text ?? ""}
          streaming={streaming()}
          unterminatedSource={unterminatedFenceBody()}
        />
      );
    }
    return <View />;
  }

  return (
    <TextView
      testID={props.testID}
      markdown={renderedMarkdown()}
      options={{ streaming: streaming(), math: true, alerts: true }}
      extensions={MARKDOWN_EXTENSIONS}
      styles={textViewStyles()}
      renderCustom={renderCustomNode}
      renderTableActions={(table) => <MarkdownTableExpandAction table={table} />}
      selectable={props.selectable ?? true}
      codeBlockScrollbar
      tableScrollbar
      codeBlockActions={[{ id: "copy" }]}
      streamingCaret={
        fadeActive() ? (
          <View
            testID="markdown-streaming-caret"
            style={{
              width: 6,
              height: 14,
              borderRadius: RADIUS.sm,
              backgroundColor: themeColor("msg-tool-text", tokens().textSecondary),
              marginLeft: SPACE["1"],
            }}
          />
        ) : undefined
      }
      links={props.onLinkPress ? "report" : "open"}
      onLinkPress={props.onLinkPress}
      onImagePress={props.onImagePress}
      onSelectionChange={props.onSelectionChange}
      style={{ width: "100%", minWidth: 0 }}
    />
  );
}
