/**
 * Team Squads Directory (`M6:team/SquadsPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/SquadsPage.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/squads/squadData.ts`
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  createSquadInSpace,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { loadRealTeamDomain, spaceEmployees, spaceSquads, teamSquadsError } from "../../state/teamStore";
import {
  addSquadMemberAction,
  copySquadAction,
  removeSquadMemberAction,
} from "../../state/teamWaveCStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { deleteTeamSquad } from "../../transport/teamP2/orgSpaceApi";
import type { TeamSquadDetail } from "../../transport/types";
import { TeamEmptyState, TeamLoadErrorBanner, TeamNoMatches } from "./TeamNavBits";
import { SquadAndSkillP2Controls } from "./TeamOrgP2Panels";
import {
  SQUAD_COLUMNS,
  SQUAD_SCOPES,
  SQUAD_SORTS,
  SQUAD_SORT_DEFAULT_DIR,
  filterAndSortSquads,
  getSquadListView,
  saveSquadListView,
  squadScopeCounts,
  type SquadColumnKey,
  type SquadScope,
  type SquadSortField,
} from "./orgPagesModel";

function shortDate(raw: string | undefined): string {
  if (!raw) return "";
  return raw.slice(0, 10);
}

export function TeamSquadsView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
  const myUserId = () => credentials()?.userId || (connectionMode() === "demo" ? "usr-demo-1" : "");

  const scope = signal<SquadScope>("all");
  const displayOpen = signal(false);
  const newSquadName = signal("");

  const view = () => getSquadListView(currentSpaceId());
  const counts = () => squadScopeCounts(spaceSquads(), myUserId());
  const rows = () => filterAndSortSquads(spaceSquads(), scope(), view(), myUserId());
  const isColVisible = (col: SquadColumnKey) => !view().hidden.includes(col);
  const leaders = () => {
    const seen = new Map<string, string>();
    for (const s of spaceSquads()) {
      if (s.leader_id) {
        seen.set(
          s.leader_id,
          s.leader_name || resolveActorName(currentSpaceId(), "employee", s.leader_id, s.leader_id),
        );
      }
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  };

  function updateView(patch: Partial<ReturnType<typeof view>>): void {
    void saveSquadListView(currentSpaceId(), { ...view(), ...patch });
  }

  function toggleSort(field: SquadSortField): void {
    const cur = view();
    const nextDir = cur.sort === field ? (cur.dir === "asc" ? "desc" : "asc") : SQUAD_SORT_DEFAULT_DIR[field];
    updateView({ sort: field, dir: nextDir });
  }

  function toggleColumn(col: SquadColumnKey): void {
    const cur = view().hidden;
    const next = cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col];
    updateView({ hidden: next });
  }

  async function handleCreateSquad(): Promise<void> {
    if (!newSquadName().trim()) return;
    await createSquadInSpace(newSquadName());
    newSquadName.set("");
  }

  async function handleRemoveSquad(sq: TeamSquadDetail, permanent: boolean): Promise<void> {
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: permanent
        ? trVars("team.org.squads.deleteConfirm", { name: sq.name })
        : trVars("team.org.squads.archiveConfirm", { name: sq.name }),
      description: sq.description || sq.name,
      destructive: true,
    });
    if (!ok) return;
    try {
      if (connectionMode() === "real" && credentials()) {
        await deleteTeamSquad(credentials()!, sq.id, permanent, refreshCurrentCredentials);
      }
      if (permanent) {
        spaceSquads.set(spaceSquads().filter((x) => x.id !== sq.id));
      } else {
        spaceSquads.set(
          spaceSquads().map((x) => (x.id === sq.id ? { ...x, archived_at: new Date().toISOString() } : x)),
        );
      }
      showToast({
        title: `${permanent ? tr("team.org.squads.delete") : tr("team.org.squads.archive")}: ${sq.name}`,
        tone: "info",
      });
    } catch (err) {
      reportSilentError("features.team.TeamSquadsView.remove", err);
      showToast({ title: err instanceof Error ? err.message : String(err), tone: "error" });
    }
  }

  return (
    <View style={{ gap: SPACE["3"] }}>
      {/* Create squad bar */}
      <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-new-squad-name"
            value={newSquadName()}
            placeholder={tr("team.newSquadPlaceholder")}
            onChange={({ value }) => newSquadName.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-new-squad-submit"
          onPress={() => void handleCreateSquad()}
          style={{
            paddingHorizontal: SPACE["3.5"],
            paddingVertical: SPACE["2"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.newSquad")}
          </Text>
        </Button>
      </View>

      {/* Scope segmented bar + Leader filter + Display */}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: SPACE["2"] }}>
        <View
          style={{
            flexDirection: "row",
            padding: 2,
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("segmented-track", tokens().surfaceElevated),
            gap: 2,
          }}
        >
          {(SQUAD_SCOPES as readonly SquadScope[]).map((sc) => {
            const active = () => scope() === sc;
            return (
              <Button
                testID={`team-squad-scope-${sc}`}
                onPress={() => scope.set(sc)}
                style={{
                  height: 26,
                  paddingHorizontal: SPACE["2.5"],
                  borderRadius: RADIUS.md,
                  borderWidth: active() ? 1 : 0,
                  borderColor: themeColor("segmented-selected-border", tokens().borderDefault),
                  backgroundColor: active()
                    ? themeColor("segmented-selected-bg", tokens().surfaceCard)
                    : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: active() ? WEIGHT.semibold : WEIGHT.normal,
                    color: active()
                      ? themeColor("text-primary", tokens().textPrimary)
                      : themeColor("segmented-option-fg", tokens().textSecondary),
                  }}
                >
                  {`${tr(`team.emp.scope.${sc}`)} ${counts()[sc]}`}
                </Text>
              </Button>
            );
          })}
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
          <If when={leaders().length > 0}>
            <Button
              testID="team-squad-leader-all"
              onPress={() => updateView({ leaderFilter: "" })}
              style={{
                height: 24,
                paddingHorizontal: SPACE["2"],
                borderRadius: RADIUS.sm,
                backgroundColor: !view().leaderFilter
                  ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                  : themeColor("surface-chip", tokens().surfaceChip),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("team.org.squads.allLeaders")}
              </Text>
            </Button>
            <Each of={leaders()} key={(l) => l.id}>
              {(l) => (
                <Button
                  testID={`team-squad-leader-${l().id}`}
                  onPress={() => updateView({ leaderFilter: view().leaderFilter === l().id ? "" : l().id })}
                  style={{
                    height: 24,
                    paddingHorizontal: SPACE["2"],
                    borderRadius: RADIUS.sm,
                    backgroundColor:
                      view().leaderFilter === l().id
                        ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                        : themeColor("surface-chip", tokens().surfaceChip),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {l().name}
                  </Text>
                </Button>
              )}
            </Each>
          </If>

          <Button
            testID="team-squad-display-btn"
            onPress={() => displayOpen.set(!displayOpen())}
            style={{
              height: 26,
              paddingHorizontal: SPACE["2.5"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: displayOpen()
                ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                : themeColor("border-default", tokens().borderDefault),
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1"],
            }}
          >
            <Icon name="sliders-horizontal" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.emp.filter.display")}
            </Text>
          </Button>
        </View>
      </View>

      {/* Display popover */}
      <If when={displayOpen()}>
        <View
          testID="team-squad-display-panel"
          style={{
            padding: SPACE["3"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            gap: SPACE["2"],
            boxShadow: themeShadow("menu"),
          }}
        >
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.emp.filter.sort")}
            </Text>
            {(SQUAD_SORTS as readonly SquadSortField[]).map((f) => {
              const active = () => view().sort === f;
              return (
                <Button
                  testID={`team-squad-sort-${f}`}
                  onPress={() => toggleSort(f)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 3,
                    borderRadius: RADIUS.sm,
                    backgroundColor: active()
                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                      : themeColor("surface-chip", tokens().surfaceChip),
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT["11"],
                      color: active()
                        ? themeColor("accent-pure-cta-fg", tokens().accentFg)
                        : themeColor("text-primary", tokens().textPrimary),
                    }}
                  >
                    {`${tr(`team.org.squads.col.${f}`)}${active() ? (view().dir === "asc" ? " ↑" : " ↓") : ""}`}
                  </Text>
                </Button>
              );
            })}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: SPACE["1.5"] }}>
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("team.emp.filter.columns")}
            </Text>
            {(SQUAD_COLUMNS as readonly SquadColumnKey[]).map((col) => {
              const vis = () => isColVisible(col);
              return (
                <Button
                  testID={`team-squad-col-${col}`}
                  onPress={() => toggleColumn(col)}
                  style={{
                    paddingHorizontal: SPACE["2"],
                    paddingVertical: 3,
                    borderRadius: RADIUS.sm,
                    borderWidth: 1,
                    borderColor: vis()
                      ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                      : themeColor("border-default", tokens().borderDefault),
                    backgroundColor: vis()
                      ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                      : "transparent",
                  }}
                >
                  <Text style={{ fontSize: FONT["11"], color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${vis() ? "✓ " : ""}${tr(`team.org.squads.col.${col}`)}`}
                  </Text>
                </Button>
              );
            })}
          </View>
        </View>
      </If>

      {/* Squad list */}
      <TeamLoadErrorBanner
        testID="team-squads-error"
        error={teamSquadsError()}
        onRetry={
          connectionMode() === "real" && credentials() && currentSpaceId()
            ? () => void loadRealTeamDomain(credentials()!, currentSpaceId(), refreshCurrentCredentials)
            : undefined
        }
      />
      <View testID="team-squads-list" style={{ gap: SPACE["2.5"] }}>
        <If
          when={rows().length > 0}
          else={
            teamSquadsError() ? null : view().leaderFilter ? (
              <TeamNoMatches
                title={tr("team.org.squads.noMatch")}
                hasFilters
                onReset={() => updateView({ leaderFilter: "" })}
              />
            ) : (
              <TeamEmptyState
                icon={scope() === "archived" ? "archive" : "users"}
                title={
                  scope() === "archived"
                    ? tr("team.org.squads.archivedEmpty")
                    : scope() === "mine"
                      ? tr("team.org.squads.mineEmpty")
                      : tr("team.org.squads.empty")
                }
                compact
              />
            )
          }
        >
          <Each of={rows()} key={(sq) => sq.id}>
            {(sq) => (
              <View testID={`team-squad-${sq().id}`} style={{ ...props.cardStyle(), gap: SPACE["2"] }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SPACE["2"] }}>
                  <View style={{ flex: 1, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                    <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {sq().name}
                    </Text>
                    <If when={Boolean(sq().archived_at)}>
                      <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
                          {tr("team.org.squads.archived")}
                        </Text>
                      </View>
                    </If>
                    <If when={isColVisible("members")}>
                      <View style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceChip) }}>
                        <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {trVars("team.org.squads.memberCount", { count: sq().member_count ?? sq().member_ids.length })}
                        </Text>
                      </View>
                    </If>
                    <If when={isColVisible("creator") && Boolean(sq().creator_name)}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {sq().creator_name ?? ""}
                      </Text>
                    </If>
                    <If when={isColVisible("created") && Boolean(sq().created_at)}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                        {shortDate(sq().created_at)}
                      </Text>
                    </If>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                    <Button
                      testID={`team-squad-copy-${sq().id}`}
                      onPress={() => {
                        const sp = currentSpaceId();
                        if (!sp) return;
                        void copySquadAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          squadId: sq().id,
                          targetSpaceId: sp,
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{
                        paddingHorizontal: SPACE["2"],
                        paddingVertical: 4,
                        borderRadius: RADIUS.md,
                        borderWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                      }}
                    >
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr("team.emp.copy")}
                      </Text>
                    </Button>
                    <If when={!sq().archived_at}>
                      <Button
                        testID={`team-squad-archive-${sq().id}`}
                        onPress={() => void handleRemoveSquad(sq(), false)}
                        style={{
                          paddingHorizontal: SPACE["2"],
                          paddingVertical: 4,
                          borderRadius: RADIUS.md,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                        }}
                      >
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                          {tr("team.org.squads.archive")}
                        </Text>
                      </Button>
                    </If>
                    <Button
                      testID={`team-squad-delete-${sq().id}`}
                      onPress={() => void handleRemoveSquad(sq(), true)}
                      style={{ padding: 5, borderRadius: RADIUS.sm }}
                    >
                      <Icon name="trash-2" size={13} color={themeColor("error-fg", tokens().destructive)} />
                    </Button>
                  </View>
                </View>

                <If when={Boolean(sq().description)}>
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {sq().description}
                  </Text>
                </If>

                {/* Member toggle chips */}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                  <Each of={spaceEmployees()} key={(emp) => emp.id}>
                    {(emp) => {
                      const inSquad = () => sq().member_ids.includes(emp().id);
                      return (
                        <Button
                          testID={`team-squad-member-${sq().id}-${emp().id}`}
                          onPress={() => {
                            if (inSquad()) {
                              void removeSquadMemberAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                squadId: sq().id,
                                employeeId: emp().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            } else {
                              void addSquadMemberAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                squadId: sq().id,
                                employeeId: emp().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            }
                          }}
                          style={{
                            paddingHorizontal: SPACE["2"],
                            paddingVertical: 3,
                            borderRadius: RADIUS.full,
                            borderWidth: 1,
                            borderColor: inSquad()
                              ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                              : themeColor("border-default", tokens().borderDefault),
                            backgroundColor: inSquad()
                              ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                              : themeColor("surface-elevated", tokens().surfaceElevated),
                          }}
                        >
                          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                            {`${inSquad() ? "✓ " : "+ "}${resolveActorName(currentSpaceId(), "employee", emp().id, emp().display_name)}`}
                          </Text>
                        </Button>
                      );
                    }}
                  </Each>
                </View>

                <SquadAndSkillP2Controls mode="squad" targetId={sq().id} />
              </View>
            )}
          </Each>
        </If>
      </View>
    </View>
  );
}
