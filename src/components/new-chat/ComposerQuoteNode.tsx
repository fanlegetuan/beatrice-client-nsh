/**
 * ComposerQuoteNode — read-only inline atom used for selected-text quotes inside BeatriceComposer.
 * Renders the shared `QuoteChip` inline beside editable prose; selecting & pressing Backspace/Delete
 * removes it atomically.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/new-chat/ComposerQuoteNode.tsx`
 */
import { defineExtension, type RichExtension, type RichNodeViewProps } from "nsh/base";
import { QuoteChip } from "../chat/QuoteChip";
import {
  COMPOSER_QUOTE_NODE_TYPE,
  composerQuoteAttrsToChatQuote,
  parsePositiveLineAttr,
  type ComposerQuoteAttrs,
} from "./composerEditorNodesModel";

export function ComposerQuoteNodeView(props: { nodeProps: RichNodeViewProps }) {
  const quote = () => {
    const raw = (props.nodeProps.node.attrs ?? {}) as Record<string, unknown>;
    const attrs: ComposerQuoteAttrs = {
      text: typeof raw.text === "string" ? raw.text : "",
      sourcePath: typeof raw.sourcePath === "string" && raw.sourcePath ? raw.sourcePath : null,
      startLine: parsePositiveLineAttr(raw.startLine),
      endLine: parsePositiveLineAttr(raw.endLine),
    };
    return composerQuoteAttrsToChatQuote(attrs);
  };

  return (
    <QuoteChip
      testID="composer-quote-chip"
      quote={quote()}
      selected={props.nodeProps.selected}
    />
  );
}

/** Creates the NSH RichEditor extension for `composerQuote` inline atoms. */
export function createComposerQuoteExtension(): RichExtension {
  return defineExtension({
    name: COMPOSER_QUOTE_NODE_TYPE,
    node: {
      inline: true,
      group: "inline",
      atom: true,
      selectable: true,
      attrs: {
        text: { default: "" },
        sourcePath: { default: null },
        startLine: { default: null },
        endLine: { default: null },
      },
      // Upstream `ComposerQuoteNode.tsx:50-97`: support span & legacy div quote markup on paste.
      parseDOM: [
        {
          tag: "span[data-composer-quote]",
          getAttrs: {
            text: "data-quote-text",
            sourcePath: "data-source-path",
            startLine: "data-start-line",
            endLine: "data-end-line",
          },
        },
        {
          tag: "div[data-composer-quote]",
          getAttrs: {
            text: "data-quote-text",
            sourcePath: "data-source-path",
            startLine: "data-start-line",
            endLine: "data-end-line",
          },
        },
      ],
      toDOM: [
        "span",
        {
          "data-composer-quote": "",
          "data-quote-text": { attr: "text" },
          "data-source-path": { attr: "sourcePath" },
          "data-start-line": { attr: "startLine" },
          "data-end-line": { attr: "endLine" },
        },
      ],
    },
    addNodeView: () => (nodeProps) => <ComposerQuoteNodeView nodeProps={nodeProps} />,
  });
}
