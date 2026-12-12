import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeSession,
  isStreaming,
  resumeQueuedDrain,
  steerQueuedMessageAction,
} from "../../state/appStore";
import {
  followUpBehavior,
  moveQueuedMessage,
  queueEditingIdBySession,
  queuePausedBySession,
  queueSteerUncertainBySession,
  queuedMessagesBySession,
  removeQueuedMessage,
  setFollowUpBehavior,
  setQueuePaused,
  updateQueuedMessageText,
} from "../../state/soloInteractionStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";

/** FIFO pending follow-up queue & Queue/Steer toggle mounted above Solo Composer. */
export function PendingQueueBar() {
  const tokens = () => activeTheme().tokens;
  const sessionId = () => activeSession()?.id ?? "";
  const items = () => (sessionId() ? queuedMessagesBySession()[sessionId()] ?? [] : []);
  const paused = () => Boolean(sessionId() && queuePausedBySession()[sessionId()]);
  const uncertain = () => Boolean(sessionId() && queueSteerUncertainBySession()[sessionId()]);
  const editingId = () => (sessionId() ? queueEditingIdBySession()[sessionId()] ?? null : null);
  const editDraft = signal("");
  const showAll = signal(false);

  const visibleItems = () => {
    const all = items();
    if (all.length <= 4 || showAll()) return all;
    return all.slice(0, 3);
  };

  return (
    <If when={items().length > 0 || isStreaming()}>
      <View
        testID="solo-pending-queue-bar"
        style={{
          width: "100%",
          maxWidth: 860,
          alignSelf: "center",
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: paused() ? tokens().warning : tokens().borderSubtle,
          backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb"),
          gap: 6,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icon name="list-ordered" size={12} color={tokens().accentBg} />
            <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textPrimary }}>
              {items().length > 0
                ? `${tr("solo.queue.title")} (${items().length})`
                : tr("solo.queue.followUpMode")}
            </Text>
            <If when={paused()}>
              <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().warning }}>
                {uncertain() ? tr("solo.queue.uncertainPaused") : tr("solo.queue.paused")}
              </Text>
            </If>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Button
              testID="solo-followup-mode-queue"
              onPress={() => setFollowUpBehavior("queue")}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor:
                  followUpBehavior() === "queue" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: followUpBehavior() === "queue" ? "700" : "500",
                  color: followUpBehavior() === "queue" ? tokens().accentBg : tokens().textSecondary,
                }}
              >
                {tr("solo.queue.modeQueue")}
              </Text>
            </Button>
            <Button
              testID="solo-followup-mode-steer"
              onPress={() => setFollowUpBehavior("steer")}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 5,
                backgroundColor:
                  followUpBehavior() === "steer" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: followUpBehavior() === "steer" ? "700" : "500",
                  color: followUpBehavior() === "steer" ? tokens().accentBg : tokens().textSecondary,
                }}
              >
                {tr("solo.queue.modeSteer")}
              </Text>
            </Button>

            <If when={items().length > 0}>
              <Button
                testID="solo-queue-pause-resume"
                onPress={() => {
                  if (paused()) resumeQueuedDrain(sessionId());
                  else setQueuePaused(sessionId(), true);
                }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 5,
                  backgroundColor: paused() ? tokens().accentBg : tokens().surfaceElevated,
                }}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "600",
                    color: paused() ? tokens().accentFg : tokens().textSecondary,
                  }}
                >
                  {paused() ? tr("solo.queue.resume") : tr("solo.queue.pause")}
                </Text>
              </Button>
            </If>
          </View>
        </View>

        <If when={items().length > 0}>
          <View style={{ gap: 4 }}>
            <Each of={visibleItems()} key={(it) => it.id}>
              {(item, idx) => (
                <View
                  testID={`solo-queue-item-${idx()}`}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    borderRadius: 7,
                    backgroundColor: tokens().surfaceElevated,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>
                    {`#${idx() + 1}`}
                  </Text>
                  <If
                    when={editingId() === item().id}
                    else={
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
                        {item().text}
                      </Text>
                    }
                  >
                    <View style={{ flex: 1, flexDirection: "row", gap: 4, alignItems: "center" }}>
                      <View style={{ flex: 1 }}>
                        <Input
                          testID={`solo-queue-edit-input-${idx()}`}
                          value={editDraft()}
                          onChange={({ value }) => editDraft.set(value)}
                          onSubmit={() => updateQueuedMessageText(sessionId(), item().id, editDraft())}
                          style={{
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 5,
                            borderWidth: 1,
                            borderColor: tokens().accentBg,
                            backgroundColor: tokens().chatInputBg,
                            fontSize: 11,
                            color: tokens().textPrimary,
                          }}
                        />
                      </View>
                      <Button
                        testID={`solo-queue-edit-save-${idx()}`}
                        onPress={() => updateQueuedMessageText(sessionId(), item().id, editDraft())}
                        style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, backgroundColor: tokens().accentBg }}
                      >
                        <Icon name="check" size={11} color={tokens().accentFg} />
                      </Button>
                    </View>
                  </If>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                    <Button
                      testID={`solo-queue-steer-${idx()}`}
                      onPress={() => {
                        void steerQueuedMessageAction(sessionId(), item().id);
                      }}
                      style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: "600", color: tokens().accentBg }}>
                        {tr("solo.queue.steerNow")}
                      </Text>
                    </Button>
                    <Button
                      testID={`solo-queue-up-${idx()}`}
                      onPress={() => moveQueuedMessage(sessionId(), item().id, -1)}
                      style={{ padding: 2 }}
                    >
                      <Icon name="chevron-up" size={11} color={tokens().textSecondary} />
                    </Button>
                    <Button
                      testID={`solo-queue-down-${idx()}`}
                      onPress={() => moveQueuedMessage(sessionId(), item().id, 1)}
                      style={{ padding: 2 }}
                    >
                      <Icon name="chevron-down" size={11} color={tokens().textSecondary} />
                    </Button>
                    <Button
                      testID={`solo-queue-edit-${idx()}`}
                      onPress={() => {
                        editDraft.set(item().text);
                        queueEditingIdBySession.set({
                          ...queueEditingIdBySession(),
                          [sessionId()]: item().id,
                        });
                      }}
                      style={{ padding: 2 }}
                    >
                      <Icon name="pencil" size={11} color={tokens().textSecondary} />
                    </Button>
                    <Button
                      testID={`solo-queue-del-${idx()}`}
                      onPress={() => removeQueuedMessage(sessionId(), item().id)}
                      style={{ padding: 2 }}
                    >
                      <Icon name="x" size={11} color={tokens().destructive} />
                    </Button>
                  </View>
                </View>
              )}
            </Each>

            <If when={items().length >= 5}>
              <Button
                testID="solo-queue-toggle-all"
                onPress={() => showAll.set(!showAll())}
                style={{ alignSelf: "flex-start", paddingHorizontal: 6, paddingVertical: 2 }}
              >
                <Text style={{ fontSize: 10, color: tokens().accentBg }}>
                  {showAll()
                    ? tr("solo.queue.showLess")
                    : `${tr("solo.queue.showMore")} (+${items().length - 3})`}
                </Text>
              </Button>
            </If>
          </View>
        </If>
      </View>
    </If>
  );
}
