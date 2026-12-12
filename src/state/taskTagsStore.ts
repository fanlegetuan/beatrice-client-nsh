import { Storage, signal } from "nsh";
import { reportSilentError } from "./diagnosticsStore";

export type TaskTagColor =
  | "red"
  | "orange"
  | "yellow"
  | "green"
  | "blue"
  | "purple"
  | "gray"
  | "pink"
  | "coral"
  | "teal"
  | "indigo"
  | "white";

export const TASK_TAG_COLOR_ORDER: TaskTagColor[] = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "gray",
  "pink",
  "coral",
  "teal",
  "indigo",
  "white",
];

export const TASK_TAG_COLOR_HEX: Record<TaskTagColor, string> = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#22c55e",
  blue: "#3b82f6",
  purple: "#a855f7",
  gray: "#71717a",
  pink: "#ec4899",
  coral: "#fb7185",
  teal: "#14b8a6",
  indigo: "#6366f1",
  white: "#e4e4e7",
};

export interface TaskTagItem {
  id: string;
  name: string;
  color: TaskTagColor;
}

interface PersistedTaskTagsState {
  tags: TaskTagItem[];
  sessionTagIds: Record<string, string[]>;
}

import { scopedStorageKey } from "./persistence";

const TASK_TAGS_STORAGE_SUFFIX = "taskTags.v1";

const DEFAULT_TASK_TAGS: TaskTagItem[] = [
  { id: "tag-bug", name: "Bug", color: "red" },
  { id: "tag-feat", name: "Feature", color: "blue" },
  { id: "tag-wip", name: "WIP", color: "orange" },
  { id: "tag-review", name: "Review", color: "purple" },
];

const DEMO_SESSION_TAG_IDS: Record<string, string[]> = {
  "sess-demo-1": ["tag-wip"],
};

export const taskTags = signal<TaskTagItem[]>([...DEFAULT_TASK_TAGS]);
export const sessionTagIds = signal<Record<string, string[]>>({});
export const selectedTagFilterIds = signal<string[]>([]);

export function resetTaskTagsState(): void {
  taskTags.set([...DEFAULT_TASK_TAGS]);
  sessionTagIds.set({});
  selectedTagFilterIds.set([]);
}

export function seedDemoTaskTags(): void {
  taskTags.set([...DEFAULT_TASK_TAGS]);
  sessionTagIds.set({ ...DEMO_SESSION_TAG_IDS });
  selectedTagFilterIds.set([]);
}

function isValidTagColor(color: unknown): color is TaskTagColor {
  return typeof color === "string" && TASK_TAG_COLOR_ORDER.includes(color as TaskTagColor);
}

function persistTaskTags(): void {
  const key = scopedStorageKey(TASK_TAGS_STORAGE_SUFFIX);
  if (!key) return;
  const payload: PersistedTaskTagsState = {
    tags: taskTags(),
    sessionTagIds: sessionTagIds(),
  };
  try {
    void Promise.resolve(Storage.setItem(key, JSON.stringify(payload))).catch((err) => reportSilentError("state.taskTagsStore", err));
  } catch {
    // Ignore storage unavailability in headless unit test environments
  }
}

/** Loads persisted session tags and assignments for the active Real account namespace. */
export async function hydrateTaskTags(explicitOwner?: string): Promise<void> {
  resetTaskTagsState();
  const key = scopedStorageKey(TASK_TAGS_STORAGE_SUFFIX, explicitOwner);
  if (!key) return;
  try {
    const raw = await Storage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<PersistedTaskTagsState>;
    if (Array.isArray(parsed.tags) && parsed.tags.length > 0) {
      const validTags = parsed.tags.filter(
        (t): t is TaskTagItem =>
          Boolean(t) && typeof t.id === "string" && typeof t.name === "string" && isValidTagColor(t.color),
      );
      if (validTags.length > 0) {
        taskTags.set(validTags);
      }
    }
    if (parsed.sessionTagIds && typeof parsed.sessionTagIds === "object") {
      const cleaned: Record<string, string[]> = {};
      for (const [sid, list] of Object.entries(parsed.sessionTagIds)) {
        if (Array.isArray(list)) {
          cleaned[sid] = list.filter((id): id is string => typeof id === "string");
        }
      }
      sessionTagIds.set(cleaned);
    }
  } catch {
    // Ignore corrupt or unavailable storage
  }
}

/** Returns resolved tag items assigned to a session in tag list order. */
export function tagsForSession(sessionId: string): TaskTagItem[] {
  const ids = sessionTagIds()[sessionId];
  if (!ids || ids.length === 0) return [];
  const idSet = new Set(ids);
  return taskTags().filter((tag) => idSet.has(tag.id));
}

/** Creates a new tag (or reuses a case-insensitive duplicate) and optionally attaches it to a session. */
export function createTaskTag(
  name: string,
  color: TaskTagColor,
  attachToSessionId?: string,
): TaskTagItem | null {
  const cleanName = name.trim();
  if (!cleanName) return null;

  const existing = taskTags().find((t) => t.name.toLowerCase() === cleanName.toLowerCase());
  const target = existing ?? {
    id: `tag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    color,
  };

  if (!existing) {
    taskTags.set([...taskTags(), target]);
  }
  if (attachToSessionId) {
    const cur = sessionTagIds()[attachToSessionId] ?? [];
    if (!cur.includes(target.id)) {
      sessionTagIds.set({ ...sessionTagIds(), [attachToSessionId]: [...cur, target.id] });
    }
  }
  persistTaskTags();
  return target;
}

/** Deletes a tag definition and removes all references from sessions and active filters. */
export function deleteTaskTag(tagId: string): void {
  taskTags.set(taskTags().filter((t) => t.id !== tagId));
  const nextMap: Record<string, string[]> = {};
  for (const [sid, list] of Object.entries(sessionTagIds())) {
    const filtered = list.filter((id) => id !== tagId);
    if (filtered.length > 0) {
      nextMap[sid] = filtered;
    }
  }
  sessionTagIds.set(nextMap);
  selectedTagFilterIds.set(selectedTagFilterIds().filter((id) => id !== tagId));
  persistTaskTags();
}

/** Toggles a tag assignment on a single session. */
export function toggleSessionTag(sessionId: string, tagId: string): void {
  const cur = sessionTagIds()[sessionId] ?? [];
  const next = cur.includes(tagId) ? cur.filter((id) => id !== tagId) : [...cur, tagId];
  const nextMap = { ...sessionTagIds() };
  if (next.length > 0) {
    nextMap[sessionId] = next;
  } else {
    delete nextMap[sessionId];
  }
  sessionTagIds.set(nextMap);
  persistTaskTags();
}

/** Sets or toggles sidebar tag filter IDs. */
export function setSelectedTagFilter(ids: string[]): void {
  selectedTagFilterIds.set(ids);
}

export function toggleTagFilter(tagId: string): void {
  const cur = selectedTagFilterIds();
  selectedTagFilterIds.set(cur.includes(tagId) ? cur.filter((id) => id !== tagId) : [...cur, tagId]);
}

export function clearTagFilter(): void {
  selectedTagFilterIds.set([]);
}

/** Returns true when a session contains every tag selected in the active filter. */
export function sessionMatchesTagFilter(
  sessionId: string,
  activeFilterIds: ReadonlyArray<string> = selectedTagFilterIds(),
): boolean {
  if (activeFilterIds.length === 0) return true;
  const assigned = sessionTagIds()[sessionId] ?? [];
  return activeFilterIds.every((id) => assigned.includes(id));
}
