import { Scroll, Text, View, effect, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { Button, Terminal, type TerminalRef } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  hideTerminalPanel,
  moveTerminalDock,
} from "../../state/appStore";
import {
  activeTerminalTabByWorkspace,
  addWorkspaceTerminalTab,
  appendTabPtyBuffer,
  closeTabPty,
  closeWorkspaceTerminalTab,
  deleteTabRemotePty,
  ensureWorkspaceTerminalTab,
  getTabPtyBuffer,
  getTabRemotePty,
  registerTabWriter,
  restartWorkspaceTerminalTab,
  selectWorkspaceTerminalTab,
  setTabPtyBuffer,
  setTabRemotePty,
  terminalTabsByWorkspace,
  terminalWorkspaceKey,
  updateWorkspaceTerminalTab,
  writeToTabView,
} from "../../state/terminalDockStore";
import { FONT, RADIUS } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { openNodeTermSession } from "../../transport/nodeClient";

export type TerminalHost = "sidebar" | "bottom";

/** Right sidebar host (`dock === "sidebar"`). */
export function TerminalTab() {
  return <WorkspaceTerminalView host="sidebar" />;
}

/**
 * Workspace-scoped multi-tab terminal supporting demo PTY and real `/term` or `/ssh-term` WebSockets.
 *
 * Rendered by exactly one host at a time (right sidebar tab or bottom dock strip, upstream
 * `TerminalDockHost`): the PTY lives in `terminalDockStore`, so moving hosts replays the buffer
 * instead of reconnecting.
 */
