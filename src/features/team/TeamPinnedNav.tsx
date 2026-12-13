/**
 * Team sidebar Pinned section (`M6:team/PinnedNav`) aligned with upstream:
 *   - `client/apps/desktop/src/renderer/features/team/PinnedNav.tsx`
 *   - Type-specific icons (issue status circle, project icon, saved view layers)
 *   - Private project lock badge & issue unread dot (`card-status-done`)
 *   - Collapses beyond `PINNED_PREVIEW_LIMIT = 5` with per-space expand toggle
 *   - Unpin (`DELETE /team/v1/pins/{pinId}`) & reorder (`PUT /team/v1/spaces/{spaceId}/pins/reorder`, 1-based `pin_id`)
 *
 * Deviation from upstream:
 *   NSH lacks `@dnd-kit` HTML5 pointer drag-sort in sidebar rows; we provide explicit hover/focus
 *   Up/Down reorder buttons calling the exact same `PUT /pins/reorder` wire contract.
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { fetchSpacePins, unpinSpaceItem } from "../../transport/teamClient";
import { reorderSpacePins } from "../../transport/teamP2Client";
import type { AwbSessionCredentials, ConnectionMode, TeamPinRecord } from "../../transport/types";
import type { RefreshTokenFn } from "../../transport/nodeClient";
import {
  buildPinReorderWirePayload,
  movePinByDelta,
  PINNED_PREVIEW_LIMIT,
  sliceVisiblePins,
  TEAM_NAV_ICON_SIZE,
  TEAM_NAV_ROW_GAP,
  TEAM_NAV_ROW_HEIGHT,
  TEAM_NAV_ROW_PX,
} from "./teamShellModel";

function pinTypeIcon(pin: TeamPinRecord): { name: IconName; colorKey?: BeatriceColorKey } {
  if (pin.item_type === "view") return { name: "layers" };
  if (pin.item_type === "project") return { name: "folder-kanban" };
  const cat = (pin.status_category ?? "").toLowerCase();
  const status = (pin.status ?? "").toLowerCase();
  if (cat === "done" || status === "done" || status === "completed") {
    return { name: "circle-check", colorKey: "card-status-done" };
  }
  if (cat === "cancelled" || cat === "closed" || status === "cancelled") {
    return { name: "circle-stop", colorKey: "text-tertiary" };
  }
  if (cat === "started" || cat === "in_progress" || status.includes("progress") || status.includes("review")) {
    return { name: "circle-dot", colorKey: "warning-fg" };
  }
  return { name: "circle-dashed" };
}

export interface TeamPinnedNavProps {
  spaceId: string;
  pins: readonly TeamPinRecord[];
  activeIssueId?: string;
  activeNavPage?: string;
  mode: ConnectionMode;
  creds: AwbSessionCredentials | null;
  refreshToken?: RefreshTokenFn;
  onSelectPin: (pin: TeamPinRecord) => void;
  onPinsChange: (next: TeamPinRecord[]) => void;
}

export function TeamPinnedNav(props: TeamPinnedNavProps) {
  const tokens = () => activeTheme().tokens;
  // Upstream `PinnedNav.tsx:244-245`: expanded state scoped to the active spaceId (auto-resets on space switch).
  const expandedSpaceId = signal<string | null>(null);
  const hoveredPinId = signal<string | null>(null);
  const isExpanded = () => expandedSpaceId() === props.spaceId;
  const sliced = () => sliceVisiblePins(props.pins, isExpanded());

  const handleUnpin = (pin: TeamPinRecord) => {
    const prev = [...props.pins];
    const next = prev.filter((p) => p.id !== pin.id);
    props.onPinsChange(next);
    if (props.mode === "real" && props.creds && pin.pin_id) {
      const spId = props.spaceId;
      const creds = props.creds;
      void unpinSpaceItem(creds, pin.pin_id, props.refreshToken).catch((err) => {
        reportSilentError("team.pinnedNav.unpin", err);
        if (spId) {
          void fetchSpacePins(creds, spId, props.refreshToken)
            .then((fresh) => props.onPinsChange(fresh))
            .catch(() => props.onPinsChange(prev));
        }
      });
    }
  };

  const handleMove = (pinId: string, delta: -1 | 1) => {
    const prev = [...props.pins];
    const next = movePinByDelta(prev, pinId, delta, isExpanded());
    if (!next) return;
    props.onPinsChange(next);
    if (props.mode === "real" && props.creds && props.spaceId) {
      const spId = props.spaceId;
      const creds = props.creds;
      const payload = buildPinReorderWirePayload(next);
      void reorderSpacePins(creds, spId, payload, props.refreshToken).catch((err) => {
        reportSilentError("team.pinnedNav.reorder", err);
        void fetchSpacePins(creds, spId, props.refreshToken)
          .then((fresh) => props.onPinsChange(fresh))
          .catch(() => props.onPinsChange(prev));
      });
    }
  };

  return (
    <View testID="team-pinned-nav" style={{ gap: SPACE["0.5"] }}>
      <Each of={sliced().shown} key={(p) => p.id}>
        {(pin, index) => {
          const isActive = () =>
            (pin().item_type ?? "issue") === "issue" &&
            props.activeIssueId === pin().id &&
            (props.activeNavPage === "issues" || props.activeNavPage === "my-issues" || props.activeNavPage === "inbox");
          const isHovered = () => hoveredPinId() === pin().id;
          const iconSpec = () => pinTypeIcon(pin());
          const displayLabel = () => {
            const p = pin();
            if ((p.item_type ?? "issue") === "issue" && p.identifier && p.title) {
              return `${p.identifier} ${p.title}`;
            }
            return p.title || p.identifier || p.id;
          };

          return (
            <View
              onMouseEnter={() => hoveredPinId.set(pin().id)}
              onMouseLeave={() => {
                if (hoveredPinId() === pin().id) hoveredPinId.set(null);
              }}
              style={{
                height: TEAM_NAV_ROW_HEIGHT,
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: isActive()
                  ? themeColor("sidebar-item-active-border", tokens().borderDefault)
                  : "transparent",
                backgroundColor: isActive()
                  ? themeColor("sidebar-item-active", tokens().sidebarItemActive)
                  : isHovered()
                    ? themeColor("sidebar-item-hover", tokens().sidebarItemHover)
                    : "transparent",
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: TEAM_NAV_ROW_PX,
                paddingRight: SPACE["1.5"],
                gap: SPACE["1"],
              }}
            >
              <Button
                testID={`team-pin-nav-${pin().id}`}
                onPress={() => props.onSelectPin(pin())}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: "100%",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: TEAM_NAV_ROW_GAP,
                }}
              >
                <Icon
                  name={iconSpec().name}
                  size={TEAM_NAV_ICON_SIZE}
                  color={
                    iconSpec().colorKey
                      ? themeColor(iconSpec().colorKey!, tokens().textSecondary)
                      : isActive()
                        ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
                        : themeColor("sidebar-nav-text", tokens().textSecondary)
                  }
                />
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
                  <Text
                    style={{
                      flex: 1,
                      minWidth: 0,
                      fontSize: FONT.sm,
                      fontWeight: isActive() ? WEIGHT.medium : WEIGHT.normal,
                      color: isActive()
                        ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
                        : themeColor("sidebar-nav-text", tokens().textPrimary),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {displayLabel()}
                  </Text>
                  <If when={pin().item_type === "project" && pin().visibility === "private"}>
                    <Icon
                      name="lock"
                      size={11}
                      color={themeColor("sidebar-list-muted", tokens().textTertiary)}
                    />
                  </If>
                </View>
                <If when={Boolean(pin().unread) && !isHovered()}>
                  <View
                    testID={`team-pin-unread-${pin().id}`}
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: RADIUS.full,
                      backgroundColor: themeColor("card-status-done", tokens().success),
                      flexShrink: 0,
                    }}
                  />
                </If>
              </Button>

              <If when={isHovered()}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 }}>
                  <If when={index() > 0}>
                    <Button
                      testID={`team-pin-up-${pin().id}`}
                      accessibilityLabel={tr("team.switcher.moveUp")}
                      onPress={() => handleMove(pin().id, -1)}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: RADIUS.full,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="chevron-up" size={11} color={themeColor("sidebar-list-muted", tokens().textTertiary)} />
                    </Button>
                  </If>
                  <If when={index() < sliced().shown.length - 1}>
                    <Button
                      testID={`team-pin-down-${pin().id}`}
                      accessibilityLabel={tr("team.switcher.moveDown")}
                      onPress={() => handleMove(pin().id, 1)}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: RADIUS.full,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Icon name="chevron-down" size={11} color={themeColor("sidebar-list-muted", tokens().textTertiary)} />
                    </Button>
                  </If>
                  <Button
                    testID={`team-pin-unpin-${pin().id}`}
                    accessibilityLabel={tr("team.nav.unpin")}
                    tooltip={beatriceTooltip(tr("team.nav.unpin"), undefined, "right")}
                    onPress={() => handleUnpin(pin())}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: RADIUS.full,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="x" size={12} color={themeColor("sidebar-list-muted", tokens().textTertiary)} />
                  </Button>
                </View>
              </If>
            </View>
          );
        }}
      </Each>

      <If when={props.pins.length > PINNED_PREVIEW_LIMIT}>
        <Button
          testID="team-pins-expand-toggle"
          onPress={() => expandedSpaceId.set(isExpanded() ? null : props.spaceId)}
          hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().sidebarItemHover) }}
          style={{
            height: 28,
            paddingHorizontal: TEAM_NAV_ROW_PX,
            borderRadius: RADIUS.full,
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["13"],
              color: themeColor("sidebar-list-muted", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {isExpanded()
              ? tr("team.nav.showFewerPins")
              : trVars("team.nav.showMorePins", { count: props.pins.length - PINNED_PREVIEW_LIMIT })}
          </Text>
        </Button>
      </If>
    </View>
  );
}
