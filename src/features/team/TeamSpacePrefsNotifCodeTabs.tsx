import { Clipboard, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeTeamNav,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  resolveActiveSpaceId,
  saveActiveSpaceGeneral,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import {
  addVcsConnectionAction,
  loadSpaceSettingsP1Action,
  removeVcsConnectionAction,
  saveTeamDevicePrefsAction,
  spaceNotificationPrefs,
  spaceNotificationPrefsError,
  spaceNotificationPrefsLoaded,
  spaceVcsConnections,
  teamDevicePrefs,
  updateNotificationPrefAction,
  updateVcsNamespaceAction,
} from "../../state/teamP1Store";
import { lastRotatedVcsSecret, manageSquadSkillTemplateSpaceP2Action } from "../../state/teamP2Store";
import { spaceStatuses } from "../../state/teamSpaceSettingsStore";
import { spaceEmployees } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SpaceVcsConnection } from "../../transport/teamP1Client";
import { QuotaRetrySection } from "../settings/QuotaRetrySection";
import {
  MANUAL_CREATE_FIELDS,
  NOTIFICATION_GROUPS,
  QUICK_CREATE_FIELDS,
  canManageSpace,
  classifyVcsConnectError,
  getSpaceCreateFields,
  isNotificationEnabled,
  mergeStatusValue,
  saveTeamSpaceUiPrefs,
  setSpaceCreateFieldVisible,
  teamSpaceUiPrefs,
  type NotificationPrefKey,
} from "./spaceSettingsModel";
import { TeamLoadErrorBanner } from "./TeamNavBits";

