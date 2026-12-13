/**
 * SystemContextCard — extracted `/context` usage card from `SystemCard.tsx`
 * (upstream `components/chat/SystemCard.tsx:159-634`) so every source file stays well below
 * 1000 lines.
 *
 * Includes:
 * - Collapsible header (`Layers` 14px + title + `used / total (pct%)` + chevron)
 * - 7px proportional segmented usage bar (adds transparent remainder spacer when visible
 *   non-deferred categories sum to < 100%, so snapshots without `"Free space"` never stretch)
 * - Category rows with 8x8 color swatch, localized label, optional `(deferred)` suffix, token & %
 * - Collapsible detail rows for MCP tools, Memory files, Custom agents, Skills, and Slash commands
 * - Message breakdown & API usage summary sections
 */
import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import {
  contextCategoryI18nSuffix,
  fileBasename,
  fmtContextTokens,
  fmtPercent,
  type ContextUsageData,
} from "./chatCardsModel";

function isContextUsageData(value: unknown): value is ContextUsageData {
  if (!value || typeof value !== "object") return false;
  const u = value as Partial<ContextUsageData>;
  return (
    Array.isArray(u.categories) &&
    typeof u.totalTokens === "number" &&
    typeof u.maxTokens === "number" &&
    typeof u.rawMaxTokens === "number" &&
    typeof u.percentage === "number" &&
    typeof u.model === "string"
  );
}

