import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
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
import { activeTheme } from "../../theme/themeStore";

/** Project Cloud Files & Resources panel (`awb` Shared / Git + `ssh` ONLY; strictly zero SVN per ADR-0039). */
export function ProjectCloudFilesPanel(props: { projectId: string }) {
  const tokens = () => activeTheme().tokens;
  const selectedResId = signal<string>("");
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

  const resources = () => projectResourcesByProject()[props.projectId] ?? [];
  const activeResource = () =>
    resources().find((r) => r.id === selectedResId()) ?? resources()[0] ?? null;
  const entries = () => (activeResource() ? projectFilesByResource()[activeResource()!.id] ?? [] : []);
  const isSharedWritable = () =>
    Boolean(activeResource() && activeResource()!.kind === "awb" && activeResource()!.ref?.source === "shared");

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
          showToast({ title: "Valid SSH host, user, and port (1-65535) are required", tone: "error" });
          return;
        }
        if (connectionMode() === "real" && !secret) {
          showToast({ title: "SSH private key or password is required", tone: "error" });
          return;
        }
        payload = {
          kind: "ssh",
          ref: {
            host,
            port: portNum,
            user,
            auth: sshAuthDraft(),
            ...(dir ? { dir } : {}),
          },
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
    await mutateProjectSharedFileAction(
      connectionMode(),
      credentials(),
      res.id,
      { kind: "mkdir", path: clean },
      refreshCurrentCredentials,
    );
    mkdirDraft.set("");
    showToast({ title: `${tr("rsb.mkdir")}: ${clean}`, tone: "success" });
  }

  const fieldStyle = () => ({
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: tokens().chatInputBorder,
    backgroundColor: tokens().chatInputBg,
    fontSize: 13,
    color: tokens().textPrimary,
  });

  return (
    <View
      testID={`team-project-resources-${props.projectId}`}
      style={{
        padding: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: tokens().borderSubtle,
        backgroundColor: tokens().surfaceElevated,
        gap: 8,
      }}
    >
      <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textSecondary }}>
        {`${tr("team.p1.projectResources")} (${resources().length})`}
      </Text>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
        <Each of={resources()} key={(r) => r.id}>
          {(res) => (
            <View
              testID={`team-proj-res-${res().id}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: activeResource()?.id === res().id ? tokens().accentBg : tokens().borderSubtle,
                backgroundColor:
                  activeResource()?.id === res().id ? tokens().accentSoft : tokens().surfaceCard,
              }}
            >
              <Button
                onPress={() => {
                  selectedResId.set(res().id);
                  void loadProjectResourceFilesAction(
                    connectionMode(),
                    credentials(),
                    res(),
                    "",
                    refreshCurrentCredentials,
                  );
                }}
              >
                <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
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
                <Icon name="x" size={10} color={tokens().destructive} />
              </Button>
            </View>
          )}
        </Each>
      </View>

      <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
        {(["shared", "git", "ssh"] as const).map((k) => (
          <Button
            testID={`team-proj-res-kind-${k}`}
            onPress={() => addKind.set(k)}
            style={{
              paddingHorizontal: 7,
              paddingVertical: 3,
              borderRadius: 6,
              backgroundColor: addKind() === k ? tokens().accentSoft : tokens().surfaceCard,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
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
          style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
            {tr("team.p1.addResource")}
          </Text>
        </Button>
      </View>

      <If when={addKind() === "ssh"}>
        <View testID="team-proj-res-ssh-fields" style={{ gap: 6, padding: 8, borderRadius: 6, backgroundColor: tokens().surfaceCard }}>
          <If when={sshHosts().length > 0}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
              <Button
                testID="team-proj-res-ssh-manual-btn"
                onPress={() => sshSourceHostId.set("")}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: !sshSourceHostId() ? tokens().accentSoft : tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>Manual SSH</Text>
              </Button>
              <Each of={sshHosts()} key={(h) => h.id}>
                {(h) => (
                  <Button
                    testID={`team-proj-res-ssh-host-${h().id}`}
                    onPress={() => sshSourceHostId.set(h().id)}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 6,
                      backgroundColor: sshSourceHostId() === h().id ? tokens().accentSoft : tokens().surfaceElevated,
                    }}
                  >
                    <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                      {`${h().id} (${h().user}@${h().host})`}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>

          <If when={!sshSourceHostId()}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
              <View style={{ flex: 1, minWidth: 110 }}>
                <Input
                  testID="team-proj-res-ssh-input"
                  value={sshHostDraft()}
                  placeholder="host (e.g. 10.0.0.10)"
                  onChange={({ value }) => sshHostDraft.set(value)}
                  style={fieldStyle()}
                />
              </View>
              <View style={{ width: 85 }}>
                <Input
                  testID="team-proj-res-ssh-user"
                  value={sshUserDraft()}
                  placeholder="user"
                  onChange={({ value }) => sshUserDraft.set(value)}
                  style={fieldStyle()}
                />
              </View>
              <View style={{ width: 58 }}>
                <Input
                  testID="team-proj-res-ssh-port"
                  value={sshPortDraft()}
                  placeholder="22"
                  onChange={({ value }) => sshPortDraft.set(value)}
                  style={fieldStyle()}
                />
              </View>
              <Button
                testID="team-proj-res-ssh-auth-toggle"
                onPress={() => sshAuthDraft.set(sshAuthDraft() === "key" ? "password" : "key")}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{`auth: ${sshAuthDraft()}`}</Text>
              </Button>
            </View>
            <Input
              testID="team-proj-res-ssh-secret"
              value={sshSecretDraft()}
              placeholder={sshAuthDraft() === "key" ? "SSH Private Key (PEM)" : "SSH Password"}
              onChange={({ value }) => sshSecretDraft.set(value)}
              style={fieldStyle()}
            />
          </If>

          <Input
            testID="team-proj-res-ssh-dir"
            value={sshDirDraft()}
            placeholder="Remote directory (optional, e.g. /srv/app)"
            onChange={({ value }) => sshDirDraft.set(value)}
            style={fieldStyle()}
          />
        </View>
      </If>

      <If when={activeResource()}>
        {(res) => (
          <View testID="team-proj-cloud-files" style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textTertiary }}>
                {`${tr("team.p1.cloudFiles")} (${entries().length})`}
              </Text>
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
                  style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {tr("team.p1.recentlyDeleted")}
                  </Text>
                </Button>
              </If>
            </View>

            <View style={{ gap: 4 }}>
              <Each of={entries()} key={(e) => e.path}>
                {(entry, idx) => (
                  <View
                    testID={`team-proj-file-${idx()}`}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceCard,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 }}>
                      <Icon name={entry().kind === "dir" ? "folder" : "file-text"} size={12} color={tokens().textSecondary} />
                      <Text style={{ fontSize: 13, color: tokens().textPrimary, numberOfLines: 1, textOverflow: "ellipsis" }}>
                        {entry().path}
                      </Text>
                    </View>
                    <If when={isSharedWritable()}>
                      <View style={{ flexDirection: "row", gap: 4 }}>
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
                          style={{ paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceElevated }}
                        >
                          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{tr("team.p1.history")}</Text>
                        </Button>
                        <Button
                          testID={`team-proj-file-del-${idx()}`}
                          onPress={() =>
                            void mutateProjectSharedFileAction(
                              connectionMode(),
                              credentials(),
                              res().id,
                              { kind: "delete", path: entry().path },
                              refreshCurrentCredentials,
                            )
                          }
                          style={{ padding: 2 }}
                        >
                          <Icon name="trash-2" size={10} color={tokens().destructive} />
                        </Button>
                      </View>
                    </If>
                  </View>
                )}
              </Each>
            </View>

            <If when={isSharedWritable()}>
              <View style={{ flexDirection: "row", gap: 6 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-proj-mkdir-input"
                    value={mkdirDraft()}
                    placeholder={tr("rsb.mkdirPlaceholder")}
                    onChange={({ value }) => mkdirDraft.set(value)}
                    onSubmit={() => void handleMkdir()}
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().chatInputBorder,
                      backgroundColor: tokens().chatInputBg,
                      fontSize: 13,
                      color: tokens().textPrimary,
                    }}
                  />
                </View>
                <Button
                  testID="team-proj-mkdir-btn"
                  onPress={() => void handleMkdir()}
                  style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
                >
                  <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("rsb.mkdir")}</Text>
                </Button>
              </View>
            </If>

            <If when={projectFileHistory().length > 0}>
              <View style={{ padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceCard, gap: 3 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textSecondary }}>
                  {tr("team.p1.fileVersions")}
                </Text>
                <Each of={projectFileHistory()} key={(v) => v.id}>
                  {(ver) => (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                        {`${ver().path} · ${ver().action} (${ver().created_at})`}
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
                        style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.skills.restore")}</Text>
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
            </If>

            <If when={projectDeletedFiles().length > 0}>
              <View style={{ padding: 6, borderRadius: 6, backgroundColor: tokens().surfaceCard, gap: 3 }}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().warning }}>
                  {tr("team.p1.recentlyDeleted")}
                </Text>
                <Each of={projectDeletedFiles()} key={(d) => d.id}>
                  {(del) => (
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{del().path}</Text>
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
                        style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().accentSoft }}
                      >
                        <Text style={{ fontSize: 11, color: tokens().accentBg }}>{tr("team.skills.restore")}</Text>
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
