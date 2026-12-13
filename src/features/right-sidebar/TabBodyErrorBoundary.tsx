/**
 * TabBodyErrorBoundary — isolates one Right Sidebar panel render crash from the rest of the shell
 * and detached secondary windows.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/TabBodyErrorBoundary.tsx`
 */
import { ErrorBoundary, Text, View, effect, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

export interface TabBodyErrorBoundaryProps {
  tabId: string;
  tabKind: string;
  children?: JSX.Element;
}

export function TabBodyErrorBoundary(props: TabBodyErrorBoundaryProps) {
  const tokens = () => activeTheme().tokens;
  const resetNonce = signal(0);
  let activeReset: (() => void) | null = null;
  let lastKey = `${props.tabId}::${props.tabKind}`;

  // Upstream TabBodyErrorBoundary.tsx:39-45: automatically clear error state when tabId or tabKind changes.
  effect(() => {
    const nextKey = `${props.tabId}::${props.tabKind}`;
    if (nextKey !== lastKey) {
      lastKey = nextKey;
      if (activeReset) {
        const fn = activeReset;
        activeReset = null;
        fn();
      }
      resetNonce.set(resetNonce() + 1);
    }
  });

  return (
    <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <ErrorBoundary
        fallback={(error, reset) => {
          activeReset = reset;
          reportSilentError(`right-sidebar.tab-error-boundary:${props.tabKind}:${props.tabId}`, error);
          return (
            <View
              testID="rsb-tab-error-boundary"
              style={{
                flex: 1,
                minHeight: 0,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: themeColor("content-area", tokens().surface),
                paddingHorizontal: SPACE["4"],
              }}
            >
              <View
                style={{
                  width: "100%",
                  maxWidth: 384,
                  alignItems: "center",
                  gap: SPACE["3"],
                  borderRadius: RADIUS.xl,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface", tokens().surfaceCard),
                  paddingHorizontal: SPACE["5"],
                  paddingVertical: SPACE["6"],
                }}
              >
                <View
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: RADIUS.full,
                    backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon
                    name="triangle-alert"
                    size={16}
                    color={themeColor("text-secondary", tokens().textSecondary)}
                  />
                </View>

                <View style={{ alignItems: "center", gap: SPACE["1"] }}>
                  <Text
                    style={{
                      fontSize: FONT["13"],
                      fontWeight: "500",
                      textAlign: "center",
                      color: themeColor("text-primary", tokens().textPrimary),
                    }}
                  >
                    {tr("rightSidebar.panelError.title")}
                  </Text>
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      lineHeight: 18,
                      textAlign: "center",
                      color: themeColor("text-secondary", tokens().textSecondary),
                    }}
                  >
                    {tr("rightSidebar.panelError.description")}
                  </Text>
                </View>

                <Button
                  testID="rsb-tab-error-reload-btn"
                  onPress={() => {
                    activeReset = null;
                    resetNonce.set(resetNonce() + 1);
                    reset();
                  }}
                  hoverStyle={{ opacity: 0.9 }}
                  style={{
                    height: 28,
                    paddingHorizontal: SPACE["3"],
                    borderRadius: RADIUS.full,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: SPACE["1.5"],
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                  }}
                >
                  <Icon
                    name="rotate-ccw"
                    size={13}
                    color={themeColor("accent-pure-cta-fg", tokens().accentFg)}
                  />
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: "500",
                      color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                    }}
                  >
                    {tr("rightSidebar.panelError.reload")}
                  </Text>
                </Button>
              </View>
            </View>
          );
        }}
      >
        <View
          testID={`rsb-tab-body-guard-${resetNonce()}`}
          style={{ flex: 1, minHeight: 0, minWidth: 0 }}
        >
          {props.children}
        </View>
      </ErrorBoundary>
    </View>
  );
}
