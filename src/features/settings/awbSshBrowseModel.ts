/**
 * Pure directory-browser helpers and modal state for `AwbSshBrowseDialog` (M5 Batch 3).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/awbSshBrowse.ts`
 *   - `client/apps/desktop/src/renderer/components/settings/AwbSshBrowseDialog.tsx`
 */
import { signal } from "nsh";

export interface AwbSshBrowseEntry {
  name: string;
  kind: "dir" | "symlink";
  childPath: string;
}

export interface AwbSshListResult {
  path: string;
  entries: Array<{ name?: unknown; type?: unknown }>;
}

export interface AwbSshBrowseHost {
  id: string;
  host: string;
  port: number;
  user: string;
  projects: Array<{ dir: string }>;
}

export interface AwbSshBrowsePickerConfig {
  title: string;
  hint: string;
  confirmLabel: string;
  initialPath: string;
  list: (path: string) => Promise<unknown>;
  select: (path: string) => void;
}

export interface AwbSshBrowseDialogState {
  open: boolean;
  host: AwbSshBrowseHost | null;
  hosts?: AwbSshBrowseHost[];
  picker?: AwbSshBrowsePickerConfig;
}

export const awbSshBrowseDialogState = signal<AwbSshBrowseDialogState>({
  open: false,
  host: null,
});

export const awbSshBrowseBusy = signal<boolean>(false);

export function openAwbSshBrowseDialog(params: {
  host: AwbSshBrowseHost | null;
  hosts?: AwbSshBrowseHost[];
  picker?: AwbSshBrowsePickerConfig;
}): void {
  awbSshBrowseDialogState.set({
    open: true,
    host: params.host,
    hosts: params.hosts,
    picker: params.picker,
  });
}

export function closeAwbSshBrowseDialog(force = false): void {
  if (!force && awbSshBrowseBusy()) return;
  awbSshBrowseBusy.set(false);
  awbSshBrowseDialogState.set({ open: false, host: null });
}

export function isHiddenName(name: string): boolean {
  return name.startsWith(".") && name !== "." && name !== "..";
}

export function normalizeProjectDir(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) return "";
  if (trimmed === "/") return "/";
  return trimmed.replace(/\/+$/, "");
}

export function posixJoinPath(dir: string, name: string): string {
  const base = normalizeProjectDir(dir) || "/";
  if (base === "/") return `/${name}`;
  return `${base}/${name}`;
}

export function alreadyAdded(existing: readonly string[], path: string): boolean {
  const target = normalizeProjectDir(path);
  if (!target) return false;
  return existing.some((dir) => normalizeProjectDir(dir) === target);
}

/** Upstream `awbSshBrowse.ts:41-47`. */
export function parentOf(path: string): string | null {
  const current = normalizeProjectDir(path) || "/";
  if (current === "/") return null;
  const idx = current.lastIndexOf("/");
  if (idx < 0) return null;
  const parent = idx === 0 ? "/" : current.slice(0, idx);
  if (!parent || parent === current) return null;
  return parent;
}

/** Upstream `awbSshBrowse.ts:49-67` (accepts both `"link"` and `"symlink"` from node RPC). */
export function filterBrowsableEntries(
  entries: ReadonlyArray<{ name?: unknown; type?: unknown }>,
  resolvedPath: string,
  showHidden: boolean,
): AwbSshBrowseEntry[] {
  const out: AwbSshBrowseEntry[] = [];
  for (const entry of entries) {
    const name = String(entry?.name ?? "").trim();
    if (!name || name === "." || name === "..") continue;
    const rawType = entry?.type;
    if (rawType !== "dir" && rawType !== "link" && rawType !== "symlink") continue;
    if (!showHidden && isHiddenName(name)) continue;
    out.push({
      name,
      kind: rawType === "link" || rawType === "symlink" ? "symlink" : "dir",
      childPath: posixJoinPath(resolvedPath, name),
    });
  }
  return out;
}

/** Upstream `awbSshBrowse.ts:69-75`. */
export function parseSshListResult(raw: unknown, fallbackPath: string): AwbSshListResult {
  const rec = raw && typeof raw === "object" ? (raw as { path?: unknown; entries?: unknown }) : {};
  return {
    path: String(rec.path ?? fallbackPath),
    entries: Array.isArray(rec.entries) ? (rec.entries as AwbSshListResult["entries"]) : [],
  };
}

/** Upstream `awbSshBrowse.ts:89-110`. */
export function parseAwbSshBrowseHosts(raw: unknown): AwbSshBrowseHost[] {
  const rec = raw && typeof raw === "object" ? (raw as { hosts?: unknown }) : {};
  const list = Array.isArray(rec.hosts) ? rec.hosts : [];
  const hosts: AwbSshBrowseHost[] = [];
  for (const item of list) {
    const id = String((item as { id?: unknown })?.id ?? "").trim();
    if (!id) continue;
    const projects = Array.isArray((item as { projects?: unknown })?.projects)
      ? ((item as { projects?: unknown }).projects as Array<Record<string, unknown>>)
          .map((p) => ({ dir: String(p?.dir ?? "").trim() }))
          .filter((p) => p.dir)
      : [];
    hosts.push({
      id,
      host: String((item as { host?: unknown })?.host ?? "").trim(),
      port: Number((item as { port?: unknown })?.port ?? 22),
      user: String((item as { user?: unknown })?.user ?? "").trim(),
      projects,
    });
  }
  return hosts;
}

/** Resolves initial selected host ID matching upstream `AwbSshBrowseDialog.tsx:128-129`. */
export function resolveInitialBrowseHostId(
  host: AwbSshBrowseHost | null,
  hosts?: readonly AwbSshBrowseHost[],
): string {
  const hostList = hosts && hosts.length > 0 ? hosts : host ? [host] : [];
  const pickHost = Boolean(hosts && hosts.length > 1 && !host);
  return !pickHost ? (host?.id ?? hostList[0]?.id ?? "") : "";
}
