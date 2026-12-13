import { keymap, platform } from "nsh";
import {
  closeCredentialStoreHelpDialog,
  credentialStoreHelpOpen,
} from "../components/layout/shellBannersModel";
import { popoutTabIds, rightSidebarDetached } from "../components/layout/sidebarWindowModel";
import { railPanelState, railPanelStore } from "../components/sidebar/railPanelStore";
import { dismissActiveSidebarPeek } from "../components/sidebar/useSidebarPeek";
import { hasPendingConfirm } from "../components/ui/ConfirmDialog";
import {
  APP_EXIT_INTERRUPTED_REASON,
  resolvePromotedTailErrorMessage,
} from "../components/chat/chatErrorsModel";
import {
  cycleRightSidebarTab,
  openRightSidebarTabs,
  resolveVisibleRightSidebarTabIds,
} from "../features/right-sidebar/rightSidebarChromeModel";
import {
  activeMessages,
  activeSession,
  appMode,
  approvePendingPlanAction,
  cancelPendingPlanAction,
  capabilitiesByEngine,
  composerComposing,
  composerDraft,
  createSoloSession,
  credentialSwitchWaitBySession,
  dismissLiveSessionError,
  dismissTailErrorMessage,
  effectiveRightSidebarTab,
  hasOpenModal,
  isRightSidebarCurrentlyVisible,
  isStreaming,
  leftSidebarCollapsed,
  liveErrorBySession,
  rightSidebarMaximized,
  rightSidebarTab,
  sendSoloMessage,
  setSessionPermissionMode,
  settingsOpen,
  steerQueuedMessageAction,
  toggleRightSidebarOrDetachedWindow,
  openTerminalFromShortcut,
  triggerTeamNewIssue,
} from "../state/appStore";
import { terminalDockMode } from "../state/terminalDockStore";
import {
  getNextPermissionMode,
  needsFullAccessConfirmation,
  normalizePermissionMode,
  resolvePermissionOptions,
} from "../components/new-chat/composerControlsModel";
import {
  alternateFollowUpMode,
  resolveSoleSteerableQueuedMessage,
} from "../components/new-chat/worktreeQueueModel";
import { confirmFullAccessUpgrade } from "../components/new-chat/FullAccessConfirmContent";
import { composerHasAtomChips } from "../components/new-chat/composerEditorBus";
import {
  addRemoteProjectBusy,
  addRemoteProjectModalOpen,
  composerAttachments,
  composerExtraDirsOpen,
  composerMentionOpen,
  composerSendKey,
  composerSlashOpen,
  soloView,
} from "../state/m3Store";
import { closeFindBar, findBarOpen, openFindBar } from "../state/findInPageStore";
import { closeCommandPalette, commandPaletteOpen, toggleCommandPalette } from "../state/commandPaletteStore";
import { closeLearnSkillModal, learnSkillModalOpen } from "../state/rightSidebarExtrasStore";
import { effectiveShortcutCombo, shortcutOverrides } from "../state/settingsP1Store";
import {
  awbSshBrowseBusy,
  awbSshBrowseDialogState,
  closeAwbSshBrowseDialog,
} from "../features/settings/awbSshBrowseModel";
import {
  branchTreeModalOpen,
  cancelPlanFeedbackEdit,
  closeEditGoalDialog,
  closeNewGoalDialog,
  editGoalDialogModal,
  editingMessageDraft,
  editingMessageId,
  editingMessageSubmitting,
  followUpBehavior,
  newGoalDialogModal,
  pendingPlanBySession,
  planFeedbackEditing,
  queueEditingIdBySession,
  queuedMessagesBySession,
  rewindPreviewModal,
  setSessionTodoExpanded,
  steeringQueuedIdsBySession,
  todosBySession,
} from "../state/soloInteractionStore";
import {
  closeMediaLightbox,
  closeTextLightbox,
  closeToolPayloadLightbox,
  mediaLightboxState,
  textLightboxState,
  toolPayloadLightboxState,
} from "../state/lightboxStore";
import {
  dismissWindowsCloseBehaviorPrompt,
  windowsCloseBehaviorDialogOpen,
} from "./trayController";
import { activeMarkdownTableModal, closeMarkdownTableModal } from "../state/markdownTableModalStore";
import { requestTeamOnboardingEscape, teamOnboardingOpen } from "../features/team/teamOnboardingModel";

function toKeymapCombo(combo: string | null): string | null {
  if (!combo) return null;
  const clean = combo.trim().toLowerCase();
  return clean || null;
}

