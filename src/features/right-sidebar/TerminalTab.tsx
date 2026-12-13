import { Scroll, Text, View, effect, signal } from "nsh";
import { reportSilentError } from "../../state/diagnosticsStore";
import { Button, Terminal, type TerminalRef } from "nsh/base";
import { Menu, type MenuItem } from "nsh/desktop";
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
  type WorkspaceTerminalTab,
} from "../../state/terminalDockStore";
import { FONT, RADIUS } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { openNodeTermSession } from "../../transport/nodeClient";
import {
  terminalFontFamily,
  terminalFontSize,
} from "../settings/settingsAppearanceSoloModel";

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
      fontSize={terminalFontSize()}
      fontFamily={terminalFontFamily() || undefined}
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

  /**
   * Upstream `WorkspaceTerminalTabs.tsx:128-259` right-click menu:
   * lists ONLY the opposite dock target (never both with one greyed out), optional Restart
   * when exited/errored, and Close this terminal.
   */
  const openTermTabContextMenu = (tab: WorkspaceTerminalTab, at: { x: number; y: number }) => {
    const spec = buildTerminalTabContextMenuSpec(props.host, tab, tabs().length);
    const items: MenuItem[] = [];
    items.push({
      label: tr(spec.moveDockLabelKey),
      onSelect: () => moveTerminalDock(spec.otherDock),
    });
    if (spec.canRestart) {
      items.push({
        label: tr("rightSidebar.terminal.restartTab"),
        onSelect: () => restartWorkspaceTerminalTab(wsKey(), tab.id),
      });
    }
    items.push({
      label: tr("rightSidebar.terminal.closeTab"),
      disabled: !spec.canClose,
      onSelect: () => closeTab(tab.id),
    });
    void Menu.popup(items, at).catch((err) => reportSilentError("features.right-sidebar.TerminalTab.contextMenu", err));
  };

  const renderExitedBadge = (tab: () => WorkspaceTerminalTab, testId: () => string) => {
    const badgeLabel = () => formatTerminalExitedBadge(tab());
    return (
      <If when={badgeLabel() !== null}>
        <View
          testID={testId()}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 3,
            flexShrink: 0,
            paddingHorizontal: 4,
            borderRadius: RADIUS.sm,
          }}
        >
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: RADIUS.full,
              backgroundColor: themeColor("warning-accent", tokens().warning),
            }}
          />
          <Text
            style={{
              fontSize: FONT["10"],
              lineHeight: 16,
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {badgeLabel() ?? ""}
          </Text>
        </View>
      </If>
    );
  };

  return (
    <If
      when={props.host === "bottom"}
      else={
        <View testID="rsb-terminal-dock" style={{ flex: 1, minHeight: 0, gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <Scroll horizontal scrollbar={false} style={{ flex: 1, minWidth: 0 }}>
              <View testID="workspace-terminal-tabs" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Each of={tabs()} key={(t) => t.id}>
                  {(tab, idx) => {
                    const selected = () => activeTab()?.id === tab().id;
                    return (
                      <View
                        testID={`rsb-term-tab-${idx()}`}
                        onContextMenu={(e) => openTermTabContextMenu(tab(), e.pagePosition)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          paddingHorizontal: 7,
                          paddingVertical: 3,
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: selected()
                            ? themeColor("focus-ring", tokens().accentBg)
                            : themeColor("border-default", tokens().borderSubtle),
                          backgroundColor: selected()
                            ? themeColor("surface-chip", tokens().accentSoft)
                            : themeColor("surface-elevated", tokens().surfaceCard),
                        }}
                      >
                        <Button
                          onPress={() => selectWorkspaceTerminalTab(wsKey(), tab().id)}
                          style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                        >
                          <Icon
                            name="terminal"
                            size={12}
                            color={
                              selected()
                                ? themeColor("text-primary", tokens().textPrimary)
                                : themeColor("text-secondary", tokens().textSecondary)
                            }
                          />
                          <Text
                            style={{
                              fontSize: FONT["11"],
                              fontWeight: selected() ? "700" : "500",
                              color: themeColor("text-primary", tokens().textPrimary),
                            }}
                          >
                            {`${tr("rsb.tab.terminal")} ${idx() + 1}`}
                          </Text>
                        </Button>
                        {renderExitedBadge(tab, () => `rsb-terminal-exited-badge-${idx()}`)}
                        <If when={tabs().length > 1}>
                          <Button
                            testID={`rsb-term-close-${idx()}`}
                            accessibilityLabel={tr("rightSidebar.terminal.closeTab")}
                            onPress={() => closeTab(tab().id)}
                            style={{ padding: 1 }}
                          >
                            <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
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
                accessibilityLabel={tr("rsb.term.new")}
                tooltip={beatriceTooltip(tr("rsb.term.new"))}
                onPress={() => addWorkspaceTerminalTab(wsKey())}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 3,
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                }}
              >
                <Icon name="plus" size={11} color={themeColor("text-primary", tokens().textPrimary)} />
              </Button>
              <Button
                testID="rsb-term-dock-toggle"
                accessibilityLabel={tr("rightSidebar.terminal.moveToBottom")}
                tooltip={beatriceTooltip(tr("rightSidebar.terminal.moveToBottom"))}
                onPress={() => moveTerminalDock("bottom")}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 3,
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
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
                fontSize: FONT.xs,
                fontWeight: "600",
                color: themeColor("text-secondary", tokens().textSecondary),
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
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                }}
              >
                <Text style={{ fontSize: FONT["11"], fontWeight: "600", color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("rsb.term.restart")}
                </Text>
              </Button>
            </If>
          </View>

          <View
            style={{
              flex: 1,
              minHeight: 0,
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderSubtle),
              overflow: "hidden",
            }}
          >
            {terminalSurface("right-sidebar-terminal")}
          </View>
        </View>
      }
    >
      {/* Upstream TerminalDockHost + WorkspaceTerminalTabs: 32px tab row (chip pills, border-b, px-2) */}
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
            <View testID="workspace-terminal-tabs" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Each of={tabs()} key={(t) => t.id}>
                {(tab, idx) => {
                  const selected = () => activeTab()?.id === tab().id;
                  return (
                    <View
                      testID={`terminal-dock-tab-${idx()}`}
                      onContextMenu={(e) => openTermTabContextMenu(tab(), e.pagePosition)}
                      style={{
                        height: 24,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingLeft: 10,
                        paddingRight: tabs().length > 1 ? 4 : 10,
                        borderRadius: RADIUS.full,
                        backgroundColor: selected()
                          ? themeColor("surface-hover", tokens().surfaceHover)
                          : "transparent",
                      }}
                    >
                      <Button
                        onPress={() => selectWorkspaceTerminalTab(wsKey(), tab().id)}
                        style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                      >
                        <Icon
                          name="terminal"
                          size={13}
                          color={
                            selected()
                              ? themeColor("text-primary", tokens().textPrimary)
                              : themeColor("text-secondary", tokens().textSecondary)
                          }
                        />
                        <Text
                          style={{
                            fontSize: FONT.xs,
                            fontWeight: selected() ? "500" : "400",
                            color: selected()
                              ? themeColor("text-primary", tokens().textPrimary)
                              : themeColor("text-secondary", tokens().textSecondary),
                          }}
                        >
                          {`${tr("rsb.tab.terminal")} ${idx() + 1}`}
                        </Text>
                      </Button>
                      {renderExitedBadge(tab, () => `terminal-exited-badge-${idx()}`)}
                      <If when={tabs().length > 1}>
                        <Button
                          testID={`terminal-dock-close-${idx()}`}
                          accessibilityLabel={tr("rightSidebar.terminal.closeTab")}
                          onPress={() => closeTab(tab().id)}
                          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: RADIUS.full,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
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
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{ width: 24, height: 24, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="plus" size={13} color={themeColor("titlebar-icon", tokens().textSecondary)} />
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
              style={{
                height: 22,
                paddingHorizontal: 8,
                borderRadius: RADIUS.md,
                justifyContent: "center",
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
              }}
            >
              <Text style={{ fontSize: FONT["11"], fontWeight: "500", color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("rsb.term.restart")}
              </Text>
            </Button>
          </If>

          <Button
            testID="terminal-dock-move-sidebar"
            accessibilityLabel={tr("rightSidebar.terminal.moveToSidebar")}
            tooltip={beatriceTooltip(tr("rightSidebar.terminal.moveToSidebar"))}
            onPress={() => moveTerminalDock("sidebar")}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ width: 24, height: 24, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="panel-right" size={13} color={themeColor("titlebar-icon", tokens().textSecondary)} />
          </Button>
          <Button
            testID="terminal-dock-hide-btn"
            accessibilityLabel={tr("rsb.term.hidePanel")}
            tooltip={beatriceTooltip(tr("rsb.term.hidePanel"))}
            onPress={hideTerminalPanel}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ width: 24, height: 24, borderRadius: RADIUS.full, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="x" size={13} color={themeColor("titlebar-icon", tokens().textSecondary)} />
          </Button>
        </View>

        <View style={{ flex: 1, minHeight: 0, paddingHorizontal: 8, paddingTop: 4 }}>
          {terminalSurface("bottom-dock-terminal")}
        </View>
      </View>
    </If>
  );
}

/** Pure helper computing opposite-dock / restart / close spec for `WorkspaceTerminalTabs` context menu. */
export function buildTerminalTabContextMenuSpec(
  host: TerminalHost,
  tab: Pick<WorkspaceTerminalTab, "status">,
  totalTabs: number,
): {
  otherDock: TerminalHost;
  moveDockLabelKey: "rightSidebar.terminal.moveToSidebar" | "rightSidebar.terminal.moveToBottom";
  canRestart: boolean;
  canClose: boolean;
} {
  const otherDock: TerminalHost = host === "bottom" ? "sidebar" : "bottom";
  return {
    otherDock,
    moveDockLabelKey:
      otherDock === "bottom"
        ? "rightSidebar.terminal.moveToBottom"
        : "rightSidebar.terminal.moveToSidebar",
    canRestart: tab.status === "exited" || tab.status === "error",
    canClose: totalTabs > 1,
  };
}

/** Upstream `WorkspaceTerminalTabs.tsx:277-293` `ExitedBadge` text formatter. */
export function formatTerminalExitedBadge(
  tab: Pick<WorkspaceTerminalTab, "status" | "exitCode" | "exitReason">,
): string | null {
  if (tab.status !== "exited" && tab.status !== "error") return null;
  if (tab.exitReason === "capacity") {
    return tr("rightSidebar.terminal.exitedBadgeCapacity");
  }
  const code = typeof tab.exitCode === "number" ? tab.exitCode : 1;
  return tr("rightSidebar.terminal.exitedBadge").replace("{code}", String(code));
}
