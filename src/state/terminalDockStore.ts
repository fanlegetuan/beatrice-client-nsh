import { Storage, signal } from "nsh";
import { parseAwbWorkdir, parseSshProjectWorkingDir } from "../protocol/awbProfile";

const TERMINAL_DOCK_MODE_KEY = "beatrice.terminal.dockMode";

export type TerminalDockMode = "sidebar" | "bottom";

export interface WorkspaceTerminalTab {
  id: string;
  workspaceKey: string;
  status: "connecting" | "ready" | "exited" | "error";
  pid?: number;
  exitCode?: number | null;
  exitReason?: "capacity" | null;
  statusMessage: string;
  restartNonce: number;
}

/** Computes workspace-scoped terminal bucket key matching Beatrice `shared/terminalWorkspace.ts`. */
export function terminalWorkspaceKey(rootUri: string): string {
  const ssh = parseSshProjectWorkingDir(rootUri);
  if (ssh) {
    const cleanDir = ssh.dir.replace(/\/+$/, "") || "/";
    return `ssh://${ssh.host}${cleanDir.startsWith("/") ? cleanDir : `/${cleanDir}`}`;
  }
  const { workspace } = parseAwbWorkdir(rootUri);
  return `awb://${workspace}`;
}

export const terminalDockMode = signal<TerminalDockMode>("sidebar");
export const terminalTabsByWorkspace = signal<Record<string, WorkspaceTerminalTab[]>>({});
export const activeTerminalTabByWorkspace = signal<Record<string, string>>({});

void Storage.getItem(TERMINAL_DOCK_MODE_KEY)
  .then((saved) => {
    if (saved === "bottom" || saved === "sidebar") terminalDockMode.set(saved);
  })
  .catch(() => undefined);

export function setTerminalDockMode(mode: TerminalDockMode): void {
  terminalDockMode.set(mode);
  void Storage.setItem(TERMINAL_DOCK_MODE_KEY, mode).catch(() => undefined);
}

export function ensureWorkspaceTerminalTab(workspaceKey: string): WorkspaceTerminalTab {
  const list = terminalTabsByWorkspace()[workspaceKey] ?? [];
  if (list.length > 0) {
    const activeId = activeTerminalTabByWorkspace()[workspaceKey];
    const hit = list.find((t) => t.id === activeId) ?? list[0];
    if (activeId !== hit.id) {
      activeTerminalTabByWorkspace.set({
        ...activeTerminalTabByWorkspace(),
        [workspaceKey]: hit.id,
      });
    }
    return hit;
  }
  return addWorkspaceTerminalTab(workspaceKey);
}

export function addWorkspaceTerminalTab(workspaceKey: string): WorkspaceTerminalTab {
  const id = `wst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const tab: WorkspaceTerminalTab = {
    id,
    workspaceKey,
    status: "connecting",
    statusMessage: "Initializing PTY…",
    restartNonce: 0,
  };
  const current = terminalTabsByWorkspace()[workspaceKey] ?? [];
  terminalTabsByWorkspace.set({
    ...terminalTabsByWorkspace(),
    [workspaceKey]: [...current, tab],
  });
  activeTerminalTabByWorkspace.set({
    ...activeTerminalTabByWorkspace(),
    [workspaceKey]: id,
  });
  return tab;
}

export function selectWorkspaceTerminalTab(workspaceKey: string, tabId: string): void {
  activeTerminalTabByWorkspace.set({
    ...activeTerminalTabByWorkspace(),
    [workspaceKey]: tabId,
  });
}

export function updateWorkspaceTerminalTab(
  workspaceKey: string,
  tabId: string,
  updater: (tab: WorkspaceTerminalTab) => WorkspaceTerminalTab,
): void {
  const list = terminalTabsByWorkspace()[workspaceKey] ?? [];
  terminalTabsByWorkspace.set({
    ...terminalTabsByWorkspace(),
    [workspaceKey]: list.map((t) => (t.id === tabId ? updater(t) : t)),
  });
}

export function restartWorkspaceTerminalTab(workspaceKey: string, tabId: string): void {
  updateWorkspaceTerminalTab(workspaceKey, tabId, (tab) => ({
    ...tab,
    status: "connecting",
    exitCode: undefined,
    exitReason: null,
    statusMessage: "Restarting PTY…",
    restartNonce: tab.restartNonce + 1,
  }));
}

export function closeWorkspaceTerminalTab(workspaceKey: string, tabId: string): void {
  const list = terminalTabsByWorkspace()[workspaceKey] ?? [];
  const next = list.filter((t) => t.id !== tabId);
  terminalTabsByWorkspace.set({
    ...terminalTabsByWorkspace(),
    [workspaceKey]: next,
  });
  if (activeTerminalTabByWorkspace()[workspaceKey] === tabId) {
    const fallback = next[next.length - 1]?.id ?? "";
    activeTerminalTabByWorkspace.set({
      ...activeTerminalTabByWorkspace(),
      [workspaceKey]: fallback,
    });
  }
}

export function clearAllWorkspaceTerminals(): void {
  terminalTabsByWorkspace.set({});
  activeTerminalTabByWorkspace.set({});
}
