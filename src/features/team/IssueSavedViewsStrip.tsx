/**
 * Saved Issue Views strip (`SavedViews`) aligned with upstream:
 *   - `client/apps/desktop/src/renderer/features/team/issue-views/SavedViews.tsx`
 * Preserves existing testIDs (`team-saved-views-bar`, `team-saved-view-*`,
 * `team-saved-view-new-btn`, `team-saved-view-name-input`, `team-saved-view-save-submit`).
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { beatriceTooltip, requestConfirm, showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  createSavedViewAction,
  deleteSavedViewAction,
  renameSavedViewAction,
  savedIssueViews,
  updateSavedViewAction,
} from "../../state/teamP1Store";
import { togglePinTeamItem } from "../../state/teamStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SavedIssueViewRecord } from "../../transport/teamP1Client";
import { toWireSavedViewConfig, type IssueViewConfig, type MyIssuesScope } from "./issueViewsModel";

export interface IssueSavedViewsStripProps {
  isMyIssues: boolean;
  myScope: MyIssuesScope;
  config: IssueViewConfig;
  activeSavedView: SavedIssueViewRecord | null;
  savedViewDirty: boolean;
  onSelectSavedView: (view: SavedIssueViewRecord | null) => void;
  onSavedViewUpdated: (view: SavedIssueViewRecord) => void;
}

export function IssueSavedViewsStrip(props: IssueSavedViewsStripProps) {
  const tokens = () => activeTheme().tokens;
  const creatingView = signal(false);
  const viewNameDraft = signal("");
  // Upstream SavedViews.tsx:31: defaults to personal (shared=false).
  const viewShared = signal(false);
  const renamingId = signal<string | null>(null);
  const renameDraft = signal("");

  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const scopedViews = () => {
    const expectedScope = props.isMyIssues ? "my" : "issues";
    return savedIssueViews().filter((v) => (v.config?.scope ?? "issues") === expectedScope);
  };

  async function handleSaveNewView(): Promise<void> {
    const name = viewNameDraft().trim();
    const sp = spId();
    if (!name || !sp) return;
    try {
      const wireCfg = toWireSavedViewConfig(props.config, {
        scope: props.isMyIssues ? "my" : "issues",
        my_scope: props.isMyIssues ? props.myScope : undefined,
      });
      const created = await createSavedViewAction(
        connectionMode(),
        credentials(),
        sp,
        name,
        !props.isMyIssues && viewShared(),
        wireCfg,
        refreshCurrentCredentials,
      );
      viewNameDraft.set("");
      creatingView.set(false);
      if (created) props.onSavedViewUpdated(created);
      showToast({ title: `${tr("team.p1.savedViewCreated")}: ${name}`, tone: "success" });
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  async function handleUpdateActiveView(): Promise<void> {
    const active = props.activeSavedView;
    if (!active) return;
    try {
      const wireCfg = toWireSavedViewConfig(props.config, {
        scope: props.isMyIssues ? "my" : "issues",
        my_scope: props.isMyIssues ? props.myScope : undefined,
      });
      const updated = await updateSavedViewAction(
        connectionMode(),
        credentials(),
        active,
        { config: wireCfg },
        refreshCurrentCredentials,
      );
      props.onSavedViewUpdated(updated);
      showToast({ title: tr("team.issues.saved.updated"), tone: "success" });
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      const msg =
        status === 409 || (err instanceof Error && /409|conflict/i.test(err.message))
          ? tr("team.issues.saved.conflict")
          : err instanceof Error
            ? err.message
            : tr("team.inbox.toast.actionFailed");
      showToast({ title: msg, tone: "error" });
    }
  }

  async function handleConfirmRename(view: SavedIssueViewRecord): Promise<void> {
    const nextName = renameDraft().trim();
    if (!nextName) return;
    try {
      await renameSavedViewAction(connectionMode(), credentials(), view, nextName, refreshCurrentCredentials);
      renamingId.set(null);
      renameDraft.set("");
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  async function handleDeleteView(view: SavedIssueViewRecord): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: tr("team.issues.saved.delete"),
      description: view.name,
      destructive: true,
    });
    if (!ok) return;
    if (props.activeSavedView?.id === view.id) props.onSelectSavedView(null);
    try {
      await deleteSavedViewAction(connectionMode(), credentials(), view.id, refreshCurrentCredentials);
    } catch (err) {
      showToast({ title: err instanceof Error ? err.message : tr("team.inbox.toast.actionFailed"), tone: "error" });
    }
  }

  return (
    <View
      testID="team-saved-views-bar"
      style={{
        paddingHorizontal: SPACE["4"],
        paddingVertical: SPACE["1.5"],
        borderBottomWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: SPACE["1.5"],
      }}
    >
      <Icon name="layers" size={12} color={themeColor("text-tertiary", tokens().textTertiary)} />
      <Button
        testID="team-saved-view-all"
        onPress={() => props.onSelectSavedView(null)}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={{
          height: 24,
          paddingHorizontal: SPACE["2"],
          borderRadius: RADIUS.full,
          backgroundColor: !props.activeSavedView ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
          justifyContent: "center",
        }}
      >
        <Text
          style={{
            fontSize: FONT["11"],
            fontWeight: !props.activeSavedView ? WEIGHT.medium : WEIGHT.normal,
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {tr("team.issues.saved.all")}
        </Text>
      </Button>

      <Each of={scopedViews()} key={(v) => v.id}>
        {(view) => {
          const active = () => props.activeSavedView?.id === view().id;
          return (
            <View
              testID={`team-saved-view-${view().id}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                height: 24,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: active()
                  ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                  : themeColor("border-default", tokens().borderDefault),
                backgroundColor: active()
                  ? themeColor("surface-chip", tokens().accentSoft)
                  : themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <If
                when={renamingId() === view().id}
                else={
                  <>
                    <If when={view().shared}>
                      <Icon name="users" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    </If>
                    <Button onPress={() => props.onSelectSavedView(view())}>
                      <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                        {view().name}
                      </Text>
                    </Button>
                    <Button
                      testID={`team-saved-view-pin-${view().id}`}
                      tooltip={beatriceTooltip(tr("team.issues.saved.pin"))}
                      onPress={() =>
                        void togglePinTeamItem(
                          { id: view().id, identifier: "VIEW", title: view().name, item_type: "view" },
                          {
                            mode: connectionMode(),
                            creds: credentials(),
                            spaceId: spId(),
                            refreshToken: refreshCurrentCredentials,
                          },
                        )
                      }
                      style={{ padding: 1 }}
                    >
                      <Icon name="pin" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    </Button>
                    <Button
                      testID={`team-saved-view-rename-${view().id}`}
                      onPress={() => {
                        renamingId.set(view().id);
                        renameDraft.set(view().name);
                      }}
                      style={{ padding: 1 }}
                    >
                      <Icon name="pencil" size={9} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    </Button>
                    <Button
                      testID={`team-saved-view-del-${view().id}`}
                      onPress={() => void handleDeleteView(view())}
                      style={{ padding: 1 }}
                    >
                      <Icon name="x" size={10} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    </Button>
                  </>
                }
              >
                <View style={{ width: 96 }}>
                  <Input
                    testID={`team-saved-view-rename-input-${view().id}`}
                    value={renameDraft()}
                    onChange={({ value }) => renameDraft.set(value)}
                    onSubmit={() => void handleConfirmRename(view())}
                    style={{
                      height: 20,
                      paddingHorizontal: 4,
                      borderRadius: RADIUS.sm,
                      borderWidth: 1,
                      borderColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                      backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                      fontSize: FONT["11"],
                      color: themeColor("text-primary", tokens().textPrimary),
                    }}
                  />
                </View>
                <Button
                  testID={`team-saved-view-rename-save-${view().id}`}
                  onPress={() => void handleConfirmRename(view())}
                  style={{ padding: 1 }}
                >
                  <Icon name="check" size={10} color={themeColor("accent-cta-bg-pure", tokens().accentBg)} />
                </Button>
              </If>
            </View>
          );
        }}
      </Each>

      <If when={Boolean(props.activeSavedView) && props.savedViewDirty}>
        <Button
          testID="team-saved-view-update-btn"
          onPress={() => void handleUpdateActiveView()}
          style={{
            height: 24,
            paddingHorizontal: SPACE["2"],
            borderRadius: RADIUS.md,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.issues.saved.update")}
          </Text>
        </Button>
      </If>

      <If
        when={creatingView()}
        else={
          <Button
            testID="team-saved-view-new-btn"
            onPress={() => creatingView.set(true)}
            hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
            style={{
              height: 24,
              paddingHorizontal: SPACE["2"],
              borderRadius: RADIUS.full,
              backgroundColor: themeColor("surface-chip", tokens().accentSoft),
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
              {`+ ${tr("team.p1.saveView")}`}
            </Text>
          </Button>
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
          <View style={{ width: 132 }}>
            <Input
              testID="team-saved-view-name-input"
              value={viewNameDraft()}
              placeholder={tr("team.p1.viewNamePlaceholder")}
              onChange={({ value }) => viewNameDraft.set(value)}
              onSubmit={() => void handleSaveNewView()}
              style={{
                height: 24,
                paddingHorizontal: SPACE["1.5"],
                borderRadius: RADIUS.sm,
                borderWidth: 1,
                borderColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
                fontSize: FONT["11"],
                color: themeColor("text-primary", tokens().textPrimary),
              }}
            />
          </View>
          <If when={!props.isMyIssues}>
            <Button
              testID="team-saved-view-share-toggle"
              tooltip={beatriceTooltip(tr("team.issues.saved.shareWithTeam"))}
              onPress={() => viewShared.set(!viewShared())}
              style={{
                height: 24,
                paddingHorizontal: SPACE["1.5"],
                borderRadius: RADIUS.sm,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: viewShared() ? themeColor("surface-chip", tokens().accentSoft) : "transparent",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                {viewShared() ? tr("team.issues.saved.team") : tr("team.issues.saved.personal")}
              </Text>
            </Button>
          </If>
          <Button
            testID="team-saved-view-save-submit"
            onPress={() => void handleSaveNewView()}
            style={{
              height: 24,
              paddingHorizontal: SPACE["2"],
              borderRadius: RADIUS.sm,
              backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: FONT["11"], fontWeight: WEIGHT.medium, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
              {tr("team.settings.save")}
            </Text>
          </Button>
          <Button onPress={() => creatingView.set(false)} style={{ padding: 2 }}>
            <Icon name="x" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
          </Button>
        </View>
      </If>
    </View>
  );
}
