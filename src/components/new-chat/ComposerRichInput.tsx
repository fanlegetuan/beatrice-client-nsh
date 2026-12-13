/**
 * ComposerRichInput — ProseMirror/Tiptap-backed RichEditor input for `BeatriceComposer`.
 *
 * Integrates:
 *   - `MentionChipNode` (`mentionChip` inline atom)
 *   - `PastedTextChipNode` (`pastedTextChip` inline atom with editable `ToolPayloadLightbox`)
 *   - `ComposerQuoteNode` (`composerQuote` inline atom rendering `QuoteChip`)
 *   - Unified paste pipeline (`handlePaste`: own-chip guard -> long-paste collapse -> deep-link/path chips)
 *   - `onPasteFiles` -> `composerAttachments`
 *   - Palette keyboard navigation (`ArrowUp` / `ArrowDown` captured via `RichEditorPlugin`, `Enter` accept)
 *   - Send key preference (`enter` vs `mod+enter`), `Shift+Enter` / `Alt+Enter` list continuation / hardBreak
 *   - Bidirectional sync with `composerDraft` + `composerDocJson` + `composerHasAtomChips`
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/new-chat/ChatInput.tsx:2140-2380`
 */
import { cleanup, effect, keymap, signal } from "nsh";
import {
  RichEditor,
  RichEditorPlugin,
  StarterKit,
  createRichEditor,
  liftListItem,
  splitListItem,
  type RichEditorPastedFiles,
  type RichNodeJSON,
} from "nsh/base";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  composerComposing,
  composerDraft,
  filesEntries,
  sendSoloMessage,
} from "../../state/appStore";
import {
  composerAttachments,
  composerMentionOpen,
  composerPaletteFocusIndex,
  composerSendKey,
  composerSlashOpen,
} from "../../state/m3Store";
import { FONT, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  hasExplicitQuoteMarkers,
  parseChatQuoteSegments,
  type ChatQuote,
} from "../chat/chatQuotesModel";
import { createComposerQuoteExtension } from "./ComposerQuoteNode";
import { createMentionChipExtension } from "./MentionChipNode";
import {
  createPastedTextChipExtension,
  formatPastedTextChipDisplay,
} from "./PastedTextChipNode";
import {
  composerDocJson,
  composerHasAtomChips,
  registerComposerEditorBridge,
} from "./composerEditorBus";
import {
  MENTION_CHIP_NODE_TYPE,
  PASTED_TEXT_CHIP_NODE_TYPE,
  appendQuoteToComposerDocJson,
  buildPlainTextInlineNodes,
  chatQuoteToComposerQuoteNode,
  computeListContinuation,
  detectComposerTriggers,
  docJsonContainsAtomChip,
  hasUserVisibleText,
  htmlCarriesOwnChipMarkup,
  insertMentionChipInDocJson,
  isLongPasteText,
  pastedProjectChipAttrs,
  pastedSessionChipAttrs,
  plainTextToComposerDocJson,
  scanBlockCaretLine,
  segmentPastedContent,
  serializeComposerDocJson,
  toWorkdirRelativePath,
  type MentionChipAttrs,
} from "./composerEditorNodesModel";

export interface ComposerRichInputProps {
  variant: "home" | "chat";
  onStepPalette: (delta: 1 | -1) => boolean;
  onAcceptPalette: () => boolean;
}

function fileBasename(pathValue: string): string {
  const parts = pathValue.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || pathValue;
}

function normalizeRelPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/^\/+|\/+$/g, "");
}

function resolveKnownWorkspacePathKind(relPath: string, absPath: string): "file" | "dir" | null {
  const normRel = normalizeRelPath(relPath);
  const normAbs = normalizeRelPath(absPath);
  for (const entry of filesEntries()) {
    const entryNorm = normalizeRelPath(entry.path);
    if (entryNorm === normRel || entryNorm === normAbs) {
      return entry.type === "dir" ? "dir" : "file";
    }
  }
  return null;
}

function scanRichEditorCaretLine(ed: ReturnType<typeof createRichEditor>) {
  const sel = ed.selection;
  if (
    sel.type !== "text" ||
    typeof sel.anchor !== "number" ||
    typeof sel.head !== "number" ||
    sel.anchor !== sel.head
  ) {
    return null;
  }
  const caretPos = sel.anchor;
  try {
    const resolved = ed.resolve(caretPos) as {
      parentOffset?: number;
      start?: number;
    } | null;
    const parentInfo = ed.findParentNode("paragraph", caretPos) as {
      start?: number;
      node?: RichNodeJSON;
    } | null;
    if (
      !resolved ||
      typeof resolved.parentOffset !== "number" ||
      !parentInfo?.node ||
      typeof parentInfo.start !== "number"
    ) {
      return null;
    }
    return {
      caretPos,
      ...scanBlockCaretLine(parentInfo.node, resolved.parentOffset, parentInfo.start),
    };
  } catch {
    return null;
  }
}

