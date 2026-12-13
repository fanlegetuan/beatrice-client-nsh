/**
 * WorktreeChipsRow — Joined `[Branch │ ☑ worktree]` pill for creating isolated Git worktree sessions.
 *
 * Ported from upstream `components/new-chat/WorktreeChipsRow.tsx`:
 *   - Two independent halves inside a single pill (`RADIUS.full`, `h-[30px]` compact / `h-[42px]` full):
 *     left Branch dropdown with search pill (`h-8`, `Search` icon, ArrowUp/ArrowDown/Enter keyboard nav,
 *     loading/loadFailed retry/noMatch states) and right checkbox (`14×14`, `create-agent-send-bg` /
 *     `create-agent-send-icon` when checked) + lowercase literal `"worktree"`.
 *   - Strict invariants:
 *     - Never renders on `ssh://`, empty cwd, or `awb://default`.
 *     - Confirmed-ineligible directory hides the entire pill while keeping user toggle memory intact.
 *     - Probe loading / failure keeps an already-ON toggle visible so the user can explicitly turn it off.
 */
import { effect, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { tr } from "../../i18n";
import { themeShadow, withHexAlpha } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { AppPopover, beatriceTooltip } from "../ui";
import {
  filterWorktreeBranches,
  nextBranchOptionIndex,
  resolveWorktreeChipsState,
  type WorktreeDetectSnapshot,
} from "./worktreeQueueModel";

export interface WorktreeChipsRowProps {
  cwd: () => string | null;
  enabled: () => boolean;
  onEnabledChange: (next: boolean) => void;
  sourceBranch: () => string;
  onSourceBranchChange: (branch: string) => void;
  branches: () => readonly string[];
  branchesCurrent?: () => string | null;
  branchesLoading?: () => boolean;
  branchesFailed?: () => boolean;
  detectLoading?: () => boolean;
  detectData: () => WorktreeDetectSnapshot | null;
  onOpenBranches?: () => void;
  onRetryBranches?: () => void;
  worktreeDisabled?: () => boolean;
  disabled?: () => boolean;
  branchDisabled?: () => boolean;
  checkboxDisabled?: () => boolean;
  compact?: boolean;
}

export function WorktreeChipsRow(props: WorktreeChipsRowProps) {
  const tokens = () => activeTheme().tokens;
  const compact = props.compact ?? true;
  const branchMenuOpen = signal(false);
  const branchQuery = signal("");
  const activeBranchIndex = signal(0);
  const imeComposing = signal(false);
  const pillHovered = signal(false);

  const state = () =>
    resolveWorktreeChipsState({
      cwd: props.cwd(),
      worktreeDisabled: props.worktreeDisabled?.(),
      disabled: props.disabled?.(),
      branchDisabled: props.branchDisabled?.(),
      checkboxDisabled: props.checkboxDisabled?.(),
      loading: props.detectLoading?.(),
      detectData: props.detectData(),
      enabled: props.enabled(),
      sourceBranch: props.sourceBranch(),
      branchesCurrent: props.branchesCurrent?.(),
    });

  const visibleBranches = () => filterWorktreeBranches(props.branches(), branchQuery());

  // Re-anchor highlight to current branch whenever menu opens or branches refresh without a search query.
  effect(() => {
    if (!branchMenuOpen() || branchQuery().trim().length > 0) return;
    const idx = props.branches().indexOf(state().branchLabel);
    activeBranchIndex.set(idx >= 0 ? idx : 0);
  });

  // Close branch menu automatically if branch becomes non-interactive.
  effect(() => {
    if (!state().branchInteractive && branchMenuOpen()) {
      branchMenuOpen.set(false);
      branchQuery.set("");
    }
  });

  function pickBranch(branch: string): void {
    props.onSourceBranchChange(branch);
    branchMenuOpen.set(false);
    branchQuery.set("");
  }

  const checked = () => props.enabled();
  const accentColor = () => themeColor("accent-emphasis", tokens().accentBg);
  const checkedHoverBg = () => withHexAlpha(accentColor(), 0.1);
  const checkedBorder = () => withHexAlpha(accentColor(), 0.5);
  const baseControlHoverBg = () =>
    compact
      ? themeColor("create-agent-control-bg-hover", tokens().surfaceHover)
      : themeColor("sidebar-item-hover", tokens().surfaceHover);
  const baseControlActiveBg = () =>
    compact
      ? themeColor("create-agent-control-bg-pressed", tokens().surfaceHover)
      : themeColor("sidebar-item-hover", tokens().surfaceHover);

  const cantUseTooltip = () => {
    const key = state().cantUseReasonKey;
    return key ? tr(`newChat.worktree.${key}`) : null;
  };

  const branchTooltipText = () =>
    checked() || Boolean(props.sourceBranch().trim())
      ? tr("newChat.branchChip.sourceTooltip")
      : tr("newChat.branchChip.currentTooltip");

  const branchButton = () => (
    <Button
      testID="create-agent-branch-chip"
      disabled={!state().branchInteractive}
      accessibilityLabel={tr("newChat.branchChip.label")}
      tooltip={beatriceTooltip(branchTooltipText(), undefined, "top")}
      hoverStyle={
        state().branchInteractive
          ? { backgroundColor: checked() ? checkedHoverBg() : baseControlHoverBg() }
          : undefined
      }
      activeStyle={
        state().branchInteractive
          ? { backgroundColor: checked() ? checkedHoverBg() : baseControlActiveBg() }
          : undefined
      }
      style={{
        height: "100%",
        maxWidth: compact ? 180 : 220,
        paddingLeft: compact ? SPACE["3"] : 18,
        paddingRight: compact ? SPACE["2"] : SPACE["2.5"],
        flexDirection: "row",
        alignItems: "center",
        gap: compact ? SPACE["1.5"] : SPACE["2.5"],
        backgroundColor: "transparent",
      }}
    >
      <Icon
        name="git-branch"
        size={compact ? 12 : 15}
        color={
          checked()
            ? accentColor()
            : themeColor("create-agent-control-text", tokens().textSecondary)
        }
      />
      <Text
        style={{
          minWidth: 0,
          fontSize: compact ? FONT.xs : FONT.sm,
          fontWeight: WEIGHT.medium,
          lineHeight: compact ? 14 : 18,
          color: checked()
            ? accentColor()
            : compact
              ? themeColor("create-agent-control-text", tokens().textPrimary)
              : themeColor("text-primary", tokens().textPrimary),
          numberOfLines: 1,
          textOverflow: "ellipsis",
        }}
      >
        {state().branchLabel}
      </Text>
      <If when={state().branchInteractive}>
        <Icon
          name="chevron-down"
          size={12}
          color={checked() ? accentColor() : themeColor("text-tertiary", tokens().textTertiary)}
        />
      </If>
    </Button>
  );

  return (
    <If when={state().showControl}>
      <View
        testID="create-agent-branch-worktree"
        onMouseEnter={() => pillHovered.set(true)}
        onMouseLeave={() => pillHovered.set(false)}
        style={{
          height: compact ? 30 : 42,
          borderRadius: RADIUS.full,
          borderWidth: 1,
          borderColor: checked()
            ? checkedBorder()
            : compact
              ? themeColor("create-agent-control-border", tokens().borderSubtle)
              : themeColor("border-default", tokens().borderDefault),
          backgroundColor: compact
            ? themeColor("create-agent-control-bg", tokens().surfaceCard)
            : themeColor("chat-input-bg", tokens().chatInputBg),
          flexDirection: "row",
          alignItems: "center",
          overflow: "hidden",
        }}
      >
        {/* Left half: Branch picker */}
        <If when={state().branchInteractive} else={branchButton()}>
          <AppPopover
            testID="worktree-branch-popover"
            open={branchMenuOpen()}
            placement="top"
            align="end"
            offset={4}
            onOpenChange={({ open }) => {
              if (!open && imeComposing()) return;
              branchMenuOpen.set(open);
              if (open) {
                props.onOpenBranches?.();
              } else {
                branchQuery.set("");
              }
            }}
            popupStyle={{
              minWidth: 200,
              maxWidth: 280,
              maxHeight: 280,
              padding: SPACE["1"],
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              boxShadow: themeShadow("menu"),
            }}
            trigger={branchButton()}
          >
            <If
              when={Boolean(props.branchesLoading?.())}
              else={
                <If
                  when={Boolean(props.branchesFailed?.()) || props.branches().length === 0}
                  else={
                    <View style={{ gap: SPACE["1"] }}>
                      {/* Pill Search box (WorktreeChipsRow.tsx:624-667) */}
                      <View
                        style={{
                          height: SPACE["8"],
                          borderRadius: RADIUS.full,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          paddingHorizontal: SPACE["2.5"],
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1.5"],
                        }}
                      >
                        <Icon
                          name="search"
                          size={12}
                          color={themeColor("text-tertiary", tokens().textTertiary)}
                        />
                        <View
                          style={{ flex: 1, minWidth: 0 }}
                          onKeyDown={(e) => {
                            if (imeComposing()) return;
                            const list = visibleBranches();
                            if (e.key === "ArrowDown") {
                              activeBranchIndex.set(
                                nextBranchOptionIndex(activeBranchIndex(), 1, list.length),
                              );
                            } else if (e.key === "ArrowUp") {
                              activeBranchIndex.set(
                                nextBranchOptionIndex(activeBranchIndex(), -1, list.length),
                              );
                            }
                          }}
                        >
                          <Input
                            testID="worktree-branch-search-input"
                            autoFocus
                            value={branchQuery()}
                            placeholder={tr("newChat.branchChip.searchPlaceholder")}
                            onChange={({ value }) => {
                              branchQuery.set(value);
                              activeBranchIndex.set(0);
                            }}
                            onCompositionChange={({ composing }) => imeComposing.set(composing)}
                            onSubmit={() => {
                              if (imeComposing()) return;
                              const list = visibleBranches();
                              const idx = Math.min(activeBranchIndex(), list.length - 1);
                              if (idx >= 0 && list[idx]) pickBranch(list[idx]);
                            }}
                            style={{
                              width: "100%",
                              backgroundColor: "transparent",
                              borderWidth: 0,
                              paddingHorizontal: 0,
                              paddingVertical: 0,
                              fontSize: FONT["13"],
                              color: themeColor("text-primary", tokens().textPrimary),
                              placeholderColor: themeColor("text-placeholder", tokens().textTertiary),
                            }}
                          />
                        </View>
                      </View>

                      <Scroll style={{ maxHeight: 224 }}>
                        <If
                          when={visibleBranches().length > 0}
                          else={
                            <Text
                              testID="worktree-branch-no-match"
                              style={{
                                paddingHorizontal: SPACE["3"],
                                paddingVertical: SPACE["1.5"],
                                fontSize: FONT["13"],
                                color: themeColor("text-tertiary", tokens().textTertiary),
                              }}
                            >
                              {tr("newChat.branchChip.noMatch")}
                            </Text>
                          }
                        >
                          <View style={{ gap: 2 }}>
                            <Each of={visibleBranches()} key={(b) => b}>
                              {(b, idx) => {
                                const isCurrent = () => b() === state().branchLabel;
                                const isHighlighted = () => idx() === activeBranchIndex();
                                return (
                                  <Button
                                    testID={`worktree-branch-opt-${b()}`}
                                    onMouseEnter={() => activeBranchIndex.set(idx())}
                                    onPress={() => pickBranch(b())}
                                    hoverStyle={{
                                      backgroundColor: themeColor(
                                        "surface-hover",
                                        tokens().surfaceHover,
                                      ),
                                    }}
                                    style={{
                                      width: "100%",
                                      borderRadius: RADIUS.lg,
                                      paddingHorizontal: SPACE["3"],
                                      paddingVertical: SPACE["1.5"],
                                      backgroundColor: isHighlighted()
                                        ? themeColor("surface-hover", tokens().surfaceHover)
                                        : isCurrent()
                                          ? withHexAlpha(
                                              themeColor("surface-hover", tokens().surfaceHover),
                                              0.6,
                                            )
                                          : "transparent",
                                      flexDirection: "row",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: SPACE["2"],
                                    }}
                                  >
                                    <Text
                                      style={{
                                        flex: 1,
                                        minWidth: 0,
                                        fontSize: FONT["13"],
                                        color: themeColor("text-primary", tokens().textPrimary),
                                        numberOfLines: 1,
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      {b()}
                                    </Text>
                                    <If when={isCurrent()}>
                                      <Icon name="check" size={12} color={accentColor()} />
                                    </If>
                                  </Button>
                                );
                              }}
                            </Each>
                          </View>
                        </If>
                      </Scroll>
                    </View>
                  }
                >
                  <Button
                    testID="worktree-branch-retry-btn"
                    onPress={() => props.onRetryBranches?.()}
                    hoverStyle={{
                      backgroundColor: themeColor("surface-hover", tokens().surfaceHover),
                    }}
                    style={{
                      width: "100%",
                      borderRadius: RADIUS.lg,
                      paddingHorizontal: SPACE["3"],
                      paddingVertical: SPACE["1.5"],
                      alignItems: "flex-start",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT["13"],
                        color: themeColor("text-secondary", tokens().textSecondary),
                      }}
                    >
                      {tr("newChat.branchChip.loadFailed")}
                    </Text>
                  </Button>
                </If>
              }
            >
              <Text
                testID="worktree-branch-loading"
                style={{
                  paddingHorizontal: SPACE["3"],
                  paddingVertical: SPACE["1.5"],
                  fontSize: FONT["13"],
                  color: themeColor("text-tertiary", tokens().textTertiary),
                }}
              >
                {tr("newChat.branchChip.loading")}
              </Text>
            </If>
          </AppPopover>
        </If>

        {/* Center divider (fades on pill hover per upstream WorktreeChipsRow.tsx:794-800) */}
        <View
          style={{
            width: 1,
            height: compact ? 14 : 18,
            flexShrink: 0,
            backgroundColor: compact
              ? themeColor("create-agent-control-border", tokens().borderSubtle)
              : themeColor("border-default", tokens().borderDefault),
            opacity: pillHovered() ? 0 : 1,
          }}
        />

        {/* Right half: ☑ worktree checkbox */}
        <Button
          testID="composer-worktree-toggle"
          disabled={state().switchDisabled}
          accessibilityLabel={tr("newChat.worktree.toggleAria")}
          accessibilityState={{ checked: checked(), disabled: state().switchDisabled }}
          tooltip={beatriceTooltip(
            state().switchDisabled && cantUseTooltip()
              ? cantUseTooltip()!
              : tr("newChat.worktree.chipTooltip"),
            undefined,
            "top",
          )}
          onPress={() => {
            if (!state().switchDisabled) props.onEnabledChange(!checked());
          }}
          hoverStyle={
            state().switchDisabled
              ? undefined
              : { backgroundColor: checked() ? checkedHoverBg() : baseControlHoverBg() }
          }
          activeStyle={
            state().switchDisabled
              ? undefined
              : { backgroundColor: checked() ? checkedHoverBg() : baseControlActiveBg() }
          }
          style={{
            height: "100%",
            paddingLeft: compact ? SPACE["2"] : SPACE["2.5"],
            paddingRight: compact ? SPACE["3"] : 18,
            flexDirection: "row",
            alignItems: "center",
            gap: compact ? SPACE["1.5"] : SPACE["2.5"],
            backgroundColor: "transparent",
            opacity: state().switchDisabled ? 0.5 : 1,
          }}
        >
          <View
            style={{
              width: 14,
              height: 14,
              borderRadius: RADIUS.sm,
              borderWidth: 1.5,
              borderColor: checked()
                ? themeColor("create-agent-send-bg", tokens().accentBg)
                : themeColor("text-tertiary", tokens().textTertiary),
              backgroundColor: checked()
                ? themeColor("create-agent-send-bg", tokens().accentBg)
                : "transparent",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <If when={checked()}>
              <Icon
                name="check"
                size={10}
                strokeWidth={2.6}
                color={themeColor("create-agent-send-icon", tokens().accentFg)}
              />
            </If>
          </View>
          {/* Upstream glossary ruling (WorktreeChipsRow.tsx:757): lowercase "worktree" across all locales. */}
          <Text
            style={{
              fontSize: compact ? FONT.xs : FONT.sm,
              fontWeight: WEIGHT.medium,
              lineHeight: compact ? 14 : 18,
              color: checked()
                ? accentColor()
                : compact
                  ? themeColor("create-agent-control-text", tokens().textPrimary)
                  : themeColor("text-primary", tokens().textPrimary),
            }}
          >
            worktree
          </Text>
        </Button>
      </View>
    </If>
  );
}
