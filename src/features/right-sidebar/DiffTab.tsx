import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover, beatriceTooltip, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { isWorktreeSupportedForWorkdir } from "../../protocol/capabilityGates";
import {
  activeSession,
  activeWorkspace,
  connectionMode,
  credentials,
  ensureRightSidebarVisible,
  gitStatusFiles,
  openWorkspaceFile,
  refreshCurrentCredentials,
  refreshReviewEvidence,
  reviewDiffScope,
  reviewEvidence,
  sessions,
  switchWorkspaceGitBranch,
} from "../../state/appStore";
import {
  applyReviewHunkAction,
  commitReviewChangesAction,
  diffIgnoreWhitespace,
  diffViewMode,
  diffWordDiff,
  diffWordWrap,
  discardReviewFileAction,
  pushReviewBranchAction,
  setDiffViewMode,
  stageReviewFileAction,
  suggestCommitMessageAction,
  unstageReviewFileAction,
} from "../../state/gitReviewActions";
import { worktreeBranchesList } from "../../state/m3Store";
import {
  probeOrRestoreWorktreeAction,
  removeManagedWorktreeAction,
  worktreeRestoreProbeStatus,
} from "../../state/p2NodeStore";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { MarkdownDiffPreview } from "./review/MarkdownDiffPreview";
import { PlainUnifiedDiff, type HunkActionItem } from "./review/PlainUnifiedDiff";
import {
  buildSingleHunkPatch,
  getRichMarkdownPreviewEligibility,
  parseUnifiedPatchToFileDiffs,
  partialAllowed,
  type ReviewFileDiff,
} from "./review/reviewDiffModel";
import {
  loadReviewImagePreview,
  loadReviewMarkdownPreview,
} from "./review/reviewPreviewLoaders";

