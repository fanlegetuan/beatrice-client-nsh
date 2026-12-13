import { Clipboard, Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  deleteActiveSpaceAction,
  generateActiveSpaceInviteLink,
  refreshCurrentCredentials,
  saveActiveSpaceGeneral,
  spaces,
  switchActiveSpace,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { manageSquadSkillTemplateSpaceP2Action } from "../../state/teamP2Store";
import {
  normalizeSpacePrefix,
  spaceDetailSnapshot,
  spaceInviteUrl,
  spaceMembers,
} from "../../state/teamSpaceSettingsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { AUTO_ARCHIVE_DAYS, SPACE_ICONS, canManageSpace } from "./spaceSettingsModel";

function useSettingsStyles() {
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
      caretColor: themeColor("caret-accent", tokens().accentBg),
    }),
    rowFlashStyle: (highlighted: boolean) => ({
      paddingVertical: SPACE["2"],
      paddingHorizontal: SPACE["2"],
      borderRadius: RADIUS.lg,
      backgroundColor: highlighted ? themeColor("warning-bg-soft", tokens().accentSoft) : "transparent",
      gap: SPACE["1.5"],
    }),
  };
}

/** Upstream `GeneralSettings.tsx`: Space icon/name/desc/context/slug/prefix/auto-archive + Danger Zone (Leave / Delete). */
export function GeneralSettingsTab(props: { flashAnchor: () => string | null }) {
  const tokens = () => activeTheme().tokens;
  const styles = useSettingsStyles();
  const sp = () => {
    const base = activeSpace();
    const detail = spaceDetailSnapshot();
    if (base && detail && detail.id === base.id) return { ...base, ...detail };
    return base;
  };
  const canManage = () => canManageSpace(sp()?.role);
  const isOwner = () => sp()?.role === "owner";
  const soleOwner = () => isOwner() && spaceMembers().filter((m) => m.role === "owner").length <= 1;

  const iconDraft = signal(sp()?.icon ?? "");
  const nameDraft = signal(sp()?.name ?? "");
  const descDraft = signal(sp()?.description ?? "");
  const contextDraft = signal(sp()?.context ?? "");
  const prefixDraft = signal(sp()?.issue_prefix ?? "BEA");
  const iconPickerOpen = signal(false);
  const deleteConfirmInput = signal("");
  const deleteOpen = signal(false);
  const generalSavedHint = signal<string | null>(null);
  const busyAction = signal<"save" | "leave" | "delete" | null>(null);

  effect(() => {
    const cur = sp();
    if (!cur) return;
    iconDraft.set(cur.icon ?? "");
    nameDraft.set(cur.name);
    descDraft.set(cur.description ?? "");
    contextDraft.set(cur.context ?? "");
    prefixDraft.set(cur.issue_prefix ?? "BEA");
  });

  const autoArchiveDays = () => {
    const raw = sp()?.settings?.auto_archive_days;
    return typeof raw === "number" ? String(raw) : "off";
  };

  const normalizedNextPrefix = () =>
    normalizeSpacePrefix(prefixDraft(), sp()?.slug ?? "team");

  async function handleSaveGeneral(): Promise<void> {
    if (!canManage() || busyAction()) return;
    busyAction.set("save");
    try {
      const ok = await saveActiveSpaceGeneral({
        icon: iconDraft(),
        name: nameDraft() || sp()?.name || "",
        description: descDraft(),
        context: contextDraft(),
        issue_prefix: prefixDraft(),
      });
      if (ok) {
        generalSavedHint.set(tr("team.settings.saved"));
        showToast({ title: tr("team.settings.saved"), tone: "success" });
      }
    } finally {
      busyAction.set(null);
    }
  }

  async function handleSelectAutoArchive(val: string): Promise<void> {
    if (!canManage()) return;
    const ok = await saveActiveSpaceGeneral({
      settings: { auto_archive_days: val === "off" ? null : Number(val) },
    });
    if (ok) showToast({ title: tr("team.settings.saved"), tone: "success" });
  }

  async function handleCopySlug(): Promise<void> {
    const slug = sp()?.slug ?? "";
    if (!slug) return;
    await Clipboard.writeText(slug).catch((err) => reportSilentError("features.team.GeneralSettingsTab.copySlug", err));
    showToast({ title: tr("team.settings.general.slugCopied"), description: slug, tone: "info" });
  }

  async function handleCopyInvite(): Promise<void> {
    const url = await generateActiveSpaceInviteLink();
    if (url) {
      await Clipboard.writeText(url).catch((err) => reportSilentError("features.team.GeneralSettingsTab.invite", err));
      showToast({ title: tr("team.settings.inviteCopied"), description: url, tone: "info" });
    }
  }

  async function handleLeaveSpace(): Promise<void> {
    const cur = sp();
    if (!cur || soleOwner() || busyAction()) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.p2.leaveSpaceConfirm"),
      description: cur.name,
      destructive: true,
    });
    if (!ok) return;
    busyAction.set("leave");
    try {
      const msg = await manageSquadSkillTemplateSpaceP2Action(
        connectionMode(),
        credentials(),
        { kind: "space-leave", spaceId: cur.id },
        refreshCurrentCredentials,
      );
      const remaining = spaces().filter((s) => s.id !== cur.id);
      spaces.set(remaining);
      if (remaining[0]) await switchActiveSpace(remaining[0].id);
      else activeSpaceId.set("");
      showToast({ title: msg, tone: "info" });
    } finally {
      busyAction.set(null);
    }
  }

  async function handleDeleteSpace(): Promise<void> {
    const cur = sp();
    if (!cur || !isOwner() || deleteConfirmInput().trim() !== cur.name || busyAction()) return;
    busyAction.set("delete");
    try {
      const ok = await deleteActiveSpaceAction();
      if (ok) {
        deleteOpen.set(false);
        deleteConfirmInput.set("");
        showToast({ title: tr("team.settings.general.deleted"), tone: "success" });
      }
    } finally {
      busyAction.set(null);
    }
  }

  return (
    <View testID="team-settings-general" style={{ gap: SPACE["4"] }}>
      <View style={{ gap: SPACE["2"] }}>
        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
          {tr("team.settings.general.details")}
        </Text>
        <View style={styles.cardStyle()}>
          {/* Icon row */}
          <View testID="team-settings-anchor-icon" style={styles.rowFlashStyle(props.flashAnchor() === "icon")}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] }}>
              <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.settings.general.icon")}
                </Text>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.settings.general.iconHint")}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                <Button
                  testID="team-settings-icon-trigger"
                  disabled={!canManage()}
                  onPress={() => iconPickerOpen.set(!iconPickerOpen())}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT.lg, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {iconDraft() || (sp()?.name?.slice(0, 1).toUpperCase() ?? "T")}
                  </Text>
                </Button>
                <If when={canManage() && Boolean(iconDraft())}>
                  <Button
                    testID="team-settings-icon-reset"
                    onPress={() => {
                      iconDraft.set("");
                      void saveActiveSpaceGeneral({ icon: "" });
                    }}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderSubtle),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {tr("team.settings.general.iconReset")}
                    </Text>
                  </Button>
                </If>
              </View>
            </View>
            <If when={iconPickerOpen() && canManage()}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], paddingTop: SPACE["1"] }}>
                <Each of={[...SPACE_ICONS]} key={(ic) => ic}>
                  {(ic) => (
                    <Button
                      onPress={() => {
                        iconDraft.set(ic());
                        iconPickerOpen.set(false);
                        void saveActiveSpaceGeneral({ icon: ic() });
                      }}
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: RADIUS.md,
                        backgroundColor:
                          iconDraft() === ic()
                            ? themeColor("accent-soft", tokens().accentSoft)
                            : themeColor("surface-elevated", tokens().surfaceElevated),
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ fontSize: FONT.sm }}>{ic()}</Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>
          </View>

          <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />

          {/* Name */}
          <View testID="team-settings-anchor-name" style={styles.rowFlashStyle(props.flashAnchor() === "name")}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.spaceName")}
            </Text>
            <Input
              testID="team-settings-name-input"
              value={nameDraft()}
              disabled={!canManage()}
              placeholder={sp()?.name ?? ""}
              onChange={({ value }) => nameDraft.set(value.slice(0, 128))}
              style={styles.inputStyle()}
            />
          </View>

          <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />

          {/* Description */}
          <View testID="team-settings-anchor-description" style={styles.rowFlashStyle(props.flashAnchor() === "description")}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.spaceDesc")}
            </Text>
            <Input
              testID="team-settings-desc-input"
              value={descDraft()}
              multiline
              disabled={!canManage()}
              placeholder={tr("team.settings.spaceDescPlaceholder")}
              onChange={({ value }) => descDraft.set(value)}
              style={{ ...styles.inputStyle(), minHeight: 54 }}
            />
          </View>

          <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />

          {/* Context */}
          <View testID="team-settings-anchor-context" style={styles.rowFlashStyle(props.flashAnchor() === "context")}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.general.context")}
            </Text>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.settings.general.contextHint")}
            </Text>
            <Input
              testID="team-settings-context-input"
              value={contextDraft()}
              multiline
              disabled={!canManage()}
              placeholder={tr("team.settings.general.contextPlaceholder")}
              onChange={({ value }) => contextDraft.set(value)}
              style={{ ...styles.inputStyle(), minHeight: 68 }}
            />
          </View>

          <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />

          {/* Slug */}
          <View testID="team-settings-anchor-slug" style={styles.rowFlashStyle(props.flashAnchor() === "slug")}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
              <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.settings.general.slug")}
                </Text>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {sp()?.slug ?? ""}
                </Text>
              </View>
              <Button
                testID="team-settings-copy-slug-btn"
                onPress={() => void handleCopySlug()}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1.5"],
                }}
              >
                <Icon name="copy" size={13} color={themeColor("text-primary", tokens().textPrimary)} />
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.settings.general.copySlug")}
                </Text>
              </Button>
            </View>
          </View>

          <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />

          {/* Prefix */}
          <View testID="team-settings-anchor-prefix" style={styles.rowFlashStyle(props.flashAnchor() === "prefix")}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.spacePrefix")}
            </Text>
            <Input
              testID="team-settings-prefix-input"
              value={prefixDraft()}
              disabled={!canManage()}
              placeholder="BEA"
              onChange={({ value }) => prefixDraft.set(value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))}
              style={styles.inputStyle()}
            />
            <If when={Boolean(sp()?.issue_prefix) && normalizedNextPrefix() !== sp()?.issue_prefix}>
              <View style={{ gap: SPACE["1"] }}>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {trVars("team.settings.general.prefixPreview", {
                    old: sp()?.issue_prefix ?? "BEA",
                    next: normalizedNextPrefix(),
                  })}
                </Text>
                <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                  {tr("team.settings.general.prefixWarning")}
                </Text>
              </View>
            </If>
          </View>

          <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />

          {/* Auto-archive completed issues */}
          <View testID="team-settings-anchor-auto-archive" style={styles.rowFlashStyle(props.flashAnchor() === "auto-archive")}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.settings.general.autoArchive")}
            </Text>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.settings.general.autoArchiveHint")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], paddingTop: SPACE["1"] }}>
              <Each of={["off", ...AUTO_ARCHIVE_DAYS.map(String)]} key={(opt) => opt}>
                {(opt) => {
                  const active = () => autoArchiveDays() === opt();
                  return (
                    <Button
                      testID={`team-settings-auto-archive-${opt()}`}
                      disabled={!canManage()}
                      onPress={() => void handleSelectAutoArchive(opt())}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: active()
                          ? themeColor("accent-cta-bg", tokens().accentBg)
                          : themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: active()
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : "transparent",
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: active() ? WEIGHT.semibold : WEIGHT.normal, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {opt() === "off"
                          ? tr("team.settings.general.autoArchiveOff")
                          : trVars("team.settings.general.autoArchiveDays", { count: opt() })}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], paddingTop: SPACE["1"] }}>
            <If when={generalSavedHint()}>
              {(msg) => (
                <Text testID="team-settings-saved-hint" style={{ fontSize: FONT.xs, color: themeColor("settings-badge-connected", tokens().success) }}>
                  {msg()}
                </Text>
              )}
            </If>
            <View style={{ flex: 1 }} />
            <Button
              testID="team-settings-save-general-btn"
              disabled={!canManage() || busyAction() !== null}
              onPress={() => void handleSaveGeneral()}
              style={{
                paddingHorizontal: SPACE["3.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                opacity: canManage() ? 1 : 0.5,
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("team.settings.save")}
              </Text>
            </Button>
          </View>
        </View>
      </View>

      {/* Quick invite card (preserved testID) */}
      <If when={canManage()}>
        <View style={styles.cardStyle()}>
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.settings.inviteTitle")}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {spaceInviteUrl() || tr("team.settings.inviteHint")}
          </Text>
          <View style={{ flexDirection: "row" }}>
            <Button
              testID="team-settings-copy-invite-btn"
              onPress={() => void handleCopyInvite()}
              style={{
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1.5"],
              }}
            >
              <Icon name="link" size={13} color={themeColor("text-primary", tokens().textPrimary)} />
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.copyInvite")}
              </Text>
            </Button>
          </View>
        </View>
      </If>

      {/* Danger Zone (Upstream GeneralSettings.tsx:370-412) */}
      <View testID="team-settings-danger-zone" style={{ gap: SPACE["2"] }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <Icon name="log-out" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-section-title", tokens().textPrimary) }}>
            {tr("team.settings.general.dangerZone")}
          </Text>
        </View>
        <View style={styles.cardStyle()}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] }}>
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.settings.general.leaveTitle")}
              </Text>
              <If when={soleOwner()}>
                <Text testID="team-settings-sole-owner-hint" style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.settings.general.leaveSoleOwner")}
                </Text>
              </If>
            </View>
            <Button
              testID="team-settings-leave-space-btn"
              disabled={soleOwner() || busyAction() !== null}
              onPress={() => void handleLeaveSpace()}
              style={{
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: soleOwner()
                  ? "transparent"
                  : themeColor("border-default", tokens().borderDefault),
                backgroundColor: soleOwner()
                  ? themeColor("surface-chip", tokens().surfaceChip)
                  : themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: WEIGHT.medium,
                  color: soleOwner()
                    ? themeColor("text-tertiary", tokens().textTertiary)
                    : themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {tr("team.settings.general.leaveButton")}
              </Text>
            </Button>
          </View>

          <If when={isOwner()}>
            <View style={{ height: 1, backgroundColor: themeColor("settings-theme-card-border", tokens().borderSubtle) }} />
            <View style={{ gap: SPACE["2"] }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] }}>
                <Text style={{ flex: 1, fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("error-fg", tokens().destructive) }}>
                  {tr("team.settings.general.deleteTitle")}
                </Text>
                <Button
                  testID="team-settings-delete-space-toggle"
                  disabled={busyAction() !== null}
                  onPress={() => deleteOpen.set(!deleteOpen())}
                  style={{
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("error-fg", tokens().destructive),
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary-on-dark", tokens().accentFg) }}>
                    {tr("team.settings.general.deleteButton")}
                  </Text>
                </Button>
              </View>
              <If when={deleteOpen()}>
                <View style={{ gap: SPACE["2"], padding: SPACE["2.5"], borderRadius: RADIUS.lg, backgroundColor: themeColor("error-bg", tokens().surfaceElevated) }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                    {trVars("team.settings.general.deleteDesc", { name: sp()?.name ?? "" })}
                  </Text>
                  <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-settings-delete-confirm-input"
                        value={deleteConfirmInput()}
                        placeholder={tr("team.settings.general.deletePlaceholder")}
                        onChange={({ value }) => deleteConfirmInput.set(value)}
                        style={styles.inputStyle()}
                      />
                    </View>
                    <Button
                      testID="team-settings-delete-confirm-btn"
                      disabled={deleteConfirmInput().trim() !== (sp()?.name ?? "") || busyAction() !== null}
                      onPress={() => void handleDeleteSpace()}
                      style={{
                        paddingHorizontal: SPACE["3"],
                        paddingVertical: SPACE["1.5"],
                        borderRadius: RADIUS.lg,
                        backgroundColor: themeColor("error-fg", tokens().destructive),
                        opacity: deleteConfirmInput().trim() === (sp()?.name ?? "") ? 1 : 0.45,
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary-on-dark", tokens().accentFg) }}>
                        {tr("team.settings.general.deleteButton")}
                      </Text>
                    </Button>
                  </View>
                </View>
              </If>
            </View>
          </If>
        </View>
      </View>
    </View>
  );
}

