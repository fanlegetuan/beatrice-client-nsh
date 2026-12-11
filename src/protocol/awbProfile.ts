export const AWB_REMOTE_HOST_ID = "awb";
export const AWB_DEFAULT_WORKDIR = "awb://default";
export const EMPLOYEE_REMOTE_HOST_PREFIX = "awb-employee:";
export const SSH_WORKDIR_SCHEME = "ssh://";

export interface SshWorkdirTarget {
  host: string;
  dir: string;
}

export interface AwbWorkdirParts {
  workspace: string;
  rel: string;
}

export function isAwbRemoteHostId(remoteHostId?: string | null): boolean {
  return remoteHostId === AWB_REMOTE_HOST_ID || Boolean(remoteHostId?.startsWith(EMPLOYEE_REMOTE_HOST_PREFIX));
}

export function parseSshProjectWorkingDir(workingDir?: string | null): SshWorkdirTarget | null {
  if (!workingDir || !workingDir.startsWith(SSH_WORKDIR_SCHEME)) return null;
  const rest = workingDir.slice(SSH_WORKDIR_SCHEME.length);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0) return null;
  const host = rest.slice(0, slashIdx).trim();
  const dir = rest.slice(slashIdx).trim();
  if (!host || host === AWB_REMOTE_HOST_ID || !dir) return null;
  return { host, dir };
}

export function buildSshProjectWorkingDir(host: string, dir: string): string {
  const cleanHost = host.trim();
  const cleanDir = dir.trim().startsWith("/") ? dir.trim() : `/${dir.trim()}`;
  if (!cleanHost || cleanHost === AWB_REMOTE_HOST_ID) {
    throw new Error(`Invalid SSH host: ${host}`);
  }
  return `${SSH_WORKDIR_SCHEME}${cleanHost}${cleanDir}`;
}

export function reconstructSshProjectWorkingDir(
  workingDir?: string | null,
  remoteHostId?: string | null,
  deviceLinkDeviceId?: string | null,
): string | null {
  if (deviceLinkDeviceId) return null;
  if (!workingDir) return null;
  if (workingDir.startsWith(SSH_WORKDIR_SCHEME)) {
    const parsed = parseSshProjectWorkingDir(workingDir);
    return parsed ? buildSshProjectWorkingDir(parsed.host, parsed.dir) : null;
  }
  if (
    remoteHostId &&
    !isAwbRemoteHostId(remoteHostId) &&
    workingDir.startsWith("/")
  ) {
    return buildSshProjectWorkingDir(remoteHostId, workingDir);
  }
  return null;
}

export function isAwbBackedSession(
  workingDir?: string | null,
  remoteHostId?: string | null,
  deviceLinkDeviceId?: string | null,
): boolean {
  if (deviceLinkDeviceId) return false;
  if (isAwbRemoteHostId(remoteHostId)) return true;
  if (workingDir?.startsWith("awb://")) return true;
  return reconstructSshProjectWorkingDir(workingDir, remoteHostId, deviceLinkDeviceId) !== null;
}

export function isAwbBackedWorkdir(workdir?: string | null): boolean {
  return Boolean(workdir && (workdir.startsWith("awb://") || workdir.startsWith(SSH_WORKDIR_SCHEME)));
}

export function sshScratchWorkspaceName(cwd: string): string {
  const parsed = parseSshProjectWorkingDir(cwd);
  const source = parsed ? `${parsed.host}-${parsed.dir}` : cwd.replace(/^ssh:\/\//, "");
  const slug = source
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `ssh-${slug || "remote"}`;
}

export function awbServerWorkdir(workdir: string): string {
  if (workdir.startsWith("awb://")) return workdir;
  if (workdir.startsWith(SSH_WORKDIR_SCHEME)) {
    return `awb://${sshScratchWorkspaceName(workdir)}`;
  }
  return AWB_DEFAULT_WORKDIR;
}

export function awbAttachmentWorkdir(
  workingDir?: string | null,
  remoteHostId?: string | null,
  deviceLinkDeviceId?: string | null,
): string | null {
  if (deviceLinkDeviceId) return null;
  const sshDir = reconstructSshProjectWorkingDir(workingDir, remoteHostId, deviceLinkDeviceId);
  if (sshDir) {
    return `awb://${sshScratchWorkspaceName(sshDir)}`;
  }
  if (workingDir?.startsWith("awb://")) return workingDir;
  if (isAwbRemoteHostId(remoteHostId)) return workingDir || AWB_DEFAULT_WORKDIR;
  return null;
}

export function parseAwbWorkdir(workdir?: string | null): AwbWorkdirParts {
  if (!workdir || !workdir.startsWith("awb://")) {
    if (workdir?.startsWith(SSH_WORKDIR_SCHEME)) {
      return { workspace: sshScratchWorkspaceName(workdir), rel: "" };
    }
    return { workspace: "default", rel: "" };
  }
  const rest = workdir.slice("awb://".length).replace(/^\/+|\/+$/g, "");
  if (!rest) return { workspace: "default", rel: "" };
  const slashIdx = rest.indexOf("/");
  if (slashIdx < 0) return { workspace: rest, rel: "" };
  return {
    workspace: rest.slice(0, slashIdx) || "default",
    rel: rest.slice(slashIdx + 1),
  };
}

export function claudeResumeSessionId(value?: string | null): string | null {
  if (!value) return null;
  let trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "<pending>" || lower === "pending" || lower === "new") {
    return null;
  }
  for (const prefix of ["awb:", "resume_", "usage:", "sess_"]) {
    if (trimmed.startsWith(prefix)) {
      trimmed = trimmed.slice(prefix.length);
    }
  }
  return trimmed.trim() || null;
}
