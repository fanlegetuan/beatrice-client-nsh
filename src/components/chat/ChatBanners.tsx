import { Text, View, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { currentLocale, tr, trVars } from "../../i18n";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import { ErrorNotice, ds8CompactButtonAppearance } from "./ErrorNotice";
import { ErrorBanner } from "./ErrorBanner";
import {
  ERROR_TAIL_RETRY_TOKEN,
  formatBlockerTitlesList,
  projectDraftSessionTitle,
  restoreFailureI18nKey,
  shouldShowContextUsageNotice,
  worktreeNameFromPath,
  worktreeRestoreBannerSignature,
  type ErrorDiagnosisSource,
  type WorktreeRestoreFailureReason,
  type WorktreeRestoreVariant,
} from "./chatErrorsModel";
import {
  acknowledgeContextUsageNotice,
  acknowledgedContextUsageNotices,
  clearWorktreeRestoreBannerDismissal,
  demoWorktreeRestoreProbeBySession,
  dismissWorktreeRestoreBanner,
  dismissedWorktreeRestoreBanners,
  isWorktreeRestoreBannerDismissed,
} from "../../state/chatBannersStore";
import { isWorktreeSupportedForWorkdir } from "../../protocol/capabilityGates";
import { type RefreshTokenFn } from "../../transport/nodeClient";
import { worktreeRestore } from "../../transport/nodeP2Client";
import type {
  AgentEngine,
  AwbSessionCredentials,
  SoloSessionItem,
} from "../../transport/types";

// ---------------------------------------------------------------------------
// 1. InterruptedTurnBanner + ErrorTailErrorBanner (upstream InterruptedTurnBanner.tsx)
// ---------------------------------------------------------------------------

/**
 * Actionable interruption notice shown above the composer when the active session
 * stopped mid-turn (`reason === "app-exit-interrupted"` or interrupted resume candidate).
 */
export function InterruptedTurnBanner(props: {
  testID?: string;
  continueBtnTestID?: string;
  dismissBtnTestID?: string;
  messageOverride?: string;
  onContinue: () => void | Promise<void>;
  onDismiss: () => void;
}) {
  const sending = signal(false);

  const handleContinue = async () => {
    if (sending()) return;
    sending.set(true);
    try {
      await props.onContinue();
    } finally {
      sending.set(false);
    }
  };

  const primaryBtn = () => ds8CompactButtonAppearance("primary");

  return (
    <ErrorNotice
      testID={props.testID ?? "interrupted-turn-banner"}
      iconName="circle-pause"
      message={() => props.messageOverride ?? tr("chat.interruptedBanner.text")}
      onDismiss={props.onDismiss}
      dismissTestID={props.dismissBtnTestID}
      dismissLabel={tr("chat.interruptedBanner.dismissTitle")}
      actions={() => (
        <Button
          testID={props.continueBtnTestID ?? "interrupted-turn-continue-btn"}
          disabled={sending()}
          tooltip={beatriceTooltip(tr("chat.interruptedBanner.continueTitle"))}
          onPress={() => void handleContinue()}
          hoverStyle={primaryBtn().hoverStyle}
          activeStyle={primaryBtn().activeStyle}
          style={{
            ...primaryBtn().style,
            opacity: sending() ? 0.65 : 1,
          }}
        >
          <Icon name="play" size={12} color={primaryBtn().fg} />
          <Text style={primaryBtn().textStyle}>
            {sending()
              ? tr("chat.interruptedBanner.continuing")
              : tr("chat.interruptedBanner.continueAction")}
          </Text>
        </Button>
      )}
    />
  );
}

/** Persisted trailing error row promoted into the bottom banner slot (reuses ErrorBanner). */
export function ErrorTailErrorBanner(props: {
  testID?: string;
  errorText: string;
  errorReason?: string | null;
  engine?: AgentEngine;
  modelId?: string;
  awbQuotaResumeAt?: number | null;
  onContinue: () => void | Promise<void>;
  onDismiss: () => void;
  onSilentStopContinue?: () => void;
  onAwbQuotaContinueNow?: () => void;
  onAwbQuotaCancelAutoResume?: () => void;
  onOpenAutoReviewModelSettings?: () => void;
  onDiagnose?: (source: ErrorDiagnosisSource) => void;
}) {
  return (
    <ErrorBanner
      testID={props.testID ?? "solo-error-retry-banner"}
      error={props.errorText}
      errorReason={props.errorReason}
      retryText={ERROR_TAIL_RETRY_TOKEN}
      engine={props.engine}
      modelId={props.modelId}
      awbQuotaResumeAt={props.awbQuotaResumeAt}
      onRetry={() => props.onContinue()}
      onCancel={props.onDismiss}
      onSilentStopContinue={props.onSilentStopContinue}
      onAwbQuotaContinueNow={props.onAwbQuotaContinueNow}
      onAwbQuotaCancelAutoResume={props.onAwbQuotaCancelAutoResume}
      onOpenAutoReviewModelSettings={props.onOpenAutoReviewModelSettings}
      onDiagnose={props.onDiagnose}
    />
  );
}

// ---------------------------------------------------------------------------
// 2. CredentialSwitchWaitBanner (upstream CredentialSwitchWaitBanner.tsx)
// ---------------------------------------------------------------------------

/**
 * Amber waiting banner shown when a Codex message is queued waiting for another
 * Codex session using a different provider/credential to finish.
 */
export function CredentialSwitchWaitBanner(props: {
  testID?: string;
  blockedBySessionIds: () => string[];
  allSessions: () => SoloSessionItem[];
  onCancel?: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const bg = () => themeColor("upgrade-banner-bg", tokens().surfaceCard);
  const border = () => themeColor("upgrade-banner-border", tokens().warning);
  const fg = () => themeColor("upgrade-banner-fg", tokens().warning);

  const messageText = () => {
    const ids = props.blockedBySessionIds();
    const list = props.allSessions();
    const unnamed = tr("chat.common.unnamedSession");
    const titles: string[] = [];
    for (const id of ids) {
      const found = list.find((s) => s.id === id || s.serverSessionId === id);
      if (found) {
        titles.push(projectDraftSessionTitle(found.title, unnamed));
      }
    }
    if (titles.length === 0) {
      return tr("chat.credentialSwitchWait.waiting");
    }
    return trVars("chat.credentialSwitchWait.waitingForNamed", {
      titles: formatBlockerTitlesList(titles, currentLocale()),
    });
  };

  return (
    <View
      testID={props.testID ?? "credential-switch-wait-banner"}
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "flex-start",
        gap: SPACE["2"],
        borderRadius: RADIUS.md,
        borderWidth: 1,
        borderColor: border(),
        backgroundColor: bg(),
        paddingHorizontal: SPACE["3"],
        paddingVertical: SPACE["2"],
      }}
    >
      <View style={{ marginTop: SPACE["0.5"], flexShrink: 0 }}>
        <Icon name="loader-circle" size={14} color={fg()} />
      </View>
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          fontSize: FONT.xs,
          lineHeight: LINE_HEIGHT.xs,
          color: fg(),
        }}
      >
        {messageText()}
      </Text>
      <If when={Boolean(props.onCancel)}>
        <Button
          testID="credential-switch-wait-cancel-btn"
          tooltip={beatriceTooltip(tr("chat.credentialSwitchWait.cancelTitle"))}
          onPress={() => props.onCancel?.()}
          hoverStyle={{ opacity: 0.7 }}
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1"],
          }}
        >
          <Icon name="x" size={12} color={fg()} />
          <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: fg() }}>
            {tr("chat.credentialSwitchWait.cancel")}
          </Text>
        </Button>
      </If>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 3. ContextUsageNoticeBanner (upstream ContextUsageNoticeBanner.tsx)
