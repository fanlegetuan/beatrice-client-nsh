import { Scroll, Text, View, signal } from "nsh";
import {
  Button,
  Input,
  RichEditor,
  Select,
  StarterKit,
  TextView,
  createRichEditor,
  markdown,
  toggleList,
  toggleMark,
  type SelectItem,
} from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssue,
  activeSpaceId,
  assignActiveIssue,
  connectionMode,
  credentials,
  issuesById,
  openIssue,
  patchActiveIssue,
  postTeamComment,
  refreshCurrentCredentials,
  teamCommentComposing,
} from "../../state/appStore";
import {
  cancelIssueRunAction,
  pinnedTeamItems,
  retryIssueRunAction,
  runsByIssue,
  spaceIssues,
  togglePinTeamItem,
} from "../../state/teamStore";
import { inspectTeamRunAction, loadPrDiffAction, mutateCommentP2Action } from "../../state/teamP2Store";
import { spaceLabels, spaceQuickActions, spaceStatuses } from "../../state/teamSpaceSettingsStore";
import {
  createIssueWakeupAction,
  createSubIssueAction,
  deleteIssueWakeupAction,
  linkIssuePrAction,
  prsByIssue,
  runQuickActionOnIssueAction,
  setIssueMetaFieldAction,
  toggleIssueLabelAction,
  unlinkIssuePrAction,
  wakeupsByIssue,
} from "../../state/teamWaveCStore";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamIssueSummary } from "../../transport/types";
import { IssueTimelineDeliverablesBlockersPanel } from "./IssueP1Sections";
import { IssueDetailP2Controls } from "./IssueP2Panels";

const FALLBACK_STATUS_ITEMS: SelectItem[] = [
  { value: "Open", title: "Open" },
  { value: "In Progress", title: "In Progress" },
  { value: "In Review", title: "In Review" },
  { value: "Done", title: "Done" },
];

const PRIORITY_ITEMS: SelectItem[] = [
  { value: "urgent", title: "Urgent" },
  { value: "high", title: "High" },
  { value: "medium", title: "Medium" },
  { value: "low", title: "Low" },
];

