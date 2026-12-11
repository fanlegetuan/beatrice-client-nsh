import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { composerDraft, filesEntries } from "../../state/appStore";
import { composerMentionOpen, composerSlashOpen, personalSkills } from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";

const BUILTIN_SLASH_COMMANDS: ReadonlyArray<{ cmd: string; desc: string }> = [
  { cmd: "/plan", desc: "切换只读规划模式并生成实施方案" },
  { cmd: "/compact", desc: "压缩当前长对话上下文以释放窗口" },
  { cmd: "/savepoint", desc: "立即为当前工作区创建一个 Git 快照" },
  { cmd: "/goal", desc: "为本会话设定或更新阶段性目标" },
  { cmd: "/clear", desc: "清空当前会话输入框草稿" },
];

/** Popover palettes for Slash commands (/) and @ workspace file mentions inside BeatriceComposer. */
export function ComposerPalettes() {
  const tokens = () => activeTheme().tokens;
  const skillCmds = () =>
    personalSkills()
      .filter((s) => s.enabled)
      .map((s) => ({ cmd: `/${s.name}`, desc: s.description ?? "个人 Skill" }));

  function applySlash(cmd: string): void {
    composerSlashOpen.set(false);
    if (cmd === "/clear") {
      composerDraft.set("");
      return;
    }
    const existing = composerDraft().trimStart();
    composerDraft.set(existing.startsWith("/") ? `${cmd} ` : `${cmd} ${existing}`.trimEnd() + " ");
  }

  function applyMention(path: string): void {
    composerMentionOpen.set(false);
    const cur = composerDraft();
    const cleaned = cur.replace(/@[^\s@]*$/, "");
    composerDraft.set(`${cleaned}@${path} `);
  }

  return (
    <View style={{ gap: 6 }}>
      <If when={composerSlashOpen()}>
        <View
          testID="composer-slash-palette"
          style={{
            padding: 8,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceElevated,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 6 }}>
            斜杠命令与已启用 Skills
          </Text>
          <Each of={[...BUILTIN_SLASH_COMMANDS, ...skillCmds()]} key={(it) => it.cmd}>
            {(item) => (
              <Button
                testID={`composer-slash-item-${item().cmd.slice(1)}`}
                onPress={() => applySlash(item().cmd)}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 6,
                  borderRadius: 6,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentBg }}>
                  {item().cmd}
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
                  {item().desc}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </If>

      <If when={composerMentionOpen()}>
        <View
          testID="composer-mention-palette"
          style={{
            padding: 8,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceElevated,
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 6 }}>
            引用工作区文件 (@)
          </Text>
          <Each of={filesEntries().slice(0, 6)} key={(entry) => entry.path}>
            {(entry) => (
              <Button
                testID={`composer-mention-item-${entry().name}`}
                onPress={() => applyMention(entry().path)}
                hoverStyle={{ backgroundColor: tokens().surfaceHover }}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                }}
              >
                <Icon
                  name={entry().type === "dir" ? "folder" : "file-code"}
                  size={13}
                  color={tokens().textSecondary}
                />
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{entry().path}</Text>
              </Button>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
