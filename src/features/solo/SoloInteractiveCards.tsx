import { Scroll, Text, View, signal } from "nsh";
import { Button, Editor, Input, TextView } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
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
  encodeAskAnswer,
  extractPlanOutline,
  pendingAskBySession,
  pendingPlanBySession,
  rewindPreviewModal,
  setPlanViewerMode,
  shouldShowStickyTodoBar,
  todosBySession,
  toggleSessionTodoExpanded,
  updatePendingAsk,
  updatePendingPlan,
  visibleAskOptions,
} from "../../state/soloInteractionStore";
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
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("solo.ask.title")}
              </Text>
              <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                {`${st().currentIndex + 1} / ${st().questions.length}`}
              </Text>
              <If when={Boolean(currentQuestion()?.header)}>
                <View
                  style={{
                    paddingHorizontal: 6,
                    paddingVertical: 1,
                    borderRadius: 5,
                    backgroundColor: tokens().accentSoft,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentBg }}>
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
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                {st().viewerState === "expanded" ? tr("solo.plan.minimize") : tr("solo.plan.expand")}
              </Text>
            </Button>
          </View>

          <If when={st().viewerState === "expanded" && currentQuestion()}>
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().textPrimary }}>
                {currentQuestion()!.question}
              </Text>
              <If when={Boolean(currentQuestion()!.isSecret)}>
                <Text style={{ fontSize: 11, color: tokens().warning }}>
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
                              fontSize: 10,
                              fontWeight: "700",
                              color: selected() ? tokens().accentFg : tokens().textSecondary,
                            }}
                          >
                            {selected() ? "✓" : String(idx() + 1)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                            {opt().label}
                          </Text>
                          <If when={Boolean(opt().description)}>
                            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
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
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 12,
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
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor: tokens().borderDefault,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{tr("solo.ask.prev")}</Text>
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
                      borderRadius: 7,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("solo.ask.skip")}</Text>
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
                        borderRadius: 7,
                        backgroundColor: tokens().accentBg,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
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
                      borderRadius: 7,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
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

