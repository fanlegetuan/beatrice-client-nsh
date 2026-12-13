/**
 * Unified Solo / Team Space switcher (`M6:team/ModeSwitcher`) aligned with upstream:
 *   - `client/apps/desktop/src/renderer/features/team/ModeSwitcher.tsx`
 *   - Expanded sidebar: single 36px (`h-9`) trigger row with current avatar + name + other-space unread badge + chevron
 *   - Collapsed sidebar (`compact`): 28×28 (`h-7 w-7`) avatar button with top-right compact unread badge
 *   - Dropdown menu (`minWidth: 224`): Solo item, Team spaces sorted pinned-first + account-scoped custom order,
 *     per-space pin/unpin (`PUT /team/v1/spaces/{id}/pin`), in-group reorder, and inline New Team Space creator.
 *
 * Deviation from upstream:
 *   - NSH lacks HTML5 drag-drop inside popovers, so in-group space reordering uses explicit Up/Down buttons
 *     operating on the exact same `reorderTeamSpacesWithinGroup` invariant and persisted `team.spaceOrder`.
 *   - Creating a new space uses an inline form inside the popover instead of a full-page onboarding route.
 */
import { Image, Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { TeamAvatarBadge, TeamUnreadBadge } from "../../features/team/TeamNavBits";
import {
  computeOtherSpacesUnread,
  reorderTeamSpacesWithinGroup,
  saveTeamSpaceOrder,
  sortTeamSpaces,
  teamSpaceOrder,
} from "../../features/team/teamShellModel";
import { openTeamOnboarding } from "../../features/team/teamOnboardingModel";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  activeTeamNav,
  appMode,
  createNewTeamSpace,
  spaces,
  switchActiveSpace,
  teamInbox,
  togglePinSpaceById,
} from "../../state/appStore";
import { inboxUnreadBySpace } from "../../state/teamP2Store";
import { deriveSpaceSlug, normalizeSpacePrefix } from "../../state/teamSpaceSettingsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamSpaceItem } from "../../transport/types";
import { BRAND_ASSETS } from "../BrandLockup";
import { Icon } from "../Icon";
import { AppPopover, beatriceTooltip, showToast } from "../ui";

