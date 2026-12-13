/**
 * InlineHtmlPreview — workspace HTML inline renderer inside the Right Sidebar File Browser.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/file-browser/InlineHtmlPreview.tsx`
 *
 * Deviation (NSH):
 *   - Upstream Electron attaches a pooled `<webview>` navigated to a `file://` URL (local) or main-side
 *     HTTP preview tunnel (remote) with IPC `rsb-file-preview:fit`. NSH renders workspace HTML content
 *     directly inside a native `<WebView>` using UTF-8 `data:text/html` URIs (capped at 2 MB), with
 *     deferred reload when edited while hidden and `hasOpenModal()` overlay protection on Windows WebView2.
 */
import { effect, signal, Text, View, WebView } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { beatriceTooltip } from "../../../components/ui";
import { tr } from "../../../i18n";
import { hasOpenModal } from "../../../state/appStore";
import { FONT, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import { buildInlineHtmlDataUrl } from "./fileBrowserViewsModel";

export interface InlineHtmlPreviewProps {
  relPath: string;
  htmlContent: string;
  active?: boolean;
  testID?: string;
}

export function InlineHtmlPreview(props: InlineHtmlPreviewProps) {
  const tokens = () => activeTheme().tokens;
  const status = signal<"loading" | "ready" | "failed">("loading");
  const reloadNonce = signal(0);
  const renderedHtml = signal(props.htmlContent);
  let lastRenderedHtml = props.htmlContent;
  let editedWhileHidden = false;

  // Upstream InlineHtmlPreview.tsx:55-69: defer reload while hidden, flush when active again.
  effect(() => {
    const nextHtml = props.htmlContent;
    const isActive = props.active !== false;
    if (nextHtml !== lastRenderedHtml) {
      if (isActive) {
        lastRenderedHtml = nextHtml;
        renderedHtml.set(nextHtml);
        status.set("loading");
      } else {
        editedWhileHidden = true;
      }
    }
  });

  effect(() => {
    if (props.active !== false && editedWhileHidden) {
      editedWhileHidden = false;
      lastRenderedHtml = props.htmlContent;
      renderedHtml.set(props.htmlContent);
      status.set("loading");
    }
  });

  const built = () => buildInlineHtmlDataUrl(renderedHtml(), reloadNonce());

  function triggerReload(): void {
    status.set("loading");
    lastRenderedHtml = props.htmlContent;
    renderedHtml.set(props.htmlContent);
    reloadNonce.set(reloadNonce() + 1);
  }

  return (
    <View
      testID={props.testID ?? "rsb-inline-html-preview"}
      style={{
        position: "relative",
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("content-area", tokens().surface),
        overflow: "hidden",
      }}
    >
      {/* Floating compact reload control */}
      <View
        style={{
          position: "absolute",
          top: SPACE["1.5"],
          right: SPACE["1.5"],
          zIndex: 10,
        }}
      >
        <Button
          testID="rsb-inline-html-reload-btn"
          accessibilityLabel={tr("rightSidebar.fileBrowser.inlineHtmlReload")}
          tooltip={beatriceTooltip(tr("rightSidebar.fileBrowser.inlineHtmlReload"), undefined, "bottom")}
          onPress={triggerReload}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            width: 24,
            height: 24,
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name="refresh-cw"
            size={11}
            color={themeColor("text-secondary", tokens().textSecondary)}
          />
        </Button>
      </View>

      <If
        when={!hasOpenModal()}
        else={
          <View
            testID="rsb-inline-html-modal-guard"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: SPACE["3"],
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                color: themeColor("text-secondary", tokens().textSecondary),
                textAlign: "center",
              }}
            >
              {tr("rsb.webviewHiddenModal")}
            </Text>
          </View>
        }
      >
        <If
          when={built().ok}
          else={
            <View
              testID="rsb-inline-html-failed"
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: SPACE["2"],
                padding: SPACE["3"],
              }}
            >
              <Icon
                name="triangle-alert"
                size={16}
                color={themeColor("text-tertiary", tokens().textTertiary)}
              />
              <Text
                style={{
                  fontSize: FONT["13"],
                  color: themeColor("text-secondary", tokens().textSecondary),
                  textAlign: "center",
                }}
              >
                {tr("ccAgent.common.openFailed")}
              </Text>
            </View>
          }
        >
          <WebView
            testID="rsb-inline-html-webview"
            src={(() => {
              const res = built();
              return res.ok ? res.dataUrl : "about:blank";
            })()}
            onLoad={() => status.set("ready")}
            onError={() => status.set("failed")}
            style={{ flex: 1 }}
          />
        </If>
      </If>

      <If when={!hasOpenModal() && built().ok && status() === "loading"}>
        <View
          testID="rsb-inline-html-loading"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            pointerEvents: "none",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: themeColor("content-area", tokens().surface),
            padding: SPACE["3"],
          }}
        >
          <Text
            style={{
              fontSize: FONT["13"],
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("ccAgent.workdirBrowse.treeLoading")}
          </Text>
        </View>
      </If>

      <If when={!hasOpenModal() && built().ok && status() === "failed"}>
        <View
          testID="rsb-inline-html-error-overlay"
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            alignItems: "center",
            justifyContent: "center",
            gap: SPACE["2"],
            backgroundColor: themeColor("content-area", tokens().surface),
            padding: SPACE["3"],
          }}
        >
          <Text
            style={{
              fontSize: FONT["13"],
              color: themeColor("text-secondary", tokens().textSecondary),
            }}
          >
            {tr("ccAgent.common.openFailed")}
          </Text>
          <Button
            testID="rsb-inline-html-retry-btn"
            onPress={triggerReload}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 28,
              paddingHorizontal: SPACE["3"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("awbOffline.retry")}
            </Text>
          </Button>
        </View>
      </If>
    </View>
  );
}
