import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  resolveActiveSpaceId,
  spaces,
} from "../../state/appStore";
import {
  createSpacePropertyAction,
  deletePropertyAction,
  hydrateSpaceWakeupFromSettings,
  loadSpaceSettingsP1Action,
  previewAndJoinShareLinkAction,
  saveGuestProjectAccessAction,
  saveSpaceWakeupAction,
  shareLinkPreviewResult,
  spaceCustomProperties,
  spacePropertiesError,
  spaceWakeupConfig,
  spaceWakeupEnabled,
  spaceWakeupInstruction,
  toggleArchivePropertyAction,
  updateSpacePropertyAction,
} from "../../state/teamP1Store";
import { spaceDetailSnapshot } from "../../state/teamSpaceSettingsStore";
import { spaceProjects } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SpaceCustomProperty } from "../../transport/teamP1Client";
import {
  ALL_PROPERTY_TYPES,
  CHILD_DONE_MAX_BYTES,
  LABEL_COLOR_PALETTE,
  PROPERTY_MAX_ACTIVE,
  canManageSpace,
  propertyHasOptions,
  utf8ByteLength,
} from "./spaceSettingsModel";
import { TeamLoadErrorBanner } from "./TeamNavBits";
import { TeamSpacePrefsNotifCodeTabs } from "./TeamSpacePrefsNotifCodeTabs";
import { TeamTemplatesView } from "./TeamTemplatesView";

