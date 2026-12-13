/**
 * SystemCard — 1:1 port of upstream `components/chat/SystemCard.tsx`.
 *
 * Renders local slash-command & session-lifecycle system cards in the Solo chat stream:
 *   - `help`, `cost`, `context` (delegated to `SystemContextCard`), `pwd`, `status`
 *   - `compact`, `goal-complete`, `goal-resumed` (horizontal hairline + centered pill dividers)
 *   - `auto-resume`, `auto-resume-pending` (dual presentation: separator vs grayscale action row)
 *   - `agent-switch` (expandable handoff context divider; AWB red line: never displays "Pi")
 *   - `cmd` (all-grayscale `$ Shell` output card)
 *   - `review` (read-only code review status + stale/failureCode i18n + Markdown findings)
 *   - `mcp-app` (delegates to `McpAppCard`)
 */
import { Scroll, Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { compositeHexOver, withHexAlpha } from "../../theme/elevation";
import { FONT, FONT_CODE, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { beatriceTooltip } from "../ui";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { McpAppCard } from "./McpAppCard";
import { SystemContextCard } from "./SystemContextCard";
import {
  REVIEW_FAILURE_I18N_KEY,
  fmtCompactTokens,
  formatCompactionDuration,
  formatShellDuration,
  formatTaskDuration,
  hasInterruptionContext,
  isEnglishSourceHandoff,
  isStaleReviewFailureCode,
  readAutoResumeInfo,
  readReviewFailureCode,
  reviewFailureCodeFromLegacyError,
  summarizeInterruption,
  type AutoResumeCardInfo,
  type HelpCommandItem,
  type McpAppCardData,
  type SystemCardType,
} from "./chatCardsModel";

export interface SystemCardProps {
  cardType: SystemCardType;
  data?: Record<string, unknown>;
  sessionId?: string;
  autoResumeInFlight?: boolean;
  onOpenSession?: (sessionId: string) => void;
  testID?: string;
}

function useCardTheme() {
  const tokens = () => activeTheme().tokens;
  const cardBg = () => themeColor("msg-user-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-user-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-user-text", tokens().textPrimary);
  const labelColor = () => themeColor("msg-tool-text", tokens().textSecondary);
  const toolBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const toolBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const toolChevron = () => themeColor("msg-tool-card-chevron", tokens().textTertiary);
  const codeBlockBg = () => themeColor("msg-code-block-bg", tokens().surface);
  const codeBlockBorder = () => themeColor("msg-code-block-border", tokens().borderSubtle);
  const statusAccent = () => themeColor("status-bar-accent", tokens().accentBg);
  const codeChipBg = () => compositeHexOver(cardBg(), withHexAlpha(statusAccent(), 0.15));
  const bgHalf = () =>
    compositeHexOver(themeColor("background", tokens().surface), withHexAlpha(toolBg(), 0.5));
  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);
  const errorFg = () => themeColor("error-fg", tokens().destructive);
  const rowHover = () => themeColor("msg-code-inline-bg", tokens().surfaceHover);

  return {
    tokens,
    cardBg,
    cardBorder,
    cardText,
    labelColor,
    toolBg,
    toolBorder,
    toolChevron,
    codeBlockBg,
    codeBlockBorder,
    statusAccent,
    codeChipBg,
    bgHalf,
    textSecondary,
    errorFg,
    rowHover,
  };
}

function formatLongDuration(parts: { days: number; hours: number; minutes: number }): string {
  return parts.days > 0
    ? trVars("solo.work.durationDaysHoursMinutes", parts)
    : trVars("solo.work.durationHoursMinutes", { hours: parts.hours, minutes: parts.minutes });
}

function InfoCardShell(props: { testID?: string; children: JSX.Element }) {
  const ct = useCardTheme();
  return (
    <View
      testID={props.testID}
      style={{
        width: "100%",
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: ct.cardBorder(),
        backgroundColor: ct.cardBg(),
        paddingHorizontal: SPACE["5"],
        paddingVertical: SPACE["4"],
      }}
    >
      {props.children}
    </View>
  );
}

function SeparatorPill(props: {
  icon: IconName;
  label: string;
  stats?: string;
  tooltip?: string;
  testID?: string;
}) {
  const ct = useCardTheme();
  return (
    <View
      testID={props.testID}
      tooltip={props.tooltip ? beatriceTooltip(props.tooltip) : undefined}
      style={{
        width: "100%",
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["3"],
        paddingVertical: SPACE["2"],
      }}
    >
      <View style={{ flex: 1, height: 1, backgroundColor: ct.toolBorder() }} />
      <View
        style={{
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1.5"],
          borderRadius: RADIUS.full,
          borderWidth: 1,
          borderColor: ct.toolBorder(),
          backgroundColor: ct.bgHalf(),
          paddingHorizontal: SPACE["2.5"],
          paddingVertical: SPACE["1"],
        }}
      >
        <Icon name={props.icon} size={12} color={ct.textSecondary()} />
        <Text style={{ fontSize: FONT["11"], color: ct.textSecondary() }}>{props.label}</Text>
        <If when={Boolean(props.stats)}>
          <Text style={{ fontSize: FONT["11"], color: ct.textSecondary(), opacity: 0.5 }}>·</Text>
          <Text style={{ fontSize: FONT["11"], color: ct.textSecondary() }}>{props.stats!}</Text>
        </If>
      </View>
      <View style={{ flex: 1, height: 1, backgroundColor: ct.toolBorder() }} />
    </View>
  );
}

function HelpCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const ct = useCardTheme();
  const commands = () =>
    Array.isArray(props.data?.commands) ? (props.data!.commands as HelpCommandItem[]) : [];
  const desktopCmds = () => commands().filter((c) => c.source === "desktop");
  const builtinCmds = () => commands().filter((c) => c.source === "agent-builtin");
  const projectCmds = () => commands().filter((c) => c.source === "user" || c.source === "skill");

  const renderRows = (items: HelpCommandItem[]) => (
    <View style={{ gap: SPACE["0.5"] }}>
      <Each of={items} key={(c) => `${c.source}:${c.name}`}>
        {(cmd) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: SPACE["3"],
              paddingVertical: SPACE["0.5"],
            }}
          >
            <View
              style={{
                flexShrink: 0,
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: RADIUS.sm,
                backgroundColor: ct.codeChipBg(),
              }}
            >
              <Text style={{ fontFamily: FONT_CODE, fontSize: FONT["13"], color: ct.statusAccent() }}>
                {`/${cmd().name}`}
              </Text>
            </View>
            <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.sm, color: ct.labelColor(), textAlign: "right" }}>
              {cmd().description ?? ""}
            </Text>
          </View>
        )}
      </Each>
    </View>
  );

  return (
    <InfoCardShell testID={props.testID ?? "solo-system-card-help"}>
      <View style={{ gap: SPACE["2"] }}>
        <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
          {tr("chat.systemCard.help.title")}
        </Text>
        <If when={desktopCmds().length > 0}>{renderRows(desktopCmds())}</If>
        <If when={builtinCmds().length > 0}>
          <View style={{ marginTop: desktopCmds().length > 0 ? SPACE["2"] : 0, gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
              {tr("chat.systemCard.help.builtin")}
            </Text>
            {renderRows(builtinCmds())}
          </View>
        </If>
        <If when={projectCmds().length > 0}>
          <View
            style={{
              marginTop: desktopCmds().length > 0 || builtinCmds().length > 0 ? SPACE["2"] : 0,
              gap: SPACE["1.5"],
            }}
          >
            <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
              {tr("chat.systemCard.help.project")}
            </Text>
            {renderRows(projectCmds())}
          </View>
        </If>
        <If when={commands().length === 0}>
          <Text style={{ fontSize: FONT.sm, color: ct.labelColor() }}>
            {tr("chat.systemCard.help.empty")}
          </Text>
        </If>
      </View>
    </InfoCardShell>
  );
}

function CostCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const ct = useCardTheme();
  const tokenUsage = () =>
    typeof props.data?.tokenUsage === "number" && Number.isFinite(props.data.tokenUsage)
      ? props.data.tokenUsage
      : 0;
  return (
    <InfoCardShell testID={props.testID ?? "solo-system-card-cost"}>
      <View style={{ gap: SPACE["2"] }}>
        <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
          {tr("chat.systemCard.cost.title")}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["3"] }}>
          <Text style={{ fontSize: FONT.sm, color: ct.labelColor() }}>
            {tr("chat.systemCard.cost.tokensUsed")}
          </Text>
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: ct.cardText() }}>
            {fmtCompactTokens(tokenUsage())}
          </Text>
        </View>
      </View>
    </InfoCardShell>
  );
}

function PwdCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const ct = useCardTheme();
  const workingDir = () =>
    typeof props.data?.workingDir === "string" && props.data.workingDir.trim()
      ? props.data.workingDir
      : tr("chat.systemCard.pwd.notSet");
  return (
    <InfoCardShell testID={props.testID ?? "solo-system-card-pwd"}>
      <View style={{ gap: SPACE["2"], alignItems: "flex-start" }}>
        <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
          {tr("chat.systemCard.pwd.title")}
        </Text>
        <View
          style={{
            paddingHorizontal: SPACE["1.5"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.sm,
            backgroundColor: ct.codeChipBg(),
          }}
        >
          <Text style={{ fontFamily: FONT_CODE, fontSize: FONT.sm, color: ct.statusAccent() }}>
            {workingDir()}
          </Text>
        </View>
      </View>
    </InfoCardShell>
  );
}

function StatusCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const ct = useCardTheme();
  const rows = () => [
    {
      label: tr("chat.systemCard.status.agent"),
      value: props.data?.isRunning
        ? tr("chat.systemCard.status.running")
        : tr("chat.systemCard.status.idle"),
    },
    { label: tr("chat.systemCard.status.model"), value: String(props.data?.model ?? "") },
    { label: tr("chat.systemCard.status.effort"), value: String(props.data?.effort ?? "") },
    {
      label: tr("chat.systemCard.status.permissionMode"),
      value: String(props.data?.permissionMode ?? ""),
    },
    {
      label: tr("chat.systemCard.pwd.title"),
      value:
        typeof props.data?.workingDir === "string" && props.data.workingDir.trim()
          ? props.data.workingDir
          : tr("chat.systemCard.pwd.notSet"),
    },
  ];
  return (
    <InfoCardShell testID={props.testID ?? "solo-system-card-status"}>
      <View style={{ gap: SPACE["2"] }}>
        <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
          {tr("chat.systemCard.status.title")}
        </Text>
        <View style={{ gap: SPACE["0.5"] }}>
          <Each of={rows()} key={(r) => r.label}>
            {(row) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: SPACE["3"],
                  paddingVertical: SPACE["0.5"],
                }}
              >
                <Text style={{ fontSize: FONT.sm, color: ct.labelColor() }}>{row().label}</Text>
                <Text
                  style={{
                    flexShrink: 1,
                    minWidth: 0,
                    fontSize: FONT.sm,
                    fontWeight: WEIGHT.medium,
                    color: ct.cardText(),
                    textAlign: "right",
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {row().value}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </View>
    </InfoCardShell>
  );
}

