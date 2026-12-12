import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import {
  AppMenu,
  AppMenuItem,
  AppMenuSeparator,
  AppPopover,
  beatriceTooltip,
  requestConfirm,
  showToast,
} from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeSession,
  activeWorkspace,
  archiveSoloSession,
  deleteSoloSession,
  dismissAllInterruptedCandidates,
  interruptedCandidates,
  leftSidebarCollapsed,
  renameSession,
  resumeInterruptedCandidate,
  rightSidebarOpen,
  rightSidebarTab,
  setSessionGoal,
  terminalPanelVisible,
  togglePinSession,
  toggleTerminalPanel,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { closeFindBar, findBarOpen, openFindBar } from "../../state/findInPageStore";
import { openLearnSkillModal } from "../../state/rightSidebarExtrasStore";
import { branchTreeModalOpen } from "../../state/soloInteractionStore";
import { RADIUS } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { AutomationsView } from "./AutomationsView";
import { BeatriceComposer } from "./BeatriceComposer";
import { FindInPageBar } from "./FindInPageBar";
import { MediaLightboxModal } from "./MediaLightboxModal";
import { NewChatHomeView } from "./NewChatHomeView";
import { PendingQueueBar } from "./PendingQueueBar";
import { PluginsSkillsView } from "./PluginsSkillsView";
import { SessionBranchTreeModal } from "./SessionBranchTreeModal";
import {
  AskUserQuestionWizardCard,
  PlanViewerAndActionCard,
  RewindPreviewModal,
  StickyTodoProgressBar,
} from "./SoloInteractiveCards";
import { SoloMessageStream } from "./SoloMessageStream";
import { TaskTagAssignPopover } from "./TaskTagComponents";
import { WorkdirBrowseView } from "./WorkdirBrowseView";