function useP1Styles() {
  const tokens = () => activeTheme().tokens;
  return {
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
}

/** Share-Link Onboarding & Guest Project Access card mounted inside Team Space Settings -> Members tab. */
export function ShareLinkOnboardingCard() {
  const tokens = () => activeTheme().tokens;
  const styles = useP1Styles();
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
    const sp = resolveActiveSpaceId();
    const uid = guestUserIdDraft().trim();
    const pids = guestProjectsDraft().split(",").map((s) => s.trim()).filter(Boolean);
    if (!sp || !uid || pids.length === 0) return;
    await saveGuestProjectAccessAction(connectionMode(), credentials(), sp, uid, pids, refreshCurrentCredentials);
    guestUserIdDraft.set("");
    showToast({ title: tr("team.p1.guestSaved"), tone: "success" });
  }

  function toggleGuestProjectId(pid: string): void {
    const list = guestProjectsDraft().split(",").map((s) => s.trim()).filter(Boolean);
    const next = list.includes(pid) ? list.filter((id) => id !== pid) : [...list, pid];
    guestProjectsDraft.set(next.join(", "));
  }

  return (
    <View testID="team-share-link-onboarding-card" style={styles.cardStyle()}>
      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
        {tr("team.p1.shareLinkJoinTitle")}
      </Text>
      <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-share-code-input"
            value={codeDraft()}
            placeholder={tr("team.p1.shareCodePlaceholder")}
            onChange={({ value }) => codeDraft.set(value)}
            style={styles.inputStyle()}
          />
        </View>
        <Button
          testID="team-share-code-preview-btn"
          onPress={() => void handlePreview()}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.p1.previewJoin")}
          </Text>
        </Button>
      </View>

      <If when={shareLinkPreviewResult()}>
        {(preview) => (
          <View
            testID="team-share-code-preview-result"
            style={{
              padding: SPACE["2"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
            }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
              {`${preview().space_name} (${preview().role})`}
            </Text>
            <Button
              testID="team-share-code-confirm-btn"
              onPress={() => void handleConfirmJoin()}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1"],
                borderRadius: RADIUS.md,
                backgroundColor: themeColor("settings-badge-connected", tokens().success),
              }}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary-on-dark", tokens().accentFg) }}>
                {tr("team.p1.confirmJoin")}
              </Text>
            </Button>
          </View>
        )}
      </If>

      <If when={canManageSpace(activeSpace()?.role)}>
        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {tr("team.p1.guestProjectsTitle")}
        </Text>
        <If when={spaceProjects().length > 0}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
            <Each of={spaceProjects()} key={(p) => p.id}>
              {(proj) => {
                const selected = () =>
                  guestProjectsDraft().split(",").map((s) => s.trim()).includes(proj().id);
                return (
                  <Button
                    onPress={() => toggleGuestProjectId(proj().id)}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["0.5"],
                      borderRadius: RADIUS.md,
                      backgroundColor: selected()
                        ? themeColor("surface-chip", tokens().accentSoft)
                        : themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{proj().name}</Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </If>
        <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
          <View style={{ width: 130 }}>
            <Input
              testID="team-guest-uid-input"
              value={guestUserIdDraft()}
              placeholder="guest user_id"
              onChange={({ value }) => guestUserIdDraft.set(value)}
              style={styles.inputStyle()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-guest-projects-input"
              value={guestProjectsDraft()}
              placeholder="project_id_1, project_id_2"
              onChange={({ value }) => guestProjectsDraft.set(value)}
              style={styles.inputStyle()}
            />
          </View>
          <Button
            testID="team-guest-save-btn"
            onPress={() => void handleSaveGuestAccess()}
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderSubtle),
            }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.save")}
            </Text>
          </Button>
        </View>
      </If>
    </View>
  );
}

/**
 * Renders the 6 remaining AWB-safe Space Settings tabs (`templates`, `wakeups`, `properties`,
 * `preferences`, `notifications`, `code`), aligned with upstream `pages/settings/*`.
 */
export function TeamSpaceSettingsP1TabContent(props: {
  tab: "templates" | "wakeups" | "properties" | "preferences" | "notifications" | "code";
  flashAnchor?: () => string | null;
}) {
  const tokens = () => activeTheme().tokens;
  const styles = useP1Styles();
  const sp = () => {
    const base = activeSpace();
    const snap = spaceDetailSnapshot();
    if (base && snap && snap.id === base.id) return { ...base, ...snap };
    return base;
  };
  const spaceId = () => resolveActiveSpaceId();
  const canManage = () => canManageSpace(sp()?.role);

  // Wakeups state (hydrated from space.settings per upstream WakeupsSettings.tsx:32-38)
  const wakeupDraft = signal(spaceWakeupInstruction());
  const showBuiltinWakeup = signal(false);
  const wakeupTooLong = () => utf8ByteLength(wakeupDraft().trim()) > (spaceWakeupConfig().instruction_max_bytes || CHILD_DONE_MAX_BYTES);
  const wakeupDirty = () => wakeupDraft().trim() !== spaceWakeupInstruction().trim();
  effect(() => {
    const settings = sp()?.settings;
    if (settings) hydrateSpaceWakeupFromSettings(settings);
  });
  effect(() => {
    wakeupDraft.set(spaceWakeupInstruction());
  });

  // Properties state
  const propQuery = signal("");
  const showArchivedProps = signal(false);
  const propNameDraft = signal("");
  const propTypeDraft = signal<SpaceCustomProperty["type"]>("text");
  const propDescDraft = signal("");
  const propOptionsDraft = signal("");
  const editingPropId = signal<string | null>(null);
  const editPropName = signal("");
  const editPropDesc = signal("");
  const editPropOptions = signal("");

  const activePropsCount = () => spaceCustomProperties().filter((p) => !p.archived).length;
  const filteredProps = () => {
    const q = propQuery().trim().toLowerCase();
    return spaceCustomProperties().filter(
      (p) => (showArchivedProps() || !p.archived) && (!q || p.name.toLowerCase().includes(q)),
    );
  };

  function parseOptionsList(raw: string): Array<{ name: string; color: string }> {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name, i) => ({ name, color: LABEL_COLOR_PALETTE[i % LABEL_COLOR_PALETTE.length] }));
  }

  return (
    <View style={{ gap: SPACE["3.5"] }}>
      {/* ==================== TEMPLATES ==================== */}
      <If when={props.tab === "templates"}>
        <View testID="team-settings-templates-tab">
          <TeamTemplatesView cardStyle={styles.cardStyle} />
        </View>
      </If>

      {/* ==================== WAKEUPS ==================== */}
      <If when={props.tab === "wakeups"}>
        <View testID="team-settings-wakeups-tab" style={styles.cardStyle()}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] }}>
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.wakeups.enabled")}
              </Text>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.settings.wakeups.desc")}
              </Text>
              <If when={spaceWakeupConfig().customized > 0}>
                <Text testID="team-settings-wakeup-customized-count" style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
                  {trVars("team.settings.wakeups.customized", { count: spaceWakeupConfig().customized })}
                </Text>
              </If>
            </View>
            <AppSwitch
              testID="team-settings-wakeup-switch"
              checked={spaceWakeupEnabled()}
              disabled={!canManage()}
              accessibilityLabel={tr("team.settings.wakeups.enabled")}
              onChange={(checked) => {
                if (!canManage()) return;
                const id = spaceId();
                const patchSettings = { system_wakeup_child_done: checked ? null : false };
                spaces.update((list) =>
                  list.map((s) => (s.id === id ? { ...s, settings: { ...(s.settings ?? {}), ...patchSettings } } : s)),
                );
                const snap = spaceDetailSnapshot();
                if (snap && snap.id === id) {
                  spaceDetailSnapshot.set({ ...snap, settings: { ...(snap.settings ?? {}), ...patchSettings } });
                }
                void saveSpaceWakeupAction(
                  connectionMode(),
                  credentials(),
                  id,
                  checked,
                  undefined,
                  refreshCurrentCredentials,
                );
              }}
            />
          </View>

          {/* Collapsible built-in instruction (Upstream WakeupsSettings.tsx:101-119) */}
          <View
            testID="wakeup-builtin-instruction"
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              gap: SPACE["2"],
              padding: SPACE["2.5"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            }}
          >
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.xs,
                color: themeColor("text-secondary", tokens().textSecondary),
                ...(showBuiltinWakeup() ? {} : { numberOfLines: 1, textOverflow: "ellipsis" }),
              }}
            >
              {`${tr("team.settings.wakeups.builtin")}${spaceWakeupConfig().builtin_instruction}`}
            </Text>
            <Button
              testID="wakeup-builtin-toggle"
              onPress={() => showBuiltinWakeup.set(!showBuiltinWakeup())}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {showBuiltinWakeup() ? tr("team.settings.wakeups.collapse") : tr("team.settings.wakeups.expand")}
              </Text>
            </Button>
          </View>

          <Input
            testID="team-settings-wakeup-instruction"
            multiline
            disabled={!canManage()}
            value={wakeupDraft()}
            placeholder={tr("team.p1.wakeupPlaceholder")}
            onChange={({ value }) => wakeupDraft.set(value)}
            style={{ ...styles.inputStyle(), minHeight: 72 }}
          />
          <If when={wakeupTooLong()}>
            <Text testID="team-settings-wakeup-error" style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
              {trVars("team.settings.wakeups.tooLong", {
                max: spaceWakeupConfig().instruction_max_bytes || CHILD_DONE_MAX_BYTES,
                bytes: utf8ByteLength(wakeupDraft().trim()),
              })}
            </Text>
          </If>
          <If when={canManage()}>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["2"] }}>
              <Button
                disabled={!wakeupDirty()}
                onPress={() => wakeupDraft.set(spaceWakeupInstruction())}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                  opacity: wakeupDirty() ? 1 : 0.45,
                }}
              >
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("common.cancel")}
                </Text>
              </Button>
              <Button
                testID="team-settings-wakeup-save"
                disabled={wakeupTooLong()}
                onPress={() => {
                  if (wakeupTooLong()) return;
                  const id = spaceId();
                  const clean = wakeupDraft().trim();
                  const patchSettings = { system_wakeup_child_done_instruction: clean || null };
                  spaces.update((list) =>
                    list.map((s) => (s.id === id ? { ...s, settings: { ...(s.settings ?? {}), ...patchSettings } } : s)),
                  );
                  const snap = spaceDetailSnapshot();
                  if (snap && snap.id === id) {
                    spaceDetailSnapshot.set({ ...snap, settings: { ...(snap.settings ?? {}), ...patchSettings } });
                  }
                  void saveSpaceWakeupAction(
                    connectionMode(),
                    credentials(),
                    id,
                    undefined,
                    clean,
                    refreshCurrentCredentials,
                  );
                  showToast({ title: tr("team.settings.saved"), tone: "success" });
                }}
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                  opacity: wakeupTooLong() ? 0.45 : 1,
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("team.settings.save")}
                </Text>
              </Button>
            </View>
          </If>
          <If when={!canManage()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.settings.wakeups.adminOnly")}
            </Text>
          </If>
        </View>
      </If>

      {/* ==================== CUSTOM PROPERTIES (ALL 11 TYPES) ==================== */}
      <If when={props.tab === "properties"}>
        <View testID="team-settings-properties-tab" style={styles.cardStyle()}>
          <If when={spacePropertiesError()}>
            {(err) => (
              <TeamLoadErrorBanner error={err()}
                onRetry={() => void loadSpaceSettingsP1Action(connectionMode(), credentials(), spaceId(), refreshCurrentCredentials)}
              />
            )}
          </If>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
            <View style={{ flex: 1, minWidth: 160 }}>
              <Input
                testID="team-prop-search-input"
                value={propQuery()}
                placeholder={tr("team.settings.props.search")}
                onChange={({ value }) => propQuery.set(value)}
                style={styles.inputStyle()}
              />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
              <AppSwitch
                testID="team-prop-show-archived-switch"
                checked={showArchivedProps()}
                accessibilityLabel={tr("team.settings.props.showArchived")}
                onChange={(v) => showArchivedProps.set(v)}
              />
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.settings.props.showArchived")}
              </Text>
            </View>
          </View>

          <If when={canManage()}>
            <View style={{ gap: SPACE["2"] }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
                <View style={{ flex: 1, minWidth: 140 }}>
                  <Input
                    testID="team-prop-name-input"
                    value={propNameDraft()}
                    placeholder={tr("team.p1.propNamePlaceholder")}
                    onChange={({ value }) => propNameDraft.set(value.slice(0, 32))}
                    style={styles.inputStyle()}
                  />
                </View>
                <View style={{ flex: 1, minWidth: 140 }}>
                  <Input
                    testID="team-prop-desc-input"
                    value={propDescDraft()}
                    placeholder={tr("team.p1.propDescPlaceholder")}
                    onChange={({ value }) => propDescDraft.set(value.slice(0, 256))}
                    style={styles.inputStyle()}
                  />
                </View>
                <Button
                  testID="team-prop-add-btn"
                  disabled={activePropsCount() >= PROPERTY_MAX_ACTIVE}
                  onPress={() => {
                    if (activePropsCount() >= PROPERTY_MAX_ACTIVE) return;
                    const opts = propertyHasOptions(propTypeDraft()) ? parseOptionsList(propOptionsDraft()) : undefined;
                    void createSpacePropertyAction(
                      connectionMode(),
                      credentials(),
                      spaceId(),
                      propNameDraft(),
                      propTypeDraft(),
                      propDescDraft(),
                      refreshCurrentCredentials,
                      opts,
                    );
                    propNameDraft.set("");
                    propDescDraft.set("");
                    propOptionsDraft.set("");
                  }}
                  style={{
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                    opacity: activePropsCount() >= PROPERTY_MAX_ACTIVE ? 0.45 : 1,
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("team.p1.addProperty")}
                  </Text>
                </Button>
              </View>

              {/* All 11 upstream property types */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                <Each of={[...ALL_PROPERTY_TYPES]} key={(t) => t}>
                  {(t) => (
                    <Button
                      testID={`team-prop-type-${t()}`}
                      onPress={() => propTypeDraft.set(t())}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["0.5"],
                        borderRadius: RADIUS.md,
                        backgroundColor:
                          propTypeDraft() === t()
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{t()}</Text>
                    </Button>
                  )}
                </Each>
              </View>
              <If when={propertyHasOptions(propTypeDraft())}>
                <Input
                  testID="team-prop-options-input"
                  value={propOptionsDraft()}
                  placeholder={tr("team.settings.props.optionsPlaceholder")}
                  onChange={({ value }) => propOptionsDraft.set(value)}
                  style={styles.inputStyle()}
                />
              </If>
            </View>
          </If>

          <View style={{ gap: SPACE["1.5"] }}>
            <Each of={filteredProps()} key={(p) => p.id}>
              {(prop) => (
                <View
                  testID={`team-prop-row-${prop().id}`}
                  style={{
                    padding: SPACE["2.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                    opacity: prop().archived ? 0.6 : 1,
                    gap: SPACE["1.5"],
                  }}
                >
                  <If when={editingPropId() === prop().id}>
                    <View style={{ gap: SPACE["1.5"] }}>
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {`${prop().type} · ${tr("team.settings.props.typeLocked")}`}
                      </Text>
                      <Input value={editPropName()} onChange={({ value }) => editPropName.set(value)} style={styles.inputStyle()} />
                      <Input value={editPropDesc()} onChange={({ value }) => editPropDesc.set(value)} style={styles.inputStyle()} />
                      <If when={propertyHasOptions(prop().type)}>
                        <Input value={editPropOptions()} onChange={({ value }) => editPropOptions.set(value)} style={styles.inputStyle()} />
                      </If>
                      <View style={{ flexDirection: "row", gap: SPACE["1.5"], justifyContent: "flex-end" }}>
                        <Button onPress={() => editingPropId.set(null)} style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("common.cancel")}</Text>
                        </Button>
                        <Button
                          testID={`team-prop-save-${prop().id}`}
                          onPress={async () => {
                            await updateSpacePropertyAction(
                              connectionMode(),
                              credentials(),
                              prop().id,
                              {
                                name: editPropName(),
                                description: editPropDesc(),
                                ...(propertyHasOptions(prop().type) ? { options: parseOptionsList(editPropOptions()) } : {}),
                              },
                              refreshCurrentCredentials,
                            );
                            editingPropId.set(null);
                          }}
                          style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
                        </Button>
                      </View>
                    </View>
                  </If>
                  <If when={editingPropId() !== prop().id}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {`${prop().name} (${prop().type})${prop().archived ? ` · ${tr("team.settings.qa.archived")}` : ""}`}
                        </Text>
                        <If when={Boolean(prop().description)}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                            {prop().description}
                          </Text>
                        </If>
                      </View>
                      <If when={canManage()}>
                        <View style={{ flexDirection: "row", gap: SPACE["1.5"], alignItems: "center" }}>
                          <Button
                            testID={`team-prop-edit-${prop().id}`}
                            onPress={() => {
                              editingPropId.set(prop().id);
                              editPropName.set(prop().name);
                              editPropDesc.set(prop().description ?? "");
                              editPropOptions.set((prop().config?.options ?? []).map((o) => o.name).join(", "));
                            }}
                            style={{ padding: SPACE["1"], borderRadius: RADIUS.md }}
                          >
                            <Icon name="pencil" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                          </Button>
                          <Button
                            disabled={Boolean(prop().archived) && activePropsCount() >= PROPERTY_MAX_ACTIVE}
                            onPress={() =>
                              void toggleArchivePropertyAction(connectionMode(), credentials(), prop(), refreshCurrentCredentials)
                            }
                            style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface", tokens().surfaceCard) }}
                          >
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {prop().archived ? tr("team.p1.unarchive") : tr("orca.archive")}
                            </Text>
                          </Button>
                          <Button
                            onPress={async () => {
                              const ok = await requestConfirm({
                                testID: "confirm-dialog",
                                title: trVars("team.settings.props.deleteConfirm", { name: prop().name }),
                                destructive: true,
                              });
                              if (!ok) return;
                              await deletePropertyAction(connectionMode(), credentials(), prop().id, refreshCurrentCredentials);
                            }}
                            style={{ padding: SPACE["1"] }}
                          >
                            <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                          </Button>
                        </View>
                      </If>
                    </View>
                  </If>
                </View>
              )}
            </Each>
            <If when={filteredProps().length === 0}>
              <Text style={{ paddingVertical: SPACE["4"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.props.empty")}
              </Text>
            </If>
          </View>
          <If when={canManage()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {trVars("team.settings.props.limitHint", { count: activePropsCount(), max: PROPERTY_MAX_ACTIVE })}
            </Text>
          </If>
        </View>
      </If>

      <If when={props.tab === "preferences" || props.tab === "notifications" || props.tab === "code"}>
        <TeamSpacePrefsNotifCodeTabs
          tab={props.tab === "notifications" ? "notifications" : props.tab === "code" ? "code" : "preferences"}
          flashAnchor={props.flashAnchor}
        />
      </If>
    </View>
  );
}
