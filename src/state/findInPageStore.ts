import { signal } from "nsh";

export interface FindMatch {
  messageId: string;
  occurrenceIndex: number;
  start: number;
}

export const findBarOpen = signal(false);
export const findQuery = signal("");
export const findCaseSensitive = signal(false);
export const findMatchIndex = signal(0);

/** Computes ordered non-overlapping text matches across Solo messages. */
export function findSessionMatches(
  messages: ReadonlyArray<{ id: string; text: string }>,
  query: string,
  caseSensitive: boolean,
): FindMatch[] {
  if (!query) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const matches: FindMatch[] = [];
  for (const msg of messages) {
    const haystack = caseSensitive ? msg.text : msg.text.toLowerCase();
    let from = 0;
    let occurrenceIndex = 0;
    while (from <= haystack.length - needle.length) {
      const idx = haystack.indexOf(needle, from);
      if (idx === -1) break;
      matches.push({
        messageId: msg.id,
        occurrenceIndex,
        start: idx,
      });
      occurrenceIndex += 1;
      from = idx + needle.length;
    }
  }
  return matches;
}

export function openFindBar(): void {
  findBarOpen.set(true);
}

export function closeFindBar(): void {
  findBarOpen.set(false);
}

export function setFindQuery(query: string): void {
  findQuery.set(query);
  findMatchIndex.set(0);
}

export function toggleFindCaseSensitive(): void {
  findCaseSensitive.set(!findCaseSensitive());
  findMatchIndex.set(0);
}

export function resetFindMatchIndex(): void {
  findMatchIndex.set(0);
}

export function stepFindMatch(delta: 1 | -1, total: number): void {
  if (total <= 0) {
    findMatchIndex.set(0);
    return;
  }
  const next = (findMatchIndex() + delta + total) % total;
  findMatchIndex.set(next);
}
