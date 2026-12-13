import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { loadSpaceSettingsP1Action } from "../../state/teamP1Store";
import {
  spaceMembers,
  spaceSettingsTab,
  type TeamSpaceSettingsTab,
} from "../../state/teamSpaceSettingsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  ADMIN_ONLY_TABS,
  LOCATE_FLASH_MS,
  TEAM_SETTINGS_GROUPS,
  TEAM_SETTINGS_TAB_IDS,
  buildSettingsSearchDocs,
  canManageSpace,
  searchSettingsDocs,
  settingsTabScope,
  type SettingsScope,
  type SettingsSearchDoc,
} from "./spaceSettingsModel";
import { SpaceSettingsAndTemplateP2Controls } from "./TeamOrgP2Panels";
import { GeneralSettingsTab } from "./TeamSpaceGeneralTab";
import { LabelsSettingsTab } from "./TeamSpaceLabelsTab";
import { MembersSettingsTab } from "./TeamSpaceMembersTab";
import { TeamSpaceSettingsP1TabContent } from "./TeamSpaceSettingsP1Tabs";
import { TeamSpaceWorkflowMcpTabs } from "./TeamSpaceWorkflowMcpTabs";

const TAB_ICON: Record<TeamSpaceSettingsTab, IconName> = {
  general: "settings",
  members: "users",
  templates: "boxes",
  workflows: "workflow",
  wakeups: "alarm-clock",
  labels: "tag",
  properties: "sliders-horizontal",
  "quick-actions": "zap",
  preferences: "sliders",
  notifications: "bell",
  code: "git-branch",
  mcp: "server",
};

/** Upstream `SettingsLayout.tsx:25-36`: pill badge indicating scope (`device` vs `space`). */
function SettingsScopeBadge(props: { scope: SettingsScope; spaceName: string }) {
  const tokens = () => activeTheme().tokens;
  const iconName = (): IconName =>
    props.scope === "device" ? "monitor" : props.scope === "account" ? "circle-user" : "boxes";
  return (
    <View
      testID={`team-settings-scope-${props.scope}`}
      style={{
        height: 20,
        paddingHorizontal: SPACE["2"],
        borderRadius: RADIUS.full,
        backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["1"],
      }}
    >
      <Icon name={iconName()} size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
      <Text
        style={{
          fontSize: FONT.xs,
          fontWeight: WEIGHT.medium,
          color: themeColor("text-secondary", tokens().textSecondary),
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {trVars(`team.settings.scope.${props.scope}`, { name: props.spaceName })}
      </Text>
    </View>
  );
}

/** Upstream `ReadOnlyNotice.tsx`: banner shown at top of admin-only settings tabs for non-admin members. */
function ReadOnlyNotice(props: { adminNames: () => string[] }) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="team-settings-readonly-notice"
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: SPACE["3"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
        paddingHorizontal: SPACE["4"],
        paddingVertical: SPACE["3"],
      }}
    >
      <Icon name="lock" size={15} color={themeColor("text-secondary", tokens().textSecondary)} />
      <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
          {tr("team.settings.readOnly.title")}
        </Text>
        <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
          {props.adminNames().length > 0
            ? trVars("team.settings.readOnly.contact", { names: props.adminNames().join(", ") })
            : tr("team.settings.readOnly.description")}
        </Text>
      </View>
    </View>
  );
}

/**
 * Team Space Settings shell (`M6:team/SpaceSettingsLayout`):
 * Aligns with upstream `TeamSettingsSection.tsx` + `SettingsLayout.tsx` + `SettingsSearch.tsx` + `ReadOnlyNotice.tsx`.
 * Strictly omits `ChannelsSettings` (IM bot channels) per AWB Hide List & ADR-0039.
 */
