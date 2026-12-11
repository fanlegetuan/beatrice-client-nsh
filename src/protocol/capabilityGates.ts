import type { AgentEngine } from "../transport/types";

/**
 * Pure product capability gates matching AGENTS.md & AWB-隐藏清单.md.
 * Keeps Dual-Engine and Dual-Scheme (awb:// vs ssh://) invariants testable.
 */

export function isAwbDefaultUri(rootUri: string): boolean {
  const clean = rootUri.trim();
  return clean === "awb://default" || clean === "default";
}

export function isSshWorkspaceUri(rootUri: string): boolean {
  return rootUri.trim().startsWith("ssh://");
}

export function isWorktreeSupportedForWorkdir(rootUri: string): {
  supported: boolean;
  reason?: string;
} {
  if (!rootUri.trim() || isAwbDefaultUri(rootUri)) {
    return {
      supported: false,
      reason: "默认对话目录不支持 Git Worktree，请先选择具体项目工作区",
    };
  }
  if (isSshWorkspaceUri(rootUri)) {
    return {
      supported: false,
      reason: "SSH 远端项目暂不支持托管 Git Worktree，请直接在远端分支工作或改用 awb:// 工作区",
    };
  }
  return { supported: true };
}

export function isSavepointSupportedForWorkdir(rootUri: string): {
  supported: boolean;
  reason?: string;
} {
  if (!rootUri.trim() || isAwbDefaultUri(rootUri)) {
    return {
      supported: false,
      reason: "请先选择具体项目工作区再创建与回退 Git 快照",
    };
  }
  if (isSshWorkspaceUri(rootUri)) {
    return {
      supported: false,
      reason: "SSH 远端项目不支持 Server Git Savepoints 快照链，仅 awb:// 工作区可用",
    };
  }
  return { supported: true };
}

export function validateAutomationConfig(input: {
  name: string;
  workspaceUri: string;
  engine: string;
  mode: "agent" | "script";
  cron: string;
  prompt: string;
}): { ok: true; engine: AgentEngine } | { ok: false; error: string } {
  if (!input.name.trim()) {
    return { ok: false, error: "请输入自动任务名称" };
  }
  if (!input.cron.trim()) {
    return { ok: false, error: "请输入调度 Cron 表达式" };
  }
  if (!input.prompt.trim()) {
    return { ok: false, error: "请输入执行指令或脚本内容" };
  }
  const engineRes = assertRequiredAgentEngine(input.engine);
  if (!engineRes.ok) {
    return engineRes;
  }
  if (input.mode === "script" && isSshWorkspaceUri(input.workspaceUri)) {
    return {
      ok: false,
      error:
        "SSH 项目不支持脚本模式自动任务（脚本直执行依赖 Server 托管沙箱）；请改用智能体（Agent）模式或切换为 awb:// 工作区",
    };
  }
  return { ok: true, engine: engineRes.engine };
}

export function assertRequiredAgentEngine(
  rawEngine: string | null | undefined,
): { ok: true; engine: AgentEngine } | { ok: false; error: string } {
  const clean = String(rawEngine ?? "").trim();
  if (clean === "claude-code" || clean === "codex") {
    return { ok: true, engine: clean };
  }
  return {
    ok: false,
    error: `engine 必填且仅支持 claude-code 或 codex（收到：${clean || "<empty>"}）`,
  };
}
