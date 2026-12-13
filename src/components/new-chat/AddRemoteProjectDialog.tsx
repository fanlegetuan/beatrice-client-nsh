/**
 * AddRemoteProjectDialog — Modal for picking or browsing a project folder on a Server-managed SSH host.
 *
 * Ported from upstream `components/new-chat/AddRemoteProjectDialog.tsx`:
 *   - Strictly AWB product mode (`awbHideDeviceLinkEntry`): ONLY Server-managed SSH hosts (`ssh_host_list`).
 *     Zero device-link / My Devices, zero `~/.ssh` scanning, zero Pi engine text.
 *   - Modal width `560px`, `RADIUS.xl`, `surface-elevated` / `border-default`, `themeShadow("menu")`.
 *   - Two-tab switcher:
 *       1. Existing projects (`deriveSshExistingProjects` with disambiguated display names)
 *       2. Browse folders (lazy `ssh_fs_list` from `~`, `requestSeq` race guard, parent button
 *          via `posixParent`, path input + Enter/Refresh, `Folder`/`FolderSymlink` rows).
 *   - Submit validates path via `ssh_fs_stat`:
 *       - `dir` -> registers project (`ssh_project_add`) and selects workspace.
 *       - `file` -> error toast (`toastPathIsFile`).
 *       - `missing` -> `requestConfirm` -> `ssh_fs_mkdir` -> registers project.
 */