export function TeamSpaceSettingsView() {
  const tokens = () => activeTheme().tokens;
  const sp = () => activeSpace();
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const readOnly = () => Boolean(sp()) && !canManageSpace(sp()?.role);
  const adminNames = () =>
    spaceMembers()
      .filter((m) => canManageSpace(m.role))
      .map((m) => m.display_name || m.username);

  const searchQuery = signal("");
  const flashAnchor = signal<string | null>(null);
  let flashTimer: ReturnType<typeof setTimeout> | null = null;

  const searchDocs = () => buildSettingsSearchDocs((key) => tr(key), TEAM_SETTINGS_TAB_IDS);
  const searchResults = () => searchSettingsDocs(searchDocs(), searchQuery());
  const hasSearch = () => searchQuery().trim().length > 0;

  function openTab(tabId: TeamSpaceSettingsTab, anchor?: string): void {
    spaceSettingsTab.set(tabId);
    if (tabId === "wakeups" || tabId === "properties" || tabId === "notifications" || tabId === "code") {
      void loadSpaceSettingsP1Action(connectionMode(), credentials(), spId(), refreshCurrentCredentials);
    }
    if (anchor) {
      flashAnchor.set(anchor);
      if (flashTimer) clearTimeout(flashTimer);
      flashTimer = setTimeout(() => flashAnchor.set(null), LOCATE_FLASH_MS);
    } else {
      flashAnchor.set(null);
    }
  }

  function handleSelectSearch(doc: SettingsSearchDoc): void {
    searchQuery.set("");
    openTab(doc.tab, doc.anchor);
  }

  return (
    <View testID="team-space-settings" style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      {/* Left Navigation Sidebar (Upstream TeamSettingsNav + SettingsSearch) */}
      <Scroll
        style={{
          width: 224,
          minHeight: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderSubtle),
          backgroundColor: themeColor("sidebar", tokens().sidebarBg),
        }}
        contentStyle={{ padding: SPACE["3"], gap: SPACE["2"] }}
      >
        {/* Settings Search Box */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-settings-search-input"
              value={searchQuery()}
              placeholder={tr("team.settings.search")}
              onChange={({ value }) => searchQuery.set(value)}
              style={{
                height: 32,
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().chatInputBg),
                fontSize: FONT["13"],
                color: themeColor("text-primary", tokens().textPrimary),
                placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
              }}
            />
          </View>
          <If when={hasSearch()}>
            <Button
              testID="team-settings-search-clear"
              onPress={() => searchQuery.set("")}
              style={{
                width: 24,
                height: 24,
                borderRadius: RADIUS.md,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="x" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          </If>
        </View>

        {/* Search Results Mode */}
        <If when={hasSearch()}>
          <View testID="team-settings-search-results" style={{ gap: SPACE["1"] }}>
            <If when={searchResults().length === 0}>
              <Text style={{ paddingVertical: SPACE["4"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.searchEmpty")}
              </Text>
            </If>
            <If when={searchResults().length > 0}>
              <Text style={{ paddingHorizontal: SPACE["2"], fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {trVars("team.settings.searchResults", { count: searchResults().length })}
              </Text>
              <Each of={searchResults()} key={(d) => d.id}>
                {(doc) => (
                  <Button
                    testID={`team-settings-search-hit-${doc().id}`}
                    onPress={() => handleSelectSearch(doc())}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover-soft", tokens().surfaceHover) }}
                    style={{
                      paddingHorizontal: SPACE["2.5"],
                      paddingVertical: SPACE["1.5"],
                      borderRadius: RADIUS.lg,
                      alignItems: "flex-start",
                      gap: 1,
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                      {doc().label}
                    </Text>
                    <If when={Boolean(doc().tabLabel)}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                        {doc().tabLabel}
                      </Text>
                    </If>
                  </Button>
                )}
              </Each>
            </If>
          </View>
        </If>

        {/* Grouped Nav Mode (Workspace -> Issues -> Personal -> Connections; strictly ZERO Channels) */}
        <If when={!hasSearch()}>
          <View style={{ gap: SPACE["1"] }}>
            {/* Space Header Row */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], paddingHorizontal: SPACE["2.5"], paddingBottom: SPACE["1"] }}>
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {sp()?.icon || (sp()?.name?.slice(0, 1).toUpperCase() ?? "T")}
                </Text>
              </View>
              <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                {sp()?.name ?? tr("team.nav.settings")}
              </Text>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.group.workspace")}
              </Text>
            </View>

            <Each of={[...TEAM_SETTINGS_GROUPS]} key={(g) => g.id}>
              {(group) => (
                <View testID={`team-settings-group-${group().id}`} style={{ gap: SPACE["0.5"] }}>
                  <If when={group().id !== "workspace"}>
                    <Text
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingTop: SPACE["2.5"],
                        paddingBottom: SPACE["1"],
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.medium,
                        color: themeColor("text-tertiary", tokens().textTertiary),
                      }}
                    >
                      {tr(`team.settings.group.${group().id}`)}
                    </Text>
                  </If>
                  <Each of={[...group().tabs]} key={(tabId) => tabId}>
                    {(tabId) => {
                      const active = () => spaceSettingsTab() === tabId();
                      const locked = () => readOnly() && ADMIN_ONLY_TABS.has(tabId());
                      return (
                        <Button
                          testID={`team-settings-tab-${tabId()}`}
                          onPress={() => openTab(tabId())}
                          hoverStyle={
                            active()
                              ? undefined
                              : { backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover) }
                          }
                          style={{
                            height: 32,
                            paddingHorizontal: SPACE["2.5"],
                            borderRadius: RADIUS.lg,
                            backgroundColor: active()
                              ? themeColor("sidebar-item-active", tokens().accentSoft)
                              : "transparent",
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["2"],
                          }}
                        >
                          <Icon
                            name={TAB_ICON[tabId()]}
                            size={15}
                            color={
                              active()
                                ? themeColor("sidebar-item-active-foreground", tokens().textPrimary)
                                : themeColor("settings-menu-text", tokens().textSecondary)
                            }
                          />
                          <Text
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: FONT["13"],
                              fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                              color: active()
                                ? themeColor("sidebar-item-active-foreground", tokens().textPrimary)
                                : themeColor("settings-menu-text", tokens().textSecondary),
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                            }}
                          >
                            {tr(`team.settings.tab.${tabId()}`)}
                          </Text>
                          <If when={locked()}>
                            <Icon
                              name="lock"
                              size={12}
                              color={themeColor("text-tertiary", tokens().textTertiary)}
                            />
                          </If>
                        </Button>
                      );
                    }}
                  </Each>
                </View>
              )}
            </Each>
          </View>
        </If>
      </Scroll>

      {/* Right Content Panel (Upstream TeamSettingsPanel) */}
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: SPACE["5"], gap: SPACE["4"], maxWidth: 860 }}>
        {/* SettingsPageHeader + ScopeBadge */}
        <View
          testID="team-settings-page-header"
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: SPACE["2.5"],
            paddingBottom: SPACE["2"],
            borderBottomWidth: 1,
            borderColor: themeColor("border-default", tokens().borderSubtle),
          }}
        >
          <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr(`team.settings.tab.${spaceSettingsTab()}`)}
          </Text>
          <SettingsScopeBadge
            scope={settingsTabScope(spaceSettingsTab())}
            spaceName={sp()?.name ?? ""}
          />
        </View>

        <If when={readOnly() && ADMIN_ONLY_TABS.has(spaceSettingsTab())}>
          <ReadOnlyNotice adminNames={adminNames} />
        </If>

        <If when={spaceSettingsTab() === "general"}>
          <GeneralSettingsTab flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "members"}>
          <MembersSettingsTab flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "labels"}>
          <LabelsSettingsTab />
        </If>
        <If when={spaceSettingsTab() === "workflows"}>
          <TeamSpaceWorkflowMcpTabs tab="workflows" />
        </If>
        <If when={spaceSettingsTab() === "quick-actions"}>
          <TeamSpaceWorkflowMcpTabs tab="quick-actions" />
        </If>
        <If when={spaceSettingsTab() === "mcp"}>
          <TeamSpaceWorkflowMcpTabs tab="mcp" />
        </If>
        <If when={spaceSettingsTab() === "templates"}>
          <TeamSpaceSettingsP1TabContent tab="templates" flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "wakeups"}>
          <TeamSpaceSettingsP1TabContent tab="wakeups" flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "properties"}>
          <TeamSpaceSettingsP1TabContent tab="properties" flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "preferences"}>
          <TeamSpaceSettingsP1TabContent tab="preferences" flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "notifications"}>
          <TeamSpaceSettingsP1TabContent tab="notifications" flashAnchor={flashAnchor} />
        </If>
        <If when={spaceSettingsTab() === "code"}>
          <TeamSpaceSettingsP1TabContent tab="code" flashAnchor={flashAnchor} />
        </If>

        <If when={canManageSpace(sp()?.role)}>
          <SpaceSettingsAndTemplateP2Controls mode="space" />
        </If>
      </Scroll>
    </View>
  );
}
