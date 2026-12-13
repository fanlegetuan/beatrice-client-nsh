/**
 * composerEditorCommands — high-level chip insertion commands that target the
 * mounted `ComposerRichInput` RichEditor bridge and fall back cleanly to
 * `composerDraft` string mutations when unmounted (e.g., unit tests).
 */
import { composerDraft } from "../../state/app/coreSignals";
import { appendQuoteToTextDraft, type ChatQuote } from "../chat/chatQuotesModel";
import { getActiveComposerEditorBridge } from "./composerEditorBus";
import {
  formatMentionRef,
  serializeProjectChipText,
  serializeSessionChipText,
  type MentionChipAttrs,
} from "./composerEditorNodesModel";

/** Inserts an atomic MentionChipNode into the live composer (or falls back to serialized text draft). */
export function insertComposerMentionChip(
  attrs: MentionChipAttrs,
  replaceTrigger?: "@" | "/",
): void {
  const bridge = getActiveComposerEditorBridge();
  if (bridge) {
    bridge.insertMentionChip(attrs, replaceTrigger);
    return;
  }
  const cur = composerDraft();
  const wireToken =
    attrs.kind === "slash"
      ? `/${attrs.path}`
      : attrs.kind === "session"
        ? serializeSessionChipText(attrs)
        : attrs.kind === "project"
          ? serializeProjectChipText(attrs)
          : attrs.kind === "dir"
            ? `@${formatMentionRef(`${attrs.path.replace(/\/+$/, "")}/`)}`
            : attrs.kind === "agent"
              ? `@${formatMentionRef(attrs.path.includes("/") ? attrs.path : attrs.path.replace(/\.md$/, ""))}`
              : `@${formatMentionRef(attrs.path)}`;

  if (replaceTrigger === "@") {
    const cleaned = cur.replace(/@[^\s@]*$/, "");
    composerDraft.set(`${cleaned}${wireToken} `);
    return;
  }
  if (replaceTrigger === "/") {
    const existing = cur.trimStart();
    composerDraft.set(
      existing.startsWith("/") ? `${wireToken} ` : `${wireToken} ${existing}`.trimEnd() + " ",
    );
    return;
  }
  const sep = cur && !/\s$/.test(cur) ? " " : "";
  composerDraft.set(`${cur}${sep}${wireToken} `);
}

/** Appends an atomic ComposerQuoteNode into the live composer (or falls back to encoded quote text). */
export function appendComposerQuoteChip(quote: ChatQuote): void {
  const bridge = getActiveComposerEditorBridge();
  if (bridge) {
    bridge.appendQuoteChip(quote);
    return;
  }
  composerDraft.set(appendQuoteToTextDraft(composerDraft(), quote));
}

/** Inserts an atomic PastedTextChipNode into the live composer (or appends raw text if unmounted). */
export function insertComposerPastedTextChip(text: string): void {
  const bridge = getActiveComposerEditorBridge();
  if (bridge) {
    bridge.insertPastedTextChip(text);
    return;
  }
  const cur = composerDraft();
  composerDraft.set(cur ? `${cur}${text}` : text);
}