/** Upstream-aligned Preferences, Notifications, and Code/VCS (GitLab only) Space Settings tabs. */
export function TeamSpacePrefsNotifCodeTabs(props: {
  tab: "preferences" | "notifications" | "code";
  flashAnchor?: () => string | null;
}) {
  const tokens = () => activeTheme().tokens;
  const styles = {
    cardStyle: () => ({
      padding: SPACE["3.5"],
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
      backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceCard),
      gap: SPACE["2.5"],
    }),
    inputStyle: () => ({
      paddingHorizontal: SPACE["2.5"],
      paddingVertical: SPACE["1.5"],
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
      backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
      fontSize: FONT["13"],
      color: themeColor("settings-input-text", tokens().textPrimary),
      placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
    }),
  };

  const sp = () => activeSpace();
  const spaceId = () => resolveActiveSpaceId();
  const canManage = () => canManageSpace(sp()?.role);
  const flash = (anchor: string) => props.flashAnchor?.() === anchor;

  const vcsUrlDraft = signal("");
  const vcsTokenDraft = signal("");
  const vcsErrorKey = signal<string | null>(null);
  const vcsErrorCode = signal<string | undefined>(undefined);
  const vcsErrorDetail = signal<string | null>(null);
  const revealedWebhook = signal<SpaceVcsConnection | null>(null);
  const editingNsConnId = signal<string | null>(null);
  const editNsDraft = signal("");

  const spaceSettings = () => sp()?.settings ?? {};
  const mergeStatus = () => mergeStatusValue(spaceSettings());
  const mergeStatusCandidates = () => {
    const nonBlocked = spaceStatuses().filter(
      (s) => (s.category === "started" || s.category === "done") && s.key && s.key !== "blocked",
    );
    const keys = new Set(nonBlocked.map((s) => s.key!));
    const builtIns = ["in_progress", "in_review", "done"].filter((k) => !keys.has(k));
    return [
      { key: "none", label: tr("team.settings.code.mergeNone") },
      ...builtIns.map((k) => ({ key: k, label: k })),
      ...nonBlocked.map((s) => ({ key: s.key!, label: s.name })),
    ];
  };

  async function handleConnectVcs(): Promise<void> {
    if (!canManage()) return;
    vcsErrorKey.set(null);
    vcsErrorDetail.set(null);
    try {
      const created = await addVcsConnectionAction(
        connectionMode(),
        credentials(),
        spaceId(),
        vcsUrlDraft(),
        vcsTokenDraft(),
        refreshCurrentCredentials,
      );
      if (created) {
        vcsUrlDraft.set("");
        vcsTokenDraft.set("");
        if (created.webhook_secret) revealedWebhook.set(created);
      }
    } catch (err) {
      const classified = classifyVcsConnectError(err);
      vcsErrorKey.set(`team.settings.code.err.${classified.kind}`);
      vcsErrorCode.set(classified.httpCode);
      vcsErrorDetail.set(classified.detail ?? null);
    }
  }

  return (
    <View style={{ gap: SPACE["3.5"] }}>
      {/* ==================== PREFERENCES (4 UPSTREAM SECTIONS) ==================== */}
      <If when={props.tab === "preferences"}>
        <View testID="team-settings-preferences-tab" style={{ gap: SPACE["3.5"] }}>
          {/* Section 1: Comments & Chat */}
          <View style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.settings.prefs.commentsSection")}
            </Text>
            <View
              testID="team-settings-anchor-sticky-comment-bar"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor: flash("sticky-comment-bar") ? themeColor("warning-bg-soft", tokens().accentSoft) : "transparent",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.prefs.sticky")}
              </Text>
              <AppSwitch
                testID="team-pref-sticky-switch"
                checked={teamSpaceUiPrefs().stickyCommentBar}
                accessibilityLabel={tr("team.settings.prefs.sticky")}
                onChange={(stickyCommentBar) => saveTeamSpaceUiPrefs((prev) => ({ ...prev, stickyCommentBar }))}
              />
            </View>
            <View
              testID="team-settings-anchor-running-employee-reply"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor: flash("running-employee-reply") ? themeColor("warning-bg-soft", tokens().accentSoft) : "transparent",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.p1.prefRunningReply")}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                {(["steer", "after_run"] as const).map((mode) => (
                  <Button
                    testID={`team-pref-reply-${mode}`}
                    onPress={() =>
                      void saveTeamDevicePrefsAction(connectionMode(), credentials(), { runningReply: mode }, refreshCurrentCredentials)
                    }
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      backgroundColor:
                        teamDevicePrefs().runningReply === mode
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {mode === "steer" ? tr("team.settings.prefs.replySteer") : tr("team.settings.prefs.replyAfter")}
                    </Text>
                  </Button>
                ))}
              </View>
            </View>
            <View
              testID="team-settings-anchor-comment-image-layout"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor: flash("comment-image-layout") ? themeColor("warning-bg-soft", tokens().accentSoft) : "transparent",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.prefs.imageLayout")}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                {(["thumbnails", "full"] as const).map((layout) => (
                  <Button
                    testID={`team-pref-image-${layout}`}
                    onPress={() =>
                      void saveTeamDevicePrefsAction(connectionMode(), credentials(), { imageLayout: layout }, refreshCurrentCredentials)
                    }
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      backgroundColor:
                        teamDevicePrefs().imageLayout === layout
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {layout === "thumbnails" ? tr("team.settings.prefs.imageThumbnails") : tr("team.settings.prefs.imageFull")}
                    </Text>
                  </Button>
                ))}
              </View>
            </View>
            <View
              testID="team-settings-anchor-floating-chat"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                padding: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor: flash("floating-chat") ? themeColor("warning-bg-soft", tokens().accentSoft) : "transparent",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.prefs.floatingChat")}
              </Text>
              <AppSwitch
                testID="team-pref-floating-chat-switch"
                checked={teamSpaceUiPrefs().floatingChatEnabled}
                accessibilityLabel={tr("team.settings.prefs.floatingChat")}
                onChange={(floatingChatEnabled) => saveTeamSpaceUiPrefs((prev) => ({ ...prev, floatingChatEnabled }))}
              />
            </View>
            <View
              testID="team-settings-anchor-quick-chat-employee"
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: SPACE["2"],
                padding: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor: flash("quick-chat-employee") ? themeColor("warning-bg-soft", tokens().accentSoft) : "transparent",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.prefs.quickChatEmployee")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                <Button
                  disabled={!teamSpaceUiPrefs().floatingChatEnabled}
                  onPress={() =>
                    saveTeamSpaceUiPrefs((prev) => ({
                      ...prev,
                      floatingChatEmployeeBySpace: { ...prev.floatingChatEmployeeBySpace, [spaceId()]: "" },
                    }))
                  }
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.md,
                    backgroundColor:
                      !(teamSpaceUiPrefs().floatingChatEmployeeBySpace[spaceId()] ?? "")
                        ? themeColor("surface-chip", tokens().accentSoft)
                        : themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr("team.settings.prefs.autoEmployee")}
                  </Text>
                </Button>
                <Each of={spaceEmployees().slice(0, 5)} key={(e) => e.id}>
                  {(emp) => (
                    <Button
                      disabled={!teamSpaceUiPrefs().floatingChatEnabled}
                      onPress={() =>
                        saveTeamSpaceUiPrefs((prev) => ({
                          ...prev,
                          floatingChatEmployeeBySpace: { ...prev.floatingChatEmployeeBySpace, [spaceId()]: emp().id },
                        }))
                      }
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["0.5"],
                        borderRadius: RADIUS.md,
                        backgroundColor:
                          teamSpaceUiPrefs().floatingChatEmployeeBySpace[spaceId()] === emp().id
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {emp().display_name}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </View>
          </View>

          {/* Section 2: Issue Open Mode */}
          <View style={styles.cardStyle()}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.prefs.openModeSection")}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                {(["page", "peek"] as const).map((mode) => (
                  <Button
                    testID={`team-pref-open-${mode}`}
                    onPress={() =>
                      void saveTeamDevicePrefsAction(connectionMode(), credentials(), { issueOpenMode: mode }, refreshCurrentCredentials)
                    }
                    style={{
                      paddingHorizontal: SPACE["2.5"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      backgroundColor:
                        teamDevicePrefs().issueOpenMode === mode
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {mode === "page" ? tr("team.settings.prefs.openPage") : tr("team.settings.prefs.openPeek")}
                    </Text>
                  </Button>
                ))}
              </View>
            </View>
          </View>

          {/* Section 3: Create Fields Matrix (Upstream CreateFieldsMatrix) */}
          <View testID="team-pref-create-fields-matrix" style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.settings.prefs.createFieldsTitle")}
            </Text>
            <View style={{ flexDirection: "row", paddingBottom: SPACE["1"], borderBottomWidth: 1, borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }}>
              <Text style={{ flex: 1, fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.prefs.colField")}
              </Text>
              <Text style={{ width: 96, textAlign: "center", fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.prefs.colQuick")}
              </Text>
              <Text style={{ width: 96, textAlign: "center", fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.prefs.colManual")}
              </Text>
            </View>
            <Each of={[...MANUAL_CREATE_FIELDS]} key={(f) => f}>
              {(field) => {
                const fields = () => getSpaceCreateFields(spaceId());
                const quickOk = () => (QUICK_CREATE_FIELDS as readonly string[]).includes(field());
                const quickChecked = () => (fields().quick as readonly string[]).includes(field());
                const manualChecked = () => fields().manual.includes(field());
                return (
                  <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: SPACE["1"] }}>
                    <Text style={{ flex: 1, fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr(`team.settings.prefs.field.${field()}`)}
                    </Text>
                    <View style={{ width: 96, alignItems: "center" }}>
                      <If when={quickOk()}>
                        <Button
                          testID={`team-pref-cf-quick-${field()}`}
                          onPress={() => setSpaceCreateFieldVisible(spaceId(), "quick", field(), !quickChecked())}
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: RADIUS.sm,
                            borderWidth: 1,
                            borderColor: themeColor("border-default", tokens().borderDefault),
                            backgroundColor: quickChecked() ? themeColor("accent-cta-bg", tokens().accentBg) : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <If when={quickChecked()}>
                            <Icon name="check" size={12} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
                          </If>
                        </Button>
                      </If>
                      <If when={!quickOk()}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>—</Text>
                      </If>
                    </View>
                    <View style={{ width: 96, alignItems: "center" }}>
                      <Button
                        testID={`team-pref-cf-manual-${field()}`}
                        onPress={() => setSpaceCreateFieldVisible(spaceId(), "manual", field(), !manualChecked())}
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: RADIUS.sm,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          backgroundColor: manualChecked() ? themeColor("accent-cta-bg", tokens().accentBg) : "transparent",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <If when={manualChecked()}>
                          <Icon name="check" size={12} color={themeColor("accent-pure-cta-fg", tokens().accentFg)} />
                        </If>
                      </Button>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>

          {/* Section 4: Quota Retry */}
          <View style={styles.cardStyle()}>
            <QuotaRetrySection mode="team" switchTestID="team-pref-quota-retry-switch" />
          </View>
        </View>
      </If>

      {/* ==================== NOTIFICATIONS (3 UPSTREAM SECTIONS) ==================== */}
      <If when={props.tab === "notifications"}>
        <View testID="team-settings-notifications-tab" style={{ gap: SPACE["3.5"] }}>
          <If when={spaceNotificationPrefsError()}>
            {(err) => (
              <TeamLoadErrorBanner error={err()}
                onRetry={() => void loadSpaceSettingsP1Action(connectionMode(), credentials(), spaceId(), refreshCurrentCredentials)}
              />
            )}
          </If>

          {/* Section 1: Issue Notifications */}
          <View style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.p1.notificationsTitle")}
            </Text>
            {/* others_issues scope */}
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], paddingVertical: SPACE["1"] }}>
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.notif.othersIssues")}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
                {(["key_updates", "all"] as const).map((val) => {
                  const selected = () =>
                    val === "all"
                      ? spaceNotificationPrefs().others_issues === "all"
                      : spaceNotificationPrefs().others_issues !== "all";
                  return (
                    <Button
                      testID={`team-notif-others_issues-${val}`}
                      disabled={connectionMode() === "real" && !spaceNotificationPrefsLoaded()}
                      onPress={() =>
                        void updateNotificationPrefAction(
                          connectionMode(),
                          credentials(),
                          spaceId(),
                          "others_issues",
                          val === "all" ? "all" : undefined,
                          refreshCurrentCredentials,
                        )
                      }
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        backgroundColor: selected()
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {val === "all" ? tr("team.settings.notif.othersAll") : tr("team.settings.notif.othersKey")}
                      </Text>
                    </Button>
                  );
                })}
              </View>
            </View>

            {/* 8 Upstream notification groups + nested squad_handoffs when comments enabled */}
            <Each of={[...NOTIFICATION_GROUPS]} key={(k) => k}>
              {(key) => {
                const enabled = () => isNotificationEnabled(spaceNotificationPrefs(), key());
                const disabled = () => connectionMode() === "real" && !spaceNotificationPrefsLoaded();
                const toggle = (nextVal: boolean) => {
                  const wireVal = nextVal
                    ? key() === "status_changes"
                      ? "all"
                      : undefined
                    : "muted";
                  void updateNotificationPrefAction(
                    connectionMode(),
                    credentials(),
                    spaceId(),
                    key(),
                    wireVal,
                    refreshCurrentCredentials,
                  );
                };
                return (
                  <View style={{ gap: SPACE["1"] }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingVertical: SPACE["1.5"],
                        borderTopWidth: 1,
                        borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                      }}
                    >
                      <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr(`team.settings.notif.group.${key()}`)}
                      </Text>
                      <AppSwitch
                        testID={`team-notif-${key()}-switch`}
                        checked={enabled()}
                        disabled={disabled()}
                        accessibilityLabel={tr(`team.settings.notif.group.${key()}`)}
                        onChange={toggle}
                      />
                    </View>
                    <If when={key() === "comments" && enabled()}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: SPACE["5"], paddingVertical: SPACE["1"] }}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {tr("team.settings.notif.group.squad_handoffs")}
                        </Text>
                        <AppSwitch
                          testID="team-notif-squad_handoffs-switch"
                          checked={isNotificationEnabled(spaceNotificationPrefs(), "squad_handoffs")}
                          disabled={disabled()}
                          accessibilityLabel={tr("team.settings.notif.group.squad_handoffs")}
                          onChange={(checked) =>
                            void updateNotificationPrefAction(
                              connectionMode(),
                              credentials(),
                              spaceId(),
                              "squad_handoffs",
                              checked ? undefined : "muted",
                              refreshCurrentCredentials,
                            )
                          }
                        />
                      </View>
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>

          {/* Section 2: Inbox auto-archive */}
          <View style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.settings.notif.leavingTitle")}
            </Text>
            {(
              [
                ["auto_archive_completed", "team.settings.notif.autoArchiveDone"],
                ["auto_archive_agent_trigger", "team.settings.notif.autoArchiveAgent"],
              ] as ReadonlyArray<[NotificationPrefKey, string]>
            ).map(([k, labelKey]) => (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: SPACE["1"] }}>
                <Text style={{ flex: 1, fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr(labelKey)}
                </Text>
                <AppSwitch
                  testID={`team-notif-${k}-switch`}
                  checked={isNotificationEnabled(spaceNotificationPrefs(), k)}
                  disabled={connectionMode() === "real" && !spaceNotificationPrefsLoaded()}
                  accessibilityLabel={tr(labelKey)}
                  onChange={(checked) =>
                    void updateNotificationPrefAction(
                      connectionMode(),
                      credentials(),
                      spaceId(),
                      k,
                      checked ? (k === "auto_archive_agent_trigger" ? "all" : undefined) : "muted",
                      refreshCurrentCredentials,
                    )
                  }
                />
              </View>
            ))}
            <Button
              testID="team-notif-open-archived-inbox"
              onPress={() => activeTeamNav.set("inbox")}
              style={{ alignSelf: "flex-start", paddingVertical: SPACE["1"] }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("info-700", tokens().info) }}>
                {tr("team.settings.notif.openArchived")}
              </Text>
            </Button>
          </View>

          {/* Section 3: Desktop & Chat alerts */}
          <View style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.settings.notif.systemTitle")}
            </Text>
            {(
              [
                ["system_notifications", "team.settings.notif.systemDesktop"],
                ["chat_replies", "team.settings.notif.chatReplies"],
              ] as ReadonlyArray<[NotificationPrefKey, string]>
            ).map(([k, labelKey]) => (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: SPACE["1"] }}>
                <Text style={{ flex: 1, fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr(labelKey)}
                </Text>
                <AppSwitch
                  testID={`team-notif-${k}-switch`}
                  checked={isNotificationEnabled(spaceNotificationPrefs(), k)}
                  disabled={connectionMode() === "real" && !spaceNotificationPrefsLoaded()}
                  accessibilityLabel={tr(labelKey)}
                  onChange={(checked) =>
                    void updateNotificationPrefAction(
                      connectionMode(),
                      credentials(),
                      spaceId(),
                      k,
                      checked ? undefined : "muted",
                      refreshCurrentCredentials,
                    )
                  }
                />
              </View>
            ))}
          </View>
        </View>
      </If>

      {/* ==================== CODE / VCS (GITLAB ONLY, STRICTLY ZERO SVN) ==================== */}
      <If when={props.tab === "code"}>
        <View testID="team-settings-code-tab" style={{ gap: SPACE["3.5"] }}>
          {/* Section 1: Self-hosted GitLab Connections */}
          <View style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.settings.code.hostingTitle")}
            </Text>

            <If when={canManage()}>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                <View style={{ flex: 1, minWidth: 180 }}>
                  <Input
                    testID="team-vcs-url-input"
                    value={vcsUrlDraft()}
                    placeholder="https://gitlab.example.com"
                    onChange={({ value }) => {
                      vcsUrlDraft.set(value);
                      vcsErrorKey.set(null);
                    }}
                    style={styles.inputStyle()}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 150 }}>
                  <Input
                    testID="team-vcs-token-input"
                    value={vcsTokenDraft()}
                    placeholder="glpat-..."
                    onChange={({ value }) => {
                      vcsTokenDraft.set(value);
                      vcsErrorKey.set(null);
                    }}
                    style={styles.inputStyle()}
                  />
                </View>
                <Button
                  testID="team-vcs-add-btn"
                  onPress={() => void handleConnectVcs()}
                  style={{
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("team.p1.addVcs")}
                  </Text>
                </Button>
              </View>
            </If>

            <If when={vcsErrorKey()}>
              {(k) => (
                <View testID="team-vcs-connect-error" style={{ padding: SPACE["2"], borderRadius: RADIUS.lg, backgroundColor: themeColor("error-bg", tokens().surfaceElevated), gap: SPACE["1"] }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                    {trVars(k(), { code: vcsErrorCode() ?? "" })}
                  </Text>
                  <If when={Boolean(vcsErrorDetail())}>
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {vcsErrorDetail()}
                    </Text>
                  </If>
                </View>
              )}
            </If>

            {/* One-time revealed webhook secret banner */}
            <If when={revealedWebhook()}>
              {(conn) => (
                <View testID="team-vcs-webhook-reveal" style={{ padding: SPACE["2.5"], borderRadius: RADIUS.lg, borderWidth: 1, borderColor: themeColor("warning-accent", tokens().warning), backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated), gap: SPACE["1.5"] }}>
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("warning-fg", tokens().warning) }}>
                    {tr("team.settings.code.secretOnce")}
                  </Text>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`URL: ${conn().webhook_url ?? ""}`}
                  </Text>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`Secret: ${conn().webhook_secret ?? ""}`}
                  </Text>
                  <Button onPress={() => revealedWebhook.set(null)} style={{ alignSelf: "flex-end", paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"] }}>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{tr("common.close")}</Text>
                  </Button>
                </View>
              )}
            </If>

            <View style={{ gap: SPACE["2"] }}>
              <Each of={spaceVcsConnections()} key={(c) => c.id}>
                {(conn) => (
                  <View
                    testID={`team-vcs-row-${conn().id}`}
                    style={{
                      padding: SPACE["2.5"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                      gap: SPACE["1.5"],
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                          <Icon name="git-branch" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {`GitLab · ${conn().instance_url}`}
                          </Text>
                          <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                            <Text style={{ fontSize: FONT["11"], color: themeColor("settings-badge-connected", tokens().success) }}>
                              {tr("team.settings.code.connected")}
                            </Text>
                          </View>
                        </View>
                        <Text
                          style={{
                            fontSize: FONT.xs,
                            color: conn().repo_namespace
                              ? themeColor("text-secondary", tokens().textSecondary)
                              : themeColor("warning-fg", tokens().warning),
                          }}
                        >
                          {`${tr("team.settings.code.repoGroup")}${conn().repo_namespace || tr("team.settings.code.repoGroupUnset")}`}
                        </Text>
                      </View>
                      <If when={canManage()}>
                        <View style={{ flexDirection: "row", gap: SPACE["1.5"], alignItems: "center" }}>
                          <Button
                            testID={`team-vcs-ns-edit-${conn().id}`}
                            onPress={() => {
                              editingNsConnId.set(editingNsConnId() === conn().id ? null : conn().id);
                              editNsDraft.set(conn().repo_namespace ?? "");
                            }}
                            style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                          >
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {tr("team.settings.code.repoGroupEdit")}
                            </Text>
                          </Button>
                          <If when={Boolean(conn().webhook_url)}>
                            <Button
                              onPress={() => {
                                void Clipboard.writeText(conn().webhook_url ?? "").catch((err) =>
                                  reportSilentError("features.team.CodeSettings.copyWebhook", err),
                                );
                                showToast({ title: tr("team.settings.code.webhookCopied"), tone: "info" });
                              }}
                              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                            >
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                {tr("team.settings.code.copyWebhook")}
                              </Text>
                            </Button>
                          </If>
                          <Button
                            testID={`team-vcs-rotate-${conn().id}`}
                            onPress={async () => {
                              const ok = await requestConfirm({
                                testID: "confirm-dialog",
                                title: tr("team.settings.code.rotateConfirm"),
                                destructive: true,
                              });
                              if (!ok) return;
                              const msg = await manageSquadSkillTemplateSpaceP2Action(
                                connectionMode(),
                                credentials(),
                                { kind: "vcs-rotate-webhook", connId: conn().id },
                                refreshCurrentCredentials,
                              );
                              const rotated = lastRotatedVcsSecret();
                              if (rotated && rotated.connId === conn().id && rotated.webhook_secret) {
                                revealedWebhook.set({ ...conn(), webhook_secret: rotated.webhook_secret });
                              }
                              showToast({ title: msg, tone: "success" });
                            }}
                            style={{ padding: SPACE["1"], borderRadius: RADIUS.md }}
                          >
                            <Icon name="refresh-cw" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                          </Button>
                          <Button
                            onPress={() =>
                              void removeVcsConnectionAction(connectionMode(), credentials(), conn().id, refreshCurrentCredentials)
                            }
                            style={{ padding: SPACE["1"] }}
                          >
                            <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                          </Button>
                        </View>
                      </If>
                    </View>

                    <If when={editingNsConnId() === conn().id}>
                      <View style={{ flexDirection: "row", gap: SPACE["1.5"], alignItems: "center" }}>
                        <View style={{ flex: 1 }}>
                          <Input
                            testID={`team-vcs-ns-input-${conn().id}`}
                            value={editNsDraft()}
                            placeholder="group/subgroup"
                            onChange={({ value }) => editNsDraft.set(value)}
                            style={styles.inputStyle()}
                          />
                        </View>
                        <Button
                          testID={`team-vcs-ns-save-${conn().id}`}
                          onPress={async () => {
                            await updateVcsNamespaceAction(connectionMode(), credentials(), conn().id, editNsDraft(), refreshCurrentCredentials);
                            editingNsConnId.set(null);
                            showToast({ title: tr("team.settings.saved"), tone: "success" });
                          }}
                          style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
                        </Button>
                      </View>
                    </If>
                  </View>
                )}
              </Each>
            </View>
          </View>

          {/* Section 2: MR & Issue Linking (Upstream CodeSettings.tsx:263-310) */}
          <View testID="team-vcs-linking-section" style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
              {tr("team.settings.code.linkingTitle")}
            </Text>
            {(
              [
                ["vcs_pr_sidebar", tr("team.settings.code.prSidebar")],
                ["vcs_auto_link", trVars("team.settings.code.autoLink", { example: `${sp()?.issue_prefix ?? "BEA"}-123` })],
                ["vcs_co_author", tr("team.settings.code.coAuthor")],
              ] as const
            ).map(([key, label]) => (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], paddingVertical: SPACE["1"] }}>
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>{label}</Text>
                  <If when={key === "vcs_auto_link" && spaceVcsConnections().length === 0}>
                    <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {tr("team.settings.code.notConnected")}
                      </Text>
                    </View>
                  </If>
                </View>
                <AppSwitch
                  testID={`team-vcs-setting-${key}`}
                  checked={spaceSettings()[key] !== false}
                  disabled={!canManage()}
                  accessibilityLabel={label}
                  onChange={(checked) => void saveActiveSpaceGeneral({ settings: { [key]: checked } })}
                />
              </View>
            ))}

            <View style={{ gap: SPACE["1.5"], paddingTop: SPACE["1"] }}>
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.code.mergeStatus")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                <Each of={mergeStatusCandidates()} key={(opt) => opt.key}>
                  {(opt) => (
                    <Button
                      testID={`team-vcs-merge-status-${opt().key}`}
                      disabled={!canManage()}
                      onPress={() => void saveActiveSpaceGeneral({ settings: { pr_merge_status: opt().key } })}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        borderWidth: 1,
                        borderColor:
                          mergeStatus() === opt().key
                            ? themeColor("accent-cta-bg", tokens().accentBg)
                            : themeColor("border-default", tokens().borderSubtle),
                        backgroundColor:
                          mergeStatus() === opt().key ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {opt().label}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </View>
          </View>
        </View>
      </If>
    </View>
  );
}
