import { signal } from "nsh";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import {
  createProjectResource,
  createProjectResourceFolder,
  deleteProjectResource,
  deleteProjectResourceFile,
  fetchProjectDeletedFiles,
  fetchProjectFileHistory,
  fetchProjectResources,
  listProjectResourceFiles,
  moveProjectResourceFile,
  restoreProjectFileVersion,
  type ProjectCloudFileEntry,
  type ProjectFileVersionItem,
  type TeamProjectResource,
} from "../../transport/teamP1Client";
import type { AwbSessionCredentials, ConnectionMode } from "../../transport/types";

export const projectResourcesByProject = signal<Record<string, TeamProjectResource[]>>({});
export const projectFilesByResource = signal<Record<string, ProjectCloudFileEntry[]>>({});
export const projectFileHistory = signal<ProjectFileVersionItem[]>([]);
export const projectDeletedFiles = signal<ProjectFileVersionItem[]>([]);

// Item 12 Signals

export function resetProjectFilesP1State(): void {
  projectResourcesByProject.set({});
  projectFilesByResource.set({});
  projectFileHistory.set([]);
  projectDeletedFiles.set([]);
}

export function seedDemoProjectFilesP1State(): void {
  projectResourcesByProject.set({
    "proj-nsh": [
      {
        id: "res-demo-shared",
        project_id: "proj-nsh",
        position: 0,
        kind: "awb",
        ref: { source: "shared" },
        label: "共享设计文档库 (Shared Cloud)",
      },
      {
        id: "res-demo-git",
        project_id: "proj-nsh",
        position: 1,
        kind: "awb",
        ref: { source: "git", git_url: "https://gitlab.internal/eng/beatrice-client-nsh.git", ref: "master" },
        label: "beatrice-client-nsh (Git)",
      },
    ],
  });
  projectFilesByResource.set({
    "res-demo-shared": [
      { path: "specs", name: "specs", kind: "dir" },
      { path: "specs/parity-matrix.md", name: "parity-matrix.md", kind: "file", size_bytes: 4120, updated_at: "10m ago" },
      { path: "release-checklist.md", name: "release-checklist.md", kind: "file", size_bytes: 1840, updated_at: "1h ago" },
    ],
    "res-demo-git": [
      { path: "src", name: "src", kind: "dir" },
      { path: "README.md", name: "README.md", kind: "file", size_bytes: 2940, updated_at: "2h ago" },
    ],
  });
}

// Actions — Item 11 (Project Cloud Files & Resources)
// ---------------------------------------------------------------------------

export async function loadProjectResourcesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const list = await fetchProjectResources(creds, projectId, refreshToken).catch(() => []);
  projectResourcesByProject.set({ ...projectResourcesByProject(), [projectId]: list });
}

export async function addProjectResourceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  payload: Parameters<typeof createProjectResource>[2],
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    const created = await createProjectResource(creds, projectId, payload, refreshToken);
    const cur = projectResourcesByProject()[projectId] ?? [];
    projectResourcesByProject.set({ ...projectResourcesByProject(), [projectId]: [...cur, created] });
    return;
  }
  const cur = projectResourcesByProject()[projectId] ?? [];
  const next: TeamProjectResource = {
    id: `res-${Date.now()}`,
    project_id: projectId,
    position: cur.length,
    kind: payload.kind,
    ref: payload.ref as Record<string, unknown>,
    label: payload.label || (payload.kind === "ssh" ? "SSH Machine" : "Cloud Resource"),
  };
  projectResourcesByProject.set({ ...projectResourcesByProject(), [projectId]: [...cur, next] });
}

export async function removeProjectResourceAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  projectId: string,
  resourceId: string,
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "real" && creds) {
    await deleteProjectResource(creds, resourceId, refreshToken);
  }
  const cur = projectResourcesByProject()[projectId] ?? [];
  projectResourcesByProject.set({
    ...projectResourcesByProject(),
    [projectId]: cur.filter((r) => r.id !== resourceId),
  });
}

export async function loadProjectResourceFilesAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  resource: TeamProjectResource,
  relPath = "",
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (mode === "demo" || !creds) return;
  const sourceKind =
    resource.kind === "ssh"
      ? "ssh"
      : resource.ref?.source === "git" || resource.ref?.source === "new"
        ? "git"
        : "shared";
  const entries = await listProjectResourceFiles(creds, resource.id, sourceKind, relPath, refreshToken).catch(
    () => [],
  );
  projectFilesByResource.set({ ...projectFilesByResource(), [resource.id]: entries });
}

export async function mutateProjectSharedFileAction(
  mode: ConnectionMode,
  creds: AwbSessionCredentials | null,
  resourceId: string,
  op:
    | { kind: "mkdir"; path: string }
    | { kind: "move"; from: string; to: string }
    | { kind: "delete"; path: string }
    | { kind: "history"; path: string }
    | { kind: "deleted" }
    | { kind: "restore"; versionId: string },
  refreshToken?: RefreshTokenFn,
): Promise<void> {
  if (op.kind === "mkdir") {
    if (mode === "real" && creds) await createProjectResourceFolder(creds, resourceId, op.path, refreshToken);
    const cur = projectFilesByResource()[resourceId] ?? [];
    projectFilesByResource.set({
      ...projectFilesByResource(),
      [resourceId]: [{ path: op.path, name: op.path.split("/").pop() || op.path, kind: "dir" }, ...cur],
    });
  } else if (op.kind === "move") {
    if (mode === "real" && creds) await moveProjectResourceFile(creds, resourceId, op.from, op.to, refreshToken);
    const cur = projectFilesByResource()[resourceId] ?? [];
    projectFilesByResource.set({
      ...projectFilesByResource(),
      [resourceId]: cur.map((e) =>
        e.path === op.from ? { ...e, path: op.to, name: op.to.split("/").pop() || op.to } : e,
      ),
    });
  } else if (op.kind === "delete") {
    if (mode === "real" && creds) await deleteProjectResourceFile(creds, resourceId, op.path, refreshToken);
    const cur = projectFilesByResource()[resourceId] ?? [];
    projectFilesByResource.set({
      ...projectFilesByResource(),
      [resourceId]: cur.filter((e) => e.path !== op.path),
    });
  } else if (op.kind === "history") {
    if (mode === "real" && creds) {
      projectFileHistory.set(await fetchProjectFileHistory(creds, resourceId, op.path, refreshToken).catch(() => []));
    } else {
      projectFileHistory.set([
        { id: "ver-demo-2", path: op.path, action: "updated", size_bytes: 2048, created_at: "10m ago" },
        { id: "ver-demo-1", path: op.path, action: "created", size_bytes: 1024, created_at: "2h ago" },
      ]);
    }
  } else if (op.kind === "deleted") {
    if (mode === "real" && creds) {
      projectDeletedFiles.set(await fetchProjectDeletedFiles(creds, resourceId, refreshToken).catch(() => []));
    } else {
      projectDeletedFiles.set([
        { id: "del-demo-1", path: "archive/old-draft.md", action: "deleted", deleted_at: "1d ago", created_at: "3d ago" },
      ]);
    }
  } else if (op.kind === "restore") {
    if (mode === "real" && creds) await restoreProjectFileVersion(creds, resourceId, op.versionId, refreshToken);
    projectDeletedFiles.set(projectDeletedFiles().filter((d) => d.id !== op.versionId));
  }
}

// ---------------------------------------------------------------------------
