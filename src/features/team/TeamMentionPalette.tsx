import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { spaceMembers } from "../../state/teamSpaceSettingsStore";
import { spaceEmployees, spaceSquads } from "../../state/teamStore";
import { activeTheme } from "../../theme/themeStore";

export interface TeamMentionCandidate {
  id: string;
  handle: string;
  label: string;
  kind: "employee" | "member" | "squad";
}

/** Extracts trailing `@query` token at the end of a draft string, or `null` if not mentioning. */
export function extractTrailingMentionQuery(text: string): string | null {
  const m = text.match(/(?:^|\s)@([^\s@]*)$/);
  return m ? m[1] : null;
}

/** Replaces trailing `@query` in `text` with `@<handle> `. */
export function applyTrailingMention(text: string, handle: string): string {
  const clean = handle.trim();
  if (!clean) return text;
  if (/(?:^|\s)@[^\s@]*$/.test(text)) {
    return text.replace(/@[^\s@]*$/, `@${clean} `);
  }
  const sep = text && !/\s$/.test(text) ? " " : "";
  return `${text}${sep}@${clean} `;
}

/** Filters Team mention candidates by handle, display label, or role kind. */
export function filterTeamMentionCandidates(
  candidates: readonly TeamMentionCandidate[],
  query: string,
  limit = 8,
): TeamMentionCandidate[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? candidates.filter(
        (c) =>
          c.handle.toLowerCase().includes(q) ||
          c.label.toLowerCase().includes(q) ||
          c.kind.includes(q),
      )
    : [...candidates];
  return filtered.slice(0, limit);
}

/** Builds live mention candidates from active space employees, human members, and squads. */
export function buildLiveTeamMentionCandidates(): TeamMentionCandidate[] {
  const seen = new Set<string>();
  const out: TeamMentionCandidate[] = [];
  const push = (item: TeamMentionCandidate) => {
    const key = `${item.kind}:${item.id}`;
    if (seen.has(key) || !item.handle) return;
    seen.add(key);
    out.push(item);
  };
  for (const emp of spaceEmployees()) {
    if (emp.status === "archived") continue;
    push({
      id: emp.id,
      handle: emp.name || emp.display_name,
      label: emp.display_name || emp.name,
      kind: "employee",
    });
  }
  for (const mem of spaceMembers()) {
    push({
      id: mem.user_id,
      handle: mem.username || mem.display_name,
      label: mem.display_name || mem.username,
      kind: "member",
    });
  }
  for (const sq of spaceSquads()) {
    push({
      id: sq.id,
      handle: sq.name,
      label: sq.name,
      kind: "squad",
    });
  }
  return out;
}

/** Reusable Team `@` actor mention autocomplete popover for Issue comments & 1:1 Employee Chat. */
export function TeamMentionPalette(props: {
  open: boolean;
  query: string;
  testIDPrefix?: string;
  onSelect: (handle: string) => void;
  onSelectCandidate?: (candidate: TeamMentionCandidate) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const items = () =>
    props.open ? filterTeamMentionCandidates(buildLiveTeamMentionCandidates(), props.query) : [];
  const prefix = () => props.testIDPrefix ?? "team-mention";

  return (
    <If when={props.open && items().length > 0}>
      <View
        testID={`${prefix()}-palette`}
        style={{
          padding: 8,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: tokens().surfaceElevated,
          gap: 4,
        }}
      >
        <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textTertiary, paddingHorizontal: 6 }}>
          {tr("team.mention.heading")}
        </Text>
        <Each of={items()} key={(it) => `${it.kind}-${it.id}`}>
          {(it) => (
            <Button
              testID={`${prefix()}-item-${it().id}`}
              onPress={() => {
                if (props.onSelectCandidate) props.onSelectCandidate(it());
                else props.onSelect(it().handle);
              }}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 6,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
                <Icon
                  name={it().kind === "employee" ? "bot" : it().kind === "squad" ? "users" : "circle-user"}
                  size={12}
                  color={tokens().accentBg}
                />
                <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                  {`@${it().handle}`}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 13,
                    color: tokens().textSecondary,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {it().label}
                </Text>
              </View>
              <Text style={{ fontSize: 12, color: tokens().textTertiary }}>
                {tr(
                  it().kind === "employee"
                    ? "team.mention.employee"
                    : it().kind === "squad"
                      ? "team.mention.squad"
                      : "team.mention.member",
                )}
              </Text>
            </Button>
          )}
        </Each>
      </View>
    </If>
  );
}
