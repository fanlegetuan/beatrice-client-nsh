/**
 * Headless UI test harness for M6 Batch 1 Team Shell & Inbox components:
 *   - `TeamPinnedNav` (7 pins -> 5 preview cap, expand/collapse, type icons, private lock, unread dot, reorder & unpin)
 *   - `TeamUnreadBadge` (0 hidden, normal count, 99+ overflow, inverted styling)
 *   - `TeamEmptyState` & `TeamNoMatches` (filter/search/both reset labels, zero Create CTA)
 */
import { mount, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { TeamEmptyState, TeamNoMatches, TeamUnreadBadge } from "../../features/team/TeamNavBits";
import { TeamPinnedNav } from "../../features/team/TeamPinnedNav";
import type { TeamPinRecord } from "../../transport/types";

const INITIAL_PINS: TeamPinRecord[] = [
  { id: "iss-1", pin_id: "pin-1", item_type: "issue", identifier: "BEA-1", title: "First pinned issue", status: "in_progress", status_category: "started", unread: true },
  { id: "proj-2", pin_id: "pin-2", item_type: "project", identifier: "PRJ", title: "Secret Core Project", visibility: "private" },
  { id: "view-3", pin_id: "pin-3", item_type: "view", identifier: "VW", title: "High Priority Triage", view_scope: "issues" },
  { id: "iss-4", pin_id: "pin-4", item_type: "issue", identifier: "BEA-4", title: "Fourth pinned issue", status: "done", status_category: "done" },
  { id: "iss-5", pin_id: "pin-5", item_type: "issue", identifier: "BEA-5", title: "Fifth pinned issue", status: "todo" },
  { id: "iss-6", pin_id: "pin-6", item_type: "issue", identifier: "BEA-6", title: "Sixth hidden pin", status: "todo" },
  { id: "iss-7", pin_id: "pin-7", item_type: "issue", identifier: "BEA-7", title: "Seventh hidden pin", status: "todo" },
];

function HarnessRoot() {
  const pins = signal<TeamPinRecord[]>(INITIAL_PINS);
  const spaceId = signal("space-1");
  const selectedLog = signal("");
  const resetCount = signal(0);
  const hasFilters = signal(true);
  const hasSearch = signal(false);

  return (
    <View testID="m6-batch1-harness" style={{ width: "100%", height: "100%" }}>
      <Scroll style={{ flex: 1 }}>
        <View style={{ padding: 14, gap: 14 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
            <Button testID="harness-switch-space" onPress={() => spaceId.set(spaceId() === "space-1" ? "space-2" : "space-1")}>
              <Text>{`space:${spaceId()}`}</Text>
            </Button>
            <Button testID="harness-toggle-search-flag" onPress={() => hasSearch.set(!hasSearch())}>
              <Text>{`search:${hasSearch()}`}</Text>
            </Button>
            <Button testID="harness-toggle-filter-flag" onPress={() => hasFilters.set(!hasFilters())}>
              <Text>{`filters:${hasFilters()}`}</Text>
            </Button>
            <TeamUnreadBadge count={0} testID="harness-badge-zero" />
            <TeamUnreadBadge count={12} testID="harness-badge-12" />
            <TeamUnreadBadge count={142} inverted testID="harness-badge-cap" />
            <Text testID="harness-selected-log">{selectedLog()}</Text>
            <Text testID="harness-reset-count">{`resets:${resetCount()}`}</Text>
            <Text testID="harness-pin-order">{pins().map((p) => p.id).join(",")}</Text>
          </View>

          <View style={{ width: 240 }}>
            <TeamPinnedNav
              spaceId={spaceId()}
              pins={pins()}
              activeIssueId="iss-1"
              activeNavPage="issues"
              mode="demo"
              creds={null}
              onSelectPin={(p) => selectedLog.set(`selected:${p.item_type ?? "issue"}:${p.id}`)}
              onPinsChange={(next) => pins.set(next)}
            />
          </View>

          <TeamNoMatches
            title="没有符合筛选条件的通知"
            hasFilters={hasFilters()}
            hasSearch={hasSearch()}
            onReset={() => resetCount.set(resetCount() + 1)}
          />

          <TeamEmptyState
            testID="harness-empty-full"
            icon="inbox"
            title="暂无通知"
            hint="所有动态都会显示在这里"
          />
        </View>
      </Scroll>
    </View>
  );
}

mount(() => <HarnessRoot />);
