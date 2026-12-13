/**
 * Pure logic model for M3 Batch 2 composer controls:
 *   - PermissionSelector mode descriptors, Codex normalization, icon & danger tone mapping
 *   - FullAccessConfirmContent trigger gate
 *   - AgentSelect selectable vendors (cc | codex, strictly NO Pi per AWB) & hidden-vendor filtering
 *   - PlanMode toggle & previous non-plan mode memory
 *   - SendButton action/glyph/opacity state machine + press-owner guard
 */
import type { AgentEngine, PermissionMode } from "../../transport/types";
import type { IconName } from "../Icon";
import type { UnifiedEngine } from "./unifiedModelSelectionModel";

// ── PermissionSelector logic (upstream components/new-chat/PermissionSelector.tsx) ──

export type PermissionModeTone = "auto" | "bypassPermissions" | null;

export interface PermissionModeOption {
  id: PermissionMode;
  displayName?: string;
  description?: string;
}

export const PERMISSION_MODE_ICONS: Record<PermissionMode, IconName> = {
  default: "hand",
  acceptEdits: "code-xml",
  plan: "clipboard-list",
  auto: "sparkles",
  bypassPermissions: "triangle-alert",
};

export const DEFAULT_PERMISSION_MODES_BY_ENGINE: Record<AgentEngine, readonly PermissionMode[]> = {
  "claude-code": ["default", "acceptEdits", "plan", "auto", "bypassPermissions"],
  codex: ["default", "auto", "bypassPermissions"],
};

/** Maps wire/alias permission id (`"ask"` -> `"default"`) to canonical `PermissionMode`. */
export function normalizeWirePermissionId(raw: string): PermissionMode | null {
  if (raw === "ask" || raw === "default") return "default";
  if (raw === "acceptEdits" || raw === "plan" || raw === "auto" || raw === "bypassPermissions") {
    return raw;
  }
  return null;
}

/**
 * Resolves the visible permission options for an engine, filtering out modes Codex does not
 * support (`acceptEdits`, `plan`) and applying optional `allowedModes` restrictions.
 */
export function resolvePermissionOptions(args: {
  engine: AgentEngine;
  capabilityModes?: readonly (PermissionMode | PermissionModeOption)[];
  allowedModes?: readonly PermissionMode[];
}): PermissionModeOption[] {
  const source: PermissionModeOption[] =
    args.capabilityModes && args.capabilityModes.length > 0
      ? args.capabilityModes
          .map((item): PermissionModeOption | null => {
            if (typeof item === "string") {
              const id = normalizeWirePermissionId(item);
              return id ? { id } : null;
            }
            const id = normalizeWirePermissionId(item.id);
            return id
              ? { id, displayName: item.displayName, description: item.description }
              : null;
          })
          .filter((item): item is PermissionModeOption => item !== null)
      : DEFAULT_PERMISSION_MODES_BY_ENGINE[args.engine].map((id) => ({ id }));

  const seen = new Set<PermissionMode>();
  const out: PermissionModeOption[] = [];
  for (const opt of source) {
    if (seen.has(opt.id)) continue;
    // Upstream PermissionSelector.tsx:92: Codex does not support acceptEdits or plan.
    if (args.engine === "codex" && (opt.id === "acceptEdits" || opt.id === "plan")) {
      continue;
    }
    if (args.allowedModes !== undefined && !args.allowedModes.includes(opt.id)) {
      continue;
    }
    seen.add(opt.id);
    out.push(opt);
  }
  return out;
}

/**
 * Upstream `normalizeMode` (`PermissionSelector.tsx:93`): falls back to the first supported
 * option when the active mode is unsupported by the current engine (e.g. `acceptEdits` on Codex).
 */
export function normalizePermissionMode(
  mode: PermissionMode,
  options: readonly PermissionModeOption[],
): PermissionMode {
  if (options.some((o) => o.id === mode)) return mode;
  return options[0]?.id ?? mode;
}

/** Upstream `getModeTone` (`PermissionSelector.tsx:98`): danger tint applies to text only. */
export function getPermissionModeTone(mode: PermissionMode): PermissionModeTone {
  if (mode === "auto") return "auto";
  if (mode === "bypassPermissions") return "bypassPermissions";
  return null;
}

/** Returns true when upgrading into Full access requires `FullAccessConfirmContent`. */
export function needsFullAccessConfirmation(
  currentMode: PermissionMode,
  nextMode: PermissionMode,
): boolean {
  return currentMode !== "bypassPermissions" && nextMode === "bypassPermissions";
}

/** Resolves the Lucide icon name for a permission mode, falling back to `hand`. */
export function permissionModeIcon(mode: PermissionMode): IconName {
  return PERMISSION_MODE_ICONS[mode] ?? "hand";
}

// ── AgentSelect logic (upstream components/new-chat/agentOptions.ts & AgentSelect.tsx) ──

export interface AgentOption {
  vendor: UnifiedEngine;
  /** Brand display name (not translated across locales, matching upstream `agentOptions.ts:24`). */
  label: string;
}

/** Strictly `cc` + `codex` (Pi engine excluded per AWB hide list / ADR-0039). */
export const AGENT_OPTIONS: readonly AgentOption[] = [
  { vendor: "cc", label: "Claude" },
  { vendor: "codex", label: "Codex" },
];

export function agentOptionOf(vendor: string): AgentOption {
  return AGENT_OPTIONS.find((o) => o.vendor === vendor) ?? AGENT_OPTIONS[0];
}

/**
 * Filters `hiddenVendors` while ALWAYS keeping the currently selected `value` visible
 * (upstream `AgentSelect.tsx:148`: never hide the active value or trigger shows an orphan).
 */
