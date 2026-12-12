import { awbServerWorkdir, parseAwbWorkdir, parseSshProjectWorkingDir } from "../protocol/awbProfile";
import { liveSessionNeedsModelRebuild } from "../protocol/sessionModelStale";
import {
  createNodeSession,
  createNodeWorkspace,
  getNodeWorkspace,
  setNodeSessionResume,
  setSshTarget,
  type RefreshTokenFn,
} from "../transport/nodeClient";
import type { AwbSessionCredentials, PermissionMode, SoloSessionItem } from "../transport/types";
import { startClaudeRuntime } from "./claudeRuntime";
import { startCodexRuntime } from "./codexRuntime";
import type { AgentApprovalResolution, AgentEvent, AgentRuntimeHandle } from "./types";

const liveRuntimes = new Map<string, AgentRuntimeHandle>();

async function ensureServerCwd(
  creds: AwbSessionCredentials,
  rootUri: string,
  awbSessionId: string,
  refreshToken?: RefreshTokenFn,
): Promise<string> {
  const ssh = parseSshProjectWorkingDir(rootUri);
  const serverWorkdir = awbServerWorkdir(rootUri);
  const { workspace, rel } = parseAwbWorkdir(serverWorkdir);

  let wsInfo: { path: string };
  try {
    wsInfo = await getNodeWorkspace(creds, workspace, refreshToken);
  } catch {
    await createNodeWorkspace(creds, workspace, refreshToken);
    wsInfo = await getNodeWorkspace(creds, workspace, refreshToken);
  }

  if (ssh) {
    await setSshTarget(
      creds,
      { sessionId: awbSessionId, host: ssh.host, cwd: ssh.dir },
      refreshToken,
    ).catch(() => undefined);
  }

  return rel ? `${wsInfo.path.replace(/\/+$/, "")}/${rel}` : wsInfo.path;
}

export async function dispatchRealAgentTurn(params: {
  creds: AwbSessionCredentials;
  session: SoloSessionItem;
  workspaceRootUri: string;
  catalogIds: readonly string[];
  text: string;
  userSystemPrompt?: string;
  refreshToken?: RefreshTokenFn;
  onConnectionState?: (state: "connected" | "reconnecting" | "offline") => void;
  onSessionBound: (patch: { serverSessionId: string; resumeId?: string | null }) => void;
  onEvent: (event: AgentEvent) => void;
}): Promise<void> {
  let handle = liveRuntimes.get(params.session.id);

  if (handle) {
    const staleModel = liveSessionNeedsModelRebuild({
      liveModel: handle.appliedModel,
      desiredModel: params.session.model,
      catalogIds: params.catalogIds,
    });
    if (handle.engine !== params.session.engine || staleModel) {
      liveRuntimes.delete(params.session.id);
      await handle.close().catch(() => undefined);
      handle = undefined;
    }
  }

  if (!handle) {
    const { workspace } = parseAwbWorkdir(awbServerWorkdir(params.workspaceRootUri));
    let serverSessionId = params.session.serverSessionId;
    if (!serverSessionId) {
      const created = await createNodeSession(
        params.creds,
        { workspace, title: params.session.title, engine: params.session.engine },
        params.refreshToken,
      );
      serverSessionId = created.id;
      params.onSessionBound({ serverSessionId, resumeId: params.session.resumeId });
    }

    const cwd = await ensureServerCwd(
      params.creds,
      params.workspaceRootUri,
      serverSessionId,
      params.refreshToken,
    );

    const startFn =
      params.session.engine === "codex" ? startCodexRuntime : startClaudeRuntime;

    handle = await startFn({
      creds: params.creds,
      awbSessionId: serverSessionId,
      cwd,
      model: params.session.model,
      permissionMode: params.session.permissionMode,
      resumeId: params.session.resumeId,
      effort: params.session.effort,
      fastMode: params.session.fastMode,
      userSystemPrompt: params.userSystemPrompt,
      refreshToken: params.refreshToken,
      onConnectionState: params.onConnectionState,
      onEvent: (ev) => {
        if (ev.type === "session_ready" && ev.resumeId && serverSessionId) {
          params.onSessionBound({ serverSessionId, resumeId: ev.resumeId });
          void setNodeSessionResume(
            params.creds,
            serverSessionId,
            ev.resumeId,
            params.refreshToken,
          ).catch(() => undefined);
        } else if (ev.type === "closed") {
          if (liveRuntimes.get(params.session.id) === handle) {
            liveRuntimes.delete(params.session.id);
          }
        }
        params.onEvent(ev);
      },
    });
    liveRuntimes.set(params.session.id, handle);
  }

  await handle.send(params.text);
}

export async function interruptLiveAgent(sessionId: string): Promise<void> {
  const handle = liveRuntimes.get(sessionId);
  if (handle) await handle.interrupt().catch(() => undefined);
}

export async function setLivePermissionMode(sessionId: string, mode: PermissionMode): Promise<void> {
  const handle = liveRuntimes.get(sessionId);
  if (handle) await handle.setPermissionMode(mode).catch(() => undefined);
}

export async function resolveLiveApproval(
  sessionId: string,
  requestId: string,
  resolution: AgentApprovalResolution,
): Promise<void> {
  const handle = liveRuntimes.get(sessionId);
  if (handle) await handle.resolveApproval(requestId, resolution);
}

export async function closeAllLiveAgents(): Promise<void> {
  const entries = [...liveRuntimes.values()];
  liveRuntimes.clear();
  await Promise.all(entries.map((h) => h.close().catch(() => undefined)));
}
