import { Picker, Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover, beatriceTooltip, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSession,
  activeWorkspaceId,
  archiveSoloSession,
  collapsedWorkspaceIds,
  connectionMode,
  createSoloSession,
  createSoloSessionInWorkspace,
  createWorkspace,
  deleteSoloSession,
  deleteWorkspaceAction,
  importWorkspaceFromFilesAction,
  pinnedSessionsList,
  selectSoloSession,
  selectWorkspace,
  sessionsForWorkspace,
  sidebarSearchQuery,
  togglePinSession,
  toggleWorkspaceCollapsed,
  workspaces,
} from "../../state/appStore";
import { showArchivedSessions, soloView } from "../../state/m3Store";
import { sessionMatchesTagFilter } from "../../state/taskTagsStore";
import { activeTheme } from "../../theme/themeStore";
import type { SoloSessionItem } from "../../transport/types";
import { TaskTagDots, TaskTagFilterBar } from "./TaskTagComponents";

/** Beatrice Solo left sidebar matching SidebarTopNav + Pinned + collapsible Project tree. */
export function SoloSidebarContent() {
  const tokens = () => activeTheme().tokens;
  const newWsDraft = signal("");
  const importOpen = signal(false);
  const importWsDraft = signal("");
  const importBusy = signal(false);

  async function handleCreateWorkspace(): Promise<void> {
    const name = newWsDraft().trim();
    if (!name) return;
    newWsDraft.set("");
    await createWorkspace(name);
    showToast({ title: `${tr("toast.workspaceCreated")}: ${name}`, tone: "success" });
  }

  async function handlePickWorkspaceFiles(): Promise<void> {
    if (importBusy()) return;
    const picked = await Picker.pickFiles({ multiple: true }).catch(() => []);
    if (!picked.length) return;
    importBusy.set(true);
    try {
      const files: Array<{ name: string; bytes: Uint8Array; mimeType?: string }> = [];
      for (const item of picked) {
        if (!item.file || item.status === "tooLarge") continue;
        const buf = new Uint8Array(await item.file.arrayBuffer());
        files.push({ name: item.name, bytes: buf, mimeType: item.file.type || undefined });
      }
      if (!files.length) return;
      const firstBase = files[0].name.replace(/\.zip$/i, "");
      const desired = importWsDraft().trim() || firstBase || "imported-workspace";
      const res = await importWorkspaceFromFilesAction(desired, files);
      importWsDraft.set("");
      importOpen.set(false);
      showToast({
        id: "ws-imported",
        title: `${tr("toast.workspaceImported")}: ${res.workspace}`,
        tone: "success",
      });
    } catch (err) {
      showToast({
        id: "ws-imported",
        title: err instanceof Error ? err.message : String(err),
        tone: "error",
      });
    } finally {
      importBusy.set(false);
    }
  }

  async function handleDemoWorkspaceImport(): Promise<void> {
    if (importBusy()) return;
    importBusy.set(true);
    try {
      const desired = importWsDraft().trim() || "demo-archive-kit";
      const sample = new TextEncoder().encode("PK\x05\x06demo-kit");
      const res = await importWorkspaceFromFilesAction(desired, [
        { name: `${desired}.zip`, bytes: sample, mimeType: "application/zip" },
      ]);
      importWsDraft.set("");
      importOpen.set(false);
      showToast({
        id: "ws-imported",
        title: `${tr("toast.workspaceImported")}: ${res.workspace}`,
        tone: "success",
      });
    } finally {
      importBusy.set(false);
    }
  }

  async function handleConfirmDeleteSession(session: SoloSessionItem): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.deleteSessionTitle"),
      description: `${session.title} — ${tr("dialog.deleteSessionDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    deleteSoloSession(session.id);
    showToast({ title: `${tr("toast.sessionDeleted")}: ${session.title}`, tone: "info" });
  }

  async function handleConfirmDeleteWorkspace(wsId: string, wsName: string): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.deleteWorkspaceTitle"),
      description: `${wsName} — ${tr("dialog.deleteWorkspaceDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteWorkspaceAction(wsId);
      showToast({ title: `${tr("toast.workspaceDeleted")}: ${wsName}`, tone: "info" });
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  function renderSessionRow(sess: () => SoloSessionItem, indented: boolean) {
    const isSelected = () => soloView() === "chat" && activeSession()?.id === sess().id;
    const engineTag = () => (sess().engine === "codex" ? "CX" : "CC");
    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          height: 30,
          borderRadius: 15,
          paddingLeft: indented ? 6 : 6,
          paddingRight: 4,
          gap: 3,
          backgroundColor: isSelected() ? tokens().sidebarItemActive : "transparent",
          borderWidth: 1,
          borderColor: isSelected() ? tokens().borderDefault : "transparent",
        }}
      >
        <Button
          testID={indented ? `solo-session-${sess().id}` : `solo-pinned-${sess().id}`}
          onPress={() => selectSoloSession(sess().id)}
          hoverStyle={isSelected() ? undefined : { backgroundColor: tokens().sidebarItemHover }}
          style={{
            flex: 1,
            minWidth: 0,
            height: 28,
            paddingHorizontal: 6,
            borderRadius: 14,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 5,
          }}
        >
          <If when={Boolean(sess().worktreeBranch)}>
            <Icon name="git-branch" size={11} color={tokens().info} />
          </If>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 13,
              fontWeight: isSelected() ? "600" : "400",
              color: isSelected() ? tokens().sidebarItemActiveFg : tokens().textPrimary,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {sess().archived ? `[归档] ${sess().title}` : sess().title}
          </Text>
          <TaskTagDots sessionId={sess().id} />
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textTertiary }}>
            {engineTag()}
          </Text>
        </Button>

        <Button
          testID={indented ? `solo-pin-${sess().id}` : `solo-unpin-${sess().id}`}
          tooltip={beatriceTooltip(tr("tooltip.pinSession"))}
          onPress={() => togglePinSession(sess().id)}
          hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="pin"
            size={11}
            color={sess().pinned ? tokens().warning : tokens().textTertiary}
          />
        </Button>

        <If when={indented}>
          <Button
            testID={`solo-archive-${sess().id}`}
            tooltip={beatriceTooltip(tr("tooltip.archiveSession"))}
            onPress={() => {
              const nextArchived = !sess().archived;
              archiveSoloSession(sess().id, nextArchived);
              showToast({
                title: nextArchived ? tr("toast.sessionArchived") : tr("toast.sessionRestored"),
                description: sess().title,
                tone: "info",
              });
            }}
            hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
            style={{
              width: 20,
              height: 20,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name={sess().archived ? "refresh-cw" : "archive"}
              size={11}
              color={tokens().textTertiary}
            />
          </Button>
          <If when={Boolean(sess().archived)}>
            <Button
              testID={`solo-delete-${sess().id}`}
              tooltip={beatriceTooltip(tr("tooltip.deleteSession"))}
              onPress={() => {
                void handleConfirmDeleteSession(sess());
              }}
              hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="trash-2" size={11} color={tokens().destructive} />
            </Button>
          </If>
        </If>
      </View>
    );
  }

  return (
    <View testID="solo-left-sidebar" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <View style={{ paddingHorizontal: 12, gap: 3, paddingBottom: 8 }}>
        <Button
          testID="solo-new-session-btn"
          onPress={() => createSoloSession()}
          hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 16,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon name="circle-plus" size={15} color={tokens().textSecondary} />
            <Text style={{ fontSize: 14, fontWeight: "500", color: tokens().textPrimary }}>
              {tr("solo.newSession")}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 5,
              paddingVertical: 1,
              borderRadius: 4,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textTertiary }}>C</Text>
          </View>
        </Button>

        <View
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
          }}
        >
          <Icon name="search" size={14} color={tokens().textTertiary} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Input
              testID="solo-search-input"
              value={sidebarSearchQuery()}
              placeholder={tr("solo.searchPlaceholder")}
              onChange={({ value }) => sidebarSearchQuery.set(value)}
              style={{
                backgroundColor: "transparent",
                borderWidth: 0,
                paddingVertical: 2,
                fontSize: 13,
                color: tokens().textPrimary,
                placeholderColor: tokens().textTertiary,
                caretColor: tokens().accentBg,
              }}
            />
          </View>
        </View>

        <TaskTagFilterBar />

        <Button
          testID="solo-nav-automations"
          onPress={() => soloView.set("automations")}
          hoverStyle={
            soloView() === "automations" ? undefined : { backgroundColor: tokens().sidebarItemHover }
          }
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: soloView() === "automations" ? tokens().borderDefault : "transparent",
            backgroundColor:
              soloView() === "automations" ? tokens().sidebarItemActive : "transparent",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon
            name="timer"
            size={15}
            color={
              soloView() === "automations" ? tokens().sidebarItemActiveFg : tokens().textSecondary
            }
          />
          <Text
            style={{
              fontSize: 14,
              fontWeight: soloView() === "automations" ? "600" : "400",
              color:
                soloView() === "automations" ? tokens().sidebarItemActiveFg : tokens().textPrimary,
            }}
          >
            {tr("solo.nav.automations")}
          </Text>
        </Button>

        <Button
          testID="solo-nav-plugins"
          onPress={() => soloView.set("plugins")}
          hoverStyle={
            soloView() === "plugins" ? undefined : { backgroundColor: tokens().sidebarItemHover }
          }
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: soloView() === "plugins" ? tokens().borderDefault : "transparent",
            backgroundColor: soloView() === "plugins" ? tokens().sidebarItemActive : "transparent",
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon
            name="plug"
            size={15}
            color={soloView() === "plugins" ? tokens().sidebarItemActiveFg : tokens().textSecondary}
          />
          <Text
            style={{
              fontSize: 14,
              fontWeight: soloView() === "plugins" ? "600" : "400",
              color: soloView() === "plugins" ? tokens().sidebarItemActiveFg : tokens().textPrimary,
            }}
          >
            {tr("solo.nav.plugins")}
          </Text>
        </Button>
      </View>

      <Scroll
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: 12, paddingBottom: 10, gap: 12 }}
      >
        <If when={pinnedSessionsList().filter((s) => sessionMatchesTagFilter(s.id)).length > 0}>
          <View style={{ gap: 3 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textTertiary, paddingHorizontal: 8 }}>
              {tr("solo.pinned")}
            </Text>
            <Each
              of={pinnedSessionsList().filter((s) => sessionMatchesTagFilter(s.id))}
              key={(sess) => sess.id}
            >
              {(sess) => renderSessionRow(sess, false)}
            </Each>
          </View>
        </If>

        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textTertiary }}>
              {tr("solo.projects")}
            </Text>
            <Button
              testID="solo-toggle-archived-btn"
              onPress={() => showArchivedSessions.set(!showArchivedSessions())}
              hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
              style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}
            >
              <Text style={{ fontSize: 11, color: showArchivedSessions() ? tokens().accentBg : tokens().textTertiary }}>
                {showArchivedSessions() ? tr("solo.hideArchived") : tr("solo.showArchived")}
              </Text>
            </Button>
          </View>

          <Each of={workspaces()} key={(ws) => ws.id}>
            {(ws) => {
              const isCollapsed = () => Boolean(collapsedWorkspaceIds()[ws().id]);
              const isWsActive = () => activeWorkspaceId() === ws().id;
              const childSessions = () =>
                sessionsForWorkspace(ws().id).filter((s) => sessionMatchesTagFilter(s.id));
              return (
                <View style={{ gap: 2 }}>
                  <View
                    style={{
                      height: 30,
                      borderRadius: 8,
                      paddingHorizontal: 4,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 2,
                      backgroundColor: isWsActive() ? tokens().surfaceCard : "transparent",
                    }}
                  >
                    <Button
                      onPress={() => toggleWorkspaceCollapsed(ws().id)}
                      hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                      style={{
                        width: 20,
                        height: 24,
                        borderRadius: 6,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon
                        name={isCollapsed() ? "chevron-right" : "chevron-down"}
                        size={12}
                        color={tokens().textTertiary}
                      />
                    </Button>

                    <Button
                      testID={`solo-ws-${ws().id}`}
                      onPress={() => selectWorkspace(ws().id)}
                      hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        height: 26,
                        paddingHorizontal: 4,
                        borderRadius: 6,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Icon
                        name={ws().kind === "ssh" ? "server" : isCollapsed() ? "folder" : "folder-open"}
                        size={14}
                        color={isWsActive() ? tokens().textPrimary : tokens().textSecondary}
                      />
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 13,
                          fontWeight: isWsActive() ? "600" : "500",
                          color: isWsActive() ? tokens().textPrimary : tokens().textSecondary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {ws().name}
                      </Text>
                    </Button>

                    <Button
                      onPress={() => createSoloSessionInWorkspace(ws().id)}
                      hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 6,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="plus" size={13} color={tokens().textTertiary} />
                    </Button>

                    <If when={workspaces().length > 1}>
                      <Button
                        testID={`solo-ws-delete-${ws().id}`}
                        tooltip={beatriceTooltip(tr("tooltip.deleteWorkspace"))}
                        onPress={() => {
                          void handleConfirmDeleteWorkspace(ws().id, ws().name);
                        }}
                        hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 6,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon name="trash-2" size={11} color={tokens().textTertiary} />
                      </Button>
                    </If>
                  </View>

                  <If when={!isCollapsed() && childSessions().length > 0}>
                    <View style={{ paddingLeft: 12, gap: 2 }}>
                      <Each of={childSessions()} key={(sess) => sess.id}>
                        {(sess) => renderSessionRow(sess, true)}
                      </Each>
                    </View>
                  </If>
                </View>
              );
            }}
          </Each>

          <View style={{ flexDirection: "row", gap: 4, alignItems: "center", marginTop: 6 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                testID="solo-new-ws-input"
                value={newWsDraft()}
                placeholder={tr("solo.createWsPlaceholder")}
                onChange={({ value }) => newWsDraft.set(value)}
                onSubmit={() => {
                  void handleCreateWorkspace();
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
              testID="solo-new-ws-btn"
              onPress={() => {
                void handleCreateWorkspace();
              }}
              hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="plus" size={14} color={tokens().textPrimary} />
            </Button>

            <AppPopover
              testID="solo-import-ws-popover"
              open={importOpen()}
              onOpenChange={({ open: next }) => importOpen.set(next)}
              placement="top"
              align="start"
              popupStyle={{ width: 236, padding: 12 }}
              trigger={
                <Button
                  testID="solo-import-ws-btn"
                  tooltip={beatriceTooltip(tr("tooltip.importWorkspace"))}
                  hoverStyle={{ backgroundColor: tokens().sidebarItemHover }}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="folder-up" size={13} color={tokens().textSecondary} />
                </Button>
              }
            >
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                  {tr("importWs.title")}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                  {tr("importWs.desc")}
                </Text>
                <Input
                  testID="solo-import-ws-name"
                  value={importWsDraft()}
                  placeholder={tr("importWs.namePlaceholder")}
                  onChange={({ value }) => importWsDraft.set(value)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 12,
                    color: tokens().textPrimary,
                    placeholderColor: tokens().textTertiary,
                    caretColor: tokens().accentBg,
                  }}
                />
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Button
                    testID="solo-import-ws-pick-btn"
                    onPress={() => {
                      void handlePickWorkspaceFiles();
                    }}
                    disabled={importBusy()}
                    hoverStyle={{ opacity: 0.9 }}
                    style={{
                      flex: 1,
                      height: 28,
                      borderRadius: 6,
                      backgroundColor: tokens().accentBg,
                      alignItems: "center",
                      justifyContent: "center",
                      paddingHorizontal: 8,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                      {tr("importWs.pickBtn")}
                    </Text>
                  </Button>
                  <If when={connectionMode() === "demo"}>
                    <Button
                      testID="solo-import-ws-demo-btn"
                      onPress={() => {
                        void handleDemoWorkspaceImport();
                      }}
                      disabled={importBusy()}
                      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                      style={{
                        height: 28,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceCard,
                        alignItems: "center",
                        justifyContent: "center",
                        paddingHorizontal: 8,
                      }}
                    >
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                        {tr("importWs.demoBtn")}
                      </Text>
                    </Button>
                  </If>
                </View>
              </View>
            </AppPopover>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
