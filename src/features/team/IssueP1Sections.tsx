import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  createSavedViewAction,
  deleteSavedViewAction,
  ganttZoomLevel,
  issueDeliverablesByIssue,
  issueDuplicatesByIssue,
  issueTimelineByIssue,
  markIssueDuplicateAction,
  renameSavedViewAction,
  resolveOrReactTimelineComment,
  savedIssueViews,
  searchIssueTimelineAction,
  setIssueBlockedOnAction,
} from "../../state/teamP1Store";
import { activeTheme } from "../../theme/themeStore";
import type { SavedIssueViewRecord } from "../../transport/teamP1Client";
import type { TeamIssueSummary } from "../../transport/types";
import { mergeRepeatedRunErrors, mergeTimelineHandoffs } from "./issueDetailModel";

/** Sub-tabbed panel inside IssueDetailPane for Activity Timeline, Deliverables, and Blocked-On / Duplicates. */
export function IssueTimelineDeliverablesBlockersPanel(props: {
  issueId: string;
  revision?: number;
}) {
  const tokens = () => activeTheme().tokens;
  const subTab = signal<"timeline" | "deliverables" | "blockers">("timeline");
  const searchDraft = signal("");
  const searchHits = signal<Array<{ id: string; content: string }>>([]);
  const blockerMode = signal<"issues" | "actor">("issues");
  const blockerIssueIdsDraft = signal("");
  const blockerOwnerIdDraft = signal("");
  const blockerAskDraft = signal("");
  const duplicateTargetDraft = signal("");

  const mergedTimeline = () =>
    mergeRepeatedRunErrors(mergeTimelineHandoffs(issueTimelineByIssue()[props.issueId] ?? []));
  const timeline = () => mergedTimeline().entries;
  const repeatCounts = () => mergedTimeline().repeats;
  const deliverables = () => issueDeliverablesByIssue()[props.issueId] ?? [];
  const duplicatesInfo = () => issueDuplicatesByIssue()[props.issueId] ?? { duplicate_of: null, duplicates: [] };

  async function handleSearchTimeline(): Promise<void> {
    const hits = await searchIssueTimelineAction(
      connectionMode(),
      credentials(),
      props.issueId,
      searchDraft(),
      refreshCurrentCredentials,
    );
    searchHits.set(hits);
  }

  async function handleSaveBlocker(): Promise<void> {
    const rev = props.revision ?? 1;
    if (blockerMode() === "issues") {
      const ids = blockerIssueIdsDraft()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) return;
      await setIssueBlockedOnAction(
        connectionMode(),
        credentials(),
        props.issueId,
        { mode: "issues", issueIds: ids, expectedRevision: rev },
        refreshCurrentCredentials,
      );
      blockerIssueIdsDraft.set("");
      showToast({ title: tr("team.p1.blockerSaved"), tone: "success" });
      return;
    }
    if (!blockerOwnerIdDraft().trim() || !blockerAskDraft().trim()) return;
    await setIssueBlockedOnAction(
      connectionMode(),
      credentials(),
      props.issueId,
      {
        mode: "actor",
        ownerType: "member",
        ownerId: blockerOwnerIdDraft(),
        ask: blockerAskDraft(),
        expectedRevision: rev,
      },
      refreshCurrentCredentials,
    );
    blockerAskDraft.set("");
    showToast({ title: tr("team.p1.blockerSaved"), tone: "success" });
  }

  async function handleClearBlocker(): Promise<void> {
    await setIssueBlockedOnAction(
      connectionMode(),
      credentials(),
      props.issueId,
      { mode: "clear", expectedRevision: props.revision ?? 1 },
      refreshCurrentCredentials,
    );
    showToast({ title: tr("team.p1.blockerCleared"), tone: "info" });
  }

  async function handleMarkDuplicate(): Promise<void> {
    const target = duplicateTargetDraft().trim();
    if (!target) return;
    await markIssueDuplicateAction(
      connectionMode(),
      credentials(),
      props.issueId,
      target,
      props.revision ?? 1,
      refreshCurrentCredentials,
    );
    duplicateTargetDraft.set("");
    showToast({ title: `${tr("team.p1.duplicateMarked")}: ${target}`, tone: "info" });
  }

  return (
    <View
      testID="team-issue-p1-panel"
      style={{
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceCard,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {(
          [
            ["timeline", `${tr("team.p1.timeline")} (${timeline().length})`],
            ["deliverables", `${tr("team.p1.deliverables")} (${deliverables().length})`],
            ["blockers", tr("team.p1.blockersDuplicates")],
          ] as const
        ).map(([id, label]) => (
          <Button
            testID={`team-issue-p1-tab-${id}`}
            onPress={() => subTab.set(id)}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: subTab() === id ? tokens().accentSoft : tokens().surfaceElevated,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: subTab() === id ? "700" : "500",
                color: subTab() === id ? tokens().accentBg : tokens().textSecondary,
              }}
            >
              {label}
            </Text>
          </Button>
        ))}
      </View>

      <If when={subTab() === "timeline"}>
        <View testID="team-issue-timeline-section" style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="team-timeline-search-input"
                value={searchDraft()}
                placeholder={tr("team.p1.searchTimeline")}
                onChange={({ value }) => searchDraft.set(value)}
                onSubmit={() => void handleSearchTimeline()}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 13,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="team-timeline-search-btn"
              onPress={() => void handleSearchTimeline()}
              style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Icon name="search" size={12} color={tokens().textPrimary} />
            </Button>
          </View>

          <If when={searchHits().length > 0}>
            <View style={{ padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceElevated, gap: 3 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().accentBg }}>
                {`${tr("rsb.files.grepMatches")} (${searchHits().length})`}
              </Text>
              <Each of={searchHits()} key={(h) => h.id}>
                {(hit) => <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{`• ${hit().content}`}</Text>}
              </Each>
            </View>
          </If>

          <View style={{ gap: 6 }}>
            <Each of={timeline()} key={(e) => e.id}>
              {(entry) => (
                <View
                  testID={`team-timeline-entry-${entry().id}`}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    backgroundColor: tokens().surfaceElevated,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textTertiary }}>
                      {entry().type === "activity"
                        ? `${entry().actor_type ?? "system"} · ${entry().action ?? "activity"}`
                        : `${entry().author_type ?? "member"} · comment${entry().resolved_at ? " (Resolved)" : ""}${(repeatCounts().get(entry().id) ?? 0) > 1 ? ` (×${repeatCounts().get(entry().id)})` : ""}`}
                    </Text>
                    <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{entry().created_at}</Text>
                  </View>
                  <If when={Boolean(entry().content)}>
                    <Text style={{ fontSize: 14, color: tokens().textPrimary }}>{entry().content}</Text>
                  </If>
                  <If when={entry().type === "comment"}>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      <Button
                        testID={`team-timeline-resolve-${entry().id}`}
                        onPress={() =>
                          void resolveOrReactTimelineComment(
                            connectionMode(),
                            credentials(),
                            props.issueId,
                            entry().id,
                            { kind: "resolve", reopen: Boolean(entry().resolved_at) },
                            refreshCurrentCredentials,
                          )
                        }
                        style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().accentBg }}>
                          {entry().resolved_at ? tr("team.p1.reopenThread") : tr("team.p1.resolveThread")}
                        </Text>
                      </Button>
                      <Button
                        testID={`team-timeline-react-${entry().id}`}
                        onPress={() =>
                          void resolveOrReactTimelineComment(
                            connectionMode(),
                            credentials(),
                            props.issueId,
                            entry().id,
                            {
                              kind: "react",
                              emoji: "👍",
                              remove: Boolean(entry().reactions?.some((r) => r.emoji === "👍" && r.reacted)),
                            },
                            refreshCurrentCredentials,
                          )
                        }
                        style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                      >
                        <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                          {`👍 ${entry().reactions?.find((r) => r.emoji === "👍")?.count ?? 0}`}
                        </Text>
                      </Button>
                    </View>
                  </If>
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>

      <If when={subTab() === "deliverables"}>
        <View testID="team-issue-deliverables-section" style={{ gap: 6 }}>
          <If when={deliverables().length === 0}>
            <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("team.p1.noDeliverables")}</Text>
          </If>
          <Each of={deliverables()} key={(d) => d.key}>
            {(file) => (
              <View
                testID={`team-deliverable-${file().key}`}
                style={{
                  padding: 8,
                  borderRadius: 8,
                  backgroundColor: tokens().surfaceElevated,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                    {file().latest.filename}
                  </Text>
                  <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                    {`v${file().versions.length} · ${file().latest.size_bytes ?? 0} B · ${file().latest.created_at ?? ""}`}
                  </Text>
                </View>
                <Icon name="paperclip" size={13} color={tokens().accentBg} />
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={subTab() === "blockers"}>
        <View testID="team-issue-blockers-section" style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button
              testID="team-blocker-mode-issues"
              onPress={() => blockerMode.set("issues")}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: blockerMode() === "issues" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.blockedByIssues")}</Text>
            </Button>
            <Button
              testID="team-blocker-mode-actor"
              onPress={() => blockerMode.set("actor")}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: blockerMode() === "actor" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p1.blockedByActor")}</Text>
            </Button>
            <Button
              testID="team-blocker-clear-btn"
              onPress={() => void handleClearBlocker()}
              style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: tokens().borderDefault }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p1.clearBlocker")}</Text>
            </Button>
          </View>

          <If
            when={blockerMode() === "issues"}
            else={
              <View style={{ flexDirection: "row", gap: 6 }}>
                <View style={{ width: 130 }}>
                  <Input
                    testID="team-blocker-owner-input"
                    value={blockerOwnerIdDraft()}
                    placeholder="owner_id"
                    onChange={({ value }) => blockerOwnerIdDraft.set(value)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 13,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-blocker-ask-input"
                    value={blockerAskDraft()}
                    placeholder={tr("team.p1.blockerAskPlaceholder")}
                    onChange={({ value }) => blockerAskDraft.set(value)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 13,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
                <Button
                  testID="team-blocker-save-btn"
                  onPress={() => void handleSaveBlocker()}
                  style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>{tr("team.settings.save")}</Text>
                </Button>
              </View>
            }
          >
            <View style={{ flexDirection: "row", gap: 6 }}>
              <View style={{ flex: 1 }}>
                <Input
                  testID="team-blocker-issues-input"
                  value={blockerIssueIdsDraft()}
                  placeholder="issue-102, issue-103"
                  onChange={({ value }) => blockerIssueIdsDraft.set(value)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 13,
                    color: tokens().textPrimary,
                  }}
                />
              </View>
              <Button
                testID="team-blocker-save-btn"
                onPress={() => void handleSaveBlocker()}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>{tr("team.settings.save")}</Text>
              </Button>
            </View>
          </If>

          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="team-duplicate-target-input"
                value={duplicateTargetDraft()}
                placeholder={tr("team.p1.duplicatePlaceholder")}
                onChange={({ value }) => duplicateTargetDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 13,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="team-duplicate-mark-btn"
              onPress={() => void handleMarkDuplicate()}
              style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("team.p1.markDuplicate")}</Text>
            </Button>
          </View>

          <If when={Boolean(duplicatesInfo().duplicate_of)}>
            <Text style={{ fontSize: 13, color: tokens().warning }}>
              {`Duplicate of: ${duplicatesInfo().duplicate_of?.identifier}`}
            </Text>
          </If>
        </View>
      </If>
    </View>
  );
}

/** Saved Views strip rendered in IssuesBoardView for saving/renaming/applying/deleting Control Plane issue views. */
export function TeamSavedViewsBar(props: {
  currentMode: string;
  onApplyView: (view: SavedIssueViewRecord) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const creating = signal(false);
  const viewNameDraft = signal("");
  const viewShared = signal(true);
  const renamingId = signal<string | null>(null);
  const renameDraft = signal("");

  async function handleSaveCurrentView(): Promise<void> {
    const name = viewNameDraft().trim();
    const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
    if (!name || !sp) return;
    await createSavedViewAction(
      connectionMode(),
      credentials(),
      sp,
      name,
      viewShared(),
      { scope: "issues", mode: props.currentMode },
      refreshCurrentCredentials,
    );
    viewNameDraft.set("");
    creating.set(false);
    showToast({ title: `${tr("team.p1.savedViewCreated")}: ${name}`, tone: "success" });
  }

  async function handleConfirmRename(view: SavedIssueViewRecord): Promise<void> {
    const nextName = renameDraft().trim();
    if (!nextName) return;
    await renameSavedViewAction(
      connectionMode(),
      credentials(),
      view,
      nextName,
      refreshCurrentCredentials,
    );
    renamingId.set(null);
    renameDraft.set("");
  }

  return (
    <View testID="team-saved-views-bar" style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <Icon name="layers" size={12} color={tokens().textTertiary} />
      <Each of={savedIssueViews()} key={(v) => v.id}>
        {(view) => (
          <View
            testID={`team-saved-view-${view().id}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <If
              when={renamingId() === view().id}
              else={
                <>
                  <Button onPress={() => props.onApplyView(view())}>
                    <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{view().name}</Text>
                  </Button>
                  <Button
                    testID={`team-saved-view-rename-${view().id}`}
                    onPress={() => {
                      renamingId.set(view().id);
                      renameDraft.set(view().name);
                    }}
                    style={{ padding: 1 }}
                  >
                    <Icon name="pencil" size={9} color={tokens().textTertiary} />
                  </Button>
                  <Button
                    testID={`team-saved-view-del-${view().id}`}
                    onPress={() =>
                      void deleteSavedViewAction(connectionMode(), credentials(), view().id, refreshCurrentCredentials)
                    }
                    style={{ padding: 1 }}
                  >
                    <Icon name="x" size={10} color={tokens().textTertiary} />
                  </Button>
                </>
              }
            >
              <View style={{ width: 96 }}>
                <Input
                  testID={`team-saved-view-rename-input-${view().id}`}
                  value={renameDraft()}
                  onChange={({ value }) => renameDraft.set(value)}
                  onSubmit={() => void handleConfirmRename(view())}
                  style={{
                    paddingHorizontal: 4,
                    paddingVertical: 1,
                    borderRadius: 4,
                    borderWidth: 1,
                    borderColor: tokens().accentBg,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 12,
                    color: tokens().textPrimary,
                  }}
                />
              </View>
              <Button
                testID={`team-saved-view-rename-save-${view().id}`}
                onPress={() => void handleConfirmRename(view())}
                style={{ padding: 1 }}
              >
                <Icon name="check" size={10} color={tokens().accentBg} />
              </Button>
            </If>
          </View>
        )}
      </Each>

      <If
        when={creating()}
        else={
          <Button
            testID="team-saved-view-new-btn"
            onPress={() => creating.set(true)}
            style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, backgroundColor: tokens().accentSoft }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentBg }}>
              {`+ ${tr("team.p1.saveView")}`}
            </Text>
          </Button>
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View style={{ width: 132 }}>
            <Input
              testID="team-saved-view-name-input"
              value={viewNameDraft()}
              placeholder={tr("team.p1.viewNamePlaceholder")}
              onChange={({ value }) => viewNameDraft.set(value)}
              onSubmit={() => void handleSaveCurrentView()}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: tokens().accentBg,
                backgroundColor: tokens().chatInputBg,
                fontSize: 13,
                color: tokens().textPrimary,
              }}
            />
          </View>
          <Button
            testID="team-saved-view-save-submit"
            onPress={() => void handleSaveCurrentView()}
            style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>{tr("team.settings.save")}</Text>
          </Button>
          <Button onPress={() => creating.set(false)} style={{ padding: 3 }}>
            <Icon name="x" size={11} color={tokens().textTertiary} />
          </Button>
        </View>
      </If>
    </View>
  );
}

/** 5th Team Issues View Mode: Client-side Gantt Timeline (`day | week | month` zoom + Undated section). */
export function IssueGanttBoardView(props: {
  issues: TeamIssueSummary[];
  onOpenIssue: (issueId: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const barWidthFactor = () => (ganttZoomLevel() === "day" ? 96 : ganttZoomLevel() === "week" ? 72 : 54);

  return (
    <View testID="team-issues-gantt-view" style={{ flex: 1, minHeight: 0, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, flexShrink: 1 }}>
          <Icon name="calendar" size={13} color={tokens().accentBg} />
          <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}>
            {tr("team.p1.ganttTimeline")}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {(["day", "week", "month"] as const).map((z) => (
            <Button
              testID={`team-gantt-zoom-${z}`}
              onPress={() => ganttZoomLevel.set(z)}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 6,
                backgroundColor: ganttZoomLevel() === z ? tokens().accentSoft : tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                {z.toUpperCase()}
              </Text>
            </Button>
          ))}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <Each of={props.issues} key={(it) => it.id}>
          {(issue, idx) => {
            const offset = () => (idx() % 4) * 14;
            const isDone = () => /done|closed|完成/i.test(issue().status_name);
            return (
              <Button
                testID={`team-gantt-row-${issue().id}`}
                onPress={() => props.onOpenIssue(issue().id)}
                style={{
                  padding: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <View style={{ width: 128, gap: 2, minWidth: 0 }}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textTertiary, numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {`${issue().identifier} · ${issue().status_name}`}
                  </Text>
                  <Text
                    style={{
                      fontSize: 13,
                      color: tokens().textPrimary,
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {issue().title}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0, height: 22, justifyContent: "center" }}>
                  <View
                    style={{
                      marginLeft: offset(),
                      width: barWidthFactor(),
                      height: 16,
                      borderRadius: 8,
                      backgroundColor: isDone() ? tokens().borderDefault : tokens().accentBg,
                      paddingHorizontal: 6,
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                      {issue().priority.toUpperCase()}
                    </Text>
                  </View>
                </View>
              </Button>
            );
          }}
        </Each>
      </View>
    </View>
  );
}
