/**
 * Team 1:1 Employee Chat Workspace (`M6:team/ChatPage` + `M6:team/ChatWindow`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/ChatPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/chat/ChatWindow.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/chat/model.ts`
 *   - `client/apps/desktop/src/renderer/features/team/useListColumnWidth.ts`
 */
import { Scroll, Text, View, cleanup, effect, signal } from "nsh";
import { Button, Input, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  renameTeamChatInSpace,
  sendActiveTeamChatMessage,
  setTeamChatProjectInSpace,
  startFreshChatWithEmployee,
} from "../../state/appStore";
import {
  activeChatDraftRestores,
  activeChatPending,
  dismissChatDraftRestoreAction,
  loadChatP2StateAction,
} from "../../state/teamP2Store";
import { selectedEmployeeId } from "../../state/teamSpaceSettingsStore";
import {
  activeChatId,
  chatMessagesById,
  spaceEmployees,
  spaceProjects,
  spaceSkills,
  teamChats,
} from "../../state/teamStore";
import {
  deleteTeamChatAction,
  markTeamChatReadAction,
  regenerateTeamChatTitleAction,
  showArchivedChats,
  toggleArchiveTeamChatAction,
  togglePinTeamChatAction,
} from "../../state/teamWaveCStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { cancelIssueRun } from "../../transport/teamClient";
import type { TeamChatSession } from "../../transport/types";
import { ChatMessageStream } from "./ChatMessageStream";
import { ChatThreadListPane } from "./ChatThreadListPane";
import { EmployeeChatP2Controls } from "./EmployeeChatP2Controls";
import {
  INBOX_LIST_MAX_WIDTH,
  INBOX_LIST_MIN_WIDTH,
  inboxListWidth,
  setInboxListWidthPref,
} from "./inboxModel";
import { mentionMarkdown, slashQueryAt } from "./issueDetailModel";
import {
  TeamMentionPalette,
  extractTrailingMentionQuery,
} from "./TeamMentionPalette";
import { TeamEmptyState } from "./TeamNavBits";
import {
  chatBlockedReason,
  clearTeamChatDraft,
  defaultChatEmployee,
  getOrCreateChatRequestId,
  getTeamChatDraft,
  nextChatAfterArchive,
  pickChatStage,
  saveTeamChatDraft,
  teamChatDraftKey,
  usableChatEmployees,
} from "./employeesChatModel";

const DRAFT_SAVE_DEBOUNCE_MS = 250;

