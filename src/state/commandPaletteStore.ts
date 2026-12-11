import { signal } from "nsh";
import type { IconName } from "../components/Icon";

export type CommandPaletteGroup = "workspace" | "session" | "issue" | "team" | "action";

export interface CommandPaletteItem {
  id: string;
  group: CommandPaletteGroup;
  title: string;
  subtitle?: string;
  icon: IconName;
  keywords?: string;
  run: () => void;
}

export const commandPaletteOpen = signal(false);
export const commandPaletteQuery = signal("");

/** Case-insensitive substring search across title, subtitle, and keywords; returns first 24 items on empty query. */
export function searchCommandPaletteItems(
  query: string,
  items: ReadonlyArray<CommandPaletteItem>,
): CommandPaletteItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return items.slice(0, 24);
  }
  return items.filter((item) => {
    const title = item.title.toLowerCase();
    const subtitle = (item.subtitle ?? "").toLowerCase();
    const keywords = (item.keywords ?? "").toLowerCase();
    return title.includes(needle) || subtitle.includes(needle) || keywords.includes(needle);
  });
}

export function openCommandPalette(): void {
  commandPaletteQuery.set("");
  commandPaletteOpen.set(true);
}

export function closeCommandPalette(): void {
  commandPaletteOpen.set(false);
}

export function toggleCommandPalette(): void {
  if (commandPaletteOpen()) {
    closeCommandPalette();
  } else {
    openCommandPalette();
  }
}
