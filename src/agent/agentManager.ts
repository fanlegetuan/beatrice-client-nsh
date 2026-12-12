import { awbServerWorkdir, parseAwbWorkdir, parseSshProjectWorkingDir } from "../protocol/awbProfile";
import { liveSessionNeedsModelRebuild, reconcileSessionModel } from "../protocol/sessionModelStale";
import {
  createNodeSession,
  createNodeWorkspace,
  getNodeSession,
  getNodeWorkspace,
  setNodeSessionEngine,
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
import { reportSilentError } from "../state/diagnosticsStore";
import { probeImageToolAttach } from "../transport/nodeP2Client";
import { startClaudeRuntime } from "./claudeRuntime";
import { startCodexRuntime } from "./codexRuntime";
import type { AgentApprovalResolution, AgentEvent, AgentRuntimeHandle } from "./types";

interface TrackedRuntime {
  handle: AgentRuntimeHandle;
  configFingerprint: string;
}

const liveRuntimes = new Map<string, TrackedRuntime>();

function normalizeWireEngine(raw: string | undefined): "claude-code" | "codex" {
  return raw === "codex" ? "codex" : "claude-code";
}

function runtimeConfigFingerprint(params: {
  effort?: string;
  fastMode?: boolean;
  userSystemPrompt?: string;
  customMcpServers?: readonly CustomMcpServerConfig[];
  workspaceRootUri: string;
}): string {
  const mcpKey = (params.customMcpServers ?? [])
    .map((m) => `${m.id}:${m.enabled}:${m.transport}:${m.url ?? ""}:${m.command ?? ""}:${m.bearerToken ?? ""}`)
    .join("|");
  return `${params.workspaceRootUri}::${params.effort ?? ""}::${Boolean(params.fastMode)}::${params.userSystemPrompt ?? ""}::${mcpKey}`;
}

export async function ensureServerCwd(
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

  if (ssh && awbSessionId) {
    await setSshTarget(
      creds,
      { sessionId: awbSessionId, host: ssh.host, cwd: ssh.dir },
      refreshToken,
    ).catch((err) => reportSilentError("agent.setSshTarget", err));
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
  onSessionBound: (patch: { serverSessionId: string; resumeId?: string | null; model?: string }) => void;
  onEvent: (event: AgentEvent) => void;
}): Promise<void> {
  const fallbackModel = reconcileSessionModel(params.session.model, params.catalogIds);
  const effectiveModel = fallbackModel ?? params.session.model;
  const desiredFingerprint = runtimeConfigFingerprint({
    effort: params.session.effort,
    fastMode: params.session.fastMode,
    userSystemPrompt: params.userSystemPrompt,
    customMcpServers: params.customMcpServers,
    workspaceRootUri: params.workspaceRootUri,
  });

  let tracked = liveRuntimes.get(params.session.id);

  if (tracked) {
    const staleModel = liveSessionNeedsModelRebuild({
      liveModel: tracked.handle.appliedModel,
      desiredModel: effectiveModel,
      catalogIds: params.catalogIds,
    });
    if (
      tracked.handle.engine !== params.session.engine ||
      staleModel ||
      tracked.configFingerprint !== desiredFingerprint
    ) {
      liveRuntimes.delete(params.session.id);
      await tracked.handle.close().catch((err) => reportSilentError("agent.closeRebuild", err));
      tracked = undefined;
    }
  }

  if (!tracked) {
    const { workspace } = parseAwbWorkdir(awbServerWorkdir(params.workspaceRootUri));
    let serverSessionId = params.session.serverSessionId;
    let effectiveResumeId = params.session.resumeId;

    const isAwbNotFound = (err: unknown): boolean => {
      if (!err || typeof err !== "object") return false;
      const e = err as { status?: number; code?: string };
      return e.status === 404 || e.code === "not_found" || e.code === "awb_workspace_not_found";
    };

    if (serverSessionId) {
      let existing: { id: string; workspace_name: string; engine: string; resume_id: string | null } | null = null;
      try {
        existing = await getNodeSession(params.creds, serverSessionId, params.refreshToken);
      } catch (err) {
        if (!isAwbNotFound(err)) {
          throw err;
        }
        existing = null;
      }
      if (!existing || (existing.workspace_name && existing.workspace_name !== workspace)) {
        serverSessionId = undefined;
        effectiveResumeId = undefined;
      } else if (normalizeWireEngine(existing.engine) !== params.session.engine) {
        await setNodeSessionEngine(
          params.creds,
          serverSessionId,
          params.session.engine,
          params.refreshToken,
        );
        const rechecked = await getNodeSession(params.creds, serverSessionId, params.refreshToken);
        if (!rechecked || normalizeWireEngine(rechecked.engine) !== params.session.engine) {
          throw new Error(`session_engine_mismatch: failed to switch server session ${serverSessionId} to ${params.session.engine}`);
        }
        effectiveResumeId = rechecked.resume_id ?? undefined;
        params.onSessionBound({
          serverSessionId,
          resumeId: effectiveResumeId ?? null,
          ...(fallbackModel ? { model: effectiveModel } : {}),
        });
      } else {
        let resumeRecovered = false;
        if (!effectiveResumeId && existing.resume_id) {
          effectiveResumeId = existing.resume_id;
          resumeRecovered = true;
        }
        if (fallbackModel || resumeRecovered) {
          params.onSessionBound({
            serverSessionId,
            resumeId: effectiveResumeId ?? null,
            ...(fallbackModel ? { model: effectiveModel } : {}),
          });
        }
      }
    }

    if (!serverSessionId) {
      const created = await createNodeSession(
        params.creds,
        { workspace, title: params.session.title, engine: params.session.engine },
        params.refreshToken,
      );
      serverSessionId = created.id;
      params.onSessionBound({
        serverSessionId,
        resumeId: effectiveResumeId ?? null,
        ...(fallbackModel ? { model: effectiveModel } : {}),
      });
    }

    const cwd = await ensureServerCwd(
      params.creds,
      params.workspaceRootUri,
      serverSessionId,
      params.refreshToken,
    );

    let createdHandle: AgentRuntimeHandle | undefined;
    const common = {
      creds: params.creds,
      awbSessionId: serverSessionId,
      cwd,
      model: effectiveModel,
      permissionMode: params.session.permissionMode,
      resumeId: effectiveResumeId,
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
          ).catch((err) => reportSilentError("agent.setResume", err));
        } else if (ev.type === "closed") {
          if (liveRuntimes.get(params.session.id)?.handle === createdHandle) {
            liveRuntimes.delete(params.session.id);
          }
        }
        params.onEvent(ev);
      },
    };

    if (params.session.engine === "codex") {
      createdHandle = await startCodexRuntime({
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
      createdHandle = await startClaudeRuntime({
        ...common,
        mcpServers: Object.keys(mergedMcp).length > 0 ? mergedMcp : undefined,
      });
    }
    tracked = { handle: createdHandle, configFingerprint: desiredFingerprint };
    liveRuntimes.set(params.session.id, tracked);
  }

  await tracked.handle.send(params.text);
}