function AutoResumeActionRow(props: {
  state: "live" | "recorded";
  info: AutoResumeCardInfo;
  inFlight?: boolean;
  testID?: string;
}) {
  const ct = useCardTheme();
  const expanded = signal(false);
  const hasProgress = () =>
    props.info.attempt !== undefined && props.info.maxAttempts !== undefined;
  const live = () =>
    props.state === "live" || (props.inFlight === true && props.info.outcome === undefined);
  const outcome = () => (live() ? undefined : props.info.outcome);
  const label = () => {
    if (live()) {
      return hasProgress()
        ? trVars("chat.systemCard.autoResumePending.labelWithProgress", {
            attempt: props.info.attempt!,
            total: props.info.maxAttempts!,
          })
        : tr("chat.systemCard.autoResumePending.label");
    }
    if (outcome() === "succeeded") return tr("chat.systemCard.autoResume.label");
    if (outcome() === "failed") return tr("chat.systemCard.autoResume.labelFailed");
    return tr("chat.systemCard.autoResume.labelNeutral");
  };
  const summary = () => summarizeInterruption(props.info.error);
  const canExpand = () =>
    Boolean(props.info.error) || hasProgress() || props.info.sessionTotal !== undefined;
  const iconName = (): IconName => {
    if (live()) return "loader-circle";
    if (outcome() === "succeeded") return "check";
    if (outcome() === "failed") return "x";
    return "refresh-cw";
  };

  return (
    <View testID={props.testID ?? "solo-system-card-auto-resume"}>
      <Button
        disabled={!canExpand()}
        onPress={() => {
          if (canExpand()) expanded.set(!expanded());
        }}
        hoverStyle={canExpand() ? { backgroundColor: ct.rowHover() } : undefined}
        style={{
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["1.5"],
          borderRadius: RADIUS.lg,
          paddingHorizontal: SPACE["2"],
          paddingVertical: 3,
        }}
      >
        <View style={{ width: 16, height: 18, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon name={iconName()} size={13} color={ct.toolChevron()} />
        </View>
        <Text style={{ fontSize: FONT.sm, color: ct.toolChevron(), flexShrink: 0 }}>{label()}</Text>
        <If when={Boolean(summary())}>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT.sm,
              color: ct.toolChevron(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {summary()!}
          </Text>
        </If>
        <View style={{ width: 18, height: 18, alignItems: "center", justifyContent: "center", marginLeft: "auto", flexShrink: 0 }}>
          <If when={canExpand()}>
            <Icon name={expanded() ? "chevron-down" : "chevron-right"} size={13} color={ct.toolChevron()} />
          </If>
        </View>
      </Button>

      <If when={canExpand() && expanded()}>
        <View
          style={{
            marginHorizontal: SPACE["2"],
            marginVertical: SPACE["1"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: ct.cardBorder(),
            backgroundColor: ct.cardBg(),
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["2"],
            gap: SPACE["2"],
          }}
        >
          <If when={Boolean(props.info.error)}>
            <View style={{ gap: SPACE["0.5"] }}>
              <Text style={{ fontSize: FONT.xs, color: ct.textSecondary() }}>
                {tr("chat.systemCard.autoResume.detail.reason")}
              </Text>
              <Text style={{ fontFamily: FONT_CODE, fontSize: FONT.xs, color: ct.toolChevron() }}>
                {props.info.error!}
              </Text>
            </View>
          </If>
          <If when={hasProgress() || props.info.sessionTotal !== undefined}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["4"] }}>
              <If when={hasProgress()}>
                <Text style={{ fontSize: FONT.xs, color: ct.toolChevron() }}>
                  {trVars("chat.systemCard.autoResume.detail.attempt", {
                    attempt: props.info.attempt!,
                    total: props.info.maxAttempts!,
                  })}
                </Text>
              </If>
              <If when={props.info.sessionTotal !== undefined}>
                <Text style={{ fontSize: FONT.xs, color: ct.toolChevron() }}>
                  {trVars("chat.systemCard.autoResume.detail.sessionTotal", {
                    count: props.info.sessionTotal!,
                  })}
                </Text>
              </If>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}

function AgentSwitchCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const ct = useCardTheme();
  const expanded = signal(false);
  // AWB red line: Pi engine is excluded; map only Codex vs Claude Code.
  const engineLabel = (kind: unknown): string => (kind === "codex" ? "Codex" : "Claude Code");
  const fromLabel = () => engineLabel(props.data?.fromAgentKind);
  const toLabel = () => engineLabel(props.data?.toAgentKind);
  const toModel = () => (typeof props.data?.toModel === "string" ? props.data.toModel : "");
  const handoff = () => (typeof props.data?.handoff === "string" ? props.data.handoff : "");
  const modelOnly = () => props.data?.modelOnly === true;
  const label = () =>
    modelOnly()
      ? `${typeof props.data?.fromModel === "string" ? props.data.fromModel : ""} → ${toModel()}`
      : trVars("chat.systemCard.agentSwitch.label", { from: fromLabel(), to: toLabel() });

  return (
    <View testID={props.testID ?? "solo-system-card-agent-switch"} style={{ width: "100%", paddingVertical: SPACE["2"] }}>
      <View style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: SPACE["3"] }}>
        <View style={{ flex: 1, height: 1, backgroundColor: ct.toolBorder() }} />
        <Button
          disabled={!handoff()}
          tooltip={handoff() ? beatriceTooltip(tr("chat.systemCard.agentSwitch.toggleHint")) : undefined}
          onPress={() => {
            if (handoff()) expanded.set(!expanded());
          }}
          hoverStyle={handoff() ? { backgroundColor: ct.toolBg() } : undefined}
          style={{
            flexShrink: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: ct.toolBorder(),
            backgroundColor: ct.bgHalf(),
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1"],
          }}
        >
          <Icon name="arrow-left-right" size={12} color={ct.textSecondary()} />
          <Text
            style={{
              flexShrink: 1,
              minWidth: 0,
              fontSize: FONT["11"],
              color: ct.textSecondary(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {label()}
          </Text>
          <If when={Boolean(toModel()) && !modelOnly()}>
            <Text style={{ fontSize: FONT["11"], color: ct.textSecondary(), opacity: 0.5 }}>·</Text>
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                fontFamily: FONT_CODE,
                fontSize: FONT["11"],
                color: ct.textSecondary(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {toModel()}
            </Text>
          </If>
          <If when={Boolean(props.data?.resumed)}>
            <Text style={{ fontSize: FONT["11"], color: ct.textSecondary(), opacity: 0.5 }}>·</Text>
            <Text style={{ fontSize: FONT["11"], color: ct.textSecondary() }}>
              {tr("chat.systemCard.agentSwitch.resumedBadge")}
            </Text>
          </If>
          <If when={Boolean(handoff())}>
            <Icon name={expanded() ? "chevron-down" : "chevron-right"} size={12} color={ct.textSecondary()} />
          </If>
        </Button>
        <View style={{ flex: 1, height: 1, backgroundColor: ct.toolBorder() }} />
      </View>

      <If when={expanded() && Boolean(handoff())}>
        <View
          style={{
            marginTop: SPACE["2"],
            borderRadius: 10,
            borderWidth: 1,
            borderColor: ct.toolBorder(),
            backgroundColor: ct.toolBg(),
            paddingHorizontal: SPACE["4"],
            paddingVertical: SPACE["3"],
            gap: SPACE["1.5"],
          }}
        >
          <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: ct.textSecondary() }}>
            {tr(
              isEnglishSourceHandoff(handoff())
                ? "chat.systemCard.agentSwitch.handoffTitleEnglishSource"
                : "chat.systemCard.agentSwitch.handoffTitle",
            )}
          </Text>
          <Scroll style={{ maxHeight: 256 }}>
            <Text style={{ fontFamily: FONT_CODE, fontSize: FONT.xs, lineHeight: 19, color: ct.labelColor() }}>
              {handoff()}
            </Text>
          </Scroll>
        </View>
      </If>
    </View>
  );
}

function CmdCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const ct = useCardTheme();
  const cmdLine = () => (typeof props.data?.cmdLine === "string" ? props.data.cmdLine : "");
  const cwd = () => (typeof props.data?.cwd === "string" ? props.data.cwd : "");
  const exitCode = () => (typeof props.data?.exitCode === "number" ? props.data.exitCode : -1);
  const stdout = () => (typeof props.data?.stdout === "string" ? props.data.stdout : "");
  const stderr = () => (typeof props.data?.stderr === "string" ? props.data.stderr : "");
  const elapsedMs = () => (typeof props.data?.elapsedMs === "number" ? props.data.elapsedMs : 0);
  const timedOut = () => Boolean(props.data?.timedOut);
  const spawnError = () =>
    typeof props.data?.spawnError === "string" ? props.data.spawnError : undefined;

  const statusText = () => (timedOut() ? "timeout" : spawnError() ? "spawn err" : `exit ${exitCode()}`);

  const renderOutputBlock = (label: string, text: string) => (
    <View style={{ marginTop: SPACE["3"], gap: SPACE["1"] }}>
      <Text style={{ fontSize: FONT.xs, color: ct.labelColor() }}>{label}</Text>
      <Scroll
        style={{
          maxHeight: 320,
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: ct.codeBlockBorder(),
          backgroundColor: ct.codeBlockBg(),
          paddingHorizontal: SPACE["3"],
          paddingVertical: SPACE["2.5"],
        }}
      >
        <Text style={{ fontFamily: FONT_CODE, fontSize: FONT.xs, lineHeight: 19, color: ct.cardText() }}>
          {text}
        </Text>
      </Scroll>
    </View>
  );

  return (
    <InfoCardShell testID={props.testID ?? "solo-system-card-cmd"}>
      <View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: ct.cardText() }}>
            $ Shell
          </Text>
          <View
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: 1,
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: ct.toolBorder(),
              backgroundColor: ct.toolBg(),
            }}
          >
            <Text style={{ fontFamily: FONT_CODE, fontSize: FONT["11"], color: ct.labelColor() }}>
              {statusText()}
            </Text>
          </View>
          <Text style={{ fontSize: FONT.xs, color: ct.labelColor(), marginLeft: "auto" }}>
            {formatShellDuration(elapsedMs(), formatLongDuration)}
          </Text>
        </View>

        <View
          style={{
            marginTop: SPACE["2"],
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: ct.codeBlockBorder(),
            backgroundColor: ct.codeBlockBg(),
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
          }}
        >
          <Text style={{ fontFamily: FONT_CODE, fontSize: FONT["13"], color: ct.cardText() }}>
            {cmdLine() || "<empty>"}
          </Text>
        </View>

        <If when={Boolean(cwd())}>
          <Text
            style={{
              marginTop: SPACE["1"],
              fontSize: FONT.xs,
              color: ct.labelColor(),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {`cwd: ${cwd()}`}
          </Text>
        </If>

        <If when={Boolean(spawnError())}>{renderOutputBlock("spawn error", spawnError()!)}</If>
        <If when={Boolean(stdout())}>{renderOutputBlock("stdout", stdout())}</If>
        <If when={Boolean(stderr())}>{renderOutputBlock("stderr", stderr())}</If>
        <If when={!stdout() && !stderr() && !spawnError()}>
          <Text style={{ marginTop: SPACE["2"], fontSize: FONT.xs, fontStyle: "italic", color: ct.labelColor() }}>
            (no output)
          </Text>
        </If>
      </View>
    </InfoCardShell>
  );
}