export function WorkspaceTerminalView(props: { host: TerminalHost }) {
  const tokens = () => activeTheme().tokens;
  const termNode = signal<TerminalRef | null>(null);
  let lineBuffer = "";

  const wsKey = () => terminalWorkspaceKey(activeWorkspace()?.rootUri ?? "awb://default");
  const tabs = () => terminalTabsByWorkspace()[wsKey()] ?? [];
  const activeTabId = () => activeTerminalTabByWorkspace()[wsKey()] ?? tabs()[0]?.id ?? "";
  const activeTab = () => tabs().find((t) => t.id === activeTabId()) ?? tabs()[0] ?? null;
  const ptyStatusText = signal("");
  let lastRenderedSessionKey = "";

  effect(() => {
    const key = wsKey();
    if ((terminalTabsByWorkspace()[key]?.length ?? 0) === 0) {
      ensureWorkspaceTerminalTab(key);
    }
  });

  effect(() => {
    const mode = connectionMode();
    const creds = credentials();
    const ws = activeWorkspace();
    const term = termNode();
    const tab = activeTab();
    const key = wsKey();
    if (!term || !tab) return;
    const sessionKey = `${mode}|${creds?.nodeUrl ?? ""}|${ws?.rootUri ?? ""}|${key}|${tab.id}|${tab.restartNonce}`;
    if (sessionKey === lastRenderedSessionKey) return;
    lastRenderedSessionKey = sessionKey;

    const existing = getTabRemotePty(tab.id);
    if (existing && existing.sessionKey === sessionKey) {
      // Tab already has a live PTY; replay buffered output without killing the socket
      term.reset();
      const buffered = getTabPtyBuffer(tab.id);
      if (buffered) term.write(buffered);
      ptyStatusText.set(tab.statusMessage || tr("rsb.tab.terminal"));
      return;
    }

    if (existing) {
      closeTabPty(tab.id);
    }

    if (mode === "real" && creds && ws) {
      const targetEndpoint = ws.rootUri.startsWith("ssh://") ? "/ssh-term" : "/term";
      ptyStatusText.set(`Connecting ${targetEndpoint} (${ws.name})…`);
      term.reset();
      const currentTabId = tab.id;
      void openNodeTermSession(creds, {
        workdir: ws.rootUri,
        cols: 80,
        rows: 24,
        onReady: (pid) => {
          const msg = `Connected ${targetEndpoint} PID ${pid}`;
          if (activeTab()?.id === currentTabId) ptyStatusText.set(msg);
          updateWorkspaceTerminalTab(key, currentTabId, (t) => ({
            ...t,
            status: "ready",
            pid,
            statusMessage: msg,
          }));
        },
        onData: (chunk) => {
          appendTabPtyBuffer(currentTabId, chunk);
          // Route to whichever view shows this tab now (may be another host after a move/re-open).
          writeToTabView(currentTabId, chunk);
        },
        onExit: (code) => {
          deleteTabRemotePty(currentTabId);
          if (code === 0 && tabs().length > 1) {
            closeWorkspaceTerminalTab(key, currentTabId);
            return;
          }
          const msg = `Exited (${code})`;
          if (activeTab()?.id === currentTabId) ptyStatusText.set(msg);
          updateWorkspaceTerminalTab(key, currentTabId, (t) => ({
            ...t,
            status: "exited",
            exitCode: code,
            statusMessage: msg,
          }));
        },
        onError: (err) => {
          const msg = `Error: ${err.message}`;
          if (activeTab()?.id === currentTabId) ptyStatusText.set(msg);
          writeToTabView(currentTabId, `\r\n[term error] ${err.message}\r\n`);
        },
      }).then(
        (handle) => {
          // Only keep handle if tab still exists in workspace
          const stillExists = (terminalTabsByWorkspace()[key] ?? []).some((t) => t.id === currentTabId);
          if (!stillExists) {
            void handle.close().catch((err) => reportSilentError("features.right-sidebar.TerminalTab", err));
            return;
          }
          setTabRemotePty(currentTabId, sessionKey, handle);
        },
        (err) => {
          if (activeTab()?.id === currentTabId) {
            ptyStatusText.set(err instanceof Error ? err.message : String(err));
          }
        },
      );
      return;
    }

    const ordinal = Math.max(1, tabs().findIndex((t) => t.id === tab.id) + 1);
    ptyStatusText.set(`Local Demo PTY · Terminal ${ordinal} (${key})`);
    term.reset();
    const banner = `\x1b[33m${tr("app.title")} Terminal ${ordinal}\x1b[0m (${key}) — CJK/UTF-8 ready.\r\n$ `;
    const buffered = getTabPtyBuffer(tab.id);
    if (buffered) {
      term.write(buffered);
    } else {
      appendTabPtyBuffer(tab.id, banner);
      term.write(banner);
    }
  });

  // Live output target for the tab this view displays; re-registered on tab switch, removed on unmount.
  effect(() => {
    const term = termNode();
    const tab = activeTab();
    if (!term || !tab) return;
    return registerTabWriter(tab.id, (chunk) => term.write(chunk));
  });

  function handleTermData(data: string): void {
    const tab = activeTab();
    const live = tab ? getTabRemotePty(tab.id)?.handle : undefined;
    if (live) {
      void live.write(data).catch((err) => reportSilentError("features.right-sidebar.TerminalTab#2", err));
      return;
    }
    const term = termNode();
    if (!term || !tab) return;
    if (data === "\r" || data === "\n") {
      const cmd = lineBuffer.trim();
      lineBuffer = "";
      let out = "\r\n";
      if (cmd === "help") {
        out += "Commands: help, ls, uname, clear\r\n";
      } else if (cmd === "ls") {
        out += "nsh.json  App.tsx  ext/beatrice-native  src/  tools/\r\n";
      } else if (cmd === "uname") {
        out += `${tr("app.title")} NSH (GPUI + beatrice-native 0.1.0)\r\n`;
      } else if (cmd === "clear") {
        term.reset();
        setTabPtyBuffer(tab.id, "$ ");
        term.write("$ ");
        return;
      } else if (cmd.length > 0) {
        out += `echo: ${cmd}\r\n`;
      }
      out += "$ ";
      appendTabPtyBuffer(tab.id, out);
      term.write(out);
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
    appendTabPtyBuffer(tab.id, data);
    term.write(data);
  }

  const terminalSurface = (testID: string) => (
    <Terminal
      testID={testID}
      ref={(node) => {
        termNode.set(node);
      }}
      fontSize={FONT["13"]}
      onData={({ data }) => handleTermData(data)}
      onResize={({ cols, rows }) => {
        const tab = activeTab();
        const live = tab ? getTabRemotePty(tab.id)?.handle : undefined;
        if (live) {
          void live.resize(cols, rows).catch((err) => reportSilentError("features.right-sidebar.TerminalTab#3", err));
        }
      }}
      style={{ flex: 1 }}
    />
  );

  const closeTab = (tabId: string) => {
    closeTabPty(tabId);
    closeWorkspaceTerminalTab(wsKey(), tabId);
  };

  if (props.host === "bottom") {
    // Upstream TerminalDockHost: 32px tab row (chip pills, bottom aligned, border-b, px-2) with the
    // hide button pinned to its right end, then the terminal filling the rest of the strip.
    return (
      <View testID="terminal-dock-panel" style={{ flex: 1, minHeight: 0 }}>
        <View
          testID="terminal-dock-tabs"
          style={{
            height: 32,
            flexShrink: 0,
            paddingHorizontal: 8,
            borderBottomWidth: 1,
            borderColor: themeColor("border-default", tokens().borderSubtle),
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Scroll horizontal scrollbar={false} style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Each of={tabs()} key={(t) => t.id}>
                {(tab, idx) => {
                  const selected = () => activeTab()?.id === tab().id;
                  return (
                    <View
                      testID={`terminal-dock-tab-${idx()}`}
                      style={{
                        height: 24,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingLeft: 10,
                        paddingRight: tabs().length > 1 ? 4 : 10,
                        borderRadius: RADIUS.full,
                        backgroundColor: selected() ? tokens().surfaceHover : "transparent",
                      }}
                    >
                      <Button onPress={() => selectWorkspaceTerminalTab(wsKey(), tab().id)}>
                        <Text
                          style={{
                            fontSize: FONT.xs,
                            fontWeight: selected() ? "500" : "400",
                            color: selected() ? tokens().textPrimary : tokens().textSecondary,
                          }}
                        >
                          {`${tr("rsb.tab.terminal")} ${idx() + 1}`}
                        </Text>
                      </Button>
                      <If when={tabs().length > 1}>
                        <Button
                          testID={`terminal-dock-close-${idx()}`}
                          accessibilityLabel={tr("rsb.term.closeTab")}
                          onPress={() => closeTab(tab().id)}
                          hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                          style={{ width: 16, height: 16, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
                        >
                          <Icon name="x" size={10} color={tokens().textTertiary} />
                        </Button>
                      </If>
                    </View>
                  );
                }}
              </Each>
              <Button
                testID="terminal-dock-add-tab"
                accessibilityLabel={tr("rsb.term.new")}
                tooltip={beatriceTooltip(tr("rsb.term.new"))}
                onPress={() => addWorkspaceTerminalTab(wsKey())}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{ width: 24, height: 24, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="plus" size={13} color={tokens().textSecondary} />
              </Button>
            </View>
          </Scroll>

          <If when={activeTab()?.status === "exited" || activeTab()?.status === "error"}>
            <Button
              testID="terminal-dock-restart-btn"
              onPress={() => {
                const cur = activeTab();
                if (cur) restartWorkspaceTerminalTab(wsKey(), cur.id);
              }}
              style={{ height: 22, paddingHorizontal: 8, borderRadius: RADIUS.md, justifyContent: "center", backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: FONT["11"], fontWeight: "500", color: tokens().accentFg }}>
                {tr("rsb.term.restart")}
              </Text>
            </Button>
          </If>

          <Button
            testID="terminal-dock-move-sidebar"
            accessibilityLabel={tr("rsb.term.moveToSidebar")}
            tooltip={beatriceTooltip(tr("rsb.term.moveToSidebar"))}
            onPress={() => moveTerminalDock("sidebar")}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{ width: 24, height: 24, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="panel-right" size={13} color={themeColor("titlebar-icon", tokens().textSecondary)} />
          </Button>
          <Button
            testID="terminal-dock-hide-btn"
            accessibilityLabel={tr("rsb.term.hidePanel")}
            tooltip={beatriceTooltip(tr("rsb.term.hidePanel"))}
            onPress={hideTerminalPanel}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{ width: 24, height: 24, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="x" size={13} color={themeColor("titlebar-icon", tokens().textSecondary)} />
          </Button>
        </View>

        <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 8, paddingTop: 4 }}>
          {terminalSurface("bottom-dock-terminal")}
        </View>
      </View>
    );
  }

  return (
    <View testID="rsb-terminal-dock" style={{ flex: 1, minHeight: 0, gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Scroll horizontal scrollbar={false} style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Each of={tabs()} key={(t) => t.id}>
              {(tab, idx) => {
                const selected = () => activeTab()?.id === tab().id;
                return (
                  <View
                    testID={`rsb-term-tab-${idx()}`}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 7,
                      paddingVertical: 3,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: selected() ? tokens().accentBg : tokens().borderSubtle,
                      backgroundColor: selected() ? tokens().accentSoft : tokens().surfaceCard,
                    }}
                  >
                    <Button onPress={() => selectWorkspaceTerminalTab(wsKey(), tab().id)}>
                      <Text style={{ fontSize: 11, fontWeight: selected() ? "700" : "500", color: tokens().textPrimary }}>
                        {`${tr("rsb.tab.terminal")} ${idx() + 1}`}
                      </Text>
                    </Button>
                    <If when={tabs().length > 1}>
                      <Button
                        testID={`rsb-term-close-${idx()}`}
                        onPress={() => closeTab(tab().id)}
                        style={{ padding: 1 }}
                      >
                        <Icon name="x" size={10} color={tokens().textTertiary} />
                      </Button>
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>
        </Scroll>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <Button
            testID="rsb-term-add-tab"
            onPress={() => addWorkspaceTerminalTab(wsKey())}
            style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
          >
            <Icon name="plus" size={11} color={tokens().textPrimary} />
          </Button>
          <Button
            testID="rsb-term-dock-toggle"
            tooltip={beatriceTooltip(tr("rsb.term.moveToBottom"))}
            onPress={() => moveTerminalDock("bottom")}
            style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
          >
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {tr("rsb.term.dockBottom")}
            </Text>
          </Button>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: 12,
            fontWeight: "600",
            color: tokens().textSecondary,
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {ptyStatusText() || activeTab()?.statusMessage || tr("rsb.termHint")}
        </Text>
        <If when={activeTab()?.status === "exited" || activeTab()?.status === "error"}>
          <Button
            testID="rsb-term-restart-btn"
            onPress={() => {
              const cur = activeTab();
              if (cur) restartWorkspaceTerminalTab(wsKey(), cur.id);
            }}
            style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
              {tr("rsb.term.restart")}
            </Text>
          </Button>
        </If>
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
        {terminalSurface("right-sidebar-terminal")}
      </View>
    </View>
  );
}
