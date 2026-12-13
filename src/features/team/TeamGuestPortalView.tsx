import { Scroll, Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpace,
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { guestSpacePreview } from "../../state/teamP2Store";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  deleteGuestIssueComment,
  fetchGuestIssueDetail,
  fetchGuestIssues,
  fetchGuestNotices,
  fetchGuestNotificationPrefs,
  fetchGuestProjectActivity,
  fetchGuestProjectProgress,
  fetchGuestProjects,
  markGuestNoticeRead,
  patchGuestIssueComment,
  postGuestIssueComment,
  saveGuestNotificationPrefs,
  toggleGuestCommentReaction,
  updateGuestIssueSubscription,
  type GuestIssueDetail,
  type GuestIssueSummary,
  type GuestNoticeItem,
  type GuestProjectActivityEntry,
  type GuestProjectItem,
  type GuestProjectProgress,
} from "../../transport/team/spaceSettingsGuestApi";
import {
  GUEST_COMMENT_MAX_LENGTH,
  GUEST_REACTION_EMOJIS,
  GUEST_SEARCH_MAX_LENGTH,
  appendGuestMention,
  buildDemoGuestDetail,
  countUnreadGuestNotices,
  sanitizeGuestMentionText,
} from "./spaceSettingsModel";
import { TeamLoadErrorBanner } from "./TeamNavBits";

type GuestNavMode = "projects" | "participating" | "notices";

/**
 * Full Guest Space Portal (`features/team/guests/GuestSpace.tsx`):
 * Strictly enforces guest permission boundaries (only `/team/v1/spaces/{id}/guest/*` endpoints,
 * zero admin/settings/employees/goals/autopilots/chat access).
 */
