import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import {
  AppMenu,
  AppMenuItem,
  AppMenuSeparator,
  beatriceTooltip,
  requestConfirm,
  showToast,
} from "../../components/ui";
import { ContentHeader } from "../../components/layout/ContentHeader";
import { FadeSwitcher } from "../../components/layout/FadeSwitcher";
import { ShellBanners } from "../../components/layout/ShellBanners";
import { rightSidebarDetached } from "../../components/layout/sidebarWindowModel";
import { WINDOW_NO_DRAG_DESKTOP } from "../../components/layout/windowDrag";
import { EditGoalDialog, GoalIndicator } from "../../components/new-chat/GoalIndicator";
import { NewGoalDialog } from "../../components/new-chat/NewGoalDialog";
import { AddRemoteProjectModalHost } from "./AddRemoteProjectModalHost";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeModelsForSession,
  activeSession,
  activeWorkspace,
  archiveSoloSession,
  cancelAwbQuotaAutoResume,
  composerDraft,
  connectionMode,
  continueAfterTailError,
  credentialSwitchWaitBySession,
  credentials,
  deleteSoloSession,
  diagnoseSessionError,
  dismissAllInterruptedCandidates,
  dismissLiveSessionError,
  dismissTailErrorMessage,
  ensureRightSidebarVisible,
  interruptedCandidates,
  isStreaming,
  leftSidebarCollapsed,
  leftSidebarRail,
  leftSidebarWidth,
  liveErrorBySession,
  pauseSessionGoal,
  refreshCurrentCredentials,
  refreshReviewEvidence,
  renameSession,
  resumeInterruptedCandidate,
  resumeSessionGoal,
  retryLastFailedTurn,
  rightSidebarOpen,
  rightSidebarTab,
  sessions,
  setCredentialSwitchWait,
  setSessionGoal,
  settingsOpen,
  settingsTab,
  togglePinSession,
  updateSessionGoal,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { closeFindBar, findBarOpen, openFindBar } from "../../state/findInPageStore";
