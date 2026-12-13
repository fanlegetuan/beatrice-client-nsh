/**
 * Display Settings Popover, Sparkline/Date helpers & Floating Batch Action Bar
 * for Team Digital Employees (`M6:team/EmployeesPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/employees/EmployeeListControls.tsx`
 */
import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { currentLocale, tr, trVars } from "../../i18n";
import { themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { TeamEmployeeDetail } from "../../transport/types";
import {
  EMP_COLUMN_KEYS,
  EMP_SORT_FIELDS,
  type EmployeeColumnKey,
  type EmployeeListViewPrefs,
  type EmployeeSortField,
} from "./employeesChatModel";

const SPARKLINE_SLOTS = [0, 1, 2, 3, 4, 5, 6] as const;

export function computeLastActiveDays(
  emp: TeamEmployeeDetail,
  runCount: number,
  hasLiveRun: boolean,
): number | null {
  if (hasLiveRun) return 0;
  const raw = emp.updated_at;
  if (raw) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) {
      const days = Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
      if (days <= 30) return days;
      return runCount > 0 ? 30 : null;
    }
  }
  return runCount > 0 ? 0 : null;
}

export function formatLastActiveLabel(days: number | null): string {
  if (days === null) return tr("team.emp.lastActive.none");
  if (days === 0) return tr("team.emp.lastActive.today");
  return trVars("team.emp.lastActive.daysAgo", { count: String(days) });
}

export function formatCreatedDate(raw?: string): string {
  if (!raw) return "—";
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return raw;
  try {
    return new Date(ts).toLocaleDateString(currentLocale());
  } catch {
    return raw.slice(0, 10);
  }
}

export function EmployeeSparkline(props: { runCount: number; employeeId: string; testID: string }) {
  const tokens = () => activeTheme().tokens;
  const heights = () => {
    if (props.runCount <= 0) return [3, 3, 3, 3, 3, 3, 3];
    let seed = 0;
    for (let i = 0; i < props.employeeId.length; i++) {
      seed = (seed * 31 + props.employeeId.charCodeAt(i)) % 97;
    }
    return SPARKLINE_SLOTS.map((slot) => {
      const weight = ((seed + slot * 13 + props.runCount * 5) % 9) + 1;
      return Math.max(4, Math.min(14, Math.round((weight / 9) * Math.min(14, 4 + props.runCount))));
    });
  };
  return (
    <View testID={props.testID} style={{ flexDirection: "row", alignItems: "flex-end", gap: 2, height: 14 }}>
      {heights().map((h) => (
        <View
          style={{
            width: 3,
            height: h,
            borderRadius: RADIUS.sm,
            backgroundColor:
              props.runCount > 0
                ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                : themeColor("surface-chip", tokens().surfaceCard),
          }}
        />
      ))}
    </View>
  );
}

export function EmployeeDisplayPanel(props: {
  view: () => EmployeeListViewPrefs;
  onToggleSort: (field: EmployeeSortField) => void;
  onToggleColumn: (col: EmployeeColumnKey) => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="team-emp-display-panel"
      style={{
        padding: SPACE["3"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
        gap: SPACE["2"],
        boxShadow: themeShadow("menu"),
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {`${tr("team.emp.filter.sort")}:`}
        </Text>
        <Each of={[...EMP_SORT_FIELDS]} key={(f) => f}>
          {(field) => {
            const active = () => props.view().sortField === field();
            return (
              <Button
                testID={`team-emp-sort-${field()}`}
                onPress={() => props.onToggleSort(field())}
                style={{
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  backgroundColor: active()
                    ? themeColor("settings-menu-bg-selected", tokens().accentSoft)
                    : themeColor("surface-chip", tokens().surfaceCard),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${tr(`team.emp.col.${field() === "name" ? "employee" : field()}`)}${active() ? (props.view().sortDirection === "asc" ? " ↑" : " ↓") : ""}`}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE["1.5"] }}>
        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
          {`${tr("team.emp.filter.columns")}:`}
        </Text>
        <Each of={[...EMP_COLUMN_KEYS]} key={(c) => c}>
          {(col) => {
            const on = () => !props.view().hidden.includes(col());
            return (
              <Button
                testID={`team-emp-col-toggle-${col()}`}
                onPress={() => props.onToggleColumn(col())}
                style={{
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: on()
                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                    : themeColor("border-default", tokens().borderDefault),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${on() ? "✓ " : ""}${tr(`team.emp.col.${col()}`)}`}
                </Text>
              </Button>
            );
          }}
        </Each>
      </View>
    </View>
  );
}

export function EmployeeBatchBar(props: {
  selectedCount: () => number;
  restorableCount: () => number;
  archivableCount: () => number;
  manageable: () => boolean;
  busy: () => boolean;
  onRestore: () => void;
  onArchive: () => void;
  onClear: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  return (
    <View
      testID="team-emp-batch-bar"
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SPACE["2"],
        paddingHorizontal: SPACE["3.5"],
        paddingVertical: SPACE["2"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
        boxShadow: themeShadow("menu"),
      }}
    >
      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
        {trVars("team.emp.batch.selected", { count: String(props.selectedCount()) })}
      </Text>
      <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
        <If when={props.restorableCount() > 0}>
          <Button
            testID="team-emp-batch-restore"
            disabled={!props.manageable() || props.busy()}
            onPress={() => props.onRestore()}
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("card-status-done", tokens().success),
              opacity: !props.manageable() || props.busy() ? 0.5 : 1,
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("card-status-done", tokens().success) }}>
              {tr("team.emp.batch.restore")}
            </Text>
          </Button>
        </If>
        <If when={props.archivableCount() > 0}>
          <Button
            testID="team-emp-batch-archive"
            disabled={!props.manageable() || props.busy()}
            onPress={() => props.onArchive()}
            style={{
              paddingHorizontal: SPACE["2.5"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              borderWidth: 1,
              borderColor: themeColor("error-fg", tokens().destructive),
              opacity: !props.manageable() || props.busy() ? 0.5 : 1,
            }}
          >
            <Text style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
              {tr("team.emp.batch.archive")}
            </Text>
          </Button>
        </If>
        <Button
          testID="team-emp-batch-clear"
          onPress={() => props.onClear()}
          style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"] }}
        >
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {tr("team.emp.batch.clear")}
          </Text>
        </Button>
      </View>
    </View>
  );
}
