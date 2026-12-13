import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  capabilitiesByEngine,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { manageSquadSkillTemplateSpaceP2Action } from "../../state/teamP2Store";
import {
  installTemplateAction,
  previewTemplateAction,
  teamTemplates,
  templateInstalls,
  templatePreviewById,
  undoTemplateInstallAction,
} from "../../state/teamWaveCStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { fetchTemplateDetailById } from "../../transport/teamP2Client";
import type { TeamTemplateItem } from "../../transport/types";
import { canManageSpace } from "./spaceSettingsModel";
import { buildTemplateInstallItems, extractTemplateContentItems } from "./teamOnboardingModel";
import { SpaceSettingsAndTemplateP2Controls } from "./TeamOrgP2Panels";

/**
 * Team Space Templates (`M6:team/TemplatesSettings`):
 * Aligns with upstream `pages/settings/TemplatesSettings.tsx`:
 * - Admin publish section + library search + template cards with version/source/counts
 * - Detail / preview drawer with install, publish new version (source space + canWithdraw), and withdraw (confirm)
 * - Installed templates history with version badge, newer version indicator, item chips (strikethrough when gone), and undo confirm
 */
export function TeamTemplatesView(props: { cardStyle: () => Record<string, unknown> }) {
  const tokens = () => activeTheme().tokens;
  const sp = () => activeSpace();
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const canManage = () => canManageSpace(sp()?.role);
  const myUserId = () => credentials()?.userId ?? (connectionMode() === "demo" ? "usr-demo-1" : "");

  const query = signal("");
  const viewingId = signal<string | null>(null);

  effect(() => {
    const id = spId();
    const creds = credentials();
    if (connectionMode() === "real" && creds && id) {
      void manageSquadSkillTemplateSpaceP2Action(
        "real",
        creds,
        { kind: "template-installs", spaceId: id },
        refreshCurrentCredentials,
      ).catch((err) => reportSilentError("features.team.TeamTemplatesView.installs", err));
    }
  });

  const filteredTemplates = () => {
    const q = query().trim().toLowerCase();
    const list = teamTemplates();
    if (!q) return list;
    return list.filter((tpl) =>
      [tpl.name, tpl.description, tpl.published_by_name, tpl.source_space_name, tpl.category].some((v) =>
        v?.toLowerCase().includes(q),
      ),
    );
  };

  function canWithdrawTemplate(tpl: TeamTemplateItem): boolean {
    if (typeof tpl.can_withdraw === "boolean") return tpl.can_withdraw;
    return Boolean(myUserId()) && tpl.published_by === myUserId();
  }

  async function handleWithdraw(tpl: TeamTemplateItem): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: trVars("team.templates.withdrawConfirm", { name: tpl.name }),
      destructive: true,
    });
    if (!ok) return;
    const msg = await manageSquadSkillTemplateSpaceP2Action(
      connectionMode(),
      credentials(),
      { kind: "template-withdraw", templateId: tpl.id },
      refreshCurrentCredentials,
    );
    teamTemplates.update((list) => list.filter((t) => t.id !== tpl.id));
    if (viewingId() === tpl.id) viewingId.set(null);
    showToast({ title: msg, tone: "info" });
  }

  return (
    <View testID="team-templates-view" style={{ gap: SPACE["3.5"] }}>
      <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
        {tr("team.templates.subtitle")}
      </Text>

      <If when={!canManage()}>
        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.templates.memberHint")}
        </Text>
      </If>

      {/* Search bar */}
      <Input
        testID="team-tpl-search-input"
        value={query()}
        placeholder={tr("team.templates.search")}
        onChange={({ value }) => query.set(value)}
        style={{
          paddingHorizontal: SPACE["2.5"],
          paddingVertical: SPACE["1.5"],
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
          backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
          fontSize: FONT["13"],
          color: themeColor("settings-input-text", tokens().textPrimary),
          placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
        }}
      />

      {/* Template library */}
      <View style={{ gap: SPACE["2.5"] }}>
        <If when={teamTemplates().length === 0}>
          <Text style={{ paddingVertical: SPACE["4"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("team.templates.empty")}
          </Text>
        </If>
        <If when={teamTemplates().length > 0 && filteredTemplates().length === 0}>
          <Text style={{ paddingVertical: SPACE["4"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("team.templates.noMatch")}
          </Text>
        </If>
        <Each of={filteredTemplates()} key={(tpl) => tpl.id}>
          {(tpl) => {
            const preview = () => templatePreviewById()[tpl().id] ?? null;
            const isExpanded = () => viewingId() === tpl().id;
            return (
              <View testID={`team-tpl-${tpl().id}`} style={props.cardStyle()}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: SPACE["2"] }}>
                  <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                      <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tpl().name}
                      </Text>
                      <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {`v${tpl().version ?? 1}`}
                        </Text>
                      </View>
                      <If when={Boolean(tpl().source_space_name)}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {tpl().source_space_name}
                        </Text>
                      </If>
                    </View>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {`${tpl().category} · ${tpl().employees_count} employees · ${tpl().skills_count} skills`}
                    </Text>
                  </View>

                  <View style={{ flexDirection: "row", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                    <Button
                      testID={`team-tpl-preview-${tpl().id}`}
                      onPress={() => {
                        viewingId.set(isExpanded() ? null : tpl().id);
                        void previewTemplateAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          templateId: tpl().id,
                          spaceId: spId(),
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr("team.templates.preview")}
                      </Text>
                    </Button>
                    <If when={canWithdrawTemplate(tpl())}>
                      <Button
                        testID={`team-tpl-withdraw-${tpl().id}`}
                        onPress={() => void handleWithdraw(tpl())}
                        style={{
                          paddingHorizontal: SPACE["2.5"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.lg,
                          borderWidth: 1,
                          borderColor: themeColor("error-border", tokens().destructive),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                          {tr("team.p2.withdraw")}
                        </Text>
                      </Button>
                    </If>
                    <If when={canManage()}>
                      <Button
                        testID={`team-tpl-install-${tpl().id}`}
                        onPress={() => {
                          void (async () => {
                            try {
                              let items: Record<string, Record<string, unknown>> | undefined;
                              const creds = credentials();
                              if (connectionMode() === "real" && creds) {
                                const detail = await fetchTemplateDetailById(creds, tpl().id, refreshCurrentCredentials);
                                const content =
                                  detail && typeof detail.content === "object" && detail.content !== null
                                    ? (detail.content as Record<string, unknown>)
                                    : undefined;
                                const cap = capabilitiesByEngine()["claude-code"];
                                items = buildTemplateInstallItems(extractTemplateContentItems(content), {
                                  engine: "claude",
                                  model: cap?.defaultModel || cap?.availableModels?.[0]?.id || "claude-sonnet-4-6",
                                  effort: "",
                                });
                              }
                              const rec = await installTemplateAction({
                                mode: connectionMode(),
                                creds,
                                template: tpl(),
                                spaceId: spId(),
                                refreshToken: refreshCurrentCredentials,
                                items,
                              });
                              showToast({
                                title: tr("team.templates.installed"),
                                description: rec.template_name,
                                tone: "success",
                              });
                            } catch (err) {
                              showToast({
                                title: tr("team.templates.install"),
                                description: err instanceof Error ? err.message : String(err),
                                tone: "error",
                              });
                            }
                          })();
                        }}
                        style={{
                          paddingHorizontal: SPACE["3"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.lg,
                          backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                          {tr("team.templates.install")}
                        </Text>
                      </Button>
                    </If>
                  </View>
                </View>

                <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tpl().description}
                </Text>

                <If when={preview()}>
                  {(pv) => (
                    <View
                      testID={`team-tpl-preview-box-${tpl().id}`}
                      style={{
                        padding: SPACE["2.5"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                        gap: SPACE["1"],
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("info-700", tokens().info) }}>
                        {tr("team.templates.previewHeading")}
                      </Text>
                      <Each of={pv().items} key={(it) => `${it.kind}-${it.name}`}>
                        {(it) => (
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {`• [${it().kind}] ${it().name}${it().conflict ? " (conflict)" : ""}`}
                          </Text>
                        )}
                      </Each>
                    </View>
                  )}
                </If>
              </View>
            );
          }}
        </Each>
      </View>

      {/* Installs history section (Upstream InstallsSection) */}
      <If when={templateInstalls().length > 0}>
        <View testID="team-tpl-installs-list" style={props.cardStyle()}>
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.templates.installHistory")}
          </Text>
          <Each of={templateInstalls()} key={(rec) => rec.id}>
            {(rec) => {
              const hasNewer = () =>
                !rec().undone &&
                rec().latest_version != null &&
                (rec().latest_version ?? 0) > (rec().template_version ?? 1);
              return (
                <View
                  testID={`team-tpl-install-rec-${rec().id}`}
                  style={{
                    paddingVertical: SPACE["2"],
                    borderTopWidth: 1,
                    borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                    gap: SPACE["1.5"],
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] }}>
                    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {rec().template_name}
                      </Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {`v${rec().template_version ?? 1} · ${rec().undone ? tr("team.templates.undone") : rec().installed_at}`}
                      </Text>
                      <If when={hasNewer()}>
                        <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.full, backgroundColor: themeColor("warning-bg-soft", tokens().surfaceChip) }}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("warning-fg", tokens().warning) }}>
                            {trVars("team.templates.newerBadge", { version: rec().latest_version ?? 1 })}
                          </Text>
                        </View>
                      </If>
                    </View>
                    <If when={!rec().undone && canManage()}>
                      <Button
                        testID={`team-tpl-undo-${rec().id}`}
                        onPress={async () => {
                          const ok = await requestConfirm({
                            testID: "confirm-dialog",
                            title: trVars("team.templates.undoConfirm", { name: rec().template_name }),
                            destructive: true,
                          });
                          if (!ok) return;
                          await undoTemplateInstallAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            installId: rec().id,
                            refreshToken: refreshCurrentCredentials,
                          });
                        }}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("warning-fg", tokens().warning),
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1"],
                        }}
                      >
                        <Icon name="rotate-ccw" size={11} color={themeColor("warning-fg", tokens().warning)} />
                        <Text style={{ fontSize: FONT.xs, color: themeColor("warning-fg", tokens().warning) }}>
                          {tr("team.templates.undo")}
                        </Text>
                      </Button>
                    </If>
                  </View>
                  <If when={(rec().items?.length ?? 0) > 0}>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                      <Each of={rec().items ?? []} key={(it) => `${it.kind}:${it.id}`}>
                        {(it) => (
                          <View
                            style={{
                              paddingHorizontal: SPACE["2"],
                              paddingVertical: 1,
                              borderRadius: RADIUS.full,
                              backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                              opacity: it().present ? 1 : 0.55,
                            }}
                          >
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {`${it().kind}: ${it().name}`}
                            </Text>
                          </View>
                        )}
                      </Each>
                    </View>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </If>

      <If when={canManage()}>
        <SpaceSettingsAndTemplateP2Controls mode="templates" />
      </If>
    </View>
  );
}
