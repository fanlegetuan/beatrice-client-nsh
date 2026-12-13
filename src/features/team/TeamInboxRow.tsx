/**
 * Team Inbox list row (`InboxRow`) aligned with upstream `components/listRow.ts`, `InboxSnooze.tsx`,
 * and `pages/InboxPage.tsx:353-546`.
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { AppPopover } from "../../components/ui";
import { currentLocale, tr } from "../../i18n";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamInboxEntry } from "../../transport/types";
import {
  formatInboxFailureLabel,
  formatInboxRelativeTime,
  formatInboxSnoozeTime,
  INBOX_COMPACT_ROW_HEIGHT,
  INBOX_ROW_HEIGHT,
  INBOX_SNOOZE_PRESETS,
  presetSnoozeTime,
  type InboxViewTab,
} from "./inboxModel";
import { TeamAvatarBadge } from "./TeamNavBits";

function issueStatusIconSpec(entry: TeamInboxEntry): { name: IconName; colorKey: BeatriceColorKey } {
  const cat = (entry.status_category ?? "").toLowerCase();
  const st = (entry.status_key ?? entry.status_name ?? "").toLowerCase();
  if (cat === "done" || st.includes("done") || st.includes("complete")) {
    return { name: "circle-check", colorKey: "card-status-done" };
  }
  if (cat === "cancelled" || cat === "closed" || st.includes("cancel")) {
    return { name: "circle-stop", colorKey: "text-tertiary" };
  }
  if (cat === "started" || st.includes("progress") || st.includes("review")) {
    return { name: "circle-dot", colorKey: "warning-fg" };
  }
  return { name: "circle-dashed", colorKey: "text-tertiary" };
}

export interface TeamInboxRowProps {
  entry: TeamInboxEntry;
  viewTab: InboxViewTab;
  selected: boolean;
  compact: boolean;
  activity: "running" | "queued" | null;
  hasMuteUndo: boolean;
  onSelect: (entry: TeamInboxEntry) => void;
  onArchiveOrRestore: (entry: TeamInboxEntry) => void;
  onSnooze: (entry: TeamInboxEntry, until: string | null) => void;
  onToggleRead: (entry: TeamInboxEntry, markRead: boolean) => void;
  onMuteArchive: (entry: TeamInboxEntry) => void;
  onUndoMute: (entry: TeamInboxEntry) => void;
}

export function TeamInboxRow(props: TeamInboxRowProps) {
  const tokens = () => activeTheme().tokens;
  const hovered = signal(false);
  const snoozeOpen = signal(false);
  const menuOpen = signal(false);

  const unread = () => props.entry.unread && props.viewTab === "inbox";
  const showActions = () => hovered() || snoozeOpen() || menuOpen() || props.hasMuteUndo;
  const statusSpec = () => issueStatusIconSpec(props.entry);
  const displayTime = () =>
    props.entry.snoozed_until
      ? formatInboxSnoozeTime(props.entry.snoozed_until, currentLocale())
      : formatInboxRelativeTime(props.entry.updated_at);
  const secondaryText = () =>
    props.entry.failed ? formatInboxFailureLabel(props.entry.failure_text) : props.entry.summary;

  return (
    <View
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        position: "relative",
        height: props.compact ? INBOX_COMPACT_ROW_HEIGHT : INBOX_ROW_HEIGHT,
        paddingHorizontal: SPACE["2"],
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: props.selected
          ? themeColor("border-default", tokens().borderDefault)
          : "transparent",
        backgroundColor: props.selected
          ? themeColor("surface-chip", tokens().surfaceElevated)
          : showActions()
            ? themeColor("surface-hover", tokens().surfaceHover)
            : "transparent",
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["2.5"],
      }}
    >
      <Button
        testID={`team-inbox-item-${props.entry.issue_id}`}
        onPress={() => props.onSelect(props.entry)}
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2.5"],
        }}
      >
        <View style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <TeamAvatarBadge
            name={props.entry.actor_name || props.entry.identifier}
            kind={props.entry.actor_type === "employee" ? "employee" : "member"}
            size={props.compact ? "md" : "lg"}
          />
        </View>

        <View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: props.compact ? 0 : 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
            <If when={props.compact}>
              <Icon
                name={statusSpec().name}
                size={13}
                color={themeColor(statusSpec().colorKey, tokens().textTertiary)}
              />
            </If>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT.sm,
                fontWeight: unread() ? WEIGHT.semibold : WEIGHT.medium,
                color: themeColor("text-primary", tokens().textPrimary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {props.entry.title}
            </Text>
            <If when={props.compact && Boolean(props.entry.failed)}>
              <Icon name="circle-alert" size={13} color={themeColor("error-fg", tokens().destructive)} />
            </If>
            <If when={props.compact && Boolean(props.activity)}>
              <Icon
                name={props.activity === "running" ? "circle-dot" : "clock-3"}
                size={12}
                color={
                  props.activity === "running"
                    ? themeColor("warning-fg", tokens().warning)
                    : themeColor("text-tertiary", tokens().textTertiary)
                }
              />
            </If>
            <If when={!showActions() && unread()}>
              <View style={{ width: 16, height: 16, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <View
                  testID={`team-inbox-unread-dot-${props.entry.issue_id}`}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: RADIUS.full,
                    backgroundColor: props.entry.failed
                      ? themeColor("card-status-error", tokens().destructive)
                      : themeColor("card-status-done", tokens().success),
                  }}
                />
              </View>
            </If>
            <If when={props.compact && !showActions() && Boolean(displayTime())}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary), flexShrink: 0 }}>
                {displayTime()}
              </Text>
            </If>
          </View>

          <If when={!props.compact}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
              <Icon
                name={statusSpec().name}
                size={12}
                color={themeColor(statusSpec().colorKey, tokens().textTertiary)}
              />
              <If when={Boolean(props.entry.failed)}>
                <View
                  testID={`team-inbox-failed-${props.entry.issue_id}`}
                  style={{
                    paddingHorizontal: 4,
                    borderRadius: RADIUS.sm,
                    backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("error-fg", tokens().destructive) }}>
                    {tr("team.inbox.list.failedBadge")}
                  </Text>
                </View>
              </If>
              <Text
                style={{
                  fontSize: FONT.xs,
                  color: unread()
                    ? themeColor("text-secondary", tokens().textSecondary)
                    : themeColor("text-tertiary", tokens().textTertiary),
                  flexShrink: 0,
                }}
              >
                {props.entry.identifier}
              </Text>
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT.xs,
                  color: unread()
                    ? themeColor("text-secondary", tokens().textSecondary)
                    : themeColor("text-tertiary", tokens().textTertiary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {secondaryText()}
              </Text>
              <If when={Boolean(props.activity)}>
                <Text
                  style={{
                    fontSize: FONT["11"],
                    fontWeight: WEIGHT.medium,
                    color:
                      props.activity === "running"
                        ? themeColor("warning-fg", tokens().warning)
                        : themeColor("text-tertiary", tokens().textTertiary),
                    flexShrink: 0,
                  }}
                >
                  {props.activity === "running"
                    ? tr("team.inbox.list.activityRunning")
                    : tr("team.inbox.list.activityQueued")}
                </Text>
              </If>
              <If when={Boolean(displayTime())}>
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary), flexShrink: 0 }}>
                  {displayTime()}
                </Text>
              </If>
            </View>
          </If>
        </View>
      </Button>

      <If when={showActions()}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2, flexShrink: 0 }}>
          <If when={props.hasMuteUndo}>
            <Button
              testID={`team-inbox-mute-undo-${props.entry.issue_id}`}
              onPress={() => props.onUndoMute(props.entry)}
              style={{
                paddingHorizontal: 5,
                paddingVertical: 2,
                borderRadius: RADIUS.sm,
                backgroundColor: themeColor("surface-chip", tokens().accentSoft),
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.inbox.toast.undo")}
              </Text>
            </Button>
          </If>

          <If when={props.viewTab !== "archived"}>
            <AppPopover
              open={snoozeOpen()}
              onOpenChange={({ open }) => snoozeOpen.set(open)}
              placement="bottom"
              align="end"
              trigger={
                <Button
                  testID={`team-inbox-snooze-${props.entry.issue_id}`}
                  accessibilityLabel={tr(props.viewTab === "snoozed" ? "team.inbox.snooze.change" : "team.inbox.snooze.action")}
                  hoverStyle={{ backgroundColor: themeColor("surface-chip", tokens().surfaceElevated) }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: RADIUS.sm,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="clock-3" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                </Button>
              }
            >
              <View testID={`team-inbox-snooze-menu-${props.entry.issue_id}`} style={{ width: 184, padding: SPACE["1"], gap: 2 }}>
                <Each of={INBOX_SNOOZE_PRESETS} key={(p) => p.key}>
                  {(preset) => (
                    <Button
                      testID={`team-inbox-snooze-opt-${preset().key}`}
                      onPress={() => {
                        snoozeOpen.set(false);
                        props.onSnooze(
                          props.entry,
                          presetSnoozeTime(new Date(), preset().hours, preset().days),
                        );
                      }}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      style={{
                        height: 28,
                        paddingHorizontal: SPACE["2"],
                        borderRadius: RADIUS.sm,
                        flexDirection: "row",
                        alignItems: "center",
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr(`team.inbox.snooze.${preset().key}`)}
                      </Text>
                    </Button>
                  )}
                </Each>
                <If when={props.viewTab === "snoozed"}>
                  <Button
                    testID={`team-inbox-snooze-return-${props.entry.issue_id}`}
                    onPress={() => {
                      snoozeOpen.set(false);
                      props.onSnooze(props.entry, null);
                    }}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      height: 28,
                      paddingHorizontal: SPACE["2"],
                      borderRadius: RADIUS.sm,
                      flexDirection: "row",
                      alignItems: "center",
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("team.inbox.snooze.returnNow")}
                    </Text>
                  </Button>
                </If>
              </View>
            </AppPopover>
          </If>

          <Button
            testID={`team-inbox-archive-${props.entry.issue_id}`}
            accessibilityLabel={tr(props.viewTab === "archived" ? "team.inbox.context.unarchive" : "team.inbox.context.archive")}
            onPress={() => props.onArchiveOrRestore(props.entry)}
            hoverStyle={{ backgroundColor: themeColor("surface-chip", tokens().surfaceElevated) }}
            style={{
              width: 24,
              height: 24,
              borderRadius: RADIUS.sm,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name={props.viewTab === "archived" ? "archive-restore" : "archive"}
              size={14}
              color={themeColor("text-secondary", tokens().textSecondary)}
            />
          </Button>

          <AppPopover
            open={menuOpen()}
            onOpenChange={({ open }) => menuOpen.set(open)}
            placement="bottom"
            align="end"
            trigger={
              <Button
                testID={`team-inbox-row-menu-${props.entry.issue_id}`}
                accessibilityLabel={tr("team.inbox.list.actionsAria")}
                hoverStyle={{ backgroundColor: themeColor("surface-chip", tokens().surfaceElevated) }}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: RADIUS.sm,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="more-horizontal" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
              </Button>
            }
          >
            <View style={{ width: 196, padding: SPACE["1"], gap: 2 }}>
              <Button
                onPress={() => {
                  menuOpen.set(false);
                  props.onSelect(props.entry);
                }}
                hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                style={{ height: 28, paddingHorizontal: SPACE["2"], borderRadius: RADIUS.sm, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
              >
                <Icon name="arrow-up-right" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.inbox.context.open")}
                </Text>
              </Button>
              <If when={props.viewTab === "inbox"}>
                <Button
                  testID={`team-inbox-unread-${props.entry.issue_id}`}
                  onPress={() => {
                    menuOpen.set(false);
                    props.onToggleRead(props.entry, props.entry.unread);
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{ height: 28, paddingHorizontal: SPACE["2"], borderRadius: RADIUS.sm, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
                >
                  <Icon name={props.entry.unread ? "check" : "circle-dot"} size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr(props.entry.unread ? "team.inbox.context.markRead" : "team.inbox.context.markUnread")}
                  </Text>
                </Button>
              </If>
              <If when={props.viewTab !== "archived" && Boolean(props.entry.can_unsubscribe_archive)}>
                <Button
                  testID={`team-inbox-mute-${props.entry.issue_id}`}
                  onPress={() => {
                    menuOpen.set(false);
                    props.onMuteArchive(props.entry);
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{ height: 28, paddingHorizontal: SPACE["2"], borderRadius: RADIUS.sm, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
                >
                  <Icon name="bell-off" size={13} color={themeColor("warning-fg", tokens().warning)} />
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {tr("team.inbox.context.unsubscribeArchive")}
                  </Text>
                </Button>
              </If>
            </View>
          </AppPopover>
        </View>
      </If>
    </View>
  );
}
