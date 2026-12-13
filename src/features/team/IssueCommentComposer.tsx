import { Scroll, Text, View, cleanup, effect, signal } from "nsh";
import {
  Button,
  Input,
  RichEditor,
  StarterKit,
  createRichEditor,
  markdown,
  toggleList,
  toggleMark,
  toggleWrap,
} from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  postTeamComment,
  refreshCurrentCredentials,
  teamCommentComposing,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { cancelIssueRunAction, runsByIssue, spaceEmployees } from "../../state/teamStore";
import { getSpaceCatalog } from "../../team/spaceCatalog";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { fetchCommentTriggerPreview, type CommentTriggerPreviewResult } from "../../transport/teamClient";
import type { TeamIssueDetail } from "../../transport/types";
import {
  EDITOR_DEBOUNCE_MS,
  TRIGGER_PREVIEW_DEBOUNCE_MS,
  clearCommentRequestId,
  commentDraftKeys,
  getCommentDraft,
  getOrCreateCommentRequestId,
  isCommentNote,
  mentionMarkdown,
  setCommentDraft,
  setTeamComposerPrefs,
  teamComposerPrefs,
  type TeamMentionKind,
} from "./issueDetailModel";
import { TeamMentionPalette } from "./TeamMentionPalette";

export interface ReplyTargetInfo {
  id: string;
  authorName: string;
}

type SteerActionMode = "steer" | "after_run" | "restart";

interface QuickMentionCandidate {
  kind: TeamMentionKind;
  id: string;
  label: string;
}

/**
 * Upstream `CommentEditor.tsx` + `CommentComposer.tsx`:
 *   - ProseMirror/Tiptap `RichEditor` with Bold/Italic/Strike/Code/Bullet/Ordered/Blockquote toolbar
 *   - Structured `[@Name](mention://kind/id)` actor chips + height-clamped `TeamMentionPalette` + `/note` & `/done`
 *   - Account-isolated draft restore & 100ms debounced autosave (flushed on cleanup/switch)
 *   - 350ms debounced `fetchCommentTriggerPreview` with per-employee suppression & 3-way steering (`steer`/`after_run`/`restart`)
 *   - Persistent idempotent `request_id` per submission signature & sticky-bottom toggle
 */
