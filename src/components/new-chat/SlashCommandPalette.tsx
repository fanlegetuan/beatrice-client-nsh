/**
 * SlashCommandPalette — Grouped `/` command palette with side description tooltip card.
 *
 * Ported from upstream `components/new-chat/SlashCommandPalette.tsx`:
 *   - Panel: `width: 320` (`SLASH_PALETTE_WIDTH`), `maxHeight: 400` (`SLASH_PALETTE_MAX_HEIGHT`),
 *     `RADIUS.xl` (12px), `p-[6px]`, `cmd-palette-bg` / `cmd-palette-border`, `themeShadow("menu")`.
 *   - Groups strictly ordered: `skills` -> `plugins` -> `app` -> `agent`.
 *   - Row: `height: 36`, `px-[10px]`, `cmd-palette-item-hover` focus highlight, `cmd-palette-item-text`,
 *     right scope tag (`Personal` / `Workspace`, `12px cmd-palette-item-meta`).
 *   - Side description card: `width: 280` (`SLASH_TOOLTIP_WIDTH`), `RADIUS.xl`, `p-[14px]`,
 *     `14px medium` title + `13px leading 20 cmd-palette-tooltip-body` body.
 *   - Empty state: centered `height: 40`, `13px cmd-palette-empty`.
 */
import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { tr } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  filterAndGroupSlashCommands,
  SLASH_PALETTE_MAX_HEIGHT,
  SLASH_PALETTE_WIDTH,
  SLASH_TOOLTIP_WIDTH,
  type SlashCommandGroupId,
  type SlashCommandItem,
} from "./composerPalettesModel";

export interface SlashCommandPaletteProps {
  commands: () => readonly SlashCommandItem[];
  query: () => string;
  focusedIndex: () => number;
  onFocusedIndexChange: (index: number) => void;
  onSelect: (command: SlashCommandItem) => void;
  testID?: string;
}

function groupHeadingText(id: SlashCommandGroupId): string {
  if (id === "skills") return tr("commandPalette.groupSkills");
  if (id === "plugins") return tr("commandPalette.groupPlugins");
  if (id === "app") return tr("commandPalette.groupApp");
  return tr("commandPalette.groupAgent");
}

function scopeMetaLabel(cmd: SlashCommandItem): string {
  if (cmd.kind !== "skills") return "";
  return cmd.scope === "project"
    ? tr("commandPalette.metaProject")
    : tr("commandPalette.metaPersonal");
}

export function SlashCommandPalette(props: SlashCommandPaletteProps) {
  const tokens = () => activeTheme().tokens;
  const grouped = () => filterAndGroupSlashCommands(props.commands(), props.query());
  const clampedFocus = () => {
    const len = grouped().flat.length;
    if (len === 0) return -1;
    const raw = props.focusedIndex();
    if (raw < 0) return 0;
    return Math.min(raw, len - 1);
  };
  const focusedCmd = () => {
    const idx = clampedFocus();
    return idx >= 0 ? grouped().flat[idx] ?? null : null;
  };

  return (
    <View
      testID={props.testID ?? "composer-slash-palette"}
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "flex-end",
        gap: SPACE["2"],
      }}
    >
      {/* Main 320px grouped command list */}
      <View
        style={{
          width: SLASH_PALETTE_WIDTH,
          maxWidth: "100%",
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
          backgroundColor: themeColor("cmd-palette-bg", tokens().surfaceElevated),
          padding: 6,
          boxShadow: themeShadow("menu"),
        }}
      >
        <If
          when={grouped().flat.length > 0}
          else={
            <View
              testID="slash-palette-empty"
              style={{ height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  color: themeColor("cmd-palette-empty", tokens().textTertiary),
                }}
              >
                {tr("commandPalette.empty")}
              </Text>
            </View>
          }
        >
          <Scroll style={{ maxHeight: SLASH_PALETTE_MAX_HEIGHT }}>
            <View style={{ gap: SPACE["1"] }}>
              <Each of={grouped().groups} key={(g) => g.id}>
                {(group) => (
                  <View testID={`slash-palette-group-${group().id}`}>
                    <View style={{ paddingHorizontal: 10, paddingTop: 6, paddingBottom: 4 }}>
                      <Text
                        style={{
                          fontSize: FONT.xs,
                          fontWeight: WEIGHT.medium,
                          lineHeight: 16,
                          color: themeColor("cmd-palette-item-meta", tokens().textTertiary),
                        }}
                      >
                        {groupHeadingText(group().id)}
                      </Text>
                    </View>
                    <View style={{ gap: 1 }}>
                      <Each of={group().items} key={(it) => `${it.command.kind}:${it.command.name}`}>
                        {(entry) => {
                          const isFocused = () => entry().index === clampedFocus();
                          const meta = () => scopeMetaLabel(entry().command);
                          const slug = () => entry().command.name.replace(/^\/+/, "");
                          return (
                            <Button
                              testID={`composer-slash-item-${slug()}`}
                              onMouseEnter={() => props.onFocusedIndexChange(entry().index)}
                              onPress={() => props.onSelect(entry().command)}
                              hoverStyle={{
                                backgroundColor: themeColor(
                                  "cmd-palette-item-hover",
                                  tokens().surfaceHover,
                                ),
                              }}
                              activeStyle={{ opacity: 0.78 }}
                              style={{
                                width: "100%",
                                height: 36,
                                paddingHorizontal: 10,
                                borderRadius: RADIUS.lg,
                                backgroundColor: isFocused()
                                  ? themeColor("cmd-palette-item-hover", tokens().surfaceHover)
                                  : "transparent",
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: SPACE["2"],
                              }}
                            >
                              <Text
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  fontSize: FONT["13"],
                                  fontWeight: WEIGHT.normal,
                                  color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                                  numberOfLines: 1,
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {entry().command.name}
                              </Text>
                              <If when={Boolean(meta())}>
                                <Text
                                  style={{
                                    flexShrink: 0,
                                    fontSize: FONT.xs,
                                    fontWeight: WEIGHT.normal,
                                    color: themeColor(
                                      "cmd-palette-item-meta",
                                      tokens().textTertiary,
                                    ),
                                  }}
                                >
                                  {meta()}
                                </Text>
                              </If>
                            </Button>
                          );
                        }}
                      </Each>
                    </View>
                  </View>
                )}
              </Each>
            </View>
          </Scroll>
        </If>
      </View>

      {/* Side description card (upstream SlashCommandPalette.tsx:330-358) */}
      <If when={Boolean(focusedCmd())}>
        {() => {
          const cmd = focusedCmd()!;
          return (
            <View
              testID="slash-palette-tooltip-card"
              style={{
                width: SLASH_TOOLTIP_WIDTH,
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: themeColor("cmd-palette-border", tokens().borderDefault),
                backgroundColor: themeColor("cmd-palette-bg", tokens().surfaceElevated),
                padding: 14,
                boxShadow: themeShadow("menu"),
                gap: SPACE["2"],
              }}
            >
              <Text
                style={{
                  fontSize: FONT.sm,
                  fontWeight: WEIGHT.medium,
                  color: themeColor("cmd-palette-item-text", tokens().textPrimary),
                }}
              >
                {cmd.name}
              </Text>
              <Text
                style={{
                  fontSize: FONT["13"],
                  lineHeight: 20,
                  color: themeColor("cmd-palette-tooltip-body", tokens().textSecondary),
                }}
              >
                {cmd.description}
              </Text>
            </View>
          );
        }}
      </If>
    </View>
  );
}