export function visibleAgentOptions(
  value: UnifiedEngine,
  hiddenVendors?: readonly UnifiedEngine[],
): readonly AgentOption[] {
  if (!hiddenVendors || hiddenVendors.length === 0) return AGENT_OPTIONS;
  return AGENT_OPTIONS.filter(
    (opt) => opt.vendor === value || !hiddenVendors.includes(opt.vendor),
  );
}

// ── PlanModeIndicator logic (upstream components/new-chat/PlanModeIndicator.tsx) ──

/** Computes the permission mode to restore when exiting Plan Mode. */
export function planModeExitTarget(
  previousNonPlanMode: PermissionMode | null | undefined,
  engine: AgentEngine,
): PermissionMode {
  if (!previousNonPlanMode || previousNonPlanMode === "plan") return "default";
  if (engine === "codex" && previousNonPlanMode === "acceptEdits") return "default";
  return previousNonPlanMode;
}

// ── SendButton logic (upstream components/new-chat/SendButton.tsx) ──

export type SendButtonAction = "send" | "save";
export type SendButtonAlternateGlyph = "steer" | "queue" | null;
export type SendButtonEffectiveAction = "send" | "save" | "stop";
export type SendButtonGlyph = "send" | "save" | "stop" | "steer" | "queue";

export interface SendButtonState {
  currentAction: SendButtonEffectiveAction;
  glyph: SendButtonGlyph;
  showAlternate: boolean;
  dimmed: boolean;
  highlighted: boolean;
  sizePx: 28 | 30;
}

export function resolveSendButtonState(args: {
  disabled: boolean;
  isStreaming?: boolean;
  highlighted?: boolean;
  action?: SendButtonAction;
  alternateGlyph?: SendButtonAlternateGlyph;
  visualVariant?: "default" | "create-agent";
}): SendButtonState {
  const isStreaming = Boolean(args.isStreaming);
  const action: SendButtonAction = args.action ?? "send";
  const currentAction: SendButtonEffectiveAction = isStreaming ? "stop" : action;
  const showAlternate = Boolean(args.alternateGlyph) && action === "send" && !isStreaming;
  const glyph: SendButtonGlyph = isStreaming
    ? "stop"
    : showAlternate && args.alternateGlyph
      ? args.alternateGlyph
      : action;
  return {
    currentAction,
    glyph,
    showAlternate,
    dimmed: args.disabled && !isStreaming,
    highlighted: Boolean(args.highlighted) && !args.disabled && !isStreaming,
    sizePx: args.visualVariant === "create-agent" ? 30 : 28,
  };
}

/**
 * Press-owner action guard (upstream `SendButton.tsx:73-85`): ensures a press started
 * while the slot was `send` does not accidentally execute `stop` if streaming starts
 * between press-down and release (and vice-versa).
 */
export function shouldFireSendButtonPress(
  pressedAction: SendButtonEffectiveAction | null,
  currentAction: SendButtonEffectiveAction,
): boolean {
  return pressedAction === null || pressedAction === currentAction;
}

/**
 * Upstream `lib/permissionModeCycle.ts` (`getNextPermissionMode`): cycles through the active
 * engine's resolved permission options in the exact order shown in `PermissionSelector`.
 * Returns `null` when fewer than 2 modes exist so the caller does not consume Shift+Tab.
 */
export function getNextPermissionMode(
  current: PermissionMode,
  options: readonly PermissionModeOption[],
): PermissionMode | null {
  if (options.length < 2) return null;
  const index = options.findIndex((option) => option.id === current);
  if (index === -1) return options[0]!.id;
  return options[(index + 1) % options.length]!.id;
}

/**
 * Normalizes a session's model, permission mode, effort, and fastMode when switching engines so
 * Claude-only capabilities (`acceptEdits`, `plan`, `effort: "max"`, `fastMode: true`) never leak
 * into Codex (and vice versa).
 */
export function normalizeSessionControlsForEngine(args: {
  prevPermissionMode: PermissionMode;
  prevEffort?: string;
  prevFastMode?: boolean;
  targetEngine: AgentEngine;
  capabilities?: {
    defaultModel?: string;
    permissionModes?: readonly PermissionMode[];
    effortLevels?: readonly string[];
    hasFastMode?: boolean;
    availableModels?: ReadonlyArray<{
      id: string;
      effortLevels?: readonly string[];
      defaultEffort?: string | null;
      supportsFastMode?: boolean;
    }>;
  } | null;
  targetModel?: string;
}): {
  model: string;
  permissionMode: PermissionMode;
  effort: string | undefined;
  fastMode: boolean;
} {
  const caps = args.capabilities ?? undefined;
  const model =
    args.targetModel?.trim() ||
    caps?.defaultModel ||
    (args.targetEngine === "codex" ? "gpt-5.4" : "claude-sonnet-4-6");
  const permOptions = resolvePermissionOptions({
    engine: args.targetEngine,
    capabilityModes: caps?.permissionModes,
  });
  const permissionMode = normalizePermissionMode(args.prevPermissionMode, permOptions);
  const modelEntry = caps?.availableModels?.find((m) => m.id === model);
  const supportedEfforts = modelEntry?.effortLevels?.length
    ? modelEntry.effortLevels
    : (caps?.effortLevels ?? []);
  const effort =
    args.prevEffort && supportedEfforts.includes(args.prevEffort)
      ? args.prevEffort
      : (modelEntry?.defaultEffort ?? undefined);
  const supportsFast =
    Boolean(caps?.hasFastMode) && modelEntry?.supportsFastMode !== false;
  const fastMode = supportsFast ? Boolean(args.prevFastMode) : false;
  return { model, permissionMode, effort, fastMode };
}

