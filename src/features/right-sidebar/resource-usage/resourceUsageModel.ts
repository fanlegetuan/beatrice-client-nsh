/**
 * Pure model for `ResourceUsageBody` (M4 Batch 3).
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/resource-usage/ResourceUsageBody.tsx`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/resource-usage/resource-usage.css`
 *
 * AWB red-line compliance:
 *   - Strictly omits upstream Pi engine (`agent-pi`) per AWB-隐藏清单.md.
 *   - Remote AWB/SSH sessions fail closed (`isResourceUsageLocalSession` returns `false`), matching
 *     upstream `ResourceUsageBody.tsx:439-454`.
 */
import type { IconName } from "../../../components/Icon";
import { tr, trVars } from "../../../i18n";
import type { BeatriceColorKey } from "../../../theme/generated-themes";
import type { ConnectionMode } from "../../../transport/types";

/** Upstream `resource-usage.css:4,48,115,264` exact geometry constants (px). */
export const RESOURCE_USAGE_NARROW_BREAKPOINT = 360;
export const RESOURCE_USAGE_HEADER_HEIGHT = 32;
export const RESOURCE_USAGE_FOOTER_HEIGHT = 44;
export const RESOURCE_USAGE_ROW_MIN_HEIGHT = 42;
export const RESOURCE_USAGE_SECTION_HEIGHT = 28;

export type ProcessUsageKind =
  | "main"
  | "renderer"
  | "gpu"
  | "utility"
  | "agent-claude"
  | "agent-codex";

export type ProcessAgentRole = "task-host" | "control-plane-service";

export interface ProcessUsageEntry {
  pid: number;
  kind: ProcessUsageKind;
  label?: string;
  agentRole?: ProcessAgentRole;
  cpuPercent: number;
  memoryKb: number;
  processCount: number;
  terminable: boolean;
  processInstanceId?: string;
}

export interface ProcessMonitorSample {
  sampledAt: number;
  entries: ProcessUsageEntry[];
}

export type ResourceSortKey = "name" | "cpu" | "memory" | "pid";
export type ResourceSortDirection = "asc" | "desc";

export interface ResourceSortState {
  key: ResourceSortKey;
  direction: ResourceSortDirection;
}

const AGENT_DISPLAY_NAME: Record<"agent-claude" | "agent-codex", string> = {
  "agent-claude": "Claude Code",
  "agent-codex": "Codex",
};

const UTILITY_LABEL_KEY: Record<string, string> = {
  "audio.mojom.AudioService": "audio",
  "network.mojom.NetworkService": "network",
  "storage.mojom.StorageService": "storage",
  "video_capture.mojom.VideoCaptureService": "videoCapture",
};

/** Upstream `ResourceUsageBody.tsx:36-44`: semantic icon per process kind. */
export function processKindIconName(kind: ProcessUsageKind): IconName {
  switch (kind) {
    case "main":
      return "app-window";
    case "renderer":
      return "panels-top-left";
    case "gpu":
      return "cpu";
    case "utility":
      return "cog";
    case "agent-claude":
    case "agent-codex":
      return "bot";
  }
}

/** Upstream `resource-usage.css:141-163`: semantic themeColor key per process kind & agent role. */
export function processKindColorKey(entry: Pick<ProcessUsageEntry, "kind" | "agentRole">): BeatriceColorKey {
  if (entry.agentRole === "control-plane-service") return "process-agent-service-icon";
  if (entry.kind.startsWith("agent-")) return "process-agent-task-icon";
  switch (entry.kind) {
    case "main":
      return "process-main-icon";
    case "renderer":
      return "process-renderer-icon";
    case "gpu":
      return "process-gpu-icon";
    case "utility":
      return "process-utility-icon";
    default:
      return "text-secondary";
  }
}

/** Upstream `ResourceUsageBody.tsx:59-61`: 1 decimal under 10%, integer at >= 10%. */
export function formatProcessCpu(cpuPercent: number): string {
  const safe = Number.isFinite(cpuPercent) && cpuPercent >= 0 ? cpuPercent : 0;
  return `${safe >= 10 ? Math.round(safe) : safe.toFixed(1)}%`;
}

/** Upstream `ResourceUsageBody.tsx:63-66`: GB at >= 1024 MB, otherwise rounded MB. */
export function formatProcessMemory(memoryKb: number): string {
  const safe = Number.isFinite(memoryKb) && memoryKb >= 0 ? memoryKb : 0;
  if (safe >= 1024 * 1024) return `${(safe / 1024 / 1024).toFixed(1)} GB`;
  return `${Math.round(safe / 1024)} MB`;
}

/** Upstream `ResourceUsageBody.tsx:68-83`. */
export function resolveProcessEntryName(entry: ProcessUsageEntry): string {
  if (entry.kind === "agent-codex") {
    if (entry.agentRole === "task-host") {
      return tr("rightSidebar.resourceUsage.agentRoles.codexTask");
    }
    if (entry.agentRole === "control-plane-service") {
      return tr("rightSidebar.resourceUsage.agentRoles.codexService");
    }
  }
  if (entry.kind === "agent-claude" || entry.kind === "agent-codex") {
    return AGENT_DISPLAY_NAME[entry.kind];
  }
  if (entry.kind === "utility" && entry.label) {
    const serviceKey = UTILITY_LABEL_KEY[entry.label];
    if (serviceKey) return tr(`rightSidebar.resourceUsage.services.${serviceKey}`, entry.label);
  }
  return entry.label ?? tr(`rightSidebar.resourceUsage.kinds.${entry.kind}`, entry.kind);
}

