import { mount, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { CenteredState } from "../../features/right-sidebar/CenteredState";
import { TabBodyErrorBoundary } from "../../features/right-sidebar/TabBodyErrorBoundary";

function CrashableBody(props: { shouldThrow: () => boolean; tabId: () => string }) {
  return (
    <View testID={`harness-body-${props.tabId()}`}>
      <Text>
        {(() => {
          if (props.shouldThrow()) {
            throw new Error(`boom:${props.tabId()}`);
          }
          return `ok:${props.tabId()}`;
        })()}
      </Text>
    </View>
  );
}

export default function RightSidebarChromeHarness() {
  const tabId = signal("diff");
  const shouldThrow = signal(false);
  const actionClicks = signal(0);

  return (
    <View testID="rsb-chrome-harness" style={{ flex: 1, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <Button testID="harness-trigger-crash" onPress={() => shouldThrow.set(true)}>
          <Text>Crash</Text>
        </Button>
        <Button testID="harness-disarm-crash" onPress={() => shouldThrow.set(false)}>
          <Text>Disarm</Text>
        </Button>
        <Button
          testID="harness-switch-tab"
          onPress={() => {
            shouldThrow.set(false);
            tabId.set(tabId() === "diff" ? "files" : "diff");
          }}
        >
          <Text>Switch</Text>
        </Button>
      </View>

      <View style={{ flex: 1, minHeight: 160 }}>
        <TabBodyErrorBoundary tabId={tabId()} tabKind={tabId()}>
          <CrashableBody shouldThrow={shouldThrow} tabId={tabId} />
        </TabBodyErrorBoundary>
      </View>

      <View style={{ height: 140 }}>
        <CenteredState
          testID="harness-centered-state"
          icon="folder-tree"
          label="No items"
          detail="CenteredState detail copy"
          actionLabel={`Retry (${actionClicks()})`}
          onAction={() => actionClicks.set(actionClicks() + 1)}
        />
      </View>
    </View>
  );
}

mount(() => <RightSidebarChromeHarness />);
