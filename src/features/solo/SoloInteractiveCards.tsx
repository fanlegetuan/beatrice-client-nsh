import { Scroll, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { PinnedPlanPanel } from "../../components/new-chat/PinnedPlanPanel";
import { PlanActionCard } from "../../components/new-chat/PlanActionCard";
import { PlanViewerCard } from "../../components/new-chat/PlanViewerCard";
import { tr } from "../../i18n";
import {
  activeMessages,
  activeSession,
  approvePendingPlanAction,
  cancelPendingPlanAction,
  commitRewindAction,
  isStreaming,
  revisePendingPlanAction,
  skipPendingAskWizard,
  submitPendingAskWizard,
} from "../../state/appStore";
import {
  askAnswerKey,
  dismissSessionTodoPill,
  dismissedTodoSignatureBySession,
  encodeAskAnswer,
  pendingAskBySession,
  pendingPlanBySession,
  planFeedbackEditing,
  rewindPreviewModal,
  setPlanViewerMode,
  setSessionTodoExpanded,
  todosBySession,
  updatePendingAsk,
  updatePendingPlan,
  visibleAskOptions,
} from "../../state/soloInteractionStore";
import { SPACE } from "../../theme/scale";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";

/** Multi-step AskUserQuestion wizard matching Beatrice AskUserQuestionPrompt.tsx. */
export function AskUserQuestionWizardCard() {
  const tokens = () => activeTheme().tokens;
  const sessionId = () => activeSession()?.id ?? "";
  const state = () => (sessionId() ? pendingAskBySession()[sessionId()] : undefined);

  const currentQuestion = () => {
    const st = state();
    if (!st) return null;
    return st.questions[st.currentIndex] ?? st.questions[0] ?? null;
  };

  function getSelectedLabels(key: string, multi?: boolean): string[] {
    const st = state();
    const raw = st?.answers[key] ?? "";
    if (!raw) return [];
    if (multi && raw.startsWith("[")) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(String);
      } catch {
        // fallback below
      }
    }
    return [raw];
  }

  function handleSelectOption(label: string): void {
    const st = state();
    const q = currentQuestion();
    if (!st || !q) return;
    const key = askAnswerKey(q);
    const custom = st.customDrafts[key] ?? "";
    if (q.multiSelect) {
      const existing = getSelectedLabels(key, true).filter((item) => item !== custom);
      const next = existing.includes(label)
        ? existing.filter((item) => item !== label)
        : [...existing, label];
      updatePendingAsk(st.sessionId, (prev) => ({
        ...prev,
        answers: { ...prev.answers, [key]: encodeAskAnswer(next, custom, true) },
      }));
    } else {
      updatePendingAsk(st.sessionId, (prev) => ({
        ...prev,
        customDrafts: { ...prev.customDrafts, [key]: "" },
        answers: { ...prev.answers, [key]: encodeAskAnswer([label], "", false) },
      }));
    }
  }

  function handleCustomChange(value: string): void {
    const st = state();
    const q = currentQuestion();
    if (!st || !q) return;
    const key = askAnswerKey(q);
    const prevCustom = st.customDrafts[key] ?? "";
    const existing = q.multiSelect
      ? getSelectedLabels(key, true).filter((item) => item !== prevCustom)
      : [];
    updatePendingAsk(st.sessionId, (prev) => ({
      ...prev,
      customDrafts: { ...prev.customDrafts, [key]: value },
      answers: { ...prev.answers, [key]: encodeAskAnswer(existing, value, q.multiSelect) },
    }));
  }

  return (
    <If when={state()}>
      {(st) => (
        <View
          testID="solo-ask-wizard-card"
          style={{
            width: "100%",
            maxWidth: 860,
            alignSelf: "center",
            padding: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: tokens().accentBg,
            backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "f2"),
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
              <Icon name="help-circle" size={14} color={tokens().accentBg} />
              <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("solo.ask.title")}
              </Text>
              <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                {`${st().currentIndex + 1} / ${st().questions.length}`}
              </Text>
              <If when={Boolean(currentQuestion()?.header)}>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    borderRadius: 6,
                    backgroundColor: tokens().accentSoft,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                    {currentQuestion()?.header}
                  </Text>
                </View>
              </If>
            </View>
            <Button
              testID="solo-ask-toggle-minimize"
              onPress={() =>
                updatePendingAsk(st().sessionId, (prev) => ({
                  ...prev,
                  viewerState: prev.viewerState === "expanded" ? "minimized" : "expanded",
                }))
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {st().viewerState === "expanded" ? tr("solo.plan.minimize") : tr("solo.plan.expand")}
              </Text>
            </Button>
          </View>

          <If when={st().viewerState === "expanded" && currentQuestion()}>
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                {currentQuestion()!.question}
              </Text>
              <If when={Boolean(currentQuestion()!.isSecret)}>
                <Text style={{ fontSize: 12, color: tokens().warning }}>
                  {tr("solo.ask.secretNotice")}
                </Text>
              </If>

              <View style={{ gap: 6 }}>
                <Each of={visibleAskOptions(currentQuestion()!.options)} key={(o) => o.label}>
                  {(opt, idx) => {
                    const key = () => askAnswerKey(currentQuestion()!);
                    const selected = () =>
                      getSelectedLabels(key(), currentQuestion()!.multiSelect).includes(opt().label);
                    return (
                      <Button
                        testID={`solo-ask-opt-${idx()}`}
                        onPress={() => handleSelectOption(opt().label)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 8,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: selected() ? tokens().accentBg : tokens().borderSubtle,
                          backgroundColor: selected() ? tokens().accentSoft : tokens().surfaceElevated,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: currentQuestion()!.multiSelect ? 4 : 9,
                            borderWidth: 1,
                            borderColor: selected() ? tokens().accentBg : tokens().borderDefault,
                            backgroundColor: selected() ? tokens().accentBg : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: "700",
                              color: selected() ? tokens().accentFg : tokens().textSecondary,
                            }}
                          >
                            {selected() ? "✓" : String(idx() + 1)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                            {opt().label}
                          </Text>
                          <If when={Boolean(opt().description)}>
                            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                              {opt().description}
                            </Text>
                          </If>
                        </View>
                      </Button>
                    );
                  }}
                </Each>
              </View>

              <If when={!currentQuestion()!.isSecret}>
                <Input
                  testID="solo-ask-custom-input"
                  value={st().customDrafts[askAnswerKey(currentQuestion()!)] ?? ""}
                  placeholder={tr("solo.ask.customPlaceholder")}
                  onChange={({ value }) => handleCustomChange(value)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 13,
                    color: tokens().textPrimary,
                  }}
                />
              </If>

              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <If when={st().currentIndex > 0}>
                    <Button
                      testID="solo-ask-prev-btn"
                      onPress={() =>
                        updatePendingAsk(st().sessionId, (prev) => ({
                          ...prev,
                          currentIndex: Math.max(0, prev.currentIndex - 1),
                        }))
                      }
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: tokens().borderDefault,
                      }}
                    >
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("solo.ask.prev")}</Text>
                    </Button>
                  </If>
                  <Button
                    testID="solo-ask-skip-btn"
                    onPress={() => {
                      void skipPendingAskWizard(st().sessionId);
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("solo.ask.skip")}</Text>
                  </Button>
                </View>

                <If
                  when={st().currentIndex < st().questions.length - 1}
                  else={
                    <Button
                      testID="solo-ask-submit-btn"
                      onPress={() => {
                        void submitPendingAskWizard(st().sessionId);
                      }}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 6,
                        borderRadius: 8,
                        backgroundColor: tokens().accentBg,
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("solo.ask.submit")}
                      </Text>
                    </Button>
                  }
                >
                  <Button
                    testID="solo-ask-next-btn"
                    onPress={() =>
                      updatePendingAsk(st().sessionId, (prev) => ({
                        ...prev,
                        currentIndex: Math.min(prev.questions.length - 1, prev.currentIndex + 1),
                      }))
                    }
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                      {tr("solo.ask.next")}
                    </Text>
                  </Button>
                </If>
              </View>
            </View>
          </If>
        </View>
      )}
    </If>
  );
}