export function ComposerRichInput(props: ComposerRichInputProps) {
  const tokens = () => activeTheme().tokens;
  const focused = signal(false);
  const canExitEmptyListOnBackspace = signal(false);

  const composerPlugin = new RichEditorPlugin("beatrice-composer");

  let editorRef: ReturnType<typeof createRichEditor> | null = null;
  let lastSyncedSerialized = composerDraft();
  let syncingFromEditor = false;

  function refreshBackspaceExitFlag(): void {
    if (!editorRef) {
      if (canExitEmptyListOnBackspace()) canExitEmptyListOnBackspace.set(false);
      return;
    }
    const scan = scanRichEditorCaretLine(editorRef);
    const canExit = Boolean(
      scan &&
        scan.atLineEnd &&
        computeListContinuation(scan.lineBeforeCaret, scan.lineAfterCaret)?.action === "exit",
    );
    if (canExit !== canExitEmptyListOnBackspace()) {
      canExitEmptyListOnBackspace.set(canExit);
    }
  }

  function syncEditorToSignals(): void {
    if (!editorRef) return;
    const json = editorRef.getJSON();
    const serialized = serializeComposerDocJson(json);
    const triggers = detectComposerTriggers(json);
    syncingFromEditor = true;
    try {
      lastSyncedSerialized = serialized.text;
      composerDocJson.set(json);
      composerHasAtomChips.set(docJsonContainsAtomChip(json));
      composerDraft.set(serialized.text);
      composerPaletteFocusIndex.set(0);
      composerSlashOpen.set(triggers.slashOpen);
      composerMentionOpen.set(triggers.mentionOpen);
      refreshBackspaceExitFlag();
    } finally {
      syncingFromEditor = false;
    }
  }

  composerPlugin.handlePaste((_slice, clipboard) => {
    if (!editorRef) return false;
    const html = clipboard.html ?? "";
    // 0. Own-chip HTML round-trip: let ProseMirror parse native chip markup intact.
    if (html && htmlCarriesOwnChipMarkup(html)) return false;

    const text = clipboard.text ?? "";
    if (!text) return false;

    // 1. Long paste (>= 24 lines or >= 4000 chars, <= 2M chars) -> collapse into PastedTextChipNode.
    if (isLongPasteText(text)) {
      editorRef.insertContent(
        {
          type: PASTED_TEXT_CHIP_NODE_TYPE,
          attrs: {
            text,
            display: formatPastedTextChipDisplay(text),
          },
        },
        "json",
      );
      syncEditorToSignals();
      return true;
    }

    // 1.5 Explicitly marked composer quote block -> lift into inline ComposerQuoteNode chips.
    if (hasExplicitQuoteMarkers(text)) {
      const segs = parseChatQuoteSegments(text);
      const quoteNodes: RichNodeJSON[] = [];
      for (const seg of segs) {
        if (seg.kind === "quote") {
          quoteNodes.push(chatQuoteToComposerQuoteNode(seg.quote));
        } else if (seg.text) {
          quoteNodes.push(...buildPlainTextInlineNodes(seg.text));
        }
      }
      if (quoteNodes.length > 0) {
        editorRef.insertContent(quoteNodes, "json");
        syncEditorToSignals();
        return true;
      }
    }

    // 2. Deep links (session / project) or single workspace-contained absolute path -> inline chips.
    const workingDir = activeWorkspace()?.rootUri ?? null;
    const segments = segmentPastedContent(text, { workingDir });
    if (!segments) {
      // Upstream `ChatInput.tsx:2446-2457`: when clipboard carries both HTML and plain text
      // (e.g. copied links from Feishu/Slack/Notion), default HTML parsing strips `<a>` tags
      // and drops the URL; force plain text so URLs survive intact.
      if (html && text) {
        editorRef.pasteText(text);
        syncEditorToSignals();
        return true;
      }
      return false;
    }

    const nodes: RichNodeJSON[] = [];
    for (const seg of segments) {
      if (seg.kind === "text") {
        nodes.push(...buildPlainTextInlineNodes(seg.text));
      } else if (seg.kind === "session") {
        nodes.push({
          type: MENTION_CHIP_NODE_TYPE,
          attrs: { ...pastedSessionChipAttrs(seg) },
        });
      } else if (seg.kind === "project") {
        nodes.push({
          type: MENTION_CHIP_NODE_TYPE,
          attrs: { ...pastedProjectChipAttrs(seg) },
        });
      } else if (seg.kind === "path" && workingDir) {
        const relPath = toWorkdirRelativePath(seg.path, workingDir);
        const confirmedKind = relPath ? resolveKnownWorkspacePathKind(relPath, seg.path) : null;
        if (relPath && confirmedKind) {
          nodes.push({
            type: MENTION_CHIP_NODE_TYPE,
            attrs: {
              kind: confirmedKind,
              label: fileBasename(relPath),
              path: relPath,
            },
          });
        } else {
          nodes.push({ type: "text", text: seg.path });
        }
      }
    }

    if (nodes.length === 0) return false;
    editorRef.insertContent(nodes, "json");
    syncEditorToSignals();
    return true;
  });

  composerPlugin.captureKeys(["ArrowUp", "ArrowDown"], (key) => {
    if (composerComposing()) return;
    if (key === "ArrowDown") {
      props.onStepPalette(1);
    } else if (key === "ArrowUp") {
      props.onStepPalette(-1);
    }
  });

  const initialDoc: RichNodeJSON = (() => {
    const cached = composerDocJson();
    if (cached) {
      const cachedText = serializeComposerDocJson(cached).text;
      if (cachedText === composerDraft()) return cached;
    }
    return plainTextToComposerDocJson(composerDraft());
  })();

  const editor = createRichEditor({
    content: initialDoc,
    format: "json",
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
        bold: false,
        italic: false,
        strike: false,
        code: false,
        underline: false,
        highlight: false,
        subscript: false,
        superscript: false,
        link: false,
        image: false,
        taskList: false,
        taskItem: false,
        typography: false,
        trailingNode: false,
      }),
      createMentionChipExtension(),
      createPastedTextChipExtension(),
      createComposerQuoteExtension(),
    ],
    plugins: [composerPlugin],
  });
  editorRef = editor;

  const unsubUpdate = editor.on("update", () => {
    syncEditorToSignals();
  });
  const unsubSelection = editor.on("selectionUpdate", () => {
    refreshBackspaceExitFlag();
  });

  // Register imperative chip insertion bridge for ComposerPalettes, ExtraDirsButton, and Quote actions.
  const unregisterBridge = registerComposerEditorBridge({
    insertMentionChip: (attrs: MentionChipAttrs, replaceTrigger?: "@" | "/") => {
      const nextDoc = insertMentionChipInDocJson(editor.getJSON(), attrs, replaceTrigger);
      editor.setContent(nextDoc, "json");
      syncEditorToSignals();
      editor.focus();
    },
    appendQuoteChip: (quote: ChatQuote) => {
      const nextDoc = appendQuoteToComposerDocJson(editor.getJSON(), quote);
      editor.setContent(nextDoc, "json");
      syncEditorToSignals();
      editor.focus();
    },
    insertPastedTextChip: (text: string) => {
      editor.insertContent(
        {
          type: PASTED_TEXT_CHIP_NODE_TYPE,
          attrs: {
            text,
            display: formatPastedTextChipDisplay(text),
          },
        },
        "json",
      );
      syncEditorToSignals();
      editor.focus();
    },
    focus: () => editor.focus(),
  });

  // Sync external `composerDraft` changes (send clear, home suggestions, retry restore) into RichEditor.
  effect(() => {
    const external = composerDraft();
    if (syncingFromEditor || external === lastSyncedSerialized) return;
    lastSyncedSerialized = external;
    const nextDoc = plainTextToComposerDocJson(external);
    editor.setContent(nextDoc, "json");
    composerDocJson.set(external ? nextDoc : null);
    composerHasAtomChips.set(docJsonContainsAtomChip(nextDoc));
    const triggers = detectComposerTriggers(nextDoc);
    composerSlashOpen.set(triggers.slashOpen);
    composerMentionOpen.set(triggers.mentionOpen);
    refreshBackspaceExitFlag();
  });

  // Capture ArrowUp/ArrowDown in RichEditorPlugin ONLY while `/` or `@` palette is open.
  effect(() => {
    composerPlugin.capturing = (composerSlashOpen() || composerMentionOpen()) && !composerComposing();
  });

  function insertLineBreakOrContinueList(): void {
    const scan = scanRichEditorCaretLine(editor);
    if (scan) {
      // Structured `StarterKit` bullet/ordered list item: split to continue or lift to exit empty item.
      const inListItem = (() => {
        try {
          return Boolean(editor.findParentNode("listItem", scan.caretPos));
        } catch {
          return false;
        }
      })();
      if (inListItem) {
        const emptyItem =
          !hasUserVisibleText(scan.lineBeforeCaret) &&
          !hasUserVisibleText(scan.lineAfterCaret) &&
          !scan.lineBeforeCaret.includes("\uFFFC") &&
          !scan.lineAfterCaret.includes("\uFFFC");
        const handled = emptyItem
          ? editor.run(liftListItem("listItem"))
          : editor.run(splitListItem("listItem"));
        if (handled) {
          syncEditorToSignals();
          return;
        }
      }
      const cont = computeListContinuation(scan.lineBeforeCaret, scan.lineAfterCaret);
      if (cont?.action === "exit") {
        // Upstream `composerListContinuation.ts`: delete ONLY the current empty list prefix
        // at the caret line so earlier/later paragraphs and hardBreak lines stay intact.
        editor.dispatch({
          steps: [{ stepType: "replace", from: scan.lineStartAbsPos, to: scan.caretPos }],
        });
        syncEditorToSignals();
        return;
      }
      if (cont?.action === "continue") {
        editor.insertContent([{ type: "hardBreak" }, { type: "text", text: cont.insert }], "json");
        syncEditorToSignals();
        return;
      }
    }
    editor.insertContent({ type: "hardBreak" }, "json");
    syncEditorToSignals();
  }

  let unbindEnter: (() => void) | null = null;
  let unbindShiftEnter: (() => void) | null = null;
  let unbindAltEnter: (() => void) | null = null;
  let unbindBackspace: (() => void) | null = null;

  function clearKeyBindings(): void {
    unbindEnter?.();
    unbindEnter = null;
    unbindShiftEnter?.();
    unbindShiftEnter = null;
    unbindAltEnter?.();
    unbindAltEnter = null;
    unbindBackspace?.();
    unbindBackspace = null;
  }

  effect(() => {
    clearKeyBindings();
    if (!focused() || composerComposing()) return;

    unbindEnter = keymap.bind(
      "enter",
      () => {
        if (composerComposing()) return;
        if (props.onAcceptPalette()) return;
        if (composerSendKey() === "enter") {
          composerSlashOpen.set(false);
          composerMentionOpen.set(false);
          const text = serializeComposerDocJson(editor.getJSON()).text;
          void sendSoloMessage(text);
          return;
        }
        insertLineBreakOrContinueList();
      },
      { when: "always", overFocused: true },
    );

    unbindShiftEnter = keymap.bind(
      "shift+enter",
      () => {
        if (composerComposing()) return;
        insertLineBreakOrContinueList();
      },
      { when: "always", overFocused: true },
    );

    unbindAltEnter = keymap.bind(
      "alt+enter",
      () => {
        if (composerComposing()) return;
        insertLineBreakOrContinueList();
      },
      { when: "always", overFocused: true },
    );

    if (canExitEmptyListOnBackspace()) {
      unbindBackspace = keymap.bind(
        "backspace",
        () => {
          if (composerComposing()) return;
          const scan = scanRichEditorCaretLine(editor);
          if (
            scan &&
            scan.atLineEnd &&
            computeListContinuation(scan.lineBeforeCaret, scan.lineAfterCaret)?.action === "exit"
          ) {
            editor.dispatch({
              steps: [{ stepType: "replace", from: scan.lineStartAbsPos, to: scan.caretPos }],
            });
            syncEditorToSignals();
          }
        },
        { when: "always", overFocused: true },
      );
    }
  });

  cleanup(() => {
    clearKeyBindings();
    unregisterBridge();
    unsubUpdate();
    unsubSelection();
  });

  function handlePasteFiles(paste: RichEditorPastedFiles): void {
    if (!paste.files.length) return;
    const added = paste.files.map((file, idx) => ({
      id: `paste-${Date.now()}-${idx}`,
      name: file.name || "image.png",
      remotePath: file.name || "image.png",
      size: file.data.byteLength,
      mimeType: file.mime || "application/octet-stream",
    }));
    composerAttachments.update((list) => [...list, ...added]);
  }

  return (
    <RichEditor
      testID="solo-composer-input"
      editor={editor}
      placeholder={tr("solo.composerPlaceholder")}
      showOnlyWhenEditable
      showOnlyCurrent={false}
      onFocus={() => {
        focused.set(true);
        refreshBackspaceExitFlag();
      }}
      onBlur={() => {
        focused.set(false);
        clearKeyBindings();
      }}
      onCompositionChange={({ composing }) => composerComposing.set(composing)}
      onPasteFiles={({ paste }) => handlePasteFiles(paste)}
      styles={{
        root: {
          width: "100%",
          minHeight: props.variant === "home" ? 76 : 44,
          maxHeight: 186,
          backgroundColor: "transparent",
          borderWidth: 0,
          paddingHorizontal: SPACE["0.5"],
          paddingVertical: SPACE["1"],
        },
        content: {
          fontSize: FONT["15"],
          lineHeight: 22,
          fontWeight: WEIGHT.normal,
          fontVariant: ["tabular-nums"],
          color: themeColor("chat-input-text", tokens().textPrimary),
        },
        placeholder: {
          fontSize: FONT["15"],
          lineHeight: 22,
          color: themeColor("chat-input-placeholder-subtle", tokens().textTertiary),
        },
        caret: {
          color: themeColor("caret-accent", tokens().accentBg),
        },
      }}
    />
  );
}