/** Whether global Enter currently approves the active session's pending plan (upstream PlanActionCard.tsx:113-123). */
export function canApprovePendingPlanNow(): boolean {
  if (hasPendingConfirm() || hasOpenModal() || settingsOpen()) return false;
  if (appMode() !== "solo" || soloView() !== "chat") return false;
  const sid = activeSession()?.id;
  if (!sid) return false;
  const plan = pendingPlanBySession()[sid];
  if (!plan || plan.viewerState === "edit") return false;
  if (planFeedbackEditing()) return false;
  return true;
}

/** Handles global Enter to approve an active pending plan when not editing. Returns true if consumed. */
export function handleGlobalPlanApproveEnter(): boolean {
  if (!canApprovePendingPlanNow()) return false;
  const sid = activeSession()?.id;
  if (!sid) return false;
  void approvePendingPlanAction(sid);
  return true;
}

/** Handles global Escape across modals, settings, and Solo chat inline cards in strict layer order. */
export function handleGlobalEscape(): string | null {
  // ConfirmDialog owns Escape while open (matches upstream ErrorBanner.tsx:207 [role="alertdialog"]).
  if (hasPendingConfirm()) return "confirm";
  if (windowsCloseBehaviorDialogOpen()) {
    dismissWindowsCloseBehaviorPrompt();
    return "windows-close-behavior";
  }
  if (credentialStoreHelpOpen()) {
    closeCredentialStoreHelpDialog();
    return "credential-store-help";
  }
  if (activeMarkdownTableModal()) {
    closeMarkdownTableModal();
    return "markdown-table-modal";
  }
  if (textLightboxState()) {
    closeTextLightbox();
    return "text-lightbox";
  }
  if (toolPayloadLightboxState()) {
    closeToolPayloadLightbox();
    return "tool-payload-lightbox";
  }
  if (mediaLightboxState()) {
    closeMediaLightbox();
    return "media-lightbox";
  }
  if (awbSshBrowseDialogState().open) {
    if (awbSshBrowseBusy()) return "awb-ssh-browse-busy";
    closeAwbSshBrowseDialog();
    return "awb-ssh-browse";
  }
  if (addRemoteProjectModalOpen()) {
    if (addRemoteProjectBusy()) return "add-remote-project-busy";
    addRemoteProjectModalOpen.set(false);
    return "add-remote-project";
  }
  if (newGoalDialogModal().open) {
    closeNewGoalDialog();
    return "new-goal-dialog";
  }
  if (editGoalDialogModal().open) {
    closeEditGoalDialog();
    return "edit-goal-dialog";
  }
  if (rewindPreviewModal()) {
    rewindPreviewModal.set(null);
    return "rewind-preview";
  }
  if (branchTreeModalOpen()) {
    branchTreeModalOpen.set(false);
    return "branch-tree";
  }
  if (commandPaletteOpen()) {
    closeCommandPalette();
    return "command-palette";
  }
  if (learnSkillModalOpen()) {
    closeLearnSkillModal();
    return "learn-skill-modal";
  }
  if (findBarOpen()) {
    closeFindBar();
    return "find-bar";
  }
  if (teamOnboardingOpen()) {
    requestTeamOnboardingEscape();
    return "team-onboarding";
  }
  // Settings overlay sits above Solo/Team workspace — Escape must close Settings before any background chat card.
  if (settingsOpen()) {
    settingsOpen.set(false);
    return "settings";
  }
  if (railPanelState().openProjectKey !== null) {
    railPanelStore.closeProject();
    return "rail-panel-l2";
  }
  if (railPanelState().openSection !== null) {
    railPanelStore.closeAll();
    return "rail-panel";
  }
  if (dismissActiveSidebarPeek()) {
    return "sidebar-peek";
  }
  // Upstream UserMessageEditBox: Escape cancels inline edit unless a commit is in flight.
  if (editingMessageId() && !editingMessageSubmitting()) {
    editingMessageId.set(null);
    editingMessageDraft.set("");
    return "message-edit";
  }

  const sid = activeSession()?.id;
  const inSoloChat = appMode() === "solo" && soloView() === "chat";
  if (inSoloChat) {
    if (composerExtraDirsOpen()) {
      composerExtraDirsOpen.set(false);
      return "extra-dirs-menu";
    }
    if (composerSlashOpen()) {
      composerSlashOpen.set(false);
      return "slash-palette";
    }
    if (composerMentionOpen()) {
      composerMentionOpen.set(false);
      return "at-mention-palette";
    }
  }
  if (inSoloChat && sid) {
    // Upstream PendingQueuePanel: Escape cancels inline queued message edit.
    if (queueEditingIdBySession()[sid]) {
      queueEditingIdBySession.set({ ...queueEditingIdBySession(), [sid]: null });
      return "queue-edit";
    }
    // Upstream TodoListCard.tsx:315-317: Escape closes a pinned todo flyout.
    if (todosBySession()[sid]?.expanded) {
      setSessionTodoExpanded(sid, false);
      return "todo-flyout";
    }
    // Upstream PlanActionCard.tsx:222-227: Escape collapses & clears feedback editor without cancelling the plan.
    if (planFeedbackEditing()) {
      cancelPlanFeedbackEdit(sid);
      return "plan-feedback-edit";
    }
    // Upstream PlanActionCard.tsx:124-127: Escape cancels pending plan review when not in source edit mode.
    const pendingPlan = pendingPlanBySession()[sid];
    if (pendingPlan && pendingPlan.viewerState !== "edit") {
      void cancelPendingPlanAction(sid);
      return "plan-cancel";
    }
  }

  // Upstream useRightSidebarMaximizeEscape: Escape restores a maximized right sidebar.
  if (rightSidebarMaximized()) {
    rightSidebarMaximized.set(false);
    return "right-sidebar-maximize";
  }

  // Upstream ErrorBanner.tsx:185-220 & CCAgentSessionView.tsx:4817:
  // Escape dismisses visible live ErrorBanner or promoted ErrorTailErrorBanner (not InterruptedTurnBanner).
  if (inSoloChat && sid) {
    if (liveErrorBySession()[sid]) {
      dismissLiveSessionError(sid);
      return "live-error";
    }
    const tail = resolvePromotedTailErrorMessage({
      messages: activeMessages(),
      hasLiveError: false,
      hasCredentialSwitchWait: Boolean(credentialSwitchWaitBySession()[sid]),
      isStreaming: isStreaming(),
    });
    if (tail && tail.errorRecord?.reason !== APP_EXIT_INTERRUPTED_REASON) {
      dismissTailErrorMessage(sid, tail.id);
      return "tail-error";
    }
  }
  return null;
}

