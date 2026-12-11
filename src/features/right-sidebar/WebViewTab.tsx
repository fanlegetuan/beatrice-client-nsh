import { Text, View, WebView, type WebViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import { tr } from "../../i18n";
import {
  hasOpenModal,
  webviewLastMessage,
  webviewUrl,
  webviewUrlDraft,
} from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";

/** Right Sidebar embedded WebView tab with `hasOpenModal` z-order avoidance guard. */
export function WebViewTab() {
  const tokens = () => activeTheme().tokens;
  let webviewRef: WebViewRef | null = null;

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="rsb-webview-url"
            value={webviewUrlDraft()}
            onChange={({ value }) => webviewUrlDraft.set(value)}
            onSubmit={({ text }) => {
              const next = text.trim();
              if (next) webviewUrl.set(next);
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
          testID="rsb-webview-go"
          onPress={() => {
            const next = webviewUrlDraft().trim();
            if (next) webviewUrl.set(next);
          }}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 6,
            backgroundColor: tokens().accentBg,
          }}
        >
          <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("rsb.webviewGo")}</Text>
        </Button>
        <Button
          testID="rsb-webview-ping"
          onPress={() => {
            webviewRef?.postMessage(JSON.stringify({ type: "beatrice.ping", ts: Date.now() }));
            webviewLastMessage.set("Sent beatrice.ping to embedded WebView");
          }}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceCard,
          }}
        >
          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("rsb.webviewPing")}</Text>
        </Button>
      </View>

      <If when={webviewLastMessage()}>
        {(msg) => (
          <Text style={{ fontSize: 11, color: tokens().info }}>{msg()}</Text>
        )}
      </If>

      <If
        when={!hasOpenModal()}
        else={
          <View
            testID="webview-modal-hidden-notice"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary, textAlign: "center" }}>
              {tr("rsb.webviewHiddenModal")}
            </Text>
          </View>
        }
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            overflow: "hidden",
          }}
        >
          <WebView
            testID="right-sidebar-webview"
            ref={(node) => {
              webviewRef = node;
            }}
            src={webviewUrl()}
            onMessage={({ data }) => webviewLastMessage.set(`onMessage: ${data}`)}
            onError={({ message }) => webviewLastMessage.set(`onError: ${message}`)}
            style={{ flex: 1 }}
          />
        </View>
      </If>
    </View>
  );
}
