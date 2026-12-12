import { Clipboard, Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  generateActiveSpaceInviteLink,
  refreshCurrentCredentials,
  saveActiveSpaceGeneral,
} from "../../state/appStore";
import { spaceEmployees, spaceSquads } from "../../state/teamStore";
import {
  addSpaceMemberAction,
  changeSpaceMemberRoleAction,
  createSpaceLabelAction,
  createSpaceMcpServerAction,
  createSpaceQuickActionItem,
  createSpaceStatusAction,
  createSpaceWorkflowAction,
  deleteSpaceLabelAction,
  deleteSpaceMcpServerAction,
  deleteSpaceQuickActionItem,
  deleteSpaceStatusAction,
  deleteSpaceWorkflowAction,
  moveSpaceStatusAction,
  removeSpaceMemberAction,
  spaceInviteUrl,
  spaceLabels,
  spaceMcpServers,
  spaceMembers,
  spaceQuickActions,
  spaceSettingsTab,
  spaceStatuses,
  spaceWorkflows,
  type TeamSpaceSettingsTab,
} from "../../state/teamSpaceSettingsStore";
import { loadSpaceSettingsP1Action } from "../../state/teamP1Store";
import { activeTheme } from "../../theme/themeStore";
import type { QuickActionTargetType, QuickActionVisibility } from "../../transport/types";
import { ShareLinkOnboardingCard, TeamSpaceSettingsP1TabContent } from "./TeamSpaceSettingsP1Tabs";
import { SpaceSettingsAndTemplateP2Controls } from "./TeamOrgP2Panels";

const SPACE_SETTINGS_TABS: ReadonlyArray<{ id: TeamSpaceSettingsTab; icon: IconName }> = [
  { id: "general", icon: "settings" },
  { id: "members", icon: "users" },
  { id: "templates", icon: "file-text" },
  { id: "workflows", icon: "layers" },
  { id: "wakeups", icon: "clock" },
  { id: "labels", icon: "tag" },
  { id: "properties", icon: "sliders" },
  { id: "quick-actions", icon: "zap" },
  { id: "preferences", icon: "sliders" },
  { id: "notifications", icon: "bell" },
  { id: "code", icon: "git-branch" },
  { id: "mcp", icon: "database" },
];

