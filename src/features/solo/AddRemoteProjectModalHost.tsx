import {
  AddRemoteProjectDialog,
  type AddRemoteProjectAdapter,
} from "../../components/new-chat/AddRemoteProjectDialog";
import { posixJoin } from "../../components/new-chat/composerPalettesModel";
import { buildSshProjectWorkingDir } from "../../protocol/awbProfile";
import {
  addSshProject,
  connectionMode,
  credentials,
  openSettingsAt,
  refreshCurrentCredentials,
  selectWorkspace,
  sessions,
  sshHosts,
  workspaces,
} from "../../state/appStore";
import { addRemoteProjectBusy, addRemoteProjectModalOpen } from "../../state/m3Store";
import { registerSshProjectAction } from "../../state/p2NodeStore";
import {
  browseSshRemoteDir,
  mkdirSshRemotePath,
  statSshRemotePath,
  type SshBrowseEntry,
} from "../../transport/nodeM3Client";

const DEMO_SSH_TREE: Record<string, Array<{ name: string; kind: "dir" | "symlink" }>> = {
  "/home/dev": [
    { name: "projects", kind: "dir" },
    { name: "workspace-link", kind: "symlink" },
  ],
  "/home/dev/projects": [
    { name: "api-gateway", kind: "dir" },
    { name: "beatrice-agent", kind: "dir" },
  ],
  "/srv": [
    { name: "beatrice", kind: "dir" },
    { name: "staging", kind: "dir" },
  ],
  "/": [
    { name: "home", kind: "dir" },
    { name: "srv", kind: "dir" },
  ],
};

function createRemoteBrowseAdapter(): AddRemoteProjectAdapter {
  const demoCreatedDirs = new Set<string>();

  return {
    async listDir(hostId, targetPath) {
      const mode = connectionMode();
      const creds = credentials();
      if (mode === "real" && creds) {
        return browseSshRemoteDir(creds, hostId, targetPath, refreshCurrentCredentials);
      }
      const clean = targetPath.trim();
      const resolvedPath = clean === "~" || clean === "~/" || !clean ? "/home/dev" : clean.replace(/\/+$/, "") || "/";
      const rows = DEMO_SSH_TREE[resolvedPath] ?? [];
      const entries: SshBrowseEntry[] = rows.map((r) => ({
        name: r.name,
        kind: r.kind,
        childPath: posixJoin(resolvedPath, r.name),
      }));
      return { resolvedPath, entries };
    },

    async statPath(hostId, targetPath) {
      const mode = connectionMode();
      const creds = credentials();
      if (mode === "real" && creds) {
        return statSshRemotePath(creds, hostId, targetPath, refreshCurrentCredentials);
      }
      const clean = targetPath.trim().replace(/\/+$/, "") || "/";
      const resolvedPath = clean === "~" ? "/home/dev" : clean;
      if (resolvedPath === "/etc/hosts" || resolvedPath.endsWith(".txt")) {
        return { kind: "file", resolvedPath };
      }
      if (
        DEMO_SSH_TREE[resolvedPath] ||
        resolvedPath === "/srv/beatrice" ||
        resolvedPath === "/srv/staging" ||
        resolvedPath === "/home/dev/projects/api-gateway" ||
        resolvedPath === "/home/dev/projects/beatrice-agent" ||
        demoCreatedDirs.has(resolvedPath)
      ) {
        return { kind: "dir", resolvedPath };
      }
      return { kind: "missing", resolvedPath };
    },

    async mkdirP(hostId, targetPath) {
      const mode = connectionMode();
      const creds = credentials();
      if (mode === "real" && creds) {
        return mkdirSshRemotePath(creds, hostId, targetPath, refreshCurrentCredentials);
      }
      const resolvedPath = targetPath.trim().replace(/\/+$/, "") || "/";
      demoCreatedDirs.add(resolvedPath);
      return { resolvedPath };
    },
  };
}

/** Root modal host wiring `AddRemoteProjectDialog` to Server-managed SSH hosts & `ssh_project_add`. */
export function AddRemoteProjectModalHost() {
  const adapter = createRemoteBrowseAdapter();

  return (
    <AddRemoteProjectDialog
      open={addRemoteProjectModalOpen}
      onOpenChange={(next) => {
        if (!next && addRemoteProjectBusy()) return;
        addRemoteProjectModalOpen.set(next);
      }}
      onBusyChange={(nextBusy) => addRemoteProjectBusy.set(nextBusy)}
      hosts={sshHosts}
      workspaces={workspaces}
      sessions={sessions}
      adapter={adapter}
      onOpenRemoteSettings={() => openSettingsAt("remote-control")}
      onProjectAdded={async ({ hostId, path }) => {
        await registerSshProjectAction(
          connectionMode(),
          credentials(),
          hostId,
          path,
          refreshCurrentCredentials,
        );
        const targetUri = buildSshProjectWorkingDir(hostId, path);
        const existing = workspaces().find((w) => w.rootUri === targetUri);
        if (existing) {
          selectWorkspace(existing.id);
        } else {
          addSshProject(hostId, path);
        }
      }}
    />
  );
}
