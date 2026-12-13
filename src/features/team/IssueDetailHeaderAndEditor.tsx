import { Clipboard, Text, View, cleanup, effect, signal } from "nsh";
import { Button, Input, Select, type SelectItem } from "nsh/base";
import { MarkdownRenderer } from "../../components/chat/MarkdownRenderer";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  assignActiveIssue,
  connectionMode,
  credentials,
  issuesById,
  patchActiveIssue,
  refreshCurrentCredentials,
  saveActiveIssueTextField,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { issueReactionsByIssue, toggleIssueReactionAction } from "../../state/teamP2Store";
import { spaceLabels, spaceStatuses } from "../../state/teamSpaceSettingsStore";
import {
  pinnedTeamItems,
  retryIssueRunAction,
  runsByIssue,
  spaceIssues,
  spaceProjects,
  togglePinTeamItem,
} from "../../state/teamStore";
import { toggleIssueLabelAction } from "../../state/teamWaveCStore";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import { themeShadow } from "../../theme/elevation";
import { CHROME, FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamIssueDetail, TeamIssueSummary } from "../../transport/types";
import {
  IssueFindBar,
  IssueMoreMenu,
  IssueSidebarCustomizePopover,
  RevisionConflictCompare,
} from "./IssueHeaderOverlays";
import {
  DESCRIPTION_AUTOSAVE_MS,
  QUICK_EMOJI,
  findMatchesInIssue,
} from "./issueDetailModel";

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
  { value: "none", title: "None" },
];

/**
 * Upstream `IssueDetailPage.tsx` header + Status banners (Archived / Blocked / Failed Run) +
 * Editable Title & Description (with 409 conflict diff and 1500ms autosave) +
 * Compact property strip + 8-emoji reactions.
 */