export function ModeSwitcher(props: { compact?: boolean }) {
  const tokens = () => activeTheme().tokens;
  const menuOpen = signal(false);
  const showCreateForm = signal(false);
  const newSpaceName = signal("");
  const newSpacePrefix = signal("");
  const newSpaceError = signal<string | null>(null);
  const hoveredSpaceId = signal<string | null>(null);
  const pinningIds = signal<Record<string, boolean>>({});

  const isTeam = () => appMode() === "team";
  const currentSpaceId = () => (isTeam() ? activeSpaceId() || null : null);
  const currentSpace = () => (isTeam() ? activeSpace() : null);
  const sortedSpaces = () => sortTeamSpaces(spaces(), teamSpaceOrder());

  const mergedUnreadMap = (): Record<string, number> => {
    const map: Record<string, number> = { ...inboxUnreadBySpace() };
    const activeId = activeSpaceId();
    if (activeId) {
      map[activeId] = teamInbox().filter((item) => item.unread).length;
    }
    return map;
  };

  const otherUnread = () => computeOtherSpacesUnread(spaces(), currentSpaceId(), mergedUnreadMap());
  const currentTitle = () =>
    isTeam() ? (currentSpace()?.name ?? tr("team.switcher.team")) : tr("team.switcher.solo");

  const tooltipLines = () => {
    const unreadLines = otherUnread().breakdown.map((entry) =>
      trVars("team.switcher.unreadInSpace", { name: entry.name, count: entry.count }),
    );
    return props.compact ? [currentTitle(), ...unreadLines] : unreadLines;
  };

  const derivedSlug = () => deriveSpaceSlug(newSpaceName() || "new-space");

  function selectSolo(): void {
    appMode.set("solo");
    menuOpen.set(false);
    showCreateForm.set(false);
  }

  function selectSpace(space: TeamSpaceItem): void {
    const unreadMap = mergedUnreadMap();
    const spaceHasUnread = (unreadMap[space.id] ?? 0) > 0;
    const switchedFromDifferent = !isTeam() || activeSpaceId() !== space.id;
    appMode.set("team");
    if (activeSpaceId() !== space.id) {
      void switchActiveSpace(space.id);
    }
    // Upstream `ModeSwitcher.tsx:237`: spaces with unread notifications land directly in Inbox.
    if (switchedFromDifferent && spaceHasUnread) {
      activeTeamNav.set("inbox");
    }
    menuOpen.set(false);
    showCreateForm.set(false);
  }

  async function handleTogglePin(space: TeamSpaceItem): Promise<void> {
    if (pinningIds()[space.id]) return;
    pinningIds.set({ ...pinningIds(), [space.id]: true });
    try {
      const nextPinned = await togglePinSpaceById(space.id);
      const curOrder = teamSpaceOrder();
      if (nextPinned) {
        await saveTeamSpaceOrder([space.id, ...curOrder.filter((id) => id !== space.id)]);
      } else {
        await saveTeamSpaceOrder(curOrder.filter((id) => id !== space.id));
      }
      showToast({
        title: nextPinned ? tr("team.spacePinned") : tr("team.spaceUnpinned"),
        tone: "info",
      });
    } catch (err) {
      showToast({
        title: err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"),
        tone: "error",
      });
    } finally {
      const next = { ...pinningIds() };
      delete next[space.id];
      pinningIds.set(next);
    }
  }

  function handleReorderSpace(fromId: string, delta: -1 | 1): void {
    const list = sortedSpaces();
    const idx = list.findIndex((s) => s.id === fromId);
    const sibling = list[idx + delta];
    if (!sibling) return;
    const nextOrder = reorderTeamSpacesWithinGroup(spaces(), teamSpaceOrder(), fromId, sibling.id);
    if (nextOrder) void saveTeamSpaceOrder(nextOrder);
  }

  async function handleCreateSpace(): Promise<void> {
    newSpaceError.set(null);
    const res = await createNewTeamSpace({
      name: newSpaceName(),
      slug: derivedSlug(),
      issue_prefix: newSpacePrefix().trim()
        ? normalizeSpacePrefix(newSpacePrefix(), derivedSlug())
        : undefined,
    });
    if (!res.ok) {
      newSpaceError.set(res.error);
      return;
    }
    appMode.set("team");
    newSpaceName.set("");
    newSpacePrefix.set("");
    showCreateForm.set(false);
    menuOpen.set(false);
    showToast({ title: tr("team.spaceCreated"), description: res.space.name, tone: "success" });
  }

  const soloAvatar = () => (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: RADIUS.full,
        overflow: "hidden",
        flexShrink: 0,
      }}
    >
      <Image src={BRAND_ASSETS.accountAvatar} style={{ width: 24, height: 24, objectFit: "cover" }} />
    </View>
  );

  const triggerEl = () => (
    <Button
      testID={props.compact ? "mode-switcher-compact-trigger" : "mode-switcher-trigger"}
      accessibilityLabel={tr("team.switcher.label")}
      tooltip={
        tooltipLines().length > 0
          ? beatriceTooltip(tooltipLines().join("\n"), undefined, "bottom")
          : undefined
      }
      hoverStyle={{
        backgroundColor: props.compact
          ? themeColor("titlebar-button-hover", tokens().surfaceHover)
          : themeColor("sidebar-item-hover", tokens().sidebarItemHover),
      }}
      style={
        props.compact
          ? {
              position: "relative",
              width: 28,
              height: 28,
              borderRadius: RADIUS.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: menuOpen()
                ? themeColor("titlebar-button-hover", tokens().surfaceHover)
                : "transparent",
            }
          : {
              position: "relative",
              width: "100%",
              height: 36,
              paddingHorizontal: SPACE["2"],
              borderRadius: RADIUS.md,
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2"],
              backgroundColor: menuOpen()
                ? themeColor("sidebar-item-hover", tokens().sidebarItemHover)
                : "transparent",
            }
      }
    >
      <If when={isTeam()} else={soloAvatar()}>
        <TeamAvatarBadge name={currentSpace()?.name ?? "?"} kind="space" size="md" />
      </If>

      <If
        when={Boolean(props.compact)}
        else={
          <>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("sidebar-nav-text", tokens().textPrimary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {currentTitle()}
            </Text>
            <TeamUnreadBadge count={otherUnread().total} testID="mode-switcher-other-unread" />
            <Icon
              name="chevron-down"
              size={13}
              color={themeColor("sidebar-list-muted", tokens().textTertiary)}
            />
          </>
        }
      >
        <If when={otherUnread().total > 0}>
          <View style={{ position: "absolute", right: -4, top: -2 }}>
            <TeamUnreadBadge count={otherUnread().total} compact />
          </View>
        </If>
      </If>
    </Button>
  );

  return (
    <AppPopover
      open={menuOpen()}
      onOpenChange={({ open }) => {
        menuOpen.set(open);
        if (!open) {
          showCreateForm.set(false);
          newSpaceError.set(null);
        }
      }}
      placement="bottom"
      align="start"
      trigger={triggerEl()}
    >
      <View
        testID="mode-switcher-popover"
        style={{
          width: 252,
          padding: SPACE["1.5"],
          gap: SPACE["1"],
        }}
      >
        <Button
          testID="mode-switch-solo"
          onPress={selectSolo}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 32,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
          }}
        >
          {soloAvatar()}
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["13"],
              fontWeight: !isTeam() ? WEIGHT.medium : WEIGHT.normal,
              color: themeColor("text-primary", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {tr("team.switcher.solo")}
          </Text>
          <If when={!isTeam()}>
            <Icon name="check" size={14} color={themeColor("text-primary", tokens().textPrimary)} />
          </If>
        </Button>

        <View
          style={{
            height: 1,
            backgroundColor: themeColor("border-default", tokens().borderDefault),
            marginVertical: SPACE["0.5"],
          }}
        />

        <Text
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["0.5"],
            fontSize: FONT["11"],
            fontWeight: WEIGHT.semibold,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {tr("team.switcher.spaces")}
        </Text>

        <Scroll style={{ maxHeight: 240 }}>
          <View style={{ gap: 2 }}>
            <Each of={sortedSpaces()} key={(s) => s.id}>
              {(space, idx) => {
                const active = () => isTeam() && space().id === activeSpaceId();
                const unread = () => mergedUnreadMap()[space().id] ?? 0;
                const hovered = () => hoveredSpaceId() === space().id;
                const canMoveUp = () => {
                  const list = sortedSpaces();
                  const i = idx();
                  return i > 0 && Boolean(list[i - 1]?.pinned) === Boolean(space().pinned);
                };
                const canMoveDown = () => {
                  const list = sortedSpaces();
                  const i = idx();
                  return i < list.length - 1 && Boolean(list[i + 1]?.pinned) === Boolean(space().pinned);
                };

                return (
                  <View
                    onMouseEnter={() => hoveredSpaceId.set(space().id)}
                    onMouseLeave={() => {
                      if (hoveredSpaceId() === space().id) hoveredSpaceId.set(null);
                    }}
                    style={{
                      height: 32,
                      paddingLeft: SPACE["2"],
                      paddingRight: SPACE["1.5"],
                      borderRadius: RADIUS.md,
                      backgroundColor: hovered()
                        ? themeColor("surface-hover", tokens().surfaceHover)
                        : "transparent",
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["1"],
                    }}
                  >
                    <Button
                      testID={idx() === 0 ? "mode-switch-team" : `mode-switch-space-${space().id}`}
                      onPress={() => selectSpace(space())}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        height: "100%",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["2"],
                      }}
                    >
                      <TeamAvatarBadge name={space().name} kind="space" size="sm" />
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: FONT["13"],
                          fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                          color: themeColor("text-primary", tokens().textPrimary),
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {space().name}
                      </Text>
                      <If when={active()} else={<TeamUnreadBadge count={unread()} />}>
                        <Icon name="check" size={14} color={themeColor("text-primary", tokens().textPrimary)} />
                      </If>
                    </Button>

                    <If when={hovered() && canMoveUp()}>
                      <Button
                        testID={`team-space-up-${space().id}`}
                        accessibilityLabel={tr("team.switcher.moveUp")}
                        onPress={() => handleReorderSpace(space().id, -1)}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: RADIUS.sm,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon name="chevron-up" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                      </Button>
                    </If>

                    <If when={hovered() && canMoveDown()}>
                      <Button
                        testID={`team-space-down-${space().id}`}
                        accessibilityLabel={tr("team.switcher.moveDown")}
                        onPress={() => handleReorderSpace(space().id, 1)}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: RADIUS.sm,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Icon name="chevron-down" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                      </Button>
                    </If>

                    <Button
                      testID={
                        space().id === activeSpaceId() || idx() === 0
                          ? "team-pin-space-btn"
                          : `team-pin-space-${space().id}`
                      }
                      accessibilityLabel={trVars(
                        space().pinned ? "team.switcher.unpinSpace" : "team.switcher.pinSpace",
                        { name: space().name },
                      )}
                      onPress={() => void handleTogglePin(space())}
                      hoverStyle={{ backgroundColor: themeColor("surface-chip", tokens().surfaceElevated) }}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: RADIUS.sm,
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: space().pinned || hovered() ? 1 : 0.45,
                      }}
                    >
                      <Icon
                        name={space().pinned ? "pin-off" : "pin"}
                        size={13}
                        color={
                          space().pinned
                            ? themeColor("warning-fg", tokens().warning)
                            : themeColor("text-tertiary", tokens().textTertiary)
                        }
                      />
                    </Button>
                  </View>
                );
              }}
            </Each>
          </View>
        </Scroll>

        <View
          style={{
            height: 1,
            backgroundColor: themeColor("border-default", tokens().borderDefault),
            marginVertical: SPACE["0.5"],
          }}
        />

        <Button
          testID="team-new-space-btn"
          onPress={() => showCreateForm.set(!showCreateForm())}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 32,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
          }}
        >
          <Icon name="plus" size={15} color={themeColor("text-primary", tokens().textPrimary)} />
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.switcher.createSpace")}
          </Text>
        </Button>

        <Button
          testID="team-onboarding-wizard-btn"
          onPress={() => {
            menuOpen.set(false);
            showCreateForm.set(false);
            openTeamOnboarding(appMode());
          }}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 30,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
          }}
        >
          <Icon name="sparkles" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text
            style={{
              fontSize: FONT.xs,
              color: themeColor("text-secondary", tokens().textSecondary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {tr("team.onboarding.wizardBtn")}
          </Text>
        </Button>

        <If when={showCreateForm()}>
          <View
            testID="team-new-space-popover"
            style={{
              padding: SPACE["2"],
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              gap: SPACE["2"],
            }}
          >
            <Input
              testID="team-new-space-name"
              value={newSpaceName()}
              placeholder={tr("team.newSpaceNamePlaceholder")}
              onChange={({ value }) => newSpaceName.set(value)}
              onSubmit={() => void handleCreateSpace()}
              focusStyle={{ borderColor: themeColor("accent-cta-bg-pure", tokens().accentBg) }}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT.xs,
                color: themeColor("text-primary", tokens().textPrimary),
                placeholderColor: themeColor("text-tertiary", tokens().textTertiary),
              }}
            />
            <Input
              testID="team-new-space-prefix"
              value={newSpacePrefix()}
              placeholder={tr("team.newSpacePrefixPlaceholder")}
              onChange={({ value }) => newSpacePrefix.set(value)}
              onSubmit={() => void handleCreateSpace()}
              focusStyle={{ borderColor: themeColor("accent-cta-bg-pure", tokens().accentBg) }}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT.xs,
                color: themeColor("text-primary", tokens().textPrimary),
                placeholderColor: themeColor("text-tertiary", tokens().textTertiary),
              }}
            />
            <Text
              testID="team-new-space-slug"
              style={{ fontSize: FONT["10"], color: themeColor("text-tertiary", tokens().textTertiary) }}
            >
              {`slug: ${derivedSlug()}`}
            </Text>
            <If when={newSpaceError()}>
              {(err) => (
                <Text style={{ fontSize: FONT["11"], color: themeColor("error-fg", tokens().destructive) }}>
                  {err()}
                </Text>
              )}
            </If>
            <Button
              testID="team-new-space-submit"
              onPress={() => void handleCreateSpace()}
              style={{
                height: 30,
                borderRadius: RADIUS.md,
                backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  fontSize: FONT.xs,
                  fontWeight: WEIGHT.semibold,
                  color: themeColor("accent-pure-cta-fg", tokens().accentFg),
                }}
              >
                {tr("team.newSpaceCreate")}
              </Text>
            </Button>
          </View>
        </If>
      </View>
    </AppPopover>
  );
}
