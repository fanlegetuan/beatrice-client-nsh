import { Image, Picker, Scroll, Text, View, signal } from "nsh";
import { Button, Input, Tab, Tabs, TextView } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { connectionMode, credentials, refreshCurrentCredentials } from "../../state/appStore";
import {
  installSkillAction,
  personalSkills,
  pluginsByEngine,
  refreshM3RealState,
  togglePluginAction,
  toggleSkillAction,
  uninstallPluginAction,
  uninstallSkillAction,
} from "../../state/m3Store";
import {
  inspectedSkillDirPath,
  inspectedSkillFileContent,
  inspectedSkillFileDirty,
  inspectedSkillFilePath,
  inspectedSkillFiles,
  installPluginPackageAction,
  installSkillPackageAction,
  loadSkillFilesAction,
  openSkillFileAction,
  saveSkillFileAction,
} from "../../state/p2NodeStore";
import { activeTheme } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";

type PluginPageTab = "claude-code" | "codex" | "skills";

/** Dedicated Plugins & Personal Skills page mirroring AwbClaudePluginPage + Skillhub (no Cindy Ghost/xd-org). */
export function PluginsSkillsView() {
  const tokens = () => activeTheme().tokens;
  const activeTab = signal<PluginPageTab>("claude-code");
  const filterQuery = signal("");
  const newSkillName = signal("");
  const newSkillMd = signal("");
  const selectedSkillName = signal<string | null>(null);

  const visiblePlugins = (engine: AgentEngine) => {
    const q = filterQuery().trim().toLowerCase();
    return (pluginsByEngine()[engine] ?? []).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || (p.description ?? "").toLowerCase().includes(q),
    );
  };

  const visibleSkills = () => {
    const q = filterQuery().trim().toLowerCase();
    return personalSkills().filter(
      (s) => !q || s.name.toLowerCase().includes(q) || (s.description ?? "").toLowerCase().includes(q),
    );
  };

  const inspectedSkill = () =>
    personalSkills().find((s) => s.name === selectedSkillName()) ?? null;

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

  async function handleInstallSkill(): Promise<void> {
    const skillName = newSkillName().trim();
    if (!skillName || !newSkillMd().trim()) return;
    await installSkillAction(
      connectionMode(),
      credentials(),
      skillName,
      newSkillMd(),
      refreshCurrentCredentials,
    );
    selectedSkillName.set(skillName);
    newSkillName.set("");
    newSkillMd.set("");
    showToast({ title: tr("toast.skillInstalled"), description: skillName, tone: "success" });
  }

  async function handleConfirmUninstallPlugin(name: string, marketplace?: string): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.removePluginTitle"),
      description: name,
      destructive: true,
    });
    if (!ok) return;
    await uninstallPluginAction(
      connectionMode(),
      credentials(),
      activeTab() === "codex" ? "codex" : "claude-code",
      name,
      marketplace,
      refreshCurrentCredentials,
    );
    showToast({ title: tr("toast.pluginRemoved"), description: name, tone: "info" });
  }

  async function handleConfirmUninstallSkill(name: string): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.removeSkillTitle"),
      description: name,
      destructive: true,
    });
    if (!ok) return;
    await uninstallSkillAction(connectionMode(), credentials(), name, refreshCurrentCredentials);
    showToast({ title: tr("toast.skillRemoved"), description: name, tone: "info" });
  }

  return (
    <Scroll testID="solo-plugins-view" style={{ flex: 1, minHeight: 0, minWidth: 0 }} contentStyle={{ padding: 28, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: 900, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <Text style={{ fontSize: 22, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("solo.nav.plugins")}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("plugins.subtitle")}
            </Text>
          </View>

          <View
            style={{
              width: 196,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 10,
              height: 32,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Icon name="search" size={14} color={tokens().textTertiary} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="plugins-search-input"
                value={filterQuery()}
                placeholder={tr("plugins.searchPlaceholder")}
                onChange={({ value }) => filterQuery.set(value)}
                style={{
                  backgroundColor: "transparent",
                  borderWidth: 0,
                  paddingVertical: 2,
                  fontSize: 12,
                  color: tokens().textPrimary,
                  placeholderColor: tokens().textTertiary,
                }}
              />
            </View>
          </View>
        </View>

        <Tabs orientation="horizontal" style={{ flexDirection: "row", gap: 6 }}>
          <Tab
            testID="plugins-tab-claude"
            selected={activeTab() === "claude-code"}
            onPress={() => activeTab.set("claude-code")}
            style={{
              height: 34,
              paddingHorizontal: 14,
              borderRadius: 17,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              backgroundColor:
                activeTab() === "claude-code" ? tokens().accentBg : tokens().surfaceCard,
            }}
          >
            <Image src={BRAND_ASSETS.claudeAvatar} style={{ width: 16, height: 16, borderRadius: 8 }} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: activeTab() === "claude-code" ? tokens().accentFg : tokens().textPrimary }}>
              Claude Code 插件
            </Text>
          </Tab>

          <Tab
            testID="plugins-tab-codex"
            selected={activeTab() === "codex"}
            onPress={() => activeTab.set("codex")}
            style={{
              height: 34,
              paddingHorizontal: 14,
              borderRadius: 17,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              backgroundColor: activeTab() === "codex" ? tokens().accentBg : tokens().surfaceCard,
            }}
          >
            <Image src={BRAND_ASSETS.codexAvatar} style={{ width: 16, height: 16, borderRadius: 8 }} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: activeTab() === "codex" ? tokens().accentFg : tokens().textPrimary }}>
              Codex 插件
            </Text>
          </Tab>

          <Tab
            testID="plugins-tab-skills"
            selected={activeTab() === "skills"}
            onPress={() => activeTab.set("skills")}
            style={{
              height: 34,
              paddingHorizontal: 14,
              borderRadius: 17,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              backgroundColor: activeTab() === "skills" ? tokens().accentBg : tokens().surfaceCard,
            }}
          >
            <Icon name="sparkles" size={14} color={activeTab() === "skills" ? tokens().accentFg : tokens().textPrimary} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: activeTab() === "skills" ? tokens().accentFg : tokens().textPrimary }}>
              个人 Skills
            </Text>
          </Tab>
        </Tabs>

        <If when={activeTab() === "claude-code" || activeTab() === "codex"}>
          <View style={{ gap: 10 }}>
            <Each of={visiblePlugins(activeTab() === "codex" ? "codex" : "claude-code")} key={(p) => p.name}>
              {(plugin) => (
                <View
                  testID={`plugin-card-${plugin().name}`}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                        {plugin().name}
                      </Text>
                      <If when={Boolean(plugin().version)}>
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                          {`v${plugin().version}`}
                        </Text>
                      </If>
                    </View>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {plugin().description ?? "Server operator plugin"}
                    </Text>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <AppSwitch
                      testID={`plugin-switch-${plugin().name}`}
                      checked={plugin().enabled}
                      accessibilityLabel={plugin().name}
                      onChange={(checked) => {
                        void togglePluginAction(
                          connectionMode(),
                          credentials(),
                          activeTab() === "codex" ? "codex" : "claude-code",
                          plugin().name,
                          checked,
                          plugin().marketplace,
                          refreshCurrentCredentials,
                        );
                      }}
                    />
                    <Button
                      testID={`plugin-uninstall-${plugin().name}`}
                      onPress={() => {
                        void handleConfirmUninstallPlugin(plugin().name, plugin().marketplace);
                      }}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="trash-2" size={13} color={tokens().destructive} />
                    </Button>
                  </View>
                </View>
              )}
            </Each>

            <View
              testID="plugins-p2-zip-import"
              style={{
                padding: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {tr("plugins.p2.pluginZipTitle")}
              </Text>
              <Button
                testID="plugin-p2-zip-install-btn"
                onPress={async () => {
                  const targetAgent: AgentEngine = activeTab() === "codex" ? "codex" : "claude-code";
                  let archiveBase64 = "UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==";
                  let pkgName = "zip-plugin";
                  if (connectionMode() === "real") {
                    const picked = await Picker.pickFiles({ multiple: false }).catch(() => []);
                    const first = picked.find((p) => p.file && p.status !== "tooLarge");
                    if (!first?.file) return;
                    const bytes = new Uint8Array(await first.file.arrayBuffer());
                    let bin = "";
                    for (let i = 0; i < bytes.length; i += 0x8000) {
                      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                    }
                    archiveBase64 = btoa(bin);
                    pkgName = first.name.replace(/\.zip$/i, "") || "zip-plugin";
                  }
                  const res = await installPluginPackageAction(
                    connectionMode(),
                    credentials(),
                    { agent: targetAgent, archiveBase64, overwrite: true, name: pkgName },
                    refreshCurrentCredentials,
                  );
                  if (connectionMode() === "real" && credentials()) {
                    void refreshM3RealState(credentials()!, "awb://default", refreshCurrentCredentials);
                  }
                  showToast({ title: `${tr("plugins.p2.pluginInstalled")}: ${res.name ?? pkgName}`, tone: "success" });
                }}
                style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("plugins.p2.installPluginZip")}</Text>
              </Button>
            </View>
          </View>
        </If>

        <If when={activeTab() === "skills"}>
          <View style={{ gap: 14 }}>
            <View
              style={{
                padding: 14,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                gap: 8,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("plugins.addSkillTitle")}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="skill-new-name"
                    value={newSkillName()}
                    placeholder="skill-name"
                    onChange={({ value }) => newSkillName.set(value)}
                    style={inputStyle()}
                  />
                </View>
                <Button
                  testID="skill-new-submit"
                  onPress={() => {
                    void handleInstallSkill();
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 8,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("plugins.installSkill")}
                  </Text>
                </Button>
              </View>
              <Input
                testID="skill-new-content"
                multiline
                value={newSkillMd()}
                placeholder="# SKILL.md — 输入技能描述与指令约束…"
                onChange={({ value }) => newSkillMd.set(value)}
                style={{ ...inputStyle(), minHeight: 56 }}
              />
            </View>

            <Each of={visibleSkills()} key={(s) => s.name}>
              {(sk) => (
                <View
                  testID={`skill-card-${sk().name}`}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor:
                      selectedSkillName() === sk().name ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    gap: 8,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <Button
                      onPress={() => {
                        const next = selectedSkillName() === sk().name ? null : sk().name;
                        selectedSkillName.set(next);
                        if (next) {
                          void loadSkillFilesAction(
                            connectionMode(),
                            credentials(),
                            next,
                            sk().path,
                            refreshCurrentCredentials,
                          );
                        }
                      }}
                      style={{ flex: 1, minWidth: 0, alignItems: "flex-start", gap: 2 }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                        {sk().name}
                      </Text>
                      <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                        {sk().description ?? "SKILL.md"}
                      </Text>
                    </Button>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <AppSwitch
                        testID={`skill-switch-${sk().name}`}
                        checked={sk().enabled}
                        accessibilityLabel={sk().name}
                        onChange={(checked) => {
                          void toggleSkillAction(
                            connectionMode(),
                            credentials(),
                            sk().name,
                            checked,
                            refreshCurrentCredentials,
                          );
                        }}
                      />
                      <Button
                        testID={`skill-uninstall-${sk().name}`}
                        onPress={() => {
                          void handleConfirmUninstallSkill(sk().name);
                        }}
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 7,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon name="trash-2" size={13} color={tokens().destructive} />
                      </Button>
                    </View>
                  </View>
                  <If when={selectedSkillName() === sk().name}>
                    <View testID={`skill-p2-editor-${sk().name}`} style={{ padding: 10, borderRadius: 8, backgroundColor: tokens().surfaceElevated, gap: 8 }}>
                      <If when={Boolean(inspectedSkill()?.content)}>
                        <TextView markdown={inspectedSkill()!.content ?? ""} selectable />
                      </If>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                        <Each of={inspectedSkillFiles()} key={(e) => e.name}>
                          {(f) => (
                            <Button
                              onPress={() => {
                                const baseDir = (inspectedSkillDirPath() || sk().path || "").replace(/\/+$/, "");
                                if (!baseDir) return;
                                const entryPath = `${baseDir}/${f().name}`;
                                if (f().kind === "dir") {
                                  void loadSkillFilesAction(
                                    connectionMode(),
                                    credentials(),
                                    sk().name,
                                    entryPath,
                                    refreshCurrentCredentials,
                                  );
                                } else {
                                  void openSkillFileAction(
                                    connectionMode(),
                                    credentials(),
                                    entryPath,
                                    refreshCurrentCredentials,
                                  );
                                }
                              }}
                              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
                            >
                              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>
                                {f().kind === "dir" ? `${f().name}/` : f().name}
                              </Text>
                            </Button>
                          )}
                        </Each>
                      </View>
                      <If when={Boolean(inspectedSkillFilePath())}>
                        <View style={{ gap: 6 }}>
                          <Input
                            testID="skill-p2-file-editor"
                            multiline
                            value={inspectedSkillFileContent()}
                            onChange={({ value }) => {
                              inspectedSkillFileContent.set(value);
                              inspectedSkillFileDirty.set(true);
                            }}
                            style={{ ...inputStyle(), minHeight: 72 }}
                          />
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                              {inspectedSkillFilePath()}
                            </Text>
                            <Button
                              testID="skill-p2-save-file-btn"
                              onPress={async () => {
                                await saveSkillFileAction(connectionMode(), credentials(), refreshCurrentCredentials);
                                showToast({ title: "Saved skill file", tone: "success" });
                              }}
                              style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                                {inspectedSkillFileDirty() ? "Save Changes *" : "Save File"}
                              </Text>
                            </Button>
                          </View>
                        </View>
                      </If>
                    </View>
                  </If>
                </View>
              )}
            </Each>

            <View
              testID="plugins-skills-p2-zip-import"
              style={{
                padding: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {tr("plugins.p2.skillZipTitle")}
              </Text>
              <Button
                testID="skill-p2-zip-install-btn"
                onPress={async () => {
                  let archiveBytes = new Uint8Array([80, 75, 5, 6]);
                  let pkgName = "zip-skill";
                  if (connectionMode() === "real") {
                    const picked = await Picker.pickFiles({ multiple: false }).catch(() => []);
                    const first = picked.find((p) => p.file && p.status !== "tooLarge");
                    if (!first?.file) return;
                    archiveBytes = new Uint8Array(await first.file.arrayBuffer());
                    pkgName = first.name.replace(/\.zip$/i, "") || "zip-skill";
                  }
                  const res = await installSkillPackageAction(
                    connectionMode(),
                    credentials(),
                    { archiveBytes, overwrite: true, name: pkgName },
                    refreshCurrentCredentials,
                  );
                  if (connectionMode() === "real" && credentials()) {
                    void refreshM3RealState(credentials()!, "awb://default", refreshCurrentCredentials);
                  }
                  showToast({ title: `${tr("plugins.p2.skillInstalled")}: ${res.name ?? pkgName}`, tone: "success" });
                }}
                style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("plugins.p2.installSkillZip")}</Text>
              </Button>
            </View>
          </View>
        </If>
      </View>
    </Scroll>
  );
}
