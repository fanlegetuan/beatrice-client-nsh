import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  addVcsConnectionAction,
  createSpacePropertyAction,
  deletePropertyAction,
  previewAndJoinShareLinkAction,
  removeVcsConnectionAction,
  saveGuestProjectAccessAction,
  saveSpaceWakeupAction,
  saveTeamDevicePrefsAction,
  shareLinkPreviewResult,
  spaceCustomProperties,
  spaceNotificationPrefs,
  spaceVcsConnections,
  spaceWakeupConfig,
  spaceWakeupEnabled,
  spaceWakeupInstruction,
  teamDevicePrefs,
  toggleArchivePropertyAction,
  updateNotificationPrefAction,
} from "../../state/teamP1Store";
import { spaceProjects } from "../../state/teamStore";
import { activeTheme } from "../../theme/themeStore";
import type { SpaceCustomProperty } from "../../transport/teamP1Client";
import { TeamTemplatesView } from "./TeamTemplatesView";

const PROPERTY_TYPES: ReadonlyArray<SpaceCustomProperty["type"]> = [
  "text",
  "number",
  "select",
  "multi_select",
  "date",
  "checkbox",
  "url",
  "actor",
];

const NOTIFICATION_KEYS: ReadonlyArray<string> = [
  "others_issues",
  "assignments",
  "status_changes",
  "comments",
  "mentions",
  "agent_activity",
  "chat_replies",
];

function resolveSpaceId(): string {
  const sp = activeSpaceId();
  if (sp) return sp;
  return connectionMode() === "demo" ? "space-eng" : "";
}

