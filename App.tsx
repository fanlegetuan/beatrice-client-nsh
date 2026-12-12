import { ErrorBoundary, Text, View, mount } from "nsh";
import { Window } from "nsh/desktop";
import { AppShell } from "./src/app/AppShell";
import { WallpaperBackdrop } from "./src/components/WallpaperBackdrop";
import { AppToastHost } from "./src/components/ui";
import { LoginView } from "./src/features/auth/LoginView";
import { tr } from "./src/i18n";
import { bootstrapApp, credentials } from "./src/state/appStore";

bootstrapApp();

function Root() {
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
        <AppToastHost />
      </View>
    </ErrorBoundary>
  );
}

mount(() => (
  <Window id="main" title={tr("app.title")}>
    {Root}
  </Window>
));
