/**
 * PastedTextChipNode — atomic inline long-paste chip for the composer.
 * Full text stays in node attrs and is inlined unchanged when the message is sent;
 * clicking opens `ToolPayloadLightbox` in editable text mode.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/new-chat/PastedTextChipNode.tsx`
 */
import { Scroll, Text } from "nsh";
import {
  Tooltip,
  defineExtension,
  type RichEditorSession,
  type RichExtension,
  type RichNodeViewProps,
} from "nsh/base";
import { tr, trVars } from "../../i18n";
import { openToolPayloadLightbox } from "../../state/lightboxStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, FONT_CODE, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { InlineReferenceChip } from "../chat/InlineReferenceChip";
import {
  LONG_PASTE_MAX_CHARS,
  PASTED_TEXT_CHIP_NODE_TYPE,
  buildPlainTextInlineNodes,
  countPasteLines,
  type PastedTextChipAttrs,
} from "./composerEditorNodesModel";

/**
 * Replaces one specific `pastedTextChip` at `nodePos` with ordinary inline text + `hardBreak`
 * nodes via an atomic replace transaction, leaving identical sibling chips untouched
 * (upstream `PastedTextChipNode.tsx:46-77`).
 */
export function replacePastedTextChipAtPos(
  editor: RichEditorSession,
  nodePos: number,
  expectedText: string,
  nextText: string,
): boolean {
  if (!Number.isInteger(nodePos) || nodePos < 0) return false;
  let current: ReturnType<RichEditorSession["nodeAt"]> = null;
  try {
    current = editor.nodeAt(nodePos);
  } catch {
    return false;
  }
  if (
    !current ||
    current.type !== PASTED_TEXT_CHIP_NODE_TYPE ||
    String(current.attrs?.text ?? "") !== expectedText
  ) {
    return false;
  }
  editor.dispatch({
    steps: [
      {
        stepType: "replace",
        from: nodePos,
        to: nodePos + 1,
        slice: { content: buildPlainTextInlineNodes(nextText) },
      },
    ],
  });
  return true;
}

/**
 * Updates or deletes one specific `pastedTextChip` at `nodePos` without touching siblings
 * (upstream `PastedTextChipNode.tsx:21-43`).
 */
export function applyPastedTextChipEditAtPos(
  editor: RichEditorSession,
  nodePos: number,
  expectedText: string,
  nextAttrs: PastedTextChipAttrs | null,
): boolean {
  if (!Number.isInteger(nodePos) || nodePos < 0) return false;
  let current: ReturnType<RichEditorSession["nodeAt"]> = null;
  try {
    current = editor.nodeAt(nodePos);
  } catch {
    return false;
  }
  if (
    !current ||
    current.type !== PASTED_TEXT_CHIP_NODE_TYPE ||
    String(current.attrs?.text ?? "") !== expectedText
  ) {
    return false;
  }
  if (!nextAttrs) {
    editor.dispatch({
      steps: [{ stepType: "replace", from: nodePos, to: nodePos + 1 }],
    });
    return true;
  }
  editor.dispatch({
    steps: [
      {
        stepType: "replace",
        from: nodePos,
        to: nodePos + 1,
        slice: {
          content: [
            {
              type: PASTED_TEXT_CHIP_NODE_TYPE,
              attrs: { ...current.attrs, ...nextAttrs },
            },
          ],
        },
      },
    ],
  });
  return true;
}

/** Formats the localized chip label for a pasted text block (`Pasted text (N lines)`). */
export function formatPastedTextChipDisplay(text: string): string {
  return trVars("chat.pastedText.chipLabel", { lines: countPasteLines(text) });
}

export function PastedTextChipNodeView(props: { nodeProps: RichNodeViewProps }) {
  const tokens = () => activeTheme().tokens;
  const attrs = (): PastedTextChipAttrs => {
    const raw = (props.nodeProps.node.attrs ?? {}) as Record<string, unknown>;
    const text = typeof raw.text === "string" ? raw.text : "";
    const display =
      typeof raw.display === "string" && raw.display
        ? raw.display
        : formatPastedTextChipDisplay(text);
    return { text, display };
  };

  const handlePress = () => {
    const currentText = attrs().text;
    const capturedPos = props.nodeProps.getPos();
    openToolPayloadLightbox({
      payload: {
        kind: "text",
        title: tr("chat.pastedText.editTitle"),
        text: currentText,
      },
      textEdit: {
        saveLabel: tr("chat.pastedText.saveEdit"),
        cancelLabel: tr("chat.pastedText.cancelEdit"),
        onSave: (nextText: string) => {
          if (nextText === currentText) return;
          const livePos = props.nodeProps.getPos() ?? capturedPos;
          // Upstream `ChatInput.tsx:2955-2980`: ONLY unwrap to plain text when the edited
          // payload exceeds `LONG_PASTE_MAX_CHARS` (2,000,000); shorter non-empty edits stay
          // as an updated `pastedTextChip`, and empty text deletes the chip.
          if (nextText.length > LONG_PASTE_MAX_CHARS) {
            if (typeof livePos === "number") {
              replacePastedTextChipAtPos(props.nodeProps.editor, livePos, currentText, nextText);
            }
            return;
          }
          if (!nextText) {
            if (typeof livePos === "number") {
              if (applyPastedTextChipEditAtPos(props.nodeProps.editor, livePos, currentText, null)) {
                return;
              }
            }
            props.nodeProps.deleteNode();
            return;
          }
          props.nodeProps.updateAttributes({
            text: nextText,
            display: formatPastedTextChipDisplay(nextText),
          });
        },
      },
    });
  };

  // Upstream `PastedTextChipNode.tsx:97-99`: scrollable monospace preview (`w-80 max-h-64`).
  const previewTooltip = () => (
    <Tooltip
      delay={300}
      offset={6}
      placement="top"
      style={{
        width: 320,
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
      }}
    >
      <Scroll style={{ maxHeight: 236 }}>
        <Text
          style={{
            fontFamily: FONT_CODE,
            fontSize: FONT.xs,
            lineHeight: 18,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {attrs().text}
        </Text>
      </Scroll>
    </Tooltip>
  );

  return (
    <InlineReferenceChip
      testID="composer-pasted-text-chip"
      label={attrs().display}
      icon={
        <Icon
          name="file-text"
          size={14}
          color={themeColor("text-primary", tokens().textPrimary)}
        />
      }
      tooltip={previewTooltip()}
      accessibilityLabel={attrs().display}
      selected={props.nodeProps.selected}
      maxWidth={240}
      onPress={handlePress}
    />
  );
}

/** Creates the NSH RichEditor extension for `pastedTextChip` inline atoms. */
export function createPastedTextChipExtension(): RichExtension {
  return defineExtension({
    name: PASTED_TEXT_CHIP_NODE_TYPE,
    node: {
      inline: true,
      group: "inline",
      atom: true,
      selectable: true,
      attrs: {
        text: { default: "" },
        display: { default: "" },
      },
      // Upstream `PastedTextChipNode.tsx:118-137`: preserve full text + display across
      // clipboard copy/paste HTML round-trips.
      parseDOM: [
        {
          tag: "span[data-pasted-text-chip]",
          getAttrs: {
            text: "data-pasted-text",
            display: "data-display",
          },
        },
      ],
      toDOM: [
        "span",
        {
          "data-pasted-text-chip": "",
          "data-pasted-text": { attr: "text" },
          "data-display": { attr: "display" },
        },
      ],
    },
    addNodeView: () => (nodeProps) => <PastedTextChipNodeView nodeProps={nodeProps} />,
  });
}
