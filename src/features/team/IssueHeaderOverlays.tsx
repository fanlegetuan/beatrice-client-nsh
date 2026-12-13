import { Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { deleteActiveIssueAction, patchActiveIssue } from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamIssueDetail } from "../../transport/types";
import {
  ISSUE_SIDEBAR_SECTION_IDS,
  canArchiveIssue,
  issueSidebarLayout,
  moveIssueSidebarSection,
  resetIssueSidebarLayoutPref,
  revisionConflictRows,
  toggleIssueSidebarSection,
  type EditableIssueTextField,
  type IssueFindHit,
  type IssueSidebarSectionId,
} from "./issueDetailModel";

function sidebarSectionLabelKey(id: IssueSidebarSectionId): string {
  return `team.detail.sidebar.${id}`;
}

/** Side-by-side Server vs Local diff box matching upstream `RevisionConflict.tsx`. */
export function RevisionConflictCompare(props: {
  field: EditableIssueTextField;
  serverValue: string;
  localValue: string;
  onUseServer: () => void;
  onKeepLocal: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const rows = () => revisionConflictRows(props.serverValue, props.localValue);

  return (
    <View
      testID={`team-revision-conflict-${props.field}`}
      style={{
        padding: SPACE["3"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("warning-fg", tokens().warning),
        backgroundColor: themeColor("warning-bg-soft", tokens().surfaceElevated),
        gap: SPACE["2"],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
        <Icon name="triangle-alert" size={14} color={themeColor("warning-fg", tokens().warning)} />
        <Text
          style={{
            fontSize: FONT.xs,
            fontWeight: WEIGHT.semibold,
            color: themeColor("text-primary", tokens().textPrimary),
            flex: 1,
          }}
        >
          {tr(props.field === "title" ? "team.revision.compareTitle" : "team.revision.compareDescription")}
        </Text>
      </View>

      <View
        style={{
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("surface", tokens().surface),
          overflow: "hidden",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            borderBottomWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
          }}
        >
          <View style={{ flex: 1, paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}>
            <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.revision.serverVersion")}
            </Text>
          </View>
          <View
            style={{
              flex: 1,
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderLeftWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.revision.localVersion")}
            </Text>
          </View>
        </View>

        <Each of={rows()} key="index">
          {(row) => (
            <View style={{ flexDirection: "row" }}>
              <View
                style={{
                  flex: 1,
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["0.5"],
                  backgroundColor: row().server?.changed
                    ? themeColor("diff-del-bg", tokens().surfaceElevated)
                    : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT.xs,
                    color: row().server?.changed
                      ? themeColor("diff-del-fg", tokens().destructive)
                      : themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {row().server?.text ?? ""}
                </Text>
              </View>
              <View
                style={{
                  flex: 1,
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["0.5"],
                  borderLeftWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: row().local?.changed
                    ? themeColor("diff-add-bg", tokens().surfaceElevated)
                    : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT.xs,
                    color: row().local?.changed
                      ? themeColor("diff-add-fg", tokens().success)
                      : themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {row().local?.text ?? ""}
                </Text>
              </View>
            </View>
          )}
        </Each>
      </View>

      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE["2"] }}>
        <Button
          testID={`team-revision-use-server-${props.field}`}
          onPress={props.onUseServer}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.revision.useServer")}
          </Text>
        </Button>
        <Button
          testID={`team-revision-keep-local-${props.field}`}
          onPress={props.onKeepLocal}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1"],
            borderRadius: RADIUS.md,
            backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
          }}
        >
          <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.revision.keepLocal")}
          </Text>
        </Button>
      </View>
    </View>
  );
}

/** Upstream `IssueFind.tsx` in-page search bar. */
export function IssueFindBar(props: {
  query: () => string;
  activeHit: () => { hit: IssueFindHit; index: number; total: number } | null;
  onChangeQuery: (q: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="team-issue-find-bar"
      style={{
        padding: SPACE["2"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
        gap: SPACE["1.5"],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
        <Icon name="search" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
        <View style={{ flex: 1 }}>
          <Input
            testID="team-issue-find-input"
            value={props.query()}
            placeholder={tr("team.detail.findPlaceholder")}
            onChange={({ value }) => props.onChangeQuery(value)}
            onSubmit={props.onNext}
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
              backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
              fontSize: FONT["13"],
              color: themeColor("text-primary", tokens().textPrimary),
            }}
          />
        </View>
        <Text testID="team-issue-find-count" style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {props.activeHit()
            ? `${props.activeHit()!.index + 1} / ${props.activeHit()!.total}`
            : tr("team.detail.findNoMatches")}
        </Text>
        <Button
          testID="team-issue-find-prev"
          onPress={props.onPrev}
          style={{ padding: SPACE["1"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
        >
          <Icon name="chevron-up" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
        </Button>
        <Button
          testID="team-issue-find-next"
          onPress={props.onNext}
          style={{ padding: SPACE["1"], borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard) }}
        >
          <Icon name="chevron-down" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
        </Button>
        <Button testID="team-issue-find-close" onPress={props.onClose} style={{ padding: SPACE["1"] }}>
          <Icon name="x" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
        </Button>
      </View>
      <If when={props.activeHit()}>
        {(active) => (
          <View
            testID="team-issue-find-hit-preview"
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.sm,
              backgroundColor: themeColor("search-match-active-bg", tokens().warning),
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                color: themeColor("search-match-active-fg", tokens().accentFg),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {`[${active().hit.section}] ${active().hit.snippet}`}
            </Text>
          </View>
        )}
      </If>
    </View>
  );
}

/** Upstream `IssueSidebarLayout.tsx` customize popover (strictly excludes SVN). */
export function IssueSidebarCustomizePopover() {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="team-issue-sidebar-customize-popover"
      style={{
        padding: SPACE["2.5"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("popover", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
        gap: SPACE["1.5"],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
          {tr("team.detail.sidebarCustomize")}
        </Text>
        <Button
          testID="team-sidebar-sec-reset"
          onPress={() => void resetIssueSidebarLayoutPref()}
          style={{
            paddingHorizontal: SPACE["2"],
            paddingVertical: SPACE["0.5"],
            borderRadius: RADIUS.sm,
            backgroundColor: themeColor("surface-card-ivory", tokens().surfaceCard),
          }}
        >
          <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.detail.sidebarReset")}
          </Text>
        </Button>
      </View>
      <Each of={issueSidebarLayout().order} key={(id) => id}>
        {(secId, idx) => {
          const isLocked = () => secId() === "properties";
          const isShown = () => !issueSidebarLayout().hidden.includes(secId());
          return (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: SPACE["2"],
                paddingVertical: SPACE["0.5"],
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary), flex: 1 }}>
                {tr(sidebarSectionLabelKey(secId()))}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
                <Button
                  testID={`team-sidebar-sec-up-${secId()}`}
                  disabled={idx() === 0}
                  onPress={() => void moveIssueSidebarSection(secId(), -1)}
                  style={{ padding: SPACE["0.5"], opacity: idx() === 0 ? 0.35 : 1 }}
                >
                  <Icon name="arrow-up" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                </Button>
                <Button
                  testID={`team-sidebar-sec-down-${secId()}`}
                  disabled={idx() === ISSUE_SIDEBAR_SECTION_IDS.length - 1}
                  onPress={() => void moveIssueSidebarSection(secId(), 1)}
                  style={{
                    padding: SPACE["0.5"],
                    opacity: idx() === ISSUE_SIDEBAR_SECTION_IDS.length - 1 ? 0.35 : 1,
                  }}
                >
                  <Icon name="arrow-down" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                </Button>
                <Button
                  testID={`team-sidebar-sec-toggle-${secId()}`}
                  disabled={isLocked()}
                  onPress={() => void toggleIssueSidebarSection(secId(), !isShown())}
                  style={{
                    width: 28,
                    height: 16,
                    borderRadius: RADIUS.full,
                    paddingHorizontal: SPACE["0.5"],
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: isShown() ? "flex-end" : "flex-start",
                    opacity: isLocked() ? 0.45 : 1,
                    backgroundColor: isShown()
                      ? themeColor("switch-track-on", tokens().accentBg)
                      : themeColor("switch-track-off", tokens().borderDefault),
                  }}
                >
                  <View
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: RADIUS.full,
                      backgroundColor: isShown()
                        ? themeColor("switch-thumb-on", tokens().accentFg)
                        : themeColor("switch-thumb-off", tokens().surfaceElevated),
                    }}
                  />
                </Button>
              </View>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

/** Upstream `IssueActionsMenu.tsx` dropdown (Copy ID, Archive/Unarchive, Delete with confirm). */
export function IssueMoreMenu(props: {
  issue: () => TeamIssueDetail;
  onCopyIdentifier: () => void;
  onClose: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const archiveAllowed = () => canArchiveIssue(props.issue());
  return (
    <View
      testID="team-issue-more-menu"
      style={{
        padding: SPACE["1.5"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("popover", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
        gap: SPACE["1"],
      }}
    >
      <Button
        testID="team-issue-copy-id-btn"
        onPress={() => {
          props.onCopyIdentifier();
          props.onClose();
        }}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          paddingHorizontal: SPACE["2"],
          paddingVertical: SPACE["1.5"],
          borderRadius: RADIUS.md,
        }}
      >
        <Icon name="copy" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
        <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
          {tr("team.detail.copyIdentifier")}
        </Text>
      </Button>
      <Button
        testID="team-issue-archive-btn"
        disabled={!archiveAllowed()}
        tooltip={!archiveAllowed() ? beatriceTooltip(tr("team.detail.archiveTerminalOnly")) : undefined}
        onPress={async () => {
          if (!archiveAllowed()) return;
          props.onClose();
          try {
            await patchActiveIssue({ archived: !props.issue().archived_at });
          } catch (err) {
            reportSilentError("team.issueDetail.archive", err);
            showToast({
              title: `${tr("team.detail.saveFailed")}: ${err instanceof Error ? err.message : String(err)}`,
              tone: "error",
            });
          }
        }}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          paddingHorizontal: SPACE["2"],
          paddingVertical: SPACE["1.5"],
          borderRadius: RADIUS.md,
          opacity: archiveAllowed() ? 1 : 0.45,
        }}
      >
        <Icon
          name={props.issue().archived_at ? "archive-restore" : "archive"}
          size={12}
          color={themeColor("text-secondary", tokens().textSecondary)}
        />
        <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
          {props.issue().archived_at ? tr("team.detail.unarchive") : tr("team.detail.archive")}
        </Text>
      </Button>
      <Button
        testID="team-issue-delete-btn"
        onPress={async () => {
          props.onClose();
          const target = props.issue();
          const ok = await requestConfirm({
            testID: "confirm-dialog",
            title: tr("team.detail.deleteTitle"),
            description: tr("team.detail.deleteDescription"),
            destructive: true,
          });
          if (!ok) return;
          const deleted = await deleteActiveIssueAction(target.id);
          if (deleted) {
            showToast({ title: trVars("team.detail.deleted", { id: target.identifier }), tone: "info" });
          }
        }}
        hoverStyle={{ backgroundColor: themeColor("error-bg", tokens().surfaceHover) }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          paddingHorizontal: SPACE["2"],
          paddingVertical: SPACE["1.5"],
          borderRadius: RADIUS.md,
        }}
      >
        <Icon name="trash-2" size={12} color={themeColor("destructive", tokens().destructive)} />
        <Text style={{ fontSize: FONT["13"], color: themeColor("destructive", tokens().destructive) }}>
          {tr("team.detail.delete")}
        </Text>
      </Button>
    </View>
  );
}
