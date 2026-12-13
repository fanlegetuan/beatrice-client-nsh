import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { Spinner } from "../../components/Spinner";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import { openTextLightbox, openToolPayloadLightbox } from "../../state/lightboxStore";
import { FONT, FONT_CODE, RADIUS } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SoloToolCall } from "../../transport/types";

export type ToolCallVisualKind = "bash" | "edit" | "read" | "search" | "web" | "agent" | "generic";

export interface ToolDiffLine {
  kind: "add" | "del" | "hunk" | "ctx";
  text: string;
}

/** Classifies a tool invocation name into a specialized card family. */
export function classifyToolCallKind(toolName: string): ToolCallVisualKind {
  const low = toolName.trim().toLowerCase();
  if (/^(bash|shell|exec|command|run_command|terminal)/.test(low) || low.includes("shell") || low.includes("bash")) {
    return "bash";
  }
  if (/^(edit|write|patch|apply_patch|multi_?edit|notebook_?edit|replace)/.test(low) || low.includes("write_file") || low.includes("edit_file")) {
    return "edit";
  }
  if (/^(read|view_?file|cat|open_?file)/.test(low)) {
    return "read";
  }
  if (/^(grep|glob|find|search|ripgrep|list_?dir|ls)/.test(low) || low.includes("search_files")) {
    return "search";
  }
  if (/^(web_?search|web_?fetch|fetch|browse|http)/.test(low)) {
    return "web";
  }
  if (/^(agent|subagent|task|todo|skill|dispatch)/.test(low)) {
    return "agent";
  }
  return "generic";
}

/** Parses unified-diff style lines from Edit/Patch tool outputs for syntax-colored rendering. */
export function parseToolDiffLines(output: string): ToolDiffLine[] | null {
  if (!output) return null;
  const lines = output.split("\n");
  let diffMarkers = 0;
  const parsed: ToolDiffLine[] = [];
  for (const line of lines.slice(0, 80)) {
    if (line.startsWith("@@")) {
      diffMarkers += 1;
      parsed.push({ kind: "hunk", text: line });
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      diffMarkers += 1;
      parsed.push({ kind: "add", text: line });
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      diffMarkers += 1;
      parsed.push({ kind: "del", text: line });
    } else {
      parsed.push({ kind: "ctx", text: line });
    }
  }
  return diffMarkers >= 2 ? parsed : null;
}

/** Detects non-zero exit codes or shell failure indicators in Bash tool outputs. */
export function extractBashExitStatus(output: string): { isError: boolean; badge?: string } {
  if (!output) return { isError: false };
  const exitMatch = output.match(/\bexit(?:ed with)?\s*(?:code|status)?\s*[:=]?\s*(\d+)\b/i);
  if (exitMatch) {
    const code = Number(exitMatch[1]);
    return { isError: code !== 0, badge: `exit ${code}` };
  }
  if (/^\s*(?:error:|fatal:|traceback|command failed)/im.test(output)) {
    return { isError: true, badge: "error" };
  }
  return { isError: false };
}

/** Upstream `chat.agentActionRow.verb.*` per tool family (edited / ran / read / searched / listed / fetched / used). */
export function toolRowVerbKey(toolName: string): string {
  const kind = classifyToolCallKind(toolName);
  const low = toolName.trim().toLowerCase();
  switch (kind) {
    case "bash":
      return "solo.tool.verb.ran";
    case "edit":
      return /^write/.test(low) || low.includes("write_file") ? "solo.tool.verb.created" : "solo.tool.verb.edited";
    case "read":
      return "solo.tool.verb.read";
    case "search":
      return /^(list_?dir|ls)/.test(low) ? "solo.tool.verb.listed" : "solo.tool.verb.searched";
    case "web":
      return "solo.tool.verb.fetched";
    default:
      return "solo.tool.verb.used";
  }
}

/** `+add / -del` stats for an edit row (upstream AgentActionRow `stats`), from the diff preview. */
export function toolDiffStats(lines: ToolDiffLine[] | null): { add: number; del: number } | null {
  if (!lines) return null;
  let add = 0;
  let del = 0;
  for (const line of lines) {
    if (line.kind === "add") add += 1;
    else if (line.kind === "del") del += 1;
  }
  return add || del ? { add, del } : null;
}