/** 4-state Plan Viewer & Plan Action Card (expanded with Outline, half, minimized, edit). */
export function PlanViewerAndActionCard() {
  const tokens = () => activeTheme().tokens;
  const sessionId = () => activeSession()?.id ?? "";
  const state = () => (sessionId() ? pendingPlanBySession()[sessionId()] : undefined);
  const showFeedback = signal(false);

  return (
    <If when={state()}>
      {(st) => {
        const headings = () => extractPlanOutline(st().editedPlan);
        return (
          <View
            testID="solo-plan-viewer-card"
            style={{
              width: "100%",
              maxWidth: 860,
              alignSelf: "center",
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: tokens().info,
              backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "f4"),
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="file-text" size={14} color={tokens().info} />
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
                  {tr("solo.plan.title")}
                </Text>
                <If when={Boolean(st().planFilePath)}>
                  <Text style={{ fontSize: 11, color: tokens().textTertiary }}>{st().planFilePath}</Text>
                </If>
              </View>
              <View style={{ flexDirection: "row", gap: 4 }}>
                {(["expanded", "half", "edit", "minimized"] as const).map((mode) => (
                  <Button
                    testID={`solo-plan-mode-${mode}`}
                    onPress={() => setPlanViewerMode(st().sessionId, mode)}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 3,
                      borderRadius: 5,
                      backgroundColor:
                        st().viewerState === mode ? tokens().accentSoft : tokens().surfaceElevated,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: st().viewerState === mode ? "700" : "500",
                        color: st().viewerState === mode ? tokens().accentBg : tokens().textSecondary,
                      }}
                    >
                      {tr(`solo.plan.mode.${mode}`)}
                    </Text>
                  </Button>
                ))}
              </View>
            </View>

            <If when={st().viewerState === "edit"}>
              <View
                style={{
                  height: 210,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderDefault,
                  overflow: "hidden",
                }}
              >
                <Editor
                  testID="solo-plan-editor"
                  value={st().editedPlan}
                  language="markdown"
                  softWrap
                  onChange={({ value }) =>
                    updatePendingPlan(st().sessionId, (prev) => ({ ...prev, editedPlan: value }))
                  }
                  style={{ flex: 1 }}
                />
              </View>
            </If>

            <If when={st().viewerState === "expanded" || st().viewerState === "half"}>
              <View
                style={{
                  flexDirection: "row",
                  gap: 10,
                  maxHeight: st().viewerState === "half" ? 170 : 280,
                }}
              >
                <If when={st().viewerState === "expanded" && headings().length > 0}>
                  <View
                    testID="solo-plan-outline"
                    style={{
                      width: 170,
                      padding: 8,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      backgroundColor: tokens().surfaceElevated,
                      gap: 4,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>
                      {tr("solo.plan.outline")}
                    </Text>
                    <Scroll style={{ flex: 1 }}>
                      <View style={{ gap: 3 }}>
                        <Each of={headings()} key={(h) => `${h.slug}-${h.level}`}>
                          {(h) => (
                            <Text
                              style={{
                                fontSize: 11,
                                paddingLeft: (h().level - 1) * 8,
                                color: h().level === 1 ? tokens().textPrimary : tokens().textSecondary,
                                numberOfLines: 1,
                                textOverflow: "ellipsis",
                              }}
                            >
                              {h().text}
                            </Text>
                          )}
                        </Each>
                      </View>
                    </Scroll>
                  </View>
                </If>
                <Scroll style={{ flex: 1, minHeight: 0 }}>
                  <TextView
                    testID="solo-plan-markdown"
                    markdown={st().editedPlan}
                    options={{ math: true, alerts: true }}
                    selectable
                  />
                </Scroll>
              </View>
            </If>

            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Button
                    testID="solo-plan-approve-btn"
                    onPress={() => {
                      void approvePendingPlanAction(st().sessionId);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 7,
                      backgroundColor: tokens().success,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                      {tr("solo.plan.approve")}
                    </Text>
                  </Button>
                  <Button
                    testID="solo-plan-feedback-toggle"
                    onPress={() => showFeedback.set(!showFeedback())}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 7,
                      borderWidth: 1,
                      borderColor: tokens().borderDefault,
                      backgroundColor: tokens().surfaceElevated,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                      {tr("solo.plan.revise")}
                    </Text>
                  </Button>
                </View>
                <Button
                  testID="solo-plan-cancel-btn"
                  onPress={() => {
                    void cancelPendingPlanAction(st().sessionId);
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: tokens().destructive,
                  }}
                >
                  <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("dialog.cancel")}</Text>
                </Button>
              </View>

              <If when={showFeedback()}>
                <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="solo-plan-feedback-input"
                      value={st().feedbackDraft}
                      placeholder={tr("solo.plan.feedbackPlaceholder")}
                      onChange={({ value }) =>
                        updatePendingPlan(st().sessionId, (prev) => ({ ...prev, feedbackDraft: value }))
                      }
                      onSubmit={() => {
                        showFeedback.set(false);
                        void revisePendingPlanAction(st().sessionId);
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor: tokens().chatInputBorder,
                        backgroundColor: tokens().chatInputBg,
                        fontSize: 12,
                        color: tokens().textPrimary,
                      }}
                    />
                  </View>
                  <Button
                    testID="solo-plan-feedback-send"
                    onPress={() => {
                      showFeedback.set(false);
                      void revisePendingPlanAction(st().sessionId);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 7,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("solo.send")}</Text>
                  </Button>
                </View>
              </If>
            </View>
          </View>
        );
      }}
    </If>
  );
}

/** Sticky Todo Progress Card pill floating above Composer when >= 2 active todo items exist. */
export function StickyTodoProgressBar() {
  const tokens = () => activeTheme().tokens;
  const sessionId = () => activeSession()?.id ?? "";
  const todoState = () => (sessionId() ? todosBySession()[sessionId()] : undefined);
  const visible = () => shouldShowStickyTodoBar(todoState(), isStreaming());

  return (
    <If when={visible() && todoState()}>
      <View
        testID="solo-sticky-todo-bar"
        style={{
          width: "100%",
          maxWidth: 860,
          alignSelf: "center",
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "ec"),
          gap: 6,
        }}
      >
        <Button
          testID="solo-sticky-todo-toggle"
          onPress={() => toggleSessionTodoExpanded(sessionId())}
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
            <Icon
              name={isStreaming() ? "loader" : "check-square"}
              size={13}
              color={tokens().accentBg}
            />
            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textPrimary }}>
              {`${tr("solo.todo.step")} ${todoState()!.items.filter((i) => i.status === "completed").length} / ${todoState()!.items.length}`}
            </Text>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 11,
                color: tokens().textSecondary,
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {todoState()!.items.find((i) => i.status === "in_progress")?.activeForm ??
                todoState()!.items.find((i) => i.status === "in_progress")?.content ??
                todoState()!.items.find((i) => i.status === "pending")?.content ??
                tr("solo.todo.allDone")}
            </Text>
          </View>
          <Icon
            name={todoState()!.expanded ? "chevron-down" : "chevron-up"}
            size={13}
            color={tokens().textTertiary}
          />
        </Button>

        <If when={todoState()!.expanded}>
          <View testID="solo-sticky-todo-list" style={{ gap: 4, paddingTop: 4, borderTopWidth: 1, borderColor: tokens().borderSubtle }}>
            <Each of={todoState()!.items} key={(it) => it.id}>
              {(it) => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon
                    name={
                      it().status === "completed"
                        ? "check-circle-2"
                        : it().status === "in_progress"
                          ? "clock"
                          : "circle"
                    }
                    size={12}
                    color={
                      it().status === "completed"
                        ? tokens().success
                        : it().status === "in_progress"
                          ? tokens().accentBg
                          : tokens().textTertiary
                    }
                  />
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 11,
                      color: it().status === "completed" ? tokens().textTertiary : tokens().textPrimary,
                    }}
                  >
                    {it().content}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </View>
    </If>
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
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("solo.rewind.loading")}</Text>
          </If>

          <If when={modal()!.status === "default"}>
            <View style={{ gap: 6 }}>
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                {`${modal()!.files.length} ${tr("solo.rewind.filesAffected")} (+${modal()!.insertions} / -${modal()!.deletions})`}
              </Text>
              <Scroll style={{ maxHeight: 140 }}>
                <View style={{ gap: 4 }}>
                  <Each of={modal()!.files} key={(f) => f}>
                    {(filePath) => (
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{`• ${filePath()}`}</Text>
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
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                  {tr("solo.rewind.restoreFilesToggle")}
                </Text>
              </Button>
            </View>
          </If>

          <If when={modal()!.status === "empty"}>
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("solo.rewind.conversationOnly")}
            </Text>
          </If>

          <If when={modal()!.status === "error"}>
            <Text style={{ fontSize: 12, color: tokens().destructive }}>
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
                borderRadius: 7,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("dialog.cancel")}</Text>
            </Button>
            <Button
              testID="solo-rewind-confirm-btn"
              onPress={() => {
                void commitRewindAction();
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 7,
                backgroundColor: tokens().warning,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                {tr("solo.rewind.confirm")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}