function ReviewCard(props: {
  data?: Record<string, unknown>;
  onOpenSession?: (sessionId: string) => void;
  testID?: string;
}) {
  const ct = useCardTheme();
  const reviewerSessionId = () =>
    typeof props.data?.reviewerSessionId === "string" ? props.data.reviewerSessionId : "";
  const result = () => (typeof props.data?.result === "string" ? props.data.result : "");
  const error = () => (typeof props.data?.error === "string" ? props.data.error : "");
  const failureCode = () =>
    readReviewFailureCode(props.data?.failureCode) ?? reviewFailureCodeFromLegacyError(error());
  const status = (): "running" | "completed" | "stale" | "failed" => {
    if (
      props.data?.status === "failed" &&
      reviewerSessionId() &&
      isStaleReviewFailureCode(failureCode())
    ) {
      return "stale";
    }
    if (props.data?.status === "completed" || props.data?.status === "failed") {
      return props.data.status;
    }
    if (props.data?.status === "stale") return "stale";
    return "running";
  };
  const failureMessage = () => {
    const code = failureCode();
    if (code) return tr(REVIEW_FAILURE_I18N_KEY[code]);
    return error() || tr("chat.systemCard.review.noResult");
  };
  const iconName = (): IconName => {
    if (status() === "running") return "loader-circle";
    if (status() === "completed") return "check";
    if (status() === "stale") return "refresh-cw";
    return "x";
  };

  return (
    <View
      testID={props.testID ?? "solo-system-card-review"}
      style={{
        marginVertical: SPACE["2"],
        width: "100%",
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: ct.tokens().borderDefault,
        backgroundColor: themeColor("surface-chip", ct.tokens().surfaceCard),
        paddingHorizontal: SPACE["3.5"],
        paddingVertical: SPACE["3"],
        gap: SPACE["2"],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
        <Icon
          name={iconName()}
          size={15}
          color={status() === "failed" ? ct.errorFg() : ct.textSecondary()}
        />
        <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.sm, fontWeight: WEIGHT.medium, color: ct.cardText() }}>
          {tr(`chat.systemCard.review.${status()}`)}
        </Text>
        <If when={Boolean(reviewerSessionId() && props.onOpenSession)}>
          <Button
            onPress={() => props.onOpenSession?.(reviewerSessionId())}
            hoverStyle={{ backgroundColor: ct.rowHover() }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1"],
              borderRadius: RADIUS.sm,
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["0.5"],
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: ct.textSecondary() }}>
              {tr("chat.systemCard.review.openTask")}
            </Text>
            <Icon name="arrow-right" size={12} color={ct.textSecondary()} />
          </Button>
        </If>
      </View>

      <If when={status() === "running"}>
        <Text style={{ paddingLeft: 23, fontSize: FONT.xs, color: ct.textSecondary() }}>
          {tr("chat.systemCard.review.readOnlyHint")}
        </Text>
      </If>

      <If when={status() === "stale" || status() === "failed"}>
        <Text
          style={{
            paddingLeft: 23,
            fontSize: FONT.xs,
            color: status() === "stale" ? ct.textSecondary() : ct.errorFg(),
          }}
        >
          {failureMessage()}
        </Text>
      </If>

      <If when={Boolean(result()) && status() !== "running"}>
        <View style={{ borderTopWidth: 1, borderColor: ct.tokens().borderDefault, paddingTop: SPACE["3"], gap: SPACE["2"] }}>
          <If when={status() === "failed"}>
            <Text style={{ fontSize: FONT.xs, color: ct.textSecondary() }}>
              {tr("chat.systemCard.review.unverifiedResult")}
            </Text>
          </If>
          <MarkdownRenderer content={result()} />
        </View>
      </If>
    </View>
  );
}