export function IssueCommentComposer(props: {
  issue: () => TeamIssueDetail;
  replyTarget: () => ReplyTargetInfo | null;
  onClearReply: () => void;
  compact?: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const mentionPopoverOpen = signal(false);
  const mentionQuery = signal("");
  const liveDraft = signal("");
  const draftRestored = signal(false);
  const preview = signal<CommentTriggerPreviewResult | null>(null);
  const suppressedEmpIds = signal<string[]>([]);
  const steerOverride = signal<SteerActionMode | null>(null);
  const submitting = signal(false);

  const commentEditor = createRichEditor({
    extensions: [StarterKit],
    plugins: [markdown()],
  });

  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  let previewTimer: ReturnType<typeof setTimeout> | null = null;
  let previewGen = 0;

  function clearTimers(): void {
    if (draftTimer !== null) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    if (previewTimer !== null) {
      clearTimeout(previewTimer);
      previewTimer = null;
    }
  }

  function flushPendingDraft(targetKey: string): void {
    if (draftTimer === null || !targetKey) return;
    clearTimeout(draftTimer);
    draftTimer = null;
    const text = commentEditor.getMarkdown().trim() || commentEditor.getText().trim() || liveDraft();
    void setCommentDraft(targetKey, text);
  }

  const currentDraftKey = () => {
    const sp = props.issue().space_id || activeSpaceId() || "space-eng";
    const rep = props.replyTarget();
    return rep
      ? commentDraftKeys.reply(sp, props.issue().id, rep.id)
      : commentDraftKeys.new(sp, props.issue().id);
  };

  function computeDemoPreview(text: string): CommentTriggerPreviewResult {
    if (!text.trim() || isCommentNote(text)) return { employees: [], blocked: [] };
    const found: CommentTriggerPreviewResult["employees"] = [];
    const seen = new Set<string>();
    const low = text.toLowerCase();
    for (const emp of spaceEmployees()) {
      if (emp.status === "archived") continue;
      const mentioned =
        low.includes(`@${emp.name.toLowerCase()}`) ||
        low.includes(`@${emp.display_name.toLowerCase()}`) ||
        low.includes(`mention://employee/${emp.id.toLowerCase()}`);
      if (mentioned && !seen.has(emp.id)) {
        seen.add(emp.id);
        found.push({ id: emp.id, name: emp.display_name || emp.name, source: "mention", reason: "@mention" });
      }
    }
    const iss = props.issue();
    if (found.length === 0 && iss.assignee_type === "employee" && iss.assignee_id && !seen.has(iss.assignee_id)) {
      const assigned = spaceEmployees().find((e) => e.id === iss.assignee_id);
      if (assigned && assigned.status !== "archived") {
        found.push({
          id: assigned.id,
          name: assigned.display_name || assigned.name,
          source: "assignee",
          reason: "assignee",
        });
      }
    }
    return { employees: found, blocked: [] };
  }

  function scheduleSyncFromEditor(): void {
    const text = commentEditor.getMarkdown().trim() || commentEditor.getText().trim();
    liveDraft.set(text);
    const key = currentDraftKey();
    if (draftTimer !== null) clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      draftTimer = null;
      void setCommentDraft(key, text);
    }, EDITOR_DEBOUNCE_MS);

    if (previewTimer !== null) clearTimeout(previewTimer);
    if (!text || isCommentNote(text)) {
      preview.set(null);
      return;
    }
    const gen = ++previewGen;
    previewTimer = setTimeout(() => {
      previewTimer = null;
      const issueId = props.issue().id;
      const parentId = props.replyTarget()?.id ?? null;
      const creds = credentials();
      if (connectionMode() === "real" && creds) {
        void fetchCommentTriggerPreview(
          creds,
          issueId,
          { content: text, parent_id: parentId },
          refreshCurrentCredentials,
        )
          .then((res) => {
            if (gen === previewGen) preview.set(res);
          })
          .catch((err) => reportSilentError("team.comment.triggerPreview", err));
      } else {
        preview.set(computeDemoPreview(text));
      }
    }, TRIGGER_PREVIEW_DEBOUNCE_MS);
  }

  const unsubUpdate = commentEditor.on("update", () => {
    scheduleSyncFromEditor();
  });

  let prevDraftKey = "";
  cleanup(() => {
    flushPendingDraft(prevDraftKey || currentDraftKey());
    clearTimers();
    unsubUpdate();
  });

  effect(() => {
    const key = currentDraftKey();
    if (key === prevDraftKey) return;
    if (prevDraftKey) flushPendingDraft(prevDraftKey);
    prevDraftKey = key;
    clearTimers();
    previewGen++;
    preview.set(null);
    suppressedEmpIds.set([]);
    steerOverride.set(null);
    const saved = getCommentDraft(key);
    if (saved) {
      commentEditor.setContent(saved, "markdown");
      liveDraft.set(saved);
      draftRestored.set(true);
      scheduleSyncFromEditor();
    } else {
      commentEditor.setContent("", "markdown");
      liveDraft.set("");
      draftRestored.set(false);
    }
  });

  const mentionCandidates = (): QuickMentionCandidate[] => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => ({
        kind: "employee" as const,
        id: e.id,
        label: e.display_name || e.name,
      })),
      ...Object.values(cat.members).map((m) => ({
        kind: "member" as const,
        id: m.id,
        label: m.display_name || m.name,
      })),
    ].slice(0, 4);
  };

  /** Upstream `CommentComposer.tsx`: match active `running`/`dispatched` runs by `employee_id` (exact-name fallback only if id absent). */
  const activeRunningRun = () => {
    const runs = runsByIssue()[props.issue().id] ?? [];
    const active = runs.filter((r) => r.status === "running" || r.status === "dispatched");
    if (active.length === 0) return null;
    const prev = preview();
    if (!prev || prev.employees.length === 0) return null;
    const activeEmps = prev.employees.filter((e) => !suppressedEmpIds().includes(e.id));
    for (const emp of activeEmps) {
      const byId = active.find((r) => r.employee_id && r.employee_id === emp.id);
      if (byId) return byId;
      const byExactName = active.find(
        (r) => !r.employee_id && r.employee_name.trim().toLowerCase() === emp.name.trim().toLowerCase(),
      );
      if (byExactName) return byExactName;
    }
    return null;
  };

  const effectiveSteerMode = (): SteerActionMode => steerOverride() ?? teamComposerPrefs().runningReply;

  function insertText(snippet: string): void {
    commentEditor.insertContent(snippet, "markdown");
    scheduleSyncFromEditor();
  }

  async function handlePostComment(): Promise<void> {
    if (submitting()) return;
    const md = commentEditor.getMarkdown().trim() || commentEditor.getText().trim();
    if (!md) return;
    submitting.set(true);
    try {
      const running = activeRunningRun();
      const action = effectiveSteerMode();
      const parentId = props.replyTarget()?.id ?? null;
      const suppressed = [...suppressedEmpIds()];
      const steerRunIds = running && action === "steer" ? [running.id] : [];
      const draftKey = currentDraftKey();
      const signature = JSON.stringify([md, parentId, suppressed, steerRunIds, action]);
      const requestId = await getOrCreateCommentRequestId(draftKey, signature, md);

      if (running && action === "restart") {
        await cancelIssueRunAction({
          mode: connectionMode(),
          creds: credentials(),
          issueId: props.issue().id,
          runId: running.id,
          refreshToken: refreshCurrentCredentials,
        });
      }
      const ok = await postTeamComment(md, {
        parent_id: parentId,
        suppress_employee_ids: suppressed,
        steer_run_ids: steerRunIds,
        request_id: requestId,
      });
      if (!ok) return;
      clearTimers();
      await clearCommentRequestId(draftKey);
      await setCommentDraft(draftKey, "");
      commentEditor.setContent("", "markdown");
      commentEditor.blur();
      liveDraft.set("");
      draftRestored.set(false);
      preview.set(null);
      suppressedEmpIds.set([]);
      steerOverride.set(null);
      props.onClearReply();
    } finally {
      submitting.set(false);
    }
  }

  const fmtBtnStyle = () => ({
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["0.5"],
    borderRadius: RADIUS.md,
    backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
  });

  const activePreviewEmployees = () =>
    (preview()?.employees ?? []).filter((e) => !suppressedEmpIds().includes(e.id));

  return (
    <View
      testID="team-comment-composer"
      style={{
        padding: props.compact ? SPACE["2.5"] : SPACE["3"],
        borderRadius: props.compact ? RADIUS.lg : RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: withBackdropAlpha(themeColor("surface-elevated", tokens().surfaceElevated), wallpaperMode(), "f0"),
        gap: SPACE["1.5"],
      }}
    >
      <If when={Boolean(props.replyTarget()) || draftRestored()}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: SPACE["1.5"] }}>
          <If when={props.replyTarget()}>
            {(rep) => (
              <View
                testID="team-comment-reply-banner"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["1.5"],
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["0.5"],
                  borderRadius: RADIUS.sm,
                  backgroundColor: themeColor("accent", tokens().accentSoft),
                }}
              >
                <Icon name="corner-down-right" size={11} color={themeColor("accent-cta-bg", tokens().accentBg)} />
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {trVars("team.comment.replyingTo", { name: rep().authorName })}
                </Text>
                <Button testID="team-comment-cancel-reply" onPress={props.onClearReply} style={{ padding: SPACE["0.5"] }}>
                  <Icon name="x" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
                </Button>
              </View>
            )}
          </If>
          <If when={draftRestored()}>
            <View testID="team-comment-draft-banner" style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                {tr("team.comment.draftRestored")}
              </Text>
              <Button
                testID="team-comment-discard-draft"
                onPress={() => {
                  clearTimers();
                  void setCommentDraft(currentDraftKey(), "");
                  commentEditor.setContent("", "markdown");
                  liveDraft.set("");
                  draftRestored.set(false);
                  preview.set(null);
                }}
                style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE.px, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
              >
                <Text style={{ fontSize: FONT["11"], color: themeColor("destructive", tokens().destructive) }}>
                  {tr("team.comment.discardDraft")}
                </Text>
              </Button>
            </View>
          </If>
        </View>
      </If>

      {/* Toolbar */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: SPACE["1.5"] }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"], alignItems: "center" }}>
          <Button testID="team-rich-bold" onPress={() => commentEditor.run(toggleMark("bold"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>B</Text>
          </Button>
          <Button testID="team-rich-italic" onPress={() => commentEditor.run(toggleMark("italic"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>I</Text>
          </Button>
          <Button testID="team-rich-strike" tooltip={beatriceTooltip(tr("team.comment.strike"))} onPress={() => commentEditor.run(toggleMark("strike"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>S</Text>
          </Button>
          <Button testID="team-rich-code" onPress={() => commentEditor.run(toggleMark("code"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{"</>"}</Text>
          </Button>
          <Button testID="team-rich-list" onPress={() => commentEditor.run(toggleList("bulletList", "listItem"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>List</Text>
          </Button>
          <Button testID="team-rich-ol" tooltip={beatriceTooltip(tr("team.comment.orderedList"))} onPress={() => commentEditor.run(toggleList("orderedList", "listItem"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>1.</Text>
          </Button>
          <Button testID="team-rich-quote" tooltip={beatriceTooltip(tr("team.comment.quote"))} onPress={() => commentEditor.run(toggleWrap("blockquote"))} style={fmtBtnStyle()}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>“</Text>
          </Button>
        </View>

        <Button
          testID="team-comment-sticky-toggle"
          tooltip={beatriceTooltip(tr("team.comment.stickyComposer"))}
          onPress={() => void setTeamComposerPrefs({ sticky: !teamComposerPrefs().sticky })}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
            paddingHorizontal: SPACE["1.5"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.sm,
            backgroundColor: teamComposerPrefs().sticky ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Icon
            name="panel-bottom"
            size={11}
            color={teamComposerPrefs().sticky ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("text-tertiary", tokens().textTertiary)}
          />
          <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.comment.stickyComposer")}
          </Text>
        </Button>
      </View>

      {/* Structured Mention Chips & Slash Quick Actions */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
        <Each of={mentionCandidates()} key={(c) => `${c.kind}:${c.id}`}>
          {(cand, idx) => (
            <Button
              testID={`team-mention-chip-${idx()}`}
              onPress={() => insertText(`${mentionMarkdown(cand().kind, cand().id, cand().label)} `)}
              style={{
                paddingHorizontal: SPACE["1.5"],
                paddingVertical: SPACE["0.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: themeColor("border", tokens().borderSubtle),
                backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("accent-cta-bg", tokens().accentBg) }}>{`@${cand().label}`}</Text>
            </Button>
          )}
        </Each>
        <Button
          testID="team-mention-popover-btn"
          onPress={() => {
            mentionPopoverOpen.set(!mentionPopoverOpen());
            mentionQuery.set("");
          }}
          style={{
            paddingHorizontal: SPACE["1.5"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: mentionPopoverOpen() ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("border", tokens().borderSubtle),
            backgroundColor: mentionPopoverOpen() ? themeColor("accent", tokens().accentSoft) : themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-cta-bg", tokens().accentBg) }}>@…</Text>
        </Button>
        <Button
          testID="team-slash-note-btn"
          tooltip={beatriceTooltip(tr("team.comment.slashNote"))}
          onPress={() => insertText("/note ")}
          style={{
            paddingHorizontal: SPACE["1.5"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border", tokens().borderSubtle),
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>/note</Text>
        </Button>
        <Button
          testID="team-slash-done-btn"
          onPress={() => insertText("/done ")}
          style={{
            paddingHorizontal: SPACE["1.5"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border", tokens().borderSubtle),
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>/done</Text>
        </Button>
      </View>

      <If when={mentionPopoverOpen()}>
        <View style={{ gap: SPACE["1.5"] }}>
          <Input
            testID="team-mention-filter-input"
            value={mentionQuery()}
            placeholder={tr("team.mention.heading")}
            onChange={({ value }) => mentionQuery.set(value)}
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
              fontSize: FONT["13"],
              color: themeColor("text-primary", tokens().textPrimary),
              placeholderColor: themeColor("chat-input-placeholder", tokens().textTertiary),
            }}
          />
          <Scroll style={{ maxHeight: 150 }}>
            <TeamMentionPalette
              open={mentionPopoverOpen()}
              query={mentionQuery()}
              testIDPrefix="team-comment-mention"
              onSelect={() => {
                mentionPopoverOpen.set(false);
                mentionQuery.set("");
              }}
              onSelectCandidate={(cand) => {
                insertText(`${mentionMarkdown(cand.kind, cand.id, cand.label)} `);
              }}
            />
          </Scroll>
        </View>
      </If>

      <If when={teamCommentComposing()}>
        <Text testID="team-ime-indicator" style={{ fontSize: FONT.xs, color: themeColor("info-700", tokens().info) }}>
          {tr("solo.imeComposing")}
        </Text>
      </If>

      <View
        style={{
          minHeight: props.compact ? 56 : 84,
          padding: SPACE["2"],
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: themeColor("border", tokens().borderSubtle),
          backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
        }}
      >
        <RichEditor
          testID="team-comment-editor"
          editor={commentEditor}
          placeholder={tr("team.commentPlaceholder")}
          onCompositionChange={({ composing }) => teamCommentComposing.set(composing)}
          style={{ minHeight: props.compact ? 42 : 68 }}
        />
      </View>

      <If when={isCommentNote(liveDraft())}>
        <Text testID="team-comment-note-hint" style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
          {tr("team.comment.noteHint")}
        </Text>
      </If>

      <If when={!isCommentNote(liveDraft()) && Boolean(preview()?.employees.length)}>
        <View
          testID="team-comment-trigger-preview"
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.md,
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
            gap: SPACE["1.5"],
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Icon name="sparkles" size={11} color={themeColor("accent-cta-bg", tokens().accentBg)} />
            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {activePreviewEmployees().length === 0
                ? tr("team.comment.previewNoneStart")
                : activePreviewEmployees().length === 1
                  ? trVars("team.comment.previewWillStartOne", { name: activePreviewEmployees()[0].name })
                  : trVars("team.comment.previewWillStartMany", { count: activePreviewEmployees().length })}
            </Text>
            <Each of={preview()?.employees ?? []} key={(e) => e.id}>
              {(emp) => {
                const isSuppressed = () => suppressedEmpIds().includes(emp().id);
                return (
                  <Button
                    testID={`team-trigger-suppress-${emp().id}`}
                    onPress={() => {
                      suppressedEmpIds.set(
                        isSuppressed() ? suppressedEmpIds().filter((id) => id !== emp().id) : [...suppressedEmpIds(), emp().id],
                      );
                    }}
                    style={{
                      paddingHorizontal: SPACE["1.5"],
                      paddingVertical: SPACE.px,
                      borderRadius: RADIUS.full,
                      borderWidth: 1,
                      borderColor: isSuppressed() ? themeColor("border", tokens().borderSubtle) : themeColor("accent-cta-bg", tokens().accentBg),
                      backgroundColor: isSuppressed() ? themeColor("surface-elevated", tokens().surfaceElevated) : themeColor("accent", tokens().accentSoft),
                      opacity: isSuppressed() ? 0.55 : 1,
                    }}
                  >
                    <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`${isSuppressed() ? "✕" : "✓"} ${emp().name}`}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>

          <If when={Boolean(activeRunningRun())}>
            <View testID="team-comment-steer-bar" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"] }}>
              {(
                [
                  ["steer", "team.comment.steerWeave"],
                  ["after_run", "team.comment.steerAfterRun"],
                  ["restart", "team.comment.steerRestart"],
                ] as const
              ).map(([mode, labelKey]) => (
                <Button
                  testID={`team-steer-mode-${mode}`}
                  onPress={() => {
                    steerOverride.set(mode);
                    if (mode === "steer" || mode === "after_run") {
                      void setTeamComposerPrefs({ runningReply: mode });
                    }
                  }}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: SPACE["0.5"],
                    borderRadius: RADIUS.sm,
                    backgroundColor: effectiveSteerMode() === mode ? themeColor("accent-cta-bg", tokens().accentBg) : themeColor("surface-elevated", tokens().surfaceElevated),
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      color: effectiveSteerMode() === mode ? themeColor("accent-pure-cta-fg", tokens().accentFg) : themeColor("text-secondary", tokens().textSecondary),
                    }}
                  >
                    {tr(labelKey)}
                  </Text>
                </Button>
              ))}
            </View>
          </If>
        </View>
      </If>

      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["2"] }}>
        <If when={connectionMode() === "demo"}>
          <Button
            testID="team-comment-seed-btn"
            onPress={() => insertText("确认 Windows IME 与 RichEditor 验证通过")}
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
            }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.comment.insertSample")}
            </Text>
          </Button>
        </If>
        <Button
          testID="team-comment-submit-btn"
          disabled={submitting()}
          onPress={() => void handlePostComment()}
          style={{
            paddingHorizontal: SPACE["3.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
            opacity: submitting() ? 0.6 : 1,
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.submitComment")}
          </Text>
        </Button>
      </View>
    </View>
  );
}
