import { Scroll, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { activeSession, selectSoloSession, sessions } from "../../state/appStore";
import {
  branchTreeModalOpen,
  buildSessionBranchTree,
  sessionLineageMap,
  type SessionBranchNode,
} from "../../state/soloInteractionStore";
import { activeTheme } from "../../theme/themeStore";

function flattenBranchNodes(root: SessionBranchNode): SessionBranchNode[] {
  const out: SessionBranchNode[] = [root];
  for (const child of root.children) {
    out.push(...flattenBranchNodes(child));
  }
  return out;
}

/** Modal displaying recursive parent -> forked child Solo session branch tree. */
export function SessionBranchTreeModal() {
  const tokens = () => activeTheme().tokens;
  const flatNodes = () => {
    const cur = activeSession();
    if (!cur) return [];
    const root = buildSessionBranchTree(sessions(), sessionLineageMap(), cur.id);
    return root ? flattenBranchNodes(root) : [];
  };

  return (
    <If when={branchTreeModalOpen()}>
      <View
        testID="solo-branch-tree-modal"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0,0,0,0.48)",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          zIndex: 60,
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 460,
            maxHeight: 420,
            padding: 16,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceElevated,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name="git-branch" size={15} color={tokens().accentBg} />
              <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("solo.branchTree.title")}
              </Text>
            </View>
            <Button
              testID="solo-branch-tree-close"
              onPress={() => branchTreeModalOpen.set(false)}
              style={{ padding: 4 }}
            >
              <Icon name="x" size={14} color={tokens().textSecondary} />
            </Button>
          </View>

          <Scroll style={{ flex: 1, minHeight: 80 }}>
            <View style={{ gap: 6 }}>
              <Each of={flatNodes()} key={(n) => n.session.id}>
                {(node) => {
                  const isCurrent = () => activeSession()?.id === node().session.id;
                  return (
                    <Button
                      testID={`solo-branch-node-${node().session.id}`}
                      onPress={() => {
                        selectSoloSession(node().session.id);
                        branchTreeModalOpen.set(false);
                      }}
                      style={{
                        marginLeft: Math.min(node().depth * 18, 72),
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: isCurrent() ? tokens().accentBg : tokens().borderSubtle,
                        backgroundColor: isCurrent() ? tokens().accentSoft : tokens().surfaceCard,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: isCurrent() ? "700" : "500",
                            color: tokens().textPrimary,
                            numberOfLines: 1,
                            textOverflow: "ellipsis",
                          }}
                        >
                          {node().session.title}
                        </Text>
                        <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                          {`${node().session.engine} · ${node().session.model}`}
                        </Text>
                      </View>
                      <If when={isCurrent()}>
                        <Text style={{ fontSize: 11, fontWeight: "700", color: tokens().accentBg }}>
                          {tr("solo.branchTree.current")}
                        </Text>
                      </If>
                    </Button>
                  );
                }}
              </Each>
            </View>
          </Scroll>
        </View>
      </View>
    </If>
  );
}
