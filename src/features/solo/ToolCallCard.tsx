import { Clipboard, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon, type IconName } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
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

function visualMetaForKind(kind: ToolCallVisualKind): { icon: IconName; labelKey: string } {
  switch (kind) {
    case "bash":
      return { icon: "terminal", labelKey: "solo.tool.bashBadge" };
    case "edit":
      return { icon: "file-diff", labelKey: "solo.tool.editBadge" };
    case "read":
      return { icon: "file-code", labelKey: "solo.tool.readBadge" };
    case "search":
      return { icon: "search", labelKey: "solo.tool.searchBadge" };
    case "web":
      return { icon: "globe", labelKey: "solo.tool.webBadge" };
    case "agent":
      return { icon: "bot", labelKey: "solo.tool.agentBadge" };
    default:
      return { icon: "wrench", labelKey: "solo.tool.genericBadge" };
  }
}

/** Domain-specialized Solo tool call card (Bash, Edit/Diff, Read, Search, Web, Agent, Generic). */
export function ToolCallCard(props: {
  toolCall: SoloToolCall;
  onToggle: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const kind = () => classifyToolCallKind(props.toolCall.name);
  const meta = () => visualMetaForKind(kind());
  const bashStatus = () => (kind() === "bash" ? extractBashExitStatus(props.toolCall.output) : { isError: false });
  const diffLines = () => (kind() === "edit" ? parseToolDiffLines(props.toolCall.output) : null);
  const outputLinesCount = () => (props.toolCall.output ? props.toolCall.output.split("\n").length : 0);

  const badgeColor = () => {
    const k = kind();
    if (k === "bash") return bashStatus().isError ? tokens().destructive : tokens().info;
    if (k === "edit") return tokens().accentBg;
    if (k === "web") return tokens().success;
    if (k === "agent") return tokens().warning;
    return tokens().textSecondary;
  };

  return (
    <View
      testID={`tool-card-${kind()}-${props.toolCall.id}`}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: bashStatus().isError ? tokens().destructive : tokens().borderSubtle,
        backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "d8"),
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Button
          testID={`tool-toggle-${props.toolCall.id}`}
          onPress={props.onToggle}
          style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Icon name={meta().icon} size={13} color={badgeColor()} />
          <View
            style={{
              paddingHorizontal: 5,
              paddingVertical: 1,
              borderRadius: 4,
              backgroundColor: tokens().surfaceElevated,
            }}
          >
            <Text style={{ fontSize: 10, fontWeight: "700", color: badgeColor() }}>
              {tr(meta().labelKey)}
            </Text>
          </View>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 12,
              fontWeight: "500",
              color: tokens().textPrimary,
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {kind() === "bash"
              ? `$ ${props.toolCall.summary}`
              : `${props.toolCall.name}: ${props.toolCall.summary}`}
          </Text>
          <If when={Boolean(bashStatus().badge)}>
            <View
              style={{
                paddingHorizontal: 5,
                paddingVertical: 1,
                borderRadius: 4,
                backgroundColor: bashStatus().isError ? tokens().destructive : tokens().surfaceElevated,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: "600",
                  color: bashStatus().isError ? "#ffffff" : tokens().success,
                }}
              >
                {bashStatus().badge!}
              </Text>
            </View>
          </If>
          <If when={!bashStatus().badge && outputLinesCount() > 0}>
            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
              {`${outputLinesCount()} ${tr("solo.tool.lines")}`}
            </Text>
          </If>
          <Icon
            name={props.toolCall.expanded ? "chevron-down" : "chevron-right"}
            size={13}
            color={tokens().textTertiary}
          />
        </Button>

        <If when={Boolean(props.toolCall.output)}>
          <Button
            testID={`tool-copy-${props.toolCall.id}`}
            onPress={() => {
              void Clipboard.writeText(props.toolCall.output).catch((err) =>
                reportSilentError("solo.toolCopy", err),
              );
              showToast({ title: tr("solo.tool.copyOutput"), tone: "success" });
            }}
            style={{
              width: 22,
              height: 22,
              borderRadius: 5,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: tokens().surfaceElevated,
            }}
          >
            <Icon name="copy" size={11} color={tokens().textSecondary} />
          </Button>
        </If>
      </View>

      <If when={props.toolCall.expanded}>
        <If
          when={Boolean(diffLines())}
          else={
            <View
              style={{
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 7,
                backgroundColor: tokens().surfaceElevated,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  lineHeight: 16,
                  color: bashStatus().isError ? tokens().destructive : tokens().textSecondary,
                }}
              >
                {props.toolCall.output || "—"}
              </Text>
            </View>
          }
        >
          <View
            testID={`tool-diff-preview-${props.toolCall.id}`}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 6,
              borderRadius: 7,
              backgroundColor: tokens().surfaceElevated,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              gap: 1,
            }}
          >
            <Each of={diffLines() ?? []} key={(_line, idx) => `${props.toolCall.id}-d-${idx}`}>
              {(line) => (
                <Text
                  style={{
                    fontSize: 11,
                    lineHeight: 15,
                    color:
                      line().kind === "add"
                        ? tokens().success
                        : line().kind === "del"
                          ? tokens().destructive
                          : line().kind === "hunk"
                            ? tokens().info
                            : tokens().textSecondary,
                  }}
                >
                  {line().text}
                </Text>
              )}
            </Each>
          </View>
        </If>
      </If>
    </View>
  );
}
