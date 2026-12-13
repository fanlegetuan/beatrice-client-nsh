/**
 * Team 1:1 Chat Message Stream & Empty-Chat Onboarding Starters (`M6:team/ChatWindow`).
 * Extracted from `EmployeeChatView.tsx` to keep every file < 1000 lines.
 */
import { Image, Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { MarkdownRenderer } from "../../components/chat/MarkdownRenderer";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeTeamNav,
  connectionMode,
  credentials,
  openIssue,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { manageChatQueueAction } from "../../state/teamP2Store";
import { chatMessagesById } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { retryIssueRun } from "../../transport/teamClient";
import type {
  TeamChatMessage,
  TeamChatSession,
  TeamEmployeeDetail,
} from "../../transport/types";
import { displayMentions } from "./issueDetailModel";
import {
  FALLBACK_STARTERS,
  splitChatIssueRef,
  type ChatBlockedReason,
  type ChatRunStage,
} from "./employeesChatModel";

export function ChatMessageStream(props: {
  activeChat: () => TeamChatSession | null;
  activeEmployee: () => TeamEmployeeDetail | undefined;
  messages: () => TeamChatMessage[];
  blocked: () => ChatBlockedReason;
  currentStage: () => ChatRunStage | null;
  predictionPrompt: () => string | null;
  onFillPrompt: (text: string) => void;
  onStopRun: () => void;
}) {
  const tokens = () => activeTheme().tokens;

  const starters = () => {
    const emp = props.activeEmployee();
    if (emp?.starters && emp.starters.length > 0) return emp.starters.slice(0, 3);
    return FALLBACK_STARTERS.map((k) => ({
      label: tr(`team.chat.starters.${k}.label`),
      prompt: tr(`team.chat.starters.${k}.prompt`),
    }));
  };

  return (
    <Scroll style={{ flex: 1, minHeight: 0, padding: SPACE["4"] }}>
      <If
        when={props.messages().length > 0 || Boolean(props.currentStage())}
        else={
          <View
            testID="team-chat-onboarding"
            style={{
              maxWidth: 640,
              alignSelf: "center",
              width: "100%",
              paddingVertical: SPACE["6"],
              alignItems: "center",
              gap: SPACE["3"],
            }}
          >
            <Image
              src={
                props.activeEmployee()?.engine === "codex"
                  ? BRAND_ASSETS.codexAvatar
                  : BRAND_ASSETS.beatriceAvatar
              }
              style={{ width: 48, height: 48, borderRadius: RADIUS.full }}
            />
            <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {props.activeEmployee()?.display_name ?? props.activeChat()?.employee_name ?? tr("team.chat.window.newChat")}
            </Text>
            <If when={Boolean(props.activeEmployee()?.description || props.activeEmployee()?.role)}>
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary), textAlign: "center" }}>
                {props.activeEmployee()?.description || props.activeEmployee()?.role || ""}
              </Text>
            </If>
            <View style={{ width: "100%", gap: SPACE["2"], marginTop: SPACE["2"] }}>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.chat.starters.title")}
              </Text>
              <Each of={starters()} key={(s) => s.label}>
                {(st, idx) => (
                  <Button
                    testID={`team-chat-starter-${idx()}`}
                    onPress={() => props.onFillPrompt(st().prompt)}
                    hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                    style={{
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["2.5"],
                      borderRadius: RADIUS.lg,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                      alignItems: "flex-start",
                      gap: SPACE["0.5"],
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {st().label}
                    </Text>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {st().prompt}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </View>
        }
      >
        <View style={{ gap: SPACE["2.5"], maxWidth: 880 }}>
          <Each of={props.messages()} key={(m) => m.id}>
            {(m) => {
              const split = () =>
                m().role === "user"
                  ? splitChatIssueRef(m().content)
                  : { ref: null, text: m().content };
              const hasFailure = () => Boolean(m().failure_reason && !m().failure_dismissed);
              return (
                <View
                  testID={`team-chat-msg-${m().role}`}
                  style={{
                    padding: SPACE["3"],
                    borderRadius: RADIUS.xl,
                    borderWidth: 1,
                    borderColor: hasFailure()
                      ? themeColor("error-border", tokens().destructive)
                      : themeColor("border-default", tokens().borderDefault),
                    backgroundColor:
                      m().role === "user"
                        ? withBackdropAlpha(themeColor("surface-chip", tokens().surfaceCard), wallpaperMode(), "eb")
                        : withBackdropAlpha(themeColor("surface-elevated", tokens().surfaceElevated), wallpaperMode(), "eb"),
                    gap: SPACE["1.5"],
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] }}>
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>
                      {m().author_name}
                    </Text>
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {m().created_at}
                    </Text>
                  </View>

                  {/* Leading issue chip on user message */}
                  <If when={Boolean(split().ref)}>
                    <Button
                      testID={`team-chat-issue-chip-${split().ref?.id ?? ""}`}
                      onPress={() => {
                        const issueRef = split().ref;
                        if (!issueRef) return;
                        void openIssue(issueRef.id);
                        activeTeamNav.set("issues");
                      }}
                      style={{
                        alignSelf: "flex-start",
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["0.5"],
                        borderRadius: RADIUS.full,
                        backgroundColor: themeColor("chat-input-chip-bg", tokens().accentSoft),
                        borderWidth: 1,
                        borderColor: themeColor("chat-input-chip-border", tokens().borderDefault),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {split().ref?.label ?? ""}
                      </Text>
                    </Button>
                  </If>

                  <MarkdownRenderer content={displayMentions(split().text)} />

                  {/* Structured failure card with Retry & Ignore */}
                  <If when={hasFailure()}>
                    <View
                      testID={`team-chat-failure-${m().id}`}
                      style={{
                        padding: SPACE["2.5"],
                        borderRadius: RADIUS.lg,
                        backgroundColor: themeColor("error-bg", tokens().surfaceCard),
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: SPACE["2"],
                        flexWrap: "wrap",
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
                        {`${tr("team.chat.failure.generic")} · ${m().failure_reason}`}
                      </Text>
                      <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                        <If when={Boolean(m().run_id) && !props.blocked()}>
                          <Button
                            testID={`team-chat-retry-${m().id}`}
                            onPress={() => {
                              const runId = m().run_id;
                              if (!runId) return;
                              if (connectionMode() === "real" && credentials()) {
                                void retryIssueRun(credentials()!, runId, false, refreshCurrentCredentials);
                              }
                              showToast({ title: tr("team.chat.failure.retry"), tone: "info" });
                            }}
                            style={{
                              paddingHorizontal: SPACE["2"],
                              paddingVertical: SPACE["1"],
                              borderRadius: RADIUS.md,
                              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                            }}
                          >
                            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                              {tr("team.chat.failure.retry")}
                            </Text>
                          </Button>
                        </If>
                        <Button
                          testID={`team-chat-dismiss-fail-${m().id}`}
                          onPress={() => {
                            const cid = props.activeChat()?.id;
                            if (!cid) return;
                            void manageChatQueueAction(
                              connectionMode(),
                              credentials(),
                              cid,
                              { kind: "dismiss-failure", messageId: m().id },
                              refreshCurrentCredentials,
                            );
                            chatMessagesById.update((map) => ({
                              ...map,
                              [cid]: (map[cid] ?? []).map((entry) =>
                                entry.id === m().id ? { ...entry, failure_dismissed: true } : entry,
                              ),
                            }));
                          }}
                          style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                            {tr("team.chat.failure.dismiss")}
                          </Text>
                        </Button>
                      </View>
                    </View>
                  </If>
                </View>
              );
            }}
          </Each>

          {/* Live Run Stage Banner */}
          <If when={Boolean(props.currentStage())}>
            <View
              testID="team-chat-live-stage"
              style={{
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["2"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr(`team.chat.stage.${props.currentStage() ?? "starting"}`)}
              </Text>
              <Button
                testID="team-chat-stop-btn"
                onPress={() => props.onStopRun()}
                style={{
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: themeColor("error-border", tokens().destructive),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                  {tr("team.chat.input.stop")}
                </Text>
              </Button>
            </View>
          </If>

          {/* Next-prompt prediction chip */}
          <If when={Boolean(props.predictionPrompt())}>
            <Button
              testID="team-chat-prediction-chip"
              onPress={() => props.onFillPrompt(props.predictionPrompt() ?? "")}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                alignSelf: "flex-start",
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {`${props.predictionPrompt() ?? ""}  [Tab]`}
              </Text>
            </Button>
          </If>
        </View>
      </If>
    </Scroll>
  );
}
