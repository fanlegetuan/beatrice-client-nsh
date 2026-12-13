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
  reportSilentError,
  uploadDiagnosticsBusy,
} from "../../state/diagnosticsStore";
import {
  subagentModel,
  subscriptionWindowsByEngine,
  updateSubagentModelAction,
} from "../../state/m3Store";
import {
  aggregateOperatorUsage,
  highlightedSettingsSection,
  inspectTranscriptAction,
  operatorUsageEngineFilter,
  operatorUsageRecords,
  personalStorageStat,
  selectedTranscriptContent,
  selectedTranscriptPath,
  transcriptFiles,
  updateSshHostInStore,
} from "../../state/settingsWaveDStore";
import { activeTheme } from "../../theme/themeStore";
import {
  BuiltinToolsAndCustomMcpPanel,
  HelpAssistantAndChangelogPanel,
  InteractiveKeybindingRecorderPanel,
} from "./SettingsP1Panels";
import { parseSshProjectWorkingDir } from "../../protocol/awbProfile";
import { AppUpdaterCard } from "./AppUpdaterCard";
import { openAwbSshBrowseDialog } from "./awbSshBrowseModel";
import {
  AwbFeedbackTrackerPanel,
  ServerProfileP2Card,
  SshHostP2RemoteToolsCard,
  SubscriptionAndPersonalUsageP2Panel,
} from "./SettingsP2UsagePanels";

