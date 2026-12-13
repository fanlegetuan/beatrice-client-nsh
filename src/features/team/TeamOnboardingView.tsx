/**
 * Full-page First-Run Team Space Onboarding Wizard (`M7` platform parity).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/onboarding/TeamOnboarding.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/onboarding/onboardingCommon.ts`
 *
 * Flow:
 *   1) Start from: Blank space or Company Template (searchable when >= 6 templates per `SEARCH_FROM = 6`)
 *   2) Space name (auto-derived kebab slug + uppercase prefix, expandable to customize) + description
 *   3) Team Assistant (Amadeus toggle + shared Engine/Model/Effort for Amadeus & template employees)
 *   4) Partial-failure resilience: once space is created, Start/Space inputs lock; Retry only runs
 *      unfinished steps (template install / Amadeus enable), or user can "Open team space" immediately.
 *   5) Completing, entering space, or cancelling calls `POST /team/v1/me/onboarding/complete` best-effort.
 */
import { effect, platform, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { TITLE_BAR_HEIGHT } from "../../components/layout/chromeLayoutModel";
import { WindowControls } from "../../components/layout/WindowControls";
import { WINDOW_DRAG_DESKTOP, WINDOW_NO_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { AppSwitch, showToast } from "../../components/ui";
import { currentLocale, tr, trVars } from "../../i18n";
import {
  activeTeamNav,
  appMode,
  capabilitiesByEngine,
  connectionMode,
  createNewTeamSpace,
  credentials,
  refreshCurrentCredentials,
  switchActiveSpace,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { deriveSpaceSlug, normalizeSpacePrefix } from "../../state/teamSpaceSettingsStore";
import { selectOrStartEmployeeChat, spaceEmployees } from "../../state/teamStore";
import {
  installTemplateAction,
  loadTeamTemplatesAction,
  teamTemplates,
} from "../../state/teamWaveCStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { completeTeamOnboarding } from "../../transport/teamP1Client";
import { ensureBeatriceEmployee, fetchTemplateDetailById } from "../../transport/teamP2Client";
import type { TeamEmployeeDetail, TeamSpaceItem } from "../../transport/types";
import { TeamAvatarBadge } from "./TeamNavBits";
import {
  TEAM_ONBOARDING_SEARCH_FROM,
  buildOnboardingSummaryParts,
  buildTemplateInstallItems,
  canSubmitTeamOnboarding,
  closeTeamOnboarding,
  computeOnboardingEmployeeCount,
  extractTemplateContentItems,
  registerTeamOnboardingEscapeHandler,
  teamMeOnboardedAt,
  teamOnboardingBackMode,
  type OnboardingTemplateContentItem,
} from "./teamOnboardingModel";

const EFFORT_OPTIONS: ReadonlyArray<{ value: string; labelKey: string }> = [
  { value: "", labelKey: "team.onboarding.effortDefault" },
  { value: "low", labelKey: "effortLevels.low" },
  { value: "medium", labelKey: "effortLevels.medium" },
  { value: "high", labelKey: "effortLevels.high" },
];

export function TeamOnboardingView() {
  const tokens = () => activeTheme().tokens;
  const isMac = () => platform.os === "macos";

  const templateId = signal("");
  const templateSearch = signal("");
  const spaceName = signal("");
  const spaceSlug = signal("");
  const spacePrefix = signal("");
  const spaceDesc = signal("");
  const showAdvanced = signal(false);

  const amadeusOn = signal(true);
  const runtimeEngine = signal<"claude" | "codex">("claude");
  const runtimeModel = signal("");
  const runtimeEffort = signal("");

  const createdSpace = signal<TeamSpaceItem | null>(null);
  const templateInstalled = signal(false);
  const busy = signal(false);
  const failureMsg = signal("");
  const templateItemsById = signal<Record<string, OnboardingTemplateContentItem[]>>({});
  let leaving = false;

  // Seed default model from Server Catalog for selected engine
  const availableModels = () => {
    const capKey = runtimeEngine() === "codex" ? "codex" : "claude-code";
    const cap = capabilitiesByEngine()[capKey];
    return cap?.availableModels ?? [];
  };

  effect(() => {
    const capKey = runtimeEngine() === "codex" ? "codex" : "claude-code";
    const cap = capabilitiesByEngine()[capKey];
    const list = cap?.availableModels ?? [];
    if (!runtimeModel() || (list.length > 0 && !list.some((m) => m.id === runtimeModel()))) {
      runtimeModel.set(cap?.defaultModel ?? list[0]?.id ?? (runtimeEngine() === "codex" ? "gpt-5.4" : "claude-sonnet-4-6"));
    }
  });

  // Load templates when wizard opens
  effect(() => {
    void loadTeamTemplatesAction(
      connectionMode(),
      credentials(),
      refreshCurrentCredentials,
    ).catch((err) => reportSilentError("onboarding.loadTemplates", err));
  });

  // Upstream TeamOnboarding.tsx:135 — fetch template snapshot via `GET /team/v1/templates/{id}`
  // (works even when the user has 0 spaces, avoiding 403 on space-scoped `/preview`).
  effect(() => {
    const tid = templateId();
    if (!tid || templateItemsById()[tid]) return;
    const creds = credentials();
    if (connectionMode() === "real" && creds) {
      let alive = true;
      void fetchTemplateDetailById(creds, tid, refreshCurrentCredentials)
        .then((detail) => {
          if (!alive) return;
          const content =
            detail && typeof detail.content === "object" && detail.content !== null
              ? (detail.content as Record<string, unknown>)
              : undefined;
          const items = extractTemplateContentItems(content);
          templateItemsById.update((m) => ({ ...m, [tid]: items }));
        })
        .catch((err) => reportSilentError("onboarding.fetchTemplateDetail", err));
      return () => {
        alive = false;
      };
    }
    templateItemsById.update((m) => ({
      ...m,
      [tid]: [
        { kind: "employee", key: "e1", name: "QA 回归巡检员" },
        { kind: "skill", key: "s1", name: "release-gate-checklist" },
      ],
    }));
  });

  // Route global Escape through leaveWizard (guarded by `busy`) so Escape never skips onboarding completion.
  effect(() => {
    registerTeamOnboardingEscapeHandler(() => {
      if (busy()) return;
      void leaveWizard(createdSpace());
    });
    return () => registerTeamOnboardingEscapeHandler(null);
  });

  const filteredTemplates = () => {
    const q = templateSearch().trim().toLowerCase();
    const list = teamTemplates();
    if (!q) return list;
    return list.filter(
      (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
    );
  };

  const selectedTemplate = () => teamTemplates().find((t) => t.id === templateId()) ?? null;
  const previewItems = () => (templateId() ? (templateItemsById()[templateId()] ?? []) : []);
  const templateDetailReady = () => !templateId() || templateItemsById()[templateId()] !== undefined;
  const templateEmpCount = () => {
    const items = previewItems();
    if (items.length > 0) return items.filter((it) => it.kind === "employee").length;
    return selectedTemplate()?.employees_count ?? 0;
  };

  const locked = () => busy() || createdSpace() !== null;
  const needsInstall = () => Boolean(templateId()) && !templateInstalled() && previewItems().length > 0;
  const needsRuntime = () => (needsInstall() && templateEmpCount() > 0) || amadeusOn();

  const effectiveSlug = () =>
    spaceSlug().trim() ? deriveSpaceSlug(spaceSlug()) : deriveSpaceSlug(spaceName() || "new-space");
  const effectivePrefix = () =>
    spacePrefix().trim()
      ? normalizeSpacePrefix(spacePrefix(), effectiveSlug())
      : normalizeSpacePrefix("", effectiveSlug());

  const canSubmit = () =>
    canSubmitTeamOnboarding({
      busy: busy(),
      hasCreatedSpace: createdSpace() !== null,
      draftNameValid: spaceName().trim().length > 0,
      needsRuntime: needsRuntime(),
      model: runtimeModel(),
      templateSelected: Boolean(templateId()),
      templateReady: Boolean(selectedTemplate()) && templateDetailReady(),
    });

  const summaryText = () => {
    const empCount = computeOnboardingEmployeeCount(amadeusOn(), templateEmpCount());
    const tpl = selectedTemplate();
    return buildOnboardingSummaryParts({
      spaceName: spaceName().trim() || createdSpace()?.name || "",
      unnamedLabel: tr("team.onboarding.unnamed"),
      employeeCount: empCount,
      employeesLabel: trVars("team.onboarding.summaryEmployees", { count: empCount }),
      noEmployeesLabel: tr("team.onboarding.summaryNoEmployees"),
      templateLabel: tpl ? trVars("team.onboarding.summaryTemplate", { name: tpl.name }) : null,
    }).join(" · ");
  };

  async function markOnboardingComplete(): Promise<void> {
    const nowIso = new Date().toISOString();
    teamMeOnboardedAt.set(nowIso);
    const creds = credentials();
    if (connectionMode() === "real" && creds) {
      await completeTeamOnboarding(creds, refreshCurrentCredentials).catch((err) =>
        reportSilentError("onboarding.complete", err),
      );
    }
  }

  async function leaveWizard(
    targetSpace?: TeamSpaceItem | null,
    landOnChatEmployee?: TeamEmployeeDetail | null,
  ): Promise<void> {
    if (leaving) return;
    leaving = true;
    try {
      await markOnboardingComplete();
      closeTeamOnboarding();
      if (targetSpace) {
        appMode.set("team");
        await switchActiveSpace(targetSpace.id);
        if (landOnChatEmployee) {
          const resolved =
            spaceEmployees().find((emp) => emp.id === landOnChatEmployee.id) ?? landOnChatEmployee;
          await selectOrStartEmployeeChat({
            mode: connectionMode(),
            creds: credentials(),
            spaceId: targetSpace.id,
            employee: resolved,
            refreshToken: refreshCurrentCredentials,
          }).catch((err) => reportSilentError("onboarding.openAmadeusChat", err));
          activeTeamNav.set("chat");
        } else {
          activeTeamNav.set("issues");
        }
        return;
      }
      appMode.set(teamOnboardingBackMode());
    } finally {
      leaving = false;
    }
  }

  async function handleSubmit(): Promise<void> {
    if (!canSubmit()) return;
    busy.set(true);
    failureMsg.set("");
    try {
      let target = createdSpace();
      if (!target) {
        try {
          const res = await createNewTeamSpace({
            name: spaceName().trim(),
            slug: effectiveSlug(),
            issue_prefix: effectivePrefix(),
            description: spaceDesc().trim(),
          });
          if (!res.ok) {
            failureMsg.set(res.error);
            return;
          }
          target = res.space;
          createdSpace.set(target);
        } catch (err) {
          failureMsg.set(err instanceof Error ? err.message : String(err));
          return;
        }
      }

      const tpl = selectedTemplate();
      if (needsInstall() && tpl) {
        try {
          const installItemsPayload = buildTemplateInstallItems(previewItems(), {
            engine: runtimeEngine(),
            model: runtimeModel().trim(),
            effort: runtimeEffort(),
          });
          await installTemplateAction({
            mode: connectionMode(),
            creds: credentials(),
            template: tpl,
            spaceId: target.id,
            refreshToken: refreshCurrentCredentials,
            items: installItemsPayload,
          });
          templateInstalled.set(true);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          failureMsg.set(trVars("team.onboarding.installFailed", { name: target.name, reason }));
          return;
        }
      }

      let amadeusEmployee: TeamEmployeeDetail | null = null;
      if (amadeusOn()) {
        try {
          const creds = credentials();
          const fallbackEngine = runtimeEngine() === "codex" ? "codex" : "claude-code";
          if (connectionMode() === "real" && creds) {
            const bea = await ensureBeatriceEmployee(
              creds,
              target.id,
              {
                engine: runtimeEngine(),
                language: currentLocale().startsWith("zh") ? "zh" : "en",
                model: runtimeModel().trim(),
                effort: runtimeEffort(),
              },
              refreshCurrentCredentials,
            );
            if (typeof bea.id === "string" && bea.id.trim()) {
              const displayName =
                typeof bea.display_name === "string" && bea.display_name.trim()
                  ? bea.display_name
                  : typeof bea.name === "string" && bea.name.trim()
                    ? bea.name
                    : "Amadeus";
              amadeusEmployee = {
                id: bea.id,
                name: typeof bea.name === "string" && bea.name.trim() ? bea.name : displayName,
                display_name: displayName,
                engine: fallbackEngine,
                model: typeof bea.model === "string" ? bea.model : runtimeModel().trim(),
                role: typeof bea.role === "string" ? bea.role : "assistant",
                status: "online",
                can_invoke: true,
              };
            }
          } else {
            amadeusEmployee = {
              id: "emp-amadeus",
              name: "amadeus",
              display_name: "Amadeus",
              engine: fallbackEngine,
              model: runtimeModel().trim(),
              role: "assistant",
              status: "online",
              can_invoke: true,
            };
          }
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          failureMsg.set(trVars("team.onboarding.amadeusFailed", { name: target.name, reason }));
          return;
        }
      }

      showToast({ title: tr("team.spaceCreated"), description: target.name, tone: "success" });
      await leaveWizard(target, amadeusEmployee);
    } finally {
      busy.set(false);
    }
  }

  const cardStyle = () => ({
    padding: SPACE["4"],
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
    backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceCard),
    gap: SPACE["3"],
  });

  const inputStyle = () => ({
    paddingHorizontal: SPACE["2.5"],
    paddingVertical: SPACE["2"],
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
    backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
    fontSize: FONT["13"],
    color: themeColor("settings-input-text", tokens().textPrimary),
    placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
    caretColor: themeColor("caret-accent", tokens().accentBg),
  });

  return (
    <View
      testID="team-onboarding-view"
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 60,
        backgroundColor: themeColor("settings-bg", tokens().surface),
      }}
    >
      {/* Top 46px drag area + Windows/Linux controls */}
      <View
        desktop={WINDOW_DRAG_DESKTOP}
        style={{
          height: TITLE_BAR_HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingRight: SPACE["2"],
        }}
      >
        <If when={!isMac()}>
          <View desktop={WINDOW_NO_DRAG_DESKTOP}>
            <WindowControls />
          </View>
        </If>
      </View>

      <Scroll
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{
          paddingHorizontal: SPACE["6"],
          paddingBottom: SPACE["10"],
          alignItems: "center",
        }}
      >
        <View style={{ width: "100%", maxWidth: 920, gap: SPACE["5"], paddingTop: SPACE["4"] }}>
          {/* Header: Back arrow + 24px Title (upstream TeamOnboarding.tsx:307-321) */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2.5"] }}>
            <Button
              testID="team-onboarding-back-btn"
              disabled={busy()}
              accessibilityLabel={tr("team.onboarding.back")}
              onPress={() => void leaveWizard(createdSpace())}
              hoverStyle={{ backgroundColor: themeColor("titlebar-button-hover", tokens().surfaceHover) }}
              style={{
                width: 28,
                height: 28,
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="arrow-left" size={18} color={themeColor("settings-back-icon", tokens().textSecondary)} />
            </Button>
            <Text style={{ fontSize: FONT["2xl"], fontWeight: WEIGHT.medium, color: themeColor("settings-back-text", tokens().textPrimary) }}>
              {tr("team.onboarding.title")}
            </Text>
          </View>

          {/* 1. Start From: Blank Space or Template Library */}
          <View testID="team-onboarding-start-section" style={cardStyle()}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.onboarding.startTitle")}
              </Text>
              <If when={teamTemplates().length > 0}>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {trVars("team.onboarding.libraryCount", { count: teamTemplates().length })}
                </Text>
              </If>
            </View>

            <If when={teamTemplates().length >= TEAM_ONBOARDING_SEARCH_FROM}>
              <Input
                testID="team-onboarding-tpl-search"
                disabled={locked()}
                value={templateSearch()}
                placeholder={tr("team.onboarding.searchTemplates")}
                onChange={({ value }) => templateSearch.set(value)}
                style={inputStyle()}
              />
            </If>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] }}>
              <Button
                testID="team-onboarding-tpl-blank"
                disabled={locked()}
                onPress={() => templateId.set("")}
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["2"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor:
                    templateId() === ""
                      ? themeColor("accent-cta-bg", tokens().accentBg)
                      : themeColor("border-default", tokens().borderSubtle),
                  backgroundColor:
                    templateId() === ""
                      ? themeColor("surface-chip", tokens().accentSoft)
                      : themeColor("surface-elevated", tokens().surfaceElevated),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1.5"],
                  opacity: locked() ? 0.55 : 1,
                }}
              >
                <Icon name="plus" size={14} color={themeColor("text-primary", tokens().textPrimary)} />
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.onboarding.blank")}
                </Text>
              </Button>

              <Each of={filteredTemplates()} key={(t) => t.id}>
                {(tpl) => {
                  const selected = () => templateId() === tpl().id;
                  return (
                    <Button
                      testID={`team-onboarding-tpl-${tpl().id}`}
                      disabled={locked()}
                      onPress={() => templateId.set(tpl().id)}
                      style={{
                        paddingHorizontal: SPACE["3"],
                        paddingVertical: SPACE["2"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: selected()
                          ? themeColor("accent-cta-bg", tokens().accentBg)
                          : themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: selected()
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["1.5"],
                        opacity: locked() ? 0.55 : 1,
                      }}
                    >
                      <Icon name="boxes" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tpl().name}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>

            <If when={Boolean(selectedTemplate())}>
              <View
                testID="team-onboarding-tpl-preview"
                style={{
                  padding: SPACE["3"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                  gap: SPACE["1.5"],
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${tr("team.onboarding.templateContents")} · ${selectedTemplate()?.name ?? ""}`}
                </Text>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {selectedTemplate()?.description ?? ""}
                </Text>
                <If when={previewItems().length > 0}>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                    <Each of={previewItems()} key={(item) => `${item.kind}:${item.key ?? item.name}`}>
                      {(item) => (
                        <View style={{ paddingHorizontal: SPACE["2"], paddingVertical: 2, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-elevated", tokens().surfaceCard) }}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{`${item().kind}: ${item().name}`}</Text>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>
              </View>
            </If>
          </View>

          {/* 2. Space Name, Description & Collapsible Slug/Prefix */}
          <View testID="team-onboarding-name-section" style={cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.onboarding.spaceNameTitle")}
            </Text>
            <Input
              testID="team-onboarding-name-input"
              disabled={locked()}
              value={spaceName()}
              placeholder={tr("team.newSpaceNamePlaceholder")}
              onChange={({ value }) => spaceName.set(value)}
              style={inputStyle()}
            />
            <Input
              testID="team-onboarding-desc-input"
              disabled={locked()}
              value={spaceDesc()}
              placeholder={tr("team.onboarding.spaceDescPlaceholder")}
              onChange={({ value }) => spaceDesc.set(value)}
              style={inputStyle()}
            />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text testID="team-onboarding-slug-preview" style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {`slug: ${effectiveSlug()} · prefix: ${effectivePrefix()}`}
              </Text>
              <Button
                testID="team-onboarding-advanced-toggle"
                disabled={locked()}
                onPress={() => showAdvanced.set(!showAdvanced())}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.onboarding.advancedToggle")}
                </Text>
              </Button>
            </View>
            <If when={showAdvanced()}>
              <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-onboarding-slug-input"
                    disabled={locked()}
                    value={spaceSlug()}
                    placeholder={effectiveSlug()}
                    onChange={({ value }) => spaceSlug.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <View style={{ width: 140 }}>
                  <Input
                    testID="team-onboarding-prefix-input"
                    disabled={locked()}
                    value={spacePrefix()}
                    placeholder={effectivePrefix()}
                    onChange={({ value }) => spacePrefix.set(value)}
                    style={inputStyle()}
                  />
                </View>
              </View>
            </If>
          </View>

          {/* 3. Team Assistant (Amadeus) + Shared Runtime (Engine / Model / Effort) */}
          <View testID="team-onboarding-assistant-section" style={cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.onboarding.assistant")}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2.5"] }}>
                <TeamAvatarBadge name="Amadeus" kind="employee" size="md" />
                <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  Amadeus
                </Text>
              </View>
              <AppSwitch
                testID="team-onboarding-amadeus-switch"
                checked={amadeusOn()}
                disabled={busy()}
                accessibilityLabel={tr("team.onboarding.amadeusEnable")}
                onChange={(checked) => amadeusOn.set(checked)}
              />
            </View>

            <If when={needsRuntime()}>
              <View testID="team-onboarding-runtime-fields" style={{ gap: SPACE["2.5"], paddingTop: SPACE["1"] }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                  <Text style={{ width: 72, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.onboarding.engineLabel")}
                  </Text>
                  {(["claude", "codex"] as const).map((eng) => (
                    <Button
                      testID={`team-onboarding-engine-${eng}`}
                      disabled={busy()}
                      onPress={() => runtimeEngine.set(eng)}
                      style={{
                        paddingHorizontal: SPACE["3"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        borderWidth: 1,
                        borderColor:
                          runtimeEngine() === eng
                            ? themeColor("accent-cta-bg", tokens().accentBg)
                            : themeColor("border-default", tokens().borderSubtle),
                        backgroundColor:
                          runtimeEngine() === eng
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {eng === "claude" ? "Claude Code" : "Codex"}
                      </Text>
                    </Button>
                  ))}
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                  <Text style={{ width: 72, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.onboarding.modelLabel")}
                  </Text>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <Input
                      testID="team-onboarding-model-input"
                      disabled={busy()}
                      value={runtimeModel()}
                      onChange={({ value }) => runtimeModel.set(value)}
                      style={inputStyle()}
                    />
                  </View>
                  <If when={availableModels().length > 0}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                      <Each of={availableModels().slice(0, 4)} key={(m) => m.id}>
                        {(m) => (
                          <Button
                            onPress={() => runtimeModel.set(m().id)}
                            style={{
                              paddingHorizontal: SPACE["2"],
                              paddingVertical: 2,
                              borderRadius: RADIUS.full,
                              backgroundColor:
                                runtimeModel() === m().id
                                  ? themeColor("surface-chip", tokens().accentSoft)
                                  : themeColor("surface-elevated", tokens().surfaceElevated),
                            }}
                          >
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {m().label}
                            </Text>
                          </Button>
                        )}
                      </Each>
                    </View>
                  </If>
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                  <Text style={{ width: 72, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.onboarding.effortLabel")}
                  </Text>
                  {EFFORT_OPTIONS.map((opt) => (
                    <Button
                      testID={`team-onboarding-effort-${opt.value || "default"}`}
                      disabled={busy()}
                      onPress={() => runtimeEffort.set(opt.value)}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        backgroundColor:
                          runtimeEffort() === opt.value
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr(opt.labelKey)}
                      </Text>
                    </Button>
                  ))}
                </View>
              </View>
            </If>
          </View>

          {/* Error banner with partial-failure hint */}
          <If when={Boolean(failureMsg())}>
            <View
              testID="team-onboarding-error-banner"
              style={{
                padding: SPACE["3.5"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated),
                gap: SPACE["1"],
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {failureMsg()}
              </Text>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.onboarding.failedHint")}
              </Text>
            </View>
          </If>

          {/* Footer: Summary + Cancel/Open Space + Create/Retry */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2.5"], paddingTop: SPACE["1"] }}>
            <Text
              testID="team-onboarding-summary"
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.xs,
                color: themeColor("text-secondary", tokens().textSecondary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {summaryText()}
            </Text>
            <Button
              testID="team-onboarding-cancel-btn"
              disabled={busy()}
              onPress={() => void leaveWizard(createdSpace())}
              style={{
                height: 36,
                paddingHorizontal: SPACE["4"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderSubtle),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {createdSpace() ? tr("team.onboarding.enterSpace") : tr("common.cancel")}
              </Text>
            </Button>
            <Button
              testID="team-onboarding-submit-btn"
              disabled={!canSubmit()}
              onPress={() => void handleSubmit()}
              style={{
                height: 36,
                paddingHorizontal: SPACE["4"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                justifyContent: "center",
                opacity: canSubmit() ? 1 : 0.45,
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {createdSpace() ? tr("team.onboarding.retry") : tr("team.onboarding.create")}
              </Text>
            </Button>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