/**
 * Handles Cmd/Ctrl+Enter across both send-key modes:
 * - `mod+enter` mode: sends composer draft using default delivery.
 * - `enter` mode while streaming:
 *   - non-empty draft: sends using `alternateFollowUpMode(followUpBehavior())` (upstream SendDeliveryTip).
 *   - empty draft with sole steerable queued item: steers that item (upstream pendingQueueRowPresentation.ts:83-92).
 */
export function handleModEnterShortcut(): boolean {
  if (appMode() !== "solo" || soloView() !== "chat") return false;
  if (settingsOpen() || hasOpenModal() || composerComposing()) return false;
  const hasDraft =
    composerDraft().trim().length > 0 ||
    composerHasAtomChips() ||
    composerAttachments().length > 0;
  if (composerSendKey() === "mod+enter") {
    if (!hasDraft) return false;
    void sendSoloMessage();
    return true;
  }
  if (!isStreaming()) return false;
  if (hasDraft) {
    void sendSoloMessage(undefined, { delivery: alternateFollowUpMode(followUpBehavior()) });
    return true;
  }
  const sid = activeSession()?.id;
  if (!sid) return false;
  const soleId = resolveSoleSteerableQueuedMessage(queuedMessagesBySession()[sid] ?? [], {
    editingItemId: queueEditingIdBySession()[sid] ?? null,
    steeringIds: steeringQueuedIdsBySession()[sid] ?? [],
  });
  if (!soleId) return false;
  void steerQueuedMessageAction(sid, soleId);
  return true;
}

/**
 * Upstream `RightSidebarShell.tsx:683-717`: cycles active Right Sidebar tab backward/forward
 * when the sidebar is currently visible. Returns true if tab changed.
 */
export function handleCycleRightSidebarTab(direction: "prev" | "next"): boolean {
  if (settingsOpen() || hasOpenModal() || !isRightSidebarCurrentlyVisible()) return false;
  const visibleIds = resolveVisibleRightSidebarTabIds(openRightSidebarTabs(), {
    excludeTerminal: terminalDockMode() === "bottom",
    excludePopoutIds: rightSidebarDetached() ? undefined : popoutTabIds(),
  });
  const next = cycleRightSidebarTab(direction, visibleIds, effectiveRightSidebarTab());
  if (!next) return false;
  rightSidebarTab.set(next);
  return true;
}

