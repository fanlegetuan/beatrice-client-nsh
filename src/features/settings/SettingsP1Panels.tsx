import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, showToast } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import {
  activeSession,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  REGISTERED_APP_SHORTCUTS,
  addCustomMcpServer,
  askHelpAssistantAction,
  builtinToolsState,
  customMcpServers,
  effectiveShortcutCombo,
  helpAssistantBusy,
  helpThreadMessages,
  removeCustomMcpServer,
  resetAllShortcutOverrides,
  resetSingleShortcutOverride,
  setShortcutOverrideAction,
  shortcutOverrides,
  toggleCustomMcpServer,
  updateBuiltinToolsAction,
} from "../../state/settingsP1Store";
import { activeTheme } from "../../theme/themeStore";

/** AWB-safe Built-in Tools, Computer Use permissions, Solo Team Tool toggle & Personal Custom MCP Servers CRUD. */
export function BuiltinToolsAndCustomMcpPanel() {
  const tokens = () => activeTheme().tokens;
  const mcpNameDraft = signal("");
  const mcpTransport = signal<"http" | "sse" | "stdio">("http");
  const mcpUrlDraft = signal("");
  const mcpTokenDraft = signal("");
  const mcpCmdDraft = signal("");
  const mcpError = signal<string | null>(null);

  const authOpts = () => ({
    mode: connectionMode(),
    creds: credentials(),
    refreshToken: refreshCurrentCredentials,
  });

  function handleAddMcp(): void {
    mcpError.set(null);
    const res = addCustomMcpServer({
      name: mcpNameDraft(),
      transport: mcpTransport(),
      url: mcpUrlDraft(),
      bearerToken: mcpTokenDraft(),
      command: mcpCmdDraft(),
    });
    if (!res.ok) {
      mcpError.set(res.error);
      return;
    }
    mcpNameDraft.set("");
    mcpUrlDraft.set("");
    mcpTokenDraft.set("");
    mcpCmdDraft.set("");
    showToast({ title: `${tr("settings.p1.mcpAdded")}: ${res.item.id}`, tone: "success" });
  }

  return (
    <View style={{ gap: 14 }}>
      {/* Built-in Tools & Computer Use (AWB-safe: zero feishu/wechat/slack/contacts) */}
      <View
        testID="settings-builtin-tools-p1"
        style={{
          padding: 14,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: tokens().surfaceCard,
          gap: 10,
        }}
      >
        <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
          {tr("settings.p1.builtinToolsTitle")}
        </Text>

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.p1.soloTeamTool")}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
              beatrice_team (PATCH /team/v1/me solo_team_tools)
            </Text>
          </View>
          <AppSwitch
            testID="settings-tool-solo-team-switch"
            checked={builtinToolsState().soloTeamTools}
            accessibilityLabel="beatrice_team"
            onChange={(checked) => void updateBuiltinToolsAction({ soloTeamTools: checked }, authOpts())}
          />
        </View>

        {(
          [
            ["browser", "beatrice_browser", tr("settings.p1.toolBrowser")],
            ["ssh", "beatrice_ssh (Server Node)", tr("settings.p1.toolSsh")],
            ["docs", "beatrice_docs", tr("settings.p1.toolDocs")],
            ["collab", "beatrice_orca", tr("settings.p1.toolCollab")],
            ["computer", "beatrice_computer (Opt-in)", tr("settings.p1.toolComputer")],
          ] as const
        ).map(([key, sub, label]) => (
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>{label}</Text>
              <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{sub}</Text>
            </View>
            <AppSwitch
              testID={`settings-tool-${key}-switch`}
              checked={builtinToolsState()[key]}
              accessibilityLabel={label}
              onChange={(checked) => void updateBuiltinToolsAction({ [key]: checked }, authOpts())}
            />
          </View>
        ))}

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 4, borderTopWidth: 1, borderColor: tokens().borderSubtle }}>
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {tr("settings.p1.browserBackend")}
          </Text>
          <View style={{ flexDirection: "row", gap: 5 }}>
            {(["rsb-webview", "external"] as const).map((b) => (
              <Button
                testID={`settings-browser-backend-${b}`}
                onPress={() => void updateBuiltinToolsAction({ browserBackend: b })}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor:
                    builtinToolsState().browserBackend === b ? tokens().accentSoft : tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{b}</Text>
              </Button>
            ))}
          </View>
        </View>
      </View>

      {/* Personal Custom MCP Servers */}
      <View
        testID="settings-custom-mcp-panel"
        style={{
          padding: 14,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: tokens().borderSubtle,
          backgroundColor: tokens().surfaceCard,
          gap: 10,
        }}
      >
        <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
          {`${tr("settings.p1.customMcpTitle")} (${customMcpServers().length})`}
        </Text>
        <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
          {tr("settings.p1.customMcpDesc")}
        </Text>

        <If when={mcpError()}>
          {(err) => <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>}
        </If>

        <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
          {(["http", "sse", "stdio"] as const).map((t) => (
            <Button
              testID={`settings-mcp-transport-${t}`}
              onPress={() => mcpTransport.set(t)}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: mcpTransport() === t ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                {t.toUpperCase()}
              </Text>
            </Button>
          ))}
        </View>

        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          <View style={{ width: 150 }}>
            <Input
              testID="settings-mcp-name-input"
              value={mcpNameDraft()}
              placeholder={tr("settings.p1.mcpNamePlaceholder")}
              onChange={({ value }) => mcpNameDraft.set(value)}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: tokens().chatInputBorder,
                backgroundColor: tokens().chatInputBg,
                fontSize: 12,
                color: tokens().textPrimary,
              }}
            />
          </View>
          <If
            when={mcpTransport() === "stdio"}
            else={
              <View style={{ flex: 1, minWidth: 180, flexDirection: "row", gap: 6 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="settings-mcp-url-input"
                    value={mcpUrlDraft()}
                    placeholder="https://mcp.example.com/sse"
                    onChange={({ value }) => mcpUrlDraft.set(value)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 12,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
                <View style={{ width: 130 }}>
                  <Input
                    testID="settings-mcp-token-input"
                    value={mcpTokenDraft()}
                    placeholder="Bearer token"
                    onChange={({ value }) => mcpTokenDraft.set(value)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 12,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
              </View>
            }
          >
            <View style={{ flex: 1, minWidth: 180 }}>
              <Input
                testID="settings-mcp-cmd-input"
                value={mcpCmdDraft()}
                placeholder="npx -y @modelcontextprotocol/server"
                onChange={({ value }) => mcpCmdDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
            </View>
          </If>
          <Button
            testID="settings-mcp-add-btn"
            onPress={handleAddMcp}
            style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("settings.p1.addMcp")}
            </Text>
          </Button>
        </View>

        <View style={{ gap: 6 }}>
          <Each of={customMcpServers()} key={(s) => s.id}>
            {(srv) => (
              <View
                testID={`settings-mcp-row-${srv().id}`}
                style={{
                  padding: 8,
                  borderRadius: 8,
                  backgroundColor: tokens().surfaceElevated,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                    {`${srv().name} (${srv().transport})`}
                  </Text>
                  <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                    {`${srv().id} · ${srv().url ?? srv().command ?? ""}`}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <AppSwitch
                    checked={srv().enabled}
                    accessibilityLabel={srv().name}
                    onChange={(enabled) => toggleCustomMcpServer(srv().id, enabled)}
                  />
                  <Button
                    testID={`settings-mcp-del-${srv().id}`}
                    onPress={() => removeCustomMcpServer(srv().id)}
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
    </View>
  );
}

/** Interactive Keybinding Recorder with reserved-combo guard, scope-aware conflict detection, Unbind & Reset. */
export function InteractiveKeybindingRecorderPanel() {
  const tokens = () => activeTheme().tokens;
  const recordingId = signal<string | null>(null);
  const comboDraft = signal("");
  const recordError = signal<string | null>(null);
  const isZh = () => currentLocale() === "zh-CN";
  const hasAnyOverride = () => Object.keys(shortcutOverrides()).length > 0;

  function commitRecording(id: string): void {
    recordError.set(null);
    const res = setShortcutOverrideAction(id, comboDraft());
    if (!res.ok) {
      recordError.set(res.error);
      return;
    }
    recordingId.set(null);
    comboDraft.set("");
    showToast({ title: tr("settings.p1.shortcutSaved"), tone: "success" });
  }

  return (
    <View
      testID="settings-keybinding-recorder"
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
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("settings.p1.keybindingTitle")}
          </Text>
          <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
            {tr("settings.p1.keybindingDesc")}
          </Text>
        </View>
        <If when={hasAnyOverride()}>
          <Button
            testID="settings-shortcuts-reset-all"
            onPress={() => {
              resetAllShortcutOverrides();
              showToast({ title: tr("settings.p1.shortcutsResetAll"), tone: "info" });
            }}
            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderDefault }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("settings.p1.resetAll")}
            </Text>
          </Button>
        </If>
      </View>

      <If when={recordError()}>
        {(err) => (
          <View testID="settings-shortcut-error" style={{ padding: 7, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}>
            <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>
          </View>
        )}
      </If>

      <View style={{ gap: 6 }}>
        <Each of={[...REGISTERED_APP_SHORTCUTS]} key={(s) => s.id}>
          {(def) => {
            const combo = () => effectiveShortcutCombo(def().id);
            const overridden = () => Object.prototype.hasOwnProperty.call(shortcutOverrides(), def().id);
            return (
              <View
                testID={`settings-shortcut-row-${def().id}`}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 8,
                  backgroundColor: tokens().surfaceElevated,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                    {isZh() ? def().labelZh : def().labelEn}
                  </Text>
                  <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                    {`${def().group} · scope: ${def().scope}`}
                  </Text>
                </View>

                <If
                  when={recordingId() === def().id}
                  else={
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: overridden() ? tokens().accentBg : tokens().borderDefault,
                          backgroundColor: tokens().surfaceCard,
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                          {combo() ?? tr("settings.p1.notSet")}
                        </Text>
                      </View>
                      <Button
                        testID={`settings-shortcut-record-${def().id}`}
                        onPress={() => {
                          recordError.set(null);
                          recordingId.set(def().id);
                          comboDraft.set(combo() ?? "");
                        }}
                        style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                          {tr("settings.p1.record")}
                        </Text>
                      </Button>
                      <Button
                        testID={`settings-shortcut-unbind-${def().id}`}
                        onPress={() => setShortcutOverrideAction(def().id, null)}
                        style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                          {tr("settings.p1.unbind")}
                        </Text>
                      </Button>
                      <If when={overridden()}>
                        <Button
                          testID={`settings-shortcut-reset-${def().id}`}
                          onPress={() => resetSingleShortcutOverride(def().id)}
                          style={{ padding: 3 }}
                        >
                          <Icon name="rotate-ccw" size={11} color={tokens().textSecondary} />
                        </Button>
                      </If>
                    </View>
                  }
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <View style={{ width: 120 }}>
                      <Input
                        testID={`settings-shortcut-input-${def().id}`}
                        value={comboDraft()}
                        placeholder="Mod+Shift+P"
                        onChange={({ value }) => comboDraft.set(value)}
                        onSubmit={() => commitRecording(def().id)}
                        style={{
                          paddingHorizontal: 7,
                          paddingVertical: 3,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: tokens().accentBg,
                          backgroundColor: tokens().chatInputBg,
                          fontSize: 12,
                          color: tokens().textPrimary,
                        }}
                      />
                    </View>
                    <Button
                      testID={`settings-shortcut-save-${def().id}`}
                      onPress={() => commitRecording(def().id)}
                      style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.settings.save")}
                      </Text>
                    </Button>
                    <Button onPress={() => recordingId.set(null)} style={{ padding: 2 }}>
                      <Icon name="x" size={11} color={tokens().textTertiary} />
                    </Button>
                  </View>
                </If>
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

/** Built-in Help Assistant (`model_oneshot`) & Release Notes Changelog panel. */
export function HelpAssistantAndChangelogPanel() {
  const tokens = () => activeTheme().tokens;
  const questionDraft = signal("");

  async function handleAskHelp(): Promise<void> {
    const q = questionDraft().trim();
    if (!q) return;
    questionDraft.set("");
    await askHelpAssistantAction(q, {
      mode: connectionMode(),
      creds: credentials(),
      engine: activeSession()?.engine ?? "claude-code",
      model: activeSession()?.model,
      refreshToken: refreshCurrentCredentials,
    });
  }

  return (
    <View
      testID="settings-help-changelog-panel"
      style={{
        padding: 14,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="help-circle" size={14} color={tokens().accentBg} />
        <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
          {tr("settings.p1.helpTitle")}
        </Text>
      </View>
      <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
        {tr("settings.p1.helpChangelogSummary")}
      </Text>

      <If when={helpThreadMessages().length > 0}>
        <Scroll style={{ maxHeight: 150 }}>
          <View style={{ gap: 6 }}>
            <Each of={helpThreadMessages()} key={(m) => m.id}>
              {(msg) => (
                <View
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    backgroundColor:
                      msg().role === "user" ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{msg().content}</Text>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
      </If>

      <View style={{ flexDirection: "row", gap: 6 }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="settings-help-input"
            value={questionDraft()}
            placeholder={tr("settings.p1.helpPlaceholder")}
            onChange={({ value }) => questionDraft.set(value)}
            onSubmit={() => void handleAskHelp()}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="settings-help-ask-btn"
          disabled={helpAssistantBusy()}
          onPress={() => void handleAskHelp()}
          style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
            {helpAssistantBusy() ? "…" : tr("settings.p1.askHelp")}
          </Text>
        </Button>
      </View>
    </View>
  );
}
