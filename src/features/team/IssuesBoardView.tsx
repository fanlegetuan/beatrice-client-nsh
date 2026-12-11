import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { tr } from "../../i18n";
import { activeIssueId, activeSpaceId, createIssueInActiveSpace, openIssue } from "../../state/appStore";
import {
  issueFilterPriority,
  issueSearchQuery,
  issueViewMode,
  spaceIssues,
} from "../../state/teamStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import type { TeamIssueViewMode } from "../../transport/types";

const VIEW_MODES: readonly { id: TeamIssueViewMode; key: string }[] = [
  { id: "board", key: "team.viewBoard" },
  { id: "list", key: "team.viewList" },
  { id: "table", key: "team.viewTable" },
];

const BOARD_STATUSES = ["Open", "In Progress", "In Review", "Done"] as const;
const PRIORITIES = ["all", "urgent", "high", "medium"] as const;

export function IssuesBoardView() {
  const tokens = () => activeTheme().tokens;
  const newTitleDraft = signal("");

  const filteredIssues = () => {
    const q = issueSearchQuery().trim().toLowerCase();
    const prio = issueFilterPriority();
    return spaceIssues().filter((it) => {
      if (prio !== "all" && it.priority !== prio) return false;
      if (q && !it.title.toLowerCase().includes(q) && !it.identifier.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  };

  async function handleCreate(): Promise<void> {
    const title = newTitleDraft().trim();
    if (!title) return;
    newTitleDraft.set("");
    await createIssueInActiveSpace(title, "medium");
  }

  return (
    <View
      testID="team-issues-pane"
      style={{
        width: 440,
        minWidth: 340,
        minHeight: 0,
        borderRightWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "d4"),
        padding: 12,
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Each of={VIEW_MODES} key={(m) => m.id}>
            {(m) => (
              <Button
                testID={`team-view-${m().id}`}
                onPress={() => issueViewMode.set(m().id)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor:
                    issueViewMode() === m().id ? tokens().accentSoft : tokens().surfaceCard,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().textPrimary }}>
                  {tr(m().key)}
                </Text>
              </Button>
            )}
          </Each>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Each of={PRIORITIES} key={(p) => p}>
            {(p) => (
              <Button
                testID={`team-filter-prio-${p()}`}
                onPress={() => issueFilterPriority.set(p())}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 3,
                  borderRadius: 5,
                  backgroundColor:
                    issueFilterPriority() === p() ? tokens().accentSoft : "transparent",
                }}
              >
                <Text style={{ fontSize: 10, color: tokens().textSecondary }}>{p()}</Text>
              </Button>
            )}
          </Each>
        </View>
      </View>

      <Input
        testID="team-issue-search"
        value={issueSearchQuery()}
        placeholder={tr("team.searchPlaceholder")}
        onChange={({ value }) => issueSearchQuery.set(value)}
        style={{
          paddingHorizontal: 9,
          paddingVertical: 6,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: tokens().chatInputBorder,
          backgroundColor: tokens().chatInputBg,
          fontSize: 12,
          color: tokens().textPrimary,
          placeholderColor: tokens().textTertiary,
        }}
      />

      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-issue-title"
            value={newTitleDraft()}
            placeholder={tr("team.newIssuePlaceholder")}
            onChange={({ value }) => newTitleDraft.set(value)}
            onSubmit={() => {
              void handleCreate();
            }}
            style={{
              paddingHorizontal: 9,
              paddingVertical: 6,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
              placeholderColor: tokens().textTertiary,
            }}
          />
        </View>
        <Button
          testID="team-new-issue-submit"
          onPress={() => {
            void handleCreate();
          }}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 7,
            backgroundColor: tokens().accentBg,
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
            {tr("team.newIssue")}
          </Text>
        </Button>
      </View>

      <Scroll style={{ flex: 1, minHeight: 0 }}>
        <If when={issueViewMode() === "board"}>
          <View testID="team-issues-board" style={{ gap: 10 }}>
            <Each of={BOARD_STATUSES} key={(st) => st}>
              {(st) => {
                const colItems = () => filteredIssues().filter((it) => it.status_name === st());
                return (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().textSecondary }}>
                      {`${st()} (${colItems().length})`}
                    </Text>
                    <Each of={colItems()} key={(it) => it.id}>
                      {(it) => (
                        <Button
                          testID={`team-issue-card-${it().id}`}
                          onPress={() => {
                            void openIssue(it().id);
                          }}
                          style={{
                            padding: 9,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor:
                              activeIssueId() === it().id ? tokens().accentBg : tokens().borderSubtle,
                            backgroundColor:
                              activeIssueId() === it().id ? tokens().accentSoft : tokens().surfaceCard,
                            alignItems: "flex-start",
                          }}
                        >
                          <View style={{ gap: 3 }}>
                            <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().accentBg }}>
                              {`${it().identifier} · ${it().priority}`}
                            </Text>
                            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                              {it().title}
                            </Text>
                          </View>
                        </Button>
                      )}
                    </Each>
                  </View>
                );
              }}
            </Each>
          </View>
        </If>

        <If when={issueViewMode() === "list"}>
          <View testID="team-issues-list" style={{ gap: 6 }}>
            <Each of={filteredIssues()} key={(it) => it.id}>
              {(it) => (
                <Button
                  testID={`team-issue-row-${it().id}`}
                  onPress={() => {
                    void openIssue(it().id);
                  }}
                  style={{
                    padding: 9,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor:
                      activeIssueId() === it().id ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: tokens().surfaceCard,
                    alignItems: "flex-start",
                  }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                    {`${it().identifier} [${it().status_name}] ${it().title}`}
                  </Text>
                </Button>
              )}
            </Each>
          </View>
        </If>

        <If when={issueViewMode() === "table"}>
          <View testID="team-issues-table" style={{ gap: 4 }}>
            <View
              style={{
                flexDirection: "row",
                paddingHorizontal: 8,
                paddingVertical: 6,
                borderBottomWidth: 1,
                borderColor: tokens().borderDefault,
              }}
            >
              <Text style={{ width: 64, fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>ID</Text>
              <Text style={{ flex: 1, fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>Title</Text>
              <Text style={{ width: 84, fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>Assignee</Text>
            </View>
            <Each of={filteredIssues()} key={(it) => it.id}>
              {(it) => (
                <Button
                  testID={`team-issue-tbl-${it().id}`}
                  onPress={() => {
                    void openIssue(it().id);
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 7,
                    borderBottomWidth: 1,
                    borderColor: tokens().borderSubtle,
                    backgroundColor:
                      activeIssueId() === it().id ? tokens().accentSoft : "transparent",
                  }}
                >
                  <View style={{ flexDirection: "row", width: "100%", alignItems: "center", gap: 6 }}>
                    <Text style={{ width: 64, fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                      {it().identifier}
                    </Text>
                    <Text style={{ flex: 1, fontSize: 11, color: tokens().textPrimary }}>
                      {it().title}
                    </Text>
                    <Text style={{ width: 84, fontSize: 10, color: tokens().textSecondary }}>
                      {resolveActorName(
                        it().space_id || activeSpaceId(),
                        it().assignee_type ?? "member",
                        it().assignee_id,
                        it().assignee_name,
                      )}
                    </Text>
                  </View>
                </Button>
              )}
            </Each>
          </View>
        </If>
      </Scroll>
    </View>
  );
}
