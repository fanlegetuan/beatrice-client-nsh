import { Scroll, Text, View } from "nsh";
import {
  Button,
  RichEditor,
  Select,
  StarterKit,
  TextView,
  createRichEditor,
  markdown,
  toggleList,
  toggleMark,
  type SelectItem,
} from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeIssue,
  activeSpaceId,
  assignActiveIssue,
  patchActiveIssue,
  postTeamComment,
  teamCommentComposing,
} from "../../state/appStore";
import { pinnedTeamItems, togglePinTeamItem } from "../../state/teamStore";
import { getSpaceCatalog, resolveActorName } from "../../team/spaceCatalog";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamIssueSummary } from "../../transport/types";

const STATUS_ITEMS: SelectItem[] = [
  { value: "Open", title: "Open" },
  { value: "In Progress", title: "In Progress" },
  { value: "In Review", title: "In Review" },
  { value: "Done", title: "Done" },
];

const PRIORITY_ITEMS: SelectItem[] = [
  { value: "urgent", title: "Urgent" },
  { value: "high", title: "High" },
  { value: "medium", title: "Medium" },
  { value: "low", title: "Low" },
];

export function IssueDetailPane() {
  const tokens = () => activeTheme().tokens;
  const commentEditor = createRichEditor({
    extensions: [StarterKit],
    plugins: [markdown()],
  });

  const mentionCandidates = () => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => e.display_name || e.name),
      ...Object.values(cat.members).map((m) => m.display_name || m.name),
    ].slice(0, 4);
  };

  async function handlePostComment(): Promise<void> {
    const md = commentEditor.getMarkdown().trim() || commentEditor.getText().trim();
    if (!md) return;
    await postTeamComment(md);
    commentEditor.setContent("", "markdown");
  }

  const popupStyle = () => ({
    backgroundColor: tokens().surfaceElevated,
    borderWidth: 1,
    borderColor: tokens().borderDefault,
    borderRadius: 8,
    padding: 4,
  });

  const itemStyle = () => ({
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    fontSize: 11,
    color: tokens().textPrimary,
  });

  const assigneeItems = (): SelectItem[] => {
    const cat = getSpaceCatalog(activeSpaceId());
    return [
      ...Object.values(cat.employees).map((e) => ({
        value: `employee:${e.id}`,
        title: `${e.display_name || e.name} (数字员工)`,
      })),
      ...Object.values(cat.members).map((m) => ({
        value: `member:${m.id}`,
        title: m.display_name || m.name,
      })),
      ...Object.values(cat.squads).map((s) => ({
        value: `squad:${s.id}`,
        title: `${s.name} (小队)`,
      })),
    ];
  };

  function renderPillTrigger(label: string) {
    return (
      <View
        style={{
          height: 26,
          paddingHorizontal: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: tokens().surfaceCard,
        }}
      >
        <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{label}</Text>
        <Icon name="chevron-down" size={11} color={tokens().textTertiary} />
      </View>
    );
  }

  return (
    <Scroll style={{ flex: 1, minHeight: 0, padding: 18 }}>
      <If when={activeIssue()}>
        {(issue) => (
          <View testID="team-issue-detail" style={{ gap: 14, maxWidth: 800 }}>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                  {`${issue().identifier} · ${resolveActorName(
                    issue().space_id || activeSpaceId(),
                    issue().assignee_type ?? "member",
                    issue().assignee_id,
                    issue().assignee_name,
                  )}`}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <Select
                    testID="team-issue-assignee-select"
                    items={assigneeItems()}
                    value={`${issue().assignee_type ?? "member"}:${issue().assignee_id ?? ""}`}
                    onChange={({ value }) => {
                      if (!value) return;
                      const [kind, ...rest] = value.split(":");
                      const id = rest.join(":");
                      const aType = kind === "employee" || kind === "squad" ? kind : "member";
                      const title =
                        assigneeItems().find((it) => it.value === value)?.title ?? id;
                      void assignActiveIssue(id, aType, title);
                    }}
                    offset={4}
                    popupStyle={popupStyle()}
                    itemStyle={itemStyle()}
                    trigger={renderPillTrigger(
                      resolveActorName(
                        issue().space_id || activeSpaceId(),
                        issue().assignee_type ?? "member",
                        issue().assignee_id,
                        issue().assignee_name,
                      ),
                    )}
                  />
                  <Select
                    testID="team-issue-status-select"
                    items={STATUS_ITEMS}
                    value={issue().status_name}
                    onChange={({ value }) => {
                      if (value) void patchActiveIssue({ status_name: value });
                    }}
                    offset={4}
                    popupStyle={popupStyle()}
                    itemStyle={itemStyle()}
                    trigger={renderPillTrigger(issue().status_name)}
                  />
                  <Select
                    testID="team-issue-priority-select"
                    items={PRIORITY_ITEMS}
                    value={issue().priority}
                    onChange={({ value }) => {
                      if (value) {
                        void patchActiveIssue({ priority: value as TeamIssueSummary["priority"] });
                      }
                    }}
                    offset={4}
                    popupStyle={popupStyle()}
                    itemStyle={itemStyle()}
                    trigger={renderPillTrigger(issue().priority)}
                  />
                  <Button
                    testID="team-issue-pin-btn"
                    tooltip={beatriceTooltip(tr("tooltip.pinSession"))}
                    onPress={() =>
                      togglePinTeamItem({
                        id: issue().id,
                        identifier: issue().identifier,
                        title: issue().title,
                      })
                    }
                    style={{
                      height: 26,
                      width: 26,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().borderDefault,
                      backgroundColor: tokens().surfaceCard,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Icon
                      name="pin"
                      size={12}
                      color={
                        pinnedTeamItems().some((p) => p.id === issue().id)
                          ? tokens().warning
                          : tokens().textTertiary
                      }
                    />
                  </Button>
                </View>
              </View>
              <Text style={{ fontSize: 18, fontWeight: "700", color: tokens().textPrimary }}>
                {issue().title}
              </Text>
            </View>

            <View
              style={{
                padding: 14,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: withBackdropAlpha(tokens().surfaceCard, wallpaperMode(), "eb"),
              }}
            >
              <TextView
                markdown={issue().description}
                options={{ math: true, alerts: true }}
                selectable
              />
            </View>

            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                {tr("team.comments")}
              </Text>
              <Each of={issue().comments} key={(c) => c.id}>
                {(comment) => (
                  <View
                    testID={`team-comment-${comment().id}`}
                    style={{
                      padding: 12,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                      backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                        {resolveActorName(
                          issue().space_id || activeSpaceId(),
                          comment().author_type,
                          comment().author_id,
                          comment().author_name,
                        )}
                      </Text>
                      <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
                        {comment().created_at}
                      </Text>
                    </View>
                    <TextView markdown={comment().content} selectable />
                  </View>
                )}
              </Each>
            </View>

            <View
              style={{
                padding: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: tokens().borderDefault,
                backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "f0"),
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textSecondary }}>
                  {tr("team.richEditor")}
                </Text>
                <View style={{ flexDirection: "row", gap: 4 }}>
                  <Button
                    testID="team-rich-bold"
                    onPress={() => commentEditor.run(toggleMark("bold"))}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 5,
                      backgroundColor: tokens().surfaceCard,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textPrimary }}>B</Text>
                  </Button>
                  <Button
                    testID="team-rich-italic"
                    onPress={() => commentEditor.run(toggleMark("italic"))}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 5,
                      backgroundColor: tokens().surfaceCard,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>I</Text>
                  </Button>
                  <Button
                    testID="team-rich-code"
                    onPress={() => commentEditor.run(toggleMark("code"))}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 5,
                      backgroundColor: tokens().surfaceCard,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{"</>"}</Text>
                  </Button>
                  <Button
                    testID="team-rich-list"
                    onPress={() => commentEditor.run(toggleList("bulletList", "listItem"))}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 5,
                      backgroundColor: tokens().surfaceCard,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>List</Text>
                  </Button>
                </View>
              </View>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={mentionCandidates()} key="index">
                  {(name, idx) => (
                    <Button
                      testID={`team-mention-chip-${idx()}`}
                      onPress={() => {
                        commentEditor.insertContent(`@${name()} `, "markdown");
                      }}
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 3,
                        borderRadius: 5,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceCard,
                      }}
                    >
                      <Text style={{ fontSize: 10, color: tokens().accentBg }}>{`@${name()}`}</Text>
                    </Button>
                  )}
                </Each>
                <Button
                  testID="team-slash-done-btn"
                  onPress={() => {
                    commentEditor.insertContent("/done ", "markdown");
                  }}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 5,
                    borderWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 10, color: tokens().textSecondary }}>/done</Text>
                </Button>
              </View>

              <If when={teamCommentComposing()}>
                <Text testID="team-ime-indicator" style={{ fontSize: 11, color: tokens().info }}>
                  {tr("solo.imeComposing")}
                </Text>
              </If>

              <View
                style={{
                  minHeight: 88,
                  padding: 8,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                }}
              >
                <RichEditor
                  testID="team-comment-editor"
                  editor={commentEditor}
                  placeholder={tr("team.commentPlaceholder")}
                  onCompositionChange={({ composing }) => teamCommentComposing.set(composing)}
                  style={{ minHeight: 72 }}
                />
              </View>

              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <Button
                  testID="team-comment-seed-btn"
                  onPress={() => {
                    commentEditor.insertContent("确认 Windows IME 与 RichEditor 验证通过", "markdown");
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: tokens().borderDefault,
                    backgroundColor: tokens().surfaceCard,
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>插入示例文案</Text>
                </Button>
                <Button
                  testID="team-comment-submit-btn"
                  onPress={() => {
                    void handlePostComment();
                  }}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    borderRadius: 7,
                    backgroundColor: tokens().accentBg,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.submitComment")}
                  </Text>
                </Button>
              </View>
            </View>
          </View>
        )}
      </If>
    </Scroll>
  );
}
