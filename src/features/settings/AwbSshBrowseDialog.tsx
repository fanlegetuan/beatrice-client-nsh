/**
 * Browse a registered AWB SSH host directory tree and add the current path as a project (M5 Batch 3).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/AwbSshBrowseDialog.tsx`
 *   - `client/apps/desktop/src/renderer/components/settings/awbSshBrowse.ts`
 *
 * Wire contracts (AWB Execution Node JSON-RPC):
 *   - `ssh_fs_list`: `{ host, path }`
 *   - `ssh_fs_stat`: `{ host, path }`
 *   - `ssh_project_add`: `{ host, dir }`
 */
import { Scroll, Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { Spinner } from "../../components/Spinner";
import { AppPopover, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { buildSshProjectWorkingDir } from "../../protocol/awbProfile";
import {
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  workspaces,
} from "../../state/app/coreSignals";
import { addSshProject, selectWorkspace } from "../../state/app/workspaceActions";
import { reportSilentError } from "../../state/diagnosticsStore";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, FONT_CODE, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { browseSshRemoteDir, statSshRemotePath } from "../../transport/nodeM3/workspaceFsApi";
import { addSshProjectRpc } from "../../transport/nodeP2Client";
import {
  alreadyAdded,
  awbSshBrowseBusy,
  awbSshBrowseDialogState,
  closeAwbSshBrowseDialog,
  filterBrowsableEntries,
  normalizeProjectDir,
  parentOf,
  parseSshListResult,
  resolveInitialBrowseHostId,
  type AwbSshBrowseHost,
  type AwbSshBrowsePickerConfig,
} from "./awbSshBrowseModel";

export interface AwbSshBrowseRpcAdapter {
  listDir: (hostId: string, path: string) => Promise<{ path: string; entries: Array<{ name?: unknown; type?: unknown }> }>;
  statPath: (hostId: string, path: string) => Promise<{ type: "dir" | "file" | "missing"; path: string }>;
  addProject: (hostId: string, dir: string) => Promise<void>;
}

const DEMO_SSH_TREE: Record<string, { path: string; entries: Array<{ name: string; type: string }> }> = {
  "~": {
    path: "/home/deploy",
    entries: [
      { name: "epm-platform", type: "dir" },
      { name: "api-server", type: "dir" },
      { name: "current-release", type: "link" },
      { name: ".config", type: "dir" },
      { name: "README.md", type: "file" },
    ],
  },
  "/home/deploy": {
    path: "/home/deploy",
    entries: [
      { name: "epm-platform", type: "dir" },
      { name: "api-server", type: "dir" },
      { name: "current-release", type: "link" },
      { name: ".config", type: "dir" },
      { name: "README.md", type: "file" },
    ],
  },
  "/home/deploy/epm-platform": {
    path: "/home/deploy/epm-platform",
    entries: [
      { name: "apps", type: "dir" },
      { name: "packages", type: "dir" },
      { name: ".git", type: "dir" },
    ],
  },
  "/home/deploy/api-server": {
    path: "/home/deploy/api-server",
    entries: [],
  },
  "/home": {
    path: "/home",
    entries: [{ name: "deploy", type: "dir" }],
  },
  "/": {
    path: "/",
    entries: [
      { name: "home", type: "dir" },
      { name: "srv", type: "dir" },
    ],
  },
  "/srv": {
    path: "/srv",
    entries: [{ name: "workspace", type: "dir" }],
  },
};

export function createDefaultAwbSshBrowseAdapter(): AwbSshBrowseRpcAdapter {
  return {
    listDir: async (hostId, targetPath) => {
      const creds = credentials();
      if (connectionMode() === "real" && creds) {
        const res = await browseSshRemoteDir(creds, hostId, targetPath, refreshCurrentCredentials);
        return {
          path: res.resolvedPath,
          entries: res.entries.map((e) => ({ name: e.name, type: e.kind === "symlink" ? "link" : "dir" })),
        };
      }
      const key = normalizeProjectDir(targetPath) || "~";
      const node = DEMO_SSH_TREE[key] ?? { path: key.startsWith("/") ? key : `/home/deploy/${key}`, entries: [] };
      return node;
    },
    statPath: async (hostId, targetPath) => {
      const creds = credentials();
      if (connectionMode() === "real" && creds) {
        const res = await statSshRemotePath(creds, hostId, targetPath, refreshCurrentCredentials);
        return { type: res.kind, path: res.resolvedPath };
      }
      const normalized = normalizeProjectDir(targetPath) || "/";
      if (normalized.endsWith(".md") || normalized.endsWith(".txt")) {
        return { type: "file", path: normalized };
      }
      return { type: "dir", path: normalized };
    },
    addProject: async (hostId, dir) => {
      const creds = credentials();
      if (connectionMode() === "real" && creds) {
        await addSshProjectRpc(creds, hostId, dir, refreshCurrentCredentials);
      }
    },
  };
}

export interface AwbSshBrowseDialogProps {
  open: boolean;
  host: AwbSshBrowseHost | null;
  hosts?: readonly AwbSshBrowseHost[];
  picker?: AwbSshBrowsePickerConfig;
  adapter?: AwbSshBrowseRpcAdapter;
  onOpenChange: (open: boolean) => void;
  onAdded?: () => Promise<void> | void;
  onProjectAdded?: (hostId: string, dir: string) => Promise<void> | void;
}

export function AwbSshBrowseDialog(props: AwbSshBrowseDialogProps) {
  const tokens = () => activeTheme().tokens;
  const path = signal("");
  const listedPath = signal("");
  const rawEntries = signal<Array<{ name?: unknown; type?: unknown }>>([]);
  const loading = signal(false);
  const busy = signal(false);
  const error = signal<string | null>(null);
  const showHidden = signal(false);
  const selectedHostId = signal("");
  const hostPickerOpen = signal(false);

  let requestSeq = 0;
  let prevOpenKey = "";

  const hostList = () =>
    props.hosts && props.hosts.length > 0 ? props.hosts : props.host ? [props.host] : [];
  const activeHost = () => hostList().find((h) => h.id === selectedHostId()) ?? null;
  const hostId = () => activeHost()?.id ?? "";
  const existingDirs = () => activeHost()?.projects.map((p) => p.dir) ?? [];
  const entries = () =>
    listedPath() ? filterBrowsableEntries(rawEntries(), listedPath(), showHidden()) : [];
  const parent = () => (listedPath() ? parentOf(listedPath()) : null);
  const rpcAdapter = () => props.adapter ?? createDefaultAwbSshBrowseAdapter();

  const listDir = async (targetHostId: string, targetPath: string): Promise<void> => {
    if (!targetHostId) return;
    const mySeq = ++requestSeq;
    loading.set(true);
    error.set(null);
    try {
      const raw = props.picker
        ? await props.picker.list(targetPath)
        : await rpcAdapter().listDir(targetHostId, targetPath);
      if (mySeq !== requestSeq) return;
      const parsed = parseSshListResult(raw, targetPath);
      const resolved = normalizeProjectDir(parsed.path) || "/";
      listedPath.set(resolved);
      path.set(resolved);
      rawEntries.set(parsed.entries);
    } catch (err) {
      if (mySeq !== requestSeq) return;
      rawEntries.set([]);
      const msg = err instanceof Error ? err.message : String(err ?? "");
      error.set(msg || tr("settings.remoteControl.awbHosts.browseDialog.listFailed"));
    } finally {
      if (mySeq === requestSeq) loading.set(false);
    }
  };

  // Upstream `AwbSshBrowseDialog.tsx:126-141`: auto-list on open / host change.
  effect(() => {
    const isOpen = props.open;
    const extHostId = props.host?.id ?? "";
    const hostCount = props.hosts?.length ?? 0;
    const key = isOpen ? `open:${extHostId}:${hostCount}` : "closed";
    if (key === prevOpenKey) return;
    prevOpenKey = key;
    if (!isOpen) {
      requestSeq += 1;
      busy.set(false);
      awbSshBrowseBusy.set(false);
      return;
    }
    const initialId = resolveInitialBrowseHostId(props.host, props.hosts);
    selectedHostId.set(initialId);
    requestSeq += 1;
    path.set(props.picker?.initialPath || "");
    listedPath.set("");
    rawEntries.set([]);
    error.set(null);
    showHidden.set(false);
    busy.set(false);
    awbSshBrowseBusy.set(false);
    if (initialId) {
      void listDir(initialId, props.picker?.initialPath || "~");
    }
  });

  const handleHostChange = (nextId: string) => {
    hostPickerOpen.set(false);
    if (nextId === selectedHostId()) return;
    selectedHostId.set(nextId);
    requestSeq += 1;
    path.set("");
    listedPath.set("");
    rawEntries.set([]);
    error.set(null);
    busy.set(false);
    awbSshBrowseBusy.set(false);
    if (nextId) void listDir(nextId, "~");
  };

  const enter = (next: string) => {
    const target = next.trim();
    const hid = hostId();
    if (!target || !hid) return;
    void listDir(hid, target);
  };

  const handleConfirm = async (): Promise<void> => {
    if (busy()) return;
    const hid = hostId();
    if (!hid) return;
    if (props.picker) {
      if (listedPath() && path() === listedPath() && !error()) {
        props.picker.select(listedPath());
        props.onOpenChange(false);
      }
      return;
    }
    const target = normalizeProjectDir(path());
    if (!target) {
      error.set(tr("settings.remoteControl.awbHosts.browseDialog.pathEmpty"));
      return;
    }
    if (alreadyAdded(existingDirs(), target)) {
      error.set(trVars("settings.remoteControl.awbHosts.browseDialog.alreadyAdded", { path: target }));
      return;
    }
    const mySeq = requestSeq;
    busy.set(true);
    awbSshBrowseBusy.set(true);
    error.set(null);
    try {
      const stat = await rpcAdapter().statPath(hid, target);
      if (mySeq !== requestSeq || !props.open) return;
      const resolved = normalizeProjectDir(stat.path || target) || target;
      if (stat.type !== "dir") {
        error.set(trVars("settings.remoteControl.awbHosts.projects.notADirectory", { path: resolved }));
        return;
      }
      if (alreadyAdded(existingDirs(), resolved)) {
        error.set(trVars("settings.remoteControl.awbHosts.browseDialog.alreadyAdded", { path: resolved }));
        return;
      }
      await rpcAdapter().addProject(hid, resolved);
      if (mySeq !== requestSeq || !props.open) return;
      showToast({ title: tr("settings.remoteControl.awbHosts.browseDialog.added"), tone: "success" });
      await props.onAdded?.();
      if (mySeq !== requestSeq || !props.open) return;
      await props.onProjectAdded?.(hid, resolved);
      if (mySeq !== requestSeq || !props.open) return;
      busy.set(false);
      awbSshBrowseBusy.set(false);
      props.onOpenChange(false);
    } catch (err) {
      if (mySeq !== requestSeq || !props.open) return;
      reportSilentError("settings.sshBrowse.addProject", err);
      error.set(err instanceof Error ? err.message : String(err ?? ""));
    } finally {
      if (mySeq === requestSeq) {
        busy.set(false);
        awbSshBrowseBusy.set(false);
      }
    }
  };

  const hostLabel = () => {
    const h = activeHost();
    return h ? `${h.user}@${h.host}:${h.port}` : "";
  };

  const cannotConfirm = () =>
    busy() ||
    loading() ||
    !hostId() ||
    !path().trim() ||
    Boolean(props.picker && (path() !== listedPath() || error()));

  return (
    <If when={props.open}>
      <View
        testID="awb-ssh-browse-overlay"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: modalOverlayColor(),
          alignItems: "center",
          justifyContent: "center",
          padding: SPACE["4"],
          zIndex: 90,
        }}
      >
        <View
          testID="awb-ssh-browse-dialog"
          style={{
            width: 560,
            maxWidth: "92%",
            maxHeight: "88%",
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            boxShadow: themeShadow("softPanel"),
            overflow: "hidden",
          }}
        >
          {/* Header (`AwbSshBrowseDialog.tsx:232-259`) */}
          <View
            style={{
              paddingHorizontal: SPACE["5"],
              paddingVertical: SPACE["4"],
              borderBottomWidth: 1,
              borderBottomColor: themeColor("border-default", tokens().borderDefault),
              gap: SPACE["1"],
              flexShrink: 0,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
              <Text
                testID="awb-ssh-browse-title"
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: FONT["15"],
                  fontWeight: WEIGHT.medium,
                  color: themeColor("text-primary", tokens().textPrimary),
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {`${props.picker?.title ?? tr("settings.remoteControl.awbHosts.browseDialog.title")}${activeHost() ? ` · ${activeHost()!.id}` : ""}`}
              </Text>
              <Button
                testID="awb-ssh-browse-close"
                disabled={busy()}
                accessibilityLabel={tr("settings.remoteControl.awbHosts.browseDialog.cancel")}
                onPress={() => {
                  if (!busy()) props.onOpenChange(false);
                }}
                hoverStyle={
                  busy()
                    ? undefined
                    : { backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }
                }
                style={{
                  width: SPACE["6"],
                  height: SPACE["6"],
                  borderRadius: RADIUS.md,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                  opacity: busy() ? 0.4 : 1,
                }}
              >
                <Icon name="x" size={16} color={themeColor("text-secondary", tokens().textSecondary)} />
              </Button>
            </View>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {props.picker?.hint ?? tr("settings.remoteControl.awbHosts.browseDialog.hint")}
            </Text>
          </View>

          {/* Body (`AwbSshBrowseDialog.tsx:261-433`) */}
          <View
            style={{
              flexShrink: 1,
              minHeight: 0,
              paddingHorizontal: SPACE["5"],
              paddingVertical: SPACE["4"],
              gap: SPACE["3"],
            }}
          >
            <If
              when={Boolean(props.hosts && props.hosts.length > 0 && !props.host)}
              else={
                <If when={Boolean(hostLabel())}>
                  <Text
                    testID="awb-ssh-browse-host-label"
                    style={{
                      fontSize: FONT.xs,
                      color: themeColor("text-tertiary", tokens().textTertiary),
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                    }}
                  >
                    {hostLabel()}
                  </Text>
                </If>
              }
            >
              <View style={{ gap: SPACE["1"] }}>
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: WEIGHT.medium,
                    color: themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {tr("settings.remoteControl.awbHosts.browseDialog.host")}
                </Text>
                <AppPopover
                  testID="awb-ssh-browse-host-popover"
                  open={hostPickerOpen()}
                  placement="bottom"
                  align="start"
                  offset={SPACE["1"]}
                  onOpenChange={({ open: next }) => {
                    if (!busy()) hostPickerOpen.set(next);
                  }}
                  popupStyle={{
                    minWidth: 260,
                    maxWidth: 460,
                    padding: SPACE["1.5"],
                    borderRadius: RADIUS.xl,
                    borderWidth: 1,
                    borderColor: themeColor("settings-input-border", tokens().borderDefault),
                    backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceElevated),
                  }}
                  trigger={
                    <Button
                      testID="awb-ssh-browse-host-trigger"
                      disabled={busy()}
                      accessibilityLabel={tr("settings.remoteControl.awbHosts.browseDialog.host")}
                      hoverStyle={
                        busy()
                          ? undefined
                          : { backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover) }
                      }
                      style={{
                        height: SPACE["9"],
                        width: "100%",
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingHorizontal: SPACE["3"],
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("settings-input-border", tokens().borderDefault),
                        backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
                        opacity: busy() ? 0.5 : 1,
                      }}
                    >
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: FONT["13"],
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                          color: activeHost()
                            ? themeColor("settings-input-text", tokens().textPrimary)
                            : themeColor("settings-input-placeholder", tokens().textTertiary),
                        }}
                      >
                        {activeHost()?.id ?? tr("settings.remoteControl.awbHosts.browseDialog.selectHostPlaceholder")}
                      </Text>
                      <Icon name="chevron-down" size={14} color={themeColor("settings-eye-icon", tokens().textSecondary)} />
                    </Button>
                  }
                >
                  <Scroll style={{ maxHeight: 220 }}>
                    <View role="listbox" style={{ gap: SPACE["0.5"] }}>
                      <Each of={hostList()} key={(h) => h.id}>
                        {(h) => {
                          const selected = () => h().id === activeHost()?.id;
                          return (
                            <Button
                              testID={`awb-ssh-browse-host-opt-${h().id}`}
                              role="option"
                              accessibilityState={{ selected: selected() }}
                              onPress={() => handleHostChange(h().id)}
                              hoverStyle={{
                                backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover),
                              }}
                              style={{
                                height: 34,
                                width: "100%",
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                                paddingHorizontal: SPACE["3"],
                                borderRadius: RADIUS.lg,
                                backgroundColor: selected()
                                  ? themeColor("settings-menu-bg-selected", tokens().surfaceHover)
                                  : "transparent",
                              }}
                            >
                              <Text
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  fontSize: FONT["13"],
                                  numberOfLines: 1,
                                  textOverflow: "ellipsis",
                                  color: selected()
                                    ? themeColor("settings-menu-text-selected", tokens().textPrimary)
                                    : themeColor("settings-input-text", tokens().textPrimary),
                                }}
                              >
                                {h().id}
                              </Text>
                              <If when={selected()}>
                                <Icon name="check" size={15} color={themeColor("settings-theme-icon-active", tokens().accentBg)} />
                              </If>
                            </Button>
                          );
                        }}
                      </Each>
                    </View>
                  </Scroll>
                </AppPopover>
              </View>
            </If>

            <If
              when={Boolean(hostId())}
              else={
                <View
                  testID="awb-ssh-browse-pick-host-first"
                  style={{
                    minHeight: 180,
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: SPACE["4"],
                    paddingVertical: SPACE["10"],
                  }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {tr("settings.remoteControl.awbHosts.browseDialog.pickHostFirst")}
                  </Text>
                </View>
              }
            >
              {/* Path input + Go + Refresh */}
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                <Input
                  testID="awb-ssh-browse-path-input"
                  value={path()}
                  disabled={busy()}
                  placeholder={tr("settings.remoteControl.awbHosts.browseDialog.pathPlaceholder")}
                  focusStyle={{
                    borderColor: themeColor("settings-input-border-focus", tokens().accentBg),
                  }}
                  onChange={({ value }) => path.set(value)}
                  onSubmit={() => enter(path())}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: SPACE["9"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    backgroundColor: "transparent",
                    paddingHorizontal: SPACE["2"],
                    fontSize: FONT["13"],
                    fontFamily: FONT_CODE,
                    color: themeColor("text-primary", tokens().textPrimary),
                    placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
                  }}
                />
                <Button
                  testID="awb-ssh-browse-go-btn"
                  disabled={busy() || loading() || !path().trim()}
                  onPress={() => enter(path())}
                  hoverStyle={
                    busy() || loading() || !path().trim()
                      ? undefined
                      : { backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }
                  }
                  style={{
                    height: SPACE["9"],
                    paddingHorizontal: SPACE["3"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: busy() || loading() || !path().trim() ? 0.6 : 1,
                    flexShrink: 0,
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("settings.remoteControl.awbHosts.browseDialog.go")}
                  </Text>
                </Button>
                <Button
                  testID="awb-ssh-browse-refresh-btn"
                  disabled={busy() || loading()}
                  accessibilityLabel={tr("settings.remoteControl.awbHosts.browseDialog.refresh")}
                  onPress={() => enter(listedPath() || path() || "~")}
                  hoverStyle={
                    busy() || loading()
                      ? undefined
                      : { backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }
                  }
                  style={{
                    width: SPACE["9"],
                    height: SPACE["9"],
                    borderRadius: RADIUS.lg,
                    borderWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: busy() || loading() ? 0.6 : 1,
                    flexShrink: 0,
                  }}
                >
                  <If
                    when={loading()}
                    else={
                      <Icon
                        name="rotate-cw"
                        size={14}
                        color={themeColor("text-secondary", tokens().textSecondary)}
                      />
                    }
                  >
                    <Spinner size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                  </If>
                </Button>
              </View>

              {/* Show / Hide hidden directories toggle */}
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  testID="awb-ssh-browse-toggle-hidden"
                  onPress={() => showHidden.set(!showHidden())}
                  hoverStyle={{ backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }}
                  style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.md }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {showHidden()
                      ? tr("settings.remoteControl.awbHosts.browseDialog.hideHidden")
                      : tr("settings.remoteControl.awbHosts.browseDialog.showHidden")}
                  </Text>
                </Button>
              </View>

              <If when={Boolean(error())}>
                <Text
                  testID="awb-ssh-browse-error"
                  style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}
                >
                  {error() ?? ""}
                </Text>
              </If>

              {/* Scrollable directory list */}
              <Scroll
                testID="awb-ssh-browse-list"
                style={{
                  flexShrink: 1,
                  minHeight: 140,
                  maxHeight: 320,
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                }}
              >
                <If
                  when={loading() && entries().length === 0}
                  else={
                    <View>
                      <If when={Boolean(parent())}>
                        <Button
                          testID="awb-ssh-browse-parent"
                          disabled={busy() || loading()}
                          onPress={() => {
                            const p = parent();
                            if (p) enter(p);
                          }}
                          hoverStyle={
                            busy() || loading()
                              ? undefined
                              : { backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }
                          }
                          style={{
                            width: "100%",
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE["2"],
                            paddingHorizontal: SPACE["3"],
                            paddingVertical: SPACE["2"],
                            opacity: busy() || loading() ? 0.6 : 1,
                          }}
                        >
                          <Icon name="folder" size={14} color={themeColor("text-tertiary", tokens().textTertiary)} />
                          <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                            ..
                          </Text>
                        </Button>
                      </If>
                      <If
                        when={entries().length > 0}
                        else={
                          <View testID="awb-ssh-browse-empty" style={{ paddingVertical: SPACE["8"], alignItems: "center" }}>
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                              {tr("settings.remoteControl.awbHosts.browseDialog.empty")}
                            </Text>
                          </View>
                        }
                      >
                        <Each of={entries()} key={(entry) => entry.childPath}>
                          {(entry) => (
                            <Button
                              testID={`awb-ssh-browse-entry-${entry().name.replace(/[^a-zA-Z0-9_-]/g, "_")}`}
                              disabled={busy() || loading()}
                              onPress={() => enter(entry().childPath)}
                              hoverStyle={
                                busy() || loading()
                                  ? undefined
                                  : { backgroundColor: themeColor("surface-chip", tokens().surfaceHover) }
                              }
                              style={{
                                width: "100%",
                                flexDirection: "row",
                                alignItems: "center",
                                gap: SPACE["2"],
                                paddingHorizontal: SPACE["3"],
                                paddingVertical: SPACE["2"],
                                opacity: busy() || loading() ? 0.6 : 1,
                              }}
                            >
                              <Icon
                                name={entry().kind === "symlink" ? "folder-symlink" : "folder"}
                                size={14}
                                color={themeColor("text-tertiary", tokens().textTertiary)}
                              />
                              <Text
                                style={{
                                  flex: 1,
                                  minWidth: 0,
                                  fontSize: FONT["13"],
                                  color: themeColor("text-primary", tokens().textPrimary),
                                  numberOfLines: 1,
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {entry().name}
                              </Text>
                            </Button>
                          )}
                        </Each>
                      </If>
                    </View>
                  }
                >
                  <View
                    testID="awb-ssh-browse-loading"
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: SPACE["2"],
                      paddingVertical: SPACE["10"],
                    }}
                  >
                    <Spinner size={14} color={themeColor("text-tertiary", tokens().textTertiary)} />
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {tr("settings.remoteControl.awbHosts.browseDialog.loading")}
                    </Text>
                  </View>
                </If>
              </Scroll>
            </If>
          </View>

          {/* Footer (`AwbSshBrowseDialog.tsx:435-467`) */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              gap: SPACE["2.5"],
              paddingHorizontal: SPACE["5"],
              paddingVertical: SPACE["3"],
              borderTopWidth: 1,
              borderTopColor: themeColor("border-default", tokens().borderDefault),
              flexShrink: 0,
            }}
          >
            <Button
              testID="awb-ssh-browse-cancel-btn"
              disabled={busy()}
              onPress={() => {
                if (!busy()) props.onOpenChange(false);
              }}
              hoverStyle={
                busy()
                  ? undefined
                  : { backgroundColor: themeColor("confirm-btn-secondary-hover", tokens().surfaceHover) }
              }
              style={{
                minWidth: 96,
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("confirm-btn-secondary-border", tokens().borderDefault),
                paddingHorizontal: SPACE["6"],
                paddingVertical: SPACE["2.5"],
                alignItems: "center",
                justifyContent: "center",
                opacity: busy() ? 0.4 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: WEIGHT.medium,
                  color: themeColor("confirm-btn-secondary-text", tokens().textPrimary),
                }}
              >
                {tr("settings.remoteControl.awbHosts.browseDialog.cancel")}
              </Text>
            </Button>

            <Button
              testID="awb-ssh-browse-confirm-btn"
              disabled={cannotConfirm()}
              onPress={() => void handleConfirm()}
              hoverStyle={
                cannotConfirm()
                  ? undefined
                  : { backgroundColor: themeColor("confirm-btn-primary-hover", tokens().accentBg) }
              }
              style={{
                minWidth: 96,
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("confirm-btn-primary-bg", tokens().accentBg),
                paddingHorizontal: SPACE["6"],
                paddingVertical: SPACE["2.5"],
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: SPACE["1.5"],
                opacity: cannotConfirm() ? 0.6 : 1,
              }}
            >
              <If when={busy()}>
                <Spinner size={12} color={themeColor("confirm-btn-primary-text", tokens().accentFg)} />
              </If>
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: WEIGHT.medium,
                  color: themeColor("confirm-btn-primary-text", tokens().accentFg),
                }}
              >
                {props.picker?.confirmLabel ?? tr("settings.remoteControl.awbHosts.browseDialog.add")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}

/** Root modal host mounted inside AppShell so Settings SSH rows & remote entry points can open it above Settings. */
export function AwbSshBrowseDialogHost() {
  const state = () => awbSshBrowseDialogState();
  return (
    <AwbSshBrowseDialog
      open={state().open}
      host={state().host}
      hosts={state().hosts}
      picker={state().picker}
      onOpenChange={(next) => {
        if (!next) closeAwbSshBrowseDialog();
      }}
      onProjectAdded={(hid, dir) => {
        const targetUri = buildSshProjectWorkingDir(hid, dir);
        const existing = workspaces().find((w) => w.rootUri === targetUri);
        if (existing) {
          selectWorkspace(existing.id);
        } else {
          addSshProject(hid, dir);
        }
      }}
    />
  );
}
