/**
 * EmptyState — Right Sidebar welcome placeholder when no tabs are open (F1 · v2 Welcome style).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/EmptyState.tsx`
 */
import { reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import { FONT, MOTION, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

export interface EmptyStateProps {
  onAddFileTab: () => void;
  onAddSideChatTab: () => void;
  onAddReviewTab: () => void;
  onAddSubagentsTab: () => void;
  onAddBackgroundTasksTab: () => void;
  onAddBrowserTab: () => void;
  onAddTerminalTab: () => void;
  hideTerminalAction?: boolean;
}

export function EmptyState(props: EmptyStateProps) {
  const tokens = () => activeTheme().tokens;

  return (
    <Scroll
      testID="rsb-empty-state"
      style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      contentStyle={{
        alignItems: "flex-start",
        gap: SPACE["8"],
        paddingHorizontal: SPACE["10"],
        paddingTop: SPACE["16"],
        paddingBottom: SPACE["8"],
      }}
    >
      <View style={{ width: "100%", gap: SPACE["2"] }}>
        <Text
          style={{
            fontSize: FONT["11"],
            fontWeight: "600",
            letterSpacing: 0.88,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {tr("rightSidebar.tabs.empty.eyebrow").toUpperCase()}
        </Text>
        <Text
          style={{
            fontSize: FONT["20"],
            fontWeight: "600",
            lineHeight: 25,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("rightSidebar.tabs.empty.title")}
        </Text>
        <Text
          style={{
            fontSize: FONT["13"],
            lineHeight: 20,
            color: themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {tr("rightSidebar.tabs.empty.desc")}
        </Text>
      </View>

      <View style={{ width: "100%" }}>
        <EmptyActionRow
          testID="rsb-empty-open-files"
          icon="folder-open"
          label={tr("rightSidebar.tabs.empty.openFile")}
          sub={tr("rightSidebar.tabs.empty.fileSub")}
          onPress={props.onAddFileTab}
        />
        <EmptyActionRow
          testID="rsb-empty-open-sidechat"
          icon="messages-square"
          label={tr("rightSidebar.tabs.empty.openSideChat")}
          sub={tr("rightSidebar.tabs.empty.sideChatSub")}
          onPress={props.onAddSideChatTab}
        />
        <EmptyActionRow
          testID="rsb-empty-open-review"
          icon="file-diff"
          label={tr("rightSidebar.tabs.empty.openReview")}
          sub={tr("rightSidebar.tabs.empty.reviewSub")}
          onPress={props.onAddReviewTab}
        />
        <EmptyActionRow
          testID="rsb-empty-open-subagents"
          icon="bot"
          label={tr("rightSidebar.tabs.empty.openSubagents")}
          sub={tr("rightSidebar.tabs.empty.subagentsSub")}
          onPress={props.onAddSubagentsTab}
        />
        <EmptyActionRow
          testID="rsb-empty-open-tasks"
          icon="list-todo"
          label={tr("rightSidebar.tabs.empty.openBackgroundTasks")}
          sub={tr("rightSidebar.tabs.empty.backgroundTasksSub")}
          onPress={props.onAddBackgroundTasksTab}
        />
        <EmptyActionRow
          testID="rsb-empty-open-browser"
          icon="globe"
          label={tr("rightSidebar.tabs.empty.openBrowser")}
          sub={tr("rightSidebar.tabs.empty.browserSub")}
          onPress={props.onAddBrowserTab}
        />
        <If when={!props.hideTerminalAction}>
          <EmptyActionRow
            testID="rsb-empty-open-terminal"
            icon="terminal"
            label={tr("rightSidebar.tabs.empty.openTerminal")}
            sub={tr("rightSidebar.tabs.empty.terminalSub")}
            onPress={props.onAddTerminalTab}
          />
        </If>
      </View>

      <Text
        style={{
          paddingHorizontal: SPACE["1"],
          fontSize: FONT["11"],
          color: themeColor("text-tertiary", tokens().textTertiary),
        }}
      >
        {tr("rightSidebar.tabs.empty.addMoreHint")}
      </Text>
    </Scroll>
  );
}

function EmptyActionRow(props: {
  testID: string;
  icon: IconName;
  label: string;
  sub: string;
  onPress: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const hovered = signal(false);

  return (
    <View
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{ width: "100%" }}
    >
      <Button
        testID={props.testID}
        onPress={props.onPress}
        hoverStyle={{
          backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
        }}
        style={{
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["3.5"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["1"],
          paddingVertical: SPACE["3"],
        }}
      >
        <Icon
          name={props.icon}
          size={16}
          color={themeColor("text-secondary", tokens().textSecondary)}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text
            style={{
              fontSize: FONT.sm,
              fontWeight: "500",
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          >
            {props.label}
          </Text>
          <Text
            style={{
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
            }}
          >
            {props.sub}
          </Text>
        </View>
        <View
          style={{
            transform: [{ translateX: hovered() && !reduceMotion() ? 2 : 0 }],
            transitionProperty: reduceMotion() ? undefined : "transform",
            transitionDuration: reduceMotion() ? 0 : MOTION.fast,
            transitionTimingFunction: MOTION.easeMove,
          }}
        >
          <Icon
            name="chevron-right"
            size={14}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
        </View>
      </Button>
    </View>
  );
}