/** Share-Link Onboarding & Guest Project Access card mounted inside Team Space Settings -> Members tab. */
export function ShareLinkOnboardingCard() {
  const tokens = () => activeTheme().tokens;
  const codeDraft = signal("");
  const guestUserIdDraft = signal("");
  const guestProjectsDraft = signal("");

  async function handlePreview(): Promise<void> {
    const res = await previewAndJoinShareLinkAction(
      connectionMode(),
      credentials(),
      codeDraft(),
      false,
      refreshCurrentCredentials,
    );
    showToast({ title: res.message, tone: res.ok ? "success" : "error" });
  }

  async function handleConfirmJoin(): Promise<void> {
    const preview = shareLinkPreviewResult();
    if (!preview) return;
    const res = await previewAndJoinShareLinkAction(
      connectionMode(),
      credentials(),
      preview.code,
      true,
      refreshCurrentCredentials,
    );
    codeDraft.set("");
    showToast({ title: res.message, tone: res.ok ? "success" : "error" });
  }

  async function handleSaveGuestAccess(): Promise<void> {
    const sp = resolveSpaceId();
    const uid = guestUserIdDraft().trim();
    const pids = guestProjectsDraft()
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!sp || !uid || pids.length === 0) return;
    await saveGuestProjectAccessAction(
      connectionMode(),
      credentials(),
      sp,
      uid,
      pids,
      refreshCurrentCredentials,
    );
    guestUserIdDraft.set("");
    showToast({ title: tr("team.p1.guestSaved"), tone: "success" });
  }

  function toggleGuestProjectId(pid: string): void {
    const list = guestProjectsDraft()
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const next = list.includes(pid) ? list.filter((id) => id !== pid) : [...list, pid];
    guestProjectsDraft.set(next.join(", "));
  }

  return (
    <View
      testID="team-share-link-onboarding-card"
      style={{
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 8,
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
        {tr("team.p1.shareLinkJoinTitle")}
      </Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-share-code-input"
            value={codeDraft()}
            placeholder={tr("team.p1.shareCodePlaceholder")}
            onChange={({ value }) => codeDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="team-share-code-preview-btn"
          onPress={() => void handlePreview()}
          style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
            {tr("team.p1.previewJoin")}
          </Text>
        </Button>
      </View>

      <If when={shareLinkPreviewResult()}>
        {(preview) => (
          <View
            testID="team-share-code-preview-result"
            style={{
              padding: 8,
              borderRadius: 7,
              backgroundColor: tokens().surfaceElevated,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
              {`${preview().space_name} (${preview().role})`}
            </Text>
            <Button
              testID="team-share-code-confirm-btn"
              onPress={() => void handleConfirmJoin()}
              style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().success }}
            >
              <Text style={{ fontSize: 10, fontWeight: "600", color: "#ffffff" }}>
                {tr("team.p1.confirmJoin")}
              </Text>
            </Button>
          </View>
        )}
      </If>

      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
        {tr("team.p1.guestProjectsTitle")}
      </Text>
      <If when={spaceProjects().length > 0}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          <Each of={spaceProjects()} key={(p) => p.id}>
            {(proj) => {
              const selected = () =>
                guestProjectsDraft()
                  .split(",")
                  .map((s) => s.trim())
                  .includes(proj().id);
              return (
                <Button
                  onPress={() => toggleGuestProjectId(proj().id)}
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
                    backgroundColor: selected() ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{proj().name}</Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </If>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <View style={{ width: 130 }}>
          <Input
            testID="team-guest-uid-input"
            value={guestUserIdDraft()}
            placeholder="guest user_id"
            onChange={({ value }) => guestUserIdDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-guest-projects-input"
            value={guestProjectsDraft()}
            placeholder="project_id_1, project_id_2"
            onChange={({ value }) => guestProjectsDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="team-guest-save-btn"
          onPress={() => void handleSaveGuestAccess()}
          style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("team.settings.save")}</Text>
        </Button>
      </View>
    </View>
  );
}

/** Renders the 6 remaining AWB-safe Space Settings tabs (`templates`, `wakeups`, `properties`, `preferences`, `notifications`, `code`). */
export function TeamSpaceSettingsP1TabContent(props: {
  tab: "templates" | "wakeups" | "properties" | "preferences" | "notifications" | "code";
}) {
  const tokens = () => activeTheme().tokens;
  const wakeupDraft = signal(spaceWakeupInstruction());
  const propNameDraft = signal("");
  const propTypeDraft = signal<SpaceCustomProperty["type"]>("text");
  const propDescDraft = signal("");
  const vcsUrlDraft = signal("");
  const vcsTokenDraft = signal("");

  effect(() => {
    wakeupDraft.set(spaceWakeupInstruction());
  });

  const spaceId = () => resolveSpaceId();

  return (
    <View style={{ gap: 12 }}>
      <If when={props.tab === "templates"}>
        <View testID="team-settings-templates-tab">
          <TeamTemplatesView
            cardStyle={() => ({
              padding: 14,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
              gap: 10,
            })}
          />
        </View>
      </If>

      <If when={props.tab === "wakeups"}>
        <View
          testID="team-settings-wakeups-tab"
          style={{
            padding: 14,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.p1.wakeupsTitle")}
            </Text>
            <AppSwitch
              testID="team-settings-wakeup-switch"
              checked={spaceWakeupEnabled()}
              accessibilityLabel="child_done wakeup"
              onChange={(checked) => spaceWakeupEnabled.set(checked)}
            />
          </View>
          <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
            {spaceWakeupConfig().builtin_instruction}
          </Text>
          <If when={spaceWakeupConfig().customized > 0}>
            <Text testID="team-settings-wakeup-customized-count" style={{ fontSize: 10, color: tokens().info }}>
              {`Custom overrides active on ${spaceWakeupConfig().customized} issue(s)`}
            </Text>
          </If>
          <Input
            testID="team-settings-wakeup-instruction"
            multiline
            value={wakeupDraft()}
            placeholder={tr("team.p1.wakeupPlaceholder")}
            onChange={({ value }) => wakeupDraft.set(value)}
            style={{
              minHeight: 68,
              padding: 8,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />
          <Button
            testID="team-settings-wakeup-save"
            onPress={() => {
              void saveSpaceWakeupAction(
                connectionMode(),
                credentials(),
                spaceId(),
                spaceWakeupEnabled(),
                wakeupDraft(),
                refreshCurrentCredentials,
              );
              showToast({ title: tr("team.settings.saved"), tone: "success" });
            }}
            style={{ alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 7, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.settings.save")}
            </Text>
          </Button>
        </View>
      </If>

      <If when={props.tab === "properties"}>
        <View
          testID="team-settings-properties-tab"
          style={{
            padding: 14,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {`${tr("team.p1.propertiesTitle")} (${spaceCustomProperties().filter((p) => !p.archived).length}/20)`}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Input
                testID="team-prop-name-input"
                value={propNameDraft()}
                placeholder={tr("team.p1.propNamePlaceholder")}
                onChange={({ value }) => propNameDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 11,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Input
                testID="team-prop-desc-input"
                value={propDescDraft()}
                placeholder={tr("team.p1.propDescPlaceholder")}
                onChange={({ value }) => propDescDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 11,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="team-prop-add-btn"
              onPress={() => {
                void createSpacePropertyAction(
                  connectionMode(),
                  credentials(),
                  spaceId(),
                  propNameDraft(),
                  propTypeDraft(),
                  propDescDraft(),
                  refreshCurrentCredentials,
                );
                propNameDraft.set("");
                propDescDraft.set("");
              }}
              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                {tr("team.p1.addProperty")}
              </Text>
            </Button>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            <Each of={[...PROPERTY_TYPES]} key={(t) => t}>
              {(t) => (
                <Button
                  testID={`team-prop-type-${t()}`}
                  onPress={() => propTypeDraft.set(t())}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 5,
                    backgroundColor: propTypeDraft() === t() ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{t()}</Text>
                </Button>
              )}
            </Each>
          </View>
          <View style={{ gap: 6 }}>
            <Each of={spaceCustomProperties()} key={(p) => p.id}>
              {(prop) => (
                <View
                  testID={`team-prop-row-${prop().id}`}
                  style={{
                    padding: 8,
                    borderRadius: 7,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {`${prop().name} (${prop().type})${prop().archived ? " [Archived]" : ""}`}
                    </Text>
                    <If when={Boolean(prop().description)}>
                      <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{prop().description}</Text>
                    </If>
                  </View>
                  <View style={{ flexDirection: "row", gap: 5 }}>
                    <Button
                      onPress={() =>
                        void toggleArchivePropertyAction(connectionMode(), credentials(), prop(), refreshCurrentCredentials)
                      }
                      style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
                    >
                      <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                        {prop().archived ? tr("team.p1.unarchive") : tr("orca.archive")}
                      </Text>
                    </Button>
                    <Button
                      onPress={() =>
                        void deletePropertyAction(connectionMode(), credentials(), prop().id, refreshCurrentCredentials)
                      }
                      style={{ padding: 3 }}
                    >
                      <Icon name="trash-2" size={12} color={tokens().destructive} />
                    </Button>
                  </View>
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>

      <If when={props.tab === "preferences"}>
        <View
          testID="team-settings-preferences-tab"
          style={{
            padding: 14,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("team.p1.preferencesTitle")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.prefRunningReply")}</Text>
            <View style={{ flexDirection: "row", gap: 5 }}>
              {(["steer", "after_run"] as const).map((mode) => (
                <Button
                  testID={`team-pref-reply-${mode}`}
                  onPress={() =>
                    void saveTeamDevicePrefsAction(connectionMode(), credentials(), { runningReply: mode }, refreshCurrentCredentials)
                  }
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor:
                      teamDevicePrefs().runningReply === mode ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{mode}</Text>
                </Button>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.prefIssueOpenMode")}</Text>
            <View style={{ flexDirection: "row", gap: 5 }}>
              {(["page", "peek"] as const).map((mode) => (
                <Button
                  testID={`team-pref-open-${mode}`}
                  onPress={() =>
                    void saveTeamDevicePrefsAction(connectionMode(), credentials(), { issueOpenMode: mode }, refreshCurrentCredentials)
                  }
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor:
                      teamDevicePrefs().issueOpenMode === mode ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{mode}</Text>
                </Button>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.prefQuotaRetry")}</Text>
            <AppSwitch
              testID="team-pref-quota-retry-switch"
              checked={teamDevicePrefs().teamQuotaAutoRetry}
              accessibilityLabel="team quota auto retry"
              onChange={(checked) =>
                void saveTeamDevicePrefsAction(
                  connectionMode(),
                  credentials(),
                  { teamQuotaAutoRetry: checked },
                  refreshCurrentCredentials,
                )
              }
            />
          </View>
        </View>
      </If>

      <If when={props.tab === "notifications"}>
        <View
          testID="team-settings-notifications-tab"
          style={{
            padding: 14,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("team.p1.notificationsTitle")}
          </Text>
          <Each of={[...NOTIFICATION_KEYS]} key={(k) => k}>
            {(key) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingVertical: 4,
                  borderBottomWidth: 1,
                  borderColor: tokens().borderSubtle,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{key()}</Text>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  {(["all", "key_updates", "muted"] as const).map((val) => (
                    <Button
                      testID={`team-notif-${key()}-${val}`}
                      onPress={() =>
                        void updateNotificationPrefAction(
                          connectionMode(),
                          credentials(),
                          spaceId(),
                          key(),
                          val,
                          refreshCurrentCredentials,
                        )
                      }
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 3,
                        borderRadius: 5,
                        backgroundColor:
                          spaceNotificationPrefs()[key()] === val
                            ? tokens().accentSoft
                            : tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{val}</Text>
                    </Button>
                  ))}
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={props.tab === "code"}>
        <View
          testID="team-settings-code-tab"
          style={{
            padding: 14,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("team.p1.codeVcsTitle")}
          </Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <Input
                testID="team-vcs-url-input"
                value={vcsUrlDraft()}
                placeholder="https://gitlab.example.com"
                onChange={({ value }) => vcsUrlDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 11,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <View style={{ flex: 1, minWidth: 150 }}>
              <Input
                testID="team-vcs-token-input"
                value={vcsTokenDraft()}
                placeholder="glpat-..."
                onChange={({ value }) => vcsTokenDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 11,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="team-vcs-add-btn"
              onPress={() => {
                void addVcsConnectionAction(
                  connectionMode(),
                  credentials(),
                  spaceId(),
                  vcsUrlDraft(),
                  vcsTokenDraft(),
                  refreshCurrentCredentials,
                );
                vcsUrlDraft.set("");
                vcsTokenDraft.set("");
              }}
              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                {tr("team.p1.addVcs")}
              </Text>
            </Button>
          </View>
          <View style={{ gap: 6 }}>
            <Each of={spaceVcsConnections()} key={(c) => c.id}>
              {(conn) => (
                <View
                  testID={`team-vcs-row-${conn().id}`}
                  style={{
                    padding: 8,
                    borderRadius: 7,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {conn().instance_url}
                    </Text>
                    <If when={Boolean(conn().repo_namespace)}>
                      <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                        {`namespace: ${conn().repo_namespace}`}
                      </Text>
                    </If>
                  </View>
                  <Button
                    onPress={() =>
                      void removeVcsConnectionAction(connectionMode(), credentials(), conn().id, refreshCurrentCredentials)
                    }
                    style={{ padding: 4 }}
                  >
                    <Icon name="trash-2" size={12} color={tokens().destructive} />
                  </Button>
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}
