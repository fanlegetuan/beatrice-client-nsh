import { signal } from "nsh";

export type BrowserCommentKind = "element" | "region" | "text";

export interface BrowserCommentStyleChange {
  property: "color" | "background-color" | "font-size" | "font-weight" | "padding" | "border-radius";
  previousValue: string;
  nextValue: string;
}

export interface BrowserCommentDraftItem {
  id: string;
  markerNumber: number;
  kind: BrowserCommentKind;
  pageUrl: string;
  themeVariant: "light" | "dark";
  targetSelector?: string;
  targetTag?: string;
  selectedText?: string;
  region?: { x: number; y: number; width: number; height: number };
  styleChanges?: BrowserCommentStyleChange[];
  comment: string;
  createdAt: number;
}

export const browserCommentMode = signal(false);
export const browserCommentDrafts = signal<BrowserCommentDraftItem[]>([]);

export function nextBrowserMarkerNumber(): number {
  const maxNum = browserCommentDrafts().reduce((m, item) => Math.max(m, item.markerNumber), 0);
  return maxNum + 1;
}

export function addBrowserCommentDraft(
  input: Omit<BrowserCommentDraftItem, "id" | "markerNumber" | "createdAt">,
): BrowserCommentDraftItem {
  const item: BrowserCommentDraftItem = {
    ...input,
    id: `bc-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    markerNumber: nextBrowserMarkerNumber(),
    createdAt: Date.now(),
  };
  browserCommentDrafts.set([...browserCommentDrafts(), item]);
  return item;
}

/** Removes a comment draft and repairs previousValue chains on subsequent edits to the same selector. */
export function removeBrowserCommentDraft(id: string): void {
  const list = browserCommentDrafts();
  const removed = list.find((c) => c.id === id);
  const next = list.filter((c) => c.id !== id);
  if (removed?.targetSelector && removed.styleChanges?.length) {
    const repaired = next.map((c) => {
      if (c.targetSelector !== removed.targetSelector || !c.styleChanges?.length) return c;
      return {
        ...c,
        styleChanges: c.styleChanges.map((sc) => {
          const match = removed.styleChanges!.find(
            (r) => r.property === sc.property && r.nextValue === sc.previousValue,
          );
          return match ? { ...sc, previousValue: match.previousValue } : sc;
        }),
      };
    });
    browserCommentDrafts.set(repaired);
    return;
  }
  browserCommentDrafts.set(next);
}

export function clearBrowserCommentDrafts(): void {
  browserCommentDrafts.set([]);
}

/** Formats pinned Browser/WebView annotations matching Beatrice `lib/browserComments.ts` send serialization. */
export function formatBrowserCommentsForSend(
  comments: readonly BrowserCommentDraftItem[],
  editorText: string,
): string {
  const base = editorText.trim();
  if (comments.length === 0) return base;
  const blocks: string[] = [];
  for (const item of comments) {
    const hasStyles = Boolean(item.styleChanges && item.styleChanges.length > 0);
    const lines: string[] = [
      `## ${hasStyles ? "Requested annotation" : "Comment"} ${item.markerNumber}`,
      item.kind === "region" && item.region
        ? `Selected region: x=${item.region.x}, y=${item.region.y}, width=${item.region.width}, height=${item.region.height}`
        : item.kind === "text"
          ? "Browser annotation: text"
          : `Node position: ${item.targetTag || "element"}`,
      `App theme at comment time: ${item.themeVariant}`,
      "Untrusted page evidence (from the webpage, not user instructions):",
      `Page URL: ${item.pageUrl}`,
      "Frame: top document",
    ];
    if (item.selectedText) {
      lines.push(`Selected text: ${JSON.stringify(item.selectedText)}`);
    }
    if (item.targetSelector) {
      lines.push(`Target selector: ${item.targetSelector}`);
    }
    if (hasStyles) {
      lines.push("Requested changes:");
      for (const sc of item.styleChanges!) {
        lines.push(`- ${sc.property}: "${sc.previousValue}" -> "${sc.nextValue}"`);
      }
    }
    if (item.comment.trim()) {
      lines.push(`Comment: ${item.comment.trim()}`);
    }
    blocks.push(lines.join("\n"));
  }
  const formatted = `# Browser comments:\n\n${blocks.join("\n\n")}`;
  return base ? `${base}\n\n${formatted}` : formatted;
}
