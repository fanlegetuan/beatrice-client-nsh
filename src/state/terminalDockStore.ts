import { Storage, signal } from "nsh";
import { parseAwbWorkdir, parseSshProjectWorkingDir } from "../protocol/awbProfile";
import { reportSilentError } from "./diagnosticsStore";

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
  .catch((err) => reportSilentError("terminal.loadDockMode", err));

export function setTerminalDockMode(mode: TerminalDockMode): void {
  terminalDockMode.set(mode);
  void Storage.setItem(TERMINAL_DOCK_MODE_KEY, mode).catch((err) => reportSilentError("terminal.saveDockMode", err));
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

export interface RemoteTermHandle {
  write(data: string): Promise<void>;
  resize(cols: number, rows: number): Promise<void>;
  close(): Promise<void>;
}

const remoteTermsByTab = new Map<string, { sessionKey: string; handle: RemoteTermHandle }>();
const tabBufferByTab = new Map<string, string>();

export function getTabRemotePty(tabId: string): { sessionKey: string; handle: RemoteTermHandle } | undefined {
  return remoteTermsByTab.get(tabId);
}

export function setTabRemotePty(tabId: string, sessionKey: string, handle: RemoteTermHandle): void {
  const prev = remoteTermsByTab.get(tabId);
  if (prev && prev.handle !== handle) {
    void prev.handle.close().catch((err) => reportSilentError("terminal.replacePtyClose", err));
  }
  remoteTermsByTab.set(tabId, { sessionKey, handle });
}

export function deleteTabRemotePty(tabId: string): void {
  remoteTermsByTab.delete(tabId);
}

export function getTabPtyBuffer(tabId: string): string | undefined {
  return tabBufferByTab.get(tabId);
}

export function setTabPtyBuffer(tabId: string, content: string): void {
  tabBufferByTab.set(tabId, content);
}

export function appendTabPtyBuffer(tabId: string, chunk: string): void {
  const prev = tabBufferByTab.get(tabId) ?? "";
  const next = prev.length + chunk.length > 32_768 ? (prev + chunk).slice(-32_768) : prev + chunk;
  tabBufferByTab.set(tabId, next);
}

export function closeTabPty(tabId: string): void {
  const existing = remoteTermsByTab.get(tabId);
  if (existing) {
    remoteTermsByTab.delete(tabId);
    void existing.handle.close().catch((err) => reportSilentError("terminal.closePty", err));
  }
  tabBufferByTab.delete(tabId);
}

export function closeAllTerminalPtys(): void {
  for (const entry of remoteTermsByTab.values()) {
    void entry.handle.close().catch((err) => reportSilentError("terminal.closeAllPtys", err));
  }
  remoteTermsByTab.clear();
  tabBufferByTab.clear();
}

export function closeWorkspaceTerminalTab(workspaceKey: string, tabId: string): void {
  closeTabPty(tabId);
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
  closeAllTerminalPtys();
  terminalTabsByWorkspace.set({});
  activeTerminalTabByWorkspace.set({});
}
