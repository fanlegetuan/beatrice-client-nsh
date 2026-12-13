import { Text, View, openUrl } from "nsh";
import { Button } from "nsh/base";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { FONT, LINE_HEIGHT } from "../../theme/scale";
import { tr } from "../../i18n";
import { showToast } from "../ui";
import {
  readProviderErrorExplanation,
  splitProviderExplanationLinks,
} from "./chatErrorsModel";

/**
 * Renders structured upstream provider guidance (`user_message` / `detail` / `message` / `error`)
 * with safe clickable `http(s)` links — 1:1 port of upstream `ProviderErrorExplanation.tsx`.
 *
 * Returns `null` when no structured guidance exists or when it duplicates `summary`.
 */
export function ProviderErrorExplanation(props: {
  error: string;
  summary: string;
  testID?: string;
}) {
  const explanation = () => {
    const text = readProviderErrorExplanation(props.error);
    return text && text !== props.summary ? text : null;
  };
  const indexedSegments = () => {
    const text = explanation();
    return text ? splitProviderExplanationLinks(text).map((seg, idx) => ({ ...seg, idx })) : [];
  };
  const hasLinks = () => indexedSegments().some((s) => s.kind === "link");

  const textSecondary = () => themeColor("text-secondary", activeTheme().tokens.textSecondary);
  const textPrimary = () => themeColor("text-primary", activeTheme().tokens.textPrimary);

  const handleOpenLink = async (href: string) => {
    try {
      const res = await openUrl(href);
      if (!res.opened) {
        showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
      }
    } catch {
      showToast({ title: tr("chat.markdownRenderer.openLinkFailed"), tone: "error" });
    }
  };

  return (
    <If when={explanation()}>
      {(text) => (
        <If
          when={hasLinks()}
          else={
            <Text
              testID={props.testID ?? "provider-error-explanation"}
              style={{
                fontSize: FONT.xs,
                lineHeight: LINE_HEIGHT.sm,
                color: textSecondary(),
              }}
            >
              {text()}
            </Text>
          }
        >
          <View
            testID={props.testID ?? "provider-error-explanation"}
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "baseline",
            }}
          >
            <Each of={indexedSegments()} key={(seg) => `${seg.kind}-${seg.idx}`}>
              {(seg) => (
                <If
                  when={seg().kind === "link"}
                  else={
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        lineHeight: LINE_HEIGHT.sm,
                        color: textSecondary(),
                      }}
                    >
                      {seg().text}
                    </Text>
                  }
                >
                  <Button
                    testID={`provider-error-link-${seg().idx}`}
                    onPress={() => {
                      const s = seg();
                      if (s.kind === "link") void handleOpenLink(s.href);
                    }}
                    hoverStyle={{ opacity: 0.8 }}
                    style={{ paddingVertical: 0, paddingHorizontal: 0 }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        lineHeight: LINE_HEIGHT.sm,
                        color: textPrimary(),
                        textDecorationLine: "underline",
                      }}
                    >
                      {seg().text}
                    </Text>
                  </Button>
                </If>
              )}
            </Each>
          </View>
        </If>
      )}
    </If>
  );
}