// ---------------------------------------------------------------------------

/**
 * One-shot informational notice suggesting a new task when context usage strictly exceeds 60%.
 * Dismissing persists per sessionId (account-scoped) so it never reappears for that session.
 */
export function ContextUsageNoticeBanner(props: {
  sessionId: () => string | null | undefined;
  percentage: () => number;
}) {
  const tokens = () => activeTheme().tokens;
  const visible = () =>
    shouldShowContextUsageNotice(
      props.sessionId(),
      props.percentage(),
      acknowledgedContextUsageNotices(),
    );

  return (
    <If when={visible()}>
      <View
        testID="context-usage-notice-banner"
        style={{
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
          paddingHorizontal: SPACE["3"],
          paddingVertical: SPACE["2"],
        }}
      >
        <Icon
          name="info"
          size={14}
          color={themeColor("text-secondary", tokens().textSecondary)}
        />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.xs,
            lineHeight: LINE_HEIGHT.xs,
            color: themeColor("text-secondary", tokens().textSecondary),
          }}
        >
          {trVars("chat.contextUsageNotice.text", { pct: Math.round(props.percentage()) })}
        </Text>
        <Button
          testID="context-usage-notice-dismiss-btn"
          tooltip={beatriceTooltip(tr("chat.contextUsageNotice.dismissAria"))}
          onPress={() => {
            const sid = props.sessionId();
            if (sid) acknowledgeContextUsageNotice(sid);
          }}
          hoverStyle={{ opacity: 0.7 }}
          style={{ flexShrink: 0, padding: SPACE["0.5"] }}
        >
          <Icon
            name="x"
            size={12}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
        </Button>
      </View>
    </If>
  );
}

