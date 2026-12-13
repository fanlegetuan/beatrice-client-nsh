import { ErrorBoundary, Text, View, effect, mount } from "nsh";
import { Application, Window, displays, isAvailable as isDesktopWindowAvailable } from "nsh/desktop";
import { AppShell } from "./src/app/AppShell";
import {
  attachNotificationPressListener,
  pendingNotificationDeepLink,
  syncAppNotificationBadge,
  type NotificationDeepLinkTarget,
} from "./src/app/notificationsController";
import { attachSystemTray, syncSystemTraySnapshot } from "./src/app/trayController";
import {
  DEFAULT_WINDOW_HEIGHT,
  DEFAULT_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  attachMainWindowPersistence,
  registerMainWindowPersistenceHandle,
} from "./src/app/windowStateModel";
import { WallpaperBackdrop } from "./src/components/WallpaperBackdrop";
import { SidebarWindowHost } from "./src/components/layout/SidebarTabWindowLayout";
import { requestMainWindowClose } from "./src/components/layout/WindowControls";
import { WindowsCloseBehaviorDialog } from "./src/components/layout/WindowsCloseBehaviorDialog";
import { SplashScreen } from "./src/components/splash/SplashScreen";
import { AppToastHost } from "./src/components/ui";
import { LoginView } from "./src/features/auth/LoginView";
import { tr } from "./src/i18n";
import {
  activeSessionId,
  activeSpaceId,
  activeTeamNav,
  activeWorkspaceId,
  appMode,
  bootstrapApp,
  credentials,
  openIssue,
  sessions,
  settingsOpen,
  switchActiveSpace,
  teamInbox,
} from "./src/state/appStore";
import { soloView } from "./src/state/m3Store";
import { activeChatId } from "./src/state/teamStore";

bootstrapApp();

function navigateFromOsNotification(target: NotificationDeepLinkTarget): void {
  if (!credentials()) {
    pendingNotificationDeepLink.set(target);
    return;
  }
  settingsOpen.set(false);
  if (target.kind === "solo") {
    appMode.set("solo");
    soloView.set("chat");
    const found = sessions().find((s) => s.id === target.sessionId);
    if (found) {
      activeWorkspaceId.set(found.workspaceId);
      activeSessionId.set(found.id);
    }
    return;
  }
  if (target.kind === "team-inbox") {
    appMode.set("team");
    activeTeamNav.set("inbox");
    if (target.spaceId && activeSpaceId() !== target.spaceId) {
      void switchActiveSpace(target.spaceId).then(() => {
        if (target.issueId) void openIssue(target.issueId);
      });
    } else if (target.issueId) {
      void openIssue(target.issueId);
    }
    return;
  }
  if (target.kind === "team-chat") {
    appMode.set("team");
    activeTeamNav.set("chat");
    if (target.spaceId && activeSpaceId() !== target.spaceId) {
      void switchActiveSpace(target.spaceId).then(() => {
        if (target.chatId) activeChatId.set(target.chatId);
      });
    } else if (target.chatId) {
      activeChatId.set(target.chatId);
    }
  }
}

function Root() {
  // 1. OS notification press listener (mount-once, zero tracked signals).
  effect(() => attachNotificationPressListener(navigateFromOsNotification));

  // 2. Drain any cold-start notification click queued before credentials finished hydrating.
  effect(() => {
    const creds = credentials();
    const pending = pendingNotificationDeepLink();
    if (!creds || !pending) return;
    pendingNotificationDeepLink.set(null);
    navigateFromOsNotification(pending);
  });

  // 3. System tray lifecycle (mount-once reopen + unmount dispose) and reactive menu/quitMode sync.
  effect(() => {
    if (!isDesktopWindowAvailable) return;
    return attachSystemTray();
  });
  effect(() => {
    if (!isDesktopWindowAvailable) return;
    syncSystemTraySnapshot();
  });

  // 4. Main window placement persistence & quit flush.
  effect(() => {
    if (!isDesktopWindowAvailable) return;
    const winRef = Window.get("main");
    if (!winRef) return;
    const handle = attachMainWindowPersistence(winRef, {
      getDisplays: () => displays(),
    });
    registerMainWindowPersistenceHandle(handle);
    const unsubQuit = Application.on("quit", () => handle.flushNow());
    return () => {
      unsubQuit();
      handle.dispose();
      registerMainWindowPersistenceHandle(null);
    };
  });

  // 5. Sync OS app icon / taskbar badge with unread Team Inbox count when signed in.
  effect(() => {
    const unread = credentials() ? teamInbox().filter((item) => item.unread).length : 0;
    void syncAppNotificationBadge(unread);
  });

  return (
    <ErrorBoundary
      fallback={(err) => (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 8 }}>
          <Text style={{ fontSize: 16, fontWeight: "700", color: "#ef4444" }}>
            {`${tr("app.title")} — ${tr("app.uiError")}`}
          </Text>
          <Text style={{ fontSize: 12, color: "#94a3b8" }}>
            {err instanceof Error ? err.message : String(err)}
          </Text>
        </View>
      )}
    >
      <View
        style={{
          width: "100%",
          height: "100%",
          overflow: "hidden",
          paddingTop: "env(safe-area-inset-top)",
          paddingRight: "env(safe-area-inset-right)",
          paddingBottom: "env(safe-area-inset-bottom)",
          paddingLeft: "env(safe-area-inset-left)",
        }}
      >
        <WallpaperBackdrop />
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <If when={Boolean(credentials())} else={<LoginView />}>
            <AppShell />
          </If>
        </View>
        <WindowsCloseBehaviorDialog />
        <AppToastHost />
        <SplashScreen />
      </View>
    </ErrorBoundary>
  );
}

mount(() => (
  <>
    <Window
      id="main"
      title={tr("app.title")}
      defaultSize={{ width: DEFAULT_WINDOW_WIDTH, height: DEFAULT_WINDOW_HEIGHT }}
      minSize={{ width: MIN_WINDOW_WIDTH, height: MIN_WINDOW_HEIGHT }}
      closeOnPress={false}
      onClosePress={() => {
        void requestMainWindowClose(Window.get("main"));
      }}
    >
      {Root}
    </Window>
    <SidebarWindowHost />
  </>
));
