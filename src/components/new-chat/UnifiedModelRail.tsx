/**
 * UnifiedModelRail — Left 48px icon filter rail inside UnifiedModelPanel.
 *
 * Ported 1:1 from upstream `components/new-chat/UnifiedModelRail.tsx`:
 *   - Always visible (48px wide, px-1.5 py-2, gap-0.5, right hairline `model-dropdown-border`).
 *   - Order: ★ Favorites -> optional Same-Engine (session only) -> 22px hairline separator -> All -> Providers.
 *   - Button: 34x34, borderRadius 9; active uses inverted `accent-cta-bg` + `accent-pure-cta-fg` + `menu` shadow;
 *     inactive uses `text-tertiary` with hover `model-item-hover`.
 */
import { Scroll, View } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import { AgentBrandMark, ProviderMark } from "./ModelBrandMarks";
import {
  engineOfAgentKind,
  railItemKey,
  type ProviderCatalogView,
  type UnifiedRailFilter,
  type UnifiedRailItem,
} from "./unifiedModelSelectionModel";

export interface UnifiedModelRailProps {
  items: readonly UnifiedRailItem[];
  active: UnifiedRailFilter;
  onSelect: (item: UnifiedRailItem) => void;
  providers: readonly ProviderCatalogView[];
  providerLabel: (providerId: string) => string;
  interactionDisabled?: boolean;
}

export function UnifiedModelRail(props: UnifiedModelRailProps) {
  const tokens = () => activeTheme().tokens;
  const activeKey = () => railItemKey(props.active);

  function labelFor(item: UnifiedRailItem): string {
    if (item.kind === "favorites") return tr("newChat.modelSelector.unified.railFavorites");
    if (item.kind === "engine") {
      const agentLabel = item.agent === "codex" ? "Codex" : "Claude Code";
      return trVars("newChat.modelSelector.unified.railSameEngine", { agent: agentLabel });
    }
    if (item.kind === "all") return tr("newChat.modelSelector.unified.railAll");
    return props.providerLabel(item.providerId);
  }

  return (
    <Scroll
      testID="unified-model-rail"
      style={{
        width: SPACE["12"],
        flexShrink: 0,
        borderRightWidth: 1,
        borderRightColor: themeColor("model-dropdown-border", tokens().borderDefault),
      }}
      contentStyle={{
        alignItems: "center",
        paddingHorizontal: SPACE["1.5"],
        paddingVertical: SPACE["2"],
        gap: SPACE["0.5"],
      }}
    >
      <Each of={props.items} key={(it) => railItemKey(it)}>
        {(item) => {
          const key = () => railItemKey(item());
          const isActive = () => activeKey() === key();
          const label = () => labelFor(item());
          const iconColor = () =>
            isActive()
              ? themeColor("accent-pure-cta-fg", tokens().accentFg)
              : themeColor("text-tertiary", tokens().textTertiary);
          const provider = () => {
            const cur = item();
            return cur.kind === "provider"
              ? props.providers.find((p) => p.id === cur.providerId)
              : undefined;
          };

          return (
            <View style={{ alignItems: "center" }}>
              <If when={item().kind === "all"}>
                <View
                  style={{
                    width: 22,
                    height: 1,
                    marginVertical: 3,
                    backgroundColor: themeColor("model-dropdown-border", tokens().borderDefault),
                  }}
                />
              </If>
              <Button
                testID={`unified-rail-${key()}`}
                disabled={props.interactionDisabled}
                accessibilityLabel={label()}
                tooltip={beatriceTooltip(label(), undefined, "right")}
                onPress={() => {
                  if (props.interactionDisabled) return;
                  props.onSelect(item());
                }}
                hoverStyle={
                  isActive()
                    ? undefined
                    : {
                        backgroundColor: themeColor("model-item-hover", tokens().surfaceHover),
                      }
                }
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  backgroundColor: isActive()
                    ? themeColor("accent-cta-bg", tokens().accentBg)
                    : "transparent",
                  boxShadow: isActive() ? themeShadow("menu") : undefined,
                  opacity: props.interactionDisabled ? 0.5 : 1,
                }}
              >
                <If
                  when={item().kind === "favorites"}
                  else={
                    <If
                      when={item().kind === "engine"}
                      else={
                        <If
                          when={item().kind === "all"}
                          else={
                            <ProviderMark
                              providerId={item().kind === "provider" ? (item() as { kind: "provider"; providerId: string }).providerId : ""}
                              name={provider()?.name}
                              logoKind={provider()?.logoKind}
                              color={iconColor()}
                            />
                          }
                        >
                          <Icon name="layout-grid" size={16} color={iconColor()} />
                        </If>
                      }
                    >
                      <AgentBrandMark
                        engine={
                          item().kind === "engine"
                            ? engineOfAgentKind((item() as { kind: "engine"; agent: "claude-code" | "codex" }).agent)
                            : "cc"
                        }
                        size={14}
                        color={iconColor()}
                      />
                    </If>
                  }
                >
                  <Icon name="star" size={16} color={iconColor()} filled={isActive()} />
                </If>
              </Button>
            </View>
          );
        }}
      </Each>
    </Scroll>
  );
}