export function SystemCard(props: SystemCardProps) {
  switch (props.cardType) {
    case "help":
      return <HelpCard data={props.data} testID={props.testID} />;
    case "cost":
      return <CostCard data={props.data} testID={props.testID} />;
    case "context":
      return <SystemContextCard data={props.data} testID={props.testID} />;
    case "pwd":
      return <PwdCard data={props.data} testID={props.testID} />;
    case "status":
      return <StatusCard data={props.data} testID={props.testID} />;
    case "compact": {
      const trigger = props.data?.trigger === "manual" ? "manual" : "auto";
      const pre = typeof props.data?.preTokens === "number" ? props.data.preTokens : 0;
      const post = typeof props.data?.postTokens === "number" ? props.data.postTokens : 0;
      const dur = typeof props.data?.durationMs === "number" ? props.data.durationMs : 0;
      const saved = pre > post ? pre - post : 0;
      const stats: string[] = [];
      if (saved > 0) {
        stats.push(trVars("chat.systemCard.compact.savedTokens", { tokens: fmtCompactTokens(saved) }));
      }
      if (dur > 0) {
        stats.push(formatCompactionDuration(dur, formatLongDuration));
      }
      return (
        <SeparatorPill
          testID={props.testID ?? "solo-system-card-compact"}
          icon="layers"
          label={tr(
            trigger === "manual"
              ? "chat.systemCard.compact.manual"
              : "chat.systemCard.compact.auto",
          )}
          stats={stats.length > 0 ? stats.join(" · ") : undefined}
        />
      );
    }
    case "goal-complete": {
      const turns = typeof props.data?.turnsUsed === "number" ? props.data.turnsUsed : 0;
      const elapsedMs = typeof props.data?.elapsedMs === "number" ? props.data.elapsedMs : 0;
      const reason = typeof props.data?.reason === "string" ? props.data.reason : undefined;
      return (
        <SeparatorPill
          testID={props.testID ?? "solo-system-card-goal-complete"}
          icon="target"
          label={trVars("goal.complete.record", {
            turns,
            duration:
              formatTaskDuration(elapsedMs, { minimumSeconds: 0, formatLong: formatLongDuration }) ?? "0s",
          })}
          tooltip={reason}
        />
      );
    }
    case "goal-resumed":
      return (
        <SeparatorPill
          testID={props.testID ?? "solo-system-card-goal-resumed"}
          icon="target"
          label={tr(
            props.data?.kind === "capacity-resumed"
              ? "goal.capacityRetryNotice"
              : "goal.usageResumeNotice",
          )}
        />
      );
    case "auto-resume": {
      const info = readAutoResumeInfo(props.data);
      if (hasInterruptionContext(info)) {
        return (
          <AutoResumeActionRow
            testID={props.testID}
            state="recorded"
            info={info}
            inFlight={props.autoResumeInFlight === true}
          />
        );
      }
      return (
        <SeparatorPill
          testID={props.testID ?? "solo-system-card-auto-resume"}
          icon="refresh-cw"
          label={tr(
            props.data?.kind === "awb-quota"
              ? "chat.systemCard.autoResumeSeparator.awbQuotaLabel"
              : "chat.systemCard.autoResumeSeparator.label",
          )}
        />
      );
    }
    case "auto-resume-pending":
      return (
        <AutoResumeActionRow
          testID={props.testID ?? "solo-system-card-auto-resume-pending"}
          state="live"
          info={readAutoResumeInfo(props.data)}
        />
      );
    case "agent-switch":
      if (
        props.data?.modelOnly !== true &&
        props.data?.fromAgentKind === props.data?.toAgentKind
      ) {
        return null;
      }
      return <AgentSwitchCard data={props.data} testID={props.testID} />;
    case "cmd":
      return <CmdCard data={props.data} testID={props.testID} />;
    case "review":
      return (
        <ReviewCard
          data={props.data}
          onOpenSession={props.onOpenSession}
          testID={props.testID}
        />
      );
    case "mcp-app": {
      const app: McpAppCardData = {
        sessionId: props.sessionId ?? "",
        clientId: String(props.data?.clientId ?? "mcp-app"),
        title: String(props.data?.title ?? ""),
        customMcpName:
          typeof props.data?.customMcpName === "string" ? props.data.customMcpName : undefined,
        fallbackText:
          typeof props.data?.fallbackText === "string" ? props.data.fallbackText : undefined,
        htmlUrl: typeof props.data?.htmlUrl === "string" ? props.data.htmlUrl : undefined,
        prefersBorder:
          typeof props.data?.prefersBorder === "boolean" ? props.data.prefersBorder : true,
      };
      return <McpAppCard app={app} testID={props.testID} />;
    }
    default:
      return null;
  }
}