/** Upstream `ResourceUsageBody.tsx:85-103`. */
export function resolveProcessEntryDetails(entry: ProcessUsageEntry): string | null {
  if (entry.kind.startsWith("agent-")) {
    const processCount =
      entry.processCount > 1
        ? trVars("rightSidebar.resourceUsage.processCount", { count: entry.processCount })
        : null;
    if (entry.agentRole === "task-host") {
      const role = tr("rightSidebar.resourceUsage.agentRoleDetails.task");
      return processCount ? `${role} · ${processCount}` : role;
    }
    if (entry.agentRole === "control-plane-service") {
      const role = tr("rightSidebar.resourceUsage.agentRoleDetails.service");
      return processCount ? `${role} · ${processCount}` : role;
    }
    return processCount;
  }
  return entry.label ? tr(`rightSidebar.resourceUsage.kinds.${entry.kind}`, entry.kind) : null;
}

/** Upstream `ResourceUsageBody.tsx:105-119`: deterministic sort with PID tie-breaker. */
export function compareProcessEntries(
  a: ProcessUsageEntry,
  b: ProcessUsageEntry,
  key: ResourceSortKey,
  direction: ResourceSortDirection,
): number {
  let value = 0;
  if (key === "name") {
    value = resolveProcessEntryName(a).localeCompare(resolveProcessEntryName(b));
  } else if (key === "cpu") {
    value = a.cpuPercent - b.cpuPercent;
  } else if (key === "memory") {
    value = a.memoryKb - b.memoryKb;
  } else if (key === "pid") {
    value = a.pid - b.pid;
  }
  if (value === 0) value = a.pid - b.pid;
  return direction === "asc" ? value : -value;
}

/** Upstream `ResourceUsageBody.tsx:281-289`: clicking active column flips direction; name defaults asc, numeric desc. */
export function toggleResourceSort(
  current: ResourceSortState,
  key: ResourceSortKey,
): ResourceSortState {
  return {
    key,
    direction:
      current.key === key
        ? current.direction === "asc"
          ? "desc"
          : "asc"
        : key === "name"
          ? "asc"
          : "desc",
  };
}

/** Splits and sorts a process snapshot into `agents` and `app` sections (`ResourceUsageBody.tsx:268-276`). */
export function partitionProcessEntries(
  entries: readonly ProcessUsageEntry[],
  sort: ResourceSortState,
): { agents: ProcessUsageEntry[]; app: ProcessUsageEntry[] } {
  const sorter = (a: ProcessUsageEntry, b: ProcessUsageEntry) =>
    compareProcessEntries(a, b, sort.key, sort.direction);
  return {
    agents: entries.filter((e) => e.kind.startsWith("agent-")).sort(sorter),
    app: entries.filter((e) => !e.kind.startsWith("agent-")).sort(sorter),
  };
}

/**
 * Upstream `ResourceUsageBody.tsx:439`: processMonitor only samples local desktop processes;
 * remote AWB/SSH sessions fail closed so remote users never mistake local processes for node processes.
 */
export function isResourceUsageLocalSession(input: {
  mode: ConnectionMode;
  workdir?: string | null;
}): boolean {
  if (input.mode === "real") return false;
  if (input.workdir && input.workdir.startsWith("ssh://")) return false;
  return true;
}

/** Deterministic local Demo sample matching Claude/Codex + App process rows. */
export function createDemoProcessMonitorSample(): ProcessMonitorSample {
  return {
    sampledAt: Date.now(),
    entries: [
      {
        pid: 41204,
        kind: "agent-claude",
        agentRole: "task-host",
        cpuPercent: 14.4,
        memoryKb: 428 * 1024,
        processCount: 3,
        terminable: true,
        processInstanceId: "demo-claude-1",
      },
      {
        pid: 41318,
        kind: "agent-codex",
        agentRole: "control-plane-service",
        cpuPercent: 2.3,
        memoryKb: 184 * 1024,
        processCount: 1,
        terminable: false,
        processInstanceId: "demo-codex-svc",
      },
      {
        pid: 10842,
        kind: "main",
        cpuPercent: 1.8,
        memoryKb: 162 * 1024,
        processCount: 1,
        terminable: false,
      },
      {
        pid: 10890,
        kind: "renderer",
        cpuPercent: 4.6,
        memoryKb: 1_240_000,
        processCount: 1,
        terminable: false,
      },
      {
        pid: 10912,
        kind: "gpu",
        cpuPercent: 3.1,
        memoryKb: 215 * 1024,
        processCount: 1,
        terminable: false,
      },
      {
        pid: 10955,
        kind: "utility",
        label: "network.mojom.NetworkService",
        cpuPercent: 0.4,
        memoryKb: 64 * 1024,
        processCount: 1,
        terminable: false,
      },
    ],
  };
}