const LABEL_COLORS = ["#3b82f6", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#06b6d4"] as const;

/** Team Space Settings full view with all 12 AWB-safe sub-tabs (strictly omits IM channels per AWB Hide List). */
export function TeamSpaceSettingsView() {
  const tokens = () => activeTheme().tokens;
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  // General drafts
  const nameDraft = signal(activeSpace()?.name ?? "");
  const descDraft = signal(activeSpace()?.description ?? "");
  const prefixDraft = signal(activeSpace()?.issue_prefix ?? "BEA");
  const generalSavedHint = signal<string | null>(null);

  // Members drafts
  const newMemberUser = signal("");
  const newMemberRole = signal<"member" | "admin">("member");

  // Labels drafts
  const newLabelName = signal("");
  const newLabelColor = signal("#3b82f6");
  const newLabelDesc = signal("");

  // Workflows & Statuses drafts
  const newStatusName = signal("");
  const newStatusCategory = signal<"unstarted" | "started" | "done" | "closed">("started");
  const newWorkflowName = signal("");
  const newWorkflowDesc = signal("");

  // Quick Actions drafts
  const qaName = signal("");
  const qaVisibility = signal<QuickActionVisibility>("public");
  const qaTargetType = signal<QuickActionTargetType>("employee");
  const qaTargetId = signal(spaceEmployees()[0]?.id ?? "");
  const qaPrompt = signal("");
  const qaDesc = signal("");

  // MCP drafts
  const mcpName = signal("");
  const mcpJson = signal('{\n  "type": "http",\n  "url": "https://mcp.internal/tools"\n}');
  const mcpError = signal<string | null>(null);

  const cardStyle = () => ({
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: tokens().borderSubtle,
    backgroundColor: tokens().surfaceCard,
    gap: 10,
  });

  const inputStyle = () => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 12,
    color: tokens().textPrimary,
    placeholderColor: tokens().textTertiary,
    caretColor: tokens().accentBg,
  });

  async function handleSaveGeneral(): Promise<void> {
    const ok = await saveActiveSpaceGeneral({
      name: nameDraft() || activeSpace()?.name || "",
      description: descDraft(),
      issue_prefix: prefixDraft(),
    });
    if (ok) {
      generalSavedHint.set(tr("team.settings.saved"));
      showToast({ title: tr("team.settings.saved"), tone: "success" });
    }
  }

  async function handleCopyInvite(): Promise<void> {
    const url = await generateActiveSpaceInviteLink();
    if (url) {
      await Clipboard.writeText(url).catch(() => undefined);
      showToast({ title: tr("team.settings.inviteCopied"), description: url, tone: "info" });
    }
  }

  async function handleAddMember(): Promise<void> {
    if (!newMemberUser().trim()) return;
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

  async function handleAddLabel(): Promise<void> {
    const created = await createSpaceLabelAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: newLabelName(),
      color: newLabelColor(),
      description: newLabelDesc(),
      refreshToken: refreshCurrentCredentials,
    });
    if (created) {
      newLabelName.set("");
      newLabelDesc.set("");
    }
  }

  async function handleAddStatus(): Promise<void> {
    if (!newStatusName().trim()) return;
    await createSpaceStatusAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: newStatusName(),
      category: newStatusCategory(),
      refreshToken: refreshCurrentCredentials,
    });
    newStatusName.set("");
  }

  async function handleAddWorkflow(): Promise<void> {
    if (!newWorkflowName().trim()) return;
    await createSpaceWorkflowAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: newWorkflowName(),
      description: newWorkflowDesc(),
      refreshToken: refreshCurrentCredentials,
    });
    newWorkflowName.set("");
    newWorkflowDesc.set("");
  }

  async function handleAddQuickAction(): Promise<void> {
    const targetId =
      qaTargetType() === "employee"
        ? qaTargetId() || spaceEmployees()[0]?.id || ""
        : qaTargetType() === "squad"
          ? qaTargetId() || spaceSquads()[0]?.id || ""
          : "";
    const created = await createSpaceQuickActionItem({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: qaName(),
      visibility: qaVisibility(),
      target_type: qaTargetType(),
      target_id: targetId,
      prompt: qaPrompt(),
      description: qaDesc(),
      refreshToken: refreshCurrentCredentials,
    });
    if (created) {
      qaName.set("");
      qaPrompt.set("");
      qaDesc.set("");
    }
  }

  async function handleAddMcp(): Promise<void> {
    mcpError.set(null);
    const res = await createSpaceMcpServerAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: mcpName(),
      configJson: mcpJson(),
      refreshToken: refreshCurrentCredentials,
    });
    if (!res.ok) {
      mcpError.set(res.error);
      return;
    }
    mcpName.set("");
  }

  return (
    <View testID="team-space-settings" style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      <Scroll
        style={{
          width: 196,
          minHeight: 0,
          borderRightWidth: 1,
          borderColor: tokens().borderSubtle,
        }}
        contentStyle={{ padding: 12, gap: 4 }}
      >
        <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 8, paddingBottom: 4 }}>
          {tr("team.nav.settings")}
        </Text>
        <Each of={SPACE_SETTINGS_TABS} key={(t) => t.id}>
          {(tab) => {
            const active = () => spaceSettingsTab() === tab().id;
            return (
              <Button
                testID={`team-settings-tab-${tab().id}`}
                onPress={() => {
                  spaceSettingsTab.set(tab().id);
                  if (
                    tab().id === "wakeups" ||
                    tab().id === "properties" ||
                    tab().id === "notifications" ||
                    tab().id === "code"
                  ) {
                    void loadSpaceSettingsP1Action(
                      connectionMode(),
                      credentials(),
                      spId(),
                      refreshCurrentCredentials,
                    );
                  }
                }}
                hoverStyle={active() ? undefined : { backgroundColor: tokens().surfaceHover }}
                style={{
                  height: 32,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  backgroundColor: active() ? tokens().accentSoft : "transparent",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <Icon
                  name={tab().icon}
                  size={14}
                  color={active() ? tokens().accentBg : tokens().textSecondary}
                />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 12,
                    fontWeight: active() ? "600" : "400",
                    color: active() ? tokens().textPrimary : tokens().textSecondary,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {tr(`team.settings.tab.${tab().id}`)}
                </Text>
              </Button>
            );
          }}
        </Each>
      </Scroll>

      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: 20, gap: 14, maxWidth: 820 }}>
        <If when={spaceSettingsTab() === "general"}>
          <View testID="team-settings-general" style={{ gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.settings.tab.general")}
            </Text>
            <View style={cardStyle()}>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                  {tr("team.settings.spaceName")}
                </Text>
                <Input
                  testID="team-settings-name-input"
                  value={nameDraft()}
                  placeholder={activeSpace()?.name ?? ""}
                  onChange={({ value }) => nameDraft.set(value)}
                  style={inputStyle()}
                />
              </View>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                  {tr("team.settings.spacePrefix")}
                </Text>
                <Input
                  testID="team-settings-prefix-input"
                  value={prefixDraft()}
                  placeholder="BEA"
                  onChange={({ value }) => prefixDraft.set(value)}
                  style={inputStyle()}
                />
              </View>
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                  {tr("team.settings.spaceDesc")}
                </Text>
                <Input
                  testID="team-settings-desc-input"
                  value={descDraft()}
                  placeholder={tr("team.settings.spaceDescPlaceholder")}
                  onChange={({ value }) => descDraft.set(value)}
                  style={inputStyle()}
                />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                  {`slug: ${activeSpace()?.slug ?? ""}`}
                </Text>
                <Button
                  testID="team-settings-save-general-btn"
                  onPress={() => {
                    void handleSaveGeneral();
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.settings.save")}
                  </Text>
                </Button>
              </View>
              <If when={generalSavedHint()}>
                {(msg) => <Text testID="team-settings-saved-hint" style={{ fontSize: 11, color: tokens().success }}>{msg()}</Text>}
              </If>
            </View>

            <View style={cardStyle()}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("team.settings.inviteTitle")}
              </Text>
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                {spaceInviteUrl() || tr("team.settings.inviteHint")}
              </Text>
              <View style={{ flexDirection: "row" }}>
                <Button
                  testID="team-settings-copy-invite-btn"
                  onPress={() => {
                    void handleCopyInvite();
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderDefault,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Icon name="link" size={13} color={tokens().textPrimary} />
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                    {tr("team.settings.copyInvite")}
                  </Text>
                </Button>
              </View>
            </View>
          </View>
        </If>

        <If when={spaceSettingsTab() === "members"}>
          <View testID="team-settings-members" style={{ gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.settings.tab.members")}
            </Text>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Input
                  testID="team-settings-member-add-input"
                  value={newMemberUser()}
                  placeholder={tr("team.settings.memberPlaceholder")}
                  onChange={({ value }) => newMemberUser.set(value)}
                  style={inputStyle()}
                />
              </View>
              <Button
                testID="team-settings-member-role-toggle"
                onPress={() => newMemberRole.set(newMemberRole() === "member" ? "admin" : "member")}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{newMemberRole()}</Text>
              </Button>
              <Button
                testID="team-settings-member-add-btn"
                onPress={() => {
                  void handleAddMember();
                }}
                style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("team.settings.addMember")}
                </Text>
              </Button>
            </View>

            <View style={{ gap: 8 }}>
              <Each of={spaceMembers()} key={(m) => m.user_id}>
                {(m) => (
                  <View
                    testID={`team-member-row-${m().user_id}`}
                    style={{
                      ...cardStyle(),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                        {m().display_name}
                      </Text>
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                        {`@${m().username} · ${m().role}`}
                      </Text>
                    </View>
                    <If when={m().role !== "owner"}>
                      <View style={{ flexDirection: "row", gap: 6 }}>
                        <Button
                          testID={`team-member-role-${m().user_id}`}
                          onPress={() => {
                            void changeSpaceMemberRoleAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              spaceId: spId(),
                              userId: m().user_id,
                              role: m().role === "admin" ? "member" : "admin",
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: tokens().borderSubtle,
                          }}
                        >
                          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                            {m().role === "admin" ? "→ member" : "→ admin"}
                          </Text>
                        </Button>
                        <Button
                          testID={`team-member-remove-${m().user_id}`}
                          onPress={() => {
                            void removeSpaceMemberAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              spaceId: spId(),
                              userId: m().user_id,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                        >
                          <Icon name="trash-2" size={12} color={tokens().destructive} />
                        </Button>
                      </View>
                    </If>
                  </View>
                )}
              </Each>
            </View>

            <ShareLinkOnboardingCard />
          </View>
        </If>

        <If when={spaceSettingsTab() === "labels"}>
          <View testID="team-settings-labels" style={{ gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.settings.tab.labels")}
            </Text>
            <View style={cardStyle()}>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-settings-label-name"
                    value={newLabelName()}
                    placeholder={tr("team.settings.labelNamePlaceholder")}
                    onChange={({ value }) => newLabelName.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <View style={{ width: 96 }}>
                  <Input
                    testID="team-settings-label-color"
                    value={newLabelColor()}
                    placeholder="#3b82f6"
                    onChange={({ value }) => newLabelColor.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="team-settings-label-add-btn"
                  onPress={() => {
                    void handleAddLabel();
                  }}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.settings.addLabel")}
                  </Text>
                </Button>
              </View>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <Each of={LABEL_COLORS} key={(c) => c}>
                  {(hex) => (
                    <Button
                      onPress={() => newLabelColor.set(hex())}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: 9,
                        backgroundColor: hex(),
                        borderWidth: newLabelColor() === hex() ? 2 : 0,
                        borderColor: tokens().textPrimary,
                      }}
                    />
                  )}
                </Each>
              </View>
            </View>

            <View style={{ gap: 8 }}>
              <Each of={spaceLabels()} key={(l) => l.id}>
                {(lbl) => (
                  <View
                    testID={`team-label-row-${lbl().id}`}
                    style={{
                      ...cardStyle(),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 5,
                          backgroundColor: lbl().color ?? "#3b82f6",
                        }}
                      />
                      <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                        {lbl().name}
                      </Text>
                      <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{lbl().color}</Text>
                    </View>
                    <Button
                      testID={`team-label-del-${lbl().id}`}
                      onPress={() => {
                        void deleteSpaceLabelAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          labelId: lbl().id,
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                    >
                      <Icon name="trash-2" size={12} color={tokens().destructive} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={spaceSettingsTab() === "workflows"}>
          <View testID="team-settings-workflows" style={{ gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.settings.tab.workflows")}
            </Text>

            <View style={cardStyle()}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("team.settings.statusesTitle")}
              </Text>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-settings-status-name"
                    value={newStatusName()}
                    placeholder={tr("team.settings.statusPlaceholder")}
                    onChange={({ value }) => newStatusName.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="team-settings-status-cat-btn"
                  onPress={() => {
                    const order: Array<"unstarted" | "started" | "done" | "closed"> = [
                      "unstarted",
                      "started",
                      "done",
                      "closed",
                    ];
                    const next = order[(order.indexOf(newStatusCategory()) + 1) % order.length];
                    newStatusCategory.set(next);
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{newStatusCategory()}</Text>
                </Button>
                <Button
                  testID="team-settings-status-add-btn"
                  onPress={() => {
                    void handleAddStatus();
                  }}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.settings.addStatus")}
                  </Text>
                </Button>
              </View>

              <View style={{ gap: 6 }}>
                <Each of={spaceStatuses()} key={(st) => st.id}>
                  {(st) => (
                    <View
                      testID={`team-status-row-${st().id}`}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: st().color ?? "#64748b",
                          }}
                        />
                        <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                          {st().name}
                        </Text>
                        <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{st().category}</Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 4 }}>
                        <Button
                          testID={`team-status-up-${st().id}`}
                          onPress={() => {
                            void moveSpaceStatusAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              spaceId: spId(),
                              statusId: st().id,
                              direction: -1,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                        >
                          <Icon name="arrow-up" size={11} color={tokens().textSecondary} />
                        </Button>
                        <Button
                          testID={`team-status-down-${st().id}`}
                          onPress={() => {
                            void moveSpaceStatusAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              spaceId: spId(),
                              statusId: st().id,
                              direction: 1,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                        >
                          <Icon name="chevron-down" size={11} color={tokens().textSecondary} />
                        </Button>
                        <If when={!st().is_system}>
                          <Button
                            testID={`team-status-del-${st().id}`}
                            onPress={() => {
                              void deleteSpaceStatusAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                statusId: st().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            }}
                            style={{ padding: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                          >
                            <Icon name="trash-2" size={11} color={tokens().destructive} />
                          </Button>
                        </If>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </View>

            <View style={cardStyle()}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("team.settings.workflowsTitle")}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-settings-wf-name"
                    value={newWorkflowName()}
                    placeholder={tr("team.settings.workflowPlaceholder")}
                    onChange={({ value }) => newWorkflowName.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="team-settings-wf-add-btn"
                  onPress={() => {
                    void handleAddWorkflow();
                  }}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.settings.addWorkflow")}
                  </Text>
                </Button>
              </View>
              <Each of={spaceWorkflows()} key={(w) => w.id}>
                {(wf) => (
                  <View
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                        {wf().name}
                      </Text>
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                        {wf().steps.map((s) => s.status_key).join(" → ") || wf().description}
                      </Text>
                    </View>
                    <If when={!wf().is_default}>
                      <Button
                        testID={`team-wf-del-${wf().id}`}
                        onPress={() => {
                          void deleteSpaceWorkflowAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            workflowId: wf().id,
                            refreshToken: refreshCurrentCredentials,
                          });
                        }}
                        style={{ padding: 5 }}
                      >
                        <Icon name="trash-2" size={12} color={tokens().destructive} />
                      </Button>
                    </If>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={spaceSettingsTab() === "quick-actions"}>
          <View testID="team-settings-quick-actions" style={{ gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.settings.tab.quick-actions")}
            </Text>
            <View style={cardStyle()}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-settings-qa-name"
                    value={qaName()}
                    placeholder={tr("team.settings.qaNamePlaceholder")}
                    onChange={({ value }) => qaName.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="team-settings-qa-vis-btn"
                  onPress={() => qaVisibility.set(qaVisibility() === "public" ? "private" : "public")}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{qaVisibility()}</Text>
                </Button>
                <Button
                  testID="team-settings-qa-target-btn"
                  onPress={() => {
                    const order: QuickActionTargetType[] = ["employee", "squad", ""];
                    const next = order[(order.indexOf(qaTargetType()) + 1) % order.length];
                    qaTargetType.set(next);
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                    {qaTargetType() || "none"}
                  </Text>
                </Button>
              </View>
              <Input
                testID="team-settings-qa-prompt"
                value={qaPrompt()}
                placeholder={tr("team.settings.qaPromptPlaceholder")}
                onChange={({ value }) => qaPrompt.set(value)}
                style={inputStyle()}
              />
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  testID="team-settings-qa-add-btn"
                  onPress={() => {
                    void handleAddQuickAction();
                  }}
                  style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.settings.addQuickAction")}
                  </Text>
                </Button>
              </View>
            </View>

            <View style={{ gap: 8 }}>
              <Each of={spaceQuickActions()} key={(qa) => qa.id}>
                {(qa) => (
                  <View
                    testID={`team-qa-row-${qa().id}`}
                    style={{
                      ...cardStyle(),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                        {`${qa().name} · ${qa().visibility}`}
                      </Text>
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{qa().prompt}</Text>
                    </View>
                    <Button
                      testID={`team-qa-del-${qa().id}`}
                      onPress={() => {
                        void deleteSpaceQuickActionItem({
                          mode: connectionMode(),
                          creds: credentials(),
                          quickActionId: qa().id,
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                    >
                      <Icon name="trash-2" size={12} color={tokens().destructive} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={spaceSettingsTab() === "mcp"}>
          <View testID="team-settings-mcp" style={{ gap: 12 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: tokens().textPrimary }}>
              {tr("team.settings.tab.mcp")}
            </Text>
            <View style={cardStyle()}>
              <Input
                testID="team-settings-mcp-name"
                value={mcpName()}
                placeholder={tr("team.settings.mcpNamePlaceholder")}
                onChange={({ value }) => mcpName.set(value)}
                style={inputStyle()}
              />
              <Input
                testID="team-settings-mcp-json"
                value={mcpJson()}
                multiline
                placeholder='{"type":"http","url":"https://..."}'
                onChange={({ value }) => mcpJson.set(value)}
                style={{ ...inputStyle(), minHeight: 72 }}
              />
              <If when={mcpError()}>
                {(err) => <Text style={{ fontSize: 11, color: tokens().destructive }}>{err()}</Text>}
              </If>
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  testID="team-settings-mcp-add-btn"
                  onPress={() => {
                    void handleAddMcp();
                  }}
                  style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.settings.addMcp")}
                  </Text>
                </Button>
              </View>
            </View>

            <View style={{ gap: 8 }}>
              <Each of={spaceMcpServers()} key={(s) => s.id}>
                {(srv) => (
                  <View
                    testID={`team-mcp-row-${srv().id}`}
                    style={{
                      ...cardStyle(),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                        {srv().name}
                      </Text>
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                        {`${srv().transport} · assigned: ${srv().employee_count ?? 0}`}
                      </Text>
                    </View>
                    <Button
                      testID={`team-mcp-del-${srv().id}`}
                      onPress={() => {
                        void deleteSpaceMcpServerAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          spaceId: spId(),
                          serverId: srv().id,
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{ padding: 5, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle }}
                    >
                      <Icon name="trash-2" size={12} color={tokens().destructive} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={spaceSettingsTab() === "templates"}>
          <TeamSpaceSettingsP1TabContent tab="templates" />
        </If>
        <If when={spaceSettingsTab() === "wakeups"}>
          <TeamSpaceSettingsP1TabContent tab="wakeups" />
        </If>
        <If when={spaceSettingsTab() === "properties"}>
          <TeamSpaceSettingsP1TabContent tab="properties" />
        </If>
        <If when={spaceSettingsTab() === "preferences"}>
          <TeamSpaceSettingsP1TabContent tab="preferences" />
        </If>
        <If when={spaceSettingsTab() === "notifications"}>
          <TeamSpaceSettingsP1TabContent tab="notifications" />
        </If>
        <If when={spaceSettingsTab() === "code"}>
          <TeamSpaceSettingsP1TabContent tab="code" />
        </If>
        <SpaceSettingsAndTemplateP2Controls mode="space" />
      </Scroll>
    </View>
  );
}
