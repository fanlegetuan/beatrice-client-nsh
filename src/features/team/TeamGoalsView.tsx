/**
 * Team Goals List & Detail Drawer (`M6:team/GoalsPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/GoalsPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/goals/model.ts`
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  createGoalInSpace,
  credentials,
  refreshCurrentCredentials,
  toggleGoalInSpace,
} from "../../state/appStore";
import {
  loadRealTeamDomain,
  spaceGoals,
  teamGoalsError,
  teamIssuesLoading,
} from "../../state/teamStore";
import {
  goalCommentsById,
  goalRunsById,
  openGoalDetailAction,
  postGoalCommentAction,
  runGoalLifecycleAction,
  selectedGoalDetailId,
} from "../../state/teamWaveCStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import type { BeatriceColorKey } from "../../theme/generated-themes";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamGoalItem } from "../../transport/types";
import { TeamEmptyState } from "./TeamNavBits";
import { GoalAndProjectP2Controls } from "./TeamOrgP2Panels";
import { goalDaysUntil, groupGoals, isGoalHalted, type GoalGroupKey } from "./orgPagesModel";

function groupIcon(group: GoalGroupKey): {
  name: "circle-pause" | "circle-dot" | "check-circle-2" | "circle-stop";
  colorKey: BeatriceColorKey;
} {
  if (group === "paused") return { name: "circle-pause", colorKey: "card-status-awaiting" };
  if (group === "achieved") return { name: "check-circle-2", colorKey: "card-status-done" };
  if (group === "cancelled") return { name: "circle-stop", colorKey: "text-tertiary" };
  return { name: "circle-dot", colorKey: "accent-cta-bg-pure" };
}

export function TeamGoalsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const newGoalTitle = signal("");
  const goalCommentDraft = signal("");
  const activeGoal = () => spaceGoals().find((g) => g.id === selectedGoalDetailId()) ?? null;
  const groups = () => groupGoals(spaceGoals());

  async function handleCreateGoal(): Promise<void> {
    if (!newGoalTitle().trim()) return;
    await createGoalInSpace(newGoalTitle());
    newGoalTitle.set("");
  }

  return (
    <View style={{ gap: SPACE["3.5"] }}>
      {/* Header row + inline create */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          <Icon name="target" size={16} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.nav.goals")}
          </Text>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {String(spaceGoals().length)}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-goal-title"
            value={newGoalTitle()}
            placeholder={tr("team.newGoalPlaceholder")}
            onChange={({ value }) => newGoalTitle.set(value)}
            onSubmit={() => void handleCreateGoal()}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-new-goal-submit"
          onPress={() => void handleCreateGoal()}
          style={{
            paddingHorizontal: SPACE["3.5"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.newGoal")}
          </Text>
        </Button>
      </View>

      {/* Error banner */}
      <If when={Boolean(teamGoalsError())}>
        <View
          testID="team-goals-error"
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
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1 }}>
            {teamGoalsError() ?? ""}
          </Text>
          <If when={connectionMode() === "real" && Boolean(credentials()) && Boolean(activeSpaceId())}>
            <Button
              onPress={() => {
                const c = credentials();
                const sp = activeSpaceId();
                if (c && sp) void loadRealTeamDomain(c, sp, refreshCurrentCredentials);
              }}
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

      {/* Loading / Empty / Grouped Goal Sections (paused first -> running -> achieved -> cancelled) */}
      <If when={teamIssuesLoading() && spaceGoals().length === 0}>
        <View testID="team-goals-loading" style={{ ...props.cardStyle(), padding: SPACE["4"], alignItems: "center" }}>
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.inbox.list.loadingMore")}
          </Text>
        </View>
      </If>

      <If
        when={spaceGoals().length > 0}
        else={
          <If when={!teamIssuesLoading() && !teamGoalsError()}>
            <TeamEmptyState
              testID="team-goals-empty"
              icon="target"
              title={tr("team.org.goals.empty")}
              hint={tr("team.org.goals.emptyHint")}
            />
          </If>
        }
      >
        <View testID="team-goals-list" style={{ gap: SPACE["4"] }}>
          <Each of={groups()} key={(grp) => grp.group}>
            {(grp) => {
              const meta = () => groupIcon(grp().group);
              return (
                <View testID={`team-goals-group-${grp().group}`} style={{ gap: SPACE["1.5"] }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], paddingHorizontal: SPACE["1"] }}>
                    <Icon name={meta().name} size={14} color={themeColor(meta().colorKey, tokens().textSecondary)} />
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr(`team.org.goals.group.${grp().group}`)}
                    </Text>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {String(grp().goals.length)}
                    </Text>
                  </View>

                  <View
                    style={{
                      borderRadius: RADIUS.xl,
                      borderWidth: 1,
                      borderColor: themeColor("settings-theme-card-border", tokens().borderDefault),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Each of={grp().goals} key={(g) => g.id}>
                      {(g) => {
                        const goal = (): TeamGoalItem => g();
                        const halted = () => isGoalHalted(goal());
                        const evalInfo = () => goal().evaluated ?? null;
                        const pct = () =>
                          evalInfo() && evalInfo()!.total > 0
                            ? Math.round((evalInfo()!.met / evalInfo()!.total) * 100)
                            : Math.max(0, Math.min(100, goal().progress));
                        const dueDays = () => (goal().due_date ? goalDaysUntil(goal().due_date!) : null);
                        return (
                          <View
                            testID={`team-goal-${goal().id}`}
                            style={{
                              paddingHorizontal: SPACE["3.5"],
                              paddingVertical: SPACE["2.5"],
                              borderBottomWidth: 1,
                              borderColor: themeColor("border-default", tokens().borderDefault),
                              backgroundColor:
                                selectedGoalDetailId() === goal().id
                                  ? themeColor("surface-hover", tokens().surfaceHover)
                                  : "transparent",
                              gap: SPACE["1.5"],
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], flexWrap: "wrap" }}>
                              <View style={{ flex: 1, minWidth: 180, gap: SPACE["0.5"] }}>
                                <Text
                                  style={{
                                    fontSize: FONT.sm,
                                    fontWeight: WEIGHT.semibold,
                                    color: themeColor("text-primary", tokens().textPrimary),
                                    numberOfLines: 1,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {goal().title}
                                </Text>
                                <Text
                                  style={{
                                    fontSize: FONT.xs,
                                    color: themeColor("text-secondary", tokens().textSecondary),
                                    numberOfLines: 1,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {`${goal().owner_name} · ${
                                    evalInfo()
                                      ? trVars("team.org.goals.evalProgress", {
                                          met: String(evalInfo()!.met),
                                          total: String(evalInfo()!.total),
                                        })
                                      : `${pct()}%`
                                  }${goal().due_date ? ` · ${goal().due_date}` : ""}`}
                                </Text>
                              </View>

                              {/* Progress bar */}
                              <View style={{ width: 92, gap: SPACE["0.5"], flexShrink: 0 }}>
                                <View style={{ height: 5, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().borderSubtle), flexDirection: "row" }}>
                                  <View
                                    style={{
                                      flexGrow: Math.max(1, pct()),
                                      height: 5,
                                      borderRadius: RADIUS.full,
                                      backgroundColor:
                                        dueDays() !== null && dueDays()! < 0
                                          ? themeColor("error-fg", tokens().destructive)
                                          : themeColor("accent-cta-bg-pure", tokens().accentBg),
                                    }}
                                  />
                                  <View style={{ flexGrow: Math.max(0, 100 - pct()), height: 5 }} />
                                </View>
                              </View>

                              {/* Actions */}
                              <View style={{ flexDirection: "row", gap: SPACE["1.5"], flexShrink: 0 }}>
                                <Button
                                  testID={`team-goal-detail-btn-${goal().id}`}
                                  onPress={() =>
                                    void openGoalDetailAction(
                                      connectionMode(),
                                      credentials(),
                                      goal().id,
                                      refreshCurrentCredentials,
                                    )
                                  }
                                  style={{
                                    paddingHorizontal: SPACE["2"],
                                    paddingVertical: SPACE["1"],
                                    borderRadius: RADIUS.md,
                                    borderWidth: 1,
                                    borderColor: themeColor("border-default", tokens().borderDefault),
                                  }}
                                >
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                                    {tr("team.details")}
                                  </Text>
                                </Button>
                                <Button
                                  testID={`team-goal-toggle-${goal().id}`}
                                  onPress={() => void toggleGoalInSpace(goal().id, halted() ? "resume" : "pause")}
                                  style={{
                                    paddingHorizontal: SPACE["2.5"],
                                    paddingVertical: SPACE["1"],
                                    borderRadius: RADIUS.md,
                                    backgroundColor: themeColor("accent-soft", tokens().accentSoft),
                                  }}
                                >
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                                    {halted() ? tr("team.goalResume") : tr("team.goalPause")}
                                  </Text>
                                </Button>
                              </View>
                            </View>
                            <If when={Boolean(goal().summary)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                {goal().summary}
                              </Text>
                            </If>
                          </View>
                        );
                      }}
                    </Each>
                  </View>
                </View>
              );
            }}
          </Each>
        </View>
      </If>

      {/* Active Goal Detail Drawer */}
      <If when={activeGoal()}>
        {(goal) => {
          const runs = () => goalRunsById()[goal().id] ?? [];
          const comments = () => goalCommentsById()[goal().id] ?? [];
          return (
            <View testID="team-goal-detail-panel" style={{ ...props.cardStyle(), gap: SPACE["2.5"] }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${goal().title} (${goal().status})`}
                </Text>
                <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                  <Button
                    testID="team-goal-reopen-btn"
                    onPress={() =>
                      void runGoalLifecycleAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        goalId: goal().id,
                        action: "reopen",
                        refreshToken: refreshCurrentCredentials,
                      })
                    }
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("team.goalReopen")}
                    </Text>
                  </Button>
                  <Button
                    testID="team-goal-cancel-btn"
                    onPress={() =>
                      void runGoalLifecycleAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        goalId: goal().id,
                        action: "cancel",
                        refreshToken: refreshCurrentCredentials,
                      })
                    }
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      borderWidth: 1,
                      borderColor: themeColor("error-fg", tokens().destructive),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                      {tr("team.goalCancel")}
                    </Text>
                  </Button>
                </View>
              </View>

              <View style={{ gap: SPACE["1"] }}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.goalRuns")} (${runs().length})`}
                </Text>
                <Each of={runs()} key={(r) => r.id}>
                  {(r) => (
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {`• [${r().status}] ${r().summary} · ${r().created_at}`}
                    </Text>
                  )}
                </Each>
              </View>

              <View style={{ gap: SPACE["1.5"] }}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.comments")} (${comments().length})`}
                </Text>
                <Each of={comments()} key={(c) => c.id}>
                  {(c) => (
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`${c().author_name}: ${c().content} (${c().created_at})`}
                    </Text>
                  )}
                </Each>
                <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="team-goal-comment-input"
                      value={goalCommentDraft()}
                      placeholder={tr("team.goalCommentPlaceholder")}
                      onChange={({ value }) => goalCommentDraft.set(value)}
                      style={props.inputStyle()}
                    />
                  </View>
                  <Button
                    testID="team-goal-comment-submit"
                    onPress={() => {
                      void postGoalCommentAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        goalId: goal().id,
                        content: goalCommentDraft(),
                        refreshToken: refreshCurrentCredentials,
                      });
                      goalCommentDraft.set("");
                    }}
                    style={{
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["1.5"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                      {tr("team.submitComment")}
                    </Text>
                  </Button>
                </View>
              </View>
              <GoalAndProjectP2Controls mode="goal" targetId={goal().id} />
            </View>
          );
        }}
      </If>
    </View>
  );
}
