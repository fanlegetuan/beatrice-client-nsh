/**
 * WorktreeCreatingOverlay — Composer replacement mask shown while a new session's managed
 * Git worktree is being created in the background.
 *
 * Ported from upstream `components/new-chat/WorktreeCreatingOverlay.tsx`:
 *   - Container: `h-[90px]`, `RADIUS.xl` (12px), `px-4`, `content-area` background,
 *     `1px solid sidebar-border`.
 *   - Left: `32×32` circle (`sidebar-item-hover`) containing `16px` spinner (`workingdir-icon`),
 *     paired with heading (`14px medium`, `msg-assistant-text`) and branch subtitle
 *     (`12px normal`, `workingdir-text`).
 *   - Right: `32×32` invisible spacer keeping visual balance symmetric.
 */
import { Text, View } from "nsh";
import { tr, trVars } from "../../i18n";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Spinner } from "../Spinner";

export interface WorktreeCreatingOverlayProps {
  /** Target managed branch name currently being created. */
  branchName: () => string;
  testID?: string;
}

export function WorktreeCreatingOverlay(props: WorktreeCreatingOverlayProps) {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID={props.testID ?? "worktree-creating-overlay"}
      role="summary"
      accessibilityLiveRegion="polite"
      accessibilityLabel={tr("newChat.worktreeCreatingOverlay.heading")}
      style={{
        width: "100%",
        height: 90,
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("sidebar-border", tokens().borderDefault),
        backgroundColor: themeColor("content-area", tokens().surfaceCard),
        paddingHorizontal: SPACE["4"],
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SPACE["3"],
      }}
    >
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2.5"],
        }}
      >
        <View
          style={{
            width: SPACE["8"],
            height: SPACE["8"],
            borderRadius: RADIUS.full,
            backgroundColor: themeColor("sidebar-item-hover", tokens().surfaceHover),
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <Spinner
            testID="worktree-creating-spinner"
            size={16}
            color={themeColor("workingdir-icon", tokens().textSecondary)}
          />
        </View>

        <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
          <Text
            style={{
              fontSize: FONT.sm,
              fontWeight: WEIGHT.medium,
              lineHeight: 18,
              color: themeColor("msg-assistant-text", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {tr("newChat.worktreeCreatingOverlay.heading")}
          </Text>
          <Text
            style={{
              fontSize: FONT.xs,
              fontWeight: WEIGHT.normal,
              lineHeight: 16,
              color: themeColor("workingdir-text", tokens().textSecondary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {trVars("newChat.worktreeCreatingOverlay.subtitle", { branch: props.branchName() })}
          </Text>
        </View>
      </View>

      {/* Symmetric spacer preserving left-aligned visual center (WorktreeCreatingOverlay.tsx:64). */}
      <View style={{ width: SPACE["8"], height: SPACE["8"], flexShrink: 0 }} />
    </View>
  );
}
