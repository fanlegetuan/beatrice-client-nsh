import { Scroll, Text, View, signal } from "nsh";
import { Button, DiffView } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { isWorktreeSupportedForWorkdir } from "../../protocol/capabilityGates";
import {
  activeWorkspace,
  gitStatusFiles,
  refreshReviewEvidence,
  reviewDiffScope,
  reviewEvidence,
  switchWorkspaceGitBranch,
} from "../../state/appStore";
import { worktreeBranchesList } from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";

/** Right Sidebar Git Diff review tab with git_status file tree and awb:// branch switcher. */
export function DiffTab() {
  const tokens = () => activeTheme().tokens;
  const branchMenuOpen = signal(false);

  const activeDiffPatch = () => {
    const ev = reviewEvidence();
    return reviewDiffScope() === "staged" ? ev.stagedDiff : ev.unstagedDiff;
  };
  const gitSupported = () =>
    isWorktreeSupportedForWorkdir(activeWorkspace()?.rootUri ?? "").supported;

  async function handleSwitchBranch(branch: string): Promise<void> {
    branchMenuOpen.set(false);
    const res = await switchWorkspaceGitBranch(branch);
    showToast({
      id: "git-branch-switch",
      title: res.message,
      tone: res.ok ? "success" : "error",
    });
  }

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <If when={Boolean(reviewEvidence().branch)}>
            <If
              when={gitSupported()}
              else={
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: tokens().accentBg,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 4,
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
                      borderRadius: 5,
                      backgroundColor: tokens().accentSoft,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="git-branch" size={11} color={tokens().accentBg} />
                    <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                      {reviewEvidence().branch}
                    </Text>
                    <Icon name="chevron-down" size={10} color={tokens().accentBg} />
                  </Button>
                }
              >
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 4 }}>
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
                          borderRadius: 6,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{br()}</Text>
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
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor:
                reviewDiffScope() === "unstaged" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
              {`${tr("rsb.diffUnstaged")} (${reviewEvidence().unstagedFiles.length})`}
            </Text>
          </Button>
          <Button
            testID="rsb-diff-staged-btn"
            onPress={() => reviewDiffScope.set("staged")}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor:
                reviewDiffScope() === "staged" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
              {`${tr("rsb.diffStaged")} (${reviewEvidence().stagedFiles.length})`}
            </Text>
          </Button>
        </View>
        <Button
          testID="rsb-diff-refresh-btn"
          onPress={() => {
            void refreshReviewEvidence();
          }}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
          }}
        >
          <Icon name="refresh-cw" size={12} color={tokens().textSecondary} />
          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("rsb.refresh")}</Text>
        </Button>
      </View>

      <If when={gitSupported() && gitStatusFiles().length > 0}>
        <View
          testID="rsb-diff-git-status"
          style={{
            padding: 8,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>
            {`${tr("rsb.diff.changedFiles")} (${gitStatusFiles().length})`}
          </Text>
          <Scroll style={{ maxHeight: 74 }}>
            <View style={{ gap: 3 }}>
              <Each of={gitStatusFiles()} key={(f) => f.path}>
                {(file) => (
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 11,
                        color: tokens().textPrimary,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {file().path}
                    </Text>
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: "700",
                        color:
                          file().kind === "added"
                            ? tokens().success
                            : file().kind === "deleted"
                              ? tokens().destructive
                              : tokens().warning,
                      }}
                    >
                      {file().kind.toUpperCase()}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
        </View>
      </If>

      <If
        when={Boolean(activeDiffPatch().trim())}
        else={
          <View
            testID="right-sidebar-diff-empty"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary, textAlign: "center" }}>
              {reviewEvidence().disabledReason || tr("rsb.diffClean")}
            </Text>
          </View>
        }
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            overflow: "hidden",
          }}
        >
          <DiffView
            testID="right-sidebar-diff"
            patch={activeDiffPatch()}
            layout="unified"
            style={{ flex: 1 }}
          />
        </View>
      </If>
    </View>
  );
}
