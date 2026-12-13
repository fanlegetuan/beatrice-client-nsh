/**
 * TodoListCard & InlinePlanCard — 1:1 port of upstream `components/chat/TodoListCard.tsx`.
 *
 * - `InlinePlanCard`: collapsible in-stream plan card (`rounded-[12px]`, 2px collapsed
 *   progress track `todo-bar-track`, `min-h-[30px]` rows).
 * - `TodoListCard`: centered 28px floating pill `[ProgressRing 16px / CircleCheck 14px] Step N / M`
 *   above the composer with hover-reveal + click-pinned flyout (`bottom-full`, `min-w-[220px]
 *   max-w-[420px]`, `max-h-[280px]` scroll), optional `28x28` dismiss `X`, and Escape close.
 *
 * Deviation: NSH has no CSS keyframe `animate-float-in`/`animate-float-out` or CSS spin on
 * vector `<Icon>`, so flyout open/close renders immediately and `in_progress` renders static
 * `LoaderCircle` (matching upstream reduced-motion/idle clarity without layout jitter).
 */
import { Image, Scroll, Text, View, effect, signal } from "nsh";
import { Button } from "nsh/base";
import type { SoloTodoItem } from "../../agent/types";
import { tr, trVars } from "../../i18n";
import { FONT, FONT_CODE, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { buildProgressRingSvgDataUri, computeTodoProgress } from "./chatCardsModel";

type FlyoutOpenMode = "closed" | "hover" | "pinned";

export interface InlinePlanCardProps {
  todos: readonly SoloTodoItem[];
  animated?: boolean;
  testID?: string;
}

export function InlinePlanCard(props: InlinePlanCardProps) {
  const tokens = () => activeTheme().tokens;
  const expanded = signal(true);
  const stats = () => computeTodoProgress(props.todos);

  const cardBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const cardChevron = () => themeColor("msg-tool-card-chevron", tokens().textTertiary);
  const barTrack = () => themeColor("todo-bar-track", tokens().borderSubtle);

  return (
    <If when={props.todos.length > 0}>
      <View
        testID={props.testID ?? "solo-inline-plan-card"}
        style={{ width: "100%", alignItems: "flex-start" }}
      >
        <View
          style={{
            maxWidth: "100%",
            overflow: "hidden",
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: cardBorder(),
            backgroundColor: cardBg(),
          }}
        >
          <Button
            testID={`${props.testID ?? "solo-inline-plan-card"}-toggle`}
            onPress={() => expanded.set(!expanded())}
            hoverStyle={{ opacity: 0.8 }}
            style={{
              width: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2"],
              paddingHorizontal: SPACE["3.5"],
              paddingVertical: SPACE["2.5"],
            }}
          >
            <Icon
              name={expanded() ? "chevron-down" : "chevron-right"}
              size={14}
              color={cardChevron()}
            />
            <Icon name="list-todo" size={16} color={cardText()} />
            <Text
              style={{
                flexShrink: 0,
                fontFamily: FONT_CODE,
                fontSize: FONT["13"],
                fontWeight: WEIGHT.medium,
                color: cardText(),
              }}
            >
              {`${stats().completed}/${stats().total}`}
            </Text>
            <Text
              style={{
                flexShrink: 0,
                fontSize: FONT["13"],
                color: cardChevron(),
              }}
            >
              ·
            </Text>
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                fontSize: FONT["13"],
                color: cardText(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {stats().summary}
            </Text>
          </Button>

          <If when={!expanded()}>
            <View
              testID={`${props.testID ?? "solo-inline-plan-card"}-progress`}
              style={{
                height: 2,
                width: "100%",
                backgroundColor: barTrack(),
              }}
            >
              <View
                style={{
                  height: 2,
                  width: `${Math.round(stats().percent)}%`,
                  backgroundColor: cardText(),
                }}
              />
            </View>
          </If>

          <If when={expanded()}>
            <View
              testID={`${props.testID ?? "solo-inline-plan-card"}-rows`}
              style={{
                borderTopWidth: 1,
                borderColor: cardBorder(),
                paddingHorizontal: SPACE["3.5"],
                paddingTop: SPACE["2.5"],
                paddingBottom: SPACE["3"],
                gap: SPACE["0.5"],
              }}
            >
              <Each of={props.todos} key={(t) => `${t.id}:${t.content}`}>
                {(todo) => (
                  <View
                    style={{
                      minHeight: 30,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SPACE["2.5"],
                    }}
                  >
                    <TodoStatusIcon status={todo().status} />
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: FONT["13"],
                        lineHeight: Math.round(FONT["13"] * 1.45),
                        fontWeight:
                          todo().status === "in_progress" ? WEIGHT.medium : WEIGHT.normal,
                        color:
                          todo().status === "completed" ? cardChevron() : cardText(),
                      }}
                    >
                      {todo().content}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </View>
      </View>
    </If>
  );
}

function TodoStatusIcon(props: { status: SoloTodoItem["status"] }) {
  const tokens = () => activeTheme().tokens;
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const cardChevron = () => themeColor("msg-tool-card-chevron", tokens().textTertiary);

  if (props.status === "completed") {
    return <Icon name="circle-check" size={18} strokeWidth={1.5} color={cardChevron()} />;
  }
  if (props.status === "in_progress") {
    return <Icon name="loader-circle" size={18} strokeWidth={1.5} color={cardText()} />;
  }
  return <Icon name="circle" size={18} strokeWidth={1.5} color={cardText()} />;
}

export interface TodoListCardProps {
  todos: readonly SoloTodoItem[];
  animated?: boolean;
  /** Controlled pinned state so global Escape and session switch close the flyout cleanly. */
  pinned?: () => boolean;
  onPinnedChange?: (pinned: boolean) => void;
  onDismiss?: () => void;
  testID?: string;
  toggleTestID?: string;
  listTestID?: string;
}

export function TodoListCard(props: TodoListCardProps) {
  const tokens = () => activeTheme().tokens;
  const openMode = signal<FlyoutOpenMode>(props.pinned?.() ? "pinned" : "closed");
  const containerWidth = signal(0);

  // Sync external pinned transitions (Escape key, session switch) into the 3-state machine.
  effect(() => {
    if (!props.pinned) return;
    const extPinned = props.pinned();
    if (extPinned && openMode() !== "pinned") {
      openMode.set("pinned");
    } else if (!extPinned && openMode() === "pinned") {
      openMode.set("closed");
    }
  });

  const setPinnedState = (next: boolean) => {
    openMode.set(next ? "pinned" : "closed");
    props.onPinnedChange?.(next);
  };

  const revealed = () => openMode() !== "closed";
  const stats = () => computeTodoProgress(props.todos);
  const flyoutMaxW = () =>
    containerWidth() > 0 ? Math.min(420, Math.max(160, Math.floor(containerWidth() - 16))) : 420;
  const flyoutMinW = () => Math.min(220, flyoutMaxW());

  const cardBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-tool-card-text", tokens().textPrimary);
  const cardChevron = () => themeColor("msg-tool-card-chevron", tokens().textTertiary);
  const itemHover = () => themeColor("model-item-hover", tokens().surfaceHover);

  const ringUri = () =>
    buildProgressRingSvgDataUri({
      progress: stats().stepProgress,
      strokeColor: cardText(),
      trackColor: cardChevron(),
      size: 16,
      strokeWidth: 2,
    });

  return (
    <If when={props.todos.length > 0}>
      <View
        testID={props.testID ?? "solo-sticky-todo-bar"}
        onLayout={({ bounds }) => {
          if (Math.round(bounds.size.width) !== Math.round(containerWidth())) {
            containerWidth.set(bounds.size.width);
          }
        }}
        style={{
          width: "100%",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          zIndex: 20,
        }}
      >
        <View
          onMouseEnter={() => {
            if (openMode() === "closed") openMode.set("hover");
          }}
          onMouseLeave={() => {
            if (openMode() === "hover") openMode.set("closed");
          }}
          style={{
            position: "relative",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* Upstream TodoListCard.tsx:400-405: 12px (h-3) invisible hover bridge spanning the gap between pill and flyout. */}
          <If when={revealed()}>
            <View
              style={{
                position: "absolute",
                bottom: SPACE["7"],
                height: SPACE["3"],
                minWidth: flyoutMinW(),
                zIndex: 25,
              }}
            />
          </If>

          {/* Floating flyout positioned above the pill so composer height never jumps on hover. */}
          <If when={revealed()}>
            <View
              testID={props.listTestID ?? "solo-sticky-todo-list"}
              style={{
                position: "absolute",
                bottom: 36,
                minWidth: flyoutMinW(),
                maxWidth: flyoutMaxW(),
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: cardBorder(),
                backgroundColor: cardBg(),
                overflow: "hidden",
                zIndex: 30,
              }}
            >
              <If when={Boolean(props.onDismiss)}>
                <View
                  style={{
                    position: "absolute",
                    right: SPACE["2"],
                    top: SPACE["2"],
                    zIndex: 10,
                  }}
                >
                  <Button
                    testID="solo-sticky-todo-dismiss"
                    accessibilityLabel={tr("chat.planPill.dismiss")}
                    tooltip={beatriceTooltip(tr("chat.planPill.dismiss"))}
                    onPress={() => {
                      setPinnedState(false);
                      props.onDismiss?.();
                    }}
                    hoverStyle={{ backgroundColor: itemHover() }}
                    style={{
                      width: SPACE["7"],
                      height: SPACE["7"],
                      borderRadius: RADIUS.full,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon name="x" size={14} color={cardChevron()} />
                  </Button>
                </View>
              </If>

              <Scroll style={{ maxHeight: 280 }}>
                <View
                  style={{
                    paddingVertical: SPACE["2.5"],
                    paddingLeft: SPACE["3.5"],
                    paddingRight: props.onDismiss ? SPACE["10"] : SPACE["3.5"],
                    gap: SPACE["0.5"],
                  }}
                >
                  <Each of={props.todos} key={(it) => `${it.id}:${it.content}`}>
                    {(todo) => (
                      <View
                        style={{
                          height: 30,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["2.5"],
                        }}
                      >
                        <TodoStatusIcon status={todo().status} />
                        <Text
                          style={{
                            flex: 1,
                            minWidth: 0,
                            fontSize: FONT["13"],
                            fontWeight:
                              todo().status === "in_progress"
                                ? WEIGHT.semibold
                                : WEIGHT.normal,
                            color:
                              todo().status === "completed" ? cardChevron() : cardText(),
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {todo().content}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>
              </Scroll>
            </View>
          </If>

          {/* Compact 28px centered pill — `[ProgressRing/Check] Step N / M` */}
          <Button
            testID={props.toggleTestID ?? "solo-sticky-todo-toggle"}
            onPress={() => setPinnedState(openMode() !== "pinned")}
            hoverStyle={{ opacity: 0.8 }}
            style={{
              height: SPACE["7"],
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2"],
              borderRadius: RADIUS.full,
              borderWidth: 1,
              borderColor: cardBorder(),
              backgroundColor: cardBg(),
              paddingHorizontal: SPACE["3.5"],
              paddingVertical: SPACE["1.5"],
            }}
          >
            <If
              when={stats().allDone}
              else={
                <Image
                  src={ringUri()}
                  style={{ width: 16, height: 16, flexShrink: 0 }}
                />
              }
            >
              <Icon name="circle-check" size={14} strokeWidth={2} color={cardText()} />
            </If>
            <Text
              style={{
                fontSize: FONT["13"],
                color: cardText(),
              }}
            >
              {trVars("chat.planPill.step", {
                current: stats().currentStep,
                total: stats().total,
              })}
            </Text>
          </Button>
        </View>
      </View>
    </If>
  );
}