function baseName(path: string): string {
  const trimmed = path.trim().replace(/[\\/]+$/, "");
  const idx = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return idx >= 0 ? trimmed.slice(idx + 1) : trimmed;
}

/**
 * Compact tool activity row — port of upstream `components/chat/AgentActionRow.tsx` as used inside
 * the work group: a 16px status slot (spinner while running, check when done), the verb, the
 * display param (file chip for read/edit, plain text otherwise), `+a -d` stats, and an 18px chevron
 * slot. Expanding opens the inline input/result box (msg-user bg/border, radius 6, mono 13) with
 * pop-out triggers for `ToolPayloadLightbox` and `TextLightbox`.
 */
export function ToolCallCard(props: {
  toolCall: SoloToolCall;
  onToggle: () => void;
  running?: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const muted = () => themeColor("msg-tool-card-chevron", tokens().textSecondary);
  const kind = () => classifyToolCallKind(props.toolCall.name);
  const bashStatus = () => (kind() === "bash" ? extractBashExitStatus(props.toolCall.output) : { isError: false });
  const diffLines = () => (kind() === "edit" ? parseToolDiffLines(props.toolCall.output) : null);
  const stats = () => toolDiffStats(diffLines());
  const fileChip = () => (kind() === "read" || kind() === "edit") && Boolean(props.toolCall.summary.trim());
  const expanded = () => props.toolCall.expanded;

  const handleExpandPayload = () => {
    const tc = props.toolCall;
    if (diffLines()) {
      openToolPayloadLightbox({
        payload: {
          kind: "diff",
          files: [
            {
              key: tc.id,
              filePath: tc.summary.trim() || tc.name,
              diffs: [{ key: `${tc.id}-0`, rawDiff: tc.output }],
            },
          ],
        },
      });
      return;
    }
    openToolPayloadLightbox({
      payload: {
        kind: "json",
        title: `${tc.name}${tc.summary ? ` · ${baseName(tc.summary)}` : ""}`,
        toolInput: tc.summary ? { target: tc.summary } : { tool: tc.name },
        toolResult: tc.output || undefined,
      },
    });
  };

  const handleOpenFilePreview = () => {
    const target = props.toolCall.summary.trim();
    if (!target) return;
    openTextLightbox({ filePath: target });
  };

  return (
    <View testID={`tool-card-${kind()}-${props.toolCall.id}`} style={{ minWidth: 0 }}>
      <Button
        testID={`tool-toggle-${props.toolCall.id}`}
        accessibilityLabel={`${tr(toolRowVerbKey(props.toolCall.name))} ${props.toolCall.summary}`}
        onPress={props.onToggle}
        hoverStyle={{ backgroundColor: themeColor("cmd-palette-item-hover", tokens().surfaceHover) }}
        style={{
          width: "100%",
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 8,
          paddingVertical: 3,
          borderRadius: RADIUS.md,
        }}
      >
        <View style={{ width: 16, height: 18, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <If
            when={!props.running}
            else={<Spinner size={13} color={muted()} testID={`tool-running-${props.toolCall.id}`} />}
          >
            <Icon
              name={bashStatus().isError ? "x" : "check"}
              size={13}
              color={bashStatus().isError ? tokens().destructive : muted()}
            />
          </If>
        </View>
        <Text style={{ fontSize: FONT.sm, color: muted(), flexShrink: 0 }}>{tr(toolRowVerbKey(props.toolCall.name))}</Text>
        <If
          when={fileChip()}
          else={
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                fontSize: FONT.sm,
                fontWeight: "500",
                color: muted(),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {props.toolCall.summary}
            </Text>
          }
        >
          <View
            style={{
              flexShrink: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 5,
              paddingVertical: 0.5,
              borderRadius: RADIUS.sm,
              borderWidth: 1,
              borderColor: themeColor("chat-input-chip-border", tokens().borderSubtle),
              backgroundColor: themeColor("chat-input-chip-bg", tokens().surfaceChip),
            }}
          >
            <Icon name="file-code" size={12} color={themeColor("chat-input-chip-icon", tokens().textTertiary)} />
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                fontFamily: FONT_CODE,
                fontSize: FONT["13"],
                lineHeight: 18,
                color: themeColor("chat-input-chip-text", tokens().textPrimary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {baseName(props.toolCall.summary)}
            </Text>
          </View>
        </If>
        <View style={{ flex: 1 }} />
        <If when={stats()}>
          {(st) => (
            <View style={{ flexDirection: "row", gap: 4, flexShrink: 0 }}>
              <Text style={{ fontFamily: FONT_CODE, fontSize: FONT["13"], fontWeight: "500", color: themeColor("diff-add-fg", tokens().success) }}>
                {`+${st().add}`}
              </Text>
              <Text style={{ fontFamily: FONT_CODE, fontSize: FONT["13"], fontWeight: "500", color: themeColor("diff-del-fg", tokens().destructive) }}>
                {`-${st().del}`}
              </Text>
            </View>
          )}
        </If>
        <If when={Boolean(bashStatus().badge) && bashStatus().isError}>
          <Text style={{ fontFamily: FONT_CODE, fontSize: FONT.xs, color: tokens().destructive, flexShrink: 0 }}>
            {bashStatus().badge!}
          </Text>
        </If>
        <View style={{ width: 18, height: 18, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Icon name={expanded() ? "chevron-down" : "chevron-right"} size={13} color={muted()} />
        </View>
      </Button>

      <If when={expanded()}>
        <View
          testID={`tool-inline-${props.toolCall.id}`}
          style={{
            marginHorizontal: 8,
            marginVertical: 4,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("msg-user-border", tokens().borderSubtle),
            backgroundColor: themeColor("msg-user-bg", tokens().surfaceElevated),
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <If
              when={Boolean(props.toolCall.summary)}
              else={<View style={{ flex: 1 }} />}
            >
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontFamily: FONT_CODE,
                  fontSize: FONT.xs,
                  lineHeight: 17,
                  color: tokens().textPrimary,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {props.toolCall.summary}
              </Text>
            </If>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <If when={fileChip()}>
                <Button
                  testID={`tool-preview-file-${props.toolCall.id}`}
                  tooltip={beatriceTooltip(props.toolCall.summary)}
                  onPress={handleOpenFilePreview}
                  hoverStyle={{ backgroundColor: themeColor("msg-code-inline-bg", tokens().surfaceHover) }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: RADIUS.full,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Icon name="file-text" size={12} color={muted()} />
                </Button>
              </If>
              <Button
                testID={`tool-expand-${props.toolCall.id}`}
                tooltip={beatriceTooltip(tr("lightbox.expand"))}
                onPress={handleExpandPayload}
                hoverStyle={{ backgroundColor: themeColor("msg-code-inline-bg", tokens().surfaceHover) }}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: RADIUS.full,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name="maximize-2" size={12} color={muted()} />
              </Button>
            </View>
          </View>
          <If when={Boolean(props.toolCall.summary) && Boolean(props.toolCall.output)}>
            <View style={{ height: 1, backgroundColor: muted(), opacity: 0.2 }} />
          </If>
          <If
            when={Boolean(diffLines())}
            else={
              <If
                when={Boolean(props.toolCall.output)}
                else={
                  <If when={!props.toolCall.summary}>
                    <Text style={{ fontSize: FONT.xs, color: muted() }}>{tr("solo.tool.noContent")}</Text>
                  </If>
                }
              >
                <Text
                  style={{
                    fontFamily: FONT_CODE,
                    fontSize: FONT.xs,
                    lineHeight: 17,
                    color: bashStatus().isError ? tokens().destructive : muted(),
                  }}
                >
                  {props.toolCall.output}
                </Text>
              </If>
            }
          >
            <View testID={`tool-diff-preview-${props.toolCall.id}`} style={{ gap: 1 }}>
              <Each of={diffLines() ?? []} key={(_line, idx) => `${props.toolCall.id}-d-${idx}`}>
                {(line) => (
                  <Text
                    style={{
                      fontFamily: FONT_CODE,
                      fontSize: FONT.xs,
                      lineHeight: 17,
                      color:
                        line().kind === "add"
                          ? themeColor("diff-add-fg", tokens().success)
                          : line().kind === "del"
                            ? themeColor("diff-del-fg", tokens().destructive)
                            : line().kind === "hunk"
                              ? tokens().info
                              : muted(),
                    }}
                  >
                    {line().text}
                  </Text>
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