export function IssueDetailPane() {
  const tokens = () => activeTheme().tokens;
  const subIssueDraft = signal("");
  const wakeupScheduleDraft = signal("0 9 * * 1-5");
  const wakeupInstDraft = signal("");
  const prUrlDraft = signal("");
  const metaKeyDraft = signal("");
  const metaValDraft = signal("");
  const extrasOpen = signal(false);
  const editingCommentId = signal<string | null>(null);
  const editingCommentDraft = signal("");

  const commentEditor = createRichEditor({
    extensions: [StarterKit],
    plugins: [markdown()],
  });

  const mentionCandidates = () => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => e.display_name || e.name),
      ...Object.values(cat.members).map((m) => m.display_name || m.name),
    ].slice(0, 4);
  };

  async function handlePostComment(): Promise<void> {
    const md = commentEditor.getMarkdown().trim() || commentEditor.getText().trim();
    if (!md) return;
    await postTeamComment(md);
    commentEditor.setContent("", "markdown");
  }

  const popupStyle = () => ({
    backgroundColor: tokens().surfaceElevated,
    borderWidth: 1,
    borderColor: tokens().borderDefault,
    borderRadius: 8,
    padding: 4,
  });

  const itemStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    fontSize: 11,
    color: tokens().textPrimary,
  });

  const miniInputStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 11,
    color: tokens().textPrimary,
  });

  const assigneeItems = (): SelectItem[] => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => ({
        value: `employee:${e.id}`,
        title: `${e.display_name || e.name} (数字员工)`,
      })),
      ...Object.values(cat.members).map((m) => ({
        value: `member:${m.id}`,
        title: m.display_name || m.name,
      })),
      ...Object.values(cat.squads).map((s) => ({
        value: `squad:${s.id}`,
        title: `${s.name} (小队)`,
      })),
    ];
  };

  function renderPillTrigger(label: string) {
    return (
      <View
        style={{
          height: 26,
          maxWidth: 156,
          paddingHorizontal: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: tokens().surfaceCard,
        }}
      >
        <Text
          style={{
            fontSize: 11,
            color: tokens().textPrimary,
            numberOfLines: 1,
            textOverflow: "ellipsis",
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
        <Icon name="chevron-down" size={11} color={tokens().textTertiary} />
      </View>
    );
  }

  return (
    <Scroll style={{ flex: 1.35, minHeight: 0, minWidth: 260, padding: 14 }}>
      <If when={activeIssue()}>
        {(issue) => {
          const subIssues = () => spaceIssues().filter((it) => it.parent_issue_id === issue().id);
          const wakeups = () => wakeupsByIssue()[issue().id] ?? [];
          const prs = () => prsByIssue()[issue().id] ?? [];
          const metaEntries = () => Object.entries(issue().meta ?? {});
          return (
          <View testID="team-issue-detail" style={{ gap: 14, width: "100%", minWidth: 0, maxWidth: 800 }}>
            <View style={{ gap: 8, width: "100%", minWidth: 0 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, width: "100%", minWidth: 0 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                  {`${issue().identifier} · ${resolveActorName(
                    issue().space_id || activeSpaceId(),
                    issue().assignee_type ?? "member",
                    issue().assignee_id,
                    issue().assignee_name,
                  )}`}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center", maxWidth: "100%" }}>
                  <Select
                    testID="team-issue-assignee-select"
                    items={assigneeItems()}
                    value={`${issue().assignee_type ?? "member"}:${issue().assignee_id ?? ""}`}
                    onChange={({ value }) => {
                      if (!value) return;
                      const [kind, ...rest] = value.split(":");
                      const id = rest.join(":");
                      const aType = kind === "employee" || kind === "squad" ? kind : "member";
                      const title =
                        assigneeItems().find((it) => it.value === value)?.title ?? id;
                      void assignActiveIssue(id, aType, title);
                    }}
                    offset={4}
                    popupStyle={popupStyle()}
                    itemStyle={itemStyle()}
                    trigger={renderPillTrigger(
                      resolveActorName(
                        issue().space_id || activeSpaceId(),
                        issue().assignee_type ?? "member",
                        issue().assignee_id,
                        issue().assignee_name,
                      ),
                    )}
                  />
                  <Select
                    testID="team-issue-status-select"
                    items={
                      spaceStatuses().length > 0
                        ? spaceStatuses().map((s) => ({ value: s.name, title: s.name }))
                        : FALLBACK_STATUS_ITEMS
                    }
                    value={issue().status_name}
                    onChange={({ value }) => {
                      if (value) void patchActiveIssue({ status_name: value });
                    }}
                    offset={4}
                    popupStyle={popupStyle()}
                    itemStyle={itemStyle()}
                    trigger={renderPillTrigger(issue().status_name)}
                  />
                  <Select
                    testID="team-issue-priority-select"
                    items={PRIORITY_ITEMS}
                    value={issue().priority}
                    onChange={({ value }) => {
                      if (value) {
                        void patchActiveIssue({ priority: value as TeamIssueSummary["priority"] });
                      }
                    }}
                    offset={4}
                    popupStyle={popupStyle()}
                    itemStyle={itemStyle()}
                    trigger={renderPillTrigger(issue().priority)}
                  />
                  <Button
                    testID="team-issue-pin-btn"
                    tooltip={beatriceTooltip(tr("tooltip.pinSession"))}
                    onPress={() => {
                      void togglePinTeamItem(
                        {
                          id: issue().id,
                          identifier: issue().identifier,
                          title: issue().title,
                          item_type: "issue",
                        },
                        {
                          mode: connectionMode(),
                          creds: credentials(),
                          spaceId: issue().space_id || activeSpaceId(),
                          refreshToken: refreshCurrentCredentials,
                        },
                      );
                    }}
                    style={{
                      height: 26,
                      width: 26,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().borderDefault,
                      backgroundColor: tokens().surfaceCard,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon
                      name="pin"
                      size={12}
                      color={
                        pinnedTeamItems().some((p) => p.id === issue().id)
                          ? tokens().warning
                          : tokens().textTertiary
                      }
                    />
                  </Button>
                </View>
              </View>
              <Text style={{ fontSize: 18, fontWeight: "700", color: tokens().textPrimary }}>
                {issue().title}
              </Text>

              <If when={(runsByIssue()[issue().id] ?? []).length > 0}>
                <View
                  testID="team-issue-runs-panel"
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceElevated,
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.runs")} (${(runsByIssue()[issue().id] ?? []).length})`}
                  </Text>
                  <Each of={runsByIssue()[issue().id] ?? []} key={(r) => r.id}>
                    {(run) => (
                      <View
                        testID={`team-issue-run-${run().id}`}
                        style={{
                          padding: 8,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                          flexDirection: "row",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 140, gap: 2 }}>
                          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                            {`${run().employee_name} · ${run().status} · ${run().started_at}`}
                          </Text>
                          <If when={Boolean(run().summary)}>
                            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{run().summary!}</Text>
                          </If>
                          <If when={Boolean(run().tokens || run().duration_ms)}>
                            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                              {`${run().tokens ? `${run().tokens} tok` : ""}${run().tokens && run().duration_ms ? " · " : ""}${run().duration_ms ? `${Math.round(run().duration_ms! / 1000)}s` : ""}`}
                            </Text>
                          </If>
                        </View>
                        <View style={{ flexDirection: "row", gap: 4 }}>
                          <Button
                            testID={`team-issue-run-transcript-${run().id}`}
                            onPress={() => {
                              void inspectTeamRunAction(
                                connectionMode(),
                                credentials(),
                                { kind: "open", runId: run().id },
                                refreshCurrentCredentials,
                              );
                            }}
                            style={{
                              paddingHorizontal: 7,
                              paddingVertical: 4,
                              borderRadius: 5,
                              borderWidth: 1,
                              borderColor: tokens().borderDefault,
                              backgroundColor: tokens().surfaceElevated,
                            }}
                          >
                            <Text style={{ fontSize: 10, color: tokens().accentBg }}>
                              {tr("team.p2.runTranscript")}
                            </Text>
                          </Button>
                          <If when={run().status === "running" || run().status === "queued"}>
                            <Button
                              testID={`team-issue-run-cancel-${run().id}`}
                              onPress={() => {
                                void cancelIssueRunAction({
                                  mode: connectionMode(),
                                  creds: credentials(),
                                  issueId: issue().id,
                                  runId: run().id,
                                  refreshToken: refreshCurrentCredentials,
                                });
                              }}
                              style={{
                                paddingHorizontal: 8,
                                paddingVertical: 4,
                                borderRadius: 5,
                                backgroundColor: tokens().destructive,
                              }}
                            >
                              <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                                {tr("team.stop")}
                              </Text>
                            </Button>
                          </If>
                          <If when={run().status !== "running" && run().status !== "queued"}>
                            <Button
                              testID={`team-issue-run-retry-${run().id}`}
                              onPress={() => {
                                void retryIssueRunAction({
                                  mode: connectionMode(),
                                  creds: credentials(),
                                  issueId: issue().id,
                                  runId: run().id,
                                  fresh: false,
                                  refreshToken: refreshCurrentCredentials,
                                });
                              }}
                              style={{
                                paddingHorizontal: 8,
                                paddingVertical: 4,
                                borderRadius: 5,
                                borderWidth: 1,
                                borderColor: tokens().borderDefault,
                                backgroundColor: tokens().surfaceElevated,
                              }}
                            >
                              <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{tr("team.replay")}</Text>
                            </Button>
                          </If>
                        </View>
                      </View>
                    )}
                  </Each>
                </View>
              </If>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                <Each of={spaceLabels()} key={(l) => l.id}>
                  {(lbl) => {
                    const active = () => (issue().label_ids ?? []).includes(lbl().id);
                    return (
                      <Button
                        testID={`team-issue-label-toggle-${lbl().id}`}
                        onPress={() => {
                          void toggleIssueLabelAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            issue: issue(),
                            labelId: lbl().id,
                            refreshToken: refreshCurrentCredentials,
                            patchLocalDetail: (nextLabels) => {
                              issuesById.update((map) => ({
                                ...map,
                                [issue().id]: { ...issue(), label_ids: nextLabels },
                              }));
                            },
                          });
                        }}
                        style={{
                          paddingHorizontal: 7,
                          paddingVertical: 2,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: active() ? (lbl().color ?? tokens().accentBg) : tokens().borderSubtle,
                          backgroundColor: active() ? tokens().accentSoft : tokens().surfaceCard,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <View
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: lbl().color ?? "#3b82f6",
                          }}
                        />
                        <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{lbl().name}</Text>
                      </Button>
                    );
                  }}
                </Each>

                <Each of={spaceQuickActions().slice(0, 3)} key={(qa) => qa.id}>
                  {(qa) => (
                    <Button
                      testID={`team-issue-qa-run-${qa().id}`}
                      onPress={() => {
                        void runQuickActionOnIssueAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          issueId: issue().id,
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
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: tokens().accentBg,
                        backgroundColor: tokens().surfaceElevated,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 3,
                      }}
                    >
                      <Icon name="zap" size={10} color={tokens().accentBg} />
                      <Text style={{ fontSize: 10, color: tokens().accentBg }}>{qa().name}</Text>
                    </Button>
                  )}
                </Each>

                <Button
                  testID="team-issue-extras-toggle"
                  onPress={() => extrasOpen.set(!extrasOpen())}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 10, color: tokens().textSecondary }}>
                    {extrasOpen() ? tr("team.issueExtrasHide") : tr("team.issueExtrasShow")}
                  </Text>
                </Button>
              </View>
            </View>

            <If when={extrasOpen()}>
              <View
                testID="team-issue-extras-panel"
                style={{
                  padding: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  gap: 10,
                }}
              >
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.subIssuesTitle")} (${subIssues().length})`}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-subissue-input"
                        value={subIssueDraft()}
                        placeholder={tr("team.subIssuePlaceholder")}
                        onChange={({ value }) => subIssueDraft.set(value)}
                        style={miniInputStyle()}
                      />
                    </View>
                    <Button
                      testID="team-subissue-add-btn"
                      onPress={() => {
                        const sp = issue().space_id || activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                        if (!sp) return;
                        void createSubIssueAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          spaceId: sp,
                          parentIssueId: issue().id,
                          title: subIssueDraft(),
                          refreshToken: refreshCurrentCredentials,
                        }).then((created) => {
                          if (created) subIssueDraft.set("");
                        });
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.subIssueAdd")}
                      </Text>
                    </Button>
                  </View>
                  <Each of={subIssues()} key={(sub) => sub.id}>
                    {(sub) => (
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                        {`↳ ${sub().identifier} [${sub().status_name}] ${sub().title}`}
                      </Text>
                    )}
                  </Each>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.wakeupsTitle")} (${wakeups().length})`}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <View style={{ width: 96 }}>
                      <Input
                        value={wakeupScheduleDraft()}
                        placeholder="0 9 * * *"
                        onChange={({ value }) => wakeupScheduleDraft.set(value)}
                        style={miniInputStyle()}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-wakeup-instruction"
                        value={wakeupInstDraft()}
                        placeholder={tr("team.wakeupPlaceholder")}
                        onChange={({ value }) => wakeupInstDraft.set(value)}
                        style={miniInputStyle()}
                      />
                    </View>
                    <Button
                      testID="team-wakeup-add-btn"
                      onPress={() => {
                        void createIssueWakeupAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          issueId: issue().id,
                          schedule: wakeupScheduleDraft(),
                          instruction: wakeupInstDraft(),
                          refreshToken: refreshCurrentCredentials,
                        });
                        wakeupInstDraft.set("");
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.wakeupAdd")}
                      </Text>
                    </Button>
                  </View>
                  <Each of={wakeups()} key={(w) => w.id}>
                    {(w) => (
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <Text style={{ fontSize: 11, color: tokens().textPrimary, flex: 1 }}>
                          {`⏰ [${w().schedule}] ${w().instruction}`}
                        </Text>
                        <Button
                          testID={`team-wakeup-del-${w().id}`}
                          onPress={() => {
                            void deleteIssueWakeupAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              issueId: issue().id,
                              wakeupId: w().id,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: 2 }}
                        >
                          <Icon name="trash-2" size={11} color={tokens().destructive} />
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {`${tr("team.prsTitle")} (${prs().length})`}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-pr-url-input"
                        value={prUrlDraft()}
                        placeholder="https://github.com/org/repo/pull/123"
                        onChange={({ value }) => prUrlDraft.set(value)}
                        style={miniInputStyle()}
                      />
                    </View>
                    <Button
                      testID="team-pr-link-btn"
                      onPress={() => {
                        void linkIssuePrAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          issueId: issue().id,
                          url: prUrlDraft(),
                          refreshToken: refreshCurrentCredentials,
                        });
                        prUrlDraft.set("");
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.prLink")}
                      </Text>
                    </Button>
                  </View>
                  <Each of={prs()} key={(pr) => pr.id}>
                    {(pr) => (
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <Text style={{ fontSize: 11, color: tokens().info, flex: 1 }}>
                          {`PR [${pr().state}] ${pr().title}`}
                        </Text>
                        <Button
                          testID={`team-pr-diff-${pr().id}`}
                          onPress={() => {
                            void loadPrDiffAction(
                              connectionMode(),
                              credentials(),
                              issue().id,
                              pr().id,
                              refreshCurrentCredentials,
                            );
                          }}
                          style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                        >
                          <Text style={{ fontSize: 9, color: tokens().accentBg }}>{tr("team.p2.prDiff")}</Text>
                        </Button>
                        <Button
                          testID={`team-pr-unlink-${pr().id}`}
                          onPress={() => {
                            void unlinkIssuePrAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              issueId: issue().id,
                              prId: pr().id,
                              refreshToken: refreshCurrentCredentials,
                            });
                          }}
                          style={{ padding: 2 }}
                        >
                          <Icon name="x" size={11} color={tokens().textTertiary} />
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>

                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                    {tr("team.metaTitle")}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-issue-meta-key"
                        value={metaKeyDraft()}
                        placeholder="key"
                        onChange={({ value }) => metaKeyDraft.set(value)}
                        style={miniInputStyle()}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Input
                        testID="team-issue-meta-val"
                        value={metaValDraft()}
                        placeholder="value"
                        onChange={({ value }) => metaValDraft.set(value)}
                        style={miniInputStyle()}
                      />
                    </View>
                    <Button
                      testID="team-issue-meta-add"
                      onPress={() => {
                        void setIssueMetaFieldAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          issue: issue(),
                          key: metaKeyDraft(),
                          value: metaValDraft(),
                          refreshToken: refreshCurrentCredentials,
                          patchLocalMeta: (nextMeta) => {
                            issuesById.update((map) => ({
                              ...map,
                              [issue().id]: { ...issue(), meta: nextMeta },
                            }));
                          },
                        });
                        metaKeyDraft.set("");
                        metaValDraft.set("");
                      }}
                      style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentFg }}>+</Text>
                    </Button>
                  </View>
                  <Each of={metaEntries()} key={([k]) => k}>
                    {(pair) => (
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                        <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                          {`${pair()[0]}: ${pair()[1]}`}
                        </Text>
                        <Button
                          onPress={() => {
                            void setIssueMetaFieldAction({
                              mode: connectionMode(),
                              creds: credentials(),
                              issue: issue(),
                              key: pair()[0],
                              value: null,
                              refreshToken: refreshCurrentCredentials,
                              patchLocalMeta: (nextMeta) => {
                                issuesById.update((map) => ({
                                  ...map,
                                  [issue().id]: { ...issue(), meta: nextMeta },
                                }));
                              },
                            });
                          }}
                          style={{ padding: 2 }}
                        >
                          <Icon name="x" size={10} color={tokens().textTertiary} />
                        </Button>
                      </View>
                    )}
                  </Each>
                </View>
              </View>
            </If>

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
            />

            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("team.comments")}
              </Text>
              <Each of={issue().comments} key={(c) => c.id}>
                {(comment) => {
                  const isEditingThis = () => editingCommentId() === comment().id;
                  return (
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
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                          {resolveActorName(
                            issue().space_id || activeSpaceId(),
                            comment().author_type,
                            comment().author_id,
                            comment().author_name,
                          )}
                        </Text>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                          <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                            {comment().created_at}
                          </Text>
                          <Button
                            testID={`team-comment-edit-${comment().id}`}
                            onPress={() => {
                              editingCommentId.set(comment().id);
                              editingCommentDraft.set(comment().content);
                            }}
                            style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                          >
                            <Text style={{ fontSize: 9, color: tokens().textSecondary }}>{tr("team.p2.edit")}</Text>
                          </Button>
                          <Button
                            testID={`team-comment-subissue-${comment().id}`}
                            onPress={async () => {
                              const title = comment().content.replace(/\s+/g, " ").trim().slice(0, 72) || issue().title;
                              const msg = await mutateCommentP2Action(
                                connectionMode(),
                                credentials(),
                                { kind: "convert-sub-issue", commentId: comment().id, title, parentId: issue().id },
                                refreshCurrentCredentials,
                              );
                              showToast({ title: msg, tone: "success" });
                            }}
                            style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                          >
                            <Text style={{ fontSize: 9, color: tokens().accentBg }}>{tr("team.p2.toSubIssue")}</Text>
                          </Button>
                          <Button
                            testID={`team-comment-del-${comment().id}`}
                            onPress={async () => {
                              const ok = await requestConfirm({
                                testID: "confirm-dialog",
                                title: tr("team.p2.deleteCommentConfirm"),
                                description: comment().content.slice(0, 60),
                                destructive: true,
                              });
                              if (!ok) return;
                              const msg = await mutateCommentP2Action(
                                connectionMode(),
                                credentials(),
                                { kind: "delete", commentId: comment().id },
                                refreshCurrentCredentials,
                              );
                              await openIssue(issue().id);
                              showToast({ title: msg, tone: "info" });
                            }}
                            style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                          >
                            <Text style={{ fontSize: 9, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
                          </Button>
                        </View>
                      </View>
                      <If when={isEditingThis()}>
                        <View style={{ gap: 6 }}>
                          <Input
                            value={editingCommentDraft()}
                            multiline
                            onChange={({ value }) => editingCommentDraft.set(value)}
                            style={miniInputStyle()}
                          />
                          <View style={{ flexDirection: "row", gap: 6 }}>
                            <Button
                              onPress={async () => {
                                const text = editingCommentDraft().trim();
                                if (!text) return;
                                await mutateCommentP2Action(
                                  connectionMode(),
                                  credentials(),
                                  {
                                    kind: "edit",
                                    commentId: comment().id,
                                    content: text,
                                    expectedRevision: comment().revision ?? 1,
                                  },
                                  refreshCurrentCredentials,
                                );
                                editingCommentId.set(null);
                                editingCommentDraft.set("");
                                await openIssue(issue().id);
                              }}
                              style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().accentBg }}
                            >
                              <Text style={{ fontSize: 10, color: tokens().accentFg }}>{tr("team.settings.save")}</Text>
                            </Button>
                            <Button
                              onPress={() => {
                                editingCommentId.set(null);
                                editingCommentDraft.set("");
                              }}
                              style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 5, backgroundColor: tokens().surfaceCard }}
                            >
                              <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{tr("common.cancel")}</Text>
                            </Button>
                          </View>
                        </View>
                      </If>
                      <If when={!isEditingThis()}>
                        <TextView markdown={comment().content} selectable />
                      </If>
                    </View>
                  );
                }}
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
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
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

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={mentionCandidates()} key="index">
                  {(name, idx) => (
                    <Button
                      testID={`team-mention-chip-${idx()}`}
                      onPress={() => {
                        commentEditor.insertContent(`@${name()} `, "markdown");
                      }}
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 3,
                        borderRadius: 5,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceCard,
                      }}
                    >
                      <Text style={{ fontSize: 10, color: tokens().accentBg }}>{`@${name()}`}</Text>
                    </Button>
                  )}
                </Each>
                <Button
                  testID="team-slash-done-btn"
                  onPress={() => {
                    commentEditor.insertContent("/done ", "markdown");
                  }}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 5,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 10, color: tokens().textSecondary }}>/done</Text>
                </Button>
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
                <If when={connectionMode() === "demo"}>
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
                </If>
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
          );
        }}
      </If>
    </Scroll>
  );
}
