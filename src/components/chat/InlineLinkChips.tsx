/**
 * InlineLinkChips — M2 Batch 6b inline reference chips & user message links:
 * - `SessionLinkChip`: `beatrice://session/<id>[?message=<clientId>]` (and legacy schemes)
 * - `ProjectLinkChip`: `beatrice://project/<urlencoded-workingDir>`
 * - `SettingsLinkChip`: `beatrice://settings/<tab>` / `/settings?tab=...`
 * - `SentAgentReferenceChip`: persisted Composer references (6 kinds)
 * - `UserMessageImageLink`: bare image paths inside user messages
 * - `UserMessageUrlLink`: bare http(s) URLs inside user messages
 *
 * Upstream sources (read-only reference):
 * - components/chat/SessionLinkChip.tsx
 * - components/chat/ProjectLinkChip.tsx
 * - components/chat/SettingsLinkChip.tsx
 * - components/chat/SentAgentReferenceChip.tsx
 * - components/chat/UserMessageImageLink.tsx
 * - components/chat/UserMessageUrlLink.tsx
 */
import { Clipboard, Text, View, openUrl } from "nsh";
import { Button } from "nsh/base";
import { Menu } from "nsh/desktop";
import { tr } from "../../i18n";
import {
  activeWorkspaceId,
  ensureRightSidebarVisible,
  messagesBySession,
  selectSoloSession,
  sessions,
  settingsOpen,
  settingsTab,
  webviewUrl,
  webviewUrlDraft,
  workspaces,
  type SettingsTabId,
} from "../../state/appStore";
import { getLinkOpenPreferenceForUrl } from "../../features/settings/settingsGeneralModel";
import { soloView } from "../../state/m3Store";
import { reportSilentError } from "../../state/diagnosticsStore";
import { openImageLightbox } from "../../state/lightboxStore";
import { FONT, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import { InlineReferenceChip } from "./InlineReferenceChip";
import { QuoteChip } from "./QuoteChip";
import { projectDraftSessionTitle } from "./chatErrorsModel";
import { fileBasename } from "./chatMediaModel";
import {
  compactMessageLinkLabel,
  parseProjectDeepLinkHref,
  parseSessionDeepLinkHref,
  parseSettingsDeepLinkHref,
  projectDisplayName,
  sentAgentReferenceDisplayLabel,
  type AgentInputReference,
} from "./inlineChipsModel";

const VALID_SETTINGS_TABS: ReadonlySet<string> = new Set([
  "general",
  "appearance",
  "language",
  "personalization",
  "providers",
  "builtin-tools",
  "shortcuts",
  "remote-control",
  "usage",
  "account",
  "about",
]);

function mapUpstreamSettingsTab(raw: string): SettingsTabId {
  if (raw === "computer-use") return "builtin-tools";
  if (VALID_SETTINGS_TABS.has(raw)) return raw as SettingsTabId;
  return "builtin-tools";
}

function copyLinkWithToast(href: string): void {
  void Clipboard.writeText(href)
    .then(() => showToast({ title: tr("chat.messageActionBar.linkCopied"), tone: "success" }))
    .catch((err) => {
      reportSilentError("InlineLinkChips.copyLink", err);
      showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
    });
}

function openUrlInSidebarBrowser(href: string): void {
  webviewUrl.set(href);
  webviewUrlDraft.set(href);
  ensureRightSidebarVisible("webview");
}

function openUrlExternally(href: string, source: string): void {
  void openUrl(href).catch((err) => {
    reportSilentError(source, err);
    showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
  });
}

function openWebLinkByPreference(href: string, source: string): void {
  if (getLinkOpenPreferenceForUrl(href) === "sidebar") {
    openUrlInSidebarBrowser(href);
    return;
  }
  openUrlExternally(href, source);
}

/**
 * Unified link handler for Markdown links inside chat streams: intercepts `beatrice://` / `cindy://`
 * / `xdt-maker://` session, project, and settings deep links, routing web/local URLs according to
 * `LinkOpenSection` preferences.
 */
export function handleChatDeepLinkPress(href: string): void {
  const sessionTarget = parseSessionDeepLinkHref(href);
  if (sessionTarget) {
    const found = sessions().find(
      (s) => s.id === sessionTarget.sessionId || s.serverSessionId === sessionTarget.sessionId,
    );
    if (!found) {
      showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
      return;
    }
    selectSoloSession(found.id);
    return;
  }
  const projectTarget = parseProjectDeepLinkHref(href);
  if (projectTarget) {
    const ws = workspaces().find(
      (w) =>
        w.rootUri === projectTarget.workingDir ||
        w.name === projectDisplayName(projectTarget.workingDir) ||
        w.id === projectTarget.workingDir,
    );
    if (!ws) {
      showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
      return;
    }
    activeWorkspaceId.set(ws.id);
    soloView.set("chat");
    return;
  }
  const settingsTarget = parseSettingsDeepLinkHref(href);
  if (settingsTarget) {
    settingsTab.set(mapUpstreamSettingsTab(settingsTarget.tab));
    settingsOpen.set(true);
    return;
  }
  if (/^(?:https?|file):\/\//i.test(href.trim())) {
    openWebLinkByPreference(href.trim(), "InlineLinkChips.openUrl");
  }
}

// ---------------------------------------------------------------------------
// 1. SessionLinkChip (upstream SessionLinkChip.tsx)
// ---------------------------------------------------------------------------

export function SessionLinkChip(props: {
  testID?: string;
  href: string;
  label?: string;
  onNavigate?: (sessionId: string, messageClientId: string | null) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const target = () => parseSessionDeepLinkHref(props.href);

  const resolvedSession = () => {
    const t = target();
    if (!t) return null;
    return sessions().find((s) => s.id === t.sessionId || s.serverSessionId === t.sessionId) ?? null;
  };

  const resolvedTitle = () => {
    const found = resolvedSession();
    if (!found?.title?.trim()) return null;
    return projectDraftSessionTitle(found.title, tr("chat.common.unnamedSession"));
  };

  const resolvedMessageText = () => {
    const t = target();
    if (!t?.messageClientId) return null;
    const localSessionId = resolvedSession()?.id ?? t.sessionId;
    const list = messagesBySession()[localSessionId] ?? [];
    const msg = list.find((m) => m.id === t.messageClientId);
    return msg?.content?.trim() || null;
  };

  const display = () =>
    props.label?.trim() || resolvedTitle() || tr("chat.userMessage.sessionLinkFallback");

  const openTarget = () => {
    const t = target();
    if (!t) return;
    if (props.onNavigate) {
      props.onNavigate(t.sessionId, t.messageClientId);
      return;
    }
    const found = resolvedSession();
    if (!found) {
      showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
      return;
    }
    selectSoloSession(found.id);
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    void Menu.popup(
      [
        { label: tr("chat.markdownRenderer.openInCurrentWindow"), onSelect: openTarget },
        { label: tr("chat.markdownRenderer.copyLink"), onSelect: () => copyLinkWithToast(props.href) },
      ],
      e.pagePosition,
    ).catch((err) => reportSilentError("SessionLinkChip.contextMenu", err));
  };

  return (
    <If
      when={target()}
      else={<Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{props.label ?? props.href}</Text>}
    >
      {(t) => (
        <If
          when={Boolean(t().messageClientId)}
          else={
            <View onContextMenu={handleContextMenu} style={{ alignSelf: "flex-start", maxWidth: 240 }}>
              <InlineReferenceChip
                testID={props.testID ?? `session-link-chip-${t().sessionId}`}
                label={display()}
                icon={
                  <Icon
                    name="corner-down-right"
                    size={13}
                    color={themeColor("text-primary", tokens().textPrimary)}
                  />
                }
                tooltip={display()}
                maxWidth={240}
                onPress={openTarget}
              />
            </View>
          }
        >
          <Button
            testID={props.testID ?? `session-msg-link-chip-${t().sessionId}`}
            tooltip={beatriceTooltip(display())}
            onPress={openTarget}
            onContextMenu={handleContextMenu}
            hoverStyle={{ opacity: 0.85 }}
            style={{ alignSelf: "flex-start", maxWidth: 240 }}
          >
            <QuoteChip
              quote={{
                text:
                  props.label?.trim() ||
                  compactMessageLinkLabel(
                    resolvedMessageText() ?? tr("chat.userMessage.messageLinkFallback"),
                  ),
              }}
            />
          </Button>
        </If>
      )}
    </If>
  );
}

// ---------------------------------------------------------------------------
// 2. ProjectLinkChip (upstream ProjectLinkChip.tsx)
// ---------------------------------------------------------------------------

export function ProjectLinkChip(props: {
  testID?: string;
  href: string;
  label?: string;
  onLocateProject?: (workingDir: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const target = () => parseProjectDeepLinkHref(props.href);

  const display = () => {
    const t = target();
    if (!t) return props.label ?? props.href;
    return props.label?.trim() || projectDisplayName(t.workingDir);
  };

  const handleLocate = () => {
    const t = target();
    if (!t) return;
    if (props.onLocateProject) {
      props.onLocateProject(t.workingDir);
      return;
    }
    const ws = workspaces().find(
      (w) =>
        w.rootUri === t.workingDir ||
        w.name === projectDisplayName(t.workingDir) ||
        w.id === t.workingDir,
    );
    if (!ws) {
      showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
      return;
    }
    activeWorkspaceId.set(ws.id);
    soloView.set("chat");
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    void Menu.popup(
      [
        { label: tr("chat.markdownRenderer.locateProject"), onSelect: handleLocate },
        { label: tr("chat.markdownRenderer.copyLink"), onSelect: () => copyLinkWithToast(props.href) },
      ],
      e.pagePosition,
    ).catch((err) => reportSilentError("ProjectLinkChip.contextMenu", err));
  };

  return (
    <If
      when={target()}
      else={<Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{props.label ?? props.href}</Text>}
    >
      <View onContextMenu={handleContextMenu} style={{ alignSelf: "flex-start", maxWidth: 240 }}>
        <InlineReferenceChip
          testID={props.testID ?? "project-link-chip"}
          label={display()}
          icon={
            <Icon
              name="folder-open"
              size={13}
              color={themeColor("text-primary", tokens().textPrimary)}
            />
          }
          tooltip={target()?.workingDir ?? display()}
          maxWidth={240}
          onPress={handleLocate}
        />
      </View>
    </If>
  );
}

// ---------------------------------------------------------------------------
// 3. SettingsLinkChip (upstream SettingsLinkChip.tsx)
// ---------------------------------------------------------------------------

export function SettingsLinkChip(props: {
  testID?: string;
  href?: string;
  label?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const parsed = () => (props.href ? parseSettingsDeepLinkHref(props.href) : null);

  const handleOpenSettings = () => {
    const targetTab = mapUpstreamSettingsTab(parsed()?.tab ?? "builtin-tools");
    settingsTab.set(targetTab);
    settingsOpen.set(true);
  };

  return (
    <View style={{ alignSelf: "flex-start", maxWidth: 240 }}>
      <InlineReferenceChip
        testID={props.testID ?? "settings-link-chip"}
        label={props.label?.trim() || tr("settings.tab.builtin-tools")}
        icon={
          <Icon
            name="settings"
            size={13}
            color={themeColor("text-primary", tokens().textPrimary)}
          />
        }
        maxWidth={240}
        onPress={handleOpenSettings}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// 4. SentAgentReferenceChip (upstream SentAgentReferenceChip.tsx)
// ---------------------------------------------------------------------------

export function SentAgentReferenceChip(props: {
  testID?: string;
  reference: AgentInputReference;
  interactive?: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const interactive = () => props.interactive ?? true;
  const ref = () => props.reference;

  const label = () =>
    sentAgentReferenceDisplayLabel(ref(), {
      messageFallback: tr("chat.userMessage.messageLinkFallback"),
      sessionFallback: tr("chat.userMessage.sessionLinkFallback"),
    });

  const iconName = () => {
    const kind = ref().kind;
    if (kind === "session") return "corner-down-right" as const;
    if (kind === "project") return "folder-open" as const;
    if (kind === "browser-tab") return "globe" as const;
    if (kind === "desktop-window") return "monitor" as const;
    return "plug" as const;
  };

  return (
    <If
      when={interactive() && (ref().kind === "message" || ref().kind === "session")}
      else={
        <If
          when={interactive() && ref().kind === "project"}
          else={
            <If
              when={!interactive() && ref().kind === "message"}
              else={
                <InlineReferenceChip
                  testID={props.testID ?? `sent-agent-ref-${ref().kind}`}
                  label={label()}
                  icon={
                    <Icon
                      name={iconName()}
                      size={13}
                      color={themeColor("text-primary", tokens().textPrimary)}
                    />
                  }
                  tooltip={label()}
                  maxWidth={240}
                />
              }
            >
              <View style={{ alignSelf: "flex-start", maxWidth: 240 }}>
                <QuoteChip testID={props.testID ?? "sent-agent-ref-message"} quote={{ text: label() }} />
              </View>
            </If>
          }
        >
          <ProjectLinkChip
            testID={props.testID ?? "sent-agent-ref-project"}
            href={ref().href}
            label={ref().kind === "project" ? (ref() as Extract<AgentInputReference, { kind: "project" }>).name : undefined}
          />
        </If>
      }
    >
      <SessionLinkChip
        testID={props.testID ?? `sent-agent-ref-${ref().kind}`}
        href={ref().href}
        label={
          ref().kind === "message"
            ? (ref() as Extract<AgentInputReference, { kind: "message" }>).text?.trim() || undefined
            : ref().kind === "session"
              ? (ref() as Extract<AgentInputReference, { kind: "session" }>).title?.trim() || undefined
              : undefined
        }
      />
    </If>
  );
}

// ---------------------------------------------------------------------------
// 5. UserMessageImageLink & UserMessageUrlLink
// ---------------------------------------------------------------------------

export function UserMessageImageLink(props: {
  testID?: string;
  path: string;
  onOpen?: (path: string) => void;
}) {
  const tokens = () => activeTheme().tokens;

  const handleOpen = () => {
    if (props.onOpen) {
      props.onOpen(props.path);
      return;
    }
    openImageLightbox(props.path, fileBasename(props.path) || props.path);
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    void Menu.popup(
      [
        {
          label: tr("chat.lightbox.clickToCopyPath"),
          onSelect: () => {
            void Clipboard.writeText(props.path)
              .then(() => showToast({ title: tr("chat.lightbox.pathCopied"), tone: "success" }))
              .catch((err) => reportSilentError("UserMessageImageLink.copyPath", err));
          },
        },
      ],
      e.pagePosition,
    ).catch((err) => reportSilentError("UserMessageImageLink.contextMenu", err));
  };

  return (
    <Button
      testID={props.testID ?? "user-message-image-link"}
      tooltip={beatriceTooltip(props.path)}
      onPress={handleOpen}
      onContextMenu={handleContextMenu}
      hoverStyle={{ opacity: 0.78 }}
      style={{ alignSelf: "flex-start", paddingVertical: SPACE["0.5"] }}
    >
        <Text
          style={{
            fontSize: FONT["15"],
            lineHeight: 24,
            color: themeColor("msg-user-text", tokens().textPrimary),
            textDecorationLine: "underline",
          }}
        >
          {props.path}
        </Text>
      </Button>
  );
}

export function UserMessageUrlLink(props: {
  testID?: string;
  url: string;
}) {
  const tokens = () => activeTheme().tokens;

  const handleOpen = () => {
    openWebLinkByPreference(props.url, "UserMessageUrlLink.openUrl");
  };

  const handleContextMenu = (e: { pagePosition?: { x: number; y: number } }) => {
    void Menu.popup(
      [
        { label: tr("settings.linkOpen.openInSidebar"), onSelect: () => openUrlInSidebarBrowser(props.url) },
        { label: tr("settings.linkOpen.openInExternal"), onSelect: () => openUrlExternally(props.url, "UserMessageUrlLink.openExternal") },
        { label: tr("chat.markdownRenderer.copyLink"), onSelect: () => copyLinkWithToast(props.url) },
      ],
      e.pagePosition,
    ).catch((err) => reportSilentError("UserMessageUrlLink.contextMenu", err));
  };

  return (
    <Button
      testID={props.testID ?? "user-message-url-link"}
      tooltip={beatriceTooltip(props.url)}
      onPress={handleOpen}
      onContextMenu={handleContextMenu}
      hoverStyle={{ opacity: 0.78 }}
      style={{ alignSelf: "flex-start", paddingVertical: SPACE["0.5"] }}
    >
      <Text
        style={{
          fontSize: FONT["15"],
          lineHeight: 24,
          color: themeColor("msg-user-text", tokens().textPrimary),
          textDecorationLine: "underline",
        }}
      >
        {props.url}
      </Text>
    </Button>
  );
}