export function SettingsProvidersUsagePanels(props: {
  tab: "providers" | "usage";
  cardStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View style={{ gap: 14 }}>
      <If when={props.tab === "providers"}>
        <View testID="settings-providers-panel" style={{ gap: 14 }}>
          <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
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
                      style={{ width: 22, height: 22, borderRadius: 12 }}
                    />
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {engine === "claude-code" ? "Claude Code" : "Codex"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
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
                        <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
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
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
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
                  <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{id}</Text>
                </Button>
              ))}
            </View>
          </View>
        </View>
      </If>

      <If when={props.tab === "usage"}>
        <View testID="settings-usage-panel" style={{ gap: 14 }}>
          <View style={props.cardStyle()}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.usageTitle")}
            </Text>
            <Text style={{ fontSize: 14, color: tokens().textPrimary }}>
              {quotaStatus()
                ? `Quota: ${quotaStatus()!.used} / ${quotaStatus()!.limit ?? "Unlimited"} (exceeded: ${quotaStatus()!.exceeded})`
                : "Quota telemetry unavailable"}
            </Text>
            <If when={usageHistorySummary()}>
              {(hist) => (
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {JSON.stringify(hist())}
                </Text>
              )}
            </If>
          </View>

          <View
            testID="settings-usage-bars"
            style={{
              ...props.cardStyle(),
              ...(highlightedSettingsSection() === "operator-usage" ? { borderColor: tokens().accentBg } : {}),
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("settings.operatorUsageTitle")}
              </Text>
              <View style={{ flexDirection: "row", gap: 4 }}>
                <Each of={["all", "claude-code", "codex"] as const} key={(f) => f}>
                  {(eng) => (
                    <Button
                      testID={`usage-filter-${eng()}`}
                      onPress={() => operatorUsageEngineFilter.set(eng())}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor:
                          operatorUsageEngineFilter() === eng() ? tokens().accentBg : tokens().borderSubtle,
                        backgroundColor:
                          operatorUsageEngineFilter() === eng() ? tokens().accentSoft : tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{eng()}</Text>
                    </Button>
                  )}
                </Each>
              </View>
            </View>

            {(() => {
              const agg = () => aggregateOperatorUsage(operatorUsageRecords(), operatorUsageEngineFilter());
              return (
                <View style={{ gap: 8 }}>
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {`${tr("settings.usageTotalTokens")}: ${agg().totalTokens.toLocaleString()} · USD ${agg().totalCostUsd.toFixed(2)} (${agg().filtered.length} records)`}
                  </Text>
                  <Each of={agg().byModel} key={(row) => row.model}>
                    {(row) => (
                      <View style={{ gap: 3 }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                            {`${row().model} (${row().engine})`}
                          </Text>
                          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                            {`${row().tokens.toLocaleString()} tok · ${row().percent}%`}
                          </Text>
                        </View>
                        <View style={{ height: 6, borderRadius: 3, backgroundColor: tokens().borderSubtle, flexDirection: "row" }}>
                          <View
                            style={{
                              flexGrow: Math.max(1, row().percent),
                              height: 6,
                              borderRadius: 3,
                              backgroundColor: row().engine === "codex" ? tokens().info : tokens().accentBg,
                            }}
                          />
                          <View style={{ flexGrow: Math.max(0, 100 - row().percent), height: 6 }} />
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              );
            })()}
          </View>

          <View style={props.cardStyle()}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.subWindowsTitle")}
            </Text>
            {(["claude-code", "codex"] as const).map((engine) => (
              <View style={{ gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textSecondary }}>
                  {engine === "codex" ? "Codex" : "Claude Code"}
                </Text>
                <Each of={subscriptionWindowsByEngine()[engine]} key={(w) => w.label}>
                  {(w) => (
                    <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                      {`${w().label}: ${w().utilization}% (${w().resetsAt ?? "未知重置"})`}
                    </Text>
                  )}
                </Each>
              </View>
            ))}
          </View>
          <SubscriptionAndPersonalUsageP2Panel cardStyle={props.cardStyle} />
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
  const sshPortDraft = signal("22");
  const sshUserDraft = signal("deploy");
  const sshAuthDraft = signal<"key" | "password">("key");
  const sshSecretDraft = signal("");
  const sshDirDraft = signal("/srv/workspace");
  const sshTestResult = signal<string | null>(null);
  const editingSshId = signal<string | null>(null);
  const editSshHost = signal("");
  const editSshUser = signal("");
  const editSshPort = signal("22");
  const editSshAuth = signal<"key" | "password">("key");
  const editSshSecret = signal("");

  async function handleAddSshHost(): Promise<void> {
    const id = sshIdDraft().trim();
    const host = sshHostDraft().trim();
    const user = sshUserDraft().trim() || "root";
    const port = Math.max(1, Math.min(65535, Number(sshPortDraft()) || 22));
    if (!id || !host) return;
    await createSshHost({
      id,
      host,
      port,
      user,
      auth: sshAuthDraft(),
      secret: sshSecretDraft(),
    });
    sshIdDraft.set("");
    sshHostDraft.set("");
    sshPortDraft.set("22");
    sshSecretDraft.set("");
  }

  async function handleSaveEditSsh(): Promise<void> {
    const id = editingSshId();
    const host = editSshHost().trim();
    const user = editSshUser().trim() || "root";
    const port = Math.max(1, Math.min(65535, Number(editSshPort()) || 22));
    const secret = editSshSecret().trim();
    if (!id || !host) return;
    await updateSshHostInStore({
      mode: connectionMode(),
      creds: credentials(),
      host: {
        id,
        host,
        port,
        user,
        auth: editSshAuth(),
        ...(secret ? { secret } : {}),
      },
      refreshToken: refreshCurrentCredentials,
      updateList: (updater) => sshHosts.set(updater(sshHosts())),
    });
    editingSshId.set(null);
    editSshSecret.set("");
    showToast({ title: tr("settings.sshUpdated"), description: `${id} (${host}:${port})`, tone: "success" });
  }

  return (
    <View style={{ gap: 14 }}>
      <If when={props.tab === "remote-control"}>
        <View style={{ gap: 12 }}>
          <View
            testID="settings-ssh-panel"
            style={{
              ...props.cardStyle(),
              ...(highlightedSettingsSection() === "ssh-hosts" ? { borderColor: tokens().accentBg } : {}),
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.sshTitle")}
            </Text>
            <If when={sshTestResult()}>
              {(msg) => <Text testID="ssh-test-result" style={{ fontSize: 13, color: tokens().info }}>{msg()}</Text>}
            </If>
            <If
              when={sshHosts().length > 0}
              else={<Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("settings.sshEmpty")}</Text>}
            >
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>目标远端目录：</Text>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="ssh-workspace-dir-input"
                      value={sshDirDraft()}
                      placeholder="/srv/workspace"
                      onChange={({ value }) => sshDirDraft.set(value)}
                      style={props.inputStyle()}
                    />
                  </View>
                </View>
                <Each of={sshHosts()} key={(h) => h.id}>
                  {(h) => (
                    <View
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                        gap: 8,
                      }}
                    >
                      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 180 }}>
                          <Icon name="server" size={14} color={tokens().textSecondary} />
                          <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                            {`${h().id} — ${h().user}@${h().host}:${h().port} (${h().auth})`}
                          </Text>
                        </View>
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                          <Button
                            testID={`ssh-edit-${h().id}`}
                            onPress={() => {
                              editingSshId.set(editingSshId() === h().id ? null : h().id);
                              editSshHost.set(h().host);
                              editSshUser.set(h().user);
                              editSshPort.set(String(h().port));
                              editSshAuth.set(h().auth);
                              editSshSecret.set("");
                            }}
                            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                          >
                            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("settings.sshEdit")}</Text>
                          </Button>
                          <Button
                            testID={`ssh-test-${h().id}`}
                            onPress={() => {
                              void testSshHostConnection(h().id).then((r) => sshTestResult.set(r.message));
                            }}
                            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                          >
                            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>测试连接</Text>
                          </Button>
                          <Button
                            testID={`ssh-browse-${h().id}`}
                            onPress={() => {
                              const current = h();
                              const projects = workspaces()
                                .map((w) => parseSshProjectWorkingDir(w.rootUri))
                                .filter((p): p is { host: string; dir: string } => Boolean(p && p.host === current.id))
                                .map((p) => ({ dir: p.dir }));
                              openAwbSshBrowseDialog({
                                host: {
                                  id: current.id,
                                  host: current.host,
                                  port: current.port,
                                  user: current.user,
                                  projects,
                                },
                              });
                            }}
                            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                          >
                            <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                              {tr("settings.remoteControl.awbHosts.browseBtn")}
                            </Text>
                          </Button>
                          <Button
                            testID={`ssh-add-ws-${h().id}`}
                            onPress={() => addSshProject(h().id, sshDirDraft().trim() || "/srv/workspace")}
                            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentSoft }}
                          >
                            <Text style={{ fontSize: 12, color: tokens().accentBg }}>加入工作区</Text>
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
                            <Text style={{ fontSize: 12, color: tokens().destructive }}>删除</Text>
                          </Button>
                        </View>
                      </View>

                      <If when={editingSshId() === h().id}>
                        <View testID={`ssh-edit-form-${h().id}`} style={{ gap: 6 }}>
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                            <View style={{ flex: 1, minWidth: 130 }}>
                              <Input
                                testID="ssh-edit-host"
                                value={editSshHost()}
                                placeholder="host"
                                onChange={({ value }) => editSshHost.set(value)}
                                style={props.inputStyle()}
                              />
                            </View>
                            <View style={{ width: 90 }}>
                              <Input
                                testID="ssh-edit-user"
                                value={editSshUser()}
                                placeholder="user"
                                onChange={({ value }) => editSshUser.set(value)}
                                style={props.inputStyle()}
                              />
                            </View>
                            <View style={{ width: 64 }}>
                              <Input
                                testID="ssh-edit-port"
                                value={editSshPort()}
                                placeholder="22"
                                onChange={({ value }) => editSshPort.set(value)}
                                style={props.inputStyle()}
                              />
                            </View>
                            <Button
                              testID="ssh-edit-auth-toggle"
                              onPress={() => editSshAuth.set(editSshAuth() === "key" ? "password" : "key")}
                              style={{ paddingHorizontal: 8, paddingVertical: 6, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderDefault, backgroundColor: tokens().surfaceCard }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{editSshAuth()}</Text>
                            </Button>
                          </View>
                          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                            <View style={{ flex: 1 }}>
                              <Input
                                testID="ssh-edit-secret"
                                value={editSshSecret()}
                                placeholder={editSshAuth() === "key" ? "可选：更新私钥内容" : "可选：更新登录密码"}
                                onChange={({ value }) => editSshSecret.set(value)}
                                style={props.inputStyle()}
                              />
                            </View>
                            <Button
                              testID="ssh-edit-save-btn"
                              onPress={() => {
                                void handleSaveEditSsh();
                              }}
                              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: tokens().accentBg }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                                {tr("team.settings.save")}
                              </Text>
                            </Button>
                          </View>
                        </View>
                      </If>
                    </View>
                  )}
                </Each>
              </View>
            </If>

            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <View style={{ width: 100 }}>
                  <Input testID="ssh-add-id" value={sshIdDraft()} placeholder="alias" onChange={({ value }) => sshIdDraft.set(value)} style={props.inputStyle()} />
                </View>
                <View style={{ flex: 1, minWidth: 130 }}>
                  <Input testID="ssh-add-host" value={sshHostDraft()} placeholder="192.168.1.10" onChange={({ value }) => sshHostDraft.set(value)} style={props.inputStyle()} />
                </View>
                <View style={{ width: 64 }}>
                  <Input testID="ssh-add-port" value={sshPortDraft()} placeholder="22" onChange={({ value }) => sshPortDraft.set(value)} style={props.inputStyle()} />
                </View>
                <View style={{ width: 84 }}>
                  <Input testID="ssh-add-user" value={sshUserDraft()} placeholder="user" onChange={({ value }) => sshUserDraft.set(value)} style={props.inputStyle()} />
                </View>
                <Button
                  testID="ssh-add-auth-key"
                  onPress={() => sshAuthDraft.set("key")}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: sshAuthDraft() === "key" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: sshAuthDraft() === "key" ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>key</Text>
                </Button>
                <Button
                  testID="ssh-add-auth-password"
                  onPress={() => sshAuthDraft.set("password")}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: sshAuthDraft() === "password" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: sshAuthDraft() === "password" ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>password</Text>
                </Button>
              </View>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="ssh-add-secret"
                    value={sshSecretDraft()}
                    placeholder={sshAuthDraft() === "key" ? "SSH 私钥内容（由 Execution Node 托管，不读取本机 ~/.ssh）" : "SSH 登录密码"}
                    onChange={({ value }) => sshSecretDraft.set(value)}
                    style={props.inputStyle()}
                  />
                </View>
                <Button
                  testID="ssh-add-submit"
                  onPress={() => {
                    void handleAddSshHost();
                  }}
                  style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("settings.sshAdd")}
                  </Text>
                </Button>
              </View>
            </View>
          </View>

          <View testID="settings-ssh-pubkey-guide" style={props.cardStyle()}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="key" size={14} color={tokens().accentBg} />
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("settings.sshPubkeyTitle")}
              </Text>
            </View>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("settings.sshPubkeyDesc")}
            </Text>
          </View>
          <SshHostP2RemoteToolsCard cardStyle={props.cardStyle} />
        </View>
      </If>

      <If when={props.tab === "shortcuts"}>
        <View testID="settings-shortcuts-panel" style={{ gap: 12 }}>
          <InteractiveKeybindingRecorderPanel />
        </View>
      </If>

      <If when={props.tab === "builtin-tools"}>
        <View testID="settings-builtin-tools-panel" style={{ gap: 12 }}>
          <BuiltinToolsAndCustomMcpPanel />
        </View>
      </If>

      <If when={props.tab === "language"}>
        <View style={props.cardStyle()}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>{tr("settings.languageLabel")}</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              testID="locale-zh-btn"
              onPress={() => switchLocale("zh-CN")}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: currentLocale() === "zh-CN" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: currentLocale() === "zh-CN" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "500", color: tokens().textPrimary }}>简体中文</Text>
            </Button>
            <Button
              testID="locale-en-btn"
              onPress={() => switchLocale("en-US")}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 9,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: currentLocale() === "en-US" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: currentLocale() === "en-US" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "500", color: tokens().textPrimary }}>English</Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={props.tab === "account"}>
        <View style={{ gap: 14 }}>
          <View style={props.cardStyle()}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 44, height: 44, borderRadius: 22 }} />
              <View style={{ gap: 2 }}>
                <Text style={{ fontSize: 15, fontWeight: "600", color: tokens().textPrimary }}>
                  {credentials()?.displayName ?? credentials()?.username ?? "-"}
                </Text>
                <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                  {connectionMode() === "real" ? tr("settings.modeReal") : tr("settings.modeDemo")}
                </Text>
              </View>
            </View>
            <View style={{ gap: 6, paddingTop: 4 }}>
              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{`${tr("settings.accountCp")}: ${credentials()?.controlPlaneUrl ?? "-"}`}</Text>
              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{`${tr("settings.accountNode")}: ${credentials()?.nodeUrl ?? "-"}`}</Text>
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
                <Text style={{ fontSize: 13, fontWeight: "600", color: "#ffffff" }}>{tr("settings.logout")}</Text>
              </Button>
            </View>
          </View>
          <ServerProfileP2Card cardStyle={props.cardStyle} />
        </View>
      </If>

      <If when={props.tab === "about"}>
        <View style={{ gap: 14 }}>
          <View testID="settings-about-panel" style={props.cardStyle()}>
            <BrandLockup size="sm" />
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {`${tr("app.title")} NSH Client v0.1.0`}
            </Text>
            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
              基于 Native Shell (GPUI + TSX + Rust beatrice-native) 构建，完整兼容 AWB Control Plane 与 Execution Node。
            </Text>
          </View>

          <AppUpdaterCard cardStyle={props.cardStyle} />

          <HelpAssistantAndChangelogPanel />

          <AwbFeedbackTrackerPanel cardStyle={props.cardStyle} />

          <View testID="settings-diagnostics-card" style={props.cardStyle()}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("diagnostics.title")}
            </Text>
            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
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
                  void Clipboard.writeText(json).catch((err) => reportSilentError("features.settings.SettingsAdvancedPanels", err));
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
                <Text style={{ fontSize: 13, fontWeight: "500", color: tokens().textPrimary }}>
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
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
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
                  <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                    {tr("diagnostics.codeLabel")}
                  </Text>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                    {code()}
                  </Text>
                </View>
              )}
            </If>
          </View>

          <View
            testID="settings-personal-stat"
            style={{
              ...props.cardStyle(),
              ...(highlightedSettingsSection() === "transcripts" ? { borderColor: tokens().accentBg } : {}),
            }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("settings.storageStatTitle")}
            </Text>
            <If
              when={personalStorageStat()}
              else={<Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("settings.storageStatEmpty")}</Text>}
            >
              {(st) => (
                <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                  {`${st().path} (${st().type}) · ${(st().size / (1024 * 1024)).toFixed(1)} MB · ${st().mtime}`}
                </Text>
              )}
            </If>
          </View>

          <View testID="settings-transcript-inspector" style={{ ...props.cardStyle(), gap: 8 }}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {`${tr("settings.transcriptTitle")} (${transcriptFiles().length})`}
            </Text>
            <View style={{ gap: 5 }}>
              <Each of={transcriptFiles()} key={(f) => `${f.agent}-${f.path}`}>
                {(file, idx) => (
                  <Button
                    testID={`transcript-item-${idx()}`}
                    onPress={() => {
                      void inspectTranscriptAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        agent: file().agent,
                        path: file().path,
                        refreshToken: refreshCurrentCredentials,
                      });
                    }}
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor:
                        selectedTranscriptPath() === file().path ? tokens().accentBg : tokens().borderSubtle,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                      {`[${file().agent}] ${file().path}`}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {`${Math.max(1, Math.round(file().size / 1024))} KB`}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
            <If when={selectedTranscriptContent()}>
              {(content) => (
                <View
                  testID="transcript-viewer"
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{content()}</Text>
                </View>
              )}
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}
