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
import {
  buildClaudeCustomMcpWire,
  buildCodexCustomMcpConfigOverrides,
  type CustomMcpServerConfig,
} from "../state/settingsP1Store";
import { probeImageToolAttach } from "../transport/nodeP2Client";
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
  customMcpServers?: readonly CustomMcpServerConfig[];
  forkSession?: boolean;
  resumeSessionAt?: string | null;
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

    const common = {
      creds: params.creds,
      awbSessionId: serverSessionId,
      cwd,
      model: params.session.model,
      permissionMode: params.session.permissionMode,
      resumeId: params.session.resumeId,
      forkSession: params.forkSession,
      resumeSessionAt: params.resumeSessionAt,
      effort: params.session.effort,
      fastMode: params.session.fastMode,
      userSystemPrompt: params.userSystemPrompt,
      refreshToken: params.refreshToken,
      onConnectionState: params.onConnectionState,
      onEvent: (ev: AgentEvent) => {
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
    };

    if (params.session.engine === "codex") {
      handle = await startCodexRuntime({
        ...common,
        configOverrides: params.customMcpServers?.length
          ? buildCodexCustomMcpConfigOverrides(params.customMcpServers)
          : undefined,
      });
    } else {
      const mergedMcp: Record<string, Record<string, unknown>> = params.customMcpServers?.length
        ? { ...buildClaudeCustomMcpWire(params.customMcpServers) }
        : {};
      const imgProbe = await probeImageToolAttach(params.creds, params.refreshToken).catch(() => ({
        available: false,
      }));
      if (imgProbe.available && serverSessionId) {
        mergedMcp.beatrice_image = {
          type: "stdio",
          command: "python3",
          args: ["/opt/awb/libexec/awb-image-mcp.py", "--session", serverSessionId],
        };
      }
      handle = await startClaudeRuntime({
        ...common,
        mcpServers: Object.keys(mergedMcp).length > 0 ? mergedMcp : undefined,
      });
    }
    liveRuntimes.set(params.session.id, handle);
  }

  await handle.send(params.text);
}

export async function steerLiveAgent(sessionId: string, text: string): Promise<void> {
  const handle = liveRuntimes.get(sessionId);
  if (!handle) {
    throw new Error("No active live turn to steer");
  }
  await handle.steer(text);
}

export async function rewindLiveAgentFiles(
  sessionId: string,
  userUuid: string,
  dryRun: boolean,
): Promise<{
  canRewind: boolean;
  error?: string;
  filesChanged?: string[];
  insertions?: number;
  deletions?: number;
}> {
  const handle = liveRuntimes.get(sessionId);
  if (!handle?.rewindFiles) {
    return { canRewind: false, error: "Live runtime does not support query/rewindFiles" };
  }
  return handle.rewindFiles(userUuid, dryRun);
}

export async function stopLiveAgentTask(sessionId: string, taskId: string): Promise<void> {
  const handle = liveRuntimes.get(sessionId);
  if (handle?.stopTask) {
    await handle.stopTask(taskId).catch(() => undefined);
  }
}

export async function closeLiveAgent(sessionId: string): Promise<void> {
  const handle = liveRuntimes.get(sessionId);
  if (handle) {
    liveRuntimes.delete(sessionId);
    await handle.close().catch(() => undefined);
  }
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
