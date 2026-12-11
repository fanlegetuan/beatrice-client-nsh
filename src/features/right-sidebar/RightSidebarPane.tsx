import { Text, View, WebView, effect, signal, type WebViewRef } from "nsh";
import { Button, DiffView, Input, Tab, Tabs, Terminal, type TerminalRef } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  diffNewText,
  diffOldText,
  hasOpenModal,
  rightSidebarTab,
  selectedFilePath,
  webviewLastMessage,
  webviewUrl,
  webviewUrlDraft,
  workspaceFiles,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { openNodeTermSession } from "../../transport/nodeClient";

const RIGHT_TABS = [
  { id: "terminal", key: "rsb.tab.terminal" },
  { id: "diff", key: "rsb.tab.diff" },
  { id: "files", key: "rsb.tab.files" },
  { id: "webview", key: "rsb.tab.webview" },
] as const;

export function RightSidebarPane() {
  const tokens = () => activeTheme().tokens;
  const termNode = signal<TerminalRef | null>(null);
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
      termStatus.set(`Connecting /term (${ws.name})…`);
      let cancelled = false;
      void openNodeTermSession(creds, {
        workspace: ws.name,
        cols: 80,
        rows: 24,
        onReady: (pid) => {
          if (cancelled) return;
          termStatus.set(`Connected PID ${pid}`);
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
    term.write("\r\n\x1b[33mBeatrice NSH Terminal\x1b[0m — CJK/UTF-8 ready.\r\n$ ");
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

  return (
    <View
      testID="right-sidebar"
      style={{
        width: 420,
        minWidth: 320,
        minHeight: 0,
        borderLeftWidth: 1,
        borderColor: tokens().borderDefault,
        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "e0"),
      }}
    >
      <View
        style={{
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderBottomWidth: 1,
          borderColor: tokens().borderSubtle,
          gap: 6,
        }}
      >
        <Tabs
          orientation="horizontal"
          accessibilityLabel={tr("rsb.title")}
          style={{ flexDirection: "row", gap: 4 }}
        >
          <Each of={RIGHT_TABS} key={(item) => item.id}>
            {(item) => (
              <Tab
                testID={`rsb-tab-${item().id}`}
                selected={rightSidebarTab() === item().id}
                onPress={() => rightSidebarTab.set(item().id)}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 6,
                  backgroundColor:
                    rightSidebarTab() === item().id ? tokens().accentSoft : tokens().surfaceCard,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: rightSidebarTab() === item().id ? "600" : "400",
                    color:
                      rightSidebarTab() === item().id ? tokens().textPrimary : tokens().textSecondary,
                  }}
                >
                  {tr(item().key)}
                </Text>
              </Tab>
            )}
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
          <View
            style={{
              flex: 1,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              overflow: "hidden",
            }}
          >
            <DiffView
              testID="right-sidebar-diff"
              oldValue={diffOldText()}
              newValue={diffNewText()}
              language="typescript"
              layout="unified"
              style={{ flex: 1 }}
            />
          </View>
        </If>

        <If when={rightSidebarTab() === "files"}>
          <View testID="right-sidebar-files" style={{ flex: 1, gap: 8 }}>
            <Each of={workspaceFiles()} key={(file) => file.path}>
              {(file) => (
                <Button
                  testID={`rsb-file-${file().name}`}
                  onPress={() => selectedFilePath.set(file().path)}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor:
                      selectedFilePath() === file().path ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor:
                      selectedFilePath() === file().path ? tokens().accentSoft : tokens().surfaceCard,
                    alignItems: "flex-start",
                  }}
                >
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {file().path}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                      {file().preview}
                    </Text>
                  </View>
                </Button>
              )}
            </Each>
          </View>
        </If>

        <If when={rightSidebarTab() === "webview"}>
          <View style={{ flex: 1, gap: 8 }}>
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
