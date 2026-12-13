/**
 * RailPanelHost — floating L1/L2 hover panels for collapsed rail (`projects` -> workspace sessions,
 * `dialogues`) plus pinned-tile hover `SessionPreviewCard`, mounted at AppShell overlay level so
 * the 78px rail panel never clips them.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/cc-agent/CCAgentSidebarUpper.tsx` (`RailPanelShell`, `RailPanels`)
 *   - `client/apps/desktop/src/renderer/features/cc-agent/sidebar/RailNav.tsx` (`SessionPreviewCard`)
 */
import { Scroll, Text, View, effect, reduceMotion, signal, windowSize } from "nsh";
import { Button } from "nsh/base";
import { currentLocale, tr, trVars } from "../../i18n";
import {
  activeSession,
  activeSessionId,
  appMode,
  createSoloSession,
  createSoloSessionInWorkspace,
  isStreaming,
  leftSidebarCollapsed,
  leftSidebarRail,
  liveErrorBySession,
  messagesBySession,
  selectSoloSession,
  sessions,
  sessionsForWorkspace,
  settingsOpen,
  workspaces,
} from "../../state/appStore";
import { soloView } from "../../state/m3Store";
import { pendingPlanBySession } from "../../state/soloInteractionStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SoloSessionItem } from "../../transport/types";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { AttentionDot } from "./AttentionDot";
import { LEFT_SIDEBAR_RAIL_WIDTH } from "./railModel";
import {
  RAIL_DIALOGUE_COLLAPSE_LIMIT,
  RAIL_PANEL_L1_GAP,
  RAIL_PANEL_L2_GAP,
  RAIL_PANEL_MAX_LIST_HEIGHT,
  RAIL_PANEL_WIDTH,
  RAIL_PREVIEW_WIDTH,
  RAIL_PROJECT_COLLAPSE_LIMIT,
  RAIL_PROJECT_SESSION_COLLAPSE_LIMIT,
  aggregateSessionLamps,
  clampRailOverlayTop,
  formatRailPreviewTime,
  railPanelState,
  railPanelStore,
  railPreviewState,
  resolveSessionLamp,
  selectCollapsedEntries,
  unreadDoneSessionIds,
  type SessionLampSignals,
} from "./railPanelStore";

/** Compute live single-source-of-truth lamp signals shared by SidebarRail and RailPanelHost. */
export function computeLiveSessionLampSignals(): SessionLampSignals {
  const running = new Set<string>();
  const errors = new Set<string>();
  const awaiting = new Set<string>();
  const done = new Set<string>(unreadDoneSessionIds());

  const activeId = activeSessionId();
  if (isStreaming() && activeId) {
    running.add(activeId);
  }

  const liveErrs = liveErrorBySession();
  for (const [sid, err] of Object.entries(liveErrs)) {
    if (err) errors.add(sid);
  }

  const pendingPlans = pendingPlanBySession();
  for (const [sid, plan] of Object.entries(pendingPlans)) {
    if (plan) awaiting.add(sid);
  }

  const msgsMap = messagesBySession();
  for (const s of sessions()) {
    if (s.archived) continue;
    if (s.goal?.status === "active") running.add(s.id);
    if (s.goal?.status === "blocked") awaiting.add(s.id);
    const msgs = msgsMap[s.id];
    if (!msgs || msgs.length === 0) continue;
    const last = msgs[msgs.length - 1];
    if (last.errorRecord) errors.add(s.id);
    if (last.approval && last.approval.status === "pending") {
      awaiting.add(s.id);
    }
  }

  return {
    runningSessionIds: running,
    errorSessionIds: errors,
    awaitingSessionIds: awaiting,
    unreadDoneSessionIds: done,
  };
}

function sessionPreviewSnippet(sessionId: string): string | null {
  const msgs = messagesBySession()[sessionId];
  if (!msgs || msgs.length === 0) return null;
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const clean = (msgs[i].content ?? "").replace(/\s+/g, " ").trim();
    if (clean) return clean.slice(0, 180);
  }
  return null;
}

