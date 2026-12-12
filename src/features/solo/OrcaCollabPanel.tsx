import { Scroll, Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { isWorktreeSupportedForWorkdir } from "../../protocol/capabilityGates";
import {
  activeSession,
  activeWorkspace,
  capabilitiesByEngine,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  ORCA_HARD_LIMIT,
  ORCA_SOFT_LIMIT,
  archiveOrcaWorker,
  createOrcaWorkerWithRuntime,
  endOrcaTeam,
  focusOrcaWorker,
  interruptOrcaWorkerWithRuntime,
  markOrcaWorkerDone,
  orcaTeamsByLead,
  seedDemoOrcaTeam,
  sendToOrcaWorkerWithRuntime,
  workersForLead,
} from "../../state/orcaStore";
import { activeTheme } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";

/** Host-orchestrated Orca Multi-Worker Collaboration panel (Lead <-> Workers roster, queue/steer, & feed). */
export function OrcaCollabPanel() {
  const tokens = () => activeTheme().tokens;
  const leadId = () => activeSession()?.id ?? (connectionMode() === "demo" ? "sess-1" : "");
  const team = () => (leadId() ? orcaTeamsByLead()[leadId()] : undefined);
  const workers = () => (leadId() ? workersForLead(leadId()) : []);
  const focusedWorker = () => workers().find((w) => w.focused) ?? workers()[0] ?? null;
  const worktreeGate = () => isWorktreeSupportedForWorkdir(activeWorkspace()?.rootUri ?? "");

  const creating = signal(false);
  const labelDraft = signal("");
  const roleDraft = signal("");
  const engineDraft = signal<AgentEngine>("claude-code");
  const branchDraft = signal("");
  const msgDraft = signal("");
  const deliveryMode = signal<"queue" | "steer">("queue");

  async function handleCreateWorker(): Promise<void> {
    if (!leadId()) return;
    const requestedBranch = worktreeGate().supported ? branchDraft() : "";
    const res = await createOrcaWorkerWithRuntime(
      leadId(),
      {
        label: labelDraft() || `worker-${workers().length + 1}`,
        role: roleDraft() || "Feature Worker",
        engine: engineDraft(),
        model: engineDraft() === "codex" ? "gpt-5.4" : "claude-sonnet-4-6",
        worktreeBranch: requestedBranch,
      },
      {
        mode: connectionMode(),
        creds: credentials(),
        workspaceRootUri: activeWorkspace()?.rootUri ?? "awb://default",
        refreshToken: refreshCurrentCredentials,
      },
    );
    if (!res.ok) {
      showToast({ title: res.error, tone: "error" });
      return;
    }
    if (res.softWarning) {
      showToast({ title: res.softWarning, tone: "info" });
    }
    labelDraft.set("");
    roleDraft.set("");
    branchDraft.set("");
    creating.set(false);
    showToast({ title: `${tr("orca.created")}: ${res.worker.label}`, tone: "success" });
  }

  function handleSendMessage(): void {
    const w = focusedWorker();
    const text = msgDraft().trim();
    if (!w || !text) return;
    const ws = activeWorkspace();
    const catalogIds = (capabilitiesByEngine()[w.engine]?.availableModels ?? []).map((m) => m.id);
    msgDraft.set("");
    void sendToOrcaWorkerWithRuntime(w.id, text, deliveryMode(), {
      mode: connectionMode(),
      creds: credentials(),
      workspaceId: ws?.id ?? "ws-1",
      workspaceRootUri: ws?.rootUri ?? "awb://default",
      catalogIds,
      refreshToken: refreshCurrentCredentials,
    });
  }

  function handleEndTeam(): void {
    const res = endOrcaTeam(leadId());
    if (!res.ok) {
      showToast({ title: res.error, tone: "error" });
      return;
    }
    showToast({ title: tr("orca.teamEnded"), tone: "info" });
  }

  return (
    <View testID="orca-collab-panel" style={{ flex: 1, minHeight: 0, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="network" size={14} color={tokens().accentBg} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {`${tr("orca.title")} (${workers().length}/${ORCA_HARD_LIMIT})`}
          </Text>
          <If when={workers().length > ORCA_SOFT_LIMIT}>
            <Text style={{ fontSize: 11, color: tokens().warning }}>{`>${ORCA_SOFT_LIMIT}`}</Text>
          </If>
        </View>
        <View style={{ flexDirection: "row", gap: 5 }}>
          <Button
            testID="orca-new-worker-toggle"
            onPress={() => creating.set(!creating())}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: tokens().accentBg,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Icon name="plus" size={11} color={tokens().accentFg} />
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("orca.newWorker")}
            </Text>
          </Button>
          <If when={team()?.status === "active" && workers().length > 0}>
            <Button
              testID="orca-end-team-btn"
              onPress={handleEndTeam}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: tokens().destructive,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("orca.endTeam")}</Text>
            </Button>
          </If>
        </View>
      </View>

      <If when={creating()}>
        <View
          testID="orca-create-worker-form"
          style={{
            padding: 10,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceCard,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: "row", gap: 6 }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="orca-worker-label-input"
                value={labelDraft()}
                placeholder={tr("orca.labelPlaceholder")}
                onChange={({ value }) => labelDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                testID="orca-worker-role-input"
                value={roleDraft()}
                placeholder={tr("orca.rolePlaceholder")}
                onChange={({ value }) => roleDraft.set(value)}
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
            </View>
          </View>

          <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <Button
              testID="orca-engine-claude"
              onPress={() => engineDraft.set("claude-code")}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor:
                  engineDraft() === "claude-code" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Claude Code</Text>
            </Button>
            <Button
              testID="orca-engine-codex"
              onPress={() => engineDraft.set("codex")}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor:
                  engineDraft() === "codex" ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Codex</Text>
            </Button>
            <If
              when={worktreeGate().supported}
              else={
                <Text testID="orca-worktree-gated" style={{ flex: 1, fontSize: 11, color: tokens().textTertiary }}>
                  {worktreeGate().reason || "Worktree unavailable"}
                </Text>
              }
            >
              <View style={{ flex: 1, minWidth: 120 }}>
                <Input
                  testID="orca-worker-branch-input"
                  value={branchDraft()}
                  placeholder="worktree branch (optional)"
                  onChange={({ value }) => branchDraft.set(value)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: tokens().chatInputBorder,
                    backgroundColor: tokens().chatInputBg,
                    fontSize: 11,
                    color: tokens().textPrimary,
                  }}
                />
              </View>
            </If>
            <Button
              testID="orca-create-worker-submit"
              onPress={() => void handleCreateWorker()}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: tokens().accentBg,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                {tr("dialog.confirm")}
              </Text>
            </Button>
          </View>
        </View>
      </If>

      <If
        when={workers().length > 0}
        else={
          <View
            testID="orca-empty-state"
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().borderSubtle,
              backgroundColor: tokens().surfaceCard,
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 13, color: tokens().textSecondary, textAlign: "center" }}>
              {tr("orca.empty")}
            </Text>
            <If when={connectionMode() === "demo"}>
              <Button
                testID="orca-seed-demo-btn"
                onPress={() => seedDemoOrcaTeam(leadId())}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 8,
                  backgroundColor: tokens().accentSoft,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentBg }}>
                  {tr("orca.seedDemo")}
                </Text>
              </Button>
            </If>
          </View>
        }
      >
        <View style={{ flex: 1, minHeight: 0, gap: 8 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Each of={workers()} key={(w) => w.id}>
              {(w) => (
                <Button
                  testID={`orca-worker-pill-${w().label}`}
                  onPress={() => focusOrcaWorker(leadId(), w().id)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: focusedWorker()?.id === w().id ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor:
                      focusedWorker()?.id === w().id ? tokens().accentSoft : tokens().surfaceCard,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
                    {w().label}
                  </Text>
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color:
                        w().status === "running"
                          ? tokens().info
                          : w().status === "done"
                            ? tokens().success
                            : w().status === "error"
                              ? tokens().destructive
                              : tokens().textTertiary,
                    }}
                  >
                    {w().status.toUpperCase()}
                  </Text>
                </Button>
              )}
            </Each>
          </View>

          <If when={focusedWorker()}>
            {(fw) => (
              <View
                testID="orca-focused-worker-card"
                style={{
                  flex: 1,
                  minHeight: 0,
                  padding: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: tokens().borderSubtle,
                  backgroundColor: tokens().surfaceCard,
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
                      {`${fw().label} · ${fw().role}`}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {`${fw().engine} · ${fw().model}${fw().worktreeBranch ? ` · ${fw().worktreeBranch}` : ""}${fw().queue.length ? ` · Q:${fw().queue.length}` : ""}`}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 4 }}>
                    <Button
                      testID="orca-worker-interrupt"
                      onPress={() => void interruptOrcaWorkerWithRuntime(connectionMode(), fw().id)}
                      style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().warning }}>{tr("team.stop")}</Text>
                    </Button>
                    <Button
                      testID="orca-worker-done"
                      onPress={() => markOrcaWorkerDone(fw().id)}
                      style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().success }}>{tr("orca.markDone")}</Text>
                    </Button>
                    <Button
                      testID="orca-worker-archive"
                      onPress={() => archiveOrcaWorker(fw().id)}
                      style={{ paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().destructive }}>{tr("orca.archive")}</Text>
                    </Button>
                  </View>
                </View>

                <Scroll style={{ flex: 1, minHeight: 80 }}>
                  <View style={{ gap: 6 }}>
                    <Each of={fw().messages} key={(m) => m.id}>
                      {(m) => (
                        <View
                          style={{
                            padding: 7,
                            borderRadius: 8,
                            backgroundColor:
                              m().from === "worker" ? tokens().surfaceElevated : tokens().accentSoft,
                            gap: 2,
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: "700", color: tokens().textTertiary }}>
                            {m().from.toUpperCase()}
                          </Text>
                          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{m().text}</Text>
                        </View>
                      )}
                    </Each>
                  </View>
                </Scroll>

                <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
                  <Button
                    testID="orca-delivery-toggle"
                    onPress={() => deliveryMode.set(deliveryMode() === "queue" ? "steer" : "queue")}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 5,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceElevated,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                      {deliveryMode() === "steer" ? tr("solo.queue.modeSteer") : tr("solo.queue.modeQueue")}
                    </Text>
                  </Button>
                  <View style={{ flex: 1 }}>
                    <Input
                      testID="orca-worker-msg-input"
                      value={msgDraft()}
                      placeholder={tr("orca.sendPlaceholder")}
                      onChange={({ value }) => msgDraft.set(value)}
                      onSubmit={handleSendMessage}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 5,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: tokens().chatInputBorder,
                        backgroundColor: tokens().chatInputBg,
                        fontSize: 12,
                        color: tokens().textPrimary,
                      }}
                    />
                  </View>
                  <Button
                    testID="orca-worker-send-btn"
                    onPress={handleSendMessage}
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 5,
                      borderRadius: 6,
                      backgroundColor: tokens().accentBg,
                    }}
                  >
                    <Icon name="send" size={11} color={tokens().accentFg} />
                  </Button>
                </View>
              </View>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
