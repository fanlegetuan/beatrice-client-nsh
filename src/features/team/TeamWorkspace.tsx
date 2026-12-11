import { Scroll, Text, View } from "nsh";
import {
  Button,
  RichEditor,
  StarterKit,
  TextView,
  createRichEditor,
  markdown,
  toggleList,
  toggleMark,
} from "nsh/base";
import { tr } from "../../i18n";
import {
  activeIssue,
  activeIssueId,
  activeSpace,
  activeTeamNav,
  leftSidebarCollapsed,
  openIssue,
  postTeamComment,
  sseState,
  teamCommentComposing,
  teamError,
  teamInbox,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamNavPage } from "../../transport/types";

const TOP_NAV: readonly TeamNavPage[] = ["inbox", "my-issues", "chat"];
const WORK_NAV: readonly TeamNavPage[] = ["goals", "issues", "projects", "autopilots"];
const AI_TEAM_NAV: readonly TeamNavPage[] = ["employees", "squads", "skills"];

export function TeamWorkspace() {
  const tokens = () => activeTheme().tokens;
  const commentEditor = createRichEditor({
    extensions: [StarterKit],
    plugins: [markdown()],
  });

  async function handlePostComment(): Promise<void> {
    const md = commentEditor.getMarkdown().trim() || commentEditor.getText().trim();
    if (!md) return;
    await postTeamComment(md);
    commentEditor.setContent("", "markdown");
  }

  function renderNavList(items: readonly TeamNavPage[]) {
    return (
      <Each of={items} key={(page) => page}>
        {(page) => (
          <Button
            testID={`team-nav-${page()}`}
            onPress={() => activeTeamNav.set(page())}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 7,
              borderRadius: 7,
              backgroundColor:
                activeTeamNav() === page() ? tokens().sidebarItemActive : "transparent",
              alignItems: "flex-start",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: activeTeamNav() === page() ? "600" : "400",
                color:
                  activeTeamNav() === page() ? tokens().sidebarItemActiveFg : tokens().textPrimary,
              }}
            >
              {tr(`team.nav.${page()}`)}
            </Text>
          </Button>
        )}
      </Each>
    );
  }

  const sseLabel = () => {
    const state = sseState();
    if (state === "open") return tr("team.sse.open");
    if (state === "closed") return tr("team.sse.closed");
    return tr("team.sse.demo");
  };

  const isInboxRoute = () =>
    activeTeamNav() === "inbox" ||
    activeTeamNav() === "my-issues" ||
    activeTeamNav() === "issues";

  return (
    <View testID="team-workspace" style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      <If when={!leftSidebarCollapsed()}>
        <View
          testID="team-left-sidebar"
          style={{
            width: 236,
            minHeight: 0,
            borderRightWidth: 1,
            borderColor: tokens().sidebarBorder,
            backgroundColor: withBackdropAlpha(tokens().sidebarBg, wallpaperMode(), "e0"),
            padding: 12,
            gap: 14,
          }}
        >
          <View
            style={{
              padding: 10,
              borderRadius: 8,
              backgroundColor: tokens().surfaceCard,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
              {activeSpace()?.name ?? tr("team.spaces")}
            </Text>
            <Text
              testID="team-sse-badge"
              style={{
                fontSize: 10,
                color: sseState() === "closed" ? tokens().warning : tokens().success,
              }}
            >
              {sseLabel()}
            </Text>
          </View>

          <View style={{ gap: 2 }}>{renderNavList(TOP_NAV)}</View>

          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 10 }}>
              {tr("team.group.work")}
            </Text>
            {renderNavList(WORK_NAV)}
          </View>

          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 10 }}>
              {tr("team.group.aiTeam")}
            </Text>
            {renderNavList(AI_TEAM_NAV)}
          </View>
        </View>
      </If>

      <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
        <If when={teamError()}>
          {(err) => (
            <View style={{ padding: 8, backgroundColor: tokens().surfaceCard }}>
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>
            </View>
          )}
        </If>

        <If
          when={isInboxRoute()}
          else={
            <View testID="team-route-panel" style={{ flex: 1, padding: 24, gap: 10 }}>
              <Text style={{ fontSize: 18, fontWeight: "700", color: tokens().textPrimary }}>
                {tr(`team.nav.${activeTeamNav()}`)}
              </Text>
              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                {`${activeSpace()?.name ?? "Team"} · ${sseLabel()}`}
              </Text>
            </View>
          }
        >
          <View style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
            <View
              testID="team-inbox-list"
              style={{
                width: 300,
                minHeight: 0,
                borderRightWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
                padding: 10,
                gap: 8,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr(`team.nav.${activeTeamNav()}`)}
              </Text>
              <Scroll style={{ flex: 1, minHeight: 0 }}>
                <View style={{ gap: 6 }}>
                  <Each of={teamInbox()} key={(entry) => entry.issue_id}>
                    {(entry) => (
                      <Button
                        testID={`team-inbox-item-${entry().issue_id}`}
                        onPress={() => {
                          void openIssue(entry().issue_id);
                        }}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor:
                            activeIssueId() === entry().issue_id
                              ? tokens().accentBg
                              : tokens().borderSubtle,
                          backgroundColor:
                            activeIssueId() === entry().issue_id
                              ? tokens().accentSoft
                              : tokens().surfaceCard,
                          alignItems: "flex-start",
                        }}
                      >
                        <View style={{ gap: 4 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                              {entry().identifier}
                            </Text>
                            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                              {entry().status_name}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                            {entry().title}
                          </Text>
                          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                            {entry().summary}
                          </Text>
                        </View>
                      </Button>
                    )}
                  </Each>
                </View>
              </Scroll>
            </View>

            <Scroll style={{ flex: 1, minHeight: 0, padding: 18 }}>
              <If when={activeIssue()}>
                {(issue) => (
                  <View testID="team-issue-detail" style={{ gap: 14, maxWidth: 780 }}>
                    <View style={{ gap: 4 }}>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                        {`${issue().identifier} · ${issue().status_name} · ${issue().assignee_name}`}
                      </Text>
                      <Text style={{ fontSize: 18, fontWeight: "700", color: tokens().textPrimary }}>
                        {issue().title}
                      </Text>
                    </View>

                    <View
                      style={{
                        padding: 14,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb"),
                      }}
                    >
                      <TextView
                        markdown={issue().description}
                        options={{ math: true, alerts: true }}
                        selectable
                      />
                    </View>

                    <View style={{ gap: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                        {tr("team.comments")}
                      </Text>
                      <Each of={issue().comments} key={(c) => c.id}>
                        {(comment) => (
                          <View
                            testID={`team-comment-${comment().id}`}
                            style={{
                              padding: 12,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: tokens().borderSubtle,
                              backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
                              gap: 6,
                            }}
                          >
                            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                                {comment().author_name}
                              </Text>
                              <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                                {comment().created_at}
                              </Text>
                            </View>
                            <TextView markdown={comment().content} selectable />
                          </View>
                        )}
                      </Each>
                    </View>

                    <View
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: tokens().borderDefault,
                        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "f0"),
                        gap: 8,
                      }}
                    >
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                        <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                          {tr("team.richEditor")}
                        </Text>
                        <View style={{ flexDirection: "row", gap: 4 }}>
                          <Button
                            testID="team-rich-bold"
                            onPress={() => commentEditor.run(toggleMark("bold"))}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 5,
                              backgroundColor: tokens().surfaceCard,
                            }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textPrimary }}>B</Text>
                          </Button>
                          <Button
                            testID="team-rich-italic"
                            onPress={() => commentEditor.run(toggleMark("italic"))}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 5,
                              backgroundColor: tokens().surfaceCard,
                            }}
                          >
                            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>I</Text>
                          </Button>
                          <Button
                            testID="team-rich-code"
                            onPress={() => commentEditor.run(toggleMark("code"))}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 5,
                              backgroundColor: tokens().surfaceCard,
                            }}
                          >
                            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{"</>"}</Text>
                          </Button>
                          <Button
                            testID="team-rich-list"
                            onPress={() => commentEditor.run(toggleList("bulletList", "listItem"))}
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 4,
                              borderRadius: 5,
                              backgroundColor: tokens().surfaceCard,
                            }}
                          >
                            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>List</Text>
                          </Button>
                        </View>
                      </View>

                      <If when={teamCommentComposing()}>
                        <Text testID="team-ime-indicator" style={{ fontSize: 11, color: tokens().info }}>
                          {tr("solo.imeComposing")}
                        </Text>
                      </If>

                      <View
                        style={{
                          minHeight: 88,
                          padding: 8,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                        }}
                      >
                        <RichEditor
                          testID="team-comment-editor"
                          editor={commentEditor}
                          placeholder={tr("team.commentPlaceholder")}
                          onCompositionChange={({ composing }) => teamCommentComposing.set(composing)}
                          style={{ minHeight: 72 }}
                        />
                      </View>

                      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                        <Button
                          testID="team-comment-seed-btn"
                          onPress={() => {
                            commentEditor.insertContent("确认 Windows IME 与 RichEditor 验证通过", "markdown");
                          }}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 7,
                            borderWidth: 1,
                            borderColor: tokens().borderDefault,
                            backgroundColor: tokens().surfaceCard,
                          }}
                        >
                          <Text style={{ fontSize: 12, color: tokens().textSecondary }}>插入示例文案</Text>
                        </Button>
                        <Button
                          testID="team-comment-submit-btn"
                          onPress={() => {
                            void handlePostComment();
                          }}
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 6,
                            borderRadius: 7,
                            backgroundColor: tokens().accentBg,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                            {tr("team.submitComment")}
                          </Text>
                        </Button>
                      </View>
                    </View>
                  </View>
                )}
              </If>
            </Scroll>
          </View>
        </If>
      </View>
    </View>
  );
}
