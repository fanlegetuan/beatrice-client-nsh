/**
 * MentionChipNode — atomic inline Tiptap/RichEditor node for file, directory,
 * Agent, slash command, session, project, browser-tab, desktop-window, and
 * plugin-resource references in the composer.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/new-chat/MentionChipNode.tsx`
 */
import { defineExtension, type RichExtension, type RichNodeViewProps } from "nsh/base";
import { messagesBySession } from "../../state/app/coreSignals";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { InlineReferenceChip } from "../chat/InlineReferenceChip";
import { parseSessionDeepLinkHref } from "../chat/inlineChipsModel";
import {
  MENTION_CHIP_NODE_TYPE,
  mentionChipDisplayLabel,
  mentionChipIconName,
  normalizeMentionChipAttrs,
  type MentionChipAttrs,
} from "./composerEditorNodesModel";

function resolveMentionTooltip(attrs: MentionChipAttrs): string {
  const fallback = mentionChipDisplayLabel(attrs);
  if (attrs.kind === "session") {
    const target = parseSessionDeepLinkHref(attrs.path);
    if (target?.messageClientId) {
      if (attrs.agentText?.trim()) return attrs.agentText.trim();
      const msgs = messagesBySession()[target.sessionId] ?? [];
      const found = msgs.find((m) => m.id === target.messageClientId);
      if (found?.content?.trim()) return found.content.trim();
    }
  }
  if (attrs.kind === "plugin-resource" && attrs.sourceDescription?.trim()) {
    return attrs.sourceLabel
      ? `${attrs.sourceLabel}: ${attrs.sourceDescription.trim()}`
      : attrs.sourceDescription.trim();
  }
  return fallback;
}

export function MentionChipNodeView(props: { nodeProps: RichNodeViewProps }) {
  const tokens = () => activeTheme().tokens;
  const attrs = () =>
    normalizeMentionChipAttrs((props.nodeProps.node.attrs ?? {}) as Record<string, unknown>);
  const display = () => mentionChipDisplayLabel(attrs());
  const compactLabel = () => display().replace(/\s+/g, " ").trim() || attrs().path;
  const iconName = () => mentionChipIconName(attrs());
  const tooltipText = () => resolveMentionTooltip(attrs());
  const iconColor = () => themeColor("text-primary", tokens().textPrimary);

  return (
    <InlineReferenceChip
      testID={`composer-mention-chip-${attrs().kind}`}
      label={compactLabel()}
      icon={
        iconName() ? (
          <Icon name={iconName()!} size={14} color={iconColor()} />
        ) : undefined
      }
      textColor={
        attrs().kind === "slash"
          ? themeColor("chat-input-text", tokens().textPrimary)
          : undefined
      }
      tooltip={tooltipText()}
      accessibilityLabel={display()}
      selected={props.nodeProps.selected}
      maxWidth={240}
    />
  );
}

/** Creates the NSH RichEditor extension for `mentionChip` inline atoms. */
export function createMentionChipExtension(): RichExtension {
  return defineExtension({
    name: MENTION_CHIP_NODE_TYPE,
    node: {
      inline: true,
      group: "inline",
      atom: true,
      selectable: true,
      attrs: {
        kind: { default: "file" },
        label: { default: "" },
        path: { default: "" },
        titled: { default: false },
        agentText: { default: null },
        agentTextTruncated: { default: false },
        sourceLabel: { default: null },
        sourceDescription: { default: null },
      },
      // Upstream `MentionChipNode.tsx:149-215`: preserve all chip attributes across
      // copy/cut/paste HTML round-trips (handled by `htmlCarriesOwnChipMarkup`).
      parseDOM: [
        {
          tag: "span[data-mention-chip]",
          getAttrs: {
            kind: "data-kind",
            label: "data-label",
            path: "data-path",
            titled: "data-titled",
            agentText: "data-agent-text",
            agentTextTruncated: "data-agent-text-truncated",
            sourceLabel: "data-source-label",
            sourceDescription: "data-source-description",
          },
        },
      ],
      toDOM: [
        "span",
        {
          "data-mention-chip": "",
          "data-kind": { attr: "kind" },
          "data-label": { attr: "label" },
          "data-path": { attr: "path" },
          "data-titled": { attr: "titled" },
          "data-agent-text": { attr: "agentText" },
          "data-agent-text-truncated": { attr: "agentTextTruncated" },
          "data-source-label": { attr: "sourceLabel" },
          "data-source-description": { attr: "sourceDescription" },
        },
      ],
    },
    addNodeView: () => (nodeProps) => <MentionChipNodeView nodeProps={nodeProps} />,
  });
}