/** Floating pinned-tile hover preview card (upstream RailNav.tsx:106-166, 208px width, viewport-clamped). */
function RailSessionPreviewCard() {
  const tokens = () => activeTheme().tokens;
  const preview = () => railPreviewState();

  return (
    <If when={preview() !== null}>
      {() => {
        const pv = preview();
        if (!pv) return null;
        const sess = sessions().find((s) => s.id === pv.sessionId);
        if (!sess) return null;
        const lamps = computeLiveSessionLampSignals();
        const lamp = resolveSessionLamp(sess.id, lamps);
        const title = sess.title.trim() || tr("sidebar.rail.unnamedSession");
        const snippet = sess.goal?.objective ?? sessionPreviewSnippet(sess.id);
        const isZh = currentLocale() === "zh-CN";
        const metaParts = [
          formatRailPreviewTime(sess.updatedAt, Date.now(), isZh),
          lamp.dotTone !== null ? tr("sidebar.rail.unreadHint") : null,
        ].filter(Boolean);
        const estHeight = snippet ? 132 : 66;
        const top = clampRailOverlayTop(pv.anchorTop - 4, estHeight, windowSize().height, 8, 8);

        return (
          <View
            testID="rail-session-preview-card"
            style={{
              position: "absolute",
              left: LEFT_SIDEBAR_RAIL_WIDTH + 10,
              top,
              width: RAIL_PREVIEW_WIDTH,
              zIndex: 60,
              pointerEvents: "none",
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: themeColor("sidebar-border", tokens().sidebarBorder),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              boxShadow: themeShadow("menu"),
              paddingHorizontal: SPACE["3"],
              paddingTop: 10,
              paddingBottom: 11,
            }}
          >
            <Text
              style={{
                fontSize: FONT["13"],
                fontWeight: WEIGHT.semibold,
                lineHeight: 17,
                color: lamp.running
                  ? themeColor("cmd-palette-item-meta", tokens().textTertiary)
                  : themeColor("foreground", tokens().textPrimary),
                numberOfLines: 2,
                textOverflow: "ellipsis",
              }}
            >
              {title}
            </Text>
            <If when={Boolean(snippet)}>
              <Text
                style={{
                  marginTop: SPACE["1"],
                  fontSize: FONT["11"],
                  lineHeight: 16,
                  color: lamp.running
                    ? themeColor("text-disabled", tokens().textTertiary)
                    : themeColor("text-secondary", tokens().textSecondary),
                  numberOfLines: 4,
                  textOverflow: "ellipsis",
                }}
              >
                {snippet ?? ""}
              </Text>
            </If>
            <Text
              style={{
                marginTop: 7,
                fontSize: FONT["10"],
                lineHeight: 12,
                color: themeColor("text-tertiary", tokens().textTertiary),
              }}
            >
              {metaParts.join(" · ")}
            </Text>
          </View>
        );
      }}
    </If>
  );
}