/** Right Sidebar Git Diff review tab with PlainUnifiedDiff, ImageDiffPreview, MarkdownDiffPreview, hunk Stage/Unstage/Revert, and Commit & Push (`awb://` gated). */
export function DiffTab() {
  const tokens = () => activeTheme().tokens;
  const branchMenuOpen = signal(false);
  const commitMsgDraft = signal("");
  const includeUnstaged = signal(true);
  const gitBusy = signal(false);
  const pendingHunkKey = signal<string | null>(null);
  // Upstream `ReviewTabBody.tsx:579`: rich Markdown preview defaults to true; map stores per-file overrides.
  const richPreviewByDiffId = signal<Record<string, boolean>>({});

  const activeDiffPatch = () => {
    const ev = reviewEvidence();
    return reviewDiffScope() === "staged" ? ev.stagedDiff : ev.unstagedDiff;
  };
  const parsedFileDiffs = (): ReviewFileDiff[] =>
    parseUnifiedPatchToFileDiffs(activeDiffPatch(), reviewDiffScope());
  const gitSupported = () =>
    isWorktreeSupportedForWorkdir(activeWorkspace()?.rootUri ?? "").supported;

  const gitOpts = () => ({
    mode: connectionMode(),
    creds: credentials(),
    workdir: activeWorkspace()?.rootUri ?? "",
    refreshToken: refreshCurrentCredentials,
  });

  async function handleSwitchBranch(branch: string): Promise<void> {
    branchMenuOpen.set(false);
    const res = await switchWorkspaceGitBranch(branch);
    showToast({
      id: "git-branch-switch",
      title: res.message,
      tone: res.ok ? "success" : "error",
    });
  }

  async function handleStageToggle(path: string, isStaged: boolean): Promise<void> {
    gitBusy.set(true);
    try {
      const res = isStaged
        ? await unstageReviewFileAction(path, gitOpts())
        : await stageReviewFileAction(path, gitOpts());
      showToast({ title: res.message, tone: res.ok ? "success" : "error" });
      await refreshReviewEvidence();
    } finally {
      gitBusy.set(false);
    }
  }

  async function handleDiscardFile(path: string, untracked: boolean): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("rsb.diff.discardTitle"),
      description: `${path} — ${tr("rsb.diff.discardDesc")}`,
      destructive: true,
    });
    if (!ok) return;
    gitBusy.set(true);
    try {
      const res = await discardReviewFileAction(path, untracked, gitOpts());
      showToast({ title: res.message, tone: res.ok ? "success" : "error" });
      await refreshReviewEvidence();
    } finally {
      gitBusy.set(false);
    }
  }

  async function handleApplyHunk(
    diff: ReviewFileDiff,
    hunkIndex: number,
    action: "stage" | "unstage" | "discard",
  ): Promise<void> {
    if (!partialAllowed(diff)) return;
    if (action === "discard") {
      // Upstream `ReviewTabBody.tsx:1036`: always confirm before discarding hunk edits.
      const ok = await requestConfirm({
        testID: "confirm-dialog",
        title: tr("rightSidebar.review.discardHunkTitle"),
        description: `${diff.path} — ${tr("rightSidebar.review.discardHunkDesc")}`,
        destructive: true,
      });
      if (!ok) return;
    }
    const key = `${diff.id}:${hunkIndex}:${action}`;
    pendingHunkKey.set(key);
    try {
      // Upstream `stageOps.ts:353-364`: unstaging the sole hunk of an added file restores the whole staged path.
      if (action === "unstage" && diff.status === "added" && diff.hunks.length <= 1) {
        const res = await unstageReviewFileAction(diff.path, gitOpts());
        showToast({ title: res.message, tone: res.ok ? "success" : "error" });
        if (res.ok) await refreshReviewEvidence();
        return;
      }
      const patch = buildSingleHunkPatch(diff, hunkIndex, action);
      if (!patch) return;
      const res = await applyReviewHunkAction(action, patch, gitOpts());
      showToast({ title: res.message, tone: res.ok ? "success" : "error" });
      if (res.ok) await refreshReviewEvidence();
    } finally {
      pendingHunkKey.set(null);
    }
  }

  function buildHunkActionsFor(diff: ReviewFileDiff): HunkActionItem[] {
    if (!gitSupported() || !partialAllowed(diff)) return [];
    const isStaged = reviewDiffScope() === "staged";
    const items: HunkActionItem[] = [
      {
        label: isStaged ? tr("rightSidebar.review.unstageHunk") : tr("rightSidebar.review.stageHunk"),
        disabled: gitBusy(),
        icon: isStaged ? "minus" : "plus",
        isPending: (idx) => pendingHunkKey() === `${diff.id}:${idx}:${isStaged ? "unstage" : "stage"}`,
        onClick: (idx) => {
          void handleApplyHunk(diff, idx, isStaged ? "unstage" : "stage");
        },
      },
    ];
    if (!isStaged) {
      items.push({
        label: tr("rightSidebar.review.discardHunk"),
        disabled: gitBusy(),
        icon: "revert",
        isPending: (idx) => pendingHunkKey() === `${diff.id}:${idx}:discard`,
        onClick: (idx) => {
          void handleApplyHunk(diff, idx, "discard");
        },
      });
    }
    return items;
  }

  const loadMarkdownPreview = (diff: ReviewFileDiff) =>
    loadReviewMarkdownPreview(diff, gitOpts());

  const loadImagePreview = (diff: ReviewFileDiff) =>
    loadReviewImagePreview(diff, gitOpts());

  function handleOpenDiffFile(diff: ReviewFileDiff): void {
    ensureRightSidebarVisible("files");
    void openWorkspaceFile(diff.path);
  }

  async function handleSuggestCommit(): Promise<void> {
    gitBusy.set(true);
    try {
      const suggested = await suggestCommitMessageAction(activeDiffPatch(), {
        mode: connectionMode(),
        creds: credentials(),
        engine: activeSession()?.engine ?? "claude-code",
        model: activeSession()?.model,
        refreshToken: refreshCurrentCredentials,
      });
      commitMsgDraft.set(suggested);
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    } finally {
      gitBusy.set(false);
    }
  }

  async function handleCommit(andPush: boolean): Promise<void> {
    gitBusy.set(true);
    try {
      const res = await commitReviewChangesAction(commitMsgDraft(), includeUnstaged(), gitOpts());
      showToast({ title: res.message, tone: res.ok ? "success" : "error" });
      if (res.ok) {
        commitMsgDraft.set("");
        if (andPush) {
          const pushRes = await pushReviewBranchAction(reviewEvidence().branch || "main", gitOpts());
          showToast({ title: pushRes.message, tone: pushRes.ok ? "success" : "error" });
        }
        await refreshReviewEvidence();
      }
    } finally {
      gitBusy.set(false);
    }
  }

  async function handlePushOnly(): Promise<void> {
    gitBusy.set(true);
    try {
      const pushRes = await pushReviewBranchAction(reviewEvidence().branch || "main", gitOpts());
      showToast({ title: pushRes.message, tone: pushRes.ok ? "success" : "error" });
    } finally {
      gitBusy.set(false);
    }
  }

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          <If when={Boolean(reviewEvidence().branch)}>
            <If
              when={gitSupported()}
              else={
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: "600",
                    color: tokens().accentBg,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: RADIUS.sm,
                    backgroundColor: tokens().accentSoft,
                  }}
                >
                  {reviewEvidence().branch}
                </Text>
              }
            >
              <AppPopover
                testID="rsb-diff-branch-popover"
                open={branchMenuOpen()}
                onOpenChange={({ open }) => branchMenuOpen.set(open)}
                placement="bottom"
                align="start"
                popupStyle={{ width: 200, padding: 8 }}
                trigger={
                  <Button
                    testID="rsb-diff-branch-btn"
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 3,
                      borderRadius: RADIUS.md,
                      backgroundColor: tokens().accentSoft,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="git-branch" size={11} color={tokens().accentBg} />
                    <Text style={{ fontSize: FONT.xs, fontWeight: "600", color: tokens().accentBg }}>
                      {reviewEvidence().branch}
                    </Text>
                    <Icon name="chevron-down" size={10} color={tokens().accentBg} />
                  </Button>
                }
              >
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: FONT["11"], fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 4 }}>
                    {tr("rsb.diff.switchBranch")}
                  </Text>
                  <Each of={worktreeBranchesList()} key={(b) => b}>
                    {(br) => (
                      <Button
                        testID={`rsb-diff-branch-opt-${br()}`}
                        onPress={() => {
                          void handleSwitchBranch(br());
                        }}
                        hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 5,
                          borderRadius: RADIUS.md,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: tokens().textPrimary }}>{br()}</Text>
                        <If when={reviewEvidence().branch === br()}>
                          <Icon name="check" size={11} color={tokens().accentBg} />
                        </If>
                      </Button>
                    )}
                  </Each>
                </View>
              </AppPopover>
            </If>
          </If>

          <Button
            testID="rsb-diff-unstaged-btn"
            onPress={() => reviewDiffScope.set("unstaged")}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor:
                reviewDiffScope() === "unstaged" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: FONT["11"], color: tokens().textPrimary }}>
              {`${tr("rsb.diffUnstaged")} (${reviewEvidence().unstagedFiles.length})`}
            </Text>
          </Button>
          <Button
            testID="rsb-diff-staged-btn"
            onPress={() => reviewDiffScope.set("staged")}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor:
                reviewDiffScope() === "staged" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: FONT["11"], color: tokens().textPrimary }}>
              {`${tr("rsb.diffStaged")} (${reviewEvidence().stagedFiles.length})`}
            </Text>
          </Button>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Button
            testID="rsb-diff-layout-unified"
            onPress={() => setDiffViewMode("unified")}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor:
                diffViewMode() === "unified" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Icon name="rows-2" size={11} color={tokens().textPrimary} />
          </Button>
          <Button
            testID="rsb-diff-layout-split"
            onPress={() => setDiffViewMode("split")}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor:
                diffViewMode() === "split" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Icon name="columns-2" size={11} color={tokens().textPrimary} />
          </Button>
          <Button
            testID="rsb-diff-wrap-btn"
            tooltip={beatriceTooltip(
              diffWordWrap()
                ? tr("rightSidebar.review.wordWrapDisable")
                : tr("rightSidebar.review.wordWrapEnable"),
            )}
            onPress={() => diffWordWrap.set(!diffWordWrap())}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor: diffWordWrap() ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Icon name="wrap-text" size={11} color={tokens().textSecondary} />
          </Button>
          <Button
            testID="rsb-diff-whitespace-btn"
            onPress={() => diffIgnoreWhitespace.set(!diffIgnoreWhitespace())}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor: diffIgnoreWhitespace() ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: FONT["11"], color: tokens().textSecondary }}>-w</Text>
          </Button>
          <Button
            testID="rsb-diff-worddiff-btn"
            tooltip={beatriceTooltip(
              diffWordDiff()
                ? tr("rightSidebar.review.wordDiffDisable")
                : tr("rightSidebar.review.wordDiffEnable"),
            )}
            onPress={() => diffWordDiff.set(!diffWordDiff())}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor: diffWordDiff() ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: FONT["11"], color: tokens().textSecondary }}>±</Text>
          </Button>
          <Button
            testID="rsb-diff-refresh-btn"
            onPress={() => {
              void refreshReviewEvidence();
            }}
            style={{
              paddingHorizontal: 6,
              paddingVertical: 3,
              borderRadius: RADIUS.md,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Icon name="refresh-cw" size={11} color={tokens().textSecondary} />
          </Button>
        </View>
      </View>

      <If when={gitSupported() && activeSession()?.worktreeBranch}>
        <View
          testID="rsb-diff-worktree-p2"
          style={{
            paddingHorizontal: 8,
            paddingVertical: 5,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          <Text style={{ fontSize: FONT["11"], color: tokens().textSecondary }}>
            {`Worktree: ${activeSession()!.worktreeBranch}${worktreeRestoreProbeStatus() ? ` (${worktreeRestoreProbeStatus()!.state})` : ""}`}
          </Text>
          <View style={{ flexDirection: "row", gap: 4 }}>
            <Button
              testID="rsb-wt-probe-btn"
              onPress={async () => {
                const name = activeSession()!.worktreeBranch!.replace(/^beatrice\//, "");
                const res = await probeOrRestoreWorktreeAction(
                  connectionMode(),
                  credentials(),
                  activeWorkspace()?.rootUri ?? "",
                  name,
                  false,
                  refreshCurrentCredentials,
                );
                showToast({ title: `Worktree state: ${res.state}`, tone: "info" });
              }}
              style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: RADIUS.sm, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: FONT["10"], color: tokens().textPrimary }}>Probe</Text>
            </Button>
            <Button
              testID="rsb-wt-restore-btn"
              onPress={async () => {
                const name = activeSession()!.worktreeBranch!.replace(/^beatrice\//, "");
                const res = await probeOrRestoreWorktreeAction(
                  connectionMode(),
                  credentials(),
                  activeWorkspace()?.rootUri ?? "",
                  name,
                  true,
                  refreshCurrentCredentials,
                );
                showToast({ title: `Restore: ${res.state}`, tone: "success" });
              }}
              style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: RADIUS.sm, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: FONT["10"], color: tokens().accentBg }}>Restore</Text>
            </Button>
            <Button
              testID="rsb-wt-remove-btn"
              onPress={async () => {
                const curSess = activeSession();
                if (!curSess?.worktreeBranch) return;
                const name = curSess.worktreeBranch.replace(/^beatrice\//, "");
                const ok = await removeManagedWorktreeAction(
                  connectionMode(),
                  credentials(),
                  activeWorkspace()?.rootUri ?? "",
                  name,
                  refreshCurrentCredentials,
                );
                if (ok) {
                  sessions.set(
                    sessions().map((s) =>
                      s.id === curSess.id ? { ...s, worktreeBranch: undefined, worktreePath: undefined } : s,
                    ),
                  );
                }
                showToast({ title: ok ? tr("rsb.diff.wtRemoved") : tr("rsb.diff.wtRemoveSkipped"), tone: "info" });
              }}
              style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: RADIUS.sm, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: FONT["10"], color: tokens().destructive }}>{tr("rsb.diff.wtRemove")}</Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={gitSupported() && gitStatusFiles().length > 0}>
        <View
          testID="rsb-diff-git-status"
          style={{
            padding: 8,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: FONT["11"], fontWeight: "700", color: tokens().textTertiary }}>
            {`${tr("rsb.diff.changedFiles")} (${gitStatusFiles().length})`}
          </Text>
          <Scroll style={{ maxHeight: 84 }}>
            <View style={{ gap: 4 }}>
              <Each of={gitStatusFiles()} key={(f) => f.path}>
                {(file, idx) => {
                  const isFileStaged = () =>
                    (reviewEvidence()?.stagedFiles ?? []).includes(file().path);
                  return (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 5 }}>
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: FONT.xs,
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {file().path}
                      </Text>
                      <Text
                        style={{
                          fontSize: FONT["10"],
                          fontWeight: "700",
                          color:
                            file().kind === "added"
                              ? tokens().success
                              : file().kind === "deleted"
                                ? tokens().destructive
                                : tokens().warning,
                        }}
                      >
                        {file().kind.slice(0, 1).toUpperCase()}
                      </Text>
                      <Button
                        testID={`rsb-diff-stage-file-${idx()}`}
                        onPress={() => {
                          void handleStageToggle(file().path, isFileStaged());
                        }}
                        style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: tokens().surfaceElevated }}
                      >
                        <Text style={{ fontSize: FONT["11"], fontWeight: "700", color: tokens().accentBg }}>
                          {isFileStaged() ? "-" : "+"}
                        </Text>
                      </Button>
                      <Button
                        testID={`rsb-diff-discard-file-${idx()}`}
                        onPress={() => {
                          void handleDiscardFile(file().path, file().kind === "untracked");
                        }}
                        style={{ paddingHorizontal: 4, paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: tokens().surfaceElevated }}
                      >
                        <Icon name="undo-2" size={10} color={tokens().destructive} />
                      </Button>
                    </View>
                  );
                }}
              </Each>
            </View>
          </Scroll>
        </View>
      </If>

      <If when={gitSupported()}>
        <View
          testID="rsb-diff-commit-box"
          style={{
            padding: 8,
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="rsb-diff-commit-msg"
                value={commitMsgDraft()}
                placeholder={tr("rsb.diff.commitPlaceholder")}
                onChange={({ value }) => commitMsgDraft.set(value)}
                onSubmit={() => {
                  void handleCommit(false);
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: FONT.xs,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <Button
              testID="rsb-diff-commit-suggest"
              onPress={() => {
                void handleSuggestCommit();
              }}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 5,
                borderRadius: RADIUS.md,
                backgroundColor: tokens().surfaceElevated,
              }}
            >
              <Icon name="sparkles" size={12} color={tokens().accentBg} />
            </Button>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
            <Button
              testID="rsb-diff-include-unstaged"
              onPress={() => includeUnstaged.set(!includeUnstaged())}
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Icon
                name={includeUnstaged() ? "check-square" : "square"}
                size={12}
                color={tokens().accentBg}
              />
              <Text style={{ fontSize: FONT["11"], color: tokens().textSecondary }}>
                {tr("rsb.diff.includeUnstaged")}
              </Text>
            </Button>
            <View style={{ flexDirection: "row", gap: 5 }}>
              <Button
                testID="rsb-diff-commit-btn"
                disabled={gitBusy()}
                onPress={() => {
                  void handleCommit(false);
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: RADIUS.md,
                  backgroundColor: tokens().accentBg,
                }}
              >
                <Text style={{ fontSize: FONT["11"], fontWeight: "600", color: tokens().accentFg }}>
                  {tr("rsb.diff.commit")}
                </Text>
              </Button>
              <Button
                testID="rsb-diff-commit-push-btn"
                disabled={gitBusy()}
                onPress={() => {
                  void handleCommit(true);
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: tokens().accentBg,
                  backgroundColor: tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: FONT["11"], fontWeight: "600", color: tokens().accentBg }}>
                  {tr("rsb.diff.commitPush")}
                </Text>
              </Button>
              <Button
                testID="rsb-diff-push-btn"
                disabled={gitBusy()}
                onPress={() => {
                  void handlePushOnly();
                }}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
                  borderRadius: RADIUS.md,
                  backgroundColor: tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: FONT["11"], color: tokens().textSecondary }}>
                  {tr("rsb.diff.push")}
                </Text>
              </Button>
            </View>
          </View>
        </View>
      </If>

      <If
        when={parsedFileDiffs().length > 0}
        else={
          <View
            testID="right-sidebar-diff-empty"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderSubtle),
              backgroundColor: themeColor("surface", tokens().surfaceCard),
            }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary), textAlign: "center" }}>
              {reviewEvidence().disabledReason || tr("rsb.diffClean")}
            </Text>
          </View>
        }
      >
        <Scroll testID="right-sidebar-diff" style={{ flex: 1, minHeight: 0 }}>
          <View style={{ gap: SPACE["2.5"], paddingBottom: SPACE["2"] }}>
            <Each of={parsedFileDiffs()} key={(d) => d.id}>
              {(fileDiff, idx) => {
                const mdEligible = () => getRichMarkdownPreviewEligibility(fileDiff(), true).canPreview;
                const richOn = () => richPreviewByDiffId()[fileDiff().id] ?? true;
                const toggleRich = () => {
                  const id = fileDiff().id;
                  const current = richPreviewByDiffId()[id] ?? true;
                  richPreviewByDiffId.set({
                    ...richPreviewByDiffId(),
                    [id]: !current,
                  });
                };
                const renderPlain = () => (
                  <PlainUnifiedDiff
                    diff={fileDiff()}
                    viewMode={diffViewMode()}
                    wordWrap={diffWordWrap()}
                    wordDiff={diffWordDiff()}
                    hunkActions={buildHunkActionsFor(fileDiff())}
                    loadImagePreview={loadImagePreview}
                    onOpenFile={handleOpenDiffFile}
                  />
                );
                return (
                  <View testID={`rsb-diff-file-card-${idx()}`} style={{ gap: SPACE["1.5"], minWidth: 0 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: SPACE["2"],
                        paddingHorizontal: SPACE["1"],
                      }}
                    >
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: FONT.xs,
                          fontWeight: "600",
                          color: themeColor("text-primary", tokens().textPrimary),
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {fileDiff().path}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"], flexShrink: 0 }}>
                        <If when={fileDiff().additions > 0}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("diff-add-fg", tokens().success) }}>
                            {`+${fileDiff().additions}`}
                          </Text>
                        </If>
                        <If when={fileDiff().deletions > 0}>
                          <Text style={{ fontSize: FONT["11"], color: themeColor("diff-del-fg", tokens().destructive) }}>
                            {`-${fileDiff().deletions}`}
                          </Text>
                        </If>
                        <If when={mdEligible()}>
                          <Button
                            testID={`rsb-diff-rich-toggle-${idx()}`}
                            tooltip={beatriceTooltip(tr("rightSidebar.review.richPreview.toggle"))}
                            onPress={toggleRich}
                            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                            style={{
                              height: 22,
                              paddingHorizontal: SPACE["1.5"],
                              borderRadius: RADIUS.md,
                              flexDirection: "row",
                              alignItems: "center",
                              gap: SPACE["1"],
                              backgroundColor: richOn()
                                ? themeColor("surface-chip", tokens().accentSoft)
                                : themeColor("surface", tokens().surfaceCard),
                            }}
                          >
                            <Icon
                              name={richOn() ? "code" : "eye"}
                              size={11}
                              color={themeColor("text-secondary", tokens().textSecondary)}
                            />
                          </Button>
                        </If>
                      </View>
                    </View>

                    <If
                      when={getRichMarkdownPreviewEligibility(fileDiff(), richOn()).canPreview}
                      else={renderPlain()}
                    >
                      <MarkdownDiffPreview
                        diff={fileDiff()}
                        loadMarkdownPreview={loadMarkdownPreview}
                        fallback={renderPlain()}
                      />
                    </If>
                  </View>
                );
              }}
            </Each>
          </View>
        </Scroll>
      </If>
    </View>
  );
}