import { effect, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { SshBrowseEntry } from "../../transport/nodeM3/workspaceFsApi";
import type { SoloSessionItem, SoloWorkspaceItem, SshHostItem } from "../../transport/types";
import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { requestConfirm, showToast } from "../ui";
import { deriveSshExistingProjects, posixParent } from "./composerPalettesModel";

export interface AddRemoteProjectAdapter {
  listDir: (hostId: string, path: string) => Promise<{ resolvedPath: string; entries: SshBrowseEntry[] }>;
  statPath: (hostId: string, path: string) => Promise<{ kind: "dir" | "file" | "missing"; resolvedPath: string }>;
  mkdirP: (hostId: string, path: string) => Promise<{ resolvedPath: string }>;
}

export interface AddRemoteProjectDialogProps {
  open: () => boolean;
  onOpenChange: (open: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  hosts: () => readonly SshHostItem[];
  workspaces: () => readonly SoloWorkspaceItem[];
  sessions: () => readonly SoloSessionItem[];
  adapter: AddRemoteProjectAdapter;
  onOpenRemoteSettings?: () => void;
  onProjectAdded: (target: { hostId: string; path: string }) => void | Promise<void>;
}

export function AddRemoteProjectDialog(props: AddRemoteProjectDialogProps) {
  const tokens = () => activeTheme().tokens;
  const selectedHostId = signal<string>("");
  const mode = signal<"existing" | "browse">("existing");
  const path = signal<string>("");
  const parent = signal<string | null>(null);
  const entries = signal<SshBrowseEntry[]>([]);
  const loadingList = signal(false);
  const busy = signal(false);
  const imeComposing = signal(false);

  // Race guard (upstream AddRemoteProjectDialog.tsx:142): discard stale listDir responses on rapid nav.
  let requestSeq = 0;
  let wasOpen = false;

  function setBusyState(next: boolean): void {
    busy.set(next);
    props.onBusyChange?.(next);
  }

  async function refreshList(hostId: string, targetPath: string): Promise<void> {
    if (!hostId) return;
    const mySeq = ++requestSeq;
    loadingList.set(true);
    try {
      const res = await props.adapter.listDir(hostId, targetPath);
      if (mySeq !== requestSeq) return;
      path.set(res.resolvedPath);
      parent.set(posixParent(res.resolvedPath));
      entries.set(res.entries);
    } catch (err) {
      if (mySeq !== requestSeq) return;
      reportSilentError("AddRemoteProjectDialog.listDir", err);
      showToast({
        title: tr("newChat.addRemoteProject.toastListFailed"),
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
      entries.set([]);
    } finally {
      if (mySeq === requestSeq) loadingList.set(false);
    }
  }

  // Reset state cleanly ONLY on false->true open transition; preserve browse state if hosts() refreshes while open.
  effect(() => {
    const isOpen = props.open();
    if (!isOpen) {
      wasOpen = false;
      requestSeq += 1;
      loadingList.set(false);
      setBusyState(false);
      return;
    }
    const list = props.hosts();
    const cur = selectedHostId();
    const valid = list.some((h) => h.id === cur);
    const nextHost = valid ? cur : (list[0]?.id ?? "");
    if (!wasOpen) {
      wasOpen = true;
      selectedHostId.set(nextHost);
      mode.set("existing");
      path.set("");
      parent.set(null);
      entries.set([]);
      return;
    }
    if (!valid && nextHost !== cur) {
      requestSeq += 1;
      selectedHostId.set(nextHost);
      mode.set("existing");
      path.set("");
      parent.set(null);
      entries.set([]);
    }
  });

  const existingProjects = () =>
    deriveSshExistingProjects(props.workspaces(), props.sessions(), selectedHostId());

  function switchHost(hostId: string): void {
    if (busy() || hostId === selectedHostId()) return;
    requestSeq += 1;
    selectedHostId.set(hostId);
    mode.set("existing");
    path.set("");
    parent.set(null);
    entries.set([]);
  }

  function enterBrowseMode(): void {
    if (busy()) return;
    mode.set("browse");
    const hostId = selectedHostId();
    if (!hostId) return;
    const initialPath = path().trim() || "~";
    void refreshList(hostId, initialPath);
  }

  async function handleConfirmAdd(): Promise<void> {
    if (busy()) return;
    const hostId = selectedHostId();
    const targetPath = path().trim();
    if (!hostId) return;
    if (!targetPath) {
      showToast({ title: tr("newChat.addRemoteProject.toastPathEmpty"), tone: "error" });
      return;
    }
    setBusyState(true);
    try {
      const st = await props.adapter.statPath(hostId, targetPath);
      let finalPath = st.resolvedPath || targetPath;
      if (st.kind === "file") {
        showToast({
          title: trVars("newChat.addRemoteProject.toastPathIsFile", { path: finalPath }),
          tone: "error",
        });
        return;
      }
      if (st.kind === "missing") {
        const confirmed = await requestConfirm({
          testID: "add-remote-mkdir-confirm",
          title: tr("newChat.addRemoteProject.confirmCreateTitle"),
          description: trVars("newChat.addRemoteProject.confirmCreateDesc", {
            path: finalPath,
            hostId,
          }),
          confirmLabel: tr("newChat.addRemoteProject.confirmCreateOk"),
          cancelLabel: tr("newChat.addRemoteProject.cancel"),
        });
        if (!confirmed) return;
        const created = await props.adapter.mkdirP(hostId, finalPath);
        finalPath = created.resolvedPath || finalPath;
      }
      await props.onProjectAdded({ hostId, path: finalPath });
      setBusyState(false);
      props.onOpenChange(false);
    } catch (err) {
      reportSilentError("AddRemoteProjectDialog.confirmAdd", err);
      showToast({
        title: tr("newChat.addRemoteProject.toastAddFailed"),
        description: err instanceof Error ? err.message : undefined,
        tone: "error",
      });
    } finally {
      setBusyState(false);
    }
  }

  return (
    <If when={props.open()}>
      <View
        testID="add-remote-project-backdrop"
        onPress={() => {
          if (!busy()) props.onOpenChange(false);
        }}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 10040,
          backgroundColor: modalOverlayColor(),
          alignItems: "center",
          justifyContent: "center",
          padding: SPACE["4"],
        }}
      >
        <View
          testID="add-remote-project-dialog"
          onPress={() => {
            // Stop backdrop dismissal when clicking inside the modal surface.
          }}
          style={{
            width: 560,
            maxWidth: "100%",
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            boxShadow: themeShadow("menu"),
            overflow: "hidden",
          }}
        >
          {/* Header with bottom divider */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: SPACE["3"],
              paddingHorizontal: SPACE["5"],
              paddingTop: SPACE["5"],
              paddingBottom: SPACE["3.5"],
              borderBottomWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
              <Text
                style={{
                  fontSize: FONT.base,
                  fontWeight: WEIGHT.semibold,
                  color: themeColor("text-primary", tokens().textPrimary),
                }}
              >
                {tr("newChat.addRemoteProject.title")}
              </Text>
              <Text
                style={{
                  fontSize: FONT.xs,
                  color: themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {tr("newChat.addRemoteProject.hint")}
              </Text>
            </View>
            <Button
              testID="add-remote-project-close-btn"
              disabled={busy()}
              accessibilityLabel={tr("newChat.addRemoteProject.cancel")}
              onPress={() => props.onOpenChange(false)}
              hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
              activeStyle={{ opacity: 0.75 }}
              style={{
                width: 28,
                height: 28,
                borderRadius: RADIUS.full,
                alignItems: "center",
                justifyContent: "center",
                opacity: busy() ? 0.45 : 1,
              }}
            >
              <Icon name="x" size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
            </Button>
          </View>

          {/* Main Body */}
          <View style={{ paddingHorizontal: SPACE["5"], paddingVertical: SPACE["4"], gap: SPACE["4"] }}>
          <If
            when={props.hosts().length > 0}
            else={
              <View
                testID="add-remote-project-no-hosts"
                style={{
                  padding: SPACE["4"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                  backgroundColor: themeColor("surface", tokens().surfaceCard),
                  gap: SPACE["3"],
                  alignItems: "flex-start",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT["13"],
                    color: themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {tr("newChat.addRemoteProject.empty")}
                </Text>
                <If when={Boolean(props.onOpenRemoteSettings)}>
                  <Button
                    testID="add-remote-open-settings-btn"
                    disabled={busy()}
                    onPress={() => {
                      props.onOpenChange(false);
                      props.onOpenRemoteSettings?.();
                    }}
                    hoverStyle={{
                      backgroundColor: themeColor("confirm-btn-secondary-hover", tokens().surfaceHover),
                    }}
                    activeStyle={{ opacity: 0.78 }}
                    style={{
                      height: SPACE["8"],
                      paddingHorizontal: SPACE["3"],
                      borderRadius: RADIUS.full,
                      borderWidth: 1,
                      borderColor: themeColor("confirm-btn-secondary-border", tokens().borderDefault),
                      backgroundColor: themeColor("surface", tokens().surfaceCard),
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT.xs,
                        fontWeight: WEIGHT.medium,
                        color: themeColor("confirm-btn-secondary-text", tokens().textPrimary),
                      }}
                    >
                      {tr("newChat.addRemoteProject.openSettings")}
                    </Text>
                  </Button>
                </If>
              </View>
            }
          >
            {/* SSH Host Selector */}
            <View style={{ gap: SPACE["1.5"] }}>
              <Text
                style={{
                  fontSize: FONT.xs,
                  fontWeight: WEIGHT.medium,
                  color: themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {tr("newChat.addRemoteProject.host")}
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                <Each of={props.hosts()} key={(h) => h.id}>
                  {(h) => {
                    const active = () => h().id === selectedHostId();
                    return (
                      <Button
                        testID={`add-remote-host-${h().id}`}
                        disabled={busy()}
                        onPress={() => switchHost(h().id)}
                        hoverStyle={
                          busy()
                            ? undefined
                            : { backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }
                        }
                        activeStyle={busy() ? undefined : { opacity: 0.8 }}
                        style={{
                          height: 30,
                          paddingHorizontal: SPACE["3"],
                          borderRadius: RADIUS.full,
                          borderWidth: 1,
                          borderColor: active()
                            ? themeColor("focus-ring", tokens().accentBg)
                            : themeColor("border-default", tokens().borderDefault),
                          backgroundColor: active()
                            ? themeColor("surface-chip", tokens().surfaceHover)
                            : themeColor("surface", tokens().surfaceCard),
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SPACE["1.5"],
                          opacity: busy() ? 0.55 : 1,
                        }}
                      >
                        <Icon
                          name="cloud"
                          size={13}
                          color={
                            active()
                              ? themeColor("text-primary", tokens().textPrimary)
                              : themeColor("text-secondary", tokens().textSecondary)
                          }
                        />
                        <Text
                          style={{
                            fontSize: FONT["13"],
                            fontWeight: active() ? WEIGHT.medium : WEIGHT.normal,
                            color: themeColor("text-primary", tokens().textPrimary),
                          }}
                        >
                          {h().id}
                        </Text>
                      </Button>
                    );
                  }}
                </Each>
              </View>
            </View>

            {/* Mode Segmented Tabs: Existing Projects | Browse Folders */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1"],
                padding: 3,
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("segmented-track", tokens().surfaceCard),
                alignSelf: "flex-start",
                opacity: busy() ? 0.6 : 1,
              }}
            >
              <Button
                testID="add-remote-tab-existing"
                disabled={busy()}
                onPress={() => {
                  if (busy()) return;
                  mode.set("existing");
                  path.set("");
                }}
                activeStyle={busy() ? undefined : { opacity: 0.8 }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["3"],
                  borderRadius: RADIUS.full,
                  backgroundColor:
                    mode() === "existing"
                      ? themeColor("segmented-selected-bg", tokens().surfaceElevated)
                      : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: WEIGHT.medium,
                    color:
                      mode() === "existing"
                        ? themeColor("text-primary", tokens().textPrimary)
                        : themeColor("segmented-option-fg", tokens().textSecondary),
                  }}
                >
                  {tr("newChat.addRemoteProject.tabExisting")}
                </Text>
              </Button>
              <Button
                testID="add-remote-tab-browse"
                disabled={busy()}
                onPress={() => enterBrowseMode()}
                activeStyle={busy() ? undefined : { opacity: 0.8 }}
                style={{
                  height: 28,
                  paddingHorizontal: SPACE["3"],
                  borderRadius: RADIUS.full,
                  backgroundColor:
                    mode() === "browse"
                      ? themeColor("segmented-selected-bg", tokens().surfaceElevated)
                      : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text
                  style={{
                    fontSize: FONT.xs,
                    fontWeight: WEIGHT.medium,
                    color:
                      mode() === "browse"
                        ? themeColor("text-primary", tokens().textPrimary)
                        : themeColor("segmented-option-fg", tokens().textSecondary),
                  }}
                >
                  {tr("newChat.addRemoteProject.tabBrowse")}
                </Text>
              </Button>
            </View>

            {/* Tab Body */}
            <If
              when={mode() === "existing"}
              else={
                <View style={{ gap: SPACE["2.5"] }}>
                  {/* Path bar: Parent + Path Input + Refresh */}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                    <Button
                      testID="add-remote-parent-btn"
                      disabled={busy() || loadingList() || !parent()}
                      accessibilityLabel={tr("newChat.addRemoteProject.parent")}
                      onPress={() => {
                        const p = parent();
                        if (p && !busy()) void refreshList(selectedHostId(), p);
                      }}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      activeStyle={{ opacity: 0.78 }}
                      style={{
                        width: SPACE["8"],
                        height: SPACE["8"],
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("settings-input-border", tokens().borderDefault),
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: busy() || loadingList() || !parent() ? 0.45 : 1,
                      }}
                    >
                      <Icon
                        name="chevron-left"
                        size={14}
                        color={themeColor("text-primary", tokens().textPrimary)}
                      />
                    </Button>
                    <View
                      style={{
                        flex: 1,
                        minWidth: 0,
                        height: SPACE["8"],
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("settings-input-border", tokens().borderDefault),
                        backgroundColor: themeColor("settings-input-bg", tokens().surfaceCard),
                        paddingHorizontal: SPACE["3"],
                        justifyContent: "center",
                        opacity: busy() ? 0.6 : 1,
                      }}
                    >
                      <Input
                        testID="add-remote-path-input"
                        disabled={busy()}
                        value={path()}
                        placeholder="/srv/project"
                        onChange={({ value }) => {
                          if (!busy()) path.set(value);
                        }}
                        onCompositionChange={({ composing }) => imeComposing.set(composing)}
                        onSubmit={() => {
                          if (imeComposing() || busy()) return;
                          const p = path().trim();
                          if (p) void refreshList(selectedHostId(), p);
                        }}
                        style={{
                          width: "100%",
                          backgroundColor: "transparent",
                          borderWidth: 0,
                          paddingHorizontal: 0,
                          paddingVertical: 0,
                          fontSize: FONT["13"],
                          color: themeColor("settings-input-text", tokens().textPrimary),
                          placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
                        }}
                      />
                    </View>
                    <Button
                      testID="add-remote-refresh-btn"
                      disabled={busy() || loadingList()}
                      accessibilityLabel={tr("newChat.addRemoteProject.refresh")}
                      onPress={() => {
                        if (!busy()) void refreshList(selectedHostId(), path().trim() || "~");
                      }}
                      hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                      activeStyle={{ opacity: 0.78 }}
                      style={{
                        width: SPACE["8"],
                        height: SPACE["8"],
                        borderRadius: RADIUS.full,
                        borderWidth: 1,
                        borderColor: themeColor("settings-input-border", tokens().borderDefault),
                        alignItems: "center",
                        justifyContent: "center",
                        opacity: busy() || loadingList() ? 0.45 : 1,
                      }}
                    >
                      <Icon
                        name="rotate-cw"
                        size={13}
                        color={themeColor("text-secondary", tokens().textSecondary)}
                      />
                    </Button>
                  </View>

                  {/* Subdirectories list */}
                  <View
                    style={{
                      height: 220,
                      borderRadius: RADIUS.lg,
                      borderWidth: 1,
                      borderColor: themeColor("border-default", tokens().borderDefault),
                      backgroundColor: themeColor("surface", tokens().surfaceCard),
                      padding: SPACE["1.5"],
                    }}
                  >
                    <If
                      when={loadingList()}
                      else={
                        <If
                          when={entries().length > 0}
                          else={
                            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                              <Text
                                style={{
                                  fontSize: FONT["13"],
                                  color: themeColor("text-tertiary", tokens().textTertiary),
                                }}
                              >
                                {tr("newChat.addRemoteProject.noSubdirs")}
                              </Text>
                            </View>
                          }
                        >
                          <Scroll style={{ flex: 1 }}>
                            <View style={{ gap: 2 }}>
                              <Each of={entries()} key={(e) => e.childPath}>
                                {(entry) => (
                                  <Button
                                    testID={`add-remote-entry-${entry().name}`}
                                    disabled={busy()}
                                    onPress={() => {
                                      if (!busy()) void refreshList(selectedHostId(), entry().childPath);
                                    }}
                                    hoverStyle={
                                      busy()
                                        ? undefined
                                        : { backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }
                                    }
                                    activeStyle={busy() ? undefined : { opacity: 0.78 }}
                                    style={{
                                      width: "100%",
                                      height: 34,
                                      borderRadius: RADIUS.lg,
                                      paddingHorizontal: SPACE["2.5"],
                                      flexDirection: "row",
                                      alignItems: "center",
                                      gap: SPACE["2"],
                                      opacity: busy() ? 0.55 : 1,
                                    }}
                                  >
                                    <Icon
                                      name={entry().kind === "symlink" ? "folder-symlink" : "folder"}
                                      size={15}
                                      color={themeColor("folder-item-icon", tokens().textSecondary)}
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
                                    <Icon
                                      name="chevron-right"
                                      size={12}
                                      color={themeColor("text-tertiary", tokens().textTertiary)}
                                    />
                                  </Button>
                                )}
                              </Each>
                            </View>
                          </Scroll>
                        </If>
                      }
                    >
                      <View
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: SPACE["2"],
                        }}
                      >
                        <Spinner size={14} color={themeColor("text-secondary", tokens().textSecondary)} />
                        <Text
                          style={{
                            fontSize: FONT["13"],
                            color: themeColor("text-secondary", tokens().textSecondary),
                          }}
                        >
                          {tr("newChat.addRemoteProject.loading")}
                        </Text>
                      </View>
                    </If>
                  </View>
                </View>
              }
            >
              {/* Existing projects tab */}
              <View
                style={{
                  height: 220,
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                  backgroundColor: themeColor("surface", tokens().surfaceCard),
                  padding: SPACE["1.5"],
                }}
              >
                <If
                  when={existingProjects().length > 0}
                  else={
                    <View
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        paddingHorizontal: SPACE["4"],
                        gap: SPACE["2.5"],
                      }}
                    >
                      <Text
                        style={{
                          fontSize: FONT["13"],
                          color: themeColor("text-secondary", tokens().textSecondary),
                          textAlign: "center",
                        }}
                      >
                        {tr("newChat.addRemoteProject.existingEmpty")}
                      </Text>
                      <Button
                        testID="add-remote-empty-browse-cta"
                        disabled={busy()}
                        onPress={() => enterBrowseMode()}
                        hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                        activeStyle={{ opacity: 0.78 }}
                        style={{
                          height: 28,
                          paddingHorizontal: SPACE["3"],
                          borderRadius: RADIUS.full,
                          borderWidth: 1,
                          borderColor: themeColor("border-default", tokens().borderDefault),
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: busy() ? 0.5 : 1,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: FONT.xs,
                            fontWeight: WEIGHT.medium,
                            color: themeColor("text-primary", tokens().textPrimary),
                          }}
                        >
                          {tr("newChat.addRemoteProject.tabBrowse")}
                        </Text>
                      </Button>
                    </View>
                  }
                >
                  <Scroll style={{ flex: 1 }}>
                    <View style={{ gap: 2 }}>
                      <Each of={existingProjects()} key={(p) => p.path}>
                        {(proj) => {
                          const selected = () => path().trim() === proj().path;
                          return (
                            <Button
                              testID={`add-remote-existing-${proj().name}`}
                              disabled={busy()}
                              onPress={() => {
                                if (!busy()) path.set(proj().path);
                              }}
                              hoverStyle={
                                busy()
                                  ? undefined
                                  : { backgroundColor: themeColor("folder-item-hover", tokens().surfaceHover) }
                              }
                              activeStyle={busy() ? undefined : { opacity: 0.78 }}
                              style={{
                                width: "100%",
                                borderRadius: RADIUS.lg,
                                paddingHorizontal: SPACE["3"],
                                paddingVertical: SPACE["2"],
                                backgroundColor: selected()
                                  ? themeColor("folder-item-hover", tokens().surfaceHover)
                                  : "transparent",
                                flexDirection: "row",
                                alignItems: "center",
                                gap: SPACE["2.5"],
                                opacity: busy() ? 0.55 : 1,
                              }}
                            >
                              <Icon
                                name="folder"
                                size={16}
                                color={themeColor("folder-item-icon", tokens().textSecondary)}
                              />
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <Text
                                  style={{
                                    fontSize: FONT["13"],
                                    fontWeight: WEIGHT.medium,
                                    color: themeColor("folder-item-name", tokens().textPrimary),
                                    numberOfLines: 1,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {proj().name}
                                </Text>
                                <Text
                                  style={{
                                    fontSize: FONT.xs,
                                    color: themeColor("folder-item-path", tokens().textSecondary),
                                    numberOfLines: 1,
                                    textOverflow: "ellipsis",
                                  }}
                                >
                                  {proj().path}
                                </Text>
                              </View>
                              <If when={selected()}>
                                <Icon
                                  name="check"
                                  size={14}
                                  color={themeColor("focus-ring", tokens().accentBg)}
                                />
                              </If>
                            </Button>
                          );
                        }}
                      </Each>
                    </View>
                  </Scroll>
                </If>
              </View>
            </If>
          </If>
          </View>

          {/* Footer with top divider */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: SPACE["2"],
              paddingHorizontal: SPACE["5"],
              paddingVertical: SPACE["3.5"],
              borderTopWidth: 1,
              borderColor: themeColor("border-default", tokens().borderDefault),
            }}
          >
            <Button
              testID="add-remote-cancel-btn"
              disabled={busy()}
              onPress={() => props.onOpenChange(false)}
              hoverStyle={{
                backgroundColor: themeColor("confirm-btn-secondary-hover", tokens().surfaceHover),
              }}
              activeStyle={{ opacity: 0.78 }}
              style={{
                height: 34,
                paddingHorizontal: SPACE["4"],
                borderRadius: RADIUS.full,
                borderWidth: 1,
                borderColor: themeColor("confirm-btn-secondary-border", tokens().borderDefault),
                backgroundColor: "transparent",
                alignItems: "center",
                justifyContent: "center",
                opacity: busy() ? 0.5 : 1,
              }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: WEIGHT.medium,
                  color: themeColor("confirm-btn-secondary-text", tokens().textPrimary),
                }}
              >
                {tr("newChat.addRemoteProject.cancel")}
              </Text>
            </Button>
            <Button
              testID="add-remote-submit-btn"
              disabled={busy() || !selectedHostId() || !path().trim()}
              onPress={() => void handleConfirmAdd()}
              hoverStyle={{
                backgroundColor: themeColor("confirm-btn-primary-hover", tokens().accentHover),
              }}
              activeStyle={{ opacity: 0.8 }}
              style={{
                height: 34,
                paddingHorizontal: SPACE["4"],
                borderRadius: RADIUS.full,
                backgroundColor: themeColor("confirm-btn-primary-bg", tokens().accentBg),
                opacity: busy() || !selectedHostId() || !path().trim() ? 0.5 : 1,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: SPACE["1.5"],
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
                {tr("newChat.addRemoteProject.add")}
              </Text>
            </Button>
          </View>
        </View>
      </View>
    </If>
  );
}
