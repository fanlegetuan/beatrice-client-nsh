import { Clipboard, openUrl, Scroll, Text, View, WebView, signal, type WebViewRef } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppMenu, AppMenuItem, beatriceTooltip, showToast } from "../../components/ui";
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
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

/** Upstream `lib/parseOmnibox.ts`: known explicit schemes accepted verbatim (rejects malformed `http:foo`). */
const OMNIBOX_KNOWN_SCHEMES = ["http://", "https://", "about:", "file://", "ftp://", "data:"] as const;
const OMNIBOX_SEARCH_PREFIX = "https://www.google.com/search?q=";

function looksLikeOmniboxHost(s: string): boolean {
  if (s.includes(".")) {
    if (s.replace(/\./g, "") === "") return false;
    return true;
  }
  const colonIdx = s.indexOf(":");
  if (colonIdx > 0) {
    const host = s.slice(0, colonIdx);
    const rest = s.slice(colonIdx + 1);
    const port = rest.split(/[/?#]/, 1)[0] ?? "";
    if (host && /^\d{1,5}$/.test(port)) return true;
  }
  return false;
}

function looksLikeBareSingleLabel(s: string): boolean {
  if (/\s/.test(s)) return false;
  if (s.includes(".") || s.includes(":") || s.includes("/")) return false;
  return /^[a-z0-9-]+$/i.test(s);
}

/**
 * Upstream `features/right-sidebar/plugins/web-browser/lib/parseOmnibox.ts`:
 * Normalizes explicit schemes, IPv4/hosts/host:port/query URLs, optional Ctrl+Enter `.com`,
 * and falls back to Google Search; empty input resolves to `about:blank`.
 */
export function normalizeBrowserOmniboxUrl(
  raw: string,
  options: { ctrlEnter?: boolean } = {},
): string {
  const trimmed = raw.trim();
  if (!trimmed) return "about:blank";
  const lower = trimmed.toLowerCase();
  for (const scheme of OMNIBOX_KNOWN_SCHEMES) {
    if (lower.startsWith(scheme)) return trimmed;
  }
  if (options.ctrlEnter && looksLikeBareSingleLabel(trimmed)) {
    return `https://www.${trimmed}.com`;
  }
  if (/\s/.test(trimmed)) {
    return `${OMNIBOX_SEARCH_PREFIX}${encodeURIComponent(trimmed)}`;
  }
  if (looksLikeOmniboxHost(trimmed)) {
    return `https://${trimmed}`;
  }
  return `${OMNIBOX_SEARCH_PREFIX}${encodeURIComponent(trimmed)}`;
}

/** Upstream `BrowserChrome.tsx:241`: true when current URL is a copyable non-blank link. */
export function isValidBrowserLink(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.length > 0 && trimmed.toLowerCase() !== "about:blank";
}

/** True when current URL can safely be handed to `openUrl` (system browser). */
export function canOpenBrowserUrlExternally(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

/** Right Sidebar embedded WebView tab with upstream BrowserChrome 40px bar, `hasOpenModal` guard, and Browser Visual Commenting overlay. */
export function WebViewTab() {
  const tokens = () => activeTheme().tokens;
  let webviewRef: WebViewRef | null = null;
  const commentKind = signal<BrowserCommentKind>("element");
  const selectorDraft = signal("");
  const commentTextDraft = signal("");
  const stylePropDraft = signal<"color" | "background-color" | "font-size" | "border-radius">("color");
  const styleNextValDraft = signal("");
  const history = signal<string[]>([webviewUrl()]);
  const historyIndex = signal(0);
  const moreMenuOpen = signal(false);
  const urlFocused = signal(false);

  const canGoBack = () => historyIndex() > 0;
  const canGoForward = () => historyIndex() < history().length - 1;
  const isHttps = () => webviewUrl().toLowerCase().startsWith("https://");
  const hasValidLink = () => isValidBrowserLink(webviewUrl());
  const canOpenExternal = () => hasValidLink() && canOpenBrowserUrlExternally(webviewUrl());

  function navigateTo(rawInput: string): void {
    if (!rawInput.trim()) return;
    const resolved = normalizeBrowserOmniboxUrl(rawInput);
    const base = history().slice(0, historyIndex() + 1);
    if (base[base.length - 1] !== resolved) {
      base.push(resolved);
      history.set(base);
      historyIndex.set(base.length - 1);
    }
    webviewUrl.set(resolved);
    webviewUrlDraft.set(resolved);
  }

  function handleGoBack(): void {
    if (!canGoBack()) return;
    const nextIdx = historyIndex() - 1;
    const target = history()[nextIdx];
    historyIndex.set(nextIdx);
    if (target) {
      webviewUrl.set(target);
      webviewUrlDraft.set(target);
    }
  }

  function handleGoForward(): void {
    if (!canGoForward()) return;
    const nextIdx = historyIndex() + 1;
    const target = history()[nextIdx];
    historyIndex.set(nextIdx);
    if (target) {
      webviewUrl.set(target);
      webviewUrlDraft.set(target);
    }
  }

  function handleReload(): void {
    const cur = webviewUrl();
    if (!cur) return;
    webviewUrl.set("about:blank");
    queueMicrotask(() => webviewUrl.set(cur));
  }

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

  const navBtnStyle = (disabled: boolean, active = false) => ({
    width: 24,
    height: 24,
    borderRadius: RADIUS.md,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    flexShrink: 0,
    opacity: disabled ? 0.4 : 1,
    backgroundColor: active ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
  });

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      {/* Upstream BrowserChrome.tsx:244: 40px top bar with border-b, ← → ↻, 28px rounded-full URL pill, compact tools, ⋯ More */}
      <View
        testID="rsb-browser-chrome"
        style={{
          height: 40,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
          paddingHorizontal: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 }}>
          <Button
            testID="rsb-webview-back-btn"
            disabled={!canGoBack()}
            accessibilityLabel={tr("rightSidebar.browser.back")}
            tooltip={beatriceTooltip(tr("rightSidebar.browser.back"), undefined, "bottom")}
            onPress={handleGoBack}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={navBtnStyle(!canGoBack())}
          >
            <Icon name="arrow-left" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
          <Button
            testID="rsb-webview-forward-btn"
            disabled={!canGoForward()}
            accessibilityLabel={tr("rightSidebar.browser.forward")}
            tooltip={beatriceTooltip(tr("rightSidebar.browser.forward"), undefined, "bottom")}
            onPress={handleGoForward}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={navBtnStyle(!canGoForward())}
          >
            <Icon name="arrow-right" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
          <Button
            testID="rsb-webview-reload-btn"
            accessibilityLabel={tr("rightSidebar.browser.reload")}
            tooltip={beatriceTooltip(tr("rightSidebar.browser.reload"), undefined, "bottom")}
            onPress={handleReload}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={navBtnStyle(false)}
          >
            <Icon name="rotate-cw" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
        </View>

        <View
          style={{
            flex: 1,
            minWidth: 0,
            height: 28,
            marginHorizontal: SPACE["1"],
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
            paddingHorizontal: SPACE["2.5"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: urlFocused()
              ? themeColor("focus-ring", tokens().accentBg)
              : themeColor("border-default", tokens().chatInputBorder),
            backgroundColor: themeColor("surface-elevated", tokens().chatInputBg),
          }}
        >
          <Icon
            name={isHttps() ? "lock" : "unlock"}
            size={11}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
          <Input
            testID="rsb-webview-url"
            value={webviewUrlDraft()}
            placeholder={tr("rightSidebar.browser.urlPlaceholder")}
            onFocus={() => urlFocused.set(true)}
            onBlur={() => urlFocused.set(false)}
            onChange={({ value }) => webviewUrlDraft.set(value)}
            onSubmit={({ text }) => navigateTo(text)}
            style={{
              flex: 1,
              minWidth: 0,
              height: 22,
              borderWidth: 0,
              paddingHorizontal: 0,
              paddingVertical: 0,
              backgroundColor: "transparent",
              fontSize: FONT.xs,
              color: themeColor("text-primary", tokens().textPrimary),
              placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
              caretColor: themeColor("focus-ring", tokens().accentBg),
            }}
          />
        </View>

        <Button
          testID="rsb-webview-go"
          accessibilityLabel={tr("rsb.webviewGo")}
          tooltip={beatriceTooltip(tr("rsb.webviewGo"), undefined, "bottom")}
          onPress={() => navigateTo(webviewUrlDraft())}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={navBtnStyle(false)}
        >
          <Icon name="corner-down-left" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
        </Button>

        <Button
          testID="rsb-webview-annotate-btn"
          accessibilityLabel={tr("rsb.webview.annotate")}
          tooltip={beatriceTooltip(tr("rsb.webview.annotate"), undefined, "bottom")}
          onPress={handleToggleAnnotate}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 24,
            minWidth: 24,
            paddingHorizontal: browserCommentDrafts().length > 0 ? SPACE["1.5"] : 0,
            borderRadius: RADIUS.md,
            backgroundColor: browserCommentMode()
              ? themeColor("surface-chip", tokens().accentSoft)
              : "transparent",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 3,
            flexShrink: 0,
          }}
        >
          <Icon
            name="message-square-plus"
            size={14}
            color={
              browserCommentMode()
                ? themeColor("text-primary", tokens().accentBg)
                : themeColor("text-secondary", tokens().textSecondary)
            }
          />
          <If when={browserCommentDrafts().length > 0}>
            <Text style={{ fontSize: FONT["10"], fontWeight: "600", color: themeColor("text-primary", tokens().textPrimary) }}>
              {String(browserCommentDrafts().length)}
            </Text>
          </If>
        </Button>

        <Button
          testID="rsb-webview-ping"
          accessibilityLabel={tr("rsb.webviewPing")}
          tooltip={beatriceTooltip(tr("rsb.webviewPing"), undefined, "bottom")}
          onPress={() => {
            webviewRef?.postMessage(JSON.stringify({ type: "beatrice.ping", ts: Date.now() }));
            webviewLastMessage.set("Sent beatrice.ping to embedded WebView");
          }}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={navBtnStyle(false)}
        >
          <Icon name="activity" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
        </Button>

        <AppMenu
          testID="rsb-webview-more-menu"
          open={moreMenuOpen()}
          onOpenChange={({ open }) => moreMenuOpen.set(open)}
          placement="bottom"
          align="end"
          trigger={
            <Button
              testID="rsb-webview-more-btn"
              accessibilityLabel={tr("rightSidebar.browser.more")}
              tooltip={beatriceTooltip(tr("rightSidebar.browser.more"), undefined, "bottom")}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={navBtnStyle(false, moreMenuOpen())}
            >
              <Icon name="more-horizontal" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
            </Button>
          }
        >
          <AppMenuItem
            testID="rsb-webview-open-external"
            icon="external-link"
            disabled={!canOpenExternal()}
            label={tr("rightSidebar.browser.openExternal")}
            onSelect={() => {
              if (!canOpenExternal()) return;
              openUrl(webviewUrl());
            }}
          />
          <AppMenuItem
            testID="rsb-webview-copy-link"
            icon="link"
            disabled={!hasValidLink()}
            label={tr("rightSidebar.browser.copyLink")}
            onSelect={() => {
              if (!hasValidLink()) return;
              void Clipboard.writeText(webviewUrl());
              showToast({ title: tr("rightSidebar.browser.copiedLink"), tone: "success" });
            }}
          />
        </AppMenu>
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
