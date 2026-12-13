/**
 * First-Run Team Space Onboarding state & pure logic (`M7` platform parity).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/onboarding/onboardingCommon.ts`
 *   - `client/apps/desktop/src/renderer/features/team/onboarding/TeamOnboarding.tsx`
 *
 * AWB policy note:
 *   - Solo `ConnectProviderCard` / `ConnectProviderBanner` / `PromotionalGrantNotice` are explicitly
 *     disabled in AWB mode (`useProviderOnboarding.ts:109`: `!isAwbProductModeEnabled()`).
 *   - Team Space Onboarding (`TeamOnboarding`) IS active in AWB mode, allowing first-time Team users
 *     (and "+ New team space") to create a blank or template-backed space, enable Amadeus, and mark
 *     `POST /team/v1/me/onboarding/complete`.
 */
import { signal } from "nsh";

/** Upstream `TeamOnboarding.tsx:66`: show template search bar when library has >= 6 templates. */
export const TEAM_ONBOARDING_SEARCH_FROM = 6;

export const teamOnboardingOpen = signal(false);
export const teamOnboardingBackMode = signal<"solo" | "team">("solo");
/** Cached `onboarded_at` from `GET /team/v1/me` (reset on logout). */
export const teamMeOnboardedAt = signal<string | null | undefined>(undefined);

/** Upstream `onboardingCommon.ts:10-12`: enter onboarding when me is loaded, never onboarded, and 0 spaces. */
export function needsTeamOnboarding(
  me: { onboarded_at?: string | null } | null | undefined,
  spaceCount: number,
): boolean {
  return Boolean(me) && !me!.onboarded_at && spaceCount === 0;
}

let activeEscapeHandler: (() => void) | null = null;

export function registerTeamOnboardingEscapeHandler(handler: (() => void) | null): void {
  activeEscapeHandler = handler;
}

export function requestTeamOnboardingEscape(): void {
  if (activeEscapeHandler) {
    activeEscapeHandler();
    return;
  }
  closeTeamOnboarding();
}

export function openTeamOnboarding(backMode: "solo" | "team" = "solo"): void {
  teamOnboardingBackMode.set(backMode);
  teamOnboardingOpen.set(true);
}

export function closeTeamOnboarding(): void {
  teamOnboardingOpen.set(false);
}

export function resetTeamOnboardingState(): void {
  activeEscapeHandler = null;
  teamOnboardingOpen.set(false);
  teamOnboardingBackMode.set("solo");
  teamMeOnboardedAt.set(undefined);
}

export interface OnboardingTemplateContentItem {
  kind: string;
  key: string;
  name: string;
}

/**
 * Upstream `templates/model.ts:457-474`: flatten template snapshot `content` in exact install order.
 * Workflows are included only when the template has neither `projects` nor `goals` (upstream line 468).
 */
export function extractTemplateContentItems(
  content: Record<string, unknown> | null | undefined,
): OnboardingTemplateContentItem[] {
  if (!content || typeof content !== "object") return [];
  const pick = (kind: string, list: unknown, nameField: "name" | "title"): OnboardingTemplateContentItem[] => {
    if (!Array.isArray(list)) return [];
    const out: OnboardingTemplateContentItem[] = [];
    for (const raw of list) {
      if (!raw || typeof raw !== "object") continue;
      const obj = raw as Record<string, unknown>;
      const key = typeof obj.key === "string" ? obj.key.trim() : "";
      const name = typeof obj[nameField] === "string" ? String(obj[nameField]).trim() : "";
      if (key && name) out.push({ kind, key, name });
    }
    return out;
  };
  const hasProjectsOrGoals = Boolean(content.projects || content.goals);
  return [
    ...pick("skill_label", content.skill_labels, "name"),
    ...pick("skill", content.skills, "name"),
    ...pick("employee", content.employees, "name"),
    ...pick("squad", content.squads, "name"),
    ...pick("project", content.projects, "title"),
    ...pick("goal", content.goals, "title"),
    ...pick("workflow", hasProjectsOrGoals ? undefined : content.workflows, "name"),
    ...pick("quick_action", content.quick_actions, "name"),
    ...pick("label", content.labels, "name"),
    ...pick("view", content.views, "name"),
    ...pick("autopilot", content.autopilots, "title"),
  ];
}

export interface OnboardingEmployeeRuntime {
  engine: "claude" | "codex";
  model: string;
  effort: string;
}

/**
 * Upstream `templates/model.ts:257-269, 447-454` + `awb_cp/team/templates.py:426-499`:
 * Build the exact `items` object expected by `POST /team/v1/templates/{id}/install`.
 * Every template key must be present; employee entries flatten `engine`, `model`, `effort`, and `env: {}`.
 */
export function buildTemplateInstallItems(
  items: readonly OnboardingTemplateContentItem[],
  runtime: OnboardingEmployeeRuntime,
  selectedKeys?: ReadonlySet<string>,
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const item of items) {
    if (selectedKeys && !selectedKeys.has(item.key)) {
      out[item.key] = { action: "skip" };
      continue;
    }
    if (item.kind === "employee") {
      out[item.key] = {
        action: "create",
        name: item.name.trim(),
        engine: runtime.engine,
        model: runtime.model.trim(),
        effort: runtime.effort,
        env: {},
      };
    } else {
      out[item.key] = {
        action: "create",
        name: item.name.trim(),
      };
    }
  }
  return out;
}

export interface OnboardingSubmitEligibility {
  busy: boolean;
  hasCreatedSpace: boolean;
  draftNameValid: boolean;
  needsRuntime: boolean;
  model: string;
  templateSelected: boolean;
  templateReady: boolean;
}

/** Upstream `TeamOnboarding.tsx:170-171`: exact submit enablement gate. */
export function canSubmitTeamOnboarding(input: OnboardingSubmitEligibility): boolean {
  if (input.busy) return false;
  if (!input.hasCreatedSpace && !input.draftNameValid) return false;
  if (input.needsRuntime && !input.model.trim()) return false;
  if (input.templateSelected && !input.templateReady) return false;
  return true;
}

export function computeOnboardingEmployeeCount(amadeusOn: boolean, templateEmployeesCount: number): number {
  return (amadeusOn ? 1 : 0) + Math.max(0, templateEmployeesCount);
}

export function buildOnboardingSummaryParts(input: {
  spaceName: string;
  unnamedLabel: string;
  employeeCount: number;
  employeesLabel: string;
  noEmployeesLabel: string;
  templateLabel?: string | null;
}): string[] {
  const parts: string[] = [
    input.spaceName.trim() || input.unnamedLabel,
    input.employeeCount > 0 ? input.employeesLabel : input.noEmployeesLabel,
  ];
  if (input.templateLabel) parts.push(input.templateLabel);
  return parts;
}
