/**
 * SubagentToolCard — foldable tool-call card for the Subagent conversation view.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/subagents/SubagentToolCard.tsx`
 */
import { createMotion, effect, reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { tr } from "../../../i18n";
import { FONT, FONT_CODE, MOTION, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import { prettySubagentJson } from "./subagentConversationModel";

export interface SubagentToolCardProps {
  /** One-line summary, e.g. `read(src/app.ts)`. */
  summary: string;
  toolName?: string;
  /** Serialized (possibly truncated) JSON tool arguments. */
  inputJson?: string;
  /** Result text; absent while still running. */
  result?: string;
  isError: boolean;
  /** False while the tool call is still running. */
  done: boolean;
  testID?: string;
}

export function SubagentToolCard(props: SubagentToolCardProps) {
  const tokens = () => activeTheme().tokens;
  const expanded = signal(false);
  const spinMotion = createMotion();

  effect(() => {
    if (!props.done && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  const label = () =>
    props.summary.trim() || props.toolName || tr("rightSidebar.subagents.tool.fallbackName");
  const hasInput = () => Boolean(props.inputJson);
  const hasResult = () => Boolean(props.result?.trim());
  const hasBody = () => hasInput() || hasResult();

  return (
    <View style={{ width: "100%", alignItems: "flex-start" }}>
      <View
        testID={props.testID ?? "subagent-tool-card"}
        style={{
          width: "100%",
          overflow: "hidden",
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("msg-tool-card-border", tokens().borderDefault),
          backgroundColor: themeColor("msg-tool-card-bg", tokens().surfaceCard),
        }}
      >
        <Button
          testID={props.testID ? `${props.testID}-toggle` : "subagent-tool-card-toggle"}
          accessibilityState={{ expanded: expanded() }}
          onPress={() => expanded.set(!expanded())}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            width: "100%",
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2"],
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["2"],
          }}
        >
          <Icon
            name={expanded() ? "chevron-down" : "chevron-right"}
            size={13}
            color={themeColor("msg-tool-card-chevron", tokens().textTertiary)}
          />
          <If
            when={props.done}
            else={
              <View style={{ ...spinMotion.style }}>
                <Icon
                  name="loader-circle"
                  size={13}
                  color={themeColor("msg-tool-card-chevron", tokens().textTertiary)}
                />
              </View>
            }
          >
            <Icon
              name="wrench"
              size={13}
              color={
                props.isError
                  ? themeColor("error-fg", tokens().destructive)
                  : themeColor("msg-tool-card-chevron", tokens().textTertiary)
              }
            />
          </If>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontFamily: FONT_CODE,
              fontSize: FONT.xs,
              lineHeight: 16,
              color: themeColor("msg-tool-card-text", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {label()}
          </Text>
          <If when={props.isError}>
            <Text
              style={{
                flexShrink: 0,
                fontSize: FONT["10"],
                lineHeight: 16,
                color: themeColor("error-fg", tokens().destructive),
              }}
            >
              {tr("rightSidebar.subagents.tool.failed")}
            </Text>
          </If>
        </Button>

        <If when={expanded()}>
          <View
            testID={props.testID ? `${props.testID}-body` : "subagent-tool-card-body"}
            style={{
              borderTopWidth: 1,
              borderColor: themeColor("msg-tool-card-border", tokens().borderDefault),
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2"],
              gap: SPACE["2"],
            }}
          >
            <If when={hasInput()}>
              <View style={{ gap: SPACE["1"] }}>
                <Text
                  style={{
                    fontSize: FONT["10"],
                    lineHeight: 16,
                    color: themeColor("msg-tool-card-chevron", tokens().textTertiary),
                  }}
                >
                  {tr("rightSidebar.subagents.tool.input")}
                </Text>
                <Scroll
                  style={{
                    maxHeight: 256,
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("msg-code-block-border", tokens().borderDefault),
                    backgroundColor: themeColor("msg-code-block-bg", tokens().surfaceElevated),
                    padding: SPACE["2"],
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_CODE,
                      fontSize: FONT["11"],
                      lineHeight: 16,
                      color: themeColor("msg-tool-card-text", tokens().textPrimary),
                    }}
                  >
                    {prettySubagentJson(props.inputJson ?? "")}
                  </Text>
                </Scroll>
              </View>
            </If>

            <If when={hasResult()}>
              <View style={{ gap: SPACE["1"] }}>
                <Text
                  style={{
                    fontSize: FONT["10"],
                    lineHeight: 16,
                    color: themeColor("msg-tool-card-chevron", tokens().textTertiary),
                  }}
                >
                  {tr("rightSidebar.subagents.tool.result")}
                </Text>
                <Scroll
                  style={{
                    maxHeight: 256,
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("msg-code-block-border", tokens().borderDefault),
                    backgroundColor: themeColor("msg-code-block-bg", tokens().surfaceElevated),
                    padding: SPACE["2"],
                  }}
                >
                  <Text
                    style={{
                      fontFamily: FONT_CODE,
                      fontSize: FONT["11"],
                      lineHeight: 16,
                      color: themeColor("msg-tool-card-text", tokens().textPrimary),
                    }}
                  >
                    {props.result ?? ""}
                  </Text>
                </Scroll>
              </View>
            </If>

            <If when={!hasBody()}>
              <Text
                style={{
                  fontSize: FONT["11"],
                  lineHeight: 16,
                  color: themeColor("text-tertiary", tokens().textTertiary),
                }}
              >
                {props.done
                  ? tr("rightSidebar.subagents.tool.noDetails")
                  : tr("rightSidebar.subagents.tool.running")}
              </Text>
            </If>
          </View>
        </If>
      </View>
    </View>
  );
}
