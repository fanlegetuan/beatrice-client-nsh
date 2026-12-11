import { Picker, Scroll, Text, View, WebView, effect, signal, type WebViewRef } from "nsh";
import { Button, DiffView, Input, Tab, Tabs, Terminal, type TerminalRef } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  filesDirPath,
  filesEntries,
  hasOpenModal,
  navigateFilesDir,
  openWorkspaceFile,
  refreshCurrentCredentials,
  refreshReviewEvidence,
  reviewDiffScope,
  reviewEvidence,
  rightSidebarTab,
  selectedFileContent,
  selectedFilePath,
  webviewLastMessage,
  webviewUrl,
  webviewUrlDraft,
} from "../../state/appStore";
import {
  createWorkspaceDir,
  extractWorkspaceArchive,
  uploadWorkspaceFile,
} from "../../transport/nodeM3Client";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { openNodeTermSession } from "../../transport/nodeClient";
import { SavepointsTab } from "./SavepointsTab";

const RIGHT_TABS: ReadonlyArray<{ id: "terminal" | "diff" | "files" | "savepoints" | "webview"; key: string; icon: IconName }> = [
  { id: "terminal", key: "rsb.tab.terminal", icon: "terminal" },
  { id: "diff", key: "rsb.tab.diff", icon: "git-compare" },
  { id: "files", key: "rsb.tab.files", icon: "file-code" },
  { id: "savepoints", key: "rsb.tab.savepoints", icon: "history" },
  { id: "webview", key: "rsb.tab.webview", icon: "globe" },
];

