/**
 * McpAppCard — NSH port of upstream `components/chat/McpAppCard.tsx`.
 *
 * Renders the exact upstream MCP App card chrome (`h-7` header, title, optional "Custom MCP"
 * badge, reload/retry action, fullscreen toggle, error alert + `fallbackText`, border toggle).
 *
 * Deviation: Upstream Electron loads untrusted MCP App HTML across an isolated custom-protocol
 * iframe (`cindy-mcp-app://`) wired to `window.electronAPI.maker.mcpApps` and `<dialog>.showModal()`.
 * NSH has no Electron `cindy-mcp-app://` custom protocol bridge. When a host-supplied `htmlUrl`
 * is present and no overlay modal is active (`!hasOpenModal()`), this component mounts NSH
 * `<WebView>` inline or expanded; otherwise it renders upstream's `mcpApps.updateRequired` notice
 * with `fallbackText` and retry support so untrusted content is never executed unsandboxed.
 */
import { Text, View, WebView, signal } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { hasOpenModal } from "../../state/appStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { MCP_APP_DEFAULT_HEIGHT, type McpAppCardData } from "./chatCardsModel";

export interface McpAppCardProps {
  app: McpAppCardData;
  testID?: string;
}

export function McpAppCard(props: McpAppCardProps) {
  const tokens = () => activeTheme().tokens;
  const attempt = signal(0);
  const fullscreen = signal(false);
  const loadFailed = signal(false);

  const appTitle = () =>
    props.app.customMcpName || props.app.title || tr("mcpApps.appName");
  const hasSandboxUrl = () => Boolean(props.app.htmlUrl && /^https?:\/\//i.test(props.app.htmlUrl));
  const errorKey = () =>
    !hasSandboxUrl()
      ? "mcpApps.updateRequired"
      : loadFailed()
        ? "mcpApps.loadFailed"
        : null;
  const showBorder = () => props.app.prefersBorder !== false;
  const fullscreenLabel = () =>
    tr(fullscreen() ? "mcpApps.exitFullscreen" : "mcpApps.openFullscreen");

  const borderDefault = () => themeColor("border-default", tokens().borderDefault);
  const surfaceElevated = () => themeColor("surface-elevated", tokens().surfaceElevated);
  const surfaceHover = () => themeColor("surface-hover", tokens().surfaceHover);
  const textPrimary = () => themeColor("text-primary", tokens().textPrimary);
  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);

  const handleRetry = () => {
    loadFailed.set(false);
    attempt.set(attempt() + 1);
  };

  return (
    <View
      testID={props.testID ?? `solo-mcp-app-card-${props.app.clientId}`}
      style={{
        marginVertical: SPACE["3"],
        width: "100%",
        overflow: "hidden",
        borderRadius: RADIUS.xl,
        borderWidth: showBorder() || fullscreen() ? 1 : 0,
        borderColor: borderDefault(),
        backgroundColor: fullscreen() ? surfaceElevated() : "transparent",
      }}
    >
      {/* Header bar: h-7 (28px), px-2 (8px), gap-2 (8px) */}
      <View
        style={{
          height: SPACE["7"],
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          paddingHorizontal: SPACE["2"],
        }}
      >
        <Text
          style={{
            flexShrink: 1,
            minWidth: 0,
            fontSize: FONT.xs,
            color: textSecondary(),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {appTitle()}
        </Text>
        <If when={Boolean(props.app.customMcpName)}>
          <Text style={{ fontSize: FONT.xs, color: textSecondary(), flexShrink: 0 }}>
            {tr("mcpApps.customMcp")}
          </Text>
        </If>

        <View
          style={{
            marginLeft: "auto",
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
            flexShrink: 0,
          }}
        >
          <If when={Boolean(errorKey())}>
            <Button
              testID={`mcp-app-retry-${props.app.clientId}`}
              onPress={handleRetry}
              hoverStyle={{ backgroundColor: surfaceHover() }}
              style={{
                height: SPACE["6"],
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: borderDefault(),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: textPrimary() }}>
                {tr("mcpApps.retry")}
              </Text>
            </Button>
          </If>

          <If when={!errorKey() && hasSandboxUrl()}>
            <Button
              testID={`mcp-app-fullscreen-${props.app.clientId}`}
              accessibilityLabel={fullscreenLabel()}
              tooltip={beatriceTooltip(fullscreenLabel())}
              onPress={() => fullscreen.set(!fullscreen())}
              hoverStyle={{ backgroundColor: surfaceHover() }}
              style={{
                height: SPACE["7"],
                minWidth: SPACE["7"],
                paddingHorizontal: fullscreen() ? SPACE["2"] : 0,
                borderRadius: RADIUS.md,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <If
                when={fullscreen()}
                else={<Icon name="maximize-2" size={14} color={textSecondary()} />}
              >
                <Text style={{ fontSize: FONT.xs, color: textPrimary() }}>{fullscreenLabel()}</Text>
              </If>
            </Button>
          </If>
        </View>
      </View>

      <If when={Boolean(errorKey())}>
        <Text
          testID={`mcp-app-error-${props.app.clientId}`}
          style={{
            paddingHorizontal: SPACE["3"],
            paddingBottom: SPACE["3"],
            fontSize: FONT["13"],
            color: textSecondary(),
          }}
        >
          {tr(errorKey()!)}
        </Text>
      </If>

      <If when={Boolean(errorKey()) && Boolean(props.app.fallbackText)}>
        <Text
          testID={`mcp-app-fallback-${props.app.clientId}`}
          style={{
            paddingHorizontal: SPACE["3"],
            paddingBottom: SPACE["3"],
            fontSize: FONT.sm,
            color: textPrimary(),
          }}
        >
          {props.app.fallbackText!}
        </Text>
      </If>

      <If when={!errorKey() && hasSandboxUrl() && !hasOpenModal()}>
        <View
          style={{
            width: "100%",
            height: fullscreen() ? 560 : MCP_APP_DEFAULT_HEIGHT,
          }}
        >
          <WebView
            src={`${props.app.htmlUrl}${attempt() > 0 ? `${props.app.htmlUrl!.includes("?") ? "&" : "?"}_r=${attempt()}` : ""}`}
            onError={() => loadFailed.set(true)}
            style={{ flex: 1 }}
          />
        </View>
      </If>
    </View>
  );
}
