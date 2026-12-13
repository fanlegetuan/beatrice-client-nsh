/**
 * ResourceUsageBody — compact per-process CPU/Memory/PID monitor table with remote fail-closed view.
 *
 * Upstream sources of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/resource-usage/ResourceUsageBody.tsx`
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/resource-usage/resource-usage.css`
 *
 * Deviation (AWB / NSH):
 *   - Upstream Electron samples local OS processes via `window.electronAPI.processMonitor` and
 *     fails closed on remote sessions (`ctx.remoteHostId !== null`). In Beatrice NSH (AWB remote-first),
 *     Real-mode AWB/SSH sessions identically fail closed with `ServerOff` + `remoteUnavailableTitle`,
 *     while Local/Demo mode (and injectable `sample` / `onTerminate` props) exercises the full sortable
 *     process table, narrow `< 360px` inline-PID breakpoint, row selection, and destructive Terminate flow.
 *   - Strictly omits upstream Pi engine (`agent-pi`) per AWB-隐藏清单.md.
 */
import { createMotion, effect, reduceMotion, Scroll, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { requestConfirm, showToast } from "../../../components/ui";
import { tr, trVars } from "../../../i18n";
import { activeWorkspace, connectionMode } from "../../../state/appStore";
import { FONT, MOTION, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import {
  createDemoProcessMonitorSample,
  formatProcessCpu,
  formatProcessMemory,
  isResourceUsageLocalSession,
  partitionProcessEntries,
  processKindColorKey,
  processKindIconName,
  RESOURCE_USAGE_FOOTER_HEIGHT,
  RESOURCE_USAGE_HEADER_HEIGHT,
  RESOURCE_USAGE_NARROW_BREAKPOINT,
  RESOURCE_USAGE_ROW_MIN_HEIGHT,
  RESOURCE_USAGE_SECTION_HEIGHT,
  resolveProcessEntryDetails,
  resolveProcessEntryName,
  toggleResourceSort,
  type ProcessMonitorSample,
  type ProcessUsageEntry,
  type ResourceSortKey,
  type ResourceSortState,
} from "./resourceUsageModel";

export interface ResourceUsageBodyProps {
  /** Override local-session eligibility (defaults to `isResourceUsageLocalSession`). */
  isLocalSession?: boolean;
  /** Override snapshot sample (pass `null` to show loading state; omit to use local Demo sample). */
  sample?: ProcessMonitorSample | null;
  /** Optional terminate callback invoked after user confirms destructive stop. */
  onTerminate?: (entry: ProcessUsageEntry) => Promise<void> | void;
  /** Optional testID override. */
  testID?: string;
}

function SortHeaderButton(props: {
  column: ResourceSortKey;
  label: string;
  activeKey: ResourceSortKey;
  direction: "asc" | "desc";
  width?: number;
  alignRight?: boolean;
  onSort: (key: ResourceSortKey) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const active = () => props.column === props.activeKey;
  return (
    <View
      style={{
        ...(props.width !== undefined ? { width: props.width, flexShrink: 0 } : { flex: 1, minWidth: 0 }),
        flexDirection: "row",
        justifyContent: props.alignRight ? "flex-end" : "flex-start",
        alignItems: "center",
      }}
    >
      <Button
        testID={`rsb-resource-sort-${props.column}`}
        accessibilityLabel={trVars("rightSidebar.resourceUsage.sortBy", { column: props.label })}
        onPress={() => props.onSort(props.column)}
        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 3,
          paddingHorizontal: 0,
          height: 20,
          borderRadius: RADIUS.full,
        }}
      >
        <Text
          style={{
            fontSize: FONT["11"],
            fontWeight: "500",
            color: active()
              ? themeColor("text-primary", tokens().textPrimary)
              : themeColor("text-tertiary", tokens().textTertiary),
          }}
        >
          {props.label}
        </Text>
        <If when={active()}>
          <Icon
            name={props.direction === "asc" ? "arrow-up" : "arrow-down"}
            size={10}
            color={themeColor("text-primary", tokens().textPrimary)}
          />
        </If>
      </Button>
    </View>
  );
}

function ProcessEntryRow(props: {
  entry: ProcessUsageEntry;
  selected: boolean;
  narrow: boolean;
  onSelect: (entry: ProcessUsageEntry) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const name = () => resolveProcessEntryName(props.entry);
  const details = () => resolveProcessEntryDetails(props.entry);
  const iconColor = () =>
    themeColor(processKindColorKey(props.entry), tokens().textSecondary);

  return (
    <Button
      testID={`rsb-resource-row-${props.entry.pid}`}
      accessibilityState={{ selected: props.selected }}
      onPress={() => props.onSelect(props.entry)}
      hoverStyle={{
        backgroundColor: props.selected
          ? themeColor("surface-chip", tokens().accentSoft)
          : themeColor("surface-hover", tokens().surfaceHover),
      }}
      style={{
        minHeight: RESOURCE_USAGE_ROW_MIN_HEIGHT,
        padding: SPACE["1"],
        borderRadius: RADIUS.lg,
        flexDirection: "row",
        alignItems: "center",
        gap: SPACE["2"],
        backgroundColor: props.selected
          ? themeColor("surface-chip", tokens().accentSoft)
          : "transparent",
      }}
    >
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
        }}
      >
        <Icon name={processKindIconName(props.entry.kind)} size={14} color={iconColor()} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            style={{
              fontSize: FONT["13"],
              lineHeight: 18,
              color: themeColor("text-primary", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {name()}
          </Text>
          <If when={Boolean(details()) || props.narrow}>
            <Text
              style={{
                fontSize: FONT["11"],
                lineHeight: 14,
                color: themeColor("text-tertiary", tokens().textTertiary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {(() => {
                const det = details();
                if (det && props.narrow) return `${det} · PID ${props.entry.pid}`;
                if (det) return det;
                return `PID ${props.entry.pid}`;
              })()}
            </Text>
          </If>
        </View>
      </View>
      <Text
        style={{
          width: props.narrow ? 48 : 52,
          flexShrink: 0,
          fontSize: FONT.xs,
          lineHeight: 18,
          fontVariant: "tabular-nums",
          textAlign: "right",
          color: themeColor("text-secondary", tokens().textSecondary),
        }}
      >
        {formatProcessCpu(props.entry.cpuPercent)}
      </Text>
      <Text
        style={{
          width: props.narrow ? 68 : 72,
          flexShrink: 0,
          fontSize: FONT.xs,
          lineHeight: 18,
          fontVariant: "tabular-nums",
          textAlign: "right",
          color: themeColor("text-secondary", tokens().textSecondary),
        }}
      >
        {formatProcessMemory(props.entry.memoryKb)}
      </Text>
      <If when={!props.narrow}>
        <Text
          style={{
            width: 56,
            flexShrink: 0,
            fontSize: FONT.xs,
            lineHeight: 18,
            fontVariant: "tabular-nums",
            textAlign: "right",
            color: themeColor("text-secondary", tokens().textSecondary),
          }}
        >
          {String(props.entry.pid)}
        </Text>
      </If>
    </Button>
  );
}

export function ResourceUsageBody(props: ResourceUsageBodyProps) {
  const tokens = () => activeTheme().tokens;
  const containerWidth = signal(420);
  const demoSample = signal<ProcessMonitorSample>(createDemoProcessMonitorSample());
  const selectedPid = signal<number | null>(null);
  const killing = signal(false);
  const sort = signal<ResourceSortState>({ key: "cpu", direction: "desc" });
  const spinMotion = createMotion();

  const isLocal = () =>
    props.isLocalSession !== undefined
      ? props.isLocalSession
      : isResourceUsageLocalSession({
          mode: connectionMode(),
          workdir: activeWorkspace()?.rootUri,
        });

  const activeSample = (): ProcessMonitorSample | null =>
    props.sample !== undefined ? props.sample : demoSample();

  const narrow = () => containerWidth() < RESOURCE_USAGE_NARROW_BREAKPOINT;

  effect(() => {
    if (isLocal() && activeSample() === null && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  effect(() => {
    const sample = activeSample();
    const sel = selectedPid();
    if (sel !== null && sample && !sample.entries.some((e) => e.pid === sel)) {
      selectedPid.set(null);
    }
  });

  const partitioned = () =>
    partitionProcessEntries(activeSample()?.entries ?? [], sort());

  const selectedEntry = (): ProcessUsageEntry | null => {
    const sel = selectedPid();
    if (sel === null) return null;
    return activeSample()?.entries.find((e) => e.pid === sel) ?? null;
  };

  const actionHint = (): string => {
    const sel = selectedEntry();
    if (!sel) return tr("rightSidebar.resourceUsage.selectHint");
    if (sel.terminable) return `${resolveProcessEntryName(sel)} · PID ${sel.pid}`;
    return tr("rightSidebar.resourceUsage.readOnlyHint");
  };

  async function handleRequestTerminate(): Promise<void> {
    const target = selectedEntry();
    if (!target || !target.terminable || killing()) return;
    const name = resolveProcessEntryName(target);
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: trVars("rightSidebar.resourceUsage.terminateConfirmTitle", { name }),
      description: tr("rightSidebar.resourceUsage.terminateConfirmDescription"),
      confirmLabel: tr("rightSidebar.resourceUsage.terminate"),
      destructive: true,
    });
    if (!ok) return;
    killing.set(true);
    try {
      if (props.onTerminate) {
        await props.onTerminate(target);
      } else {
        demoSample.update((cur) => ({
          sampledAt: Date.now(),
          entries: cur.entries.filter((e) => e.pid !== target.pid),
        }));
      }
      selectedPid.set(null);
      showToast({
        title: trVars("rightSidebar.resourceUsage.terminated", { name }),
        tone: "success",
      });
    } catch {
      showToast({
        title: tr("rightSidebar.resourceUsage.terminateFailed"),
        tone: "error",
      });
    } finally {
      killing.set(false);
    }
  }

  return (
    <View
      testID={props.testID ?? "right-sidebar-resource-usage"}
      onLayout={({ bounds }) => {
        const nextW = Math.round(bounds.size.width);
        if (nextW > 0 && nextW !== containerWidth()) {
          containerWidth.set(nextW);
        }
      }}
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        backgroundColor: themeColor("panel-bg", tokens().surface),
      }}
    >
      {/* Upstream ResourceUsageBody.tsx:439-454: remote sessions fail closed */}
      <If
        when={isLocal()}
        else={
          <View
            testID="rsb-resource-usage-remote-unavailable"
            style={{
              flex: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              padding: SPACE["6"],
            }}
          >
            <Icon
              name="server-off"
              size={18}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
            <View style={{ maxWidth: 300, gap: 3 }}>
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: "500",
                  lineHeight: 18,
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {tr("rightSidebar.resourceUsage.remoteUnavailableTitle")}
              </Text>
              <Text
                style={{
                  fontSize: FONT.xs,
                  lineHeight: 18,
                  color: themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {tr("rightSidebar.resourceUsage.remoteUnavailableDescription")}
              </Text>
            </View>
          </View>
        }
      >
        <View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          {/* 32px sortable column header (resource-usage.css:48-64) */}
          <View
            style={{
              height: RESOURCE_USAGE_HEADER_HEIGHT,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["2"],
              paddingHorizontal: 10,
              borderBottomWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <SortHeaderButton
              column="name"
              label={tr("rightSidebar.resourceUsage.columns.process")}
              activeKey={sort().key}
              direction={sort().direction}
              onSort={(k) => sort.set(toggleResourceSort(sort(), k))}
            />
            <SortHeaderButton
              column="cpu"
              label={tr("rightSidebar.resourceUsage.columns.cpu")}
              activeKey={sort().key}
              direction={sort().direction}
              width={narrow() ? 48 : 52}
              alignRight
              onSort={(k) => sort.set(toggleResourceSort(sort(), k))}
            />
            <SortHeaderButton
              column="memory"
              label={tr("rightSidebar.resourceUsage.columns.memory")}
              activeKey={sort().key}
              direction={sort().direction}
              width={narrow() ? 68 : 72}
              alignRight
              onSort={(k) => sort.set(toggleResourceSort(sort(), k))}
            />
            <If when={!narrow()}>
              <SortHeaderButton
                column="pid"
                label={tr("rightSidebar.resourceUsage.columns.pid")}
                activeKey={sort().key}
                direction={sort().direction}
                width={56}
                alignRight
                onSort={(k) => sort.set(toggleResourceSort(sort(), k))}
              />
            </If>
          </View>

          <Scroll style={{ flex: 1, minHeight: 0 }}>
            <View style={{ paddingHorizontal: 6, paddingTop: 4, paddingBottom: 8 }}>
              <If
                when={activeSample() !== null}
                else={
                  <View
                    testID="rsb-resource-usage-loading"
                    style={{
                      minHeight: RESOURCE_USAGE_ROW_MIN_HEIGHT,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 7,
                      paddingHorizontal: 4,
                      paddingVertical: SPACE["2"],
                    }}
                  >
                    <View style={{ ...spinMotion.style }}>
                      <Icon
                        name="loader-circle"
                        size={13}
                        color={themeColor("text-tertiary", tokens().textTertiary)}
                      />
                    </View>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {tr("rightSidebar.resourceUsage.loading")}
                    </Text>
                  </View>
                }
              >
                <View>
                  <View
                    style={{
                      height: RESOURCE_USAGE_SECTION_HEIGHT,
                      paddingTop: 10,
                      paddingHorizontal: 4,
                      paddingBottom: 4,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT["11"],
                        fontWeight: "500",
                        letterSpacing: 0.4,
                        color: themeColor("text-tertiary", tokens().textTertiary),
                      }}
                    >
                      {tr("rightSidebar.resourceUsage.sections.agents").toUpperCase()}
                    </Text>
                  </View>

                  <If
                    when={partitioned().agents.length > 0}
                    else={
                      <View
                        testID="rsb-resource-usage-agents-empty"
                        style={{
                          minHeight: RESOURCE_USAGE_ROW_MIN_HEIGHT,
                          justifyContent: "center",
                          paddingHorizontal: 4,
                          paddingVertical: SPACE["2"],
                        }}
                      >
                        <Text
                          style={{
                            fontSize: FONT.xs,
                            lineHeight: 18,
                            color: themeColor("text-tertiary", tokens().textTertiary),
                          }}
                        >
                          {tr("rightSidebar.resourceUsage.agentsEmpty")}
                        </Text>
                      </View>
                    }
                  >
                    <Each of={partitioned().agents} key={(e) => String(e.pid)}>
                      {(entry) => (
                        <ProcessEntryRow
                          entry={entry()}
                          selected={selectedPid() === entry().pid}
                          narrow={narrow()}
                          onSelect={(next) => selectedPid.set(next.pid)}
                        />
                      )}
                    </Each>
                  </If>

                  <If when={partitioned().app.length > 0}>
                    <View>
                      <View
                        style={{
                          height: RESOURCE_USAGE_SECTION_HEIGHT,
                          paddingTop: 10,
                          paddingHorizontal: 4,
                          paddingBottom: 4,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: FONT["11"],
                            fontWeight: "500",
                            letterSpacing: 0.4,
                            color: themeColor("text-tertiary", tokens().textTertiary),
                          }}
                        >
                          {tr("rightSidebar.resourceUsage.sections.app").toUpperCase()}
                        </Text>
                      </View>
                      <Each of={partitioned().app} key={(e) => String(e.pid)}>
                        {(entry) => (
                          <ProcessEntryRow
                            entry={entry()}
                            selected={selectedPid() === entry().pid}
                            narrow={narrow()}
                            onSelect={(next) => selectedPid.set(next.pid)}
                          />
                        )}
                      </Each>
                    </View>
                  </If>
                </View>
              </If>
            </View>
          </Scroll>

          {/* 44px footer with action hint & Terminate pill button (resource-usage.css:219-262) */}
          <View
            style={{
              height: RESOURCE_USAGE_FOOTER_HEIGHT,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderTopWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Text
              testID="rsb-resource-usage-hint"
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: FONT["11"],
                color: themeColor("text-tertiary", tokens().textTertiary),
                numberOfLines: 1,
                textOverflow: "ellipsis",
              }}
            >
              {actionHint()}
            </Text>
            <Button
              testID="rsb-resource-usage-terminate-btn"
              disabled={!selectedEntry()?.terminable || killing()}
              onPress={() => {
                void handleRequestTerminate();
              }}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              style={{
                minHeight: 30,
                flexShrink: 0,
                paddingHorizontal: SPACE["3"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                alignItems: "center",
                justifyContent: "center",
                opacity: !selectedEntry()?.terminable || killing() ? 0.4 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: FONT.xs,
                  fontWeight: "500",
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {tr("rightSidebar.resourceUsage.terminate")}
              </Text>
            </Button>
          </View>
        </View>
      </If>
    </View>
  );
}
