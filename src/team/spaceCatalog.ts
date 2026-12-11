import { signal } from "nsh";
import type {
  TeamActorEntry,
  TeamLabelEntry,
  TeamProjectEntry,
  TeamSquadEntry,
  TeamStatusEntry,
} from "../transport/types";

export interface SpaceCatalogData {
  members: Record<string, TeamActorEntry>;
  employees: Record<string, TeamActorEntry>;
  squads: Record<string, TeamSquadEntry>;
  statuses: Record<string, TeamStatusEntry>;
  labels: Record<string, TeamLabelEntry>;
  projects: Record<string, TeamProjectEntry>;
  updatedAt: number;
}

const EMPTY_CATALOG: SpaceCatalogData = {
  members: {},
  employees: {},
  squads: {},
  statuses: {},
  labels: {},
  projects: {},
  updatedAt: 0,
};

export const spaceCatalogs = signal<Record<string, SpaceCatalogData>>({});

function indexById<T extends { id: string }>(items: readonly T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of items) {
    if (item && typeof item.id === "string" && item.id) {
      out[item.id] = item;
    }
  }
  return out;
}

export function setSpaceCatalog(
  spaceId: string,
  payload: {
    members: readonly TeamActorEntry[];
    employees: readonly TeamActorEntry[];
    squads: readonly TeamSquadEntry[];
    statuses: readonly TeamStatusEntry[];
    labels: readonly TeamLabelEntry[];
    projects: readonly TeamProjectEntry[];
  },
): void {
  spaceCatalogs.set({
    ...spaceCatalogs(),
    [spaceId]: {
      members: indexById(payload.members),
      employees: indexById(payload.employees),
      squads: indexById(payload.squads),
      statuses: indexById(payload.statuses),
      labels: indexById(payload.labels),
      projects: indexById(payload.projects),
      updatedAt: Date.now(),
    },
  });
}

export function getSpaceCatalog(spaceId?: string | null): SpaceCatalogData {
  if (!spaceId) return EMPTY_CATALOG;
  return spaceCatalogs()[spaceId] ?? EMPTY_CATALOG;
}

/**
 * ADR-0030: Resolve display name by actor ID from space dictionary first;
 * fall back to payload snapshot only when actor is absent (deleted/external).
 */
export function resolveActorName(
  spaceId: string | undefined | null,
  actorType: "member" | "employee" | "squad" | "system" | undefined,
  actorId?: string | null,
  fallbackSnapshot?: string | null,
): string {
  const catalog = getSpaceCatalog(spaceId);
  if (actorId) {
    if (actorType === "employee") {
      const emp = catalog.employees[actorId];
      if (emp) return emp.display_name || emp.name;
    } else if (actorType === "squad") {
      const sq = catalog.squads[actorId];
      if (sq) return sq.name;
    } else if (actorType === "member") {
      const mem = catalog.members[actorId];
      if (mem) return mem.display_name || mem.name;
    }
  }
  if (fallbackSnapshot && fallbackSnapshot.trim()) return fallbackSnapshot.trim();
  if (actorType === "system") return "System";
  return actorId || "Member";
}

const refreshTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Coalesces `display:changed` bursts within 1s before reloading the space catalog. */
export function scheduleDisplayRefresh(spaceId: string, loader: () => Promise<void>, delayMs = 1000): void {
  const prev = refreshTimers.get(spaceId);
  if (prev) clearTimeout(prev);
  const timer = setTimeout(() => {
    refreshTimers.delete(spaceId);
    void loader();
  }, delayMs);
  refreshTimers.set(spaceId, timer);
}

export function clearDisplayRefreshTimers(): void {
  for (const t of refreshTimers.values()) clearTimeout(t);
  refreshTimers.clear();
}