export function SystemContextCard(props: { data?: Record<string, unknown>; testID?: string }) {
  const tokens = () => activeTheme().tokens;
  const cardBg = () => themeColor("msg-user-bg", tokens().surfaceCard);
  const cardBorder = () => themeColor("msg-user-border", tokens().borderDefault);
  const cardText = () => themeColor("msg-user-text", tokens().textPrimary);
  const labelColor = () => themeColor("msg-tool-text", tokens().textSecondary);
  const toolBg = () => themeColor("msg-tool-card-bg", tokens().surfaceCard);
  const toolBorder = () => themeColor("msg-tool-card-border", tokens().borderDefault);
  const toolChevron = () => themeColor("msg-tool-card-chevron", tokens().textTertiary);
  const textSecondary = () => themeColor("text-secondary", tokens().textSecondary);
  const textTertiary = () => themeColor("text-tertiary", tokens().textTertiary);

  const expanded = signal(true);
  const expandedDetails = signal<Record<string, boolean>>({});
  const rawUsage = () => props.data?.usage;
  const usage = () =>
    isContextUsageData(rawUsage())
      ? (rawUsage() as ContextUsageData)
      : rawUsage() === undefined
        ? undefined
        : null;
  const errMsg = () => (typeof props.data?.error === "string" ? props.data.error : "");

  const categoryColor = (name: string): string => {
    if (name === "Free space") return toolBorder();
    if (name.includes("buffer") || name.includes("deferred")) return textTertiary();
    if (name.includes("System prompt")) return cardText();
    if (name.includes("tools")) return labelColor();
    if (name.includes("Messages")) return toolChevron();
    if (name.includes("Memory")) return textSecondary();
    return labelColor();
  };

  const localizeCategory = (name: string): string => {
    const suffix = contextCategoryI18nSuffix(name);
    return suffix ? tr(`chat.systemCard.context.categories.${suffix}`) : name;
  };

  const toggleDetail = (key: string) => {
    const prev = expandedDetails();
    expandedDetails.set({ ...prev, [key]: !prev[key] });
  };

  return (
    <If
      when={usage()}
      else={
        <View
          testID={props.testID ?? "solo-system-card-context"}
          style={{
            width: "100%",
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: cardBorder(),
            backgroundColor: cardBg(),
            paddingHorizontal: SPACE["5"],
            paddingVertical: SPACE["4"],
            gap: SPACE["2"],
          }}
        >
          <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.semibold, color: cardText() }}>
            {tr("chat.systemCard.context.title")}
          </Text>
          <Text style={{ fontSize: FONT.sm, color: labelColor() }}>
            {usage() === undefined
              ? tr("chat.systemCard.context.loading")
              : errMsg() || tr("chat.systemCard.context.noLiveSession")}
          </Text>
        </View>
      }
    >
      {(u) => {
        const rawMax = () => Math.max(u().rawMaxTokens || u().maxTokens, 0);
        const total = () => Math.max(0, u().totalTokens);
        const pct = () =>
          rawMax() > 0 ? Math.min(100, Math.max(0, u().percentage || (total() / rawMax()) * 100)) : 0;
        const visibleCats = () => u().categories.filter((c) => c.tokens > 0);
        const barCats = () => visibleCats().filter((c) => !c.isDeferred);
        const barCatPct = (tokensVal: number) =>
          rawMax() > 0 ? Math.max((tokensVal / rawMax()) * 100, tokensVal > 0 ? 0.6 : 0) : 0;
        const barRemainderPct = () => {
          const sum = barCats().reduce((acc, c) => acc + barCatPct(c.tokens), 0);
          return Math.max(0, 100 - sum);
        };

        const detailSections = () => {
          const out: Array<{
            key: string;
            label: string;
            tokens: number;
            count: string;
            rows: Array<[string, number]>;
          }> = [];
          if (u().mcpTools.length > 0) {
            out.push({
              key: "mcpTools",
              label: tr("chat.systemCard.context.mcpTools"),
              tokens: u().mcpTools.reduce((s, i) => s + i.tokens, 0),
              count: String(u().mcpTools.length),
              rows: u().mcpTools.map((tool) => [
                `${tool.serverName}/${tool.name}${tool.isLoaded === false ? ` ${tr("chat.systemCard.context.deferred")}` : ""}`,
                tool.tokens,
              ]),
            });
          }
          if (u().memoryFiles.length > 0) {
            out.push({
              key: "memoryFiles",
              label: tr("chat.systemCard.context.memoryFiles"),
              tokens: u().memoryFiles.reduce((s, i) => s + i.tokens, 0),
              count: String(u().memoryFiles.length),
              rows: u().memoryFiles.map((f) => [`${fileBasename(f.path)} · ${f.type}`, f.tokens]),
            });
          }
          if (u().agents.length > 0) {
            out.push({
              key: "customAgents",
              label: tr("chat.systemCard.context.customAgents"),
              tokens: u().agents.reduce((s, i) => s + i.tokens, 0),
              count: String(u().agents.length),
              rows: u().agents.map((a) => [`${a.agentType} · ${a.source}`, a.tokens]),
            });
          }
          if (u().skills) {
            const sk = u().skills!;
            out.push({
              key: "skills",
              label: tr("chat.systemCard.context.skills"),
              tokens: sk.tokens,
              count: `${sk.includedSkills} / ${sk.totalSkills}`,
              rows: [
                [
                  trVars("chat.systemCard.context.includedCount", {
                    included: sk.includedSkills,
                    total: sk.totalSkills,
                  }),
                  sk.tokens,
                ],
                ...sk.skillFrontmatter.map((s): [string, number] => [
                  `${s.name} · ${s.source}`,
                  s.tokens,
                ]),
              ],
            });
          }
          if (u().slashCommands) {
            const sc = u().slashCommands!;
            out.push({
              key: "slashCommands",
              label: tr("chat.systemCard.context.slashCommands"),
              tokens: sc.tokens,
              count: `${sc.includedCommands} / ${sc.totalCommands}`,
              rows: [
                [
                  trVars("chat.systemCard.context.includedCount", {
                    included: sc.includedCommands,
                    total: sc.totalCommands,
                  }),
                  sc.tokens,
                ],
              ],
            });
          }
          return out.filter((row) => row.tokens > 0 || row.count !== "0");
        };

        return (
          <View
            testID={props.testID ?? "solo-system-card-context"}
            style={{
              width: "100%",
              borderRadius: RADIUS.xl,
              borderWidth: 1,
              borderColor: cardBorder(),
              backgroundColor: cardBg(),
              padding: SPACE["3"],
            }}
          >
            <Button
              testID="solo-context-card-toggle"
              onPress={() => expanded.set(!expanded())}
              style={{ width: "100%", flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}
            >
              <Icon name="layers" size={14} strokeWidth={1.8} color={cardText()} />
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT["15"],
                  fontWeight: WEIGHT.medium,
                  color: cardText(),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {tr("chat.systemCard.context.title")}
              </Text>
              <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: labelColor(), flexShrink: 0 }}>
                {trVars("chat.systemCard.context.tokensSummary", {
                  used: fmtContextTokens(total()),
                  total: fmtContextTokens(rawMax()),
                  pct: Math.round(pct()),
                })}
              </Text>
              <Icon
                name={expanded() ? "chevron-down" : "chevron-right"}
                size={13}
                strokeWidth={1.8}
                color={labelColor()}
              />
            </Button>

            {/* 7px proportional segmented usage bar */}
            <View
              style={{
                marginTop: SPACE["2"],
                height: 7,
                width: "100%",
                flexDirection: "row",
                overflow: "hidden",
                borderRadius: RADIUS.full,
                backgroundColor: toolBg(),
              }}
            >
              <Each of={barCats()} key={(c) => c.name}>
                {(cat) => (
                  <View
                    style={{
                      height: 7,
                      flex: barCatPct(cat().tokens),
                      backgroundColor: categoryColor(cat().name),
                      opacity: cat().name === "Free space" ? 0.24 : 1,
                    }}
                  />
                )}
              </Each>
              <If when={barRemainderPct() > 0}>
                <View style={{ height: 7, flex: barRemainderPct() }} />
              </If>
            </View>

            <If when={expanded()}>
              <View style={{ marginTop: SPACE["2"], gap: SPACE["2"] }}>
                <If when={Boolean(u().model)}>
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      color: labelColor(),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {trVars("chat.systemCard.context.model", { model: u().model })}
                  </Text>
                </If>

                <View style={{ gap: 5 }}>
                  <Each of={visibleCats()} key={(c) => c.name}>
                    {(cat) => (
                      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"] }}>
                        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                          <View
                            style={{
                              width: SPACE["2"],
                              height: SPACE["2"],
                              borderRadius: SPACE["0.5"],
                              backgroundColor: categoryColor(cat().name),
                              opacity: cat().name === "Free space" ? 0.28 : 1,
                              flexShrink: 0,
                            }}
                          />
                          <Text
                            style={{
                              flexShrink: 1,
                              minWidth: 0,
                              fontSize: FONT.xs,
                              color: cardText(),
                              numberOfLines: 1,
                              textOverflow: "ellipsis",
                            }}
                          >
                            {cat().isDeferred
                              ? `${localizeCategory(cat().name)} ${tr("chat.systemCard.context.deferred")}`
                              : localizeCategory(cat().name)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: FONT.xs, color: labelColor(), flexShrink: 0 }}>
                          {fmtContextTokens(cat().tokens)}
                        </Text>
                        <Text
                          style={{
                            width: 42,
                            fontSize: FONT.xs,
                            color: cardText(),
                            textAlign: "right",
                            flexShrink: 0,
                          }}
                        >
                          {fmtPercent(cat().tokens, rawMax())}
                        </Text>
                      </View>
                    )}
                  </Each>
                </View>

                <If when={detailSections().length > 0}>
                  <View style={{ gap: SPACE["1.5"] }}>
                    <Each of={detailSections()} key={(d) => d.key}>
                      {(sec) => {
                        const open = () => Boolean(expandedDetails()[sec().key]);
                        return (
                          <View style={{ gap: SPACE["1"] }}>
                            <Button
                              onPress={() => toggleDetail(sec().key)}
                              style={{ flexDirection: "row", alignItems: "center", gap: SPACE["3"] }}
                            >
                              <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                                <Icon
                                  name={open() ? "chevron-down" : "chevron-right"}
                                  size={11}
                                  color={labelColor()}
                                />
                                <Text style={{ fontSize: FONT.xs, color: labelColor() }}>
                                  {sec().label}
                                </Text>
                              </View>
                              <Text style={{ fontSize: FONT.xs, color: labelColor() }}>
                                {fmtContextTokens(sec().tokens)}
                              </Text>
                              <Text style={{ width: 42, fontSize: FONT.xs, color: labelColor(), textAlign: "right" }}>
                                {sec().count}
                              </Text>
                            </Button>
                            <If when={open()}>
                              <View style={{ paddingLeft: 18, gap: SPACE["0.5"] }}>
                                <Each of={sec().rows} key={(r) => r[0]}>
                                  {(pair) => (
                                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["3"] }}>
                                      <Text
                                        style={{
                                          flex: 1,
                                          minWidth: 0,
                                          fontSize: FONT.xs,
                                          color: labelColor(),
                                          numberOfLines: 1,
                                          textOverflow: "ellipsis",
                                        }}
                                      >
                                        {pair()[0]}
                                      </Text>
                                      <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: labelColor() }}>
                                        {fmtContextTokens(pair()[1])}
                                      </Text>
                                    </View>
                                  )}
                                </Each>
                              </View>
                            </If>
                          </View>
                        );
                      }}
                    </Each>
                  </View>
                </If>

                <If when={Boolean(u().messageBreakdown || u().apiUsage)}>
                  <View style={{ borderTopWidth: 1, borderColor: toolBorder(), paddingTop: SPACE["3"], gap: SPACE["3"] }}>
                    <If when={u().messageBreakdown}>
                      {(mb) => {
                        const rows: Array<[string, number]> = (
                          [
                            [tr("chat.systemCard.context.userMessages"), mb().userMessageTokens],
                            [tr("chat.systemCard.context.assistantMessages"), mb().assistantMessageTokens],
                            [tr("chat.systemCard.context.toolCalls"), mb().toolCallTokens],
                            [tr("chat.systemCard.context.toolResults"), mb().toolResultTokens],
                            [tr("chat.systemCard.context.attachments"), mb().attachmentTokens],
                          ] as Array<[string, number]>
                        ).filter(([, v]) => v > 0);
                        return (
                          <View style={{ gap: SPACE["1"] }}>
                            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: cardText() }}>
                              {tr("chat.systemCard.context.messageBreakdown")}
                            </Text>
                            <Each of={rows} key={(r) => r[0]}>
                              {(r) => (
                                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["3"] }}>
                                  <Text style={{ fontSize: FONT.xs, color: labelColor() }}>{r()[0]}</Text>
                                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: labelColor() }}>
                                    {fmtContextTokens(r()[1])}
                                  </Text>
                                </View>
                              )}
                            </Each>
                          </View>
                        );
                      }}
                    </If>
                    <If when={u().apiUsage}>
                      {(api) => {
                        const rows: Array<[string, number]> = (
                          [
                            [tr("chat.systemCard.context.inputTokens"), api().input_tokens],
                            [tr("chat.systemCard.context.cacheCreate"), api().cache_creation_input_tokens],
                            [tr("chat.systemCard.context.cacheRead"), api().cache_read_input_tokens],
                            [tr("chat.systemCard.context.outputTokens"), api().output_tokens],
                          ] as Array<[string, number]>
                        ).filter(([, v]) => v > 0);
                        return (
                          <View style={{ gap: SPACE["1"] }}>
                            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: cardText() }}>
                              {tr("chat.systemCard.context.apiUsage")}
                            </Text>
                            <Each of={rows} key={(r) => r[0]}>
                              {(r) => (
                                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["3"] }}>
                                  <Text style={{ fontSize: FONT.xs, color: labelColor() }}>{r()[0]}</Text>
                                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: labelColor() }}>
                                    {fmtContextTokens(r()[1])}
                                  </Text>
                                </View>
                              )}
                            </Each>
                          </View>
                        );
                      }}
                    </If>
                  </View>
                </If>
              </View>
            </If>
          </View>
        );
      }}
    </If>
  );
}
