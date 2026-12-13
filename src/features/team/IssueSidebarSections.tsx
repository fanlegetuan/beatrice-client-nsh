import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  issuesById,
  openIssue,
  patchActiveIssue,
  postTeamComment,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { issueDeliverablesByIssue, issueDuplicatesByIssue } from "../../state/teamP1Store";
import { inspectTeamRunAction, loadPrDiffAction } from "../../state/teamP2Store";
import { spaceQuickActions } from "../../state/teamSpaceSettingsStore";
import {
  cancelIssueRunAction,
  retryIssueRunAction,
  runsByIssue,
  spaceIssues,
} from "../../state/teamStore";
import {
  createIssueWakeupAction,
  createSubIssueAction,
  deleteIssueWakeupAction,
  linkIssuePrAction,
  prsByIssue,
  runQuickActionOnIssueAction,
  setIssueMetaFieldAction,
  unlinkIssuePrAction,
  wakeupsByIssue,
} from "../../state/teamWaveCStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamIssueDetail } from "../../transport/types";
import { issueSidebarLayout, type IssueSidebarSectionId } from "./issueDetailModel";

/** Upstream `SidebarSectionHeader.tsx`: 36px (`h-9`) collapsible section bar with title, count, and chevron. */
export function SidebarSectionHeader(props: {
  testID?: string;
  title: string;
  count?: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <Button
      testID={props.testID}
      onPress={props.onToggle}
      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
      style={{
        height: SPACE["9"],
        paddingHorizontal: SPACE["2"],
        borderRadius: RADIUS.md,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SPACE["2"],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
        <Icon
          name={props.expanded ? "chevron-down" : "chevron-right"}
          size={12}
          color={themeColor("text-tertiary", tokens().textTertiary)}
        />
        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {props.title}
        </Text>
        <If when={typeof props.count === "number"}>
          <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {String(props.count)}
          </Text>
        </If>
      </View>
    </Button>
  );
}

/**
 * Upstream ordered issue sidebar sections honoring ALL 10 entries in `issueSidebarLayout()`
 * (`properties` always in header + 9 configurable sections: `quickActions`, `wakeups`, `waiting`,
 * `parent`, `duplicates`, `pullRequests`, `deliverables`, `execution`, `details`), plus collapsible
 * Wave C extras panel. Strictly omits SVN per AWB Hide List / ADR-0039.
 */
export function IssueSidebarSections(props: {
  issue: () => TeamIssueDetail;
  extrasOpen: () => boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const subIssueDraft = signal("");
  const wakeupScheduleDraft = signal("0 9 * * 1-5");
  const wakeupInstDraft = signal("");
  const prUrlDraft = signal("");
  const metaKeyDraft = signal("");
  const metaValDraft = signal("");
  const startDateDraft = signal("");
  const dueDateDraft = signal("");

  const execOpen = signal(true);
  const parentOpen = signal(true);
  const detailsOpen = signal(false);

  let prevDatesSig = "";
  effect(() => {
    const it = props.issue();
    const sig = `${it.id}|${it.start_date ?? ""}|${it.due_date ?? ""}`;
    if (sig === prevDatesSig) return;
    prevDatesSig = sig;
    startDateDraft.set(it.start_date ?? "");
    dueDateDraft.set(it.due_date ?? "");
  });

  const subIssues = () => spaceIssues().filter((it) => it.parent_issue_id === props.issue().id);
  const subIssuesDone = () =>
    subIssues().filter((s) => s.status_category === "completed" || /done|closed|完成/i.test(s.status_name)).length;
  const parentIssue = () => {
    const pid = props.issue().parent_issue_id;
    if (!pid) return null;
    return spaceIssues().find((it) => it.id === pid) ?? issuesById()[pid] ?? null;
  };
  const runs = () => runsByIssue()[props.issue().id] ?? [];
  const wakeups = () => wakeupsByIssue()[props.issue().id] ?? [];
  const prs = () => prsByIssue()[props.issue().id] ?? [];
  const deliverables = () => issueDeliverablesByIssue()[props.issue().id] ?? [];
  const duplicatesInfo = () => issueDuplicatesByIssue()[props.issue().id] ?? { duplicate_of: null, duplicates: [] };
  const metaEntries = () => Object.entries(props.issue().meta ?? {});

  const hiddenSet = () => new Set(issueSidebarLayout().hidden);
  const visibleOrderedSections = (): IssueSidebarSectionId[] => {
    const hidden = hiddenSet();
    return issueSidebarLayout().order.filter((id) => id !== "properties" && !hidden.has(id));
  };

  const miniInputStyle = () => ({
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["1"],
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
    backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
    fontSize: FONT["13"],
    color: themeColor("text-primary", tokens().textPrimary),
  });

  const cardStyle = () => ({
    padding: SPACE["2.5"],
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: themeColor("border", tokens().borderSubtle),
    backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
    gap: SPACE["1.5"],
  });

  return (
    <View style={{ gap: SPACE["2.5"], width: "100%", minWidth: 0 }}>
      <Each of={visibleOrderedSections()} key={(id) => id}>
        {(secId) => (
          <View style={{ width: "100%", minWidth: 0 }}>
            <If when={secId() === "quickActions" && spaceQuickActions().length > 0}>
              <View testID="team-issue-quickactions-section" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
                <Each of={spaceQuickActions().slice(0, 4)} key={(qa) => qa.id}>
                  {(qa) => (
                    <Button
                      testID={`team-issue-qa-run-${qa().id}`}
                      onPress={() => {
                        void runQuickActionOnIssueAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          issueId: props.issue().id,
                          quickActionId: qa().id,
                          quickActionName: qa().name,
                          refreshToken: refreshCurrentCredentials,
                          onDemoComment: (text) => {
                            void postTeamComment(text);
                          },
                        });
                        showToast({ title: `${tr("team.qaTriggered")}: ${qa().name}`, tone: "info" });
                      }}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["0.5"],
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("accent-cta-bg", tokens().accentBg),
                        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["1"],
                      }}
                    >
                      <Icon name="zap" size={10} color={themeColor("accent-cta-bg", tokens().accentBg)} />
                      <Text style={{ fontSize: FONT.xs, color: themeColor("accent-cta-bg", tokens().accentBg) }}>{qa().name}</Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>

            <If when={secId() === "wakeups" && wakeups().length > 0}>
              <View testID="team-issue-wakeups-section" style={cardStyle()}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.detail.sidebar.wakeups")} (${wakeups().length})`}
                </Text>
                <Each of={wakeups()} key={(w) => w.id}>
                  {(w) => (
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`⏰ [${w().schedule}] ${w().instruction}`}
                    </Text>
                  )}
                </Each>
              </View>
            </If>

            <If when={secId() === "waiting" && Boolean(props.issue().unblock)}>
              <View testID="team-issue-waiting-section" style={cardStyle()}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("warning-fg", tokens().warning) }}>
                  {tr("team.detail.sidebar.waiting")}
                </Text>
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {props.issue().unblock?.ask || props.issue().unblock?.issues?.map((i) => i.identifier).join(", ") || ""}
                </Text>
              </View>
            </If>

            <If when={secId() === "parent" && Boolean(props.issue().parent_issue_id)}>
              <View testID="team-issue-parent-section" style={cardStyle()}>
                <SidebarSectionHeader
                  testID="team-issue-section-hdr-parent"
                  title={tr("team.detail.parent")}
                  expanded={parentOpen()}
                  onToggle={() => parentOpen.set(!parentOpen())}
                />
                <If when={parentOpen()}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                    <Button
                      testID="team-issue-parent-open-btn"
                      onPress={() => {
                        const pid = props.issue().parent_issue_id;
                        if (pid) void openIssue(pid);
                      }}
                      style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}
                    >
                      <Text style={{ fontSize: FONT["13"], color: themeColor("accent-cta-bg", tokens().accentBg), numberOfLines: 1, textOverflow: "ellipsis" }}>
                        {parentIssue() ? `${parentIssue()!.identifier} · ${parentIssue()!.title}` : props.issue().parent_issue_id!}
                      </Text>
                    </Button>
                    <Button
                      testID="team-issue-parent-remove-btn"
                      onPress={() => void patchActiveIssue({ parent_id: null })}
                      style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
                    >
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.detail.removeParent")}</Text>
                    </Button>
                  </View>
                </If>
              </View>
            </If>

            <If when={secId() === "duplicates" && Boolean(duplicatesInfo().duplicate_of || duplicatesInfo().duplicates.length)}>
              <View testID="team-issue-duplicates-section" style={cardStyle()}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.detail.sidebar.duplicates")}
                </Text>
                <If when={Boolean(duplicatesInfo().duplicate_of)}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("warning-fg", tokens().warning) }}>
                    {`${duplicatesInfo().duplicate_of!.identifier} · ${duplicatesInfo().duplicate_of!.title ?? ""}`}
                  </Text>
                </If>
              </View>
            </If>

            <If when={secId() === "pullRequests" && prs().length > 0}>
              <View testID="team-issue-prs-section" style={cardStyle()}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.detail.sidebar.pullRequests")} (${prs().length})`}
                </Text>
                <Each of={prs()} key={(pr) => pr.id}>
                  {(pr) => (
                    <Text style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
                      {`PR [${pr().state}] ${pr().title}`}
                    </Text>
                  )}
                </Each>
              </View>
            </If>

            <If when={secId() === "deliverables" && deliverables().length > 0}>
              <View testID="team-issue-deliverables-summary" style={cardStyle()}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {`${tr("team.detail.sidebar.deliverables")} (${deliverables().length})`}
                </Text>
                <Each of={deliverables().slice(0, 3)} key={(d) => d.key}>
                  {(d) => (
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`${d().latest.filename} (v${d().versions.length})`}
                    </Text>
                  )}
                </Each>
              </View>
            </If>

            <If when={secId() === "execution" && runs().length > 0}>
              <View
                testID="team-issue-runs-panel"
                style={{
                  padding: SPACE["2.5"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border", tokens().borderSubtle),
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  gap: SPACE["1.5"],
                }}
              >
                <SidebarSectionHeader
                  testID="team-issue-section-hdr-execution"
                  title={tr("team.runs")}
                  count={runs().length}
                  expanded={execOpen()}
                  onToggle={() => execOpen.set(!execOpen())}
                />
                <If when={execOpen()}>
                  <View style={{ gap: SPACE["1.5"] }}>
                    <Each of={runs()} key={(r) => r.id}>
                      {(run) => (
                        <View
                          testID={`team-issue-run-${run().id}`}
                          style={{
                            padding: SPACE["2"],
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: themeColor("border", tokens().borderSubtle),
                            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
                            flexDirection: "row",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: SPACE["1.5"],
                          }}
                        >
                          <View style={{ flex: 1, minWidth: 140, gap: SPACE["0.5"] }}>
                            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {`${run().employee_name} · ${run().status} · ${run().started_at}`}
                            </Text>
                            <If when={Boolean(run().summary)}>
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{run().summary!}</Text>
                            </If>
                            <If when={Boolean(run().tokens || run().duration_ms)}>
                              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                                {`${run().tokens ? `${run().tokens} tok` : ""}${run().tokens && run().duration_ms ? " · " : ""}${run().duration_ms ? `${Math.round(run().duration_ms! / 1000)}s` : ""}`}
                              </Text>
                            </If>
                          </View>
                          <View style={{ flexDirection: "row", gap: SPACE["1"] }}>
                            <Button
                              testID={`team-issue-run-transcript-${run().id}`}
                              onPress={() => {
                                void inspectTeamRunAction(connectionMode(), credentials(), { kind: "open", runId: run().id }, refreshCurrentCredentials);
                              }}
                              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault), backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
                            >
                              <Text style={{ fontSize: FONT.xs, color: themeColor("accent-cta-bg", tokens().accentBg) }}>{tr("team.p2.runTranscript")}</Text>
                            </Button>
                            <If when={run().status === "running" || run().status === "queued" || run().status === "dispatched"}>
                              <Button
                                testID={`team-issue-run-cancel-${run().id}`}
                                onPress={() => {
                                  void cancelIssueRunAction({ mode: connectionMode(), creds: credentials(), issueId: props.issue().id, runId: run().id, refreshToken: refreshCurrentCredentials });
                                }}
                                style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("destructive", tokens().destructive) }}
                              >
                                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.stop")}</Text>
                              </Button>
                            </If>
                            <If when={run().status !== "running" && run().status !== "queued" && run().status !== "dispatched"}>
                              <Button
                                testID={`team-issue-run-retry-${run().id}`}
                                onPress={() => {
                                  void retryIssueRunAction({ mode: connectionMode(), creds: credentials(), issueId: props.issue().id, runId: run().id, fresh: false, refreshToken: refreshCurrentCredentials });
                                }}
                                style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault), backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
                              >
                                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{tr("team.replay")}</Text>
                              </Button>
                            </If>
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                </If>
              </View>
            </If>

            <If when={secId() === "details"}>
              <View testID="team-issue-details-section" style={cardStyle()}>
                <SidebarSectionHeader
                  testID="team-issue-section-hdr-details"
                  title={tr("team.detail.details")}
                  expanded={detailsOpen()}
                  onToggle={() => detailsOpen.set(!detailsOpen())}
                />
                <If when={detailsOpen()}>
                  <View style={{ paddingHorizontal: SPACE["2"], paddingBottom: SPACE["1"], gap: SPACE["1.5"] }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["2"] }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>{tr("team.detail.creator")}</Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {props.issue().creator_id
                          ? resolveActorName(props.issue().space_id || activeSpaceId(), props.issue().creator_type === "employee" ? "employee" : "member", props.issue().creator_id, props.issue().creator_id)
                          : props.issue().assignee_name}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["2"] }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>{tr("team.detail.createdAt")}</Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{props.issue().created_at || props.issue().updated_at}</Text>
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["2"] }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>{tr("team.detail.updatedAt")}</Text>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{`${props.issue().updated_at} · r${props.issue().revision ?? 1}`}</Text>
                    </View>
                    <View style={{ flexDirection: "row", gap: SPACE["1.5"], alignItems: "center" }}>
                      <View style={{ flex: 1 }}>
                        <Input
                          testID="team-issue-start-date-input"
                          value={startDateDraft()}
                          placeholder={tr("team.detail.startDatePlaceholder")}
                          onChange={({ value }) => startDateDraft.set(value)}
                          onSubmit={() => void patchActiveIssue({ start_date: startDateDraft().trim() || null })}
                          style={miniInputStyle()}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Input
                          testID="team-issue-due-date-input"
                          value={dueDateDraft()}
                          placeholder={tr("team.detail.dueDatePlaceholder")}
                          onChange={({ value }) => dueDateDraft.set(value)}
                          onSubmit={() => void patchActiveIssue({ due_date: dueDateDraft().trim() || null })}
                          style={miniInputStyle()}
                        />
                      </View>
                      <Button
                        testID="team-issue-dates-save-btn"
                        onPress={() => void patchActiveIssue({ start_date: startDateDraft().trim() || null, due_date: dueDateDraft().trim() || null })}
                        style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{tr("team.settings.save")}</Text>
                      </Button>
                    </View>
                  </View>
                </If>
              </View>
            </If>
          </View>
        )}
      </Each>

      {/* Collapsible Extras Panel (Sub-issues, Wakeups, Pull Requests, Custom Metadata) */}
      <If when={props.extrasOpen()}>
        <View
          testID="team-issue-extras-panel"
          style={{
            padding: SPACE["3"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border", tokens().borderSubtle),
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
            gap: SPACE["2.5"],
          }}
        >
          <View style={{ gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {`${tr("team.subIssuesTitle")} (${subIssuesDone()}/${subIssues().length})`}
            </Text>
            <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
              <View style={{ flex: 1 }}>
                <Input testID="team-subissue-input" value={subIssueDraft()} placeholder={tr("team.subIssuePlaceholder")} onChange={({ value }) => subIssueDraft.set(value)} style={miniInputStyle()} />
              </View>
              <Button
                testID="team-subissue-add-btn"
                onPress={() => {
                  const sp = props.issue().space_id || activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                  if (!sp) return;
                  void createSubIssueAction({ mode: connectionMode(), creds: credentials(), spaceId: sp, parentIssueId: props.issue().id, title: subIssueDraft(), refreshToken: refreshCurrentCredentials }).then((created) => {
                    if (created) subIssueDraft.set("");
                  });
                }}
                style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.subIssueAdd")}</Text>
              </Button>
            </View>
            <Each of={subIssues()} key={(sub) => sub.id}>
              {(sub) => (
                <Button
                  testID={`team-subissue-row-${sub().id}`}
                  onPress={() => void openIssue(sub().id)}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.sm, alignItems: "flex-start" }}
                >
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>{`↳ ${sub().identifier} [${sub().status_name}] ${sub().title}`}</Text>
                </Button>
              )}
            </Each>
          </View>

          <If when={!hiddenSet().has("wakeups")}>
            <View style={{ gap: SPACE["1.5"] }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {`${tr("team.wakeupsTitle")} (${wakeups().length})`}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                <View style={{ width: 96 }}>
                  <Input value={wakeupScheduleDraft()} placeholder="0 9 * * *" onChange={({ value }) => wakeupScheduleDraft.set(value)} style={miniInputStyle()} />
                </View>
                <View style={{ flex: 1 }}>
                  <Input testID="team-wakeup-instruction" value={wakeupInstDraft()} placeholder={tr("team.wakeupPlaceholder")} onChange={({ value }) => wakeupInstDraft.set(value)} style={miniInputStyle()} />
                </View>
                <Button
                  testID="team-wakeup-add-btn"
                  onPress={() => {
                    void createIssueWakeupAction({ mode: connectionMode(), creds: credentials(), issueId: props.issue().id, schedule: wakeupScheduleDraft(), instruction: wakeupInstDraft(), refreshToken: refreshCurrentCredentials });
                    wakeupInstDraft.set("");
                  }}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                >
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.wakeupAdd")}</Text>
                </Button>
              </View>
              <Each of={wakeups()} key={(w) => w.id}>
                {(w) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["1.5"] }}>
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), flex: 1 }}>{`⏰ [${w().schedule}] ${w().instruction}`}</Text>
                    <Button
                      testID={`team-wakeup-del-${w().id}`}
                      onPress={() => void deleteIssueWakeupAction({ mode: connectionMode(), creds: credentials(), issueId: props.issue().id, wakeupId: w().id, refreshToken: refreshCurrentCredentials })}
                      style={{ padding: SPACE["0.5"] }}
                    >
                      <Icon name="trash-2" size={11} color={themeColor("destructive", tokens().destructive)} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={!hiddenSet().has("pullRequests")}>
            <View style={{ gap: SPACE["1.5"] }}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {`${tr("team.prsTitle")} (${prs().length})`}
              </Text>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                <View style={{ flex: 1 }}>
                  <Input testID="team-pr-url-input" value={prUrlDraft()} placeholder="https://github.com/org/repo/pull/123" onChange={({ value }) => prUrlDraft.set(value)} style={miniInputStyle()} />
                </View>
                <Button
                  testID="team-pr-link-btn"
                  onPress={() => {
                    void linkIssuePrAction({ mode: connectionMode(), creds: credentials(), issueId: props.issue().id, url: prUrlDraft(), refreshToken: refreshCurrentCredentials });
                    prUrlDraft.set("");
                  }}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                >
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.prLink")}</Text>
                </Button>
              </View>
              <Each of={prs()} key={(pr) => pr.id}>
                {(pr) => (
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["1.5"] }}>
                    <Text style={{ fontSize: FONT["13"], color: themeColor("info-700", tokens().info), flex: 1 }}>{`PR [${pr().state}] ${pr().title}`}</Text>
                    <Button
                      testID={`team-pr-diff-${pr().id}`}
                      onPress={() => void loadPrDiffAction(connectionMode(), credentials(), props.issue().id, pr().id, refreshCurrentCredentials)}
                      style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
                    >
                      <Text style={{ fontSize: FONT["11"], color: themeColor("accent-cta-bg", tokens().accentBg) }}>{tr("team.p2.prDiff")}</Text>
                    </Button>
                    <Button
                      testID={`team-pr-unlink-${pr().id}`}
                      onPress={() => void unlinkIssuePrAction({ mode: connectionMode(), creds: credentials(), issueId: props.issue().id, prId: pr().id, refreshToken: refreshCurrentCredentials })}
                      style={{ padding: SPACE["0.5"] }}
                    >
                      <Icon name="x" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    </Button>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <View style={{ gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.metaTitle")}</Text>
            <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
              <View style={{ flex: 1 }}>
                <Input testID="team-issue-meta-key" value={metaKeyDraft()} placeholder="key" onChange={({ value }) => metaKeyDraft.set(value)} style={miniInputStyle()} />
              </View>
              <View style={{ flex: 1 }}>
                <Input testID="team-issue-meta-val" value={metaValDraft()} placeholder="value" onChange={({ value }) => metaValDraft.set(value)} style={miniInputStyle()} />
              </View>
              <Button
                testID="team-issue-meta-add"
                onPress={() => {
                  void setIssueMetaFieldAction({
                    mode: connectionMode(),
                    creds: credentials(),
                    issue: props.issue(),
                    key: metaKeyDraft(),
                    value: metaValDraft(),
                    refreshToken: refreshCurrentCredentials,
                    patchLocalMeta: (nextMeta) => {
                      issuesById.update((map) => ({ ...map, [props.issue().id]: { ...props.issue(), meta: nextMeta } }));
                    },
                  });
                  metaKeyDraft.set("");
                  metaValDraft.set("");
                }}
                style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>+</Text>
              </Button>
            </View>
            <Each of={metaEntries()} key={([k]) => k}>
              {(pair) => (
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>{`${pair()[0]}: ${pair()[1]}`}</Text>
                  <Button
                    onPress={() => {
                      void setIssueMetaFieldAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        issue: props.issue(),
                        key: pair()[0],
                        value: null,
                        refreshToken: refreshCurrentCredentials,
                        patchLocalMeta: (nextMeta) => {
                          issuesById.update((map) => ({ ...map, [props.issue().id]: { ...props.issue(), meta: nextMeta } }));
                        },
                      });
                    }}
                    style={{ padding: SPACE["0.5"] }}
                  >
                    <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                  </Button>
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}
