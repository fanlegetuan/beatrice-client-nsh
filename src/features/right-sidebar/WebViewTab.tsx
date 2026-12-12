import { Scroll, Text, View, WebView, signal, type WebViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  composerDraft,
  hasOpenModal,
  webviewLastMessage,
  webviewUrl,
  webviewUrlDraft,
} from "../../state/appStore";
import {
  addBrowserCommentDraft,
  browserCommentDrafts,
  browserCommentMode,
  clearBrowserCommentDrafts,
  formatBrowserCommentsForSend,
  nextBrowserMarkerNumber,
  removeBrowserCommentDraft,
  type BrowserCommentKind,
} from "../../state/browserCommentStore";
import { activeTheme } from "../../theme/themeStore";

/** Right Sidebar embedded WebView tab with `hasOpenModal` guard and Browser Visual Commenting overlay. */
export function WebViewTab() {
  const tokens = () => activeTheme().tokens;
  let webviewRef: WebViewRef | null = null;
  const commentKind = signal<BrowserCommentKind>("element");
  const selectorDraft = signal("");
  const commentTextDraft = signal("");
  const stylePropDraft = signal<"color" | "background-color" | "font-size" | "border-radius">("color");
  const styleNextValDraft = signal("");

  function handleToggleAnnotate(): void {
    const next = !browserCommentMode();
    browserCommentMode.set(next);
    webviewRef?.postMessage(
      JSON.stringify({
        channel: next ? "browser-comment:enter-mode" : "browser-comment:exit-mode",
        payload: { markerNumber: nextBrowserMarkerNumber() },
      }),
    );
  }

  function handlePinComment(): void {
    const body = commentTextDraft().trim();
    const sel = selectorDraft().trim();
    if (!body && !sel && !styleNextValDraft().trim()) return;
    const item = addBrowserCommentDraft({
      kind: commentKind(),
      pageUrl: webviewUrl(),
      themeVariant: activeTheme().type === "dark" ? "dark" : "light",
      ...(commentKind() === "element"
        ? { targetSelector: sel || "body > main", targetTag: "element" }
        : commentKind() === "text"
          ? { selectedText: sel || body }
          : { region: { x: 24, y: 48, width: 320, height: 140 } }),
      ...(styleNextValDraft().trim()
        ? {
            styleChanges: [
              {
                property: stylePropDraft(),
                previousValue: "inherit",
                nextValue: styleNextValDraft().trim(),
              },
            ],
          }
        : {}),
      comment: body,
    });
    webviewRef?.postMessage(
      JSON.stringify({
        channel: "browser-comment:commit-pending",
        payload: { markerNumber: item.markerNumber, nextMarkerNumber: nextBrowserMarkerNumber() },
      }),
    );
    selectorDraft.set("");
    commentTextDraft.set("");
    styleNextValDraft.set("");
    showToast({ title: `${tr("rsb.webview.pinned")} #${item.markerNumber}`, tone: "success" });
  }

  function handleSendCommentsToComposer(): void {
    const list = browserCommentDrafts();
    if (list.length === 0) return;
    composerDraft.set(formatBrowserCommentsForSend(list, composerDraft()));
    clearBrowserCommentDrafts();
    browserCommentMode.set(false);
    showToast({ title: tr("rsb.webview.sentComments"), tone: "success" });
  }

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            testID="rsb-webview-url"
            value={webviewUrlDraft()}
            onChange={({ value }) => webviewUrlDraft.set(value)}
            onSubmit={({ text }) => {
              const next = text.trim();
              if (next) webviewUrl.set(next);
            }}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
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
            paddingHorizontal: 8,
            paddingVertical: 5,
            borderRadius: 6,
            backgroundColor: tokens().accentBg,
          }}
        >
          <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("rsb.webviewGo")}</Text>
        </Button>
        <Button
          testID="rsb-webview-annotate-btn"
          onPress={handleToggleAnnotate}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 5,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: browserCommentMode() ? tokens().accentBg : tokens().borderDefault,
            backgroundColor: browserCommentMode() ? tokens().accentSoft : tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Icon name="message-square-plus" size={11} color={browserCommentMode() ? tokens().accentBg : tokens().textPrimary} />
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
            {`${tr("rsb.webview.annotate")}${browserCommentDrafts().length ? ` (${browserCommentDrafts().length})` : ""}`}
          </Text>
        </Button>
        <Button
          testID="rsb-webview-ping"
          onPress={() => {
            webviewRef?.postMessage(JSON.stringify({ type: "beatrice.ping", ts: Date.now() }));
            webviewLastMessage.set("Sent beatrice.ping to embedded WebView");
          }}
          style={{
            paddingHorizontal: 7,
            paddingVertical: 5,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceCard,
          }}
        >
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("rsb.webviewPing")}</Text>
        </Button>
      </View>

      <If when={browserCommentMode() || browserCommentDrafts().length > 0}>
        <View
          testID="rsb-webview-comment-panel"
          style={{
            padding: 8,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().accentBg,
            backgroundColor: tokens().surfaceCard,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {(["element", "region", "text"] as const).map((k) => (
                <Button
                  testID={`rsb-webview-kind-${k}`}
                  onPress={() => commentKind.set(k)}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 6,
                    backgroundColor:
                      commentKind() === k ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                    {k}
                  </Text>
                </Button>
              ))}
            </View>
            <If when={browserCommentDrafts().length > 0}>
              <Button
                testID="rsb-webview-send-comments-btn"
                onPress={handleSendCommentsToComposer}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: tokens().accentBg,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                  {`${tr("rsb.webview.sendToComposer")} (${browserCommentDrafts().length})`}
                </Text>
              </Button>
            </If>
          </View>

          <If when={browserCommentMode()}>
            <View style={{ gap: 5 }}>
              <View style={{ flexDirection: "row", gap: 5 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="rsb-webview-selector-input"
                    value={selectorDraft()}
                    placeholder={
                      commentKind() === "text"
                        ? tr("rsb.webview.selectedTextPlaceholder")
                        : tr("rsb.webview.selectorPlaceholder")
                    }
                    onChange={({ value }) => selectorDraft.set(value)}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 12,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
                <View style={{ width: 95 }}>
                  <Input
                    testID="rsb-webview-style-val"
                    value={styleNextValDraft()}
                    placeholder={`${stylePropDraft()}: val`}
                    onChange={({ value }) => styleNextValDraft.set(value)}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 11,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
              </View>
              <View style={{ flexDirection: "row", gap: 5 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="rsb-webview-comment-input"
                    value={commentTextDraft()}
                    placeholder={tr("rsb.webview.commentPlaceholder")}
                    onChange={({ value }) => commentTextDraft.set(value)}
                    onSubmit={handlePinComment}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 12,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
                <Button
                  testID="rsb-webview-pin-comment-btn"
                  onPress={handlePinComment}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 6,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                    {`#${nextBrowserMarkerNumber()} ${tr("rsb.webview.pinBtn")}`}
                  </Text>
                </Button>
              </View>
            </View>
          </If>

          <If when={browserCommentDrafts().length > 0}>
            <Scroll style={{ maxHeight: 74 }}>
              <View style={{ gap: 3 }}>
                <Each of={browserCommentDrafts()} key={(c) => c.id}>
                  {(c, idx) => (
                    <View
                      testID={`rsb-webview-comment-item-${idx()}`}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 6,
                        paddingVertical: 3,
                        borderRadius: 6,
                        backgroundColor: tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                        {`#${c().markerNumber}`}
                      </Text>
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 11,
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {c().comment || c().targetSelector || c().selectedText || c().kind}
                      </Text>
                      <Button
                        testID={`rsb-webview-comment-del-${idx()}`}
                        onPress={() => removeBrowserCommentDraft(c().id)}
                        style={{ padding: 1 }}
                      >
                        <Icon name="x" size={10} color={tokens().destructive} />
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          </If>
        </View>
      </If>

      <If when={webviewLastMessage()}>
        {(msg) => (
          <Text style={{ fontSize: 12, color: tokens().info }}>{msg()}</Text>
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
            <Text style={{ fontSize: 13, color: tokens().textSecondary, textAlign: "center" }}>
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
