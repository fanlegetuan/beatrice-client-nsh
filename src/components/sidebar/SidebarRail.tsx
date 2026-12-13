/**
 * SidebarRail — 78px collapsed rail navigation column + centered avatar footer.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/cc-agent/sidebar/RailNav.tsx`
 *   - `client/apps/desktop/src/renderer/components/sidebar/UserInfoSection.tsx`
 *
 * Deviation note:
 *   - Upstream uses DOM `SortableList` drag-to-reorder on pinned tiles; NSH has no DOM SortableJS
 *     binding, so pinned order uses the shared account-scoped `manualPinnedOrder` store controlled
 *     via move-up / move-down actions in the expanded Pinned list and reflected identically here.
 */
import { Image, Scroll, Text, View, reduceMotion, signal } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import {
  activeSession,
  appMode,
  createSoloSession,
  openSettingsAt,
  selectSoloSession,
  sessions,
  setLeftSidebarRail,
  workspaces,
} from "../../state/appStore";
import { toggleCommandPalette } from "../../state/commandPaletteStore";
import { soloView } from "../../state/m3Store";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon, type IconName } from "../Icon";
import { beatriceTooltip } from "../ui";
import { AttentionDot } from "./AttentionDot";
import { LEFT_SIDEBAR_RAIL_WIDTH, pinnedTileLabel } from "./railModel";
import { computeLiveSessionLampSignals } from "./RailPanelHost";
import {
  aggregateSessionLamps,
  manualPinnedOrder,
  railPanelState,
  railPanelStore,
  railPreviewState,
  resolveSessionLamp,
  sortPinnedByManualOrder,
  type RailPanelSection,
} from "./railPanelStore";

