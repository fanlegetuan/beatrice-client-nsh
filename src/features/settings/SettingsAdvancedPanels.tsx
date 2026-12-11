import { Clipboard, Image, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { BRAND_ASSETS, BrandLockup } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import {
  addSshProject,
  capabilitiesByEngine,
  connectionMode,
  createSshHost,
  credentials,
  deleteSshHost,
  quotaStatus,
  refreshCurrentCredentials,
  sessions,
  signOut,
  sshHosts,
  switchLocale,
  testSshHostConnection,
  uploadDiagnosticsLogsAction,
  usageHistorySummary,
  workspaces,
} from "../../state/appStore";
import {
  buildDiagnosticsJson,
  clientLogs,
  lastUploadCode,
  uploadDiagnosticsBusy,
} from "../../state/diagnosticsStore";
import {
  subagentModel,
  subscriptionWindowsByEngine,
  updateSubagentModelAction,
} from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";

const SHORTCUT_ITEMS: ReadonlyArray<{ keys: string; desc: string }> = [
  { keys: "Ctrl/Cmd + B", desc: "折叠 / 展开左侧边栏" },
  { keys: "Ctrl/Cmd + J", desc: "折叠 / 展开右侧工作区面板" },
  { keys: "Ctrl/Cmd + ,", desc: "打开 / 关闭全局设置" },
  { keys: "Ctrl/Cmd + F", desc: "页内查找当前会话消息" },
  { keys: "C (非输入状态)", desc: "在 Solo 模式新建空白会话" },
  { keys: "Escape", desc: "关闭当前设置视图或浮层" },
];

// Follows AWB-隐藏清单.md: excludes Feishu Bot, Personal WeChat, Slack.
const AWB_BUILTIN_TOOLS: ReadonlyArray<{ id: string; title: string; desc: string }> = [
  { id: "beatrice_ssh", title: "Beatrice SSH 工具 (beatrice_ssh)", desc: "在 Server 托管沙箱与远端主机之间执行命令与文件读写" },
  { id: "beatrice_helper", title: "Beatrice 助手能力清单 (beatrice_helper)", desc: "实时检索工作区能力约束与双引擎特性说明" },
  { id: "workspace_fs", title: "Server 工作区文件服务 (awb:// & ssh://)", desc: "安全浏览、Diff 审查、快照回退与附件上传" },
];

export function SettingsProvidersUsagePanels(props: {
  tab: "providers" | "usage";
  cardStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View style={{ gap: 14 }}>
      <If when={props.tab === "providers"}>
        <View testID="settings-providers-panel" style={{ gap: 14 }}>
          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
            {tr("settings.providersDesc")}
          </Text>
          {(["claude-code", "codex"] as const).map((engine) => {
            const cap = () => capabilitiesByEngine()[engine];
            return (
              <View style={props.cardStyle()}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Image
                      src={engine === "codex" ? BRAND_ASSETS.codexAvatar : BRAND_ASSETS.claudeAvatar}
                      style={{ width: 22, height: 22, borderRadius: 11 }}
                    />
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {engine === "claude-code" ? "Claude Code" : "Codex"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                    {`Default: ${cap()?.defaultModel ?? "-"}  |  Auth: ${cap()?.authMode ?? "server"}`}
                  </Text>
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Each of={cap()?.availableModels ?? []} key={(m) => m.id}>
                    {(m) => (
                      <View
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceElevated,
                        }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {`${m().label} (${m().id})`}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
              </View>
            );
          })}

          <View style={props.cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.subagentModelLabel")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {["claude-sonnet-4-6", "claude-haiku-4-5", "gpt-5.4"].map((id) => (
                <Button
                  onPress={() => {
                    void updateSubagentModelAction(
                      connectionMode(),
                      credentials(),
                      id,
                      refreshCurrentCredentials,
                    );
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: subagentModel() === id ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: subagentModel() === id ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{id}</Text>
                </Button>
              ))}
            </View>
          </View>
        </View>
      </If>

      <If when={props.tab === "usage"}>
        <View testID="settings-usage-panel" style={{ gap: 14 }}>
          <View style={props.cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.usageTitle")}
            </Text>
            <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
              {quotaStatus()
                ? `Quota: ${quotaStatus()!.used} / ${quotaStatus()!.limit ?? "Unlimited"} (exceeded: ${quotaStatus()!.exceeded})`
                : "Quota telemetry unavailable"}
            </Text>
            <If when={usageHistorySummary()}>
              {(hist) => (
                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                  {JSON.stringify(hist())}
                </Text>
              )}
            </If>
          </View>

          <View style={props.cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.subWindowsTitle")}
            </Text>
            {(["claude-code", "codex"] as const).map((engine) => (
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
                  {engine === "codex" ? "Codex" : "Claude Code"}
                </Text>
                <Each of={subscriptionWindowsByEngine()[engine]} key={(w) => w.label}>
                  {(w) => (
                    <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                      {`${w().label}: ${w().utilization}% (${w().resetsAt ?? "未知重置"})`}
                    </Text>
                  )}
                </Each>
              </View>
            ))}
          </View>
        </View>
      </If>
    </View>
  );
}

export function SettingsRemoteAndToolsPanels(props: {
  tab: "remote-control" | "shortcuts" | "builtin-tools" | "language" | "account" | "about";
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const sshIdDraft = signal("");
  const sshHostDraft = signal("");
  const sshUserDraft = signal("deploy");
  const sshSecretDraft = signal("");
  const sshTestResult = signal<string | null>(null);

  async function handleAddSshHost(): Promise<void> {
    const id = sshIdDraft().trim();
    const host = sshHostDraft().trim();
    const user = sshUserDraft().trim() || "root";
    if (!id || !host) return;
    await createSshHost({ id, host, port: 22, user, auth: "key", secret: sshSecretDraft() });
    sshIdDraft.set("");
    sshHostDraft.set("");
    sshSecretDraft.set("");
  }

  return (
    <View style={{ gap: 14 }}>
      <If when={props.tab === "remote-control"}>
        <View testID="settings-ssh-panel" style={props.cardStyle()}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("settings.sshTitle")}
          </Text>
          <If when={sshTestResult()}>
            {(msg) => <Text testID="ssh-test-result" style={{ fontSize: 12, color: tokens().info }}>{msg()}</Text>}
          </If>
          <If
            when={sshHosts().length > 0}
            else={<Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("settings.sshEmpty")}</Text>}
          >
            <View style={{ gap: 6 }}>
              <Each of={sshHosts()} key={(h) => h.id}>
                {(h) => (
                  <View
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                      <Icon name="server" size={14} color={tokens().textSecondary} />
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                        {`${h().id} — ${h().user}@${h().host}:${h().port} (${h().auth})`}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      <Button
                        testID={`ssh-test-${h().id}`}
                        onPress={() => {
                          void testSshHostConnection(h().id).then((r) => sshTestResult.set(r.message));
                        }}
                        style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().textPrimary }}>测试连接</Text>
                      </Button>
                      <Button
                        testID={`ssh-add-ws-${h().id}`}
                        onPress={() => addSshProject(h().id, "/srv/workspace")}
                        style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentSoft }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().accentBg }}>加入工作区</Text>
                      </Button>
                      <Button
                        testID={`ssh-remove-${h().id}`}
                        onPress={() => {
                          void requestConfirm({
                            testID: "confirm-dialog",
                            title: tr("dialog.removeSshTitle"),
                            description: `${h().id} — ${tr("dialog.removeSshDesc")}`,
                            destructive: true,
                          }).then((ok) => {
                            if (!ok) return;
                            return deleteSshHost(h().id).then(() => {
                              showToast({ title: tr("toast.sshRemoved"), description: h().id, tone: "info" });
                            });
                          });
                        }}
                        style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: tokens().destructive }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().destructive }}>删除</Text>
                      </Button>
                    </View>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <View style={{ width: 110 }}>
              <Input testID="ssh-add-id" value={sshIdDraft()} placeholder="alias" onChange={({ value }) => sshIdDraft.set(value)} style={props.inputStyle()} />
            </View>
            <View style={{ flex: 1 }}>
              <Input testID="ssh-add-host" value={sshHostDraft()} placeholder="192.168.1.10" onChange={({ value }) => sshHostDraft.set(value)} style={props.inputStyle()} />
            </View>
            <View style={{ width: 90 }}>
              <Input testID="ssh-add-user" value={sshUserDraft()} placeholder="user" onChange={({ value }) => sshUserDraft.set(value)} style={props.inputStyle()} />
            </View>
            <Button
              testID="ssh-add-submit"
              onPress={() => {
                void handleAddSshHost();
              }}
              style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                {tr("settings.sshAdd")}
              </Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={props.tab === "shortcuts"}>
        <View testID="settings-shortcuts-panel" style={props.cardStyle()}>
          <Each of={SHORTCUT_ITEMS} key={(item) => item.keys}>
            {(item) => (
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 }}>
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{item().desc}</Text>
                <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderSubtle, backgroundColor: tokens().surfaceElevated }}>
                  <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>{item().keys}</Text>
                </View>
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={props.tab === "builtin-tools"}>
        <View testID="settings-builtin-tools-panel" style={{ gap: 10 }}>
          <Each of={AWB_BUILTIN_TOOLS} key={(t) => t.id}>
            {(tool) => (
              <View style={props.cardStyle()}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>{tool().title}</Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tool().desc}</Text>
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={props.tab === "language"}>
        <View style={props.cardStyle()}>
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>{tr("settings.languageLabel")}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              testID="locale-zh-btn"
              onPress={() => switchLocale("zh-CN")}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: currentLocale() === "zh-CN" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: currentLocale() === "zh-CN" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "500", color: tokens().textPrimary }}>简体中文</Text>
            </Button>
            <Button
              testID="locale-en-btn"
              onPress={() => switchLocale("en-US")}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: currentLocale() === "en-US" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: currentLocale() === "en-US" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "500", color: tokens().textPrimary }}>English</Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={props.tab === "account"}>
        <View style={props.cardStyle()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 44, height: 44, borderRadius: 22 }} />
            <View style={{ gap: 2 }}>
              <Text style={{ fontSize: 15, fontWeight: "600", color: tokens().textPrimary }}>
                {credentials()?.displayName ?? credentials()?.username ?? "-"}
              </Text>
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {connectionMode() === "real" ? tr("settings.modeReal") : tr("settings.modeDemo")}
              </Text>
            </View>
          </View>
          <View style={{ gap: 6, paddingTop: 4 }}>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{`${tr("settings.accountCp")}: ${credentials()?.controlPlaneUrl ?? "-"}`}</Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{`${tr("settings.accountNode")}: ${credentials()?.nodeUrl ?? "-"}`}</Text>
          </View>
          <View style={{ flexDirection: "row", paddingTop: 4 }}>
            <Button
              testID="settings-logout-btn"
              onPress={() => {
                void signOut();
              }}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().destructive, flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <Icon name="log-out" size={14} color="#ffffff" />
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>{tr("settings.logout")}</Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={props.tab === "about"}>
        <View style={{ gap: 14 }}>
          <View testID="settings-about-panel" style={props.cardStyle()}>
            <BrandLockup size="sm" />
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {`${tr("app.title")} NSH Client v0.1.0`}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              基于 Native Shell (GPUI + TSX + Rust beatrice-native) 构建，完整兼容 AWB Control Plane 与 Execution Node。
            </Text>
          </View>

          <View testID="settings-diagnostics-card" style={props.cardStyle()}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("diagnostics.title")}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("diagnostics.desc").replace("{count}", String(clientLogs().length))}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Button
                testID="diagnostics-copy-btn"
                onPress={() => {
                  const json = buildDiagnosticsJson({
                    app: tr("app.title"),
                    mode: connectionMode(),
                    locale: currentLocale(),
                    workspaceCount: workspaces().length,
                    sessionCount: sessions().length,
                  });
                  void Clipboard.writeText(json).catch(() => undefined);
                  showToast({ id: "diag-copy", title: tr("toast.diagnosticsCopied"), tone: "success" });
                }}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  height: 32,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Icon name="copy" size={13} color={tokens().textSecondary} />
                <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary }}>
                  {tr("diagnostics.copyBtn")}
                </Text>
              </Button>

              <Button
                testID="diagnostics-upload-btn"
                disabled={uploadDiagnosticsBusy()}
                onPress={() => {
                  void uploadDiagnosticsLogsAction()
                    .then((res) => {
                      showToast({
                        id: "diag-upload",
                        title: `${tr("toast.diagnosticsUploaded")}: ${res.uploadCode}`,
                        tone: "success",
                      });
                    })
                    .catch((err) => {
                      showToast({
                        id: "diag-upload",
                        title: err instanceof Error ? err.message : String(err),
                        tone: "error",
                      });
                    });
                }}
                hoverStyle={{ opacity: 0.9 }}
                style={{
                  height: 32,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  backgroundColor: tokens().accentBg,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Icon name="upload" size={13} color={tokens().accentFg} />
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {uploadDiagnosticsBusy() ? tr("diagnostics.uploading") : tr("diagnostics.uploadBtn")}
                </Text>
              </Button>
            </View>

            <If when={lastUploadCode()}>
              {(code) => (
                <View
                  testID="diagnostics-upload-code"
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {tr("diagnostics.codeLabel")}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                    {code()}
                  </Text>
                </View>
              )}
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}