import { openLearnSkillModal } from "../../state/rightSidebarExtrasStore";
import {
  branchTreeModalOpen,
  closeEditGoalDialog,
  closeNewGoalDialog,
  editGoalDialogModal,
  newGoalDialogModal,
  openEditGoalDialog,
  openNewGoalDialog,
  pendingAskBySession,
  pendingPlanBySession,
  queuedMessagesBySession,
  removeQueuedMessage,
} from "../../state/soloInteractionStore";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { ErrorBanner } from "../../components/chat/ErrorBanner";
import { ds8CompactButtonAppearance } from "../../components/chat/ErrorNotice";
import {
  ContextUsageNoticeBanner,
  CredentialSwitchWaitBanner,
  ErrorTailErrorBanner,
  InterruptedTurnBanner,
  WorktreeRestoreBanner,
} from "../../components/chat/ChatBanners";
import {
  APP_EXIT_INTERRUPTED_REASON,
  computeSessionContextUsagePct,
  resolvePromotedTailErrorMessage,
} from "../../components/chat/chatErrorsModel";
import { AutomationsView } from "./AutomationsView";
import { BeatriceComposer } from "./BeatriceComposer";
import { FindInPageBar } from "./FindInPageBar";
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
  const chatAreaTopY = signal(46);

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

  const hasHeader = () =>
    soloView() === "automations" ||
    soloView() === "plugins" ||
    (soloView() === "chat" && hasMessages());

  return (
    <View testID="solo-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <ContentHeader
        testID="solo-content-header"
        sidebarVisible={!leftSidebarCollapsed() && !leftSidebarRail()}
        showCollapsedActions={leftSidebarCollapsed() || leftSidebarRail()}
        isSidebarRail={leftSidebarRail() && !leftSidebarCollapsed()}
        sidebarWidth={leftSidebarWidth()}
        hasHeaderContent={hasHeader()}
        rightSidebarAvailable={soloView() === "chat"}
        reserveRightChrome={!(rightSidebarOpen() && !rightSidebarDetached() && soloView() === "chat")}
        topRightToggleCount={soloView() === "chat" ? 2 : 0}
        showBorder={hasHeader()}
      >
        <View
          desktop={WINDOW_NO_DRAG_DESKTOP}
          style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 8 }}
        >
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

        <View
          desktop={WINDOW_NO_DRAG_DESKTOP}
          style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}
        >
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

            <Button
              testID="solo-goal-btn"
              tooltip={beatriceTooltip(
                activeSession()?.goal ? tr("goal.editGoal.trigger") : tr("goal.newGoalMenuItem"),
              )}
              onPress={() => {
                const cur = activeSession();
                if (!cur) return;
                if (cur.goal) {
                  openEditGoalDialog(cur.id);
                } else {
                  openNewGoalDialog({ sessionId: cur.id, initialObjective: composerDraft() });
                }
              }}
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
                ensureRightSidebarVisible("savepoints");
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
        </View>
      </ContentHeader>

      <ShellBanners />

      <If when={soloView() === "chat" && interruptedCandidates().length > 0}>
        <View
          testID="solo-interrupted-banner"
          style={{
            paddingHorizontal: SPACE["4"],
            paddingVertical: SPACE["2"],
            borderBottomWidth: 1,
            borderColor: themeColor("border-default", tokens().borderSubtle),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["2"],
          }}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
            <Icon name="circle-pause" size={16} color={themeColor("error-fg", tokens().warning)} />
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT["13"],
                color: themeColor("text-primary", tokens().textSecondary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {`${tr("solo.interruptedBanner")}: ${interruptedCandidates()[0]?.title ?? ""}`}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexShrink: 0 }}>
            <Button
              testID={`solo-resume-btn-${interruptedCandidates()[0]?.sessionId ?? "first"}`}
              tooltip={beatriceTooltip(tr("chat.interruptedBanner.continueTitle"))}
              onPress={() => {
                const first = interruptedCandidates()[0];
                if (first) void resumeInterruptedCandidate(first.sessionId);
              }}
              hoverStyle={ds8CompactButtonAppearance("primary").hoverStyle}
              activeStyle={ds8CompactButtonAppearance("primary").activeStyle}
              style={ds8CompactButtonAppearance("primary").style}
            >
              <Icon name="play" size={12} color={ds8CompactButtonAppearance("primary").fg} />
              <Text style={ds8CompactButtonAppearance("primary").textStyle}>
                {tr("solo.resumeNow")}
              </Text>
            </Button>
            <Button
              testID="solo-resume-dismiss-btn"
              tooltip={beatriceTooltip(tr("chat.interruptedBanner.dismissTitle"))}
              onPress={() => dismissAllInterruptedCandidates()}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              activeStyle={ds8CompactButtonAppearance("quiet").activeStyle}
              style={{
                width: SPACE["7"],
                height: SPACE["7"],
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="x" size={14} color={themeColor("text-secondary", tokens().textTertiary)} />
            </Button>
          </View>
        </View>
      </If>

      <FadeSwitcher testID="solo-route-fade-switcher" routeKey={soloView()}>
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
          <View
            onLayout={({ bounds }) => {
              if (Math.round(bounds.origin.y) !== Math.round(chatAreaTopY())) {
                chatAreaTopY.set(bounds.origin.y);
              }
            }}
            style={{ flex: 1, minHeight: 0, minWidth: 0 }}
          >
            <FindInPageBar />
            <SoloMessageStream pageOffsetY={chatAreaTopY} />
            <View style={{ paddingHorizontal: SPACE["6"], paddingTop: SPACE["1.5"], paddingBottom: 18, gap: SPACE["2"] }}>
              <View style={{ width: "100%", maxWidth: 880, alignSelf: "center", gap: SPACE["2"] }}>
                {/* 1. CredentialSwitchWaitBanner (mutually exclusive with live error) */}
                <If
                  when={(() => {
                    const sid = activeSession()?.id;
                    if (!sid || liveErrorBySession()[sid]) return null;
                    return credentialSwitchWaitBySession()[sid] ?? null;
                  })()}
                >
                  {(wait) => (
                    <CredentialSwitchWaitBanner
                      blockedBySessionIds={() => wait().blockedBySessionIds}
                      allSessions={sessions}
                      onCancel={() => {
                        const sid = activeSession()?.id;
                        if (!sid) return;
                        const targetId = wait().clientId ?? queuedMessagesBySession()[sid]?.[0]?.id;
                        if (targetId) removeQueuedMessage(sid, targetId);
                        setCredentialSwitchWait(sid, null);
                      }}
                    />
                  )}
                </If>

                {/* 2. Promoted trailing error row (InterruptedTurnBanner or ErrorTailErrorBanner) */}
                <If
                  when={(() => {
                    const sid = activeSession()?.id;
                    if (!sid) return null;
                    return resolvePromotedTailErrorMessage({
                      messages: activeMessages(),
                      hasLiveError: Boolean(liveErrorBySession()[sid]),
                      hasCredentialSwitchWait: Boolean(credentialSwitchWaitBySession()[sid]),
                      isStreaming: isStreaming(),
                    });
                  })()}
                >
                  {(tailMsg) => (
                    <If
                      when={tailMsg().errorRecord?.reason === APP_EXIT_INTERRUPTED_REASON}
                      else={
                        <ErrorTailErrorBanner
                          errorText={tailMsg().errorRecord?.rawMessage ?? ""}
                          errorReason={tailMsg().errorRecord?.reason}
                          engine={activeSession()?.engine}
                          modelId={activeSession()?.model}
                          awbQuotaResumeAt={tailMsg().errorRecord?.quotaResumeAt}
                          onContinue={() => {
                            const sid = activeSession()?.id;
                            if (sid) return continueAfterTailError(sid, tailMsg().id);
                          }}
                          onDismiss={() => {
                            const sid = activeSession()?.id;
                            if (sid) dismissTailErrorMessage(sid, tailMsg().id);
                          }}
                          onSilentStopContinue={() => {
                            const sid = activeSession()?.id;
                            if (sid) void continueAfterTailError(sid, tailMsg().id);
                          }}
                          onAwbQuotaContinueNow={() => {
                            const sid = activeSession()?.id;
                            if (!sid) return;
                            cancelAwbQuotaAutoResume(sid, tailMsg().id);
                            void continueAfterTailError(sid, tailMsg().id);
                          }}
                          onAwbQuotaCancelAutoResume={() => {
                            const sid = activeSession()?.id;
                            if (sid) cancelAwbQuotaAutoResume(sid, tailMsg().id);
                          }}
                          onOpenAutoReviewModelSettings={() => {
                            settingsTab.set("providers");
                            settingsOpen.set(true);
                          }}
                          onDiagnose={(src) => {
                            const sid = activeSession()?.id;
                            if (sid) diagnoseSessionError(sid, src);
                          }}
                        />
                      }
                    >
                      <InterruptedTurnBanner
                        onContinue={() => {
                          const sid = activeSession()?.id;
                          if (sid) return continueAfterTailError(sid, tailMsg().id);
                        }}
                        onDismiss={() => {
                          const sid = activeSession()?.id;
                          if (sid) dismissTailErrorMessage(sid, tailMsg().id);
                        }}
                      />
                    </If>
                  )}
                </If>

                {/* 3. Live ErrorBanner */}
                <If
                  when={(() => {
                    const sid = activeSession()?.id;
                    return sid ? liveErrorBySession()[sid] ?? null : null;
                  })()}
                >
                  {(liveErr) => (
                    <ErrorBanner
                      error={liveErr().message}
                      errorReason={liveErr().reason}
                      retryText={liveErr().retryText}
                      queuedSendRecovery={liveErr().queuedSendRecovery}
                      isRecoverable={liveErr().recoverable}
                      engine={activeSession()?.engine}
                      modelId={activeSession()?.model}
                      awbQuotaResumeAt={liveErr().awbQuotaResumeAt}
                      onRetry={() => {
                        const sid = activeSession()?.id;
                        if (sid) return retryLastFailedTurn(sid);
                      }}
                      onContinueAfterError={() => {
                        const sid = activeSession()?.id;
                        if (sid) return continueAfterTailError(sid);
                      }}
                      onSilentStopContinue={() => {
                        const sid = activeSession()?.id;
                        if (sid) void continueAfterTailError(sid);
                      }}
                      onAwbQuotaContinueNow={() => {
                        const sid = activeSession()?.id;
                        if (!sid) return;
                        cancelAwbQuotaAutoResume(sid);
                        void continueAfterTailError(sid);
                      }}
                      onAwbQuotaCancelAutoResume={() => {
                        const sid = activeSession()?.id;
                        if (sid) cancelAwbQuotaAutoResume(sid);
                      }}
                      onOpenAutoReviewModelSettings={() => {
                        settingsTab.set("providers");
                        settingsOpen.set(true);
                      }}
                      onDiagnose={(src) => {
                        const sid = activeSession()?.id;
                        if (sid) diagnoseSessionError(sid, src);
                      }}
                      onCancel={() => {
                        const sid = activeSession()?.id;
                        if (sid) dismissLiveSessionError(sid);
                      }}
                    />
                  )}
                </If>

                {/* 4. WorktreeRestoreBanner (idle only; strictly gated off on ssh://) */}
                <If when={Boolean(activeSession() && !isStreaming())}>
                  <WorktreeRestoreBanner
                    session={() => activeSession() ?? null}
                    workdir={() => activeWorkspace()?.rootUri ?? ""}
                    connectionMode={connectionMode}
                    credentials={credentials}
                    refreshToken={refreshCurrentCredentials}
                    onRestored={() => refreshReviewEvidence()}
                  />
                </If>

                {/* 5. ContextUsageNoticeBanner (self-gating at > 60%, persisted per session) */}
                <ContextUsageNoticeBanner
                  sessionId={() => activeSession()?.id}
                  percentage={() => {
                    const sess = activeSession();
                    if (!sess) return 0;
                    const catalogModels = activeModelsForSession();
                    const found = catalogModels.find(
                      (m) => m.id === sess.model || m.id.endsWith(`/${sess.model}`),
                    ) as { contextWindow?: number } | undefined;
                    return computeSessionContextUsagePct(
                      activeMessages(),
                      sess.model,
                      found?.contextWindow ?? null,
                    );
                  }}
                />
              </View>

              <AskUserQuestionWizardCard />
              <PlanViewerAndActionCard />
              <StickyTodoProgressBar />
              <GoalIndicator
                sessionId={() => activeSession()?.id ?? ""}
                goal={() => activeSession()?.goal}
                onEdit={() => {
                  const sid = activeSession()?.id;
                  if (sid) openEditGoalDialog(sid);
                }}
                onPause={() => {
                  const sid = activeSession()?.id;
                  if (sid) pauseSessionGoal(sid);
                }}
                onResume={() => {
                  const sid = activeSession()?.id;
                  if (sid) resumeSessionGoal(sid);
                }}
                onClear={() => {
                  const sid = activeSession()?.id;
                  if (sid) setSessionGoal(sid, null);
                }}
              />
              {/* Upstream CCAgentSessionView.tsx:4750-4810: interaction cards mutually replace queue & composer */}
              <If
                when={(() => {
                  const sid = activeSession()?.id;
                  return !sid || (!pendingAskBySession()[sid] && !pendingPlanBySession()[sid]);
                })()}
              >
                <PendingQueueBar />
                <BeatriceComposer variant="chat" />
              </If>
            </View>
          </View>
        </If>
      </If>
      </FadeSwitcher>

      <SessionBranchTreeModal />
      <RewindPreviewModal />
      <NewGoalDialog
        open={() => newGoalDialogModal().open}
        initialObjective={() => newGoalDialogModal().initialObjective}
        onSavingChange={(saving) => {
          newGoalDialogModal.update((prev) => ({ ...prev, saving }));
        }}
        onOpenChange={(open) => {
          if (!open) closeNewGoalDialog();
        }}
        onSubmit={(objective, limits) => {
          const targetId = newGoalDialogModal().sessionId || activeSession()?.id;
          if (!targetId) return;
          setSessionGoal(targetId, objective, "active", limits);
        }}
        onCreated={() => {
          // Clear composer draft if objective was seeded from the composer (upstream ChatInput.tsx:7869-7886).
          if (newGoalDialogModal().initialObjective) {
            composerDraft.set("");
          }
        }}
      />
      <EditGoalDialog
        open={() => editGoalDialogModal().open}
        goal={() => {
          const sid = editGoalDialogModal().sessionId;
          return sid ? sessions().find((s) => s.id === sid)?.goal : null;
        }}
        onSavingChange={(saving) => {
          editGoalDialogModal.update((prev) => ({ ...prev, saving }));
        }}
        onOpenChange={(open) => {
          if (!open) closeEditGoalDialog();
        }}
        onSave={(patch) => {
          const sid = editGoalDialogModal().sessionId;
          if (!sid) return;
          updateSessionGoal(sid, patch);
        }}
      />
      <AddRemoteProjectModalHost />
    </View>
  );
}