export function IssueDetailHeaderAndEditor(props: {
  issue: () => TeamIssueDetail;
  extrasOpen: () => boolean;
  onToggleExtras: () => void;
}) {
  const tokens = () => activeTheme().tokens;

  const findOpen = signal(false);
  const findQuery = signal("");
  const findHitIdx = signal(0);
  const customizeOpen = signal(false);
  const moreMenuOpen = signal(false);

  const editingTitle = signal(false);
  const titleDraft = signal("");
  const titleBase = signal("");
  const titleConflict = signal<{ server: string; local: string } | null>(null);

  const editingDesc = signal(false);
  const descDraft = signal("");
  const descBase = signal("");
  const descConflict = signal<{ server: string; local: string } | null>(null);
  let descAutosaveTimer: ReturnType<typeof setTimeout> | null = null;

  function clearDescTimer(): void {
    if (descAutosaveTimer !== null) {
      clearTimeout(descAutosaveTimer);
      descAutosaveTimer = null;
    }
  }

  function flushPendingDescription(targetIssueId: string): void {
    if (descAutosaveTimer === null || !targetIssueId) return;
    clearDescTimer();
    const pendingVal = descDraft();
    const pendingBase = descBase();
    if (pendingVal === pendingBase) return;
    void saveActiveIssueTextField("description", pendingVal, pendingBase, targetIssueId).catch((err) => {
      reportSilentError("team.issueDetail.flushDescription", err);
      showToast({ title: `${tr("team.detail.saveFailed")}: ${err instanceof Error ? err.message : String(err)}`, tone: "error" });
    });
  }

  let prevIssueId = "";
  cleanup(() => {
    flushPendingDescription(prevIssueId || props.issue().id);
    clearDescTimer();
  });

  effect(() => {
    const id = props.issue().id;
    if (id === prevIssueId) return;
    if (prevIssueId) flushPendingDescription(prevIssueId);
    prevIssueId = id;
    clearDescTimer();
    editingTitle.set(false);
    titleConflict.set(null);
    editingDesc.set(false);
    descConflict.set(null);
    moreMenuOpen.set(false);
    customizeOpen.set(false);
    findHitIdx.set(0);
  });

  const subIssues = () => spaceIssues().filter((it) => it.parent_issue_id === props.issue().id);
  const runs = () => runsByIssue()[props.issue().id] ?? [];
  const activeRuns = () => runs().filter((r) => r.status === "running" || r.status === "queued" || r.status === "dispatched");
  const latestFailedRun = () => {
    const first = runs()[0];
    return first && (first.status === "failed" || first.status === "error") ? first : null;
  };
  const projectName = () => {
    const pid = props.issue().project_id;
    return pid ? spaceProjects().find((p) => p.id === pid)?.name ?? "" : "";
  };
  const findHits = () => (findOpen() ? findMatchesInIssue(props.issue(), subIssues(), findQuery()) : []);
  const activeFindHit = () => {
    const hits = findHits();
    if (hits.length === 0) return null;
    const idx = ((findHitIdx() % hits.length) + hits.length) % hits.length;
    return { hit: hits[idx], index: idx, total: hits.length };
  };
  const reactions = () => issueReactionsByIssue()[props.issue().id] ?? props.issue().reactions ?? {};

  const popupStyle = () => ({
    backgroundColor: themeColor("popover", tokens().surfaceElevated),
    borderWidth: 1,
    borderColor: themeColor("border-default", tokens().borderDefault),
    borderRadius: RADIUS.lg,
    padding: SPACE["1"],
    boxShadow: themeShadow("menu"),
  });

  const itemStyle = () => ({
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["1.5"],
    borderRadius: RADIUS.md,
    fontSize: FONT["13"],
    color: themeColor("text-primary", tokens().textPrimary),
  });

  const assigneeItems = (): SelectItem[] => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => ({
        value: `employee:${e.id}`,
        title: `${e.display_name || e.name} (${tr("team.mention.employee")})`,
      })),
      ...Object.values(cat.members).map((m) => ({
        value: `member:${m.id}`,
        title: m.display_name || m.name,
      })),
      ...Object.values(cat.squads).map((s) => ({
        value: `squad:${s.id}`,
        title: `${s.name} (${tr("team.mention.squad")})`,
      })),
    ];
  };

  function renderPillTrigger(label: string) {
    return (
      <View
        style={{
          height: 26,
          maxWidth: 156,
          paddingHorizontal: SPACE["2"],
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1"],
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
        }}
      >
        <Text
          style={{
            fontSize: FONT["13"],
            color: themeColor("text-primary", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
            flexShrink: 1,
          }}
        >
          {label}
        </Text>
        <Icon name="chevron-down" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
      </View>
    );
  }

  async function commitTitle(forceBase?: string): Promise<void> {
    const next = titleDraft().trim();
    if (!next) {
      editingTitle.set(false);
      return;
    }
    try {
      const res = await saveActiveIssueTextField("title", next, forceBase ?? titleBase());
      if (res?.conflict) {
        titleConflict.set({ server: res.issue.title, local: next });
        return;
      }
      titleConflict.set(null);
      editingTitle.set(false);
    } catch (err) {
      reportSilentError("team.issueDetail.saveTitle", err);
      showToast({ title: `${tr("team.detail.saveFailed")}: ${err instanceof Error ? err.message : String(err)}`, tone: "error" });
    }
  }

  async function commitDescription(forceBase?: string, keepOpen = false): Promise<void> {
    clearDescTimer();
    const next = descDraft();
    try {
      const res = await saveActiveIssueTextField("description", next, forceBase ?? descBase());
      if (res?.conflict) {
        descConflict.set({ server: res.issue.description, local: next });
        return;
      }
      descConflict.set(null);
      descBase.set(next);
      if (!keepOpen) editingDesc.set(false);
    } catch (err) {
      reportSilentError("team.issueDetail.saveDescription", err);
      showToast({ title: `${tr("team.detail.saveFailed")}: ${err instanceof Error ? err.message : String(err)}`, tone: "error" });
    }
  }

  function scheduleDescAutosave(val: string): void {
    descDraft.set(val);
    clearDescTimer();
    descAutosaveTimer = setTimeout(() => {
      void commitDescription(undefined, true);
    }, DESCRIPTION_AUTOSAVE_MS);
  }

  function copyIdentifier(): void {
    const idf = props.issue().identifier;
    void Clipboard.writeText(idf).catch((err) => reportSilentError("team.issueDetail.copyId", err));
    showToast({ title: trVars("team.detail.identifierCopied", { identifier: idf }), tone: "info" });
  }

  return (
    <View style={{ gap: SPACE["2.5"], width: "100%", minWidth: 0 }}>
      {/* Header row */}
      <View
        style={{
          minHeight: CHROME.headerHeight - 10,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["2"],
          paddingBottom: SPACE["1.5"],
          borderBottomWidth: 1,
          borderColor: themeColor("border", tokens().borderSubtle),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexShrink: 1, minWidth: 0 }}>
          <If when={Boolean(projectName())}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis", maxWidth: 140 }}>
              {projectName()}
            </Text>
            <Icon name="chevron-right" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
          </If>
          <Button
            testID="team-issue-identifier-btn"
            onPress={copyIdentifier}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm }}
          >
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-cta-bg", tokens().accentBg) }}>
              {props.issue().identifier}
            </Text>
          </Button>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
            {resolveActorName(
              props.issue().space_id || activeSpaceId(),
              props.issue().assignee_type ?? "member",
              props.issue().assignee_id,
              props.issue().assignee_name,
            )}
          </Text>
          <If when={activeRuns().length > 0}>
            <View
              testID="team-issue-working-chip"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
                paddingHorizontal: SPACE["2"],
                paddingVertical: SPACE["0.5"],
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("accent", tokens().accentSoft),
              }}
            >
              <Icon name="activity" size={11} color={themeColor("accent-cta-bg", tokens().accentBg)} />
              <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                {trVars("team.detail.workingChip", { count: activeRuns().length })}
              </Text>
            </View>
          </If>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
          <Button
            testID="team-issue-pin-btn"
            tooltip={beatriceTooltip(
              pinnedTeamItems().some((p) => p.id === props.issue().id) ? tr("team.detail.unpin") : tr("team.detail.pin"),
            )}
            onPress={() => {
              void togglePinTeamItem(
                { id: props.issue().id, identifier: props.issue().identifier, title: props.issue().title, item_type: "issue" },
                { mode: connectionMode(), creds: credentials(), spaceId: props.issue().space_id || activeSpaceId(), refreshToken: refreshCurrentCredentials },
              );
            }}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 26,
              width: 26,
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="pin"
              size={12}
              color={
                pinnedTeamItems().some((p) => p.id === props.issue().id)
                  ? themeColor("warning-fg", tokens().warning)
                  : themeColor("text-tertiary", tokens().textTertiary)
              }
            />
          </Button>
          <Button
            testID="team-issue-find-btn"
            tooltip={beatriceTooltip(tr("team.detail.findPlaceholder"))}
            onPress={() => {
              findOpen.set(!findOpen());
              if (!findOpen()) {
                findQuery.set("");
                findHitIdx.set(0);
              }
            }}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 26,
              width: 26,
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: findOpen() ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border-default", tokens().borderDefault),
              backgroundColor: findOpen() ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="search" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
          <Button
            testID="team-issue-sidebar-customize-btn"
            tooltip={beatriceTooltip(tr("team.detail.sidebarCustomize"))}
            onPress={() => {
              customizeOpen.set(!customizeOpen());
              moreMenuOpen.set(false);
            }}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 26,
              width: 26,
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: customizeOpen() ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border-default", tokens().borderDefault),
              backgroundColor: customizeOpen() ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="sliders-horizontal" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
          <Button
            testID="team-issue-more-btn"
            tooltip={beatriceTooltip(tr("team.detail.more"))}
            onPress={() => {
              moreMenuOpen.set(!moreMenuOpen());
              customizeOpen.set(false);
            }}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 26,
              width: 26,
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: moreMenuOpen() ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border-default", tokens().borderDefault),
              backgroundColor: moreMenuOpen() ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="more-horizontal" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
        </View>
      </View>

      <If when={findOpen()}>
        <IssueFindBar
          query={findQuery}
          activeHit={activeFindHit}
          onChangeQuery={(q) => {
            findQuery.set(q);
            findHitIdx.set(0);
          }}
          onPrev={() => findHitIdx.set(findHitIdx() - 1)}
          onNext={() => findHitIdx.set(findHitIdx() + 1)}
          onClose={() => {
            findOpen.set(false);
            findQuery.set("");
          }}
        />
      </If>

      <If when={customizeOpen()}>
        <IssueSidebarCustomizePopover />
      </If>

      <If when={moreMenuOpen()}>
        <IssueMoreMenu issue={props.issue} onCopyIdentifier={copyIdentifier} onClose={() => moreMenuOpen.set(false)} />
      </If>

      {/* Status Banners */}
      <If when={Boolean(props.issue().archived_at)}>
        <View
          testID="team-issue-archived-banner"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["2"],
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flex: 1, minWidth: 0 }}>
            <Icon name="archive" size={13} color={themeColor("warning-fg", tokens().warning)} />
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary), flex: 1 }}>
              {tr("team.detail.archivedNote")}
            </Text>
          </View>
          <Button
            testID="team-issue-unarchive-btn"
            onPress={() => void patchActiveIssue({ archived: false })}
            style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
          >
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.detail.unarchive")}
            </Text>
          </Button>
        </View>
      </If>

      <If when={Boolean(props.issue().unblock)}>
        <View
          testID="team-issue-blocked-banner"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("warning-fg", tokens().warning),
            backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated),
          }}
        >
          <Icon name="hand" size={13} color={themeColor("warning-fg", tokens().warning)} />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary), flex: 1 }}>
            {props.issue().unblock?.ask ||
              props.issue().unblock?.issues?.map((i) => i.identifier).join(", ") ||
              tr("team.detail.sidebar.waiting")}
          </Text>
        </View>
      </If>

      <If when={latestFailedRun()}>
        {(run) => (
          <View
            testID="team-issue-failed-run-banner"
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["2"],
              paddingHorizontal: SPACE["2.5"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("error-border", tokens().destructive),
              backgroundColor: themeColor("error-bg", tokens().surfaceElevated),
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flex: 1, minWidth: 0 }}>
              <Icon name="circle-alert" size={13} color={themeColor("error-fg", tokens().destructive)} />
              <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive), flex: 1, numberOfLines: 1, textOverflow: "ellipsis" }}>
                {`${tr("team.detail.runFailedBanner")}: ${run().summary || run().employee_name}`}
              </Text>
            </View>
            <Button
              testID="team-issue-failed-run-retry"
              onPress={() => {
                void retryIssueRunAction({
                  mode: connectionMode(),
                  creds: credentials(),
                  issueId: props.issue().id,
                  runId: run().id,
                  fresh: false,
                  refreshToken: refreshCurrentCredentials,
                });
              }}
              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{tr("team.replay")}</Text>
            </Button>
          </View>
        )}
      </If>

      {/* Editable Title + 409 Diff */}
      <If
        when={editingTitle()}
        else={
          <Button
            testID="team-issue-title-display"
            tooltip={beatriceTooltip(tr("team.detail.editTitleHint"))}
            onPress={() => {
              titleBase.set(props.issue().title);
              titleDraft.set(props.issue().title);
              editingTitle.set(true);
            }}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{ paddingVertical: SPACE["1"], paddingHorizontal: SPACE["1"], borderRadius: RADIUS.md, alignItems: "flex-start" }}
          >
            <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {props.issue().title}
            </Text>
          </Button>
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-issue-title-input"
              value={titleDraft()}
              onChange={({ value }) => titleDraft.set(value)}
              onSubmit={() => void commitTitle()}
              style={{
                paddingHorizontal: SPACE["2"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("chat-input-border-focus", tokens().accentBg),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT.base,
                fontWeight: WEIGHT.semibold,
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            />
          </View>
          <Button
            testID="team-issue-title-save-btn"
            onPress={() => void commitTitle()}
            style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1.5"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
          >
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
              {tr("team.settings.save")}
            </Text>
          </Button>
          <Button
            testID="team-issue-title-cancel-btn"
            onPress={() => {
              editingTitle.set(false);
              titleConflict.set(null);
            }}
            style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1.5"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("common.cancel")}</Text>
          </Button>
        </View>
      </If>

      <If when={titleConflict()}>
        {(conflict) => (
          <RevisionConflictCompare
            field="title"
            serverValue={conflict().server}
            localValue={conflict().local}
            onUseServer={() => {
              titleConflict.set(null);
              editingTitle.set(false);
            }}
            onKeepLocal={() => void commitTitle(conflict().server)}
          />
        )}
      </If>

      {/* Compact Properties Strip */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
        <Select
          testID="team-issue-assignee-select"
          items={assigneeItems()}
          value={`${props.issue().assignee_type ?? "member"}:${props.issue().assignee_id ?? ""}`}
          onChange={({ value }) => {
            if (!value) return;
            const [kind, ...rest] = value.split(":");
            const id = rest.join(":");
            const aType = kind === "employee" || kind === "squad" ? kind : "member";
            const title = assigneeItems().find((it) => it.value === value)?.title ?? id;
            void assignActiveIssue(id, aType, title);
          }}
          offset={4}
          popupStyle={popupStyle()}
          itemStyle={itemStyle()}
          trigger={renderPillTrigger(
            resolveActorName(props.issue().space_id || activeSpaceId(), props.issue().assignee_type ?? "member", props.issue().assignee_id, props.issue().assignee_name),
          )}
        />
        <Select
          testID="team-issue-status-select"
          items={spaceStatuses().length > 0 ? spaceStatuses().map((s) => ({ value: s.name, title: s.name })) : FALLBACK_STATUS_ITEMS}
          value={props.issue().status_name}
          onChange={({ value }) => {
            if (value) void patchActiveIssue({ status_name: value });
          }}
          offset={4}
          popupStyle={popupStyle()}
          itemStyle={itemStyle()}
          trigger={renderPillTrigger(props.issue().status_name)}
        />
        <Select
          testID="team-issue-priority-select"
          items={PRIORITY_ITEMS}
          value={props.issue().priority}
          onChange={({ value }) => {
            if (value) void patchActiveIssue({ priority: value as TeamIssueSummary["priority"] });
          }}
          offset={4}
          popupStyle={popupStyle()}
          itemStyle={itemStyle()}
          trigger={renderPillTrigger(props.issue().priority)}
        />

        <Each of={spaceLabels()} key={(l) => l.id}>
          {(lbl) => {
            const active = () => (props.issue().label_ids ?? []).includes(lbl().id);
            return (
              <Button
                testID={`team-issue-label-toggle-${lbl().id}`}
                onPress={() => {
                  void toggleIssueLabelAction({
                    mode: connectionMode(),
                    creds: credentials(),
                    issue: props.issue(),
                    labelId: lbl().id,
                    refreshToken: refreshCurrentCredentials,
                    patchLocalDetail: (nextLabels) => {
                      issuesById.update((map) => ({ ...map, [props.issue().id]: { ...props.issue(), label_ids: nextLabels } }));
                    },
                  });
                }}
                style={{
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["0.5"],
                  borderRadius: RADIUS.full,
                  borderWidth: 1,
                  borderColor: active() ? lbl().color ?? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border", tokens().borderSubtle),
                  backgroundColor: active() ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1"],
                }}
              >
                <View style={{ width: 6, height: 6, borderRadius: RADIUS.full, backgroundColor: lbl().color ?? themeColor("info-700", tokens().info) }} />
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{lbl().name}</Text>
              </Button>
            );
          }}
        </Each>

        <Button
          testID="team-issue-extras-toggle"
          onPress={props.onToggleExtras}
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("border", tokens().borderSubtle),
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {props.extrasOpen() ? tr("team.issueExtrasHide") : tr("team.issueExtrasShow")}
          </Text>
        </Button>
      </View>

      {/* Editable Description + 1500ms Autosave + 8-Emoji Reactions */}
      <View
        testID="team-issue-desc-card"
        style={{
          padding: SPACE["3.5"],
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("border", tokens().borderSubtle),
          backgroundColor: withBackdropAlpha(themeColor("surface-card-ivory", tokens().surfaceCard), wallpaperMode(), "eb"),
          gap: SPACE["2"],
        }}
      >
        <If
          when={editingDesc()}
          else={
            <View testID="team-issue-desc-view" style={{ gap: SPACE["2"] }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                  {tr("team.detail.editDescHint")}
                </Text>
                <Button
                  testID="team-issue-desc-edit-btn"
                  onPress={() => {
                    descBase.set(props.issue().description ?? "");
                    descDraft.set(props.issue().description ?? "");
                    editingDesc.set(true);
                  }}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1"],
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.sm,
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Icon name="pencil" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.p2.edit")}</Text>
                </Button>
              </View>
              <MarkdownRenderer content={props.issue().description || tr("team.detail.descPlaceholder")} />
            </View>
          }
        >
          <View style={{ gap: SPACE["2"] }}>
            <Input
              testID="team-issue-desc-input"
              multiline
              value={descDraft()}
              placeholder={tr("team.detail.descPlaceholder")}
              onChange={({ value }) => scheduleDescAutosave(value)}
              style={{
                minHeight: 110,
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["2"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("chat-input-border-focus", tokens().accentBg),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT["13"],
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            />
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["1.5"] }}>
              <Button
                testID="team-issue-desc-cancel-btn"
                onPress={() => {
                  clearDescTimer();
                  editingDesc.set(false);
                  descConflict.set(null);
                }}
                style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("common.cancel")}</Text>
              </Button>
              <Button
                testID="team-issue-desc-save-btn"
                onPress={() => void commitDescription(undefined, false)}
                style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
              >
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.settings.save")}</Text>
              </Button>
            </View>
          </View>
        </If>

        <If when={descConflict()}>
          {(conflict) => (
            <RevisionConflictCompare
              field="description"
              serverValue={conflict().server}
              localValue={conflict().local}
              onUseServer={() => {
                descConflict.set(null);
                editingDesc.set(false);
              }}
              onKeepLocal={() => void commitDescription(conflict().server, false)}
            />
          )}
        </If>

        <View
          testID="team-issue-reactions-bar"
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: SPACE["1"],
            paddingTop: SPACE["1.5"],
            borderTopWidth: 1,
            borderColor: themeColor("border", tokens().borderSubtle),
          }}
        >
          <Each of={[...QUICK_EMOJI]} key={(e) => e}>
            {(emoji, idx) => {
              const count = () => reactions()[emoji()] ?? 0;
              return (
                <Button
                  testID={`team-issue-quick-react-${idx()}`}
                  tooltip={beatriceTooltip(tr("team.detail.reactIssue"))}
                  onPress={() =>
                    void toggleIssueReactionAction(connectionMode(), credentials(), props.issue().id, emoji(), refreshCurrentCredentials)
                  }
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    paddingHorizontal: SPACE["1.5"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.full,
                    borderWidth: 1,
                    borderColor: count() > 0 ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border", tokens().borderSubtle),
                    backgroundColor: count() > 0 ? themeColor("accent", tokens().accentSoft) : themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {count() > 0 ? `${emoji()} ${count()}` : emoji()}
                  </Text>
                </Button>
              );
            }}
          </Each>
        </View>
      </View>
    </View>
  );
}