/** Registers global desktop/web shortcuts reactively honoring user `shortcutOverrides` and `composerSendKey`. */
export function registerAppShortcuts(): () => void {
  // Track reactive dependencies so the outer effect in AppShell re-binds immediately on change
  shortcutOverrides();
  composerSendKey();
  const planApproveEnterActive = canApprovePendingPlanNow();

  const disposers: Array<() => void> = [];
  const safeBind = (key: string | null, fn: () => void, when?: "notEditing" | "always") => {
      if (!key) return;
      try {
        disposers.push(keymap.bind(key, fn, when ? { when } : undefined));
      } catch {
        // Ignore keys unsupported by a host environment
      }
    };

    safeBind(toKeymapCombo(effectiveShortcutCombo("toggle-sidebar")), () => {
      leftSidebarCollapsed.set(!leftSidebarCollapsed());
    });
    safeBind(toKeymapCombo(effectiveShortcutCombo("team-toggle-chat")), () => {
      toggleRightSidebarOrDetachedWindow();
    });
    safeBind("mod+,", () => {
      settingsOpen.set(!settingsOpen());
    });
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("command-palette")),
      () => {
        toggleCommandPalette();
      },
      "always",
    );
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("find-in-page")),
      () => {
        openFindBar();
      },
      "always",
    );
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("new-maker")),
      () => {
        if (appMode() === "solo") {
          soloView.set("chat");
          createSoloSession();
        }
      },
      "notEditing",
    );
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("open-terminal")),
      () => {
        // Upstream `open-terminal` (⌃`): session view only; bottom dock toggles like the top-bar
        // button, sidebar dock only opens. Creates a terminal first when the workspace has none.
        if (appMode() !== "solo" || soloView() !== "chat" || settingsOpen()) return;
        openTerminalFromShortcut();
      },
      "always",
    );
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("right-tab-prev")),
      () => {
        handleCycleRightSidebarTab("prev");
      },
      "always",
    );
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("right-tab-next")),
      () => {
        handleCycleRightSidebarTab("next");
      },
      "always",
    );
    // Upstream appShortcuts.ts:253-268 secondary combos: Ctrl+Shift+Tab / Ctrl+Tab (+ Ctrl+PageUp/Down on Win/Linux)
    safeBind("ctrl+shift+tab", () => {
      handleCycleRightSidebarTab("prev");
    }, "always");
    safeBind("ctrl+tab", () => {
      handleCycleRightSidebarTab("next");
    }, "always");
    if (platform.os !== "macos") {
      safeBind("ctrl+pageup", () => {
        handleCycleRightSidebarTab("prev");
      }, "always");
      safeBind("ctrl+pagedown", () => {
        handleCycleRightSidebarTab("next");
      }, "always");
    }
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("cycle-permission-mode")),
      () => {
        const sess = activeSession();
        if (!sess || appMode() !== "solo" || soloView() !== "chat" || settingsOpen()) return;
        const options = resolvePermissionOptions({
          engine: sess.engine,
          capabilityModes: capabilitiesByEngine()[sess.engine]?.permissionModes,
        });
        const current = normalizePermissionMode(sess.permissionMode, options);
        const next = getNextPermissionMode(current, options);
        if (!next || next === current) return;
        if (needsFullAccessConfirmation(current, next)) {
          const targetSessionId = sess.id;
          void confirmFullAccessUpgrade().then((confirmed) => {
            if (!confirmed) return;
            if (activeSession()?.id !== targetSessionId) return;
            setSessionPermissionMode(next);
          });
          return;
        }
        setSessionPermissionMode(next);
      },
      "always",
    );
    safeBind(
      toKeymapCombo(effectiveShortcutCombo("team-new-issue")),
      () => {
        if (appMode() === "team") {
          triggerTeamNewIssue();
        }
      },
      "notEditing",
    );

    safeBind(
      "mod+enter",
      () => {
        handleModEnterShortcut();
      },
      "always",
    );

    if (planApproveEnterActive) {
      safeBind(
        "enter",
        () => {
          handleGlobalPlanApproveEnter();
        },
        "notEditing",
      );
    }

    safeBind(
      "escape",
      () => {
        handleGlobalEscape();
      },
      "always",
    );

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        // Ignore
      }
    }
  };
}
