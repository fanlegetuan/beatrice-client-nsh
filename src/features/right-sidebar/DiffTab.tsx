import { Text, View } from "nsh";
import { Button, DiffView } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import { refreshReviewEvidence, reviewDiffScope, reviewEvidence } from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";

/** Right Sidebar Git Diff review tab showing unstaged and staged evidence. */
export function DiffTab() {
  const tokens = () => activeTheme().tokens;
  const activeDiffPatch = () => {
    const ev = reviewEvidence();
    return reviewDiffScope() === "staged" ? ev.stagedDiff : ev.unstagedDiff;
  };

  return (
    <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <If when={Boolean(reviewEvidence().branch)}>
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: tokens().accentBg,
                paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 4,
                backgroundColor: tokens().accentSoft,
              }}
            >
              {reviewEvidence().branch}
            </Text>
          </If>
          <Button
            testID="rsb-diff-unstaged-btn"
            onPress={() => reviewDiffScope.set("unstaged")}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor:
                reviewDiffScope() === "unstaged" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
              {`${tr("rsb.diffUnstaged")} (${reviewEvidence().unstagedFiles.length})`}
            </Text>
          </Button>
          <Button
            testID="rsb-diff-staged-btn"
            onPress={() => reviewDiffScope.set("staged")}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor:
                reviewDiffScope() === "staged" ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
              {`${tr("rsb.diffStaged")} (${reviewEvidence().stagedFiles.length})`}
            </Text>
          </Button>
        </View>
        <Button
          testID="rsb-diff-refresh-btn"
          onPress={() => {
            void refreshReviewEvidence();
          }}
          style={{
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: tokens().surfaceCard,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
          }}
        >
          <Icon name="refresh-cw" size={12} color={tokens().textSecondary} />
          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("rsb.refresh")}</Text>
        </Button>
      </View>

      <If
        when={Boolean(activeDiffPatch().trim())}
        else={
          <View
            testID="right-sidebar-diff-empty"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary, textAlign: "center" }}>
              {reviewEvidence().disabledReason || tr("rsb.diffClean")}
            </Text>
          </View>
        }
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderSubtle,
            overflow: "hidden",
          }}
        >
          <DiffView
            testID="right-sidebar-diff"
            patch={activeDiffPatch()}
            layout="unified"
            style={{ flex: 1 }}
          />
        </View>
      </If>
    </View>
  );
}
