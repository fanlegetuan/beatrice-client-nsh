import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { spaceEmployees, spaceSquads } from "../../state/teamStore";
import {
  createSpaceMcpServerAction,
  createSpaceQuickActionItem,
  createSpaceStatusAction,
  createSpaceWorkflowAction,
  deleteSpaceMcpServerAction,
  deleteSpaceQuickActionItem,
  deleteSpaceStatusAction,
  deleteSpaceWorkflowAction,
  moveSpaceStatusAction,
  spaceMcpServers,
  spaceQuickActions,
  spaceStatuses,
  spaceWorkflows,
} from "../../state/teamSpaceSettingsStore";
import { activeTheme } from "../../theme/themeStore";
import type { QuickActionTargetType, QuickActionVisibility } from "../../transport/types";

/** Workflows/Statuses, Quick Actions, and MCP tabs extracted from TeamSpaceSettingsView. */
export function TeamSpaceWorkflowMcpTabs(props: { tab: "workflows" | "quick-actions" | "mcp" }) {
  const tokens = () => activeTheme().tokens;
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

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
    <View style={{ gap: 12 }}>
      <If when={props.tab === "workflows"}>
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

      <If when={props.tab === "quick-actions"}>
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

      <If when={props.tab === "mcp"}>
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
    </View>
  );
}
