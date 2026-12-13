/**
 * Shared Team navigation & inbox primitives matching upstream:
 *   - `features/team/NavBits.tsx` (`TeamUnreadBadge`)
 *   - `features/team/inbox/EmptyState.tsx` (`TeamEmptyState`, `TeamNoMatches`)
 *   - `features/team/components/listRow.ts` (`TeamAvatarBadge`)
 */
import { Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { formatUnreadCount, TEAM_UNREAD_BADGE_MAX, TEAM_UNREAD_BADGE_SIZE } from "./teamShellModel";

/**
 * Upstream `NavBits.tsx:35-60`: solid 18px pill unread badge (`accent-cta-bg-pure` / `accent-pure-cta-fg`);
 * when placed inside an active nav row, `inverted` flips to `sidebar-item-active-foreground` bg + `sidebar-item-active` fg.
 */
export function TeamUnreadBadge(props: {
  count: number;
  inverted?: boolean;
  max?: number;
  compact?: boolean;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const label = () => formatUnreadCount(props.count, props.max ?? TEAM_UNREAD_BADGE_MAX);
  const size = () => (props.compact ? 14 : TEAM_UNREAD_BADGE_SIZE);

  return (
    <If when={Boolean(label())}>
      <View
        testID={props.testID}
        style={{
          height: size(),
          minWidth: size(),
          paddingHorizontal: props.compact ? SPACE["1"] : SPACE["1.5"],
          borderRadius: RADIUS.full,
          backgroundColor: props.inverted
            ? themeColor("sidebar-item-active-foreground", tokens().sidebarItemActiveFg)
            : themeColor("accent-cta-bg-pure", tokens().accentBg),
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Text
          style={{
            fontSize: props.compact ? FONT["10"] : FONT["11"],
            fontWeight: WEIGHT.semibold,
            lineHeight: size(),
            color: props.inverted
              ? themeColor("sidebar-item-active", tokens().sidebarItemActive)
              : themeColor("accent-pure-cta-fg", tokens().accentFg),
          }}
        >
          {label()}
        </Text>
      </View>
    </If>
  );
}

/**
 * Compact avatar badge for Team actors (member/employee/system) and spaces.
 * Sizes match upstream `listRow.ts:15,35-38`: `sm` (18px), `md` (24px), `lg` (32px).
 */
export function TeamAvatarBadge(props: {
  name: string;
  kind?: "space" | "member" | "employee" | "system";
  size?: "sm" | "md" | "lg";
}) {
  const tokens = () => activeTheme().tokens;
  const px = () => (props.size === "sm" ? 18 : props.size === "md" ? 24 : 32);
  const fontSize = () => (props.size === "sm" ? FONT["10"] : props.size === "md" ? FONT["11"] : FONT["13"]);
  const radius = () => (props.kind === "space" ? RADIUS.md : RADIUS.full);
  const initial = () => {
    const clean = (props.name || "?").trim();
    return clean ? clean.slice(0, 1).toUpperCase() : "?";
  };

  return (
    <View
      style={{
        width: px(),
        height: px(),
        borderRadius: radius(),
        backgroundColor:
          props.kind === "space"
            ? themeColor("accent-cta-bg-pure", tokens().accentBg)
            : props.kind === "employee"
              ? themeColor("chat-input-chip-bg", tokens().surfaceElevated)
              : themeColor("surface-chip", tokens().surfaceElevated),
        borderWidth: props.kind === "space" ? 0 : 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <If
        when={props.kind === "employee"}
        else={
          <Text
            style={{
              fontSize: fontSize(),
              fontWeight: WEIGHT.semibold,
              color:
                props.kind === "space"
                  ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                  : themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {initial()}
          </Text>
        }
      >
        <Icon
          name="bot"
          size={props.size === "sm" ? 11 : props.size === "md" ? 13 : 16}
          color={themeColor("text-secondary", tokens().textSecondary)}
        />
      </If>
    </View>
  );
}

/**
 * Upstream `features/team/inbox/EmptyState.tsx:16-50` (`M6:team/InboxEmptyState`):
 * Centered circular icon (`64px` full / `48px` compact) + title + optional hint + action slot.
 */
export function TeamEmptyState(props: {
  icon: IconName;
  title: string;
  hint?: string;
  action?: JSX.Element;
  compact?: boolean;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const circleSize = () => (props.compact ? 48 : 64);
  const iconSize = () => (props.compact ? 22 : 28);

  return (
    <View
      testID={props.testID ?? "team-empty-state"}
      style={{
        flex: props.compact ? undefined : 1,
        minHeight: props.compact ? undefined : 240,
        paddingHorizontal: SPACE["6"],
        paddingVertical: props.compact ? 40 : 48,
        alignItems: "center",
        justifyContent: "center",
        gap: SPACE["3"],
      }}
    >
      <View
        style={{
          width: circleSize(),
          height: circleSize(),
          borderRadius: RADIUS.full,
          backgroundColor: themeColor("chat-input-chip-bg", tokens().surfaceElevated),
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon
          name={props.icon}
          size={iconSize()}
          strokeWidth={1.5}
          color={themeColor("cmd-palette-item-meta", tokens().textTertiary)}
        />
      </View>
      <Text
        style={{
          fontSize: FONT.base,
          fontWeight: WEIGHT.medium,
          color: themeColor("msg-assistant-text", tokens().textPrimary),
          textAlign: "center",
        }}
      >
        {props.title}
      </Text>
      <If when={Boolean(props.hint)}>
        <Text
          style={{
            maxWidth: 384,
            fontSize: FONT["13"],
            lineHeight: 19,
            color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
            textAlign: "center",
          }}
        >
          {props.hint ?? ""}
        </Text>
      </If>
      <If when={Boolean(props.action)}>
        <View style={{ marginTop: SPACE["1"], flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          {props.action}
        </View>
      </If>
    </View>
  );
}

/**
 * Upstream `features/team/inbox/EmptyState.tsx:56-92` (`NoMatches`):
 * Shown when filters/search hide all rows — offers only a Clear button, never Create.
 */
export function TeamNoMatches(props: {
  title: string;
  hint?: string;
  onReset?: () => void;
  hasFilters?: boolean;
  hasSearch?: boolean;
  resetTestID?: string;
  testID?: string;
}) {
  const tokens = () => activeTheme().tokens;
  const narrowed = () => Boolean(props.hasFilters || props.hasSearch);
  const resetLabel = () => {
    if (props.hasFilters && props.hasSearch) return tr("team.list.clearFiltersAndSearch");
    if (props.hasSearch) return tr("team.list.clearSearch");
    return tr("team.list.clearFilters");
  };

  return (
    <TeamEmptyState
      testID={props.testID ?? "team-no-matches"}
      compact
      icon="search-x"
      title={props.title}
      hint={props.hint}
      action={
        props.onReset && narrowed() ? (
          <Button
            testID={props.resetTestID ?? "team-no-matches-reset"}
            onPress={() => props.onReset?.()}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 28,
              paddingHorizontal: SPACE["2.5"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                fontWeight: WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            >
              {resetLabel()}
            </Text>
          </Button>
        ) : undefined
      }
    />
  );
}

/** Shared load-failed banner with retry button for Team directory pages (`LoadStates.tsx:LoadFailed`). */
export function TeamLoadErrorBanner(props: { error: string | null; onRetry?: () => void; testID?: string }) {
  const tokens = () => activeTheme().tokens;
  return (
    <If when={Boolean(props.error)}>
      <View
        testID={props.testID}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: SPACE["3"],
          paddingVertical: SPACE["2"],
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: themeColor("error-border", tokens().destructive),
          backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
          gap: SPACE["2"],
        }}
      >
        <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
          {props.error ?? ""}
        </Text>
        <If when={Boolean(props.onRetry)}>
          <Button
            onPress={() => props.onRetry?.()}
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.inbox.list.retry")}
            </Text>
          </Button>
        </If>
      </View>
    </If>
  );
}