/** Upstream `SIDEBAR_RAIL_ICON_BUTTON_CLASS`: 36px round button, titlebar-icon glyph, hover item bg. */
function RailIconButton(props: {
  testID: string;
  icon: IconName;
  label: string;
  shortcut?: string;
  active?: boolean;
  running?: boolean;
  dotTone?: "done" | "awaiting" | "error" | null;
  onPress: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const shouldBreathe = () => Boolean(props.running) && !reduceMotion();

  const iconColor = () => {
    if (props.running) return themeColor("status-bar-accent", tokens().warning);
    if (props.active) return themeColor("msg-assistant-text", tokens().textPrimary);
    return themeColor("titlebar-icon", tokens().textSecondary);
  };

  return (
    <View onMouseEnter={props.onMouseEnter} onMouseLeave={props.onMouseLeave}>
      <Button
        testID={props.testID}
        tooltip={props.active ? undefined : beatriceTooltip(props.label, props.shortcut)}
        accessibilityLabel={props.label}
        accessibilityState={props.active !== undefined ? { expanded: props.active } : undefined}
        onPress={props.onPress}
        hoverStyle={{
          backgroundColor: props.active
            ? themeColor("chat-input-chip-bg", tokens().surfaceHover)
            : themeColor("sidebar-item-hover", tokens().sidebarItemHover),
        }}
        style={{
          position: "relative",
          width: 36,
          height: 36,
          borderRadius: RADIUS.full,
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: props.active
            ? themeColor("chat-input-chip-bg", tokens().surfaceHover)
            : "transparent",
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
          <Icon name={props.icon} size={18} color={iconColor()} />
        </View>
        <If when={props.dotTone != null}>
          <AttentionDot
            testID={`${props.testID}-dot`}
            size={6}
            tone={props.dotTone ?? "done"}
            style={{ position: "absolute", right: 6, top: 6 }}
          />
        </If>
      </Button>
    </View>
  );
}

/**
 * Rail column of the left sidebar (upstream `CCAgentSidebarUpper` collapsed branch + `RailNav`):
 * new / search round buttons, a 22px divider, scrollable pinned session tiles (immune to expanded
 * sidebar search filter, with 36px circle + 10px short label + hover highlight + attention dot +
 * hover preview card), then Projects / Dialogues hover-panel triggers with aggregate lamps.
 */
export function SidebarRailNav() {
  const tokens = () => activeTheme().tokens;
  const hoveredTileId = signal<string | null>(null);
  const expand = () => setLeftSidebarRail(false);
  const isActive = (id: string) => soloView() === "chat" && activeSession()?.id === id;

  // Upstream RailNav.tsx:186: read all non-archived pinned sessions directly so a leftover search
  // query in the hidden expanded sidebar search box never empties the rail pinned tiles.
  const orderedPinned = () =>
    sortPinnedByManualOrder(
      sessions().filter((s) => s.pinned && !s.archived),
      manualPinnedOrder(),
    );
  const lamps = () => computeLiveSessionLampSignals();

  const projectsAgg = () => {
    const scope = railPanelState().lampScope;
    const ids =
      scope?.projectSessionIds ??
      sessions()
        .filter((s) => !s.archived && workspaces().some((w) => w.id === s.workspaceId))
        .map((s) => s.id);
    return aggregateSessionLamps(ids, lamps());
  };

  const dialoguesAgg = () => {
    const scope = railPanelState().lampScope;
    const ids =
      scope?.dialogueSessionIds ??
      sessions()
        .filter((s) => !s.archived)
        .map((s) => s.id);
    return aggregateSessionLamps(ids, lamps());
  };

  function estimatedSectionTop(section: RailPanelSection): number {
    const pinnedCount = Math.min(orderedPinned().length, 6);
    const pinnedBlock = pinnedCount > 0 ? pinnedCount * 54 + 16 : 0;
    const base = 46 + 12 + 36 + 3 + 36 + 15 + pinnedBlock;
    return section === "projects" ? base : base + 39;
  }

  function handleSectionEnter(section: RailPanelSection): void {
    if (appMode() !== "solo") return;
    const st = railPanelState();
    if (st.openSection !== section) {
      railPanelStore.openSection(
        section,
        { right: LEFT_SIDEBAR_RAIL_WIDTH, top: estimatedSectionTop(section) },
        false,
      );
    } else {
      railPanelStore.cancelClose();
    }
  }

  function handleSectionPress(section: RailPanelSection): void {
    if (appMode() !== "solo") {
      expand();
      return;
    }
    const st = railPanelState();
    if (st.openSection === section && st.openedViaKeyboard) {
      railPanelStore.closeAll();
      return;
    }
    railPanelStore.openSection(
      section,
      { right: LEFT_SIDEBAR_RAIL_WIDTH, top: estimatedSectionTop(section) },
      true,
    );
  }

  return (
    <View
      testID="sidebar-rail-nav"
      style={{
        flex: 1,
        minHeight: 0,
        alignItems: "center",
        gap: 3,
        paddingHorizontal: SPACE["2"],
        paddingTop: SPACE["3"],
        paddingBottom: SPACE["2"],
      }}
    >
      <If when={appMode() === "solo"}>
        <RailIconButton
          testID="rail-new-session-btn"
          icon="circle-plus"
          label={tr("solo.newSession")}
          shortcut="C"
          onPress={() => {
            railPanelStore.closeAll();
            createSoloSession();
          }}
        />
      </If>
      <RailIconButton
        testID="rail-search-btn"
        icon="search"
        label={tr("solo.searchPlaceholder")}
        shortcut="Mod+K"
        onPress={() => {
          railPanelStore.closeAll();
          toggleCommandPalette();
        }}
      />

      <View
        style={{
          width: 22,
          height: 1,
          marginVertical: 7,
          flexShrink: 0,
          backgroundColor: themeColor("sidebar-border", tokens().sidebarBorder),
        }}
      />

      <If when={appMode() === "solo"}>
        <Scroll
          testID="rail-pinned-scroll"
          scrollbar={false}
          style={{ width: "100%", flexShrink: 1, minHeight: 0 }}
          contentStyle={{ alignItems: "center", gap: 3 }}
        >
          <Each of={orderedPinned()} key={(s) => s.id}>
            {(sess, idx) => {
              const lamp = () => resolveSessionLamp(sess().id, lamps());
              const active = () => isActive(sess().id);
              const hovered = () => hoveredTileId() === sess().id;
              const shouldBreathe = () => lamp().running && !reduceMotion();
              const displayTitle = () => sess().title.trim() || tr("sidebar.rail.unnamedSession");
              const tileTop = () => 46 + 12 + 36 + 3 + 36 + 15 + idx() * 54;

              return (
                <View
                  style={{ width: "100%", flexShrink: 0 }}
                  onMouseEnter={() => {
                    hoveredTileId.set(sess().id);
                    railPreviewState.set({ sessionId: sess().id, anchorTop: tileTop() });
                  }}
                  onMouseLeave={() => {
                    if (hoveredTileId() === sess().id) hoveredTileId.set(null);
                    if (railPreviewState()?.sessionId === sess().id) {
                      railPreviewState.set(null);
                    }
                  }}
                >
                  <Button
                    testID={`rail-pinned-${sess().id}`}
                    accessibilityLabel={displayTitle()}
                    accessibilityState={{ selected: active() }}
                    onPress={() => {
                      railPreviewState.set(null);
                      railPanelStore.closeAll();
                      selectSoloSession(sess().id);
                    }}
                    style={{
                      width: "100%",
                      flexShrink: 0,
                      alignItems: "center",
                      gap: 2,
                      paddingVertical: 2,
                    }}
                  >
                    <View
                      style={{
                        position: "relative",
                        width: 36,
                        height: 36,
                        borderRadius: RADIUS.full,
                        alignItems: "center",
                        justifyContent: "center",
                        borderWidth: active() ? 1 : 0,
                        borderColor: themeColor("sidebar-item-active-border", tokens().borderSubtle),
                        backgroundColor: active()
                          ? themeColor("sidebar-item-active", tokens().sidebarItemActive)
                          : hovered()
                            ? themeColor("sidebar-item-hover", tokens().sidebarItemHover)
                            : "transparent",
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
                          name="bot"
                          size={15}
                          color={
                            lamp().running
                              ? themeColor("status-bar-accent", tokens().warning)
                              : active()
                                ? themeColor(
                                    "sidebar-item-active-foreground",
                                    tokens().sidebarItemActiveFg,
                                  )
                                : themeColor("titlebar-icon", tokens().textSecondary)
                          }
                        />
                      </View>
                      <If when={lamp().dotTone !== null}>
                        <AttentionDot
                          testID={`rail-pinned-dot-${sess().id}`}
                          size={5}
                          tone={lamp().dotTone ?? "done"}
                          breathing
                          style={{ position: "absolute", right: 5, top: 5 }}
                        />
                      </If>
                    </View>
                    <Text
                      style={{
                        maxWidth: 56,
                        fontSize: FONT["10"],
                        lineHeight: 12,
                        fontWeight: active() ? WEIGHT.semibold : WEIGHT.medium,
                        color:
                          active() || hovered()
                            ? themeColor("foreground", tokens().textPrimary)
                            : themeColor("text-secondary", tokens().textSecondary),
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {pinnedTileLabel(displayTitle())}
                    </Text>
                  </Button>
                </View>
              );
            }}
          </Each>
        </Scroll>

        <If when={orderedPinned().length > 0}>
          <View
            style={{
              width: 22,
              height: 1,
              marginVertical: 7,
              flexShrink: 0,
              backgroundColor: themeColor("sidebar-border", tokens().sidebarBorder),
            }}
          />
        </If>
      </If>

      <RailIconButton
        testID="rail-projects-btn"
        icon="folder"
        label={tr("sidebar.rail.projects")}
        active={railPanelState().openSection === "projects"}
        running={appMode() === "solo" && projectsAgg().running}
        dotTone={appMode() === "solo" ? projectsAgg().dotTone : null}
        onMouseEnter={() => handleSectionEnter("projects")}
        onMouseLeave={() => railPanelStore.scheduleClose()}
        onPress={() => handleSectionPress("projects")}
      />
      <RailIconButton
        testID="rail-dialogues-btn"
        icon="message-circle"
        label={tr("sidebar.rail.dialogues")}
        active={railPanelState().openSection === "dialogues"}
        running={appMode() === "solo" && dialoguesAgg().running}
        dotTone={appMode() === "solo" ? dialoguesAgg().dotTone : null}
        onMouseEnter={() => handleSectionEnter("dialogues")}
        onMouseLeave={() => railPanelStore.scheduleClose()}
        onPress={() => handleSectionPress("dialogues")}
      />
    </View>
  );
}

/** Upstream `UserInfoSection` collapsed branch: a centred 32px round avatar in a 66px footer. */
export function SidebarRailFooter() {
  const tokens = () => activeTheme().tokens;
  return (
    <View style={{ height: 66, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
      <Button
        testID="rail-avatar-btn"
        tooltip={beatriceTooltip(tr("settings.title"), "Mod+,")}
        accessibilityLabel={tr("settings.title")}
        onPress={() => openSettingsAt("account")}
        style={{
          width: 32,
          height: 32,
          borderRadius: RADIUS.full,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
        }}
      >
        <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 32, height: 32, objectFit: "cover" }} />
      </Button>
    </View>
  );
}
