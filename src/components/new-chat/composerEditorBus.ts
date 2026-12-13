/**
 * composerEditorBus — leaf reactive snapshot & imperative bridge slot for the
 * mounted `BeatriceComposer` RichEditor instance.
 *
 * Kept strictly free of `src/state/**` imports so `m3Store.ts` and `shortcuts.ts`
 * can import `resetComposerEditorBus` / `composerHasAtomChips` with zero cycles.
 */
import { signal } from "nsh";
import type { RichNodeJSON } from "nsh/base";
import type { ChatQuote } from "../chat/chatQuotesModel";
import type { MentionChipAttrs } from "./composerEditorNodesModel";

export interface ComposerEditorBridge {
  insertMentionChip: (attrs: MentionChipAttrs, replaceTrigger?: "@" | "/") => void;
  appendQuoteChip: (quote: ChatQuote) => void;
  insertPastedTextChip: (text: string) => void;
  focus: () => void;
}

/** Last structured ProseMirror JSON snapshot of the active composer (survives home <-> chat remounts). */
export const composerDocJson = signal<RichNodeJSON | null>(null);

/** True when the live composer contains at least one atomic inline chip (mention / paste / quote). */
export const composerHasAtomChips = signal(false);

let activeBridge: ComposerEditorBridge | null = null;

/** Registers the currently mounted BeatriceComposer RichEditor bridge; returns cleanup unregister fn. */
export function registerComposerEditorBridge(bridge: ComposerEditorBridge): () => void {
  activeBridge = bridge;
  return () => {
    if (activeBridge === bridge) {
      activeBridge = null;
    }
  };
}

/** Returns the currently mounted RichEditor bridge, or null when unmounted. */
export function getActiveComposerEditorBridge(): ComposerEditorBridge | null {
  return activeBridge;
}

/** Clears cached doc JSON and atom chip flags (called on send and account logout). */
export function resetComposerEditorBus(): void {
  composerDocJson.set(null);
  composerHasAtomChips.set(false);
}