export async function steerLiveAgent(sessionId: string, text: string): Promise<void> {
  const tracked = liveRuntimes.get(sessionId);
  if (!tracked) {
    throw new Error("No active live turn to steer");
  }
  await tracked.handle.steer(text);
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
  const tracked = liveRuntimes.get(sessionId);
  if (!tracked?.handle.rewindFiles) {
    return { canRewind: false, error: "Live runtime does not support query/rewindFiles" };
  }
  return tracked.handle.rewindFiles(userUuid, dryRun);
}

export async function stopLiveAgentTask(sessionId: string, taskId: string): Promise<void> {
  const tracked = liveRuntimes.get(sessionId);
  if (tracked?.handle.stopTask) {
    await tracked.handle.stopTask(taskId).catch((err) => reportSilentError("agent.stopTask", err));
  }
}

export async function closeLiveAgent(sessionId: string): Promise<void> {
  const tracked = liveRuntimes.get(sessionId);
  if (tracked) {
    liveRuntimes.delete(sessionId);
    await tracked.handle.close().catch((err) => reportSilentError("agent.close", err));
  }
}

export async function interruptLiveAgent(sessionId: string): Promise<void> {
  const tracked = liveRuntimes.get(sessionId);
  if (tracked) await tracked.handle.interrupt().catch((err) => reportSilentError("agent.interrupt", err));
}

export async function setLivePermissionMode(sessionId: string, mode: PermissionMode): Promise<void> {
  const tracked = liveRuntimes.get(sessionId);
  if (tracked) {
    await tracked.handle.setPermissionMode(mode).catch((err) => reportSilentError("agent.setPermissionMode", err));
  }
}

export async function resolveLiveApproval(
  sessionId: string,
  requestId: string,
  resolution: AgentApprovalResolution,
): Promise<void> {
  const tracked = liveRuntimes.get(sessionId);
  if (tracked) await tracked.handle.resolveApproval(requestId, resolution);
}

export async function closeAllLiveAgents(): Promise<void> {
  const entries = [...liveRuntimes.values()];
  liveRuntimes.clear();
  await Promise.all(
    entries.map((t) => t.handle.close().catch((err) => reportSilentError("agent.closeAll", err))),
  );
}