export function RightSidebarPane() {
  const tokens = () => activeTheme().tokens;
  const termNode = signal<TerminalRef | null>(null);
  const newDirDraft = signal("");
  const archiveMsg = signal<string | null>(null);
  let webviewRef: WebViewRef | null = null;
  let lineBuffer = "";
  let remoteTerm: {
    write(data: string): Promise<void>;
    resize(cols: number, rows: number): Promise<void>;
    close(): Promise<void>;
  } | null = null;
  const termStatus = signal("Ready (Demo PTY)");

  effect(() => {
    const mode = connectionMode();
    const creds = credentials();
    const ws = activeWorkspace();
    const activeTab = rightSidebarTab();
    const term = termNode();
    if (activeTab !== "terminal" || !term) return;

    if (remoteTerm) {
      void remoteTerm.close().catch(() => undefined);
      remoteTerm = null;
    }

    if (mode === "real" && creds && ws) {
      const targetEndpoint = ws.rootUri.startsWith("ssh://") ? "/ssh-term" : "/term";
      termStatus.set(`Connecting ${targetEndpoint} (${ws.name})…`);
      let cancelled = false;
      void openNodeTermSession(creds, {
        workdir: ws.rootUri,
        cols: 80,
        rows: 24,
        onReady: (pid) => {
          if (cancelled) return;
          termStatus.set(`Connected ${targetEndpoint} PID ${pid}`);
        },
        onData: (chunk) => term.write(chunk),
        onExit: (code) => {
          if (cancelled) return;
          termStatus.set(`Exited (${code})`);
        },
        onError: (err) => {
          if (cancelled) return;
          termStatus.set(`Error: ${err.message}`);
          term.write(`\r\n[term error] ${err.message}\r\n`);
        },
      }).then(
        (handle) => {
          if (cancelled) {
            void handle.close().catch(() => undefined);
            return;
          }
          remoteTerm = handle;
        },
        (err) => {
          if (!cancelled) {
            termStatus.set(err instanceof Error ? err.message : String(err));
          }
        },
      );
      return () => {
        cancelled = true;
        if (remoteTerm) {
          void remoteTerm.close().catch(() => undefined);
          remoteTerm = null;
        }
      };
    }

    termStatus.set("Local Demo PTY");
    term.reset();
    term.write("\x1b[33mBeatrice NSH Terminal\x1b[0m — CJK/UTF-8 ready.\r\n$ ");
    return undefined;
  });

  function handleTermData(data: string): void {
    if (remoteTerm) {
      void remoteTerm.write(data).catch(() => undefined);
      return;
    }
    const term = termNode();
    if (!term) return;
    if (data === "\r" || data === "\n") {
      const cmd = lineBuffer.trim();
      lineBuffer = "";
      term.write("\r\n");
      if (cmd === "help") {
        term.write("Commands: help, ls, uname, clear\r\n");
      } else if (cmd === "ls") {
        term.write("nsh.json  App.tsx  ext/beatrice-native  src/  tools/\r\n");
      } else if (cmd === "uname") {
        term.write("Beatrice NSH (GPUI + beatrice-native 0.1.0)\r\n");
      } else if (cmd === "clear") {
        term.reset();
      } else if (cmd.length > 0) {
        term.write(`echo: ${cmd}\r\n`);
      }
      term.write("$ ");
      return;
    }
    if (data === "\x7f" || data === "\b") {
      if (lineBuffer.length > 0) {
        lineBuffer = lineBuffer.slice(0, -1);
        term.write("\b \b");
      }
      return;
    }
    lineBuffer += data;
    term.write(data);
  }

  const activeDiffPatch = () => {
    const ev = reviewEvidence();
    return reviewDiffScope() === "staged" ? ev.stagedDiff : ev.unstagedDiff;
  };

  function navigateUp(): void {
    const cur = filesDirPath();
    if (!cur) return;
    const parts = cur.split("/").filter(Boolean);
    parts.pop();
    void navigateFilesDir(parts.join("/"));
  }

  async function handleMkdir(): Promise<void> {
    const clean = newDirDraft().trim().replace(/^\/+|\/+$/g, "");
    if (!clean) return;
    const target = filesDirPath() ? `${filesDirPath()}/${clean}` : clean;
    newDirDraft.set("");
    if (connectionMode() === "demo") {
      filesEntries.update((list) => [
        { name: clean, path: target, type: "dir", size: 0 },
        ...list.filter((e) => e.path !== target),
      ]);
      showToast({ title: `${tr("rsb.mkdir")}: ${clean}`, tone: "success" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    await createWorkspaceDir(creds, ws.rootUri, target, refreshCurrentCredentials);
    showToast({ title: `${tr("rsb.mkdir")}: ${clean}`, tone: "success" });
    await navigateFilesDir(filesDirPath());
  }

  async function handleExtractSelected(): Promise<void> {
    const rel = selectedFilePath();
    if (!rel.toLowerCase().endsWith(".zip")) return;
    if (connectionMode() === "demo") {
      archiveMsg.set(`已模拟解压 ${rel}`);
      showToast({ title: `已模拟解压 ${rel}`, tone: "info" });
      return;
    }
    const creds = credentials();
    const ws = activeWorkspace();
    if (!creds || !ws) return;
    const res = await extractWorkspaceArchive(creds, ws.rootUri, rel, "", refreshCurrentCredentials);
    const msg = `已解压 ${res.files_extracted ?? 0} 个文件`;
    archiveMsg.set(msg);
    showToast({ title: msg, tone: "success" });
    await navigateFilesDir(filesDirPath());
  }

  async function handleUploadToWorkspace(): Promise<void> {
    const picked = await Picker.pickFiles({ multiple: true }).catch(() => []);
    if (!picked.length) return;
    let uploaded = 0;
    for (const item of picked) {
      if (!item.file || item.status === "tooLarge") continue;
      if (connectionMode() === "demo") {
        filesEntries.update((list) => [
          { name: item.name, path: `uploads/${item.name}`, type: "file", size: item.size },
          ...list,
        ]);
        uploaded += 1;
        continue;
      }
      const creds = credentials();
      const ws = activeWorkspace();
      if (!creds || !ws) continue;
      const buf = new Uint8Array(await item.file.arrayBuffer());
      await uploadWorkspaceFile(creds, ws.rootUri, item.name, buf, item.type, refreshCurrentCredentials);
      uploaded += 1;
    }
    if (uploaded > 0) {
      showToast({ title: `${tr("rsb.upload")} (${uploaded})`, tone: "success" });
    }
    if (connectionMode() === "real") {
      await navigateFilesDir(filesDirPath());
    }
  }

  return (
    <View
      testID="right-sidebar"
      style={{
        flex: 1,
        width: "100%",
        minWidth: 0,
        minHeight: 0,
        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "e0"),
      }}
    >
      <View
        style={{
          height: 46,
          paddingHorizontal: 10,
          borderBottomWidth: 1,
          borderColor: tokens().borderSubtle,
          justifyContent: "center",
        }}
      >
        <Tabs
          orientation="horizontal"
          accessibilityLabel={tr("rsb.title")}
          style={{ flexDirection: "row", gap: 4 }}
        >
          <Each of={RIGHT_TABS} key={(item) => item.id}>
            {(item) => {
              const selected = () => rightSidebarTab() === item().id;
              return (
                <Tab
                  testID={`rsb-tab-${item().id}`}
                  selected={selected()}
                  onPress={() => rightSidebarTab.set(item().id)}
                  style={{
                    height: 30,
                    paddingHorizontal: 10,
                    borderRadius: 15,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    backgroundColor: selected() ? tokens().accentSoft : "transparent",
                  }}
                >
                  <Icon
                    name={item().icon}
                    size={13}
                    color={selected() ? tokens().textPrimary : tokens().textSecondary}
                  />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: selected() ? "600" : "400",
                      color: selected() ? tokens().textPrimary : tokens().textSecondary,
                    }}
                  >
                    {tr(item().key)}
                  </Text>
                </Tab>
              );
            }}
          </Each>
        </Tabs>
      </View>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0, padding: 10 }}>
        <If when={rightSidebarTab() === "terminal"}>
          <View style={{ flex: 1, minHeight: 0, gap: 6 }}>
            <View style={{ flexDirection: "column", gap: 2 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>{termStatus()}</Text>
              <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{tr("rsb.termHint")}</Text>
            </View>
            <View
              style={{
                flex: 1,
                minHeight: 0,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                overflow: "hidden",
              }}
            >
              <Terminal
                testID="right-sidebar-terminal"
                ref={(node) => {
                  termNode.set(node);
                }}
                fontSize={13}
                onData={({ data }) => handleTermData(data)}
                onResize={({ cols, rows }) => {
                  if (remoteTerm) {
                    void remoteTerm.resize(cols, rows).catch(() => undefined);
                  }
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </If>

        <If when={rightSidebarTab() === "diff"}>
          <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                <If when={Boolean(reviewEvidence().branch)}>
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "600",
                      color: tokens().accentBg,
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 4,
                      backgroundColor: tokens().accentSoft,
                    }}
                  >
                    {reviewEvidence().branch}
                  </Text>
                </If>
                <Button
                  testID="rsb-diff-unstaged-btn"
                  onPress={() => reviewDiffScope.set("unstaged")}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor:
                      reviewDiffScope() === "unstaged" ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                    {`${tr("rsb.diffUnstaged")} (${reviewEvidence().unstagedFiles.length})`}
                  </Text>
                </Button>
                <Button
                  testID="rsb-diff-staged-btn"
                  onPress={() => reviewDiffScope.set("staged")}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor:
                      reviewDiffScope() === "staged" ? tokens().accentSoft : tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                    {`${tr("rsb.diffStaged")} (${reviewEvidence().stagedFiles.length})`}
                  </Text>
                </Button>
              </View>
              <Button
                testID="rsb-diff-refresh-btn"
                onPress={() => {
                  void refreshReviewEvidence();
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                }}
              >
                <Icon name="refresh-cw" size={12} color={tokens().textSecondary} />
                <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("rsb.refresh")}</Text>
              </Button>
            </View>

            <If
              when={Boolean(activeDiffPatch().trim())}
              else={
                <View
                  testID="right-sidebar-diff-empty"
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 16,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary, textAlign: "center" }}>
                    {reviewEvidence().disabledReason || tr("rsb.diffClean")}
                  </Text>
                </View>
              }
            >
              <View
                style={{
                  flex: 1,
                  minHeight: 0,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  overflow: "hidden",
                }}
              >
                <DiffView
                  testID="right-sidebar-diff"
                  patch={activeDiffPatch()}
                  layout="unified"
                  style={{ flex: 1 }}
                />
              </View>
            </If>
          </View>
        </If>

        <If when={rightSidebarTab() === "files"}>
          <View testID="right-sidebar-files" style={{ flex: 1, minHeight: 0, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                {filesDirPath() ? `/${filesDirPath()}` : "/"}
              </Text>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <If when={Boolean(filesDirPath())}>
                  <Button
                    testID="rsb-files-up-btn"
                    onPress={navigateUp}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceCard,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Icon name="folder-up" size={12} color={tokens().textPrimary} />
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.filesUp")}</Text>
                  </Button>
                </If>
                <Button
                  testID="rsb-files-upload-btn"
                  onPress={() => {
                    void handleUploadToWorkspace();
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <Icon name="upload" size={12} color={tokens().textPrimary} />
                  <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.upload")}</Text>
                </Button>
                <Button
                  testID="rsb-files-refresh-btn"
                  onPress={() => {
                    void navigateFilesDir(filesDirPath());
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Icon name="refresh-cw" size={12} color={tokens().textSecondary} />
                  <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("rsb.refresh")}</Text>
                </Button>
              </View>
            </View>

            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ gap: 6 }}>
                <If when={filesEntries().length === 0}>
                  <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("rsb.filesEmpty")}</Text>
                </If>
                <Each of={filesEntries()} key={(entry) => entry.path}>
                  {(entry) => (
                    <Button
                      testID={`rsb-file-${entry().name}`}
                      onPress={() => {
                        if (entry().type === "dir") {
                          void navigateFilesDir(entry().path);
                        } else {
                          void openWorkspaceFile(entry().path);
                        }
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor:
                          selectedFilePath() === entry().path ? tokens().accentBg : tokens().borderSubtle,
                        backgroundColor:
                          selectedFilePath() === entry().path ? tokens().accentSoft : tokens().surfaceCard,
                        alignItems: "flex-start",
                      }}
                    >
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                          <Icon
                            name={entry().type === "dir" ? "folder" : "file-code"}
                            size={14}
                            color={tokens().textSecondary}
                          />
                          <Text style={{ fontSize: 12, fontWeight: "500", color: tokens().textPrimary }}>
                            {entry().name}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                          {entry().type === "dir" ? "DIR" : `${entry().size} B`}
                        </Text>
                      </View>
                    </Button>
                  )}
                </Each>
              </View>
            </Scroll>

            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Input
                  testID="rsb-files-mkdir-input"
                  value={newDirDraft()}
                  placeholder={tr("rsb.mkdirPlaceholder")}
                  onChange={({ value }) => newDirDraft.set(value)}
                  onSubmit={() => {
                    void handleMkdir();
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 11,
                    color: tokens().textPrimary,
                  }}
                />
              </View>
              <Button
                testID="rsb-files-mkdir-btn"
                onPress={() => {
                  void handleMkdir();
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <Icon name="folder-plus" size={12} color={tokens().textPrimary} />
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.mkdir")}</Text>
              </Button>
            </View>

            <View
              testID="rsb-file-preview"
              style={{
                height: 165,
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                  {selectedFilePath()}
                </Text>
                <If when={selectedFilePath().toLowerCase().endsWith(".zip")}>
                  <Button
                    testID="rsb-files-extract-btn"
                    onPress={() => {
                      void handleExtractSelected();
                    }}
                    style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5, backgroundColor: tokens().accentSoft }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentBg }}>
                      {tr("rsb.extractZip")}
                    </Text>
                  </Button>
                </If>
              </View>
              <If when={archiveMsg()}>
                {(m) => <Text style={{ fontSize: 10, color: tokens().success }}>{m()}</Text>}
              </If>
              <Scroll style={{ flex: 1, minHeight: 0 }}>
                <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                  {selectedFileContent()}
                </Text>
              </Scroll>
            </View>
          </View>
        </If>

        <If when={rightSidebarTab() === "savepoints"}>
          <SavepointsTab />
        </If>

        <If when={rightSidebarTab() === "webview"}>
          <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Input
                  testID="rsb-webview-url"
                  value={webviewUrlDraft()}
                  onChange={({ value }) => webviewUrlDraft.set(value)}
                  onSubmit={({ text }) => {
                    const next = text.trim();
                    if (next) webviewUrl.set(next);
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 12,
                    color: tokens().textPrimary,
                    placeholderColor: tokens().textTertiary,
                    caretColor: tokens().accentBg,
                  }}
                />
              </View>
              <Button
                testID="rsb-webview-go"
                onPress={() => {
                  const next = webviewUrlDraft().trim();
                  if (next) webviewUrl.set(next);
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 6,
                  backgroundColor: tokens().accentBg,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("rsb.webviewGo")}</Text>
              </Button>
              <Button
                testID="rsb-webview-ping"
                onPress={() => {
                  webviewRef?.postMessage(JSON.stringify({ type: "beatrice.ping", ts: Date.now() }));
                  webviewLastMessage.set("Sent beatrice.ping to embedded WebView");
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().borderDefault,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("rsb.webviewPing")}</Text>
              </Button>
            </View>

            <If when={webviewLastMessage()}>
              {(msg) => (
                <Text style={{ fontSize: 11, color: tokens().info }}>{msg()}</Text>
              )}
            </If>

            <If
              when={!hasOpenModal()}
              else={
                <View
                  testID="webview-modal-hidden-notice"
                  style={{
                    flex: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    padding: 16,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary, textAlign: "center" }}>
                    {tr("rsb.webviewHiddenModal")}
                  </Text>
                </View>
              }
            >
              <View
                style={{
                  flex: 1,
                  minHeight: 0,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  overflow: "hidden",
                }}
              >
                <WebView
                  testID="right-sidebar-webview"
                  ref={(node) => {
                    webviewRef = node;
                  }}
                  src={webviewUrl()}
                  onMessage={({ data }) => webviewLastMessage.set(`onMessage: ${data}`)}
                  onError={({ message }) => webviewLastMessage.set(`onError: ${message}`)}
                  style={{ flex: 1 }}
                />
              </View>
            </If>
          </View>
        </If>
      </View>
    </View>
  );
}
