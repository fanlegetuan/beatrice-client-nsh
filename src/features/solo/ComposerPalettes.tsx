import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { composerDraft, filesEntries } from "../../state/appStore";
import { composerMentionOpen, composerSlashOpen, personalSkills } from "../../state/m3Store";
import { activeTheme } from "../../theme/themeStore";

/** Popover palettes for Slash commands (/) and @ workspace file mentions inside BeatriceComposer. */
export function ComposerPalettes() {
  const tokens = () => activeTheme().tokens;
  const builtinSlash = () => [
    { cmd: "/plan", desc: tr("solo.slash.plan") },
    { cmd: "/compact", desc: tr("solo.slash.compact") },
    { cmd: "/savepoint", desc: tr("solo.slash.savepoint") },
    { cmd: "/goal", desc: tr("solo.slash.goal") },
    { cmd: "/clear", desc: tr("solo.slash.clear") },
  ];
  const skillCmds = () =>
    personalSkills()
      .filter((s) => s.enabled)
      .map((s) => ({ cmd: `/${s.name}`, desc: s.description ?? tr("solo.slash.personalSkill") }));

  const filteredSlashCmds = () => {
    const all = [...builtinSlash(), ...skillCmds()];
    const m = composerDraft().trimStart().match(/^\/([^\s]*)/);
    const q = (m?.[1] ?? "").toLowerCase();
    if (!q) return all;
    return all.filter((it) => it.cmd.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q));
  };

  const filteredMentions = () => {
    const m = composerDraft().match(/@([^\s@]*)$/);
    const q = (m?.[1] ?? "").toLowerCase();
    const list = filesEntries();
    if (!q) return list.slice(0, 8);
    return list
      .filter((e) => e.path.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))
      .slice(0, 8);
  };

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
          <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 6 }}>
            {tr("solo.slash.heading")}
          </Text>
          <Each of={filteredSlashCmds()} key={(it) => it.cmd}>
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
                <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentBg }}>
                  {item().cmd}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 12,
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
          <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 6 }}>
            {tr("solo.mention.heading")}
          </Text>
          <Each of={filteredMentions()} key={(entry) => entry.path}>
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
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{entry().path}</Text>
              </Button>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