export function RailPanelHost() {
  const tokens = () => activeTheme().tokens;
  const showAllProjects = signal(false);
  const showAllDialogues = signal(false);
  const showAllProjectSessions = signal(false);

  const railActive = () =>
    leftSidebarRail() && !leftSidebarCollapsed() && !settingsOpen() && appMode() === "solo";

  // Automatically close rail panels whenever rail mode exits, sidebar collapses, or settings/Team opens.
  effect(() => {
    if (!railActive()) {
      railPanelStore.closeAll();
      railPanelStore.setLampScope(null);
      return;
    }
    const allWs = workspaces();
    const projectIds: string[] = [];
    for (const ws of allWs) {
      for (const s of sessionsForWorkspace(ws.id)) {
        projectIds.push(s.id);
      }
    }
    const dialogueIds = sessions()
      .filter((s) => !s.archived)
      .map((s) => s.id);
    railPanelStore.setLampScope({
      projectSessionIds: projectIds,
      dialogueSessionIds: dialogueIds,
    });
  });

  // Reset per-panel "Show all" expansions when switching section or project.
  let lastSection: string | null = null;
  let lastProject: string | null = null;
  effect(() => {
    const st = railPanelState();
    if (st.openSection !== lastSection) {
      lastSection = st.openSection;
      showAllProjects.set(false);
      showAllDialogues.set(false);
    }
    if (st.openProjectKey !== lastProject) {
      lastProject = st.openProjectKey;
      showAllProjectSessions.set(false);
    }
  });

  function renderSessionRow(sess: () => SoloSessionItem, testPrefix: string) {
    const lamps = () => computeLiveSessionLampSignals();
    const lamp = () => resolveSessionLamp(sess().id, lamps());
    const isSelected = () => soloView() === "chat" && activeSession()?.id === sess().id;
    const engineTag = () => (sess().engine === "codex" ? "CX" : "CC");

    return (
      <Button
        testID={`${testPrefix}-${sess().id}`}
        onPress={() => selectSoloSession(sess().id)}
        hoverStyle={
          isSelected()
            ? { backgroundColor: themeColor("sidebar-item-active", tokens().sidebarItemActive) }
            : { backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }
        }
        style={{
          height: 30,
          width: "100%",
          paddingHorizontal: SPACE["2"],
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: isSelected()
            ? themeColor("sidebar-item-active-border", tokens().borderDefault)
            : "transparent",
          backgroundColor: isSelected()
            ? themeColor("sidebar-item-active", tokens().sidebarItemActive)
            : "transparent",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1.5"],
        }}
      >
        <If when={lamp().dotTone !== null}>
          <AttentionDot size={5} tone={lamp().dotTone ?? "done"} breathing />
        </If>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT["13"],
            fontWeight: isSelected() ? WEIGHT.semibold : WEIGHT.normal,
            color: isSelected()
              ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
              : themeColor("foreground", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {sess().title.trim() || tr("sidebar.rail.unnamedSession")}
        </Text>
        <Text
          style={{
            fontSize: FONT["10"],
            fontWeight: WEIGHT.semibold,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {engineTag()}
        </Text>
      </Button>
    );
  }

  return (
    <If when={railActive()}>
      <>
        <RailSessionPreviewCard />

        <If when={railPanelState().openSection !== null}>
          {() => {
            const st = () => railPanelState();
            const lamps = () => computeLiveSessionLampSignals();
            const activeId = () => activeSession()?.id ?? "";
            const viewportH = () => Math.max(320, windowSize().height);
            const maxPanelListH = () => Math.min(RAIL_PANEL_MAX_LIST_HEIGHT, Math.max(180, viewportH() - 120));
            const l1Left = LEFT_SIDEBAR_RAIL_WIDTH + RAIL_PANEL_L1_GAP;

            const allWs = () => workspaces();
            const projectsView = () =>
              selectCollapsedEntries(
                allWs(),
                RAIL_PROJECT_COLLAPSE_LIMIT,
                showAllProjects(),
                (ws) => {
                  const wsList = sessionsForWorkspace(ws.id);
                  if (wsList.some((s) => s.id === activeId())) return true;
                  const agg = aggregateSessionLamps(
                    wsList.map((s) => s.id),
                    lamps(),
                  );
                  return agg.running || agg.dotTone !== null;
                },
              );

            const activeDialogues = () =>
              sessions()
                .filter((s) => !s.archived)
                .sort((a, b) => b.updatedAt - a.updatedAt);
            const dialoguesView = () =>
              selectCollapsedEntries(
                activeDialogues(),
                RAIL_DIALOGUE_COLLAPSE_LIMIT,
                showAllDialogues(),
                (s) => {
                  if (s.id === activeId()) return true;
                  const lamp = resolveSessionLamp(s.id, lamps());
                  return lamp.running || lamp.dotTone !== null;
                },
              );

            const estL1RowCount = () =>
              st().openSection === "projects"
                ? Math.max(1, projectsView().visibleEntries.length)
                : Math.max(1, dialoguesView().visibleEntries.length);
            const estL1Height = () => Math.min(maxPanelListH() + 44, estL1RowCount() * 34 + 48);
            const l1Top = () =>
              clampRailOverlayTop((st().anchor?.top ?? 120) - 6, estL1Height(), viewportH(), 54, 8);

            const openProjectWs = () => {
              const key = st().openProjectKey;
              if (st().openSection !== "projects" || !key) return null;
              return allWs().find((w) => w.id === key) ?? null;
            };

            return (
              <>
                {/* Click-outside dismiss scrim for explicitly/keyboard-opened rail panels (zIndex 47 < L1 48).
                    Starts at LEFT_SIDEBAR_RAIL_WIDTH so the 78px rail tiles/section buttons stay directly clickable. */}
                <If when={st().openedViaKeyboard}>
                  <Button
                    testID="rail-panel-backdrop"
                    accessibilityLabel={tr("contentHeader.collapsePanel")}
                    onPress={() => railPanelStore.closeAll()}
                    style={{
                      position: "absolute",
                      top: 46,
                      left: LEFT_SIDEBAR_RAIL_WIDTH,
                      right: 0,
                      bottom: 0,
                      zIndex: 47,
                      backgroundColor: "transparent",
                    }}
                  />
                </If>

                {/* Level 1 floating rail panel (Projects or Dialogues) */}
                <View
                  testID="rail-panel-l1"
                  onMouseEnter={() => railPanelStore.cancelClose()}
                  onMouseLeave={() => railPanelStore.scheduleClose()}
                  style={{
                    position: "absolute",
                    left: l1Left,
                    top: l1Top(),
                    width: RAIL_PANEL_WIDTH,
                    zIndex: 48,
                    borderRadius: RADIUS.xl,
                    borderWidth: 1,
                    borderColor: themeColor("sidebar-border", tokens().sidebarBorder),
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                    boxShadow: themeShadow("menu"),
                    padding: SPACE["1.5"],
                  }}
                >
                  <If when={st().openSection === "projects"}>
                    <View>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1.5"],
                          paddingHorizontal: SPACE["2.5"],
                          paddingTop: SPACE["1.5"],
                          paddingBottom: SPACE["1"],
                        }}
                      >
                        <Text
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: FONT.xs,
                            fontWeight: WEIGHT.semibold,
                            color: themeColor("foreground", tokens().textPrimary),
                          }}
                        >
                          {tr("sidebar.rail.projects")}
                        </Text>
                        <Text
                          style={{
                            fontSize: FONT["10"],
                            color: themeColor("text-tertiary", tokens().textTertiary),
                          }}
                        >
                          {trVars("sidebar.rail.navCount", { count: allWs().length })}
                        </Text>
                      </View>

                      <Scroll
                        style={{ maxHeight: maxPanelListH() }}
                        contentStyle={{ gap: 2 }}
                      >
                        <If
                          when={projectsView().visibleEntries.length > 0}
                          else={
                            <Text
                              style={{
                                fontSize: FONT.xs,
                                color: themeColor("text-tertiary", tokens().textTertiary),
                                paddingHorizontal: SPACE["2.5"],
                                paddingVertical: SPACE["2"],
                              }}
                            >
                              {tr("sidebar.rail.emptyProjects")}
                            </Text>
                          }
                        >
                          <Each of={projectsView().visibleEntries} key={(w) => w.id}>
                            {(ws, idx) => {
                              const wsSessions = () => sessionsForWorkspace(ws().id);
                              const agg = () =>
                                aggregateSessionLamps(
                                  wsSessions().map((s) => s.id),
                                  lamps(),
                                );
                              const shouldBreathe = () => agg().running && !reduceMotion();
                              const isOpen = () => st().openProjectKey === ws().id;
                              const openThisProject = (viaKeyboard: boolean) => {
                                railPanelStore.openProject(
                                  ws().id,
                                  {
                                    right: l1Left + RAIL_PANEL_WIDTH,
                                    top: l1Top() + 34 + idx() * 34,
                                  },
                                  viaKeyboard,
                                );
                              };

                              return (
                                <View
                                  onMouseEnter={() => openThisProject(false)}
                                  onMouseLeave={() => railPanelStore.scheduleProjectClose()}
                                >
                                  <Button
                                    testID={`rail-panel-project-${ws().id}`}
                                    onPress={() => openThisProject(true)}
                                    hoverStyle={{
                                      backgroundColor: themeColor(
                                        "sidebar-item-hover",
                                        tokens().sidebarItemHover,
                                      ),
                                    }}
                                    style={{
                                      height: 32,
                                      width: "100%",
                                      paddingLeft: SPACE["2.5"],
                                      paddingRight: SPACE["1.5"],
                                      borderRadius: RADIUS.lg,
                                      backgroundColor: isOpen()
                                        ? themeColor("sidebar-item-hover", tokens().sidebarItemHover)
                                        : "transparent",
                                      flexDirection: "row",
                                      alignItems: "center",
                                      gap: SPACE["2"],
                                    }}
                                  >
                                    <View
                                      style={{
                                        alignItems: "center",
                                        justifyContent: "center",
                                        animationName: shouldBreathe() ? "pulse" : "none",
                                        animationDuration: shouldBreathe() ? 1800 : undefined,
                                        animationIterationCount: shouldBreathe() ? "infinite" : undefined,
                                      }}
                                    >
                                      <Icon
                                        name="folder"
                                        size={13}
                                        color={
                                          agg().running
                                            ? themeColor("status-bar-accent", tokens().warning)
                                            : themeColor("text-tertiary", tokens().textTertiary)
                                        }
                                      />
                                    </View>
                                    <Text
                                      style={{
                                        flex: 1,
                                        minWidth: 0,
                                        fontSize: FONT.sm,
                                        fontWeight: WEIGHT.medium,
                                        color: themeColor("foreground", tokens().textPrimary),
                                        numberOfLines: 1,
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      {ws().name}
                                    </Text>
                                    <If when={agg().dotTone !== null}>
                                      <AttentionDot size={5} tone={agg().dotTone ?? "done"} />
                                    </If>
                                    <Text
                                      style={{
                                        fontSize: FONT["10"],
                                        fontVariant: "tabular-nums",
                                        color: themeColor("text-tertiary", tokens().textTertiary),
                                      }}
                                    >
                                      {String(wsSessions().length)}
                                    </Text>
                                    <Icon
                                      name="chevron-right"
                                      size={12}
                                      color={themeColor("text-tertiary", tokens().textTertiary)}
                                    />
                                  </Button>
                                </View>
                              );
                            }}
                          </Each>
                        </If>

                        <If when={projectsView().isOverflowing}>
                          <Button
                            testID="rail-panel-projects-show-all"
                            onPress={() => showAllProjects.set(true)}
                            hoverStyle={{
                              backgroundColor: themeColor(
                                "sidebar-item-hover",
                                tokens().sidebarItemHover,
                              ),
                            }}
                            style={{
                              height: 24,
                              width: "100%",
                              borderRadius: RADIUS.full,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Text
                              style={{
                                fontSize: FONT.xs,
                                color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                              }}
                            >
                              {trVars("sidebar.rail.showAllSessions", {
                                count: projectsView().totalCount,
                              })}
                            </Text>
                          </Button>
                        </If>
                      </Scroll>
                    </View>
                  </If>

                  <If when={st().openSection === "dialogues"}>
                    <View>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1.5"],
                          paddingHorizontal: SPACE["2.5"],
                          paddingTop: SPACE["1.5"],
                          paddingBottom: SPACE["1"],
                        }}
                      >
                        <Text
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: FONT.xs,
                            fontWeight: WEIGHT.semibold,
                            color: themeColor("foreground", tokens().textPrimary),
                          }}
                        >
                          {tr("sidebar.rail.dialogues")}
                        </Text>
                        <Text
                          style={{
                            fontSize: FONT["10"],
                            color: themeColor("text-tertiary", tokens().textTertiary),
                          }}
                        >
                          {trVars("sidebar.rail.navCount", { count: activeDialogues().length })}
                        </Text>
                        <Button
                          testID="rail-panel-new-dialogue-btn"
                          tooltip={beatriceTooltip(tr("sidebar.rail.newDialogue"), undefined, "bottom")}
                          accessibilityLabel={tr("sidebar.rail.newDialogue")}
                          onPress={() => {
                            railPanelStore.closeAll();
                            createSoloSession();
                          }}
                          hoverStyle={{
                            backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover),
                          }}
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: RADIUS.md,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Icon
                            name="square-pen"
                            size={14}
                            color={themeColor("text-tertiary", tokens().textTertiary)}
                          />
                        </Button>
                      </View>

                      <Scroll
                        style={{ maxHeight: maxPanelListH() }}
                        contentStyle={{ gap: 2 }}
                      >
                        <If
                          when={dialoguesView().visibleEntries.length > 0}
                          else={
                            <Text
                              style={{
                                fontSize: FONT.xs,
                                color: themeColor("text-tertiary", tokens().textTertiary),
                                paddingHorizontal: SPACE["2.5"],
                                paddingVertical: SPACE["2"],
                              }}
                            >
                              {tr("sidebar.rail.emptySessions")}
                            </Text>
                          }
                        >
                          <Each of={dialoguesView().visibleEntries} key={(s) => s.id}>
                            {(sess) => renderSessionRow(sess, "rail-panel-dialogue")}
                          </Each>
                        </If>

                        <If when={dialoguesView().isOverflowing}>
                          <Button
                            testID="rail-panel-dialogues-show-all"
                            onPress={() => showAllDialogues.set(true)}
                            hoverStyle={{
                              backgroundColor: themeColor(
                                "sidebar-item-hover",
                                tokens().sidebarItemHover,
                              ),
                            }}
                            style={{
                              height: 24,
                              width: "100%",
                              borderRadius: RADIUS.full,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Text
                              style={{
                                fontSize: FONT.xs,
                                color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                              }}
                            >
                              {trVars("sidebar.rail.showAllSessions", {
                                count: dialoguesView().totalCount,
                              })}
                            </Text>
                          </Button>
                        </If>
                      </Scroll>
                    </View>
                  </If>
                </View>

                {/* Level 2 floating panel: sessions inside the hovered/selected project */}
                <If when={openProjectWs() !== null}>
                  {() => {
                    const ws = openProjectWs();
                    if (!ws) return null;
                    const wsSessions = () => sessionsForWorkspace(ws.id);
                    const sessionsView = () =>
                      selectCollapsedEntries(
                        wsSessions(),
                        RAIL_PROJECT_SESSION_COLLAPSE_LIMIT,
                        showAllProjectSessions(),
                        (s) => {
                          if (s.id === activeId()) return true;
                          const lamp = resolveSessionLamp(s.id, lamps());
                          return lamp.running || lamp.dotTone !== null;
                        },
                      );
                    const estL2Height = () =>
                      Math.min(
                        maxPanelListH() + 44,
                        Math.max(1, sessionsView().visibleEntries.length) * 32 + 48,
                      );
                    const l2Left = l1Left + RAIL_PANEL_WIDTH + RAIL_PANEL_L2_GAP;
                    const l2Top = () =>
                      clampRailOverlayTop(
                        st().projectAnchor?.top ?? l1Top(),
                        estL2Height(),
                        viewportH(),
                        54,
                        8,
                      );

                    return (
                      <View
                        testID="rail-panel-l2"
                        onMouseEnter={() => {
                          railPanelStore.cancelClose();
                          railPanelStore.cancelProjectClose();
                        }}
                        onMouseLeave={() => {
                          railPanelStore.scheduleProjectClose();
                          railPanelStore.scheduleClose();
                        }}
                        style={{
                          position: "absolute",
                          left: l2Left,
                          top: l2Top(),
                          width: RAIL_PANEL_WIDTH,
                          zIndex: 49,
                          borderRadius: RADIUS.xl,
                          borderWidth: 1,
                          borderColor: themeColor("sidebar-border", tokens().sidebarBorder),
                          backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                          boxShadow: themeShadow("menu"),
                          padding: SPACE["1.5"],
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["1.5"],
                            paddingHorizontal: SPACE["2.5"],
                            paddingTop: SPACE["1.5"],
                            paddingBottom: SPACE["1"],
                          }}
                        >
                          <Text
                            style={{
                              flex: 1,
                              minWidth: 0,
                              fontSize: FONT.xs,
                              fontWeight: WEIGHT.semibold,
                              color: themeColor("foreground", tokens().textPrimary),
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                            }}
                          >
                            {ws.name}
                          </Text>
                          <Text
                            style={{
                              fontSize: FONT["10"],
                              color: themeColor("text-tertiary", tokens().textTertiary),
                            }}
                          >
                            {trVars("sidebar.rail.navCount", { count: wsSessions().length })}
                          </Text>
                          <Button
                            testID={`rail-panel-project-new-${ws.id}`}
                            tooltip={beatriceTooltip(tr("sidebar.rail.newInDirectory"), undefined, "bottom")}
                            accessibilityLabel={tr("sidebar.rail.newInDirectory")}
                            onPress={() => {
                              railPanelStore.closeAll();
                              createSoloSessionInWorkspace(ws.id);
                            }}
                            hoverStyle={{
                              backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover),
                            }}
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: RADIUS.md,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Icon
                              name="square-pen"
                              size={14}
                              color={themeColor("text-tertiary", tokens().textTertiary)}
                            />
                          </Button>
                        </View>

                        <Scroll
                          style={{ maxHeight: maxPanelListH() }}
                          contentStyle={{ gap: 2 }}
                        >
                          <If
                            when={sessionsView().visibleEntries.length > 0}
                            else={
                              <Text
                                style={{
                                  fontSize: FONT.xs,
                                  color: themeColor("text-tertiary", tokens().textTertiary),
                                  paddingHorizontal: SPACE["2.5"],
                                  paddingVertical: SPACE["2"],
                                }}
                              >
                                {tr("sidebar.rail.emptySessions")}
                              </Text>
                            }
                          >
                            <Each of={sessionsView().visibleEntries} key={(s) => s.id}>
                              {(sess) => renderSessionRow(sess, "rail-panel-proj-session")}
                            </Each>
                          </If>

                          <If when={sessionsView().isOverflowing}>
                            <Button
                              testID="rail-panel-proj-sessions-show-all"
                              onPress={() => showAllProjectSessions.set(true)}
                              hoverStyle={{
                                backgroundColor: themeColor(
                                  "sidebar-item-hover",
                                  tokens().sidebarItemHover,
                                ),
                              }}
                              style={{
                                height: 24,
                                width: "100%",
                                borderRadius: RADIUS.full,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: FONT.xs,
                                  color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                                }}
                              >
                                {trVars("sidebar.rail.showAllSessions", {
                                  count: sessionsView().totalCount,
                                })}
                              </Text>
                            </Button>
                          </If>
                        </Scroll>
                      </View>
                    );
                  }}
                </If>
              </>
            );
          }}
        </If>
      </>
    </If>
  );
}
