/**
 * Project Cloud Files & Resources Panel (`M6:team/ProjectFilesPage`).
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/team/pages/ProjectFilesPage.tsx`
 *
 * AWB Hide List / ADR-0039 red line:
 *   - Strictly `awb` (shared / git) and `ssh` ONLY. Zero SVN resources or controls.
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { connectionMode, credentials, refreshCurrentCredentials, sshHosts } from "../../state/appStore";
import {
  addProjectResourceAction,
  loadProjectResourceFilesAction,
  mutateProjectSharedFileAction,
  projectDeletedFiles,
  projectFileHistory,
  projectFilesByResource,
  projectResourcesByProject,
  removeProjectResourceAction,
} from "../../state/teamP1Store";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  filterEntriesForDirectory,
  formatBytes,
  isBrowsableProjectResource,
  isValidProjectFileName,
  projectFileBreadcrumbs,
  visibleFileVersions,
} from "./orgPagesModel";

export function ProjectCloudFilesPanel(props: { projectId: string }) {
  const tokens = () => activeTheme().tokens;
  const selectedResId = signal<string>("");
  const currentPath = signal<string>("");
  const addKind = signal<"shared" | "git" | "ssh">("shared");
  const labelDraft = signal("");
  const gitUrlDraft = signal("");
  const sshSourceHostId = signal("");
  const sshHostDraft = signal("");
  const sshUserDraft = signal("root");
  const sshPortDraft = signal("22");
  const sshAuthDraft = signal<"key" | "password">("key");
  const sshSecretDraft = signal("");
  const sshDirDraft = signal("");
  const mkdirDraft = signal("");
  const renamingPath = signal<string | null>(null);
  const renameNameDraft = signal("");

  // ADR-0039 red line: defensively strip any non-browsable/SVN resources
  const resources = () =>
    (projectResourcesByProject()[props.projectId] ?? []).filter((r) => isBrowsableProjectResource(r));
  const activeResource = () =>
    resources().find((r) => r.id === selectedResId()) ?? resources()[0] ?? null;
  const rawEntries = () => (activeResource() ? projectFilesByResource()[activeResource()!.id] ?? [] : []);
  const entries = () =>
    filterEntriesForDirectory(rawEntries(), currentPath(), connectionMode() === "demo");
  const crumbs = () => projectFileBreadcrumbs(currentPath());
  const isSharedWritable = () =>
    Boolean(activeResource() && activeResource()!.kind === "awb" && activeResource()!.ref?.source === "shared");

  function navigateToPath(nextPath: string): void {
    currentPath.set(nextPath);
    renamingPath.set(null);
    const res = activeResource();
    if (res && connectionMode() === "real") {
      void loadProjectResourceFilesAction(
        connectionMode(),
        credentials(),
        res,
        nextPath,
        refreshCurrentCredentials,
      );
    }
  }

  async function handleAddResource(): Promise<void> {
    if (addKind() === "git" && !gitUrlDraft().trim()) return;
    let payload:
      | { kind: "awb"; ref: { source: "shared" | "git" | "new"; git_url?: string; ref?: string; name?: string }; label?: string }
      | { kind: "ssh"; ref: { host?: string; port?: number; user?: string; auth?: "key" | "password"; dir?: string }; source_host_id?: string; secret?: string; label?: string };

    if (addKind() === "ssh") {
      const dir = sshDirDraft().trim();
      const sourceHostId = sshSourceHostId().trim();
      if (sourceHostId) {
        payload = {
          kind: "ssh",
          source_host_id: sourceHostId,
          ref: dir ? { dir } : {},
          label: labelDraft().trim() || sourceHostId,
        };
      } else {
        const host = sshHostDraft().trim();
        const user = sshUserDraft().trim();
        const portNum = Number(sshPortDraft().trim() || "22");
        const secret = sshSecretDraft().trim();
        if (!host || !user || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
          showToast({ title: tr("team.org.files.sshInvalidHost"), tone: "error" });
          return;
        }
        if (connectionMode() === "real" && !secret) {
          showToast({ title: tr("team.org.files.sshSecretRequired"), tone: "error" });
          return;
        }
        payload = {
          kind: "ssh",
          ref: { host, port: portNum, user, auth: sshAuthDraft(), ...(dir ? { dir } : {}) },
          ...(secret ? { secret } : {}),
          label: labelDraft().trim() || `${user}@${host}`,
        };
      }
    } else if (addKind() === "git") {
      payload = {
        kind: "awb",
        ref: { source: "git", git_url: gitUrlDraft().trim(), ref: "main" },
        label: labelDraft().trim() || gitUrlDraft().trim(),
      };
    } else {
      payload = {
        kind: "awb",
        ref: { source: "shared" },
        label: labelDraft().trim() || "Shared Cloud Folder",
      };
    }

    await addProjectResourceAction(
      connectionMode(),
      credentials(),
      props.projectId,
      payload,
      refreshCurrentCredentials,
    );
    labelDraft.set("");
    gitUrlDraft.set("");
    sshSourceHostId.set("");
    sshHostDraft.set("");
    sshSecretDraft.set("");
    sshDirDraft.set("");
    showToast({ title: tr("team.p1.resourceAdded"), tone: "success" });
  }

  async function handleMkdir(): Promise<void> {
    const res = activeResource();
    const clean = mkdirDraft().trim();
    if (!res || !clean) return;
    if (!isValidProjectFileName(clean)) {
      showToast({ title: tr("team.org.files.badName"), tone: "error" });
      return;
    }
    const targetPath = currentPath() ? `${currentPath()}/${clean}` : clean;
    await mutateProjectSharedFileAction(
      connectionMode(),
      credentials(),
      res.id,
      { kind: "mkdir", path: targetPath },
      refreshCurrentCredentials,
    );
    mkdirDraft.set("");
    showToast({ title: `${tr("rsb.mkdir")}: ${clean}`, tone: "success" });
  }

  async function handleCommitRename(oldPath: string): Promise<void> {
    const res = activeResource();
    const nextName = renameNameDraft().trim();
    renamingPath.set(null);
    if (!res || !nextName) return;
    if (!isValidProjectFileName(nextName)) {
      showToast({ title: tr("team.org.files.badName"), tone: "error" });
      return;
    }
    const parent = oldPath.split("/").slice(0, -1).join("/");
    const nextPath = parent ? `${parent}/${nextName}` : nextName;
    if (nextPath === oldPath) return;
    await mutateProjectSharedFileAction(
      connectionMode(),
      credentials(),
      res.id,
      { kind: "move", from: oldPath, to: nextPath },
      refreshCurrentCredentials,
    );
  }

  async function handleDeleteFile(entryPath: string, entryName: string): Promise<void> {
    const res = activeResource();
    if (!res) return;
    const ok = await requestConfirm({
      testID: "confirm-dialog",
      title: trVars("team.org.files.deleteTitle", { name: entryName }),
      description: tr("team.org.files.deleteDesc"),
      destructive: true,
    });
    if (!ok) return;
    await mutateProjectSharedFileAction(
      connectionMode(),
      credentials(),
      res.id,
      { kind: "delete", path: entryPath },
      refreshCurrentCredentials,
    );
  }

  const fieldStyle = () => ({
    paddingHorizontal: SPACE["2"],
    paddingVertical: SPACE["1"],
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: themeColor("chat-input-border", tokens().chatInputBorder),
    backgroundColor: themeColor("chat-input-bg", tokens().chatInputBg),
    fontSize: FONT["13"],
    color: themeColor("text-primary", tokens().textPrimary),
  });

  return (
    <View
      testID={`team-project-resources-${props.projectId}`}
      style={{
        padding: SPACE["2.5"],
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
        gap: SPACE["2"],
      }}
    >
      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
        {`${tr("team.p1.projectResources")} (${resources().length})`}
      </Text>

      {/* Resource switcher chips (shared / git / ssh ONLY) */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
        <Each of={resources()} key={(r) => r.id}>
          {(res) => (
            <View
              testID={`team-proj-res-${res().id}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SPACE["1.5"],
                paddingHorizontal: SPACE["2"],
                paddingVertical: SPACE["1"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor:
                  activeResource()?.id === res().id
                    ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                    : themeColor("border-default", tokens().borderDefault),
                backgroundColor:
                  activeResource()?.id === res().id
                    ? themeColor("accent-soft", tokens().accentSoft)
                    : themeColor("surface-chip", tokens().surfaceCard),
              }}
            >
              <Button
                onPress={() => {
                  selectedResId.set(res().id);
                  currentPath.set("");
                  void loadProjectResourceFilesAction(
                    connectionMode(),
                    credentials(),
                    res(),
                    "",
                    refreshCurrentCredentials,
                  );
                }}
              >
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {res().label || `${res().kind.toUpperCase()} Resource`}
                </Text>
              </Button>
              <Button
                testID={`team-proj-res-del-${res().id}`}
                onPress={() =>
                  void removeProjectResourceAction(
                    connectionMode(),
                    credentials(),
                    props.projectId,
                    res().id,
                    refreshCurrentCredentials,
                  )
                }
                style={{ padding: 1 }}
              >
                <Icon name="x" size={10} color={themeColor("error-fg", tokens().destructive)} />
              </Button>
            </View>
          )}
        </Each>
      </View>

      {/* Add resource form — strictly shared / git / ssh (NO SVN) */}
      <View style={{ flexDirection: "row", gap: SPACE["1.5"], flexWrap: "wrap", alignItems: "center" }}>
        {(["shared", "git", "ssh"] as const).map((k) => (
          <Button
            testID={`team-proj-res-kind-${k}`}
            onPress={() => addKind.set(k)}
            style={{
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              backgroundColor:
                addKind() === k
                  ? themeColor("accent-soft", tokens().accentSoft)
                  : themeColor("surface-chip", tokens().surfaceCard),
            }}
          >
            <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
              {k.toUpperCase()}
            </Text>
          </Button>
        ))}
        <View style={{ flex: 1, minWidth: 120 }}>
          <Input
            testID="team-proj-res-label-input"
            value={labelDraft()}
            placeholder={tr("team.p1.resourceLabelPlaceholder")}
            onChange={({ value }) => labelDraft.set(value)}
            style={fieldStyle()}
          />
        </View>
        <If when={addKind() === "git"}>
          <View style={{ flex: 1, minWidth: 150 }}>
            <Input
              testID="team-proj-res-git-input"
              value={gitUrlDraft()}
              placeholder="https://gitlab.../repo.git"
              onChange={({ value }) => gitUrlDraft.set(value)}
              style={fieldStyle()}
            />
          </View>
        </If>
        <Button
          testID="team-proj-res-add-btn"
          onPress={() => void handleAddResource()}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1"],
            borderRadius: RADIUS.md,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
          }}
        >
          <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.p1.addResource")}
          </Text>
        </Button>
      </View>

      <If when={addKind() === "ssh"}>
        <View
          testID="team-proj-res-ssh-fields"
          style={{ gap: SPACE["1.5"], padding: SPACE["2"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }}
        >
          <If when={sshHosts().length > 0}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1"], alignItems: "center" }}>
              <Button
                testID="team-proj-res-ssh-manual-btn"
                onPress={() => sshSourceHostId.set("")}
                style={{
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["0.5"],
                  borderRadius: RADIUS.md,
                  backgroundColor: !sshSourceHostId() ? themeColor("accent-soft", tokens().accentSoft) : themeColor("surface-elevated", tokens().surfaceElevated),
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("team.org.files.sshManual")}
                </Text>
              </Button>
              <Each of={sshHosts()} key={(h) => h.id}>
                {(h) => (
                  <Button
                    testID={`team-proj-res-ssh-host-${h().id}`}
                    onPress={() => sshSourceHostId.set(h().id)}
                    style={{
                      paddingHorizontal: SPACE["2"],
                      paddingVertical: SPACE["0.5"],
                      borderRadius: RADIUS.md,
                      backgroundColor:
                        sshSourceHostId() === h().id
                          ? themeColor("accent-soft", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`${h().id} (${h().user}@${h().host})`}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>
          <If when={!sshSourceHostId()}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
              <View style={{ flex: 1, minWidth: 110 }}>
                <Input testID="team-proj-res-ssh-input" value={sshHostDraft()} placeholder={tr("team.org.files.sshHostPlaceholder")} onChange={({ value }) => sshHostDraft.set(value)} style={fieldStyle()} />
              </View>
              <View style={{ width: 85 }}>
                <Input testID="team-proj-res-ssh-user" value={sshUserDraft()} placeholder={tr("team.org.files.sshUserPlaceholder")} onChange={({ value }) => sshUserDraft.set(value)} style={fieldStyle()} />
              </View>
              <View style={{ width: 58 }}>
                <Input testID="team-proj-res-ssh-port" value={sshPortDraft()} placeholder="22" onChange={({ value }) => sshPortDraft.set(value)} style={fieldStyle()} />
              </View>
              <Button
                testID="team-proj-res-ssh-auth-toggle"
                onPress={() => sshAuthDraft.set(sshAuthDraft() === "key" ? "password" : "key")}
                style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated) }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {trVars("team.org.files.sshAuth", { mode: sshAuthDraft() })}
                </Text>
              </Button>
            </View>
            <Input
              testID="team-proj-res-ssh-secret"
              value={sshSecretDraft()}
              placeholder={sshAuthDraft() === "key" ? tr("team.org.files.sshKeyPlaceholder") : tr("team.org.files.sshPasswordPlaceholder")}
              onChange={({ value }) => sshSecretDraft.set(value)}
              style={fieldStyle()}
            />
          </If>
          <Input
            testID="team-proj-res-ssh-dir"
            value={sshDirDraft()}
            placeholder={tr("team.org.files.sshDirPlaceholder")}
            onChange={({ value }) => sshDirDraft.set(value)}
            style={fieldStyle()}
          />
        </View>
      </If>

      {/* Active Resource Browser: Breadcrumbs + Column Header + Up Row + Entries */}
      <If when={activeResource()}>
        {(res) => (
          <View testID="team-proj-cloud-files" style={{ gap: SPACE["2"] }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], flexWrap: "wrap" }}>
              <View testID="team-proj-files-crumbs" style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"], flexWrap: "wrap" }}>
                <Button onPress={() => navigateToPath("")}>
                  <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
                    {res().label || tr("team.p1.cloudFiles")}
                  </Text>
                </Button>
                <Each of={crumbs()} key={(part, i) => `${i}:${part}`}>
                  {(part, idx) => (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>›</Text>
                      <Button onPress={() => navigateToPath(crumbs().slice(0, idx() + 1).join("/"))}>
                        <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{part()}</Text>
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
              <If when={isSharedWritable()}>
                <Button
                  testID="team-proj-files-deleted-btn"
                  onPress={() =>
                    void mutateProjectSharedFileAction(
                      connectionMode(),
                      credentials(),
                      res().id,
                      { kind: "deleted" },
                      refreshCurrentCredentials,
                    )
                  }
                  style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.p1.recentlyDeleted")}
                  </Text>
                </Button>
              </If>
            </View>

            <View style={{ borderRadius: RADIUS.lg, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderDefault) }}>
              {/* Column header */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: SPACE["2"],
                  paddingHorizontal: SPACE["2.5"],
                  paddingVertical: SPACE["1.5"],
                  borderBottomWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderDefault),
                }}
              >
                <Text style={{ flex: 2, fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.files.name")}</Text>
                <Text style={{ width: 64, fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.files.size")}</Text>
                <Text style={{ width: 72, fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.files.updatedAt")}</Text>
                <View style={{ width: 92 }} />
              </View>

              {/* Up directory row */}
              <If when={Boolean(currentPath())}>
                <Button
                  testID="team-proj-files-up"
                  onPress={() => navigateToPath(crumbs().slice(0, -1).join("/"))}
                  hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SPACE["1.5"],
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1.5"],
                    borderBottomWidth: 1,
                    borderColor: themeColor("border-default", tokens().borderDefault),
                  }}
                >
                  <Icon name="arrow-left" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.org.files.up")}</Text>
                </Button>
              </If>

              <If
                when={entries().length > 0}
                else={
                  <Text style={{ padding: SPACE["3"], fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                    {isSharedWritable() ? tr("team.org.files.emptyShared") : tr("team.org.files.empty")}
                  </Text>
                }
              >
                <Each of={entries()} key={(e) => e.path}>
                  {(entry, idx) => (
                    <View
                      testID={`team-proj-file-${idx()}`}
                      style={{
                        paddingHorizontal: SPACE["2.5"],
                        paddingVertical: SPACE["1.5"],
                        borderBottomWidth: 1,
                        borderColor: themeColor("border-default", tokens().borderDefault),
                        flexDirection: "row",
                        alignItems: "center",
                        gap: SPACE["2"],
                      }}
                    >
                      <View style={{ flex: 2, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["1.5"] }}>
                        <Icon name={entry().kind === "dir" ? "folder" : "file-text"} size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
                        <If
                          when={renamingPath() === entry().path}
                          else={
                            <Button
                              testID={`team-proj-file-open-${idx()}`}
                              onPress={() => {
                                if (entry().kind === "dir") navigateToPath(entry().path);
                              }}
                              style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}
                            >
                              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE["1"] }}>
                                <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                                  {entry().name}
                                </Text>
                                <If when={Boolean(entry().conflict_of)}>
                                  <View style={{ paddingHorizontal: SPACE["1"], borderRadius: RADIUS.full, backgroundColor: themeColor("accent-soft", tokens().accentSoft) }}>
                                    <Text style={{ fontSize: FONT["10"], color: themeColor("card-status-awaiting", tokens().warning) }}>
                                      {tr("team.org.files.conflictCopy")}
                                    </Text>
                                  </View>
                                </If>
                              </View>
                            </Button>
                          }
                        >
                          <View
                            onKeyDown={(e) => {
                              if (e.key === "Escape") renamingPath.set(null);
                            }}
                            style={{ flex: 1, flexDirection: "row", gap: SPACE["1"] }}
                          >
                            <View style={{ flex: 1 }}>
                              <Input
                                testID={`team-proj-file-rename-input-${idx()}`}
                                value={renameNameDraft()}
                                onChange={({ value }) => renameNameDraft.set(value)}
                                onSubmit={() => void handleCommitRename(entry().path)}
                                style={fieldStyle()}
                              />
                            </View>
                            <Button onPress={() => void handleCommitRename(entry().path)} style={{ paddingHorizontal: SPACE["1.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg), justifyContent: "center" }}>
                              <Text style={{ fontSize: FONT["11"], color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>{tr("team.emp.detail.save")}</Text>
                            </Button>
                          </View>
                        </If>
                      </View>
                      <Text style={{ width: 64, fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>
                        {entry().kind === "dir" ? (entry().item_count !== undefined ? `${entry().item_count}` : "—") : formatBytes(entry().size_bytes)}
                      </Text>
                      <Text style={{ width: 72, fontSize: FONT["11"], color: themeColor("text-tertiary", tokens().textTertiary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                        {entry().updated_at ?? ""}
                      </Text>
                      <View style={{ width: 92, flexDirection: "row", justifyContent: "flex-end", gap: SPACE["1"], flexShrink: 0 }}>
                        <If when={isSharedWritable()}>
                          <Button
                            testID={`team-proj-file-rename-${idx()}`}
                            onPress={() => {
                              renamingPath.set(entry().path);
                              renameNameDraft.set(entry().name);
                            }}
                            style={{ padding: SPACE["0.5"] }}
                          >
                            <Icon name="pencil" size={11} color={themeColor("text-secondary", tokens().textSecondary)} />
                          </Button>
                          <Button
                            testID={`team-proj-file-hist-${idx()}`}
                            onPress={() =>
                              void mutateProjectSharedFileAction(
                                connectionMode(),
                                credentials(),
                                res().id,
                                { kind: "history", path: entry().path },
                                refreshCurrentCredentials,
                              )
                            }
                            style={{ paddingHorizontal: SPACE["1"], paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }}
                          >
                            <Text style={{ fontSize: FONT["11"], color: themeColor("text-secondary", tokens().textSecondary) }}>{tr("team.p1.history")}</Text>
                          </Button>
                          <Button
                            testID={`team-proj-file-del-${idx()}`}
                            onPress={() => void handleDeleteFile(entry().path, entry().name)}
                            style={{ padding: SPACE["0.5"] }}
                          >
                            <Icon name="trash-2" size={11} color={themeColor("error-fg", tokens().destructive)} />
                          </Button>
                        </If>
                      </View>
                    </View>
                  )}
                </Each>
              </If>
            </View>

            <If when={isSharedWritable()}>
              <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-proj-mkdir-input"
                    value={mkdirDraft()}
                    placeholder={tr("rsb.mkdirPlaceholder")}
                    onChange={({ value }) => mkdirDraft.set(value)}
                    onSubmit={() => void handleMkdir()}
                    style={fieldStyle()}
                  />
                </View>
                <Button
                  testID="team-proj-mkdir-btn"
                  onPress={() => void handleMkdir()}
                  style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceCard) }}
                >
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>{tr("rsb.mkdir")}</Text>
                </Button>
              </View>
            </If>

            <If when={visibleFileVersions(projectFileHistory()).length > 0}>
              <View style={{ padding: SPACE["2"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceCard), gap: SPACE["1"] }}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.p1.fileVersions")}
                </Text>
                <Each of={visibleFileVersions(projectFileHistory())} key={(v) => v.id}>
                  {(ver) => (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["1.5"] }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                        {`${ver().path} · ${ver().action} · ${formatBytes(ver().size_bytes)} (${ver().created_at})`}
                      </Text>
                      <Button
                        onPress={() =>
                          void mutateProjectSharedFileAction(
                            connectionMode(),
                            credentials(),
                            res().id,
                            { kind: "restore", versionId: ver().id },
                            refreshCurrentCredentials,
                          )
                        }
                        style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: 1, borderRadius: RADIUS.sm, backgroundColor: themeColor("accent-soft", tokens().accentSoft) }}
                      >
                        <Text style={{ fontSize: FONT["11"], color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>{tr("team.skills.restore")}</Text>
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
            </If>

            <If when={projectDeletedFiles().length > 0}>
              <View style={{ padding: SPACE["2"], borderRadius: RADIUS.md, backgroundColor: themeColor("surface-chip", tokens().surfaceCard), gap: SPACE["1"] }}>
                <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("card-status-awaiting", tokens().warning) }}>
                  {tr("team.p1.recentlyDeleted")}
                </Text>
                <Each of={projectDeletedFiles()} key={(d) => d.id}>
                  {(del) => (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["1.5"] }}>
                      <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>{del().path}</Text>
                      <Button
                        testID={`team-proj-restore-del-${del().id}`}
                        onPress={() =>
                          void mutateProjectSharedFileAction(
                            connectionMode(),
                            credentials(),
                            res().id,
                            { kind: "restore", versionId: del().id },
                            refreshCurrentCredentials,
                          )
                        }
                        style={{ paddingHorizontal: SPACE["1.5"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.sm, backgroundColor: themeColor("accent-soft", tokens().accentSoft) }}
                      >
                        <Text style={{ fontSize: FONT["11"], color: themeColor("accent-cta-bg-pure", tokens().accentBg) }}>{tr("team.skills.restore")}</Text>
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
            </If>
          </View>
        )}
      </If>
    </View>
  );
}
