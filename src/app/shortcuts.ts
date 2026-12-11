import { keymap } from "nsh";
import {
  appMode,
  createSoloSession,
  leftSidebarCollapsed,
  rightSidebarOpen,
  settingsOpen,
} from "../state/appStore";
import { soloView } from "../state/m3Store";
import { closeFindBar, findBarOpen, openFindBar } from "../state/findInPageStore";

/** Registers global Beatrice desktop/web shortcuts using NSH keymap APIs. */
export function registerAppShortcuts(): () => void {
  const disposers: Array<() => void> = [];
  const safeBind = (key: string, fn: () => void, when?: "notEditing" | "always") => {
    try {
      disposers.push(keymap.bind(key, fn, when ? { when } : undefined));
    } catch {
      // Ignore keys unsupported by a host environment
    }
  };

  safeBind("mod+b", () => {
    leftSidebarCollapsed.set(!leftSidebarCollapsed());
  });
  safeBind("mod+j", () => {
    rightSidebarOpen.set(!rightSidebarOpen());
  });
  safeBind("mod+,", () => {
    settingsOpen.set(!settingsOpen());
  });
  safeBind("mod+f", () => {
    openFindBar();
  });
  safeBind("escape", () => {
    if (findBarOpen()) {
      closeFindBar();
      return;
    }
    if (settingsOpen()) {
      settingsOpen.set(false);
    }
  });
  safeBind(
    "c",
    () => {
      if (appMode() === "solo") {
        soloView.set("chat");
        createSoloSession();
      }
    },
    "notEditing",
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