// ---------------------------------------------------------------------------
// 4. WorktreeRestoreBanner (upstream WorktreeRestoreBanner.tsx)
// ---------------------------------------------------------------------------

/**
 * Self-contained banner probing missing / pending-snapshot managed Git worktrees
 * via Execution Node `worktree_restore` RPC (`apply: false` probe / `apply: true` restore).
 *
 * Strictly gated off on `ssh://` workspaces per `capabilityGates.ts`.
 */
export function WorktreeRestoreBanner(props: {
  session: () => SoloSessionItem | null;
  workdir: () => string;
  connectionMode: () => "demo" | "real";
  credentials: () => AwbSessionCredentials | null;
  refreshToken?: RefreshTokenFn;
  onRestored?: () => void | Promise<void>;
}) {
  const tokens = () => activeTheme().tokens;
  const phase = signal<"hidden" | "restorable" | "restoring">("hidden");
  const variant = signal<WorktreeRestoreVariant>("missing");
  const resolvedWorktreePath = signal("");

  let probeSeq = 0;

  effect(() => {
    const sess = props.session();
    const dir = props.workdir();
    const mode = props.connectionMode();
    const creds = props.credentials();
    // Subscribe to demo overrides and persisted dismissals so state transitions react immediately.
    const demoMap = demoWorktreeRestoreProbeBySession();
    dismissedWorktreeRestoreBanners();

    const seq = ++probeSeq;
    phase.set("hidden");
    if (!sess || !dir || !isWorktreeSupportedForWorkdir(dir).supported) return;

    const wtPath = sess.worktreePath?.trim() ?? "";
    const wtName = worktreeNameFromPath(wtPath) || sess.worktreeBranch?.trim() || "";
    if (!wtName && !demoMap[sess.id]) return;

    const applyProbe = (probe: {
      state: "present" | "restorable" | "gone" | "no-worktree";
      hasSnapshot?: boolean;
      worktreePath?: string;
    }) => {
      if (seq !== probeSeq) return;
      let nextVariant: WorktreeRestoreVariant;
      if (probe.state === "restorable") {
        nextVariant = "missing";
      } else if (probe.state === "present" && probe.hasSnapshot) {
        nextVariant = "pending";
      } else {
        if (probe.state === "present") {
          clearWorktreeRestoreBannerDismissal(sess.id);
        }
        return;
      }
      const nextPath = probe.worktreePath ?? wtPath;
      if (
        isWorktreeRestoreBannerDismissed(
          sess.id,
          worktreeRestoreBannerSignature(nextVariant, nextPath),
        )
      ) {
        return;
      }
      resolvedWorktreePath.set(nextPath);
      variant.set(nextVariant);
      phase.set("restorable");
    };

    if (mode === "demo") {
      const demoProbe = demoMap[sess.id];
      if (demoProbe) applyProbe(demoProbe);
      return;
    }

    if (!creds || !wtName) return;
    void worktreeRestore(creds, dir, wtName, false, undefined, props.refreshToken)
      .then((res) => {
        applyProbe({
          state: res.state,
          worktreePath: wtPath || wtName,
        });
      })
      .catch(() => {
        // Older node or RPC error: stay hidden cleanly (matches upstream WorktreeRestoreBanner.tsx:154)
      });
  });

  const handleRestore = async () => {
    const sess = props.session();
    const dir = props.workdir();
    const mode = props.connectionMode();
    const creds = props.credentials();
    if (!sess || !dir || !isWorktreeSupportedForWorkdir(dir).supported || phase() === "restoring") {
      return;
    }

    const targetId = sess.id;
    const isStillActive = () => props.session()?.id === targetId;
    const wtName =
      worktreeNameFromPath(resolvedWorktreePath()) || sess.worktreeBranch?.trim() || "";
    phase.set("restoring");

    try {
      if (mode === "demo") {
        // Update Demo probe map so re-runs reflect restored state.
        const current = { ...demoWorktreeRestoreProbeBySession() };
        delete current[targetId];
        demoWorktreeRestoreProbeBySession.set(current);
        showToast({ title: tr("chat.worktreeRestoreBanner.restored"), tone: "success" });
        clearWorktreeRestoreBannerDismissal(targetId);
        if (isStillActive()) phase.set("hidden");
        await props.onRestored?.();
        return;
      }

      if (!creds || !wtName) {
        if (isStillActive()) phase.set("restorable");
        return;
      }
      const res = await worktreeRestore(creds, dir, wtName, true, undefined, props.refreshToken);
      if (res.state === "present") {
        showToast({ title: tr("chat.worktreeRestoreBanner.restored"), tone: "success" });
        clearWorktreeRestoreBannerDismissal(targetId);
        if (isStillActive()) phase.set("hidden");
        await props.onRestored?.();
      } else {
        const failureReason: WorktreeRestoreFailureReason =
          res.state === "gone" ? "gone" : "git-error";
        showToast({
          title: trVars("chat.worktreeRestoreBanner.failed", {
            message: tr(restoreFailureI18nKey(failureReason)),
          }),
          tone: "error",
        });
        if (isStillActive()) phase.set("restorable");
      }
    } catch {
      showToast({
        title: trVars("chat.worktreeRestoreBanner.failed", {
          message: tr(restoreFailureI18nKey("unknown")),
        }),
        tone: "error",
      });
      if (isStillActive()) phase.set("restorable");
    }
  };

  const primaryBtn = () => ds8CompactButtonAppearance("primary");

  return (
    <If when={phase() !== "hidden"}>
      <ErrorNotice
        testID="worktree-restore-banner"
        iconName="folder-x"
        message={() => {
          const base =
            variant() === "pending"
              ? tr("chat.worktreeRestoreBanner.textPendingSnapshot")
              : tr("chat.worktreeRestoreBanner.text");
          const name = worktreeNameFromPath(resolvedWorktreePath());
          return name ? `${base} (${name})` : base;
        }}
        dismissLabel={tr("chat.worktreeRestoreBanner.dismissTitle")}
        onDismiss={() => {
          const sess = props.session();
          phase.set("hidden");
          if (!sess) return;
          dismissWorktreeRestoreBanner(
            sess.id,
            worktreeRestoreBannerSignature(variant(), resolvedWorktreePath()),
          );
        }}
        actions={() => (
          <Button
            testID="worktree-restore-action-btn"
            disabled={phase() === "restoring"}
            tooltip={beatriceTooltip(tr("chat.worktreeRestoreBanner.restoreTitle"))}
            onPress={() => void handleRestore()}
            hoverStyle={primaryBtn().hoverStyle}
            activeStyle={primaryBtn().activeStyle}
            style={{
              ...primaryBtn().style,
              opacity: phase() === "restoring" ? 0.65 : 1,
            }}
          >
            <Icon name="refresh-cw" size={12} color={primaryBtn().fg} />
            <Text style={primaryBtn().textStyle}>
              {phase() === "restoring"
                ? tr("chat.worktreeRestoreBanner.restoring")
                : variant() === "pending"
                  ? tr("chat.worktreeRestoreBanner.applySnapshotAction")
                  : tr("chat.worktreeRestoreBanner.restoreAction")}
            </Text>
          </Button>
        )}
      />
    </If>
  );
}
