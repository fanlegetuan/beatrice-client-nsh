import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { QuoteChip } from "../../components/chat/QuoteChip";
import {
  hasExplicitQuoteMarkers,
  parseChatQuoteSegments,
} from "../../components/chat/chatQuotesModel";
import { tr } from "../../i18n";
import {
  activeSession,
  activeWorkspace,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { subagentModel, updateSubagentModelAction } from "../../state/m3Store";
import {
  clearSideChat,
  refreshBackgroundTaskOutputAction,
  refreshWorkflowProgressAction,
  sendSideChatQuestion,
  sideChatBusy,
  sideChatByWorkspace,
  sideChatDraft,
  spawnDemoBackgroundTask,
  stopBackgroundTask,
  stopSubagentRunAction,
  subagentRuns,
  toggleSubagentRunExpanded,
  visibleBackgroundTasks,
} from "../../state/rightSidebarExtrasStore";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { SubagentDetailView } from "./subagents/SubagentDetailView";
import { SubagentToolCard } from "./subagents/SubagentToolCard";
import { WorkflowProgressTree } from "./tasks/WorkflowProgressTree";
import { buildWorkflowTreeFromBackgroundTask } from "./tasks/workflowProgressModel";

const SUBAGENT_MODELS = ["claude-sonnet-4-6", "claude-haiku-4-5", "gpt-5.4"] as const;

/** Right Sidebar Subagents tab showing Claude/Codex subagent runs, SubagentDetailView, SubagentToolCard, stop action, and default model picker. */
export function SubagentsTab() {
  const tokens = () => activeTheme().tokens;
  const selectedRunId = signal<string | null>(null);
  const selectedRun = () => {
    const id = selectedRunId();
    if (!id) return null;
    return subagentRuns().find((r) => r.id === id) ?? null;
  };

  return (
    <View testID="right-sidebar-subagents" style={{ flex: 1, minHeight: 0, gap: 10 }}>
      <If
        when={selectedRunId() !== null}
        else={
          <View style={{ flex: 1, minHeight: 0, gap: 10 }}>
            <View
              style={{
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                gap: 6,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
                {tr("settings.subagentModelLabel")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={SUBAGENT_MODELS} key={(m) => m}>
                  {(modelId) => {
                    const active = () => subagentModel() === modelId();
                    return (
                      <Button
                        testID={`rsb-subagent-model-${modelId()}`}
                        onPress={() => {
                          void updateSubagentModelAction(
                            connectionMode(),
                            credentials(),
                            modelId(),
                            refreshCurrentCredentials,
                          );
                        }}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 4,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: active() ? tokens().accentBg : tokens().borderSubtle,
                          backgroundColor: active() ? tokens().accentSoft : tokens().surfaceElevated,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: active() ? "600" : "400", color: tokens().textPrimary }}>
                          {modelId()}
                        </Text>
                      </Button>
                    );
                  }}
                </Each>
              </View>
            </View>

            <Scroll style={{ flex: 1, minHeight: 0 }}>
              <View style={{ gap: 8 }}>
                <If when={subagentRuns().length === 0}>
                  <Text style={{ fontSize: 13, color: tokens().textTertiary }}>
                    {tr("rsb.subagents.empty")}
                  </Text>
                </If>
                <Each of={subagentRuns()} key={(r) => r.id}>
                  {(run) => {
                    const statusColor = () =>
                      run().status === "running"
                        ? tokens().info
                        : run().status === "failed"
                          ? tokens().destructive
                          : tokens().success;
                    return (
                      <View
                        testID={`rsb-subagent-${run().id}`}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                          backgroundColor: tokens().surfaceCard,
                          gap: 6,
                        }}
                      >
                        <Button
                          testID={`rsb-subagent-toggle-${run().id}`}
                          onPress={() => toggleSubagentRunExpanded(run().id)}
                          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}
                        >
                          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Icon name="bot" size={13} color={tokens().accentBg} />
                            <Text
                              style={{
                                flex: 1,
                                minWidth: 0,
                                fontSize: 13,
                                fontWeight: "600",
                                color: tokens().textPrimary,
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {run().name}
                            </Text>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                            <Text style={{ fontSize: 11, fontWeight: "600", color: statusColor() }}>
                              {run().status}
                            </Text>
                            <Icon
                              name={run().expanded ? "chevron-down" : "chevron-right"}
                              size={12}
                              color={tokens().textTertiary}
                            />
                          </View>
                        </Button>
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                          {`${run().engine} · ${run().model} · ${run().startedAt}`}
                        </Text>
                        <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{run().summary}</Text>
                        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["1.5"] }}>
                          <Button
                            testID={`rsb-subagent-detail-${run().id}`}
                            onPress={() => selectedRunId.set(run().id)}
                            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                            style={{
                              paddingHorizontal: SPACE["2"],
                              paddingVertical: 2,
                              borderRadius: RADIUS.md,
                              borderWidth: 1,
                              borderColor: themeColor("border-default", tokens().borderSubtle),
                              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                            }}
                          >
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                              {tr("rightSidebar.subagents.openDetail")}
                            </Text>
                          </Button>
                          <If when={run().status === "running"}>
                            <Button
                              testID={`rsb-subagent-stop-${run().id}`}
                              onPress={() => {
                                void stopSubagentRunAction(activeSession()?.id, run().id);
                              }}
                              style={{
                                paddingHorizontal: 8,
                                paddingVertical: 2,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: tokens().destructive,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().destructive }}>
                                {tr("solo.stop")}
                              </Text>
                            </Button>
                          </If>
                        </View>
                        <If when={Boolean(run().expanded)}>
                          <View style={{ gap: SPACE["2"] }}>
                            <If when={Boolean(run().toolCalls?.length)}>
                              <View style={{ gap: SPACE["1.5"] }}>
                                <Each of={run().toolCalls ?? []} key={(tc) => tc.id}>
                                  {(tc) => (
                                    <SubagentToolCard
                                      testID={`rsb-subagent-tool-${tc().id}`}
                                      summary={tc().summary}
                                      toolName={tc().toolName}
                                      inputJson={tc().inputJson}
                                      result={tc().result}
                                      isError={Boolean(tc().isError)}
                                      done={tc().done}
                                    />
                                  )}
                                </Each>
                              </View>
                            </If>
                            <View
                              style={{
                                padding: 8,
                                borderRadius: 6,
                                backgroundColor: tokens().surfaceElevated,
                                borderWidth: 1,
                                borderColor: tokens().borderSubtle,
                              }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{run().output}</Text>
                            </View>
                          </View>
                        </If>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Scroll>
          </View>
        }
      >
        <SubagentDetailView
          run={selectedRun()}
          onBack={() => selectedRunId.set(null)}
          onStop={(run) => {
            void stopSubagentRunAction(activeSession()?.id, run.id);
          }}
        />
      </If>
    </View>
  );
}

/** Right Sidebar Background Tasks tab — strictly excludes `kind === "agent"` rows per AWB-隐藏清单.md. */
export function BackgroundTasksTab() {
  const tokens = () => activeTheme().tokens;
  const tasks = () => visibleBackgroundTasks();

  return (
    <View testID="right-sidebar-tasks" style={{ flex: 1, minHeight: 0, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
          {`${tr("rsb.tasks.heading")} (${tasks().length})`}
        </Text>
        <If when={connectionMode() === "demo"}>
          <Button
            testID="rsb-tasks-run-demo-btn"
            onPress={() => {
              spawnDemoBackgroundTask();
            }}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: tokens().accentBg,
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
            }}
          >
            <Icon name="play" size={11} color={tokens().accentFg} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("rsb.tasks.runDemo")}
            </Text>
          </Button>
        </If>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ gap: 8 }}>
          <If when={tasks().length === 0}>
            <Text style={{ fontSize: 13, color: tokens().textTertiary }}>{tr("rsb.tasks.empty")}</Text>
          </If>
          <Each of={tasks()} key={(t) => t.id}>
            {(task) => {
              const badgeColor = () =>
                task().status === "running"
                  ? tokens().info
                  : task().status === "stopped"
                    ? tokens().warning
                    : tokens().success;
              const workflowTreeModel = () => buildWorkflowTreeFromBackgroundTask(task());
              return (
                <View
                  testID={`rsb-task-card-${task().id}`}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Icon
                        name={task().kind === "workflow" ? "layers" : "terminal"}
                        size={13}
                        color={tokens().textSecondary}
                      />
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 13,
                          fontWeight: "600",
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {task().title}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11, fontWeight: "600", color: badgeColor() }}>
                      {task().status}
                    </Text>
                  </View>

                  <If when={Boolean(task().command)}>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {`${task().kind} · ${task().command} · ${task().startedAt}`}
                    </Text>
                  </If>

                  <If when={Boolean(task().output)}>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {task().output}
                    </Text>
                  </If>

                  <If when={Boolean(workflowTreeModel())}>
                    <View
                      style={{
                        padding: SPACE["2"],
                        borderRadius: RADIUS.lg,
                        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderSubtle),
                      }}
                    >
                      <WorkflowProgressTree
                        testID={`rsb-task-workflow-tree-${task().id}`}
                        model={workflowTreeModel()!}
                      />
                    </View>
                  </If>

                  <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
                    <Button
                      testID={`rsb-task-tail-${task().id}`}
                      onPress={() => {
                        void refreshBackgroundTaskOutputAction(task(), {
                          mode: connectionMode(),
                          creds: credentials(),
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 3,
                        borderRadius: 6,
                        backgroundColor: tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                        {tr("rsb.tasks.refreshTail")}
                      </Text>
                    </Button>
                    <If when={task().kind === "workflow"}>
                      <Button
                        testID={`rsb-task-wf-${task().id}`}
                        onPress={() => {
                          void refreshWorkflowProgressAction(task(), {
                            mode: connectionMode(),
                            creds: credentials(),
                            serverSessionId: activeSession()?.serverSessionId,
                            refreshToken: refreshCurrentCredentials,
                          });
                        }}
                        style={{
                          paddingHorizontal: 7,
                          paddingVertical: 3,
                          borderRadius: 6,
                          backgroundColor: tokens().surfaceElevated,
                        }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                          {tr("rsb.tasks.workflowProgress")}
                        </Text>
                      </Button>
                    </If>
                    <If when={task().status === "running"}>
                      <Button
                        testID={`rsb-task-stop-${task().id}`}
                        onPress={() => stopBackgroundTask(task().id, activeSession()?.id)}
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: tokens().destructive,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Icon name="square" size={10} color={tokens().destructive} />
                        <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().destructive }}>
                          {tr("solo.stop")}
                        </Text>
                      </Button>
                    </If>
                  </View>
                </View>
              );
            }}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}

/** Right Sidebar Side Chat tab calling `model_oneshot` RPC (isolated from the main conversation thread). */
export function SideChatTab() {
  const tokens = () => activeTheme().tokens;
  const inputHeight = signal(32);
  const composing = signal(false);
  const wsKey = () => activeWorkspace()?.rootUri ?? "awb://default";
  const entries = () => sideChatByWorkspace()[wsKey()] ?? [];

  async function handleSend(): Promise<void> {
    const text = sideChatDraft().trim();
    if (!text) return;
    sideChatDraft.set("");
    inputHeight.set(32);
    await sendSideChatQuestion(wsKey(), text, {
      mode: connectionMode(),
      creds: credentials(),
      engine: activeSession()?.engine ?? "claude-code",
      model: activeSession()?.model,
      refreshToken: refreshCurrentCredentials,
    });
  }

  return (
    <View testID="right-sidebar-sidechat" style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: tokens().textSecondary,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {`${tr("rightSidebar.tabs.kinds.sideChat")} · ${activeWorkspace()?.name ?? "default"}`}
          </Text>
        </View>
        <If when={entries().length > 0}>
          <Button
            testID="sidechat-clear-btn"
            onPress={() => clearSideChat(wsKey())}
            style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
          >
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("rsb.sidechat.clear")}</Text>
          </Button>
        </If>
      </View>

      <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-end" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Input
            testID="sidechat-input"
            value={sideChatDraft()}
            multiline
            submitBehavior="submit"
            placeholder={tr("rsb.sidechat.placeholder")}
            onChange={({ value }) => sideChatDraft.set(value)}
            onCompositionChange={({ composing: active }) => composing.set(active)}
            onContentSizeChange={({ size }) => {
              const next = Math.max(32, Math.min(110, Math.ceil(size.height) + 12));
              if (next !== inputHeight()) inputHeight.set(next);
            }}
            onSubmit={() => {
              if (!composing()) void handleSend();
            }}
            style={{
              height: inputHeight(),
              paddingHorizontal: 9,
              paddingVertical: 6,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 13,
              lineHeight: 19,
              color: tokens().textPrimary,
              placeholderColor: tokens().textTertiary,
              caretColor: tokens().accentBg,
            }}
          />
        </View>
        <Button
          testID="sidechat-send-btn"
          disabled={sideChatBusy()}
          onPress={() => {
            void handleSend();
          }}
          style={{
            height: 30,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: tokens().accentBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
            {tr("solo.send")}
          </Text>
        </Button>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <View style={{ gap: 8 }}>
          <If when={entries().length === 0}>
            <View
              style={{
                padding: 12,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {tr("rsb.sidechat.emptyTitle")}
              </Text>
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {tr("rsb.sidechat.emptyDesc")}
              </Text>
            </View>
          </If>
          <Each of={entries()} key={(m) => m.id}>
            {(msg) => {
              const hasQuotes = () => hasExplicitQuoteMarkers(msg().content);
              const segments = () => (hasQuotes() ? parseChatQuoteSegments(msg().content) : []);
              return (
                <View
                  testID={`sidechat-msg-${msg().role}`}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: msg().role === "user" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: msg().role === "user" ? tokens().accentSoft : tokens().surfaceCard,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                      {msg().role === "user" ? tr("rsb.sidechat.you") : tr("app.title")}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{msg().createdAt}</Text>
                  </View>
                  <If
                    when={hasQuotes()}
                    else={<Text style={{ fontSize: 13, color: tokens().textPrimary }}>{msg().content}</Text>}
                  >
                    <View style={{ gap: 6, minWidth: 0 }}>
                      <Each
                        of={segments().map((segment, index) => ({ segment, index }))}
                        key={(entry) => `${entry.index}-${entry.segment.kind}`}
                      >
                        {(entry) => {
                          const quoteOf = () => {
                            const s = entry().segment;
                            return s.kind === "quote" ? s.quote : { text: "" };
                          };
                          const textOf = () => {
                            const s = entry().segment;
                            return s.kind === "text" ? s.text : "";
                          };
                          return (
                            <If
                              when={entry().segment.kind === "quote"}
                              else={<Text style={{ fontSize: 13, color: tokens().textPrimary }}>{textOf()}</Text>}
                            >
                              <View style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
                                <QuoteChip testID="sidechat-quote-chip" quote={quoteOf()} />
                              </View>
                            </If>
                          );
                        }}
                      </Each>
                    </View>
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