export function TeamGuestPortalView() {
  const tokens = () => activeTheme().tokens;
  const sp = () => activeSpace();
  const spId = () => activeSpaceId();

  const navMode = signal<GuestNavMode>("projects");
  const selectedProjectId = signal("");
  const selectedIssueId = signal("");
  const projectSubTab = signal<"issues" | "activity">("issues");
  const searchQuery = signal("");
  const loading = signal(false);
  const loadError = signal<string | null>(null);
  const busy = signal(false);

  const projects = signal<GuestProjectItem[]>([]);
  const issues = signal<GuestIssueSummary[]>([]);
  const notices = signal<GuestNoticeItem[]>([]);
  const archiveOnComment = signal(false);
  const activeDetail = signal<GuestIssueDetail | null>(null);
  const projectProgress = signal<GuestProjectProgress | null>(null);
  const activityEntries = signal<GuestProjectActivityEntry[]>([]);
  const activityCursor = signal<string | null>(null);

  const commentDraft = signal("");
  const editingComment = signal<{ id: string; revision: number } | null>(null);
  const notifPrefsLoaded = signal(connectionMode() === "demo");
  let lastSpaceId = spId();

  const selectedProject = () => projects().find((p) => p.id === selectedProjectId()) ?? null;
  const unreadNoticesCount = () => countUnreadGuestNotices(notices());

  async function refreshPortal(): Promise<void> {
    const id = spId();
    if (!id) return;
    loadError.set(null);
    const mode = connectionMode();
    const creds = credentials();
    if (mode === "demo" || !creds) {
      notifPrefsLoaded.set(true);
      const snap = guestSpacePreview();
      const demoProjects = snap?.projects.length
        ? snap.projects
        : [{ id: "proj-guest-1", title: `${tr("app.title")} Partner Delivery`, description: "Guest shared milestones & review issues" }];
      const demoIssues = snap?.issues.length
        ? snap.issues
        : [
            { id: "iss-guest-1", identifier: "BEA-201", title: "Review release checklist & sign-off", status: "in_review" },
            { id: "iss-guest-2", identifier: "BEA-202", title: "Confirm partner API contract", status: "in_progress" },
          ];
      const demoNotices = snap?.notices.length
        ? snap.notices
        : [{ id: "gn-1", issue_id: demoIssues[0].id, title: `New comment on ${demoIssues[0].identifier}`, read: false }];
      projects.set(demoProjects);
      const q = searchQuery().trim().toLowerCase();
      issues.set(
        q ? demoIssues.filter((i) => i.title.toLowerCase().includes(q) || i.identifier.toLowerCase().includes(q)) : demoIssues,
      );
      notices.set(demoNotices);
      if (selectedProjectId()) {
        projectProgress.set({ total: demoIssues.length, completed: 1, in_progress: 1, percent: 50 });
        activityEntries.set([
          {
            id: "act-1",
            action: "commented",
            author: "Allen",
            created_at: new Date().toISOString(),
            issue: { id: demoIssues[0].id, identifier: demoIssues[0].identifier, title: demoIssues[0].title },
          },
        ]);
      }
      if (selectedIssueId() && !activeDetail()) {
        const hit = demoIssues.find((i) => i.id === selectedIssueId()) ?? demoIssues[0];
        activeDetail.set(buildDemoGuestDetail(hit));
      }
      return;
    }

    loading.set(true);
    try {
      const [projList, noticeList, issueList] = await Promise.all([
        fetchGuestProjects(creds, id, refreshCurrentCredentials),
        fetchGuestNotices(creds, id, refreshCurrentCredentials),
        fetchGuestIssues(
          creds,
          id,
          {
            project_id: selectedProjectId() || undefined,
            q: searchQuery().trim() || undefined,
            participating: navMode() === "participating",
          },
          refreshCurrentCredentials,
        ),
      ]);
      projects.set(projList);
      notices.set(noticeList);
      issues.set(issueList);
      guestSpacePreview.set({ projects: projList, issues: issueList, notices: noticeList });

      if (navMode() === "notices") {
        notifPrefsLoaded.set(false);
        try {
          const pref = await fetchGuestNotificationPrefs(creds, id, refreshCurrentCredentials);
          archiveOnComment.set(pref.archive_on_comment);
          notifPrefsLoaded.set(true);
        } catch (prefErr) {
          reportSilentError("features.team.TeamGuestPortalView.notifPrefs", prefErr);
          notifPrefsLoaded.set(false);
        }
      }
      if (selectedProjectId()) {
        const prog = await fetchGuestProjectProgress(creds, id, selectedProjectId(), refreshCurrentCredentials).catch((e) => {
          reportSilentError("features.team.TeamGuestPortalView.progress", e);
          return null;
        });
        projectProgress.set(prog);
        if (projectSubTab() === "activity") {
          const act = await fetchGuestProjectActivity(creds, id, selectedProjectId(), undefined, refreshCurrentCredentials);
          activityEntries.set(act.entries);
          activityCursor.set(act.next_cursor);
        }
      }
      if (selectedIssueId()) {
        activeDetail.set(await fetchGuestIssueDetail(creds, id, selectedIssueId(), refreshCurrentCredentials));
      }
    } catch (err) {
      reportSilentError("features.team.TeamGuestPortalView.refresh", err);
      loadError.set(err instanceof Error ? err.message : tr("team.guest.loadFailed"));
    } finally {
      loading.set(false);
    }
  }

  effect(() => {
    const id = spId();
    if (id !== lastSpaceId) {
      lastSpaceId = id;
      selectedProjectId.set("");
      selectedIssueId.set("");
      activeDetail.set(null);
      projectProgress.set(null);
      activityEntries.set([]);
      activityCursor.set(null);
      commentDraft.set("");
      editingComment.set(null);
      notifPrefsLoaded.set(connectionMode() === "demo");
    }
    void navMode();
    void selectedProjectId();
    void selectedIssueId();
    void projectSubTab();
    void refreshPortal();
  });

  async function openIssue(issue: GuestIssueSummary): Promise<void> {
    selectedIssueId.set(issue.id);
    navMode.set("projects");
    commentDraft.set("");
    editingComment.set(null);
    if (connectionMode() === "demo" || !credentials()) {
      activeDetail.set(buildDemoGuestDetail(issue));
    }
  }

  async function handleOpenNotice(notice: GuestNoticeItem): Promise<void> {
    if (!notice.read) {
      notices.update((list) => list.map((n) => (n.id === notice.id ? { ...n, read: true } : n)));
      if (connectionMode() === "real" && credentials()) {
        await markGuestNoticeRead(credentials()!, spId(), notice.id, refreshCurrentCredentials).catch((err) =>
          reportSilentError("features.team.TeamGuestPortalView.markRead", err),
        );
      }
    }
    const existing = issues().find((i) => i.id === notice.issue_id);
    await openIssue(existing ?? { id: notice.issue_id, identifier: "ISSUE", title: notice.title, status: "open" });
  }

  async function handleToggleArchiveOnComment(checked: boolean): Promise<void> {
    if (!notifPrefsLoaded()) return;
    archiveOnComment.set(checked);
    if (connectionMode() === "real" && credentials()) {
      await saveGuestNotificationPrefs(credentials()!, spId(), checked, refreshCurrentCredentials);
    }
  }

  async function handleSubscription(action: "subscribe" | "unsubscribe" | "subtree" | "undo"): Promise<void> {
    const det = activeDetail();
    if (!det || busy()) return;
    busy.set(true);
    try {
      if (connectionMode() === "real" && credentials()) {
        await updateGuestIssueSubscription(credentials()!, spId(), det.id, action, refreshCurrentCredentials);
        activeDetail.set(await fetchGuestIssueDetail(credentials()!, spId(), det.id, refreshCurrentCredentials));
      } else {
        const nextSub = action === "subscribe" || action === "undo";
        activeDetail.set({
          ...det,
          subscribed: nextSub,
          can_undo_unsubscribe: action === "unsubscribe" || action === "subtree",
        });
      }
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : tr("team.guest.loadFailed"), tone: "error" });
    } finally {
      busy.set(false);
    }
  }

  async function handleReact(commentId: string, emoji: string, active: boolean): Promise<void> {
    const det = activeDetail();
    if (!det || busy()) return;
    busy.set(true);
    try {
      if (connectionMode() === "real" && credentials()) {
        await toggleGuestCommentReaction(credentials()!, spId(), det.id, commentId, emoji, active, refreshCurrentCredentials);
        activeDetail.set(await fetchGuestIssueDetail(credentials()!, spId(), det.id, refreshCurrentCredentials));
      } else {
        activeDetail.set({
          ...det,
          comments: det.comments.map((c) => {
            if (c.id !== commentId) return c;
            const hit = c.reactions.find((r) => r.emoji === emoji);
            if (!hit && active) {
              return { ...c, reactions: [...c.reactions, { emoji, count: 1, mine: true }] };
            }
            const updated = c.reactions
              .map((r) => (r.emoji === emoji ? { ...r, count: Math.max(0, r.count + (active ? 1 : -1)), mine: active } : r))
              .filter((r) => r.count > 0);
            return { ...c, reactions: updated };
          }),
        });
      }
    } finally {
      busy.set(false);
    }
  }

  async function handleSubmitComment(): Promise<void> {
    const det = activeDetail();
    const content = commentDraft().trim();
    if (!det || !content || busy()) return;
    busy.set(true);
    try {
      const ed = editingComment();
      if (connectionMode() === "real" && credentials()) {
        if (ed) {
          await patchGuestIssueComment(credentials()!, spId(), det.id, ed.id, content, ed.revision, refreshCurrentCredentials);
        } else {
          await postGuestIssueComment(credentials()!, spId(), det.id, content, refreshCurrentCredentials);
        }
        activeDetail.set(await fetchGuestIssueDetail(credentials()!, spId(), det.id, refreshCurrentCredentials));
      } else if (ed) {
        activeDetail.set({
          ...det,
          comments: det.comments.map((c) =>
            c.id === ed.id ? { ...c, content, revision: c.revision + 1 } : c,
          ),
        });
      } else {
        activeDetail.set({
          ...det,
          comments: [
            ...det.comments,
            {
              id: `gc-${Date.now()}`,
              content,
              author: credentials()?.displayName ?? "Guest",
              mine: true,
              deleted: false,
              revision: 1,
              reactions: [],
              attachments: [],
            },
          ],
        });
      }
      commentDraft.set("");
      editingComment.set(null);
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : tr("team.guest.loadFailed"), tone: "error" });
    } finally {
      busy.set(false);
    }
  }

  async function handleDeleteComment(commentId: string): Promise<void> {
    const det = activeDetail();
    if (!det || busy()) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.guest.confirmDeleteComment"),
      destructive: true,
    });
    if (!ok) return;
    busy.set(true);
    try {
      if (connectionMode() === "real" && credentials()) {
        await deleteGuestIssueComment(credentials()!, spId(), det.id, commentId, refreshCurrentCredentials);
        activeDetail.set(await fetchGuestIssueDetail(credentials()!, spId(), det.id, refreshCurrentCredentials));
      } else {
        activeDetail.set({
          ...det,
          comments: det.comments.map((c) => (c.id === commentId ? { ...c, deleted: true, content: "" } : c)),
        });
      }
      if (editingComment()?.id === commentId) {
        editingComment.set(null);
        commentDraft.set("");
      }
    } finally {
      busy.set(false);
    }
  }

  async function handleLoadMoreActivity(): Promise<void> {
    const cursor = activityCursor();
    if (!cursor || !selectedProjectId() || !credentials()) return;
    const page = await fetchGuestProjectActivity(credentials()!, spId(), selectedProjectId(), cursor, refreshCurrentCredentials);
    activityEntries.update((prev) => [...prev, ...page.entries]);
    activityCursor.set(page.next_cursor);
  }

  return (
    <View testID="team-guest-space-view" style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" }}>
      {/* Upstream GuestSpace.tsx:115 — 208px left sidebar strictly scoped to Guest routes */}
      <Scroll
        testID="guest-space-sidebar"
        style={{
          width: 208,
          minHeight: 0,
          borderRightWidth: 1,
          borderColor: themeColor("border-default", tokens().borderSubtle),
          backgroundColor: themeColor("sidebar", tokens().sidebarBg),
        }}
        contentStyle={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["3"], gap: SPACE["1"] }}
      >
        <View style={{ paddingHorizontal: SPACE["2"], paddingBottom: SPACE["2"], flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["1.5"] }}>
          <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
            {sp()?.name ?? tr("team.guest.portalTitle")}
          </Text>
          <Button
            testID="guest-space-refresh-btn"
            onPress={() => void refreshPortal()}
            style={{ padding: SPACE["1"], borderRadius: RADIUS.md }}
          >
            <Icon name="refresh-cw" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
          </Button>
        </View>

        <Button
          testID="guest-nav-participating"
          onPress={() => {
            navMode.set("participating");
            selectedProjectId.set("");
            selectedIssueId.set("");
          }}
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            backgroundColor:
              navMode() === "participating" && !selectedIssueId()
                ? themeColor("sidebar-item-active", tokens().surfaceHover)
                : "transparent",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.guest.participating")}
          </Text>
        </Button>

        <Button
          testID="guest-nav-notices"
          onPress={() => {
            navMode.set("notices");
            selectedProjectId.set("");
            selectedIssueId.set("");
          }}
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            backgroundColor:
              navMode() === "notices"
                ? themeColor("sidebar-item-active", tokens().surfaceHover)
                : "transparent",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
            {`${tr("team.guest.notifications")}${unreadNoticesCount() > 0 ? ` (${unreadNoticesCount()})` : ""}`}
          </Text>
        </Button>

        <Button
          testID="guest-nav-projects"
          onPress={() => {
            navMode.set("projects");
            selectedProjectId.set("");
            selectedIssueId.set("");
          }}
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            backgroundColor:
              navMode() === "projects" && !selectedProjectId() && !selectedIssueId()
                ? themeColor("sidebar-item-active", tokens().surfaceHover)
                : "transparent",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.guest.projects")}
          </Text>
        </Button>

        <Each of={projects()} key={(p) => p.id}>
          {(proj) => (
            <Button
              testID={`guest-nav-project-${proj().id}`}
              onPress={() => {
                navMode.set("projects");
                selectedProjectId.set(proj().id);
                selectedIssueId.set("");
                projectSubTab.set("issues");
              }}
              style={{
                paddingLeft: SPACE["4"],
                paddingRight: SPACE["2"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor:
                  selectedProjectId() === proj().id && !selectedIssueId()
                    ? themeColor("sidebar-item-active", tokens().surfaceHover)
                    : "transparent",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                {proj().title}
              </Text>
            </Button>
          )}
        </Each>
      </Scroll>

      {/* Main Guest Content Pane */}
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: SPACE["5"], gap: SPACE["4"], maxWidth: 880 }}>
        <If when={loadError()}>
          {(err) => <TeamLoadErrorBanner error={err()} onRetry={() => void refreshPortal()} />}
        </If>

        {/* Notices View */}
        <If when={navMode() === "notices"}>
          <View
            testID="guest-notices-view"
            style={{
              padding: SPACE["3.5"],
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderSubtle),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
              gap: SPACE["2.5"],
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.guest.archiveOnComment")}
              </Text>
              <AppSwitch
                testID="guest-archive-on-comment-switch"
                checked={archiveOnComment()}
                disabled={busy() || !notifPrefsLoaded()}
                accessibilityLabel={tr("team.guest.archiveOnComment")}
                onChange={(checked) => void handleToggleArchiveOnComment(checked)}
              />
            </View>
            <If when={notices().length === 0}>
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.guest.noNotices")}
              </Text>
            </If>
            <Each of={notices()} key={(n) => n.id}>
              {(notice) => (
                <Button
                  testID={`guest-notice-row-${notice().id}`}
                  onPress={() => void handleOpenNotice(notice())}
                  hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover) }}
                  style={{
                    padding: SPACE["2"],
                    borderRadius: RADIUS.lg,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: SPACE["2"],
                  }}
                >
                  <Text style={{ flex: 1, fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {notice().title}
                  </Text>
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      color: notice().read
                        ? themeColor("text-tertiary", tokens().textTertiary)
                        : themeColor("accent-cta-bg-pure", tokens().accentBg),
                    }}
                  >
                    {notice().read ? tr("team.guest.read") : tr("team.p2.unread")}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </If>

        {/* Guest Issue Detail View */}
        <If when={navMode() !== "notices" && Boolean(selectedIssueId())}>
          <View testID="guest-issue-detail-view" style={{ gap: SPACE["3.5"] }}>
            <Button
              testID="guest-issue-back-btn"
              onPress={() => {
                selectedIssueId.set("");
                activeDetail.set(null);
              }}
              style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}
            >
              <Icon name="arrow-left" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("team.guest.backToList")}
              </Text>
            </Button>

            <If when={activeDetail()}>
              {(det) => (
                <View style={{ gap: SPACE["3"] }}>
                  <View style={{ gap: SPACE["1.5"] }}>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {`${det().identifier} · ${det().status}`}
                    </Text>
                    <Text style={{ fontSize: FONT.lg, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {det().title}
                    </Text>
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {det().description}
                    </Text>
                    <If when={Boolean(det().active_employee)}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
                        {trVars("team.guest.employeeWorking", { name: det().active_employee?.name ?? "" })}
                      </Text>
                    </If>
                  </View>

                  {/* Subscription Controls (Upstream GuestSpace.tsx:165-175) */}
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] }}>
                    <Button
                      testID="guest-issue-subscribe-btn"
                      disabled={busy()}
                      onPress={() => void handleSubscription(det().subscribed ? "unsubscribe" : "subscribe")}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {det().subscribed ? tr("team.guest.unsubscribe") : tr("team.guest.subscribe")}
                      </Text>
                    </Button>
                    <If when={det().subscribed}>
                      <Button
                        testID="guest-issue-unsub-subtree-btn"
                        disabled={busy()}
                        onPress={() => void handleSubscription("subtree")}
                        style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.lg }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {tr("team.guest.unsubscribeSubtree")}
                        </Text>
                      </Button>
                    </If>
                    <If when={det().can_undo_unsubscribe}>
                      <Button
                        testID="guest-issue-undo-unsub-btn"
                        disabled={busy()}
                        onPress={() => void handleSubscription("undo")}
                        style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.lg }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
                          {tr("team.guest.undoUnsubscribe")}
                        </Text>
                      </Button>
                    </If>
                  </View>

                  {/* Comments List */}
                  <View style={{ gap: SPACE["2"] }}>
                    <Each of={det().comments} key={(c) => c.id}>
                      {(entry) => (
                        <View
                          testID={`guest-comment-${entry().id}`}
                          style={{
                            padding: SPACE["3"],
                            borderRadius: RADIUS.lg,
                            borderWidth: 1,
                            borderColor: themeColor("border-default", tokens().borderSubtle),
                            backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
                            gap: SPACE["1.5"],
                          }}
                        >
                          <If when={entry().deleted}>
                            <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                              {tr("team.guest.commentDeleted")}
                            </Text>
                          </If>
                          <If when={!entry().deleted}>
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                              {entry().author || tr("team.guest.employeeFallback")}
                            </Text>
                            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                              {sanitizeGuestMentionText(entry().content)}
                            </Text>
                            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
                              <Each of={entry().reactions} key={(r) => r.emoji}>
                                {(rx) => (
                                  <Button
                                    testID={`guest-comment-react-${entry().id}-${rx().emoji}`}
                                    disabled={busy()}
                                    onPress={() => void handleReact(entry().id, rx().emoji, !rx().mine)}
                                    style={{
                                      paddingHorizontal: SPACE["2"],
                                      paddingVertical: 2,
                                      borderRadius: RADIUS.full,
                                      backgroundColor: rx().mine
                                        ? themeColor("surface-chip", tokens().accentSoft)
                                        : themeColor("surface", tokens().surface),
                                      borderWidth: 1,
                                      borderColor: themeColor("border-default", tokens().borderSubtle),
                                    }}
                                  >
                                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                                      {`${rx().emoji} ${rx().count}`}
                                    </Text>
                                  </Button>
                                )}
                              </Each>
                              <Each of={[...GUEST_REACTION_EMOJIS.slice(0, 3)]} key={(em) => em}>
                                {(em) => (
                                  <Button
                                    disabled={busy()}
                                    onPress={() => void handleReact(entry().id, em(), true)}
                                    style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 2, borderRadius: RADIUS.full }}
                                  >
                                    <Text style={{ fontSize: FONT.xs }}>{em()}</Text>
                                  </Button>
                                )}
                              </Each>
                              <If when={entry().mine}>
                                <Button
                                  testID={`guest-comment-edit-${entry().id}`}
                                  disabled={busy()}
                                  onPress={() => {
                                    editingComment.set({ id: entry().id, revision: entry().revision });
                                    commentDraft.set(entry().content);
                                  }}
                                  style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 2 }}
                                >
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                    {tr("team.settings.labels.edit")}
                                  </Text>
                                </Button>
                                <Button
                                  testID={`guest-comment-delete-${entry().id}`}
                                  disabled={busy()}
                                  onPress={() => void handleDeleteComment(entry().id)}
                                  style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 2 }}
                                >
                                  <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
                                    {tr("team.chat.list.deleteConfirm")}
                                  </Text>
                                </Button>
                              </If>
                            </View>
                          </If>
                        </View>
                      )}
                    </Each>
                  </View>

                  {/* Comment Composer (maxLength 10000 + @mention candidates) */}
                  <View style={{ gap: SPACE["2"] }}>
                    <Input
                      testID="guest-comment-input"
                      multiline
                      value={commentDraft()}
                      placeholder={tr("team.guest.commentPlaceholder")}
                      onChange={({ value }) => commentDraft.set(value.slice(0, GUEST_COMMENT_MAX_LENGTH))}
                      style={{
                        minHeight: 72,
                        padding: SPACE["2.5"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
                        backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
                        fontSize: FONT["13"],
                        color: themeColor("settings-input-text", tokens().textPrimary),
                      }}
                    />
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
                        <Each of={det().mention_candidates} key={(c) => c.id}>
                          {(person) => (
                            <Button
                              testID={`guest-mention-${person().id}`}
                              onPress={() => commentDraft.set(appendGuestMention(commentDraft(), person()))}
                              style={{
                                paddingHorizontal: SPACE["2"],
                                paddingVertical: 2,
                                borderRadius: RADIUS.full,
                                backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
                              }}
                            >
                              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                                {`@${person().name}`}
                              </Text>
                            </Button>
                          )}
                        </Each>
                      </View>
                      <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
                        <If when={Boolean(editingComment())}>
                          <Button
                            onPress={() => {
                              editingComment.set(null);
                              commentDraft.set("");
                            }}
                            style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1.5"], borderRadius: RADIUS.lg }}
                          >
                            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {tr("common.cancel")}
                            </Text>
                          </Button>
                        </If>
                        <Button
                          testID="guest-comment-submit-btn"
                          disabled={busy() || !commentDraft().trim()}
                          onPress={() => void handleSubmitComment()}
                          style={{
                            paddingHorizontal: SPACE["3"],
                            paddingVertical: SPACE["1.5"],
                            borderRadius: RADIUS.lg,
                            backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                            opacity: busy() || !commentDraft().trim() ? 0.5 : 1,
                          }}
                        >
                          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                            {editingComment() ? tr("team.guest.saveComment") : tr("team.guest.sendComment")}
                          </Text>
                        </Button>
                      </View>
                    </View>
                  </View>
                </View>
              )}
            </If>
          </View>
        </If>

        {/* Projects / Participating / Issues List View */}
        <If when={navMode() !== "notices" && !selectedIssueId()}>
          <View style={{ gap: SPACE["3"] }}>
            <If when={selectedProject()}>
              {(proj) => (
                <View style={{ gap: SPACE["2"] }}>
                  <Text style={{ fontSize: FONT.base, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {proj().title}
                  </Text>
                  <If when={Boolean(proj().description)}>
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {proj().description}
                    </Text>
                  </If>
                  <If when={projectProgress()}>
                    {(prog) => (
                      <View
                        testID="guest-project-progress"
                        style={{
                          padding: SPACE["2.5"],
                          borderRadius: RADIUS.lg,
                          backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderSubtle),
                          flexDirection: "row",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {`${prog().completed ?? prog().done ?? 0} / ${prog().total} (${prog().percent ?? (prog().total ? Math.round(((prog().completed ?? prog().done ?? 0) / prog().total) * 100) : 0)}%)`}
                        </Text>
                      </View>
                    )}
                  </If>
                  <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
                    {(["issues", "activity"] as const).map((t) => (
                      <Button
                        testID={`guest-project-tab-${t}`}
                        onPress={() => projectSubTab.set(t)}
                        style={{
                          paddingHorizontal: SPACE["2.5"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          backgroundColor:
                            projectSubTab() === t ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                        }}
                      >
                        <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                          {t === "issues" ? tr("team.guest.tabsIssues") : tr("team.guest.tabsActivity")}
                        </Text>
                      </Button>
                    ))}
                  </View>
                </View>
              )}
            </If>

            <If when={Boolean(selectedProject()) && projectSubTab() === "activity"}>
              <View testID="guest-project-activity-list" style={{ gap: SPACE["2"] }}>
                <If when={activityEntries().length === 0}>
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("team.guest.activityEmpty")}
                  </Text>
                </If>
                <Each of={activityEntries()} key={(e) => e.id}>
                  {(entry) => (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], paddingVertical: SPACE["1.5"], borderBottomWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {entry().created_at.slice(0, 10)}
                      </Text>
                      <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                        {`${entry().author} · ${entry().action}`}
                      </Text>
                      <Button onPress={() => void openIssue({ id: entry().issue.id, identifier: entry().issue.identifier, title: entry().issue.title, status: "open" })}>
                        <Text style={{ fontSize: FONT["13"], color: themeColor("info-700", tokens().info) }}>
                          {`${entry().issue.identifier} ${entry().issue.title}`}
                        </Text>
                      </Button>
                    </View>
                  )}
                </Each>
                <If when={Boolean(activityCursor())}>
                  <Button
                    testID="guest-activity-load-more"
                    onPress={() => void handleLoadMoreActivity()}
                    style={{ alignSelf: "flex-start", paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"] }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
                      {tr("team.guest.loadMore")}
                    </Text>
                  </Button>
                </If>
              </View>
            </If>

            <If when={!selectedProject() || projectSubTab() === "issues"}>
              <View style={{ gap: SPACE["2.5"] }}>
                <Input
                  testID="guest-issues-search-input"
                  value={searchQuery()}
                  placeholder={tr("team.guest.searchPlaceholder")}
                  onChange={({ value }) => {
                    searchQuery.set(value.slice(0, GUEST_SEARCH_MAX_LENGTH));
                    void refreshPortal();
                  }}
                  style={{
                    maxWidth: 360,
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
                    backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
                    fontSize: FONT["13"],
                    color: themeColor("settings-input-text", tokens().textPrimary),
                  }}
                />
                <If when={issues().length === 0 && !loading()}>
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("team.guest.noIssues")}
                  </Text>
                </If>
                <Each of={issues()} key={(iss) => iss.id}>
                  {(iss) => (
                    <Button
                      testID={`guest-issue-row-${iss().id}`}
                      onPress={() => void openIssue(iss())}
                      hoverStyle={{ backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover) }}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["2"],
                        borderRadius: RADIUS.lg,
                        borderBottomWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderSubtle),
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: SPACE["2"],
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {iss().identifier}
                        </Text>
                        <Text style={{ flex: 1, fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                          {iss().title}
                        </Text>
                      </View>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {iss().status}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>
          </View>
        </If>
      </Scroll>
    </View>
  );
}