/** 4-state Plan Viewer & Plan Action Card (upstream PlanViewerCard + PlanActionCard). */
export function PlanViewerAndActionCard() {
  const sessionId = () => activeSession()?.id ?? "";
  const state = () => (sessionId() ? pendingPlanBySession()[sessionId()] : undefined);

  return (
    <If when={state()}>
      {(st) => (
        <View style={{ width: "100%", gap: SPACE["2"] }}>
          <PlanViewerCard
            plan={() => st().editedPlan}
            viewerState={() => st().viewerState}
            lastExpandedState={() => st().lastExpandedState}
            onStateChange={(next) => setPlanViewerMode(st().sessionId, next)}
            onPlanContentChange={(nextContent) =>
              updatePendingPlan(st().sessionId, (prev) => ({ ...prev, editedPlan: nextContent }))
            }
            onCancel={() => {
              planFeedbackEditing.set(false);
              void cancelPendingPlanAction(st().sessionId);
            }}
          />
          <PlanActionCard
            requestId={() => st().requestId}
            feedbackDraft={() => st().feedbackDraft}
            onFeedbackDraftChange={(next) =>
              updatePendingPlan(st().sessionId, (prev) => ({ ...prev, feedbackDraft: next }))
            }
            editing={planFeedbackEditing}
            onEditingChange={(editing) => planFeedbackEditing.set(editing)}
            onRespond={(_reqId, approved, feedback) => {
              planFeedbackEditing.set(false);
              if (approved) {
                void approvePendingPlanAction(st().sessionId);
                return;
              }
              if (feedback) {
                updatePendingPlan(st().sessionId, (prev) => ({ ...prev, feedbackDraft: feedback }));
                void revisePendingPlanAction(st().sessionId);
              }
            }}
          />
        </View>
      )}
    </If>
  );
}

