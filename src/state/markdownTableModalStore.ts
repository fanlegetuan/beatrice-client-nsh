/**
 * Global modal state for the expanded GFM Markdown table dialog (`MarkdownTable.tsx` parity).
 * Kept in a dedicated store so any Solo or Team `MarkdownRenderer` table can open the
 * root overlay modal and participate in `hasOpenModal` / Escape dismissal.
 */
import { signal } from "nsh";
import type { NormalizedMarkdownTable } from "../components/chat/markdownTableModel";

export const activeMarkdownTableModal = signal<NormalizedMarkdownTable | null>(null);

export function openMarkdownTableModal(table: NormalizedMarkdownTable): void {
  activeMarkdownTableModal.set(table);
}

export function closeMarkdownTableModal(): void {
  activeMarkdownTableModal.set(null);
}
