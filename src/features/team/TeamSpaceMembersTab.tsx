import { Clipboard, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  generateActiveSpaceInviteLink,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { manageSquadSkillTemplateSpaceP2Action, spaceShareLinks } from "../../state/teamP2Store";
import {
  addSpaceMemberAction,
  changeSpaceMemberRoleAction,
  removeSpaceMemberAction,
  spaceMembers,
} from "../../state/teamSpaceSettingsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { fetchSpaceGuestGrants } from "../../transport/teamClient";
import { updateSpaceGuestProjects } from "../../transport/teamP1Client";
import { fetchSpaceGuestProjectsCatalog } from "../../transport/teamP2Client";
import type { TeamSpaceMember } from "../../transport/types";
import { SHARE_LINK_EXPIRY_HOURS, canManageSpace, type ShareLinkExpiry } from "./spaceSettingsModel";
import { ShareLinkOnboardingCard } from "./TeamSpaceSettingsP1Tabs";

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

/** Upstream `MembersSettings.tsx`: Members / Share Links sub-tabs, filter, role management, Guest access, Share-link join. */
export function MembersSettingsTab(props: { flashAnchor: () => string | null }) {
  const tokens = () => activeTheme().tokens;
  const styles = useSettingsStyles();
  const sp = () => activeSpace();
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const canManage = () => canManageSpace(sp()?.role);
  const isOwner = () => sp()?.role === "owner";
  const myUserId = () => credentials()?.userId ?? (connectionMode() === "demo" ? "usr-demo-1" : "");

  const subView = signal<"members" | "links">("members");
  const filterQuery = signal("");
  const newMemberUser = signal("");
  const newMemberRole = signal<"member" | "admin">("member");
  const linkRole = signal<"member" | "admin">("member");
  const linkExpiry = signal<ShareLinkExpiry>("168");
  const guestTarget = signal<TeamSpaceMember | null>(null);
  const guestCatalog = signal<Array<{ id: string; title: string }>>([]);
  const guestSelectedIds = signal<string[]>([]);
  const guestBusy = signal(false);

  async function openGuestProjects(member: TeamSpaceMember): Promise<void> {
    guestTarget.set(member);
    guestBusy.set(true);
    try {
      const creds = credentials();
      if (connectionMode() === "real" && creds) {
        const [catalog, grants] = await Promise.all([
          fetchSpaceGuestProjectsCatalog(creds, spId(), refreshCurrentCredentials).catch((e) => {
            reportSilentError("members.guestCatalog", e);
            return [];
          }),
          member.role === "guest"
            ? fetchSpaceGuestGrants(creds, spId(), member.user_id, refreshCurrentCredentials).catch((e) => {
                reportSilentError("members.guestGrants", e);
                return { project_ids: [] };
              })
            : Promise.resolve({ project_ids: [] }),
        ]);
        guestCatalog.set(catalog);
        guestSelectedIds.set(grants.project_ids);
      } else {
        guestCatalog.set([
          { id: "proj-nsh", title: "NSH Native Desktop Migration" },
          { id: "proj-ime", title: "Windows IME Hardening" },
        ]);
        guestSelectedIds.set(member.role === "guest" ? ["proj-nsh"] : []);
      }
    } finally {
      guestBusy.set(false);
    }
  }

  async function saveGuestProjects(): Promise<void> {
    const member = guestTarget();
    if (!member || guestBusy()) return;
    guestBusy.set(true);
    try {
      const creds = credentials();
      if (connectionMode() === "real" && creds) {
        await updateSpaceGuestProjects(creds, spId(), member.user_id, guestSelectedIds(), refreshCurrentCredentials);
      }
      showToast({ title: tr("team.settings.members.guestProjectsSaved"), tone: "success" });
      guestTarget.set(null);
    } catch (e) {
      reportSilentError("members.saveGuestProjects", e);
      showToast({ title: String(e), tone: "error" });
    } finally {
      guestBusy.set(false);
    }
  }

  const filteredMembers = () => {
    const q = filterQuery().trim().toLowerCase();
    const list = spaceMembers();
    if (!q) return list;
    return list.filter(
      (m) => m.display_name.toLowerCase().includes(q) || m.username.toLowerCase().includes(q),
    );
  };

  async function handleAddMember(): Promise<void> {
    if (!canManage() || !newMemberUser().trim()) return;
    await addSpaceMemberAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      userIdOrName: newMemberUser(),
      role: newMemberRole(),
      refreshToken: refreshCurrentCredentials,
    });
    newMemberUser.set("");
  }

  async function handleGenerateShareLink(): Promise<void> {
    if (!canManage()) return;
    const hours = linkExpiry() === "" ? null : Number(linkExpiry());
    const url = await generateActiveSpaceInviteLink(linkRole(), hours);
    if (url) {
      await manageSquadSkillTemplateSpaceP2Action(
        connectionMode(),
        credentials(),
        { kind: "share-links-load", spaceId: spId() },
        refreshCurrentCredentials,
      );
      showToast({ title: tr("team.settings.inviteCopied"), description: url, tone: "success" });
    }
  }

  return (
    <View testID="team-settings-members" style={{ gap: SPACE["3"] }}>
      {/* Sub-tabs: Members / Share Links (Share Links admin-only per MembersSettings.tsx:426) */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
        <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
          <Button
            testID="team-members-subtab-members"
            onPress={() => subView.set("members")}
            style={{
              height: 28,
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.md,
              backgroundColor:
                subView() === "members" ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {`${tr("team.settings.members.tab")} ${spaceMembers().length}`}
            </Text>
          </Button>
          <If when={canManage()}>
            <Button
              testID="team-members-subtab-links"
              onPress={() => {
                subView.set("links");
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "share-links-load", spaceId: spId() },
                  refreshCurrentCredentials,
                );
              }}
              style={{
                height: 28,
                paddingHorizontal: SPACE["3"],
                borderRadius: RADIUS.md,
                backgroundColor:
                  subView() === "links" ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {`${tr("team.settings.members.linksTab")} ${spaceShareLinks().length}`}
              </Text>
            </Button>
          </If>
        </View>
        <If when={subView() === "members"}>
          <View style={{ width: 220 }}>
            <Input
              testID="team-members-filter-input"
              value={filterQuery()}
              placeholder={tr("team.settings.members.filterPlaceholder")}
              onChange={({ value }) => filterQuery.set(value)}
              style={styles.inputStyle()}
            />
          </View>
        </If>
      </View>

      <If when={subView() === "members" || !canManage()}>
        <If when={canManage()}>
          <View
            testID="team-settings-anchor-add"
            style={{
              ...styles.rowFlashStyle(props.flashAnchor() === "add"),
              flexDirection: "row",
              gap: SPACE["2"],
              alignItems: "center",
            }}
          >
            <View style={{ flex: 1 }}>
              <Input
                testID="team-settings-member-add-input"
                value={newMemberUser()}
                placeholder={tr("team.settings.memberPlaceholder")}
                onChange={({ value }) => newMemberUser.set(value)}
                style={styles.inputStyle()}
              />
            </View>
            <Button
              testID="team-settings-member-role-toggle"
              onPress={() => newMemberRole.set(newMemberRole() === "member" ? "admin" : "member")}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderSubtle),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(`team.settings.members.role.${newMemberRole()}`)}
              </Text>
            </Button>
            <Button
              testID="team-settings-member-add-btn"
              onPress={() => void handleAddMember()}
              style={{
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("team.settings.addMember")}
              </Text>
            </Button>
          </View>
        </If>

        <View style={{ ...styles.cardStyle(), padding: 0, gap: 0 }}>
          <Each of={filteredMembers()} key={(m) => m.user_id}>
            {(m) => {
              const isSelf = () => m().user_id === myUserId();
              const editable = () => canManage() && !isSelf() && (m().role !== "owner" || isOwner());
              return (
                <View
                  testID={`team-member-row-${m().user_id}`}
                  style={{
                    paddingHorizontal: SPACE["3.5"],
                    paddingVertical: SPACE["2.5"],
                    borderBottomWidth: 1,
                    borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: SPACE["2.5"],
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2.5"], flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: RADIUS.full,
                        backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {(m().display_name || m().username || "?").slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                        <Text
                          style={{
                            fontSize: FONT["13"],
                            fontWeight: WEIGHT.medium,
                            color: themeColor("text-primary", tokens().textPrimary),
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {m().display_name}
                        </Text>
                        <If when={isSelf()}>
                          <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {tr("team.settings.members.you")}
                            </Text>
                          </View>
                        </If>
                      </View>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {`@${m().username} · ${tr(`team.settings.members.role.${m().role}`)}`}
                      </Text>
                    </View>
                  </View>

                  <If when={editable()}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                      <Button
                        testID={`team-member-role-${m().user_id}`}
                        onPress={() => {
                          const nextRole = m().role === "admin" ? "member" : "admin";
                          void changeSpaceMemberRoleAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            spaceId: spId(),
                            userId: m().user_id,
                            role: nextRole,
                            refreshToken: refreshCurrentCredentials,
                          });
                        }}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderSubtle),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {m().role === "admin"
                            ? `→ ${tr("team.settings.members.role.member")}`
                            : `→ ${tr("team.settings.members.role.admin")}`}
                        </Text>
                      </Button>
                      <Button
                        testID={`team-member-guest-projects-${m().user_id}`}
                        onPress={() => void openGuestProjects(m())}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderSubtle),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {tr("team.settings.members.guestProjects")}
                        </Text>
                      </Button>
                      <Button
                        testID={`team-member-remove-${m().user_id}`}
                        onPress={async () => {
                          const ok = await requestConfirm({
                            testID: "confirm-dialog",
                            title: trVars("team.settings.members.removeConfirm", { name: m().display_name }),
                            destructive: true,
                          });
                          if (!ok) return;
                          await removeSpaceMemberAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            spaceId: spId(),
                            userId: m().user_id,
                            refreshToken: refreshCurrentCredentials,
                          });
                        }}
                        style={{
                          padding: SPACE["1.5"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderSubtle),
                        }}
                      >
                        <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                      </Button>
                    </View>
                  </If>
                </View>
              );
            }}
          </Each>
          <If when={filteredMembers().length === 0}>
            <Text style={{ padding: SPACE["4"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {tr("team.settings.members.noMatches")}
            </Text>
          </If>
        </View>

        <If when={guestTarget() !== null}>
          <View testID="team-member-guest-projects-panel" style={styles.cardStyle()}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {trVars("team.settings.members.guestProjectsTitle", { name: guestTarget()?.display_name ?? "" })}
            </Text>
            <If when={guestCatalog().length === 0}>
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.members.guestProjectsEmpty")}
              </Text>
            </If>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
              <Each of={guestCatalog()} key={(p) => p.id}>
                {(proj) => {
                  const checked = () => guestSelectedIds().includes(proj().id);
                  return (
                    <Button
                      testID={`team-guest-grant-proj-${proj().id}`}
                      disabled={guestBusy() || (!checked() && guestSelectedIds().length >= 100)}
                      onPress={() => {
                        const id = proj().id;
                        guestSelectedIds.set(
                          checked() ? guestSelectedIds().filter((x) => x !== id) : [...guestSelectedIds(), id],
                        );
                      }}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        borderWidth: 1,
                        borderColor: checked()
                          ? themeColor("accent-cta-bg", tokens().accentBg)
                          : themeColor("border-default", tokens().borderSubtle),
                        backgroundColor: checked()
                          ? themeColor("surface-chip", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {`${checked() ? "✓ " : ""}${proj().title}`}
                      </Text>
                    </Button>
                  );
                }}
              </Each>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["2"] }}>
              <Button
                testID="team-guest-grant-cancel"
                disabled={guestBusy()}
                onPress={() => guestTarget.set(null)}
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("dialog.cancel")}
                </Text>
              </Button>
              <Button
                testID="team-guest-grant-save"
                disabled={guestBusy() || (guestTarget()?.role !== "guest" && guestSelectedIds().length === 0)}
                onPress={() => void saveGuestProjects()}
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("team.settings.save")}
                </Text>
              </Button>
            </View>
          </View>
        </If>

        <ShareLinkOnboardingCard />
      </If>

      <If when={subView() === "links" && canManage()}>
        <View testID="team-settings-share-links-panel" style={styles.cardStyle()}>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.settings.shareLinks.desc")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["2"] }}>
            <Button
              testID="team-share-link-role-toggle"
              onPress={() => linkRole.set(linkRole() === "member" ? "admin" : "member")}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderSubtle),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(`team.settings.members.role.${linkRole()}`)}
              </Text>
            </Button>
            <Each of={[...SHARE_LINK_EXPIRY_HOURS]} key={(h) => h || "never"}>
              {(h) => (
                <Button
                  testID={`team-share-link-exp-${h() || "never"}`}
                  onPress={() => linkExpiry.set(h())}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["1"],
                    borderRadius: RADIUS.md,
                    backgroundColor:
                      linkExpiry() === h()
                        ? themeColor("surface-chip", tokens().accentSoft)
                        : themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr(`team.settings.shareLinks.expiry.${h() || "never"}`)}
                  </Text>
                </Button>
              )}
            </Each>
            <Button
              testID="team-share-link-generate-btn"
              onPress={() => void handleGenerateShareLink()}
              style={{
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
              }}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {spaceShareLinks().length > 0
                  ? tr("team.settings.shareLinks.regenerate")
                  : tr("team.settings.shareLinks.generate")}
              </Text>
            </Button>
          </View>

          <If when={spaceShareLinks().length === 0}>
            <Text style={{ paddingVertical: SPACE["3"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {tr("team.settings.shareLinks.empty")}
            </Text>
          </If>
          <Each of={spaceShareLinks()} key={(l) => l.id}>
            {(link) => (
              <View
                testID={`team-share-link-row-${link().id}`}
                style={{
                  padding: SPACE["2.5"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: SPACE["2"],
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${tr(`team.settings.members.role.${link().role === "admin" ? "admin" : "member"}`)} · ${trVars("team.settings.shareLinks.uses", { count: link().use_count ?? 0 })} · ${link().expires_at ? trVars("team.settings.shareLinks.expires", { date: link().expires_at!.slice(0, 10) }) : tr("team.settings.shareLinks.neverExpires")}`}
                  </Text>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {link().url || link().code}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                  <Button
                    onPress={() => {
                      const target = link().url || link().code;
                      void Clipboard.writeText(target).catch((err) => reportSilentError("features.team.MembersSettingsTab.copy", err));
                      showToast({ title: tr("team.settings.inviteCopied"), tone: "info" });
                    }}
                    style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                  >
                    <Icon name="copy" size={12} color={themeColor("text-primary", tokens().textPrimary)} />
                  </Button>
                  <Button
                    testID={`team-share-link-revoke-${link().id}`}
                    onPress={async () => {
                      await manageSquadSkillTemplateSpaceP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "share-link-revoke", spaceId: spId(), linkId: link().id },
                        refreshCurrentCredentials,
                      );
                      showToast({ title: tr("team.settings.shareLinks.revoked"), tone: "info" });
                    }}
                    style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                  >
                    <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                  </Button>
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}

