import { expect, test } from "nsh/test";
import { BeatriceStore } from "beatrice-native";
import {
  AGENT_OPTIONS,
  agentOptionOf,
  getNextPermissionMode,
  getPermissionModeTone,
  needsFullAccessConfirmation,
  normalizePermissionMode,
  normalizeSessionControlsForEngine,
  normalizeWirePermissionId,
  permissionModeIcon,
  planModeExitTarget,
  resolvePermissionOptions,
  resolveSendButtonState,
  shouldFireSendButtonPress,
  visibleAgentOptions,
} from "../components/new-chat/composerControlsModel";
import {
  createAutomationAction,
  hydrateAutomationsForAccount,
  resetM3AccountState,
  soloAutomations,
} from "../state/m3Store";
import {
  getPreviousNonPlanPermissionMode,
  hydrateModelPrefsForAccount,
  rememberNonPlanPermissionMode,
  resetModelPrefsState,
} from "../state/modelPrefsStore";
import {
  hydrateRealAccountState,
  persistRealAccountState,
  setActivePersistenceOwner,
} from "../state/persistence";
import type { SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

test("composerControlsModel: PermissionSelector options, Codex normalization, icons, tones, and FullAccess gate", () => {
  // Wire alias mapping
  expect(normalizeWirePermissionId("ask")).toBe("default");
  expect(normalizeWirePermissionId("default")).toBe("default");
  expect(normalizeWirePermissionId("auto")).toBe("auto");
  expect(normalizeWirePermissionId("bypassPermissions")).toBe("bypassPermissions");
  expect(normalizeWirePermissionId("unknown-mode")).toBeNull();

  // Codex strictly strips acceptEdits & plan even if server/caller includes them
  const codexOpts = resolvePermissionOptions({
    engine: "codex",
    capabilityModes: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
  });
  expect(codexOpts.map((o) => o.id)).toEqual(["default", "auto", "bypassPermissions"]);
  expect(normalizePermissionMode("acceptEdits", codexOpts)).toBe("default");
  expect(normalizePermissionMode("plan", codexOpts)).toBe("default");
  expect(normalizePermissionMode("auto", codexOpts)).toBe("auto");

  // Claude Code supports full set + allowedModes restriction
  const ccRestricted = resolvePermissionOptions({
    engine: "claude-code",
    allowedModes: ["default", "acceptEdits"],
  });
  expect(ccRestricted.map((o) => o.id)).toEqual(["default", "acceptEdits"]);

  // Shift+Tab cycling follows engine options (including auto) and never deadlocks on Codex
  const ccOpts = resolvePermissionOptions({ engine: "claude-code" });
  expect(getNextPermissionMode("default", ccOpts)).toBe("acceptEdits");
  expect(getNextPermissionMode("acceptEdits", ccOpts)).toBe("plan");
  expect(getNextPermissionMode("plan", ccOpts)).toBe("auto");
  expect(getNextPermissionMode("auto", ccOpts)).toBe("bypassPermissions");
  expect(getNextPermissionMode("bypassPermissions", ccOpts)).toBe("default");

  expect(getNextPermissionMode("default", codexOpts)).toBe("auto");
  expect(getNextPermissionMode("auto", codexOpts)).toBe("bypassPermissions");
  expect(getNextPermissionMode("bypassPermissions", codexOpts)).toBe("default");
  expect(getNextPermissionMode("plan", codexOpts)).toBe("default");
  expect(getNextPermissionMode("default", [{ id: "default" }])).toBeNull();

  // Danger tones & icons
  expect(getPermissionModeTone("default")).toBeNull();
  expect(getPermissionModeTone("acceptEdits")).toBeNull();
  expect(getPermissionModeTone("plan")).toBeNull();
  expect(getPermissionModeTone("auto")).toBe("auto");
  expect(getPermissionModeTone("bypassPermissions")).toBe("bypassPermissions");

  expect(permissionModeIcon("default")).toBe("hand");
  expect(permissionModeIcon("acceptEdits")).toBe("code-xml");
  expect(permissionModeIcon("plan")).toBe("clipboard-list");
  expect(permissionModeIcon("auto")).toBe("sparkles");
  expect(permissionModeIcon("bypassPermissions")).toBe("triangle-alert");

  // Full access confirmation gate fires only when upgrading INTO bypassPermissions
  expect(needsFullAccessConfirmation("default", "bypassPermissions")).toBe(true);
  expect(needsFullAccessConfirmation("auto", "bypassPermissions")).toBe(true);
  expect(needsFullAccessConfirmation("bypassPermissions", "bypassPermissions")).toBe(false);
  expect(needsFullAccessConfirmation("bypassPermissions", "default")).toBe(false);
});

test("composerControlsModel: normalizeSessionControlsForEngine strips unsupported effort/fastMode/permission on engine switch", () => {
  const toCodex = normalizeSessionControlsForEngine({
    prevPermissionMode: "acceptEdits",
    prevEffort: "max",
    prevFastMode: true,
    targetEngine: "codex",
    capabilities: {
      defaultModel: "gpt-5.4",
      permissionModes: ["default", "auto", "bypassPermissions"],
      effortLevels: ["low", "medium", "high"],
      hasFastMode: false,
      availableModels: [
        { id: "gpt-5.4", effortLevels: ["low", "medium", "high"], defaultEffort: "medium", supportsFastMode: false },
      ],
    },
  });
  expect(toCodex).toEqual({
    model: "gpt-5.4",
    permissionMode: "default",
    effort: "medium",
    fastMode: false,
  });

  // Switching back to Claude keeps supported effort and fastMode when supported
  const toClaude = normalizeSessionControlsForEngine({
    prevPermissionMode: "auto",
    prevEffort: "high",
    prevFastMode: true,
    targetEngine: "claude-code",
    capabilities: {
      defaultModel: "claude-sonnet-4-6",
      permissionModes: ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
      effortLevels: ["low", "medium", "high", "max"],
      hasFastMode: true,
      availableModels: [
        { id: "claude-sonnet-4-6", effortLevels: ["low", "medium", "high", "max"], defaultEffort: "high", supportsFastMode: true },
      ],
    },
  });
  expect(toClaude).toEqual({
    model: "claude-sonnet-4-6",
    permissionMode: "auto",
    effort: "high",
    fastMode: true,
  });
});

test("composerControlsModel: AgentSelect options strictly exclude Pi and preserve active value when hidden", () => {
  expect(AGENT_OPTIONS.map((o) => o.vendor)).toEqual(["cc", "codex"]);
  expect(agentOptionOf("codex").label).toBe("Codex");
  expect(agentOptionOf("unknown").vendor).toBe("cc");

  // Hiding codex while on cc leaves only cc
  expect(visibleAgentOptions("cc", ["codex"]).map((o) => o.vendor)).toEqual(["cc"]);
  // Hiding codex while ALREADY on codex keeps codex visible so trigger never orphans
  expect(visibleAgentOptions("codex", ["codex"]).map((o) => o.vendor)).toEqual(["cc", "codex"]);
});

test("composerControlsModel: PlanMode exit target and SendButton state machine + press-owner guard", () => {
  expect(planModeExitTarget("acceptEdits", "claude-code")).toBe("acceptEdits");
  expect(planModeExitTarget("acceptEdits", "codex")).toBe("default");
  expect(planModeExitTarget("auto", "codex")).toBe("auto");
  expect(planModeExitTarget("plan", "claude-code")).toBe("default");
  expect(planModeExitTarget(null, "claude-code")).toBe("default");

  // Idle empty send button -> dimmed, 28px default / 30px create-agent
  expect(resolveSendButtonState({ disabled: true })).toEqual({
    currentAction: "send",
    glyph: "send",
    showAlternate: false,
    dimmed: true,
    highlighted: false,
    sizePx: 28,
  });
  expect(resolveSendButtonState({ disabled: false, visualVariant: "create-agent" }).sizePx).toBe(30);

  // Streaming always wins over alternateGlyph and never dims
  expect(
    resolveSendButtonState({ disabled: true, isStreaming: true, alternateGlyph: "queue" }),
  ).toEqual({
    currentAction: "stop",
    glyph: "stop",
    showAlternate: false,
    dimmed: false,
    highlighted: false,
    sizePx: 28,
  });

  // Save & alternate glyphs
  expect(resolveSendButtonState({ disabled: false, action: "save", alternateGlyph: "steer" })).toEqual({
    currentAction: "save",
    glyph: "save",
    showAlternate: false,
    dimmed: false,
    highlighted: false,
    sizePx: 28,
  });
  expect(resolveSendButtonState({ disabled: false, alternateGlyph: "queue" })).toEqual({
    currentAction: "send",
    glyph: "queue",
    showAlternate: true,
    dimmed: false,
    highlighted: false,
    sizePx: 28,
  });

  // Press-owner guard blocks mismatched press-down -> release transitions
  expect(shouldFireSendButtonPress("send", "send")).toBe(true);
  expect(shouldFireSendButtonPress("send", "stop")).toBe(false);
  expect(shouldFireSendButtonPress("stop", "send")).toBe(false);
  expect(shouldFireSendButtonPress(null, "stop")).toBe(true);
});

test("persistence: SQLite cold-restart preserves 'auto' permissionMode, plan-exit mode, and automation fastMode under account isolation", async () => {
  const store = BeatriceStore.openPath(":memory:");
  const owner = "acct-perm-auto-test";
  const otherOwner = "acct-perm-other-test";
  const ws: SoloWorkspaceItem = {
    id: "ws-1",
    name: "ws-1",
    kind: "awb",
    rootUri: "awb://ws-1",
    updatedAt: 1_700_000_000_000,
  };
  const sess: SoloSessionItem = {
    id: "sess-perm-auto",
    workspaceId: "ws-1",
    title: "Auto Perm Test",
    engine: "codex",
    model: "gpt-5.4",
    permissionMode: "auto",
    pinned: false,
    updatedAt: 1_700_000_000_000,
  };
  persistRealAccountState(owner, store, [sess], { "sess-perm-auto": [] });
  const hydrated = await hydrateRealAccountState(owner, store, [ws]);
  expect(hydrated).not.toBeNull();
  expect(hydrated!.sessions.find((s) => s.id === "sess-perm-auto")?.permissionMode).toBe("auto");

  // Plan-exit previous non-plan mode survives cold restart & clears on logout / isolates across accounts
  setActivePersistenceOwner(owner);
  resetModelPrefsState();
  rememberNonPlanPermissionMode("sess-plan-1", "acceptEdits");
  rememberNonPlanPermissionMode("sess-plan-1", "plan"); // ignored: must not overwrite with plan
  expect(getPreviousNonPlanPermissionMode("sess-plan-1")).toBe("acceptEdits");

  // Simulate cold restart
  resetModelPrefsState();
  expect(getPreviousNonPlanPermissionMode("sess-plan-1")).toBeNull();
  await hydrateModelPrefsForAccount(owner);
  expect(getPreviousNonPlanPermissionMode("sess-plan-1")).toBe("acceptEdits");

  // Account isolation
  resetModelPrefsState();
  setActivePersistenceOwner(otherOwner);
  await hydrateModelPrefsForAccount(otherOwner);
  expect(getPreviousNonPlanPermissionMode("sess-plan-1")).toBeNull();

  // Automation fastMode persists for agent mode & strips for script mode
  setActivePersistenceOwner(owner);
  resetM3AccountState();
  const agentRes = createAutomationAction({
    name: "Fast Nightly",
    workspaceUri: "awb://ws-1",
    engine: "claude-code",
    mode: "agent",
    fastMode: true,
    cron: "0 9 * * *",
    prompt: "Run fast audit",
  });
  expect(agentRes.ok).toBe(true);
  const scriptRes = createAutomationAction({
    name: "Script Check",
    workspaceUri: "awb://ws-1",
    engine: "claude-code",
    mode: "script",
    fastMode: true,
    cron: "0 10 * * *",
    prompt: "echo ok",
  });
  expect(scriptRes.ok).toBe(true);
  resetM3AccountState();
  await hydrateAutomationsForAccount(owner);
  const savedAgent = soloAutomations().find((a) => a.name === "Fast Nightly");
  const savedScript = soloAutomations().find((a) => a.name === "Script Check");
  expect(savedAgent?.fastMode).toBe(true);
  expect(savedScript?.fastMode).toBeUndefined();

  resetModelPrefsState();
  resetM3AccountState();
  setActivePersistenceOwner(null);
});