export function EmployeeChatView() {
  const tokens = () => activeTheme().tokens;
  const draft = signal("");
  const sending = signal(false);
  const renaming = signal(false);
  const renameDraft = signal("");
  const projectPickerOpen = signal(false);
  const employeePickerOpen = signal(false);
  const listCollapsed = signal(false);

  const spaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const usable = () => usableChatEmployees(spaceEmployees());

  const visibleChats = () =>
    teamChats().filter((c) => {
      const archived = c.status === "archived" || Boolean(c.archived);
      return showArchivedChats() ? archived : !archived;
    });

  const activeChat = (): TeamChatSession | null => {
    const id = activeChatId();
    if (id) {
      const exact = teamChats().find((c) => c.id === id);
      if (exact) return exact;
    }
    return visibleChats()[0] ?? null;
  };

  const activeEmployee = () => {
    const chat = activeChat();
    if (chat) return spaceEmployees().find((e) => e.id === chat.employee_id);
    const defId = defaultChatEmployee(spaceId(), spaceEmployees());
    return defId ? spaceEmployees().find((e) => e.id === defId) : undefined;
  };

  const messages = () => {
    const chat = activeChat();
    return chat ? (chatMessagesById()[chat.id] ?? []) : [];
  };

  const blocked = () => chatBlockedReason(activeChat(), activeEmployee());
  const headRunId = () => activeChatPending()?.run_id ?? null;
  const currentStage = () =>
    headRunId() ? pickChatStage(activeChatPending()?.status, null) : null;

  const lastAssistantRunId = () => {
    const list = messages();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].role === "assistant" && list[i].run_id) return list[i].run_id!;
    }
    return null;
  };

  const lastFailedMessageId = () => {
    const list = messages();
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].failure_reason && !list[i].failure_dismissed) return list[i].id;
    }
    return undefined;
  };

  const predictionPrompt = () => {
    if (headRunId() || sending()) return null;
    const list = messages();
    const last = list[list.length - 1];
    if (!last || last.role !== "assistant" || last.failure_reason) return null;
    return last.quick_actions?.[0]?.prompt ?? null;
  };

  const currentDraftKey = () => teamChatDraftKey(spaceId(), activeChat()?.id ?? null);
  let draftTimer: ReturnType<typeof setTimeout> | undefined;
  let prevDraftKey = "";
  let prevChatIdForRename = "";

  function flushDraft(key: string, text: string): void {
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = undefined;
    }
    if (key) void saveTeamChatDraft(key, text);
  }

  effect(() => {
    const key = currentDraftKey();
    if (key === prevDraftKey) return;
    if (prevDraftKey) flushDraft(prevDraftKey, draft());
    prevDraftKey = key;
    const saved = getTeamChatDraft(key);
    draft.set(saved?.content ?? "");
  });

  effect(() => {
    const cid = activeChat()?.id ?? "";
    if (cid === prevChatIdForRename) return;
    prevChatIdForRename = cid;
    renaming.set(false);
    projectPickerOpen.set(false);
    employeePickerOpen.set(false);
  });

  cleanup(() => {
    if (prevDraftKey) flushDraft(prevDraftKey, draft());
  });

  function updateDraft(val: string): void {
    draft.set(val);
    const key = currentDraftKey();
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      draftTimer = undefined;
      void saveTeamChatDraft(key, val);
    }, DRAFT_SAVE_DEBOUNCE_MS);
  }

  function replaceTrailingMentionStructured(
    text: string,
    candidate: { kind: "employee" | "member" | "squad"; id: string; label: string },
  ): string {
    const token = `${mentionMarkdown(candidate.kind, candidate.id, candidate.label)} `;
    if (/(?:^|\s)@[^\s@]*$/.test(text)) {
      return text.replace(/@[^\s@]*$/, token);
    }
    const sep = text && !/\s$/.test(text) ? " " : "";
    return `${text}${sep}${token}`;
  }

  const slashMatch = () => slashQueryAt(draft(), draft().length);
  const matchingSkills = () => {
    const sm = slashMatch();
    if (!sm) return [];
    const q = sm.query.toLowerCase();
    return spaceSkills()
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
      .slice(0, 6);
  };

  function applySlashSkill(skillId: string, skillName: string): void {
    const sm = slashMatch();
    const cur = draft();
    const token = `${mentionMarkdown("skill", skillId, skillName)} `;
    if (sm) updateDraft(`${cur.slice(0, sm.from)}${token}`);
    else updateDraft(`${cur}${cur && !/\s$/.test(cur) ? " " : ""}${token}`);
  }

  async function handleSend(): Promise<void> {
    if (sending() || blocked()) return;
    const text = draft().trim();
    if (!text) return;
    const hadChat = Boolean(activeChat());
    let chat = activeChat();
    if (!chat) {
      const emp = activeEmployee();
      if (!emp) return;
      const newId = await startFreshChatWithEmployee(emp);
      chat = teamChats().find((c) => c.id === newId) ?? null;
      if (!chat) return;
    }
    const key = teamChatDraftKey(spaceId(), chat.id);
    const reqId = await getOrCreateChatRequestId(key, `${chat.id}:${text}`);
    sending.set(true);
    draft.set("");
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = undefined;
    }
    try {
      await sendActiveTeamChatMessage(chat.id, text, { requestId: reqId, steer: true });
      await clearTeamChatDraft(key);
      if (!hadChat) await clearTeamChatDraft(teamChatDraftKey(spaceId(), null));
    } catch (err) {
      draft.set(text);
      void saveTeamChatDraft(key, text);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    } finally {
      sending.set(false);
    }
  }

  async function handleStopCurrentRun(): Promise<void> {
    const runId = headRunId();
    const chat = activeChat();
    if (!runId || !chat) return;
    if (connectionMode() === "real" && credentials()) {
      await cancelIssueRun(credentials()!, runId, refreshCurrentCredentials).catch((err) =>
        showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" }),
      );
    }
    void loadChatP2StateAction(connectionMode(), credentials(), spaceId(), chat.id, refreshCurrentCredentials);
  }

  async function handleArchiveChat(chat: TeamChatSession): Promise<void> {
    const wasArchived = chat.status === "archived" || Boolean(chat.archived);
    const neighbor = !wasArchived ? nextChatAfterArchive(teamChats(), chat.id) : null;
    await toggleArchiveTeamChatAction({
      mode: connectionMode(),
      creds: credentials(),
      chatId: chat.id,
      refreshToken: refreshCurrentCredentials,
    });
    if (!wasArchived) activeChatId.set(neighbor?.id ?? "");
  }

  async function handleDeleteChat(chat: TeamChatSession): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.chat.deleteTitle"),
      description: tr("team.chat.deleteDesc"),
      destructive: true,
    });
    if (!ok) return;
    await deleteTeamChatAction({
      mode: connectionMode(),
      creds: credentials(),
      chatId: chat.id,
      refreshToken: refreshCurrentCredentials,
    });
    await clearTeamChatDraft(teamChatDraftKey(spaceId(), chat.id));
    showToast({ title: tr("team.chat.deleted"), tone: "info" });
  }

  async function handleCommitRename(): Promise<void> {
    const chat = activeChat();
    const nextTitle = renameDraft().trim();
    renaming.set(false);
    if (!chat || !nextTitle || nextTitle === chat.title) return;
    await renameTeamChatInSpace(chat.id, nextTitle);
  }

  const activeProjectName = () => {
    const pid = activeChat()?.project_id;
    if (!pid) return tr("team.chat.project.none");
    return spaceProjects().find((p) => p.id === pid)?.name ?? pid;
  };

  const blockedMessage = () => {
    const reason = blocked();
    if (!reason) return "";
    const name = activeChat()?.employee_name ?? activeEmployee()?.display_name ?? "";
    return trVars(`team.chat.blocked.${reason}`, { name });
  };

  return (
    <View testID="team-chat-view" style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
      <ResizablePanelGroup
        testID="team-chat-split"
        axis="horizontal"
        handleAccessibilityLabel="Resize chat list"
        handleStyle={{ width: 1, backgroundColor: themeColor("border-default", tokens().borderDefault) }}
        handleThumbStyle={{ width: 3, height: 28, borderRadius: 2, backgroundColor: themeColor("text-tertiary", tokens().textTertiary) }}
        style={{ flex: 1, minHeight: 0, minWidth: 0 }}
      >
        <If when={!listCollapsed()}>
          <ResizablePanel
            testID="team-chat-list-panel"
            fixed
            size={inboxListWidth()}
            minSize={INBOX_LIST_MIN_WIDTH}
            maxSize={INBOX_LIST_MAX_WIDTH}
            onResize={({ size }) => void setInboxListWidthPref(size)}
            style={{ minHeight: 0, minWidth: 0 }}
          >
            <ChatThreadListPane
              activeChatId={() => activeChat()?.id ?? ""}
              onSelectChat={(chat) => {
                activeChatId.set(chat.id);
                const sp = spaceId();
                if (sp) {
                  void loadChatP2StateAction(
                    connectionMode(),
                    credentials(),
                    sp,
                    chat.id,
                    refreshCurrentCredentials,
                  );
                }
              }}
            />
          </ResizablePanel>
        </If>

        <ResizablePanel minSize={320} style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <If
            when={Boolean(activeChat() || usable().length > 0)}
            else={
              <TeamEmptyState
                testID="team-chat-no-employees"
                icon="bot"
                title={tr("team.chat.window.noEmployees")}
                action={
                  <Button
                    onPress={() => activeTeamNav.set("employees")}
                    style={{
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["1.5"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                      {tr("team.chat.list.createEmployee")}
                    </Text>
                  </Button>
                }
              />
            }
          >
            <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
              {/* 48px Header */}
              <View
                style={{
                  minHeight: 48,
                  paddingHorizontal: SPACE["4"],
                  paddingVertical: SPACE["2"],
                  borderBottomWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: SPACE["2"],
                }}
              >
                <Button
                  testID="team-chat-back-btn"
                  accessibilityLabel={tr("team.chat.list.back")}
                  onPress={() => listCollapsed.set(!listCollapsed())}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    padding: SPACE["1.5"],
                    borderRadius: RADIUS.md,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    flexShrink: 0,
                  }}
                >
                  <Icon
                    name={listCollapsed() ? "arrow-left" : "panel-left"}
                    size={13}
                    color={themeColor("text-secondary", tokens().textSecondary)}
                  />
                </Button>
                <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
                  <If
                    when={renaming() && Boolean(activeChat())}
                    else={
                      <Button
                        testID="team-chat-title-btn"
                        onPress={() => {
                          const c = activeChat();
                          if (!c) return;
                          renameDraft.set(c.title || "");
                          renaming.set(true);
                        }}
                        style={{ alignSelf: "flex-start" }}
                      >
                        <Text
                          style={{
                            fontSize: FONT.sm,
                            fontWeight: WEIGHT.semibold,
                            color: themeColor("text-primary", tokens().textPrimary),
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {activeChat()?.title || tr("team.chat.window.newChat")}
                        </Text>
                      </Button>
                    }
                  >
                    <View
                      onKeyDown={(e) => {
                        if (e.key === "Escape") renaming.set(false);
                      }}
                      style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}
                    >
                      <View style={{ flex: 1, maxWidth: 320 }}>
                        <Input
                          testID="team-chat-rename-input"
                          value={renameDraft()}
                          onChange={({ value }) => renameDraft.set(value)}
                          onSubmit={() => void handleCommitRename()}
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: SPACE["1"],
                            borderRadius: RADIUS.md,
                            borderWidth: 1,
                            borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
                            backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                            fontSize: FONT["13"],
                            color: themeColor("text-primary", tokens().textPrimary),
                          }}
                        />
                      </View>
                      <Button
                        testID="team-chat-rename-save"
                        onPress={() => void handleCommitRename()}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                          {tr("team.emp.detail.save")}
                        </Text>
                      </Button>
                    </View>
                  </If>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"], flexWrap: "wrap" }}>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {activeChat()?.employee_name ?? activeEmployee()?.display_name ?? tr("team.nav.chat")}
                    </Text>
                    <If when={Boolean(activeChat())}>
                      <Button
                        testID="team-chat-project-btn"
                        onPress={() => projectPickerOpen.set(!projectPickerOpen())}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        style={{
                          paddingHorizontal: SPACE["1.5"],
                          paddingVertical: SPACE["0.5"],
                          borderRadius: RADIUS.sm,
                          backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                        }}
                      >
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {`${tr("team.chat.project.label")}: ${activeProjectName()}`}
                        </Text>
                      </Button>
                    </If>
                  </View>
                </View>

                <If when={activeChat()}>
                  {(chat) => (
                    <View style={{ flexDirection: "row", gap: SPACE["1"], alignItems: "center", flexWrap: "wrap" }}>
                      <Button
                        testID="team-chat-open-emp-btn"
                        onPress={() => {
                          selectedEmployeeId.set(chat().employee_id);
                          activeTeamNav.set("employees");
                        }}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        style={{
                          paddingHorizontal: SPACE["1.5"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                        }}
                      >
                        <Icon name="settings" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                      </Button>
                      <Button
                        testID="team-chat-pin-btn"
                        onPress={() =>
                          void togglePinTeamChatAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            chatId: chat().id,
                            refreshToken: refreshCurrentCredentials,
                          })
                        }
                        style={{
                          padding: SPACE["1.5"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                        }}
                      >
                        <Icon
                          name="pin"
                          size={12}
                          color={
                            chat().pinned
                              ? themeColor("card-status-awaiting", tokens().warning)
                              : themeColor("text-secondary", tokens().textSecondary)
                          }
                        />
                      </Button>
                      <Button
                        testID="team-chat-regen-title-btn"
                        onPress={() =>
                          void regenerateTeamChatTitleAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            chatId: chat().id,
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
                          {tr("team.chat.regenTitle")}
                        </Text>
                      </Button>
                      <Button
                        testID="team-chat-read-btn"
                        onPress={() =>
                          void markTeamChatReadAction({
                            mode: connectionMode(),
                            creds: credentials(),
                            chatId: chat().id,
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
                          {tr("team.chat.markRead")}
                        </Text>
                      </Button>
                      <Button
                        testID="team-chat-archive-btn"
                        onPress={() => void handleArchiveChat(chat())}
                        style={{
                          padding: SPACE["1.5"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                        }}
                      >
                        <Icon name="archive" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                      </Button>
                      <Button
                        testID="team-chat-delete-btn"
                        onPress={() => void handleDeleteChat(chat())}
                        style={{
                          padding: SPACE["1.5"],
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                        }}
                      >
                        <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                      </Button>
                    </View>
                  )}
                </If>
              </View>

              {/* Project context selector popover */}
              <If when={projectPickerOpen() && Boolean(activeChat())}>
                <View
                  testID="team-chat-project-picker"
                  style={{
                    marginHorizontal: SPACE["4"],
                    marginTop: SPACE["2"],
                    padding: SPACE["2"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: SPACE["1.5"],
                    boxShadow: themeShadow("menu"),
                  }}
                >
                  <Button
                    testID="team-chat-project-opt-none"
                    onPress={() => {
                      const c = activeChat();
                      projectPickerOpen.set(false);
                      if (c) void setTeamChatProjectInSpace(c.id, null);
                    }}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      backgroundColor: !activeChat()?.project_id
                        ? themeColor("accent-soft", tokens().accentSoft)
                        : themeColor("surface-chip", tokens().surfaceCard),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {tr("team.chat.project.none")}
                    </Text>
                  </Button>
                  <Each of={spaceProjects()} key={(p) => p.id}>
                    {(proj) => (
                      <Button
                        testID={`team-chat-project-opt-${proj().id}`}
                        onPress={() => {
                          const c = activeChat();
                          projectPickerOpen.set(false);
                          if (c) void setTeamChatProjectInSpace(c.id, proj().id);
                        }}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: SPACE["1"],
                          borderRadius: RADIUS.md,
                          backgroundColor:
                            activeChat()?.project_id === proj().id
                              ? themeColor("accent-soft", tokens().accentSoft)
                              : themeColor("surface-chip", tokens().surfaceCard),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                          {proj().name}
                        </Text>
                      </Button>
                    )}
                  </Each>
                </View>
              </If>

              {/* P2 Chat Controls */}
              <If when={activeChat()}>
                {(chat) => (
                  <EmployeeChatP2Controls
                    chatId={chat().id}
                    employeeId={chat().employee_id}
                    lastMessageId={messages()[messages().length - 1]?.id}
                    lastAssistantRunId={lastAssistantRunId()}
                    lastFailedMessageId={lastFailedMessageId()}
                  />
                )}
              </If>

              {/* Messages Stream / Onboarding Starters */}
              <ChatMessageStream
                activeChat={activeChat}
                activeEmployee={activeEmployee}
                messages={messages}
                blocked={blocked}
                currentStage={currentStage}
                predictionPrompt={predictionPrompt}
                onFillPrompt={updateDraft}
                onStopRun={() => void handleStopCurrentRun()}
              />

              {/* Draft restore banner */}
              <If when={activeChatDraftRestores().length > 0 && Boolean(activeChat())}>
                <View
                  testID="team-chat-restore-banner"
                  style={{
                    marginHorizontal: SPACE["3"],
                    marginBottom: SPACE["1.5"],
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: SPACE["2"],
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), flex: 1, numberOfLines: 1, textOverflow: "ellipsis" }}>
                    {`${tr("team.p2.restoredDraft")}: ${activeChatDraftRestores()[0]?.content ?? ""}`}
                  </Text>
                  <Button
                    testID="team-chat-restore-apply-btn"
                    onPress={() => {
                      const item = activeChatDraftRestores()[0];
                      const c = activeChat();
                      if (!item || !c) return;
                      updateDraft(draft().trim() ? `${item.content}\n\n${draft()}` : item.content);
                      void dismissChatDraftRestoreAction(
                        connectionMode(),
                        credentials(),
                        c.id,
                        item.id,
                        refreshCurrentCredentials,
                      );
                    }}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.md,
                      backgroundColor: themeColor("accent-soft", tokens().accentSoft),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>
                      {tr("team.chat.restore.apply")}
                    </Text>
                  </Button>
                </View>
              </If>

              {/* Blocked read-only notice */}
              <If when={Boolean(blocked())}>
                <View
                  testID="team-chat-blocked-banner"
                  style={{
                    marginHorizontal: SPACE["3"],
                    marginBottom: SPACE["1.5"],
                    paddingHorizontal: SPACE["3"],
                    paddingVertical: SPACE["2"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: SPACE["2"],
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), flex: 1 }}>
                    {blockedMessage()}
                  </Text>
                  <If when={blocked() === "archived" && Boolean(activeChat())}>
                    <Button
                      testID="team-chat-unarchive-btn"
                      onPress={() => {
                        const c = activeChat();
                        if (c) void handleArchiveChat(c);
                      }}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1"],
                        borderRadius: RADIUS.md,
                        backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                        {tr("team.chat.menu.unarchive")}
                      </Text>
                    </Button>
                  </If>
                </View>
              </If>

              {/* Composer footer */}
              <View
                style={{
                  padding: SPACE["3"],
                  borderTopWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  gap: SPACE["2"],
                }}
              >
                <If when={!blocked() && extractTrailingMentionQuery(draft()) !== null}>
                  <Scroll style={{ maxHeight: 150 }}>
                    <TeamMentionPalette
                      open
                      query={extractTrailingMentionQuery(draft()) ?? ""}
                      testIDPrefix="team-chat-mention"
                      onSelect={() => {}}
                      onSelectCandidate={(cand) => updateDraft(replaceTrailingMentionStructured(draft(), cand))}
                    />
                  </Scroll>
                </If>

                <If when={!blocked() && matchingSkills().length > 0}>
                  <View
                    testID="team-chat-slash-palette"
                    style={{
                      padding: SPACE["2"],
                      borderRadius: RADIUS.lg,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                      backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                      gap: SPACE["1"],
                      boxShadow: themeShadow("menu"),
                    }}
                  >
                    <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {tr("team.chat.input.slashLabel")}
                    </Text>
                    <Each of={matchingSkills()} key={(sk) => sk.id}>
                      {(sk) => (
                        <Button
                          testID={`team-chat-slash-skill-${sk().id}`}
                          onPress={() => applySlashSkill(sk().id, sk().name)}
                          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                          style={{
                            flexDirection: "row",
                            justifyContent: "space-between",
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: SPACE["1"],
                            borderRadius: RADIUS.md,
                          }}
                        >
                          <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {`/${sk().name}`}
                          </Text>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                            {sk().description}
                          </Text>
                        </Button>
                      )}
                    </Each>
                  </View>
                </If>

                <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
                  <View
                    onKeyDown={(e) => {
                      if (e.key === "Tab" && !draft().trim()) {
                        const next = predictionPrompt();
                        if (next) updateDraft(next);
                      }
                    }}
                    style={{ flex: 1 }}
                  >
                    <Input
                      testID="team-chat-input"
                      disabled={Boolean(blocked())}
                      value={draft()}
                      placeholder={
                        blocked()
                          ? blockedMessage()
                          : trVars("team.chat.input.placeholder", {
                              name: activeEmployee()?.display_name ?? activeChat()?.employee_name ?? "",
                            })
                      }
                      onChange={({ value }) => updateDraft(value)}
                      onSubmit={() => void handleSend()}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["2"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
                        backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                        fontSize: FONT.sm,
                        color: themeColor("text-primary", tokens().textPrimary),
                        placeholderColor: themeColor("text-tertiary", tokens().textTertiary),
                        caretColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                      }}
                    />
                  </View>
                  <Button
                    testID="team-chat-send-btn"
                    disabled={Boolean(blocked()) || sending()}
                    onPress={() => void handleSend()}
                    style={{
                      height: 36,
                      paddingHorizontal: SPACE["3.5"],
                      borderRadius: RADIUS.lg,
                      backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                      opacity: blocked() || sending() ? 0.5 : 1,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                      {tr("solo.send")}
                    </Text>
                  </Button>
                </View>

                <If when={usable().length > 1}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexWrap: "wrap" }}>
                    <Button
                      testID="team-chat-switch-emp-btn"
                      onPress={() => employeePickerOpen.set(!employeePickerOpen())}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: SPACE["0.5"],
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                      }}
                    >
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                        {`${tr("team.chat.input.switchEmployee")}: ${activeEmployee()?.display_name ?? activeChat()?.employee_name ?? "—"}`}
                      </Text>
                    </Button>
                    <If when={employeePickerOpen()}>
                      <Each of={usable()} key={(e) => e.id}>
                        {(emp) => (
                          <Button
                            testID={`team-chat-switch-opt-${emp().id}`}
                            onPress={() => {
                              employeePickerOpen.set(false);
                              if (emp().id !== activeEmployee()?.id) {
                                void startFreshChatWithEmployee(emp());
                              }
                            }}
                            style={{
                              paddingHorizontal: SPACE["2"],
                              paddingVertical: SPACE["0.5"],
                              borderRadius: RADIUS.full,
                              backgroundColor: themeColor("surface-chip", tokens().surfaceCard),
                            }}
                          >
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                              {emp().display_name || emp().name}
                            </Text>
                          </Button>
                        )}
                      </Each>
                    </If>
                  </View>
                </If>
              </View>
            </View>
          </If>
        </ResizablePanel>
      </ResizablePanelGroup>
    </View>
  );
}
