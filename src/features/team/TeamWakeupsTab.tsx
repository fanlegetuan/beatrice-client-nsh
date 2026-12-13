/**
 * Team Workspace Wakeups Inventory Tab (`M6:team/AutopilotsPage` — Wakeups tab).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/wakeups/WorkspaceWakeups.tsx`
 *   - `client/apps/desktop/src/renderer/features/team/wakeups/model.ts` (`WakeupScope = "active" | "paused" | "ended"`)
 */
import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  connectionMode,
  credentials,
  openIssue,
  refreshCurrentCredentials,
} from "../../state/appStore";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  fetchSpaceWakeups,
  type TeamSpaceWakeupRow,
  type TeamWakeupScope,
} from "../../transport/teamClient";
import { TeamEmptyState } from "./TeamNavBits";

const WAKEUP_SCOPES: readonly TeamWakeupScope[] = ["active", "paused", "ended"];

const DEMO_WAKEUPS: TeamSpaceWakeupRow[] = [
  {
    id: "wk-demo-1",
    issue_id: "iss-101",
    issue_identifier: "BEA-101",
    issue_title: "Migrate Solo P1 interactive components",
    employee_id: "emp-amadeus",
    employee_name: "Amadeus (数字员工)",
    kind: "cron",
    source: "member",
    group: "active",
    enabled: true,
    next_fire_at: "2026-12-14T02:00:00Z",
    instruction: "Run daily parity regression scan",
  },
];

function shortStamp(raw: string | null | undefined): string {
  if (!raw) return "--";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

export function TeamWakeupsTab(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
  onTotalChange?: (total: number) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const currentSpaceId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  const wakeupScope = signal<TeamWakeupScope>("active");
  const wakeupSearch = signal("");
  const wakeupRows = signal<TeamSpaceWakeupRow[]>(connectionMode() === "demo" ? DEMO_WAKEUPS : []);
  const wakeupCounts = signal<Record<TeamWakeupScope, number>>(
    connectionMode() === "demo" ? { active: 1, paused: 0, ended: 0 } : { active: 0, paused: 0, ended: 0 },
  );
  const wakeupLoading = signal(false);
  const wakeupError = signal<string | null>(null);

  async function loadWakeups(): Promise<void> {
    const sp = currentSpaceId();
    if (!sp) return;
    if (connectionMode() === "demo" || !credentials()) {
      const q = wakeupSearch().trim().toLowerCase();
      const sc = wakeupScope();
      const filtered = DEMO_WAKEUPS.filter((w) => {
        if (w.group !== sc) return false;
        if (
          q &&
          !(w.issue_title ?? "").toLowerCase().includes(q) &&
          !(w.instruction ?? "").toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      wakeupRows.set(filtered);
      wakeupCounts.set({
        active: DEMO_WAKEUPS.filter((w) => w.group === "active").length,
        paused: DEMO_WAKEUPS.filter((w) => w.group === "paused").length,
        ended: DEMO_WAKEUPS.filter((w) => w.group === "ended").length,
      });
      props.onTotalChange?.(filtered.length);
      wakeupError.set(null);
      return;
    }
    wakeupLoading.set(true);
    wakeupError.set(null);
    try {
      const res = await fetchSpaceWakeups(
        credentials()!,
        sp,
        {
          scope: wakeupScope(),
          limit: 50,
          search: wakeupSearch().trim() || undefined,
        },
        refreshCurrentCredentials,
      );
      wakeupRows.set(res.items);
      wakeupCounts.set(res.counts);
      props.onTotalChange?.(res.total);
    } catch (err) {
      reportSilentError("features.team.TeamWakeupsTab.loadWakeups", err);
      wakeupRows.set([]);
      wakeupError.set(err instanceof Error ? err.message : String(err));
    } finally {
      wakeupLoading.set(false);
    }
  }

  effect(() => {
    void currentSpaceId();
    void wakeupScope();
    void wakeupSearch();
    void loadWakeups();
  });

  return (
    <View testID="team-wakeups-tab" style={{ gap: SPACE["2.5"] }}>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["2"] }}>
        {WAKEUP_SCOPES.map((sc) => {
          const active = () => wakeupScope() === sc;
          const key =
            sc === "active"
              ? "team.org.ap.wakeupsActive"
              : sc === "paused"
                ? "team.org.ap.wakeupsPaused"
                : "team.org.ap.wakeupsEnded";
          return (
            <Button
              testID={`team-wakeups-scope-${sc}`}
              onPress={() => wakeupScope.set(sc)}
              style={{
                height: 26,
                paddingHorizontal: SPACE["2.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: active()
                  ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                  : themeColor("border-default", tokens().borderDefault),
                backgroundColor: active()
                  ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                  : themeColor("surface-elevated", tokens().surfaceElevated),
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                {`${tr(key)} ${wakeupCounts()[sc]}`}
              </Text>
            </Button>
          );
        })}
        <View style={{ flex: 1, minWidth: 160 }}>
          <Input
            testID="team-wakeups-search"
            value={wakeupSearch()}
            placeholder={tr("team.org.ap.wakeupsSearch")}
            onChange={({ value }) => wakeupSearch.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-wakeups-refresh"
          disabled={wakeupLoading()}
          onPress={() => void loadWakeups()}
          style={{
            height: 30,
            paddingHorizontal: SPACE["2.5"],
            borderRadius: RADIUS.md,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Icon name="refresh-cw" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("common.refresh")}
          </Text>
        </Button>
      </View>

      <If when={Boolean(wakeupError())}>
        <View
          testID="team-wakeups-error"
          style={{
            ...props.cardStyle(),
            borderColor: themeColor("error-border", tokens().destructive),
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={{ fontSize: FONT["13"], color: themeColor("error-fg", tokens().destructive) }}>
            {wakeupError() ?? ""}
          </Text>
          <Button
            onPress={() => void loadWakeups()}
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: 4,
              borderRadius: RADIUS.sm,
              backgroundColor: themeColor("surface-chip", tokens().surfaceChip),
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
              {tr("team.org.usage.retry")}
            </Text>
          </Button>
        </View>
      </If>

      <If
        when={wakeupRows().length > 0}
        else={
          <If when={!wakeupError()}>
            <TeamEmptyState icon="alarm-clock" title={tr("team.org.ap.wakeupsEmpty")} compact />
          </If>
        }
      >
        <View style={{ gap: SPACE["2"] }}>
          <Each of={wakeupRows()} key={(w) => w.id}>
            {(w) => (
              <Button
                testID={`team-wakeup-row-${w().id}`}
                onPress={() => {
                  if (w().issue_id) {
                    activeTeamNav.set("issues");
                    void openIssue(w().issue_id);
                  }
                }}
                style={{
                  ...props.cardStyle(),
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: SPACE["2"],
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {`${w().issue_identifier ? `${w().issue_identifier} · ` : ""}${w().issue_title || w().instruction || w().id}`}
                  </Text>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {`${w().employee_name ?? "—"} · ${tr(
                      w().group === "active"
                        ? "team.org.ap.wakeupsActive"
                        : w().group === "paused"
                          ? "team.org.ap.wakeupsPaused"
                          : "team.org.ap.wakeupsEnded",
                    )} · ${shortStamp(w().next_fire_at)}`}
                  </Text>
                </View>
                <Icon name="chevron-right" size={13} color={themeColor("text-tertiary", tokens().textTertiary)} />
              </Button>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