/** Solo workspace main area routing Chat, Automations, and Plugins/Skills with Session Goal & Rename header controls. */
export function SoloWorkspace() {
  const tokens = () => activeTheme().tokens;
  const hasMessages = () => activeMessages().length > 0;
  const editingTitle = signal(false);
  const titleDraft = signal("");
  const editingGoal = signal(false);
  const goalDraft = signal("");

  function startRename(): void {
    const cur = activeSession();
    if (!cur) return;
    titleDraft.set(cur.title);
    editingTitle.set(true);
  }

  function commitRename(): void {
    const cur = activeSession();
    if (cur && titleDraft().trim()) {
      renameSession(cur.id, titleDraft());
    }
    editingTitle.set(false);
  }

  function commitGoal(): void {
    const cur = activeSession();
    if (cur && goalDraft().trim()) {
      setSessionGoal(cur.id, goalDraft(), "active");
    }
    editingGoal.set(false);
  }

  async function handleMenuDeleteSession(): Promise<void> {
    const cur = activeSession();
    if (!cur) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.deleteSessionTitle"),
      description: `${cur.title} — ${tr("dialog.deleteSessionDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    deleteSoloSession(cur.id);
    showToast({ title: `${tr("toast.sessionDeleted")}: ${cur.title}`, tone: "info" });
  }

  return (
    <View testID="solo-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <View
        style={{
          height: 46,
          paddingHorizontal: 16,
          borderBottomWidth: soloView() !== "chat" || hasMessages() ? 1 : 0,
          borderColor: tokens().borderSubtle,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <If when={leftSidebarCollapsed()}>
            <Button
              testID="toggle-left-sidebar-btn"
              tooltip={beatriceTooltip(tr("tooltip.expandSidebar"), "Mod+B")}
              onPress={() => leftSidebarCollapsed.set(false)}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="panel-left" size={15} color={tokens().textSecondary} />
            </Button>
          </If>

          <If when={soloView() === "automations"}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("solo.nav.automations")}
            </Text>
          </If>

          <If when={soloView() === "plugins"}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("solo.nav.plugins")}
            </Text>
          </If>

          <If when={soloView() === "chat" && hasMessages()}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <If
                when={editingTitle()}
                else={
                  <Button
                    testID="solo-rename-btn"
                    onPress={startRename}
                    hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                    style={{
                      flexShrink: 1,
                      minWidth: 0,
                      paddingHorizontal: 6,
                      paddingVertical: 3,
                      borderRadius: 6,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      maxWidth: 280,
                    }}
                  >
                    <Text
                      style={{
                        flexShrink: 1,
                        minWidth: 0,
                        fontSize: 14,
                        fontWeight: "600",
                        color: tokens().textPrimary,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {activeSession()?.title ?? tr("app.mode.solo")}
                    </Text>
                    <Icon name="pencil" size={12} color={tokens().textTertiary} />
                  </Button>
                }
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, width: 240 }}>
                  <Input
                    testID="solo-rename-input"
                    value={titleDraft()}
                    onChange={({ value }) => titleDraft.set(value)}
                    onSubmit={commitRename}
                    style={{
                      flex: 1,
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().accentBg,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 14,
                      color: tokens().textPrimary,
                    }}
                  />
                  <Button
                    testID="solo-rename-save-btn"
                    onPress={commitRename}
                    style={{ padding: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
                  >
                    <Icon name="check" size={12} color={tokens().accentFg} />
                  </Button>
                </View>
              </If>

              <If when={activeWorkspace()}>
                {(ws) => (
                  <View
                    testID="solo-ws-uri-pill"
                    style={{
                      height: 22,
                      paddingHorizontal: 8,
                      borderRadius: 12,
                      backgroundColor: tokens().surfaceCard,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      flexDirection: "row",
                      alignItems: "center",
                      flexShrink: 1,
                      minWidth: 0,
                      maxWidth: 160,
                      gap: 5,
                    }}
                  >
                    <Icon
                      name={ws().kind === "ssh" ? "server" : "folder"}
                      size={11}
                      color={tokens().textTertiary}
                    />
                    <Text
                      style={{
                        flexShrink: 1,
                        minWidth: 0,
                        fontSize: 12,
                        color: tokens().textTertiary,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {ws().rootUri}
                    </Text>
                  </View>
                )}
              </If>

              <If when={activeSession()?.worktreeBranch}>
                {(br) => (
                  <View
                    testID="solo-session-wt-badge"
                    style={{
                      height: 22,
                      paddingHorizontal: 8,
                      borderRadius: 12,
                      backgroundColor: tokens().accentSoft,
                      flexDirection: "row",
                      alignItems: "center",
                      flexShrink: 0,
                      gap: 4,
                    }}
                  >
                    <Icon name="git-branch" size={11} color={tokens().info} />
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                      {br()}
                    </Text>
                  </View>
                )}
              </If>
            </View>
          </If>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <If when={soloView() === "chat"}>
            <If when={activeSession()}>
              {(cur) => <TaskTagAssignPopover sessionId={cur().id} />}
            </If>

            <Button
              testID="solo-find-btn"
              tooltip={beatriceTooltip(tr("tooltip.findInPage"))}
              onPress={() => (findBarOpen() ? closeFindBar() : openFindBar())}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: findBarOpen() ? tokens().accentBg : "transparent",
                backgroundColor: findBarOpen() ? tokens().sidebarItemActive : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon
                name="search"
                size={14}
                color={findBarOpen() ? tokens().accentBg : tokens().textSecondary}
              />
            </Button>

            <Button
              testID="solo-branch-tree-btn"
              tooltip={beatriceTooltip(tr("solo.branchTree.title"))}
              onPress={() => branchTreeModalOpen.set(true)}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="git-branch" size={14} color={tokens().textSecondary} />
            </Button>

            <Button
              testID="solo-workdir-browse-btn"
              tooltip={beatriceTooltip(tr("browse.title"))}
              onPress={() =>
                soloView.set(soloView() === "workdir-browse" ? "chat" : "workdir-browse")
              }
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: soloView() === "workdir-browse" ? tokens().accentBg : "transparent",
                backgroundColor:
                  soloView() === "workdir-browse" ? tokens().sidebarItemActive : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon
                name="folder-open"
                size={14}
                color={
                  soloView() === "workdir-browse" ? tokens().accentBg : tokens().textSecondary
                }
              />
            </Button>

            <AppPopover
              testID="solo-goal-popover"
              open={editingGoal()}
              placement="bottom"
              align="end"
              onOpenChange={({ open }) => {
                if (open) {
                  goalDraft.set(activeSession()?.goal?.objective ?? "");
                }
                editingGoal.set(open);
              }}
              trigger={
                <Button
                  testID="solo-goal-btn"
                  hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                  style={{
                    height: 28,
                    paddingHorizontal: 8,
                    borderRadius: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Icon
                    name="target"
                    size={14}
                    color={activeSession()?.goal ? tokens().accentBg : tokens().textSecondary}
                  />
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {tr("solo.goalAction")}
                  </Text>
                </Button>
              }
            >
              <View testID="solo-goal-editor" style={{ width: 290, gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon name="target" size={14} color={tokens().accentBg} />
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                    {tr("solo.goalAction")}
                  </Text>
                </View>
                <Input
                  testID="solo-goal-input"
                  value={goalDraft()}
                  placeholder={tr("solo.goalPlaceholder")}
                  onChange={({ value }) => goalDraft.set(value)}
                  onSubmit={commitGoal}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 13,
                    color: tokens().textPrimary,
                  }}
                />
                <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
                  <Button
                    testID="solo-goal-save-btn"
                    onPress={commitGoal}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                      {tr("solo.goalSave")}
                    </Text>
                  </Button>
                </View>
              </View>
            </AppPopover>

            <If when={activeSession()}>
              {(cur) => (
                <AppMenu
                  testID="solo-session-more-menu"
                  placement="bottom"
                  align="end"
                  trigger={
                    <Button
                      testID="solo-session-more-btn"
                      tooltip={beatriceTooltip(tr("tooltip.sessionActions"))}
                      hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="more-horizontal" size={15} color={tokens().textSecondary} />
                    </Button>
                  }
                >
                  <AppMenuItem
                    testID="solo-menu-rename"
                    icon="pencil"
                    label={tr("solo.menu.rename")}
                    onSelect={startRename}
                  />
                  <AppMenuItem
                    testID="solo-menu-pin"
                    icon="pin"
                    label={cur().pinned ? tr("solo.menu.unpin") : tr("solo.menu.pin")}
                    onSelect={() => togglePinSession(cur().id)}
                  />
                  <AppMenuItem
                    testID="solo-menu-archive"
                    icon={cur().archived ? "refresh-cw" : "archive"}
                    label={cur().archived ? tr("solo.menu.restore") : tr("solo.menu.archive")}
                    onSelect={() => {
                      const next = !cur().archived;
                      archiveSoloSession(cur().id, next);
                      showToast({
                        title: next ? tr("toast.sessionArchived") : tr("toast.sessionRestored"),
                        description: cur().title,
                        tone: "info",
                      });
                    }}
                  />
                  <AppMenuItem
                    testID="solo-menu-learn-skill"
                    icon="sparkles"
                    label={tr("solo.menu.learnSkill")}
                    onSelect={() => {
                      openLearnSkillModal(
                        cur().title,
                        cur().goal?.objective,
                        activeMessages().map((m) => ({ role: m.role, content: m.content })),
                      );
                    }}
                  />
                  <AppMenuSeparator />
                  <AppMenuItem
                    testID="solo-menu-delete"
                    icon="trash-2"
                    label={tr("solo.menu.delete")}
                    destructive
                    onSelect={() => {
                      void handleMenuDeleteSession();
                    }}
                  />
                </AppMenu>
              )}
            </If>

            <Button
              testID="solo-savepoints-btn"
              tooltip={beatriceTooltip(tr("tooltip.savepoints"))}
              onPress={() => {
                rightSidebarTab.set("savepoints");
                rightSidebarOpen.set(true);
              }}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="history" size={15} color={tokens().textSecondary} />
            </Button>
          </If>

          {/* Upstream TerminalToggleButton: icon-only SquareTerminal, selected background while the
              terminal is on screen; only in the session view (`rightSidebarAvailable`). */}
          <If when={soloView() === "chat"}>
            <Button
              testID="solo-terminal-toggle-btn"
              accessibilityLabel={terminalPanelVisible() ? tr("rsb.term.hidePanel") : tr("rsb.term.showPanel")}
              tooltip={beatriceTooltip(
                terminalPanelVisible() ? tr("rsb.term.hidePanel") : tr("rsb.term.showPanel"),
                "Ctrl+`",
              )}
              onPress={toggleTerminalPanel}
              hoverStyle={{ backgroundColor: themeColor("titlebar-button-hover", tokens().surfaceHover) }}
              style={{
                width: 28,
                height: 28,
                borderRadius: RADIUS.md,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: terminalPanelVisible() ? tokens().surface : "transparent",
              }}
            >
              <Icon
                name="square-terminal"
                size={16}
                color={
                  terminalPanelVisible()
                    ? tokens().textPrimary
                    : themeColor("titlebar-icon", tokens().textSecondary)
                }
              />
            </Button>
          </If>
          <Button
            testID="toggle-right-sidebar-btn"
            tooltip={beatriceTooltip(tr("tooltip.toggleRightSidebar"), "Mod+J")}
            onPress={() => rightSidebarOpen.set(!rightSidebarOpen())}
            hoverStyle={{ backgroundColor: tokens().surfaceHover }}
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="panel-right"
              size={15}
              color={rightSidebarOpen() ? tokens().textPrimary : tokens().textSecondary}
            />
          </Button>
        </View>
      </View>

      <If when={soloView() === "chat" ? activeSession()?.goal : null}>
        {(g) => (
          <View
            testID="solo-goal-banner"
            style={{
              paddingHorizontal: 16,
              paddingVertical: 7,
              borderBottomWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().accentSoft,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
              <Icon name="target" size={13} color={tokens().accentBg} />
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {g().objective}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Button
                testID="solo-goal-achieve-btn"
                onPress={() => {
                  const cur = activeSession();
                  if (cur) setSessionGoal(cur.id, g().objective, g().status === "achieved" ? "active" : "achieved");
                }}
                style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 12, color: g().status === "achieved" ? tokens().success : tokens().textSecondary }}>
                  {g().status === "achieved" ? tr("solo.goalAchieved") : tr("solo.goalMarkAchieved")}
                </Text>
              </Button>
              <Button
                onPress={() => {
                  const cur = activeSession();
                  if (cur) setSessionGoal(cur.id, null);
                }}
                style={{ padding: 3 }}
              >
                <Icon name="x" size={12} color={tokens().textTertiary} />
              </Button>
            </View>
          </View>
        )}
      </If>

      <If when={soloView() === "chat" && interruptedCandidates().length > 0}>
        <View
          testID="solo-interrupted-banner"
          style={{
            paddingHorizontal: 16,
            paddingVertical: 6,
            borderBottomWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="rotate-ccw" size={12} color={tokens().warning} />
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 12,
                color: tokens().textSecondary,
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {`${tr("solo.interruptedBanner")}: ${interruptedCandidates()[0]?.title ?? ""}`}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <Button
              testID={`solo-resume-btn-${interruptedCandidates()[0]?.sessionId ?? "first"}`}
              onPress={() => {
                const first = interruptedCandidates()[0];
                if (first) void resumeInterruptedCandidate(first.sessionId);
              }}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: tokens().accentBg,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                {tr("solo.resumeNow")}
              </Text>
            </Button>
            <Button
              testID="solo-resume-dismiss-btn"
              onPress={() => dismissAllInterruptedCandidates()}
              style={{ padding: 3 }}
            >
              <Icon name="x" size={12} color={tokens().textTertiary} />
            </Button>
          </View>
        </View>
      </If>

      <If when={soloView() === "automations"}>
        <AutomationsView />
      </If>

      <If when={soloView() === "plugins"}>
        <PluginsSkillsView />
      </If>

      <If when={soloView() === "workdir-browse"}>
        <WorkdirBrowseView />
      </If>

      <If when={soloView() === "chat"}>
        <If when={hasMessages()} else={<NewChatHomeView />}>
          <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
            <FindInPageBar />
            <SoloMessageStream />
            <View style={{ paddingHorizontal: 24, paddingTop: 6, paddingBottom: 18, gap: 8 }}>
              <AskUserQuestionWizardCard />
              <PlanViewerAndActionCard />
              <StickyTodoProgressBar />
              <PendingQueueBar />
              <BeatriceComposer variant="chat" />
            </View>
          </View>
        </If>
      </If>

      <SessionBranchTreeModal />
      <RewindPreviewModal />
      <MediaLightboxModal />
    </View>
  );
}