/** Floating Todo Progress Pill (upstream PinnedPlanPanel wrapping TodoListCard) above Composer. */
export function StickyTodoProgressBar() {
  const sessionId = () => activeSession()?.id ?? "";
  const todoState = () => (sessionId() ? todosBySession()[sessionId()] : undefined);
  const dismissedSig = () => (sessionId() ? dismissedTodoSignatureBySession()[sessionId()] : undefined);
  // Upstream CCAgentSessionView.tsx:4754: hide PinnedPlanPanel while an interaction card takes
  // over the composer bottom (keep visible for Demo sess-demo-plan fixture which showcases both).
  const panelVisible = () => {
    const sid = sessionId();
    if (!sid) return false;
    if (pendingAskBySession()[sid]) return false;
    const plan = pendingPlanBySession()[sid];
    if (plan && !plan.isDemo) return false;
    return true;
  };

  return (
    <PinnedPlanPanel
      sessionId={sessionId}
      todoState={todoState}
      messages={activeMessages}
      animated={isStreaming}
      streaming={isStreaming}
      visible={panelVisible}
      pinned={() => Boolean(todoState()?.expanded)}
      onPinnedChange={(next) => setSessionTodoExpanded(sessionId(), next)}
      dismissedSignature={dismissedSig}
      onDismiss={(sig) => dismissSessionTodoPill(sessionId(), sig)}
      testID="solo-sticky-todo-bar"
      toggleTestID="solo-sticky-todo-toggle"
      listTestID="solo-sticky-todo-list"
    />
  );
}

/** Modal previewing files changed before committing a Solo conversation/workspace rewind. */
export function RewindPreviewModal() {
  const tokens = () => activeTheme().tokens;
  const modal = () => rewindPreviewModal();

  return (
    <If when={modal()?.open}>
      <View
        testID="solo-rewind-modal"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.48)",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          zIndex: 60,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 480,
            padding: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceElevated,
            gap: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="rotate-ccw" size={15} color={tokens().warning} />
              <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("solo.rewind.title")}
              </Text>
            </View>
            <Button
              testID="solo-rewind-close"
              onPress={() => rewindPreviewModal.set(null)}
              style={{ padding: 4 }}
            >
              <Icon name="x" size={14} color={tokens().textSecondary} />
            </Button>
          </View>

          <If when={modal()!.status === "loading"}>
            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{tr("solo.rewind.loading")}</Text>
          </If>

          <If when={modal()!.status === "default"}>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                {`${modal()!.files.length} ${tr("solo.rewind.filesAffected")} (+${modal()!.insertions} / -${modal()!.deletions})`}
              </Text>
              <Scroll style={{ maxHeight: 140 }}>
                <View style={{ gap: 4 }}>
                  <Each of={modal()!.files} key={(f) => f}>
                    {(filePath) => (
                      <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{`• ${filePath()}`}</Text>
                    )}
                  </Each>
                </View>
              </Scroll>
              <Button
                testID="solo-rewind-toggle-files"
                onPress={() => {
                  const cur = rewindPreviewModal();
                  if (cur) rewindPreviewModal.set({ ...cur, allowFileRestore: !cur.allowFileRestore });
                }}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}
              >
                <Icon
                  name={modal()!.allowFileRestore ? "check-square" : "square"}
                  size={13}
                  color={tokens().accentBg}
                />
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                  {tr("solo.rewind.restoreFilesToggle")}
                </Text>
              </Button>
            </View>
          </If>

          <If when={modal()!.status === "empty"}>
            <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
              {tr("solo.rewind.conversationOnly")}
            </Text>
          </If>

          <If when={modal()!.status === "error"}>
            <Text style={{ fontSize: 13, color: tokens().destructive }}>
              {modal()!.error || tr("solo.rewind.conversationOnly")}
            </Text>
          </If>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button
              testID="solo-rewind-cancel-btn"
              onPress={() => rewindPreviewModal.set(null)}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
              }}
            >
              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>{tr("dialog.cancel")}</Text>
            </Button>
            <Button
              testID="solo-rewind-confirm-btn"
              onPress={() => {
                void commitRewindAction();
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: tokens().warning,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: "#ffffff" }}>
                {tr("solo.rewind.confirm")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}
