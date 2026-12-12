import { keymap } from "nsh";
import {
  activeSession,
  appMode,
  createSoloSession,
  leftSidebarCollapsed,
  rightSidebarMaximized,
  rightSidebarOpen,
  sendSoloMessage,
  setSessionPermissionMode,
  settingsOpen,
  openTerminalFromShortcut,
  triggerTeamNewIssue,
} from "../state/appStore";
import { composerSendKey, soloView } from "../state/m3Store";
import { closeFindBar, findBarOpen, openFindBar } from "../state/findInPageStore";
import { closeCommandPalette, commandPaletteOpen, toggleCommandPalette } from "../state/commandPaletteStore";
import { closeLearnSkillModal, learnSkillModalOpen } from "../state/rightSidebarExtrasStore";
import { effectiveShortcutCombo, shortcutOverrides } from "../state/settingsP1Store";
import { branchTreeModalOpen, rewindPreviewModal } from "../state/soloInteractionStore";
import { closeMediaLightbox, mediaLightboxState } from "../state/lightboxStore";
import type { PermissionMode } from "../transport/types";

const PERMISSION_CYCLE: PermissionMode[] = ["default", "plan", "acceptEdits", "bypassPermissions"];

function toKeymapCombo(combo: string | null): string | null {
  if (!combo) return null;
  const clean = combo.trim().toLowerCase();
  return clean || null;
}

/** Registers global desktop/web shortcuts reactively honoring user `shortcutOverrides` and `composerSendKey`. */
export function registerAppShortcuts(): () => void {
  // Track reactive dependencies so the outer effect in AppShell re-binds immediately on change
  shortcutOverrides();
  const sendKeyMode = composerSendKey();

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
      rightSidebarOpen.set(!rightSidebarOpen());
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
      toKeymapCombo(effectiveShortcutCombo("cycle-permission-mode")),
      () => {
        const sess = activeSession();
        if (!sess || appMode() !== "solo") return;
        const idx = PERMISSION_CYCLE.indexOf(sess.permissionMode);
        const next = PERMISSION_CYCLE[(idx + 1) % PERMISSION_CYCLE.length];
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

    if (sendKeyMode === "mod+enter") {
      safeBind(
        "mod+enter",
        () => {
          if (appMode() === "solo") {
            void sendSoloMessage();
          }
        },
        "always",
      );
    }

    safeBind(
      "escape",
      () => {
        if (mediaLightboxState()) {
          closeMediaLightbox();
          return;
        }
        if (rewindPreviewModal()) {
          rewindPreviewModal.set(null);
          return;
        }
        if (branchTreeModalOpen()) {
          branchTreeModalOpen.set(false);
          return;
        }
        if (commandPaletteOpen()) {
          closeCommandPalette();
          return;
        }
        if (learnSkillModalOpen()) {
          closeLearnSkillModal();
          return;
        }
        if (findBarOpen()) {
          closeFindBar();
          return;
        }
        // Upstream useRightSidebarMaximizeEscape: Escape restores a maximized right sidebar.
        if (rightSidebarMaximized() && !settingsOpen()) {
          rightSidebarMaximized.set(false);
          return;
        }
        if (settingsOpen()) {
          settingsOpen.set(false);
        }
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
