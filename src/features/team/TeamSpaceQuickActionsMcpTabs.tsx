import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  createSpaceMcpServerAction,
  createSpaceQuickActionItem,
  deleteSpaceMcpServerAction,
  deleteSpaceQuickActionItem,
  spaceMcpServers,
  spaceQuickActions,
  updateSpaceMcpServerAction,
  updateSpaceQuickActionItem,
} from "../../state/teamSpaceSettingsStore";
import { spaceEmployees, spaceSquads } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { QuickActionTargetType, QuickActionVisibility } from "../../transport/types";
import { canManageSpace } from "./spaceSettingsModel";

/** Upstream-aligned Quick Actions & Shared MCP Library Space Settings tabs. */
export function TeamSpaceQuickActionsMcpTabs(props: { tab: "quick-actions" | "mcp" }) {
  const tokens = () => activeTheme().tokens;
  const sp = () => activeSpace();
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const isAdmin = () => canManageSpace(sp()?.role);
  const myUserId = () => credentials()?.userId ?? (connectionMode() === "demo" ? "usr-demo-1" : "");

  const qaSearch = signal("");
  const qaName = signal("");
  const qaVisibility = signal<QuickActionVisibility>("public");
  const qaTargetType = signal<QuickActionTargetType>("employee");
  const qaTargetId = signal(spaceEmployees()[0]?.id ?? "");
  const qaPrompt = signal("");
  const qaDesc = signal("");

  const mcpName = signal("");
  const mcpJson = signal('{\n  "type": "http",\n  "url": "https://mcp.internal/tools"\n}');
  const mcpError = signal<string | null>(null);
  const renamingMcpId = signal<string | null>(null);
  const renameMcpDraft = signal("");
  const replacingMcpId = signal<string | null>(null);
  const replaceMcpJson = signal('{\n  "type": "http",\n  "url": "https://mcp.internal/v2"\n}');

  const cardStyle = () => ({
    padding: SPACE["3.5"],
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
    backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceCard),
    gap: SPACE["2.5"],
  });

  const inputStyle = () => ({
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
  });

  const filteredQuickActions = () => {
    const q = qaSearch().trim().toLowerCase();
    return [...spaceQuickActions()]
      .sort((a, b) => (a.status === b.status ? 0 : a.status === "archived" ? 1 : -1))
      .filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          (a.target_name ?? "").toLowerCase().includes(q) ||
          a.prompt.toLowerCase().includes(q),
      );
  };

  async function handleAddQuickAction(): Promise<void> {
    const effectiveVis: QuickActionVisibility = isAdmin() ? qaVisibility() : "private";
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
      visibility: effectiveVis,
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
    if (!isAdmin()) return;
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
    <View style={{ gap: SPACE["3.5"] }}>
      {/* ==================== QUICK ACTIONS ==================== */}
      <If when={props.tab === "quick-actions"}>
        <View testID="team-settings-quick-actions" style={{ gap: SPACE["3"] }}>
          <Input
            testID="team-qa-search-input"
            value={qaSearch()}
            placeholder={tr("team.settings.qa.search")}
            onChange={({ value }) => qaSearch.set(value)}
            style={inputStyle()}
          />
          <View style={cardStyle()}>
            <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
              <View style={{ flex: 1, minWidth: 140 }}>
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
                disabled={!isAdmin()}
                onPress={() => qaVisibility.set(qaVisibility() === "public" ? "private" : "public")}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {isAdmin() && qaVisibility() === "public"
                    ? tr("team.settings.qa.visPublic")
                    : tr("team.settings.qa.visPrivate")}
                </Text>
              </Button>
              <Button
                testID="team-settings-qa-target-btn"
                onPress={() => {
                  const order: QuickActionTargetType[] = ["employee", "squad", ""];
                  qaTargetType.set(order[(order.indexOf(qaTargetType()) + 1) % order.length]);
                }}
                style={{
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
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
                onPress={() => void handleAddQuickAction()}
                style={{
                  paddingHorizontal: SPACE["3.5"],
                  paddingVertical: SPACE["1.5"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("team.settings.addQuickAction")}
                </Text>
              </Button>
            </View>
          </View>

          <View style={{ ...cardStyle(), padding: 0, gap: 0 }}>
            <Each of={filteredQuickActions()} key={(qa) => qa.id}>
              {(qa) => {
                const canManageRow = () =>
                  qa().visibility === "public" ? isAdmin() : !qa().created_by || qa().created_by === myUserId();
                const archived = () => qa().status === "archived";
                const mismatched = () => qa().visibility === "public" && qa().target_public === false;
                return (
                  <View
                    testID={`team-qa-row-${qa().id}`}
                    style={{
                      paddingHorizontal: SPACE["3.5"],
                      paddingVertical: SPACE["2.5"],
                      borderBottomWidth: 1,
                      borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: SPACE["2"],
                      opacity: archived() ? 0.6 : 1,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                        <Icon name="zap" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
                        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {qa().name}
                        </Text>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {qa().visibility === "public" ? tr("team.settings.qa.visPublic") : tr("team.settings.qa.visPrivate")}
                        </Text>
                        <If when={archived()}>
                          <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.sm, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}>
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                              {tr("team.settings.qa.archived")}
                            </Text>
                          </View>
                        </If>
                        <If when={Boolean(qa().target_missing)}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                            {tr("team.settings.qa.targetMissing")}
                          </Text>
                        </If>
                        <If when={!qa().target_missing && mismatched()}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("warning-fg", tokens().warning) }}>
                            {tr("team.settings.qa.targetPrivate")}
                          </Text>
                        </If>
                      </View>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 2, textOverflow: "ellipsis" }}>
                        {qa().prompt}
                      </Text>
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {(qa().use_count ?? 0) === 0
                          ? tr("team.settings.qa.neverUsed")
                          : trVars("team.settings.qa.usedCount", { count: qa().use_count ?? 0 })}
                      </Text>
                    </View>
                    <If when={canManageRow()}>
                      <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                        <Button
                          testID={`team-qa-archive-${qa().id}`}
                          onPress={() =>
                            void updateSpaceQuickActionItem({
                              mode: connectionMode(),
                              creds: credentials(),
                              quickActionId: qa().id,
                              patch: { status: archived() ? "active" : "archived" },
                              refreshToken: refreshCurrentCredentials,
                            })
                          }
                          style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {archived() ? tr("team.settings.qa.restore") : tr("team.settings.qa.archive")}
                          </Text>
                        </Button>
                        <Button
                          testID={`team-qa-del-${qa().id}`}
                          onPress={async () => {
                            const ok = await requestConfirm({
                              testID: "confirm-dialog",
                              title: trVars("team.settings.qa.deleteConfirm", { name: qa().name }),
                              destructive: true,
                            });
                            if (!ok) return;
                            await deleteSpaceQuickActionItem({
                              mode: connectionMode(),
                              creds: credentials(),
                              quickActionId: qa().id,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                        >
                          <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                        </Button>
                      </View>
                    </If>
                  </View>
                );
              }}
            </Each>
            <If when={filteredQuickActions().length === 0}>
              <Text style={{ padding: SPACE["5"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.settings.qa.empty")}
              </Text>
            </If>
          </View>
        </View>
      </If>

      {/* ==================== SHARED MCP LIBRARY ==================== */}
      <If when={props.tab === "mcp"}>
        <View testID="team-settings-mcp" style={{ gap: SPACE["3"] }}>
          <If when={isAdmin()}>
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
                {(err) => (
                  <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                    {err()}
                  </Text>
                )}
              </If>
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  testID="team-settings-mcp-add-btn"
                  onPress={() => void handleAddMcp()}
                  style={{
                    paddingHorizontal: SPACE["3.5"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("team.settings.addMcp")}
                  </Text>
                </Button>
              </View>
            </View>
          </If>

          <View style={{ ...cardStyle(), padding: 0, gap: 0 }}>
            <Each of={spaceMcpServers()} key={(s) => s.id}>
              {(srv) => (
                <View
                  testID={`team-mcp-row-${srv().id}`}
                  style={{
                    paddingHorizontal: SPACE["3.5"],
                    paddingVertical: SPACE["2.5"],
                    borderBottomWidth: 1,
                    borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                    gap: SPACE["2"],
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                        <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {srv().name}
                        </Text>
                        <View style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {srv().transport}
                          </Text>
                        </View>
                      </View>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {(srv().employee_count ?? 0) > 0
                          ? trVars("team.settings.mcp.assignedCount", { count: srv().employee_count ?? 0 })
                          : tr("team.settings.mcp.unassigned")}
                      </Text>
                    </View>
                    <If when={isAdmin()}>
                      <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                        <Button
                          testID={`team-mcp-rename-${srv().id}`}
                          onPress={() => {
                            renamingMcpId.set(renamingMcpId() === srv().id ? null : srv().id);
                            renameMcpDraft.set(srv().name);
                            replacingMcpId.set(null);
                          }}
                          style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {tr("team.settings.mcp.rename")}
                          </Text>
                        </Button>
                        <Button
                          testID={`team-mcp-replace-${srv().id}`}
                          onPress={() => {
                            replacingMcpId.set(replacingMcpId() === srv().id ? null : srv().id);
                            renamingMcpId.set(null);
                          }}
                          style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {tr("team.settings.mcp.replace")}
                          </Text>
                        </Button>
                        <Button
                          testID={`team-mcp-del-${srv().id}`}
                          onPress={async () => {
                            const ok = await requestConfirm({
                              testID: "confirm-dialog",
                              title: trVars("team.settings.mcp.deleteConfirm", { name: srv().name }),
                              destructive: true,
                            });
                            if (!ok) return;
                            await deleteSpaceMcpServerAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              spaceId: spId(),
                              serverId: srv().id,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                        >
                          <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                        </Button>
                      </View>
                    </If>
                  </View>

                  <If when={renamingMcpId() === srv().id}>
                    <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
                      <View style={{ flex: 1 }}>
                        <Input
                          testID={`team-mcp-rename-input-${srv().id}`}
                          value={renameMcpDraft()}
                          onChange={({ value }) => renameMcpDraft.set(value)}
                          style={inputStyle()}
                        />
                      </View>
                      <Button
                        testID={`team-mcp-rename-save-${srv().id}`}
                        onPress={async () => {
                          const res = await updateSpaceMcpServerAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            spaceId: spId(),
                            serverId: srv().id,
                            name: renameMcpDraft(),
                            refreshToken: refreshCurrentCredentials,
                          });
                          if (!res.ok) showToast({ title: res.error, tone: "error" });
                          else renamingMcpId.set(null);
                        }}
                        style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
                      </Button>
                    </View>
                  </If>

                  <If when={replacingMcpId() === srv().id}>
                    <View style={{ gap: SPACE["1.5"] }}>
                      <Input
                        testID={`team-mcp-replace-input-${srv().id}`}
                        value={replaceMcpJson()}
                        multiline
                        onChange={({ value }) => replaceMcpJson.set(value)}
                        style={{ ...inputStyle(), minHeight: 64 }}
                      />
                      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["1.5"] }}>
                        <Button onPress={() => replacingMcpId.set(null)} style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}>
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("common.cancel")}</Text>
                        </Button>
                        <Button
                          testID={`team-mcp-replace-save-${srv().id}`}
                          onPress={async () => {
                            const res = await updateSpaceMcpServerAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              spaceId: spId(),
                              serverId: srv().id,
                              configJson: replaceMcpJson(),
                              refreshToken: refreshCurrentCredentials,
                            });
                            if (!res.ok) showToast({ title: res.error, tone: "error" });
                            else replacingMcpId.set(null);
                          }}
                          style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
                        </Button>
                      </View>
                    </View>
                  </If>
                </View>
              )}
            </Each>
            <If when={spaceMcpServers().length === 0}>
              <View style={{ padding: SPACE["6"], alignItems: "center", gap: SPACE["2"] }}>
                <Icon name="server" size={20} color={themeColor("text-tertiary", tokens().textTertiary)} />
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {tr("team.settings.mcp.empty")}
                </Text>
              </View>
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}
