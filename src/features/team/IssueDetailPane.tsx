import { Scroll, Text, View, effect, signal } from "nsh";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { activeIssue } from "../../state/appStore";
import { runsByIssue } from "../../state/teamStore";
import { prsByIssue } from "../../state/teamWaveCStore";
import { FONT, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  IssueCommentComposer,
  IssueCommentsThread,
  type ReplyTargetInfo,
} from "./IssueCommentsSection";
import { IssueDetailHeaderAndEditor } from "./IssueDetailHeaderAndEditor";
import { IssueTimelineDeliverablesBlockersPanel } from "./IssueP1Sections";
import { IssueDetailP2Controls } from "./IssueP2Panels";
import { IssueSidebarSections } from "./IssueSidebarSections";
import { teamComposerPrefs } from "./issueDetailModel";

/**
 * Upstream `IssueDetailPage.tsx` orchestrator:
 *   - Scrollable issue body: Header + Find + Sidebar Customize + More menu + Status banners +
 *     Editable Title/Description (with 409 diff & 1500ms autosave) + Sidebar Sections +
 *     Timeline/Deliverables/Blockers + P2 Controls + Threaded Comments & Minimap
 *   - Sticky-bottom (or inline) RichEditor `IssueCommentComposer` governed by `teamComposerPrefs().sticky`
 */
export function IssueDetailPane() {
  const tokens = () => activeTheme().tokens;
  const extrasOpen = signal(false);
  const replyTarget = signal<ReplyTargetInfo | null>(null);

  let prevIssueId = "";
  effect(() => {
    const id = activeIssue()?.id ?? "";
    if (id === prevIssueId) return;
    prevIssueId = id;
    replyTarget.set(null);
  });

  return (
    <View
      style={{
        flex: 1.35,
        minHeight: 0,
        minWidth: 260,
        overflow: "hidden",
      }}
    >
      <If
        when={activeIssue()}
        else={
          <View
            testID="team-issue-detail-empty"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              gap: SPACE["2"],
              padding: SPACE["6"],
            }}
          >
            <Icon name="inbox" size={24} color={themeColor("text-tertiary", tokens().textTertiary)} />
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {tr("team.detail.notFound")}
            </Text>
          </View>
        }
      >
        {(issue) => (
          <View
            testID="team-issue-detail"
            style={{ flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden" }}
          >
            <Scroll style={{ flex: 1, minHeight: 0, padding: SPACE["3.5"] }}>
              <View style={{ gap: SPACE["3.5"], width: "100%", minWidth: 0, maxWidth: 800 }}>
                <IssueDetailHeaderAndEditor
                  issue={issue}
                  extrasOpen={extrasOpen}
                  onToggleExtras={() => extrasOpen.set(!extrasOpen())}
                />

                <IssueSidebarSections issue={issue} extrasOpen={extrasOpen} />

                <IssueTimelineDeliverablesBlockersPanel
                  issueId={issue().id}
                  revision={issue().revision}
                />

                <IssueDetailP2Controls
                  issueId={issue().id}
                  firstCommentId={issue().comments?.[0]?.id}
                  firstCommentRevision={issue().comments?.[0]?.revision}
                  firstPrId={prsByIssue()[issue().id]?.[0]?.id}
                  firstRunId={runsByIssue()[issue().id]?.[0]?.id}
                  hideReactions
                />

                <IssueCommentsThread
                  issue={issue}
                  onReply={(target) => replyTarget.set(target)}
                />

                <If when={!teamComposerPrefs().sticky}>
                  <IssueCommentComposer
                    issue={issue}
                    replyTarget={replyTarget}
                    onClearReply={() => replyTarget.set(null)}
                  />
                </If>
              </View>
            </Scroll>

            <If when={teamComposerPrefs().sticky}>
              <View
                testID="team-comment-sticky-footer"
                style={{
                  borderTopWidth: 1,
                  borderColor: themeColor("border", tokens().borderSubtle),
                  backgroundColor: themeColor("surface", tokens().surface),
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["2"],
                }}
              >
                <View style={{ width: "100%", maxWidth: 800 }}>
                  <IssueCommentComposer
                    issue={issue}
                    replyTarget={replyTarget}
                    onClearReply={() => replyTarget.set(null)}
                    compact
                  />
                </View>
              </View>
            </If>
          </View>
        )}
      </If>
    </View>
  );
}
