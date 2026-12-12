import { Scroll, Text, View, signal } from "nsh";
import { Button, Input, Select, type SelectItem } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeWorkspace,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  runAutomationInSolo,
  workspaces,
} from "../../state/appStore";
import { createAutomationAction, persistSoloAutomations, soloAutomations } from "../../state/m3Store";
import {
  runScheduleInHost,
  schedulerHostRunning,
  schedulerPreRunHooks,
  schedulerRuns,
  setSchedulePreRunHook,
  toggleSchedulerHostLoop,
} from "../../state/schedulerHostStore";
import { activeTheme } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";

const ENGINE_OPTS: SelectItem[] = [
  { value: "claude-code", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

const lastTriggeredMinuteBySchedule = new Map<string, string>();

function matchesCronField(field: string, value: number): boolean {
  const clean = field.trim();
  if (clean === "*") return true;
  for (const part of clean.split(",")) {
    if (part.startsWith("*/")) {
      const step = Number(part.slice(2));
      if (Number.isFinite(step) && step > 0 && value % step === 0) return true;
    } else if (part.includes("-")) {
      const [lo, hi] = part.split("-").map(Number);
      if (Number.isFinite(lo) && Number.isFinite(hi) && value >= lo && value <= hi) return true;
    } else if (Number(part) === value) {
      return true;
    }
  }
  return false;
}

function isCronDueNow(cron: string, now: Date): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  return (
    matchesCronField(parts[0], now.getMinutes()) &&
    matchesCronField(parts[1], now.getHours()) &&
    matchesCronField(parts[2], now.getDate()) &&
    matchesCronField(parts[3], now.getMonth() + 1) &&
    matchesCronField(parts[4], now.getDay())
  );
}

/** Dedicated Solo Automations & Persistent Scheduler Host view (obeys AWB-隐藏清单 & SSH script/pre-run gate). */
export function AutomationsView() {
  const tokens = () => activeTheme().tokens;
  const formName = signal("");
  const formWsUri = signal(activeWorkspace()?.rootUri ?? "awb://beatrice-client-nsh");
  const formEngine = signal<AgentEngine>("claude-code");
  const formMode = signal<"agent" | "script">("agent");
  const formCron = signal("0 9 * * *");
  const formPrompt = signal("");
  const formPreHook = signal("");
  const formError = signal<string | null>(null);

  const wsOptions = (): SelectItem[] =>
    workspaces().map((w) => ({ value: w.rootUri, title: `${w.name} (${w.kind})` }));

  const inputStyle = () => ({
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 12,
    color: tokens().textPrimary,
    placeholderColor: tokens().textTertiary,
    caretColor: tokens().accentBg,
  });

  function handleCreate(): void {
    formError.set(null);
    const createdName = formName().trim();
    const preHook = formPreHook().trim();
    if (preHook && formWsUri().startsWith("ssh://")) {
      formError.set("pre-run hook is not supported for SSH projects yet");
      return;
    }
    const res = createAutomationAction({
      name: createdName,
      workspaceUri: formWsUri(),
      engine: formEngine(),
      mode: formMode(),
      cron: formCron(),
      prompt: formPrompt(),
    });
    if (!res.ok) {
      formError.set(res.error);
      return;
    }
    const created = soloAutomations()[0];
    if (created && preHook) {
      setSchedulePreRunHook(created.id, preHook);
    }
    formName.set("");
    formPrompt.set("");
    formPreHook.set("");
    showToast({ title: tr("toast.automationCreated"), description: createdName, tone: "success" });
  }

  async function handleConfirmDeleteAutomation(id: string, name: string): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("dialog.removeAutomationTitle"),
      description: name,
      destructive: true,
    });
    if (!ok) return;
    soloAutomations.update((list) => list.filter((a) => a.id !== id));
    persistSoloAutomations();
    showToast({ title: tr("toast.automationRemoved"), description: name, tone: "info" });
  }

  async function handleRunInHost(item: ReturnType<typeof soloAutomations>[number]): Promise<void> {
    const record = await runScheduleInHost(item, {
      mode: connectionMode(),
      creds: credentials(),
      refreshToken: refreshCurrentCredentials,
      enqueueAgentPrompt: () => {
        void runAutomationInSolo(item);
      },
    });
    showToast({
      title: `${item.name} — ${record.status}`,
      description: record.output.slice(0, 80),
      tone: record.status === "failed" ? "error" : "success",
    });
  }

  function handleSchedulerTick(): void {
    const now = new Date();
    const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
    for (const item of soloAutomations()) {
      if (!item.enabled) continue;
      if (lastTriggeredMinuteBySchedule.get(item.id) === minuteKey) continue;
      if (isCronDueNow(item.cron, now)) {
        lastTriggeredMinuteBySchedule.set(item.id, minuteKey);
        void handleRunInHost(item);
      }
    }
  }

  return (
    <Scroll testID="solo-automations-view" style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: 28, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: 900, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 22, fontWeight: "600", color: tokens().textPrimary }}>
              {tr("solo.nav.automations")}
            </Text>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("auto.subtitle")}
            </Text>
          </View>
          <Button
            testID="auto-scheduler-host-toggle"
            onPress={() => {
              const on = toggleSchedulerHostLoop(handleSchedulerTick);
              showToast({
                title: on ? tr("auto.hostStarted") : tr("auto.hostStopped"),
                tone: "info",
              });
            }}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: schedulerHostRunning() ? tokens().success : tokens().borderDefault,
              backgroundColor: schedulerHostRunning() ? tokens().accentSoft : tokens().surfaceCard,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <Icon name="cpu" size={13} color={schedulerHostRunning() ? tokens().success : tokens().textSecondary} />
            <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
              {schedulerHostRunning() ? tr("auto.hostActive") : tr("auto.hostStart")}
            </Text>
          </Button>
        </View>

        <View
          style={{
            padding: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            backgroundColor: tokens().surfaceCard,
            gap: 10,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
            {tr("auto.createTitle")}
          </Text>

          <If when={formError()}>
            {(err) => (
              <View
                testID="auto-form-error"
                style={{
                  padding: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().destructive,
                  backgroundColor: tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>
              </View>
            )}
          </If>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <Input
                testID="auto-new-name"
                value={formName()}
                placeholder={tr("auto.namePlaceholder")}
                onChange={({ value }) => formName.set(value)}
                style={inputStyle()}
              />
            </View>

            <Select
              testID="auto-new-ws"
              items={wsOptions()}
              value={formWsUri()}
              onChange={({ value }) => {
                if (value) formWsUri.set(value);
              }}
              offset={4}
              popupStyle={{
                backgroundColor: tokens().surfaceElevated,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
                borderRadius: 8,
                padding: 4,
              }}
              itemStyle={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, fontSize: 12, color: tokens().textPrimary }}
              trigger={
                <View
                  style={{
                    height: 32,
                    paddingHorizontal: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderDefault,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{formWsUri()}</Text>
                  <Icon name="chevron-down" size={12} color={tokens().textTertiary} />
                </View>
              }
            />

            <Select
              testID="auto-new-engine"
              items={ENGINE_OPTS}
              value={formEngine()}
              onChange={({ value }) => {
                if (value === "claude-code" || value === "codex") formEngine.set(value);
              }}
              offset={4}
              popupStyle={{
                backgroundColor: tokens().surfaceElevated,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
                borderRadius: 8,
                padding: 4,
              }}
              itemStyle={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, fontSize: 12, color: tokens().textPrimary }}
              trigger={
                <View
                  style={{
                    height: 32,
                    paddingHorizontal: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderDefault,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                    {formEngine() === "codex" ? "Codex" : "Claude Code"}
                  </Text>
                  <Icon name="chevron-down" size={12} color={tokens().textTertiary} />
                </View>
              }
            />

            <View style={{ width: 120 }}>
              <Input
                testID="auto-new-cron"
                value={formCron()}
                placeholder="0 9 * * *"
                onChange={({ value }) => formCron.set(value)}
                style={inputStyle()}
              />
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Button
              testID="auto-new-mode-agent"
              onPress={() => formMode.set("agent")}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: formMode() === "agent" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: formMode() === "agent" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>智能体模式 (Agent)</Text>
            </Button>
            <Button
              testID="auto-new-mode-script"
              onPress={() => formMode.set("script")}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 5,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: formMode() === "script" ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor: formMode() === "script" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>脚本模式 (Script)</Text>
            </Button>
            <View style={{ flex: 1, minWidth: 220 }}>
              <Input
                testID="auto-new-prehook"
                value={formPreHook()}
                placeholder={tr("auto.preHookPlaceholder")}
                onChange={({ value }) => formPreHook.set(value)}
                style={inputStyle()}
              />
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="auto-new-prompt"
                multiline
                value={formPrompt()}
                placeholder={tr("auto.promptPlaceholder")}
                onChange={({ value }) => formPrompt.set(value)}
                style={{ ...inputStyle(), minHeight: 48 }}
              />
            </View>
            <Button
              testID="auto-new-submit"
              onPress={handleCreate}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 9,
                borderRadius: 8,
                backgroundColor: tokens().accentBg,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                {tr("auto.createSubmit")}
              </Text>
            </Button>
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <Each of={soloAutomations()} key={(a) => a.id}>
            {(item) => (
              <View
                testID={`auto-card-${item().id}`}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Icon name="timer" size={14} color={tokens().accentBg} />
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {item().name}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {`${item().cron}  |  ${item().workspaceUri}  |  ${item().engine}  |  ${item().mode}`}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {item().prompt}
                  </Text>
                  <If when={Boolean(schedulerPreRunHooks()[item().id])}>
                    <Text style={{ fontSize: 10, color: tokens().info }}>
                      {`Pre-run hook: ${schedulerPreRunHooks()[item().id]}`}
                    </Text>
                  </If>
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <AppSwitch
                    testID={`auto-switch-${item().id}`}
                    checked={item().enabled}
                    accessibilityLabel={item().name}
                    onChange={(checked) => {
                      soloAutomations.update((list) =>
                        list.map((a) => (a.id === item().id ? { ...a, enabled: checked } : a)),
                      );
                      persistSoloAutomations();
                    }}
                  />
                  <Button
                    testID={`auto-run-${item().id}`}
                    onPress={() => {
                      void handleRunInHost(item());
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    <Icon name="play" size={12} color={tokens().textPrimary} />
                    <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                      {tr("auto.runNow")}
                    </Text>
                  </Button>
                  <Button
                    testID={`auto-delete-${item().id}`}
                    onPress={() => {
                      void handleConfirmDeleteAutomation(item().id, item().name);
                    }}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 7,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="trash-2" size={13} color={tokens().destructive} />
                  </Button>
                </View>
              </View>
            )}
          </Each>
        </View>

        <If when={schedulerRuns().length > 0}>
          <View
            testID="auto-scheduler-runs-panel"
            style={{
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
              {`${tr("auto.runHistory")} (${schedulerRuns().length})`}
            </Text>
            <View style={{ gap: 6 }}>
              <Each of={schedulerRuns().slice(0, 10)} key={(r) => r.id}>
                {(run) => (
                  <View
                    testID={`auto-run-row-${run().id}`}
                    style={{
                      padding: 8,
                      borderRadius: 8,
                      backgroundColor: tokens().surfaceElevated,
                      gap: 3,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                        {`${run().scheduleName} (${run().mode})`}
                      </Text>
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: "700",
                          color:
                            run().status === "success"
                              ? tokens().success
                              : run().status === "failed" || run().status === "interrupted"
                                ? tokens().destructive
                                : tokens().warning,
                        }}
                      >
                        {run().status.toUpperCase()}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{run().output}</Text>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>
      </View>
    </Scroll>
  );
}
