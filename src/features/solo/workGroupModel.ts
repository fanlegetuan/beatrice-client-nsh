import { tr } from "../../i18n";
import type { SoloMessage, SoloToolCall } from "../../transport/types";
import { fillTemplate, formatDuration } from "../../utils/duration";

/**
 * Pure projection for the Solo work group (port of upstream `components/chat/WorkGroupBlock.tsx`
 * summary rules + `messageWorkGroups.ts` exploration counting). No UI side effects.
 */

/** Upstream `WorkGroupBlock` `MAX_LIVE_WORK_ACTIVITIES`: running groups preview only the latest five. */
export const MAX_LIVE_WORK_ACTIVITIES = 5;

export interface ExplorationCounts {
  read: number;
  search: number;
  list: number;
}

/** Read / search / list-dir classification for the upstream "pure exploration" summary. */
export function explorationKind(toolName: string): keyof ExplorationCounts | null {
  const low = toolName.trim().toLowerCase();
  if (/^(list_?dir|ls)\b/.test(low) || low === "list_directory") return "list";
  if (/^(read|view_?file|cat|open_?file)/.test(low)) return "read";
  if (/^(grep|glob|find|search|ripgrep)/.test(low) || low.includes("search_files")) return "search";
  return null;
}

/** Counts when every tool call is exploration (read/search/list); otherwise null. */
export function pureExplorationCounts(toolCalls: SoloToolCall[]): ExplorationCounts | null {
  if (toolCalls.length === 0) return null;
  const counts: ExplorationCounts = { read: 0, search: 0, list: 0 };
  for (const tc of toolCalls) {
    const kind = explorationKind(tc.name);
    if (!kind) return null;
    counts[kind] += 1;
  }
  return counts;
}

export function localizedDuration(ms: number): string {
  return formatDuration(ms, ({ days, hours, minutes }) =>
    days > 0
      ? fillTemplate(tr("solo.work.durationDaysHoursMinutes"), { days, hours, minutes })
      : fillTemplate(tr("solo.work.durationHoursMinutes"), { hours, minutes }),
  );
}

/** Group header text: "Working…" / "Worked 12s" / "Work details" (+ " · Read 3 files"). */
export function workGroupSummary(message: SoloMessage): string {
  const base = message.streaming
    ? tr("solo.work.working")
    : message.completedAt !== undefined
      ? fillTemplate(tr("solo.work.worked"), {
          duration: localizedDuration(message.completedAt - message.createdAt),
        })
      : tr("solo.work.details");
  if (message.streaming) return base;
  const counts = pureExplorationCounts(message.toolCalls ?? []);
  if (!counts) return base;
  const parts = [
    counts.read > 0 ? fillTemplate(tr("solo.work.exploreRead"), { count: counts.read }) : null,
    counts.search > 0 ? fillTemplate(tr("solo.work.exploreSearch"), { count: counts.search }) : null,
    counts.list > 0 ? fillTemplate(tr("solo.work.exploreList"), { count: counts.list }) : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? `${base} · ${parts.join(" · ")}` : base;
}

export function hasWorkContent(message: SoloMessage): boolean {
  return Boolean(message.thinking) || (message.toolCalls?.length ?? 0) > 0;
}

