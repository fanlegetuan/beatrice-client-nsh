import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  connectionMode,
  credentials,
  refreshCurrentCredentials,
  sshHosts,
} from "../../state/appStore";
import {
  activeFeedbackIssueDetail,
  claudeSubUsage,
  codexSubUsage,
  loadFeedbackIssueDetailAction,
  loadSshHostSecretAction,
  nodeUsageAllowed,
  nodeUsageQuotas,
  nodeUsageScope,
  personalUsageHistoryRows,
  personalUsageTaskRanking,
  refreshPersonalAndNodeUsageAction,
  refreshSubscriptionQuotasAction,
  registerSshProjectAction,
  unregisterSshProjectAction,
} from "../../state/p2NodeStore";
import {
  feedbackUpdatesList,
  loadAndAckFeedbackUpdatesAction,
  manageSquadSkillTemplateSpaceP2Action,
  serverProfile,
} from "../../state/teamP2Store";
import { activeTheme } from "../../theme/themeStore";

/** Real Claude/Codex Subscription Quota Windows, Personal Cross-Node History, Task Ranking & Node Leader Scope. */
export function SubscriptionAndPersonalUsageP2Panel(props: {
  cardStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const daysWindow = signal(30);

  const totalHistoryTokens = () =>
    personalUsageHistoryRows().reduce(
      (sum, row) =>
        sum +
        Number(row.input_tokens ?? 0) +
        Number(row.output_tokens ?? 0) +
        Number(row.cache_read_tokens ?? 0) +
        Number(row.cache_creation_tokens ?? 0),
      0,
    );

  return (
    <View testID="settings-p2-usage-panel" style={{ gap: 12 }}>
      <View style={props.cardStyle()}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            Subscription Quota Windows (Claude / Codex)
          </Text>
          <Button
            testID="usage-p2-refresh-subs"
            onPress={() => {
              void refreshSubscriptionQuotasAction(connectionMode(), credentials(), true, refreshCurrentCredentials);
              showToast({ title: "Subscription quotas refreshed", tone: "info" });
            }}
            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Refresh</Text>
          </Button>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <View
            testID="usage-p2-claude-card"
            style={{
              flex: 1,
              minWidth: 200,
              padding: 10,
              borderRadius: 8,
              backgroundColor: tokens().surfaceElevated,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
              {`Claude Code · ${claudeSubUsage()?.planDisplayName || "Server Gateway"}`}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {`5h Window: ${claudeSubUsage()?.fiveHour?.utilization ?? 0}%  |  7d Window: ${claudeSubUsage()?.sevenDay?.utilization ?? 0}%`}
            </Text>
          </View>

          <View
            testID="usage-p2-codex-card"
            style={{
              flex: 1,
              minWidth: 200,
              padding: 10,
              borderRadius: 8,
              backgroundColor: tokens().surfaceElevated,
              gap: 4,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
              {`Codex · ${codexSubUsage()?.plan_type || "Gateway"}`}
            </Text>
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {`Primary: ${codexSubUsage()?.rate_limit?.primary_window?.used_percent ?? 0}%  |  Secondary: ${codexSubUsage()?.rate_limit?.secondary_window?.used_percent ?? 0}%`}
            </Text>
          </View>
        </View>
      </View>

      <View style={props.cardStyle()}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Button
              testID="usage-scope-personal"
              onPress={() => {
                nodeUsageScope.set("personal");
                void refreshPersonalAndNodeUsageAction(connectionMode(), credentials(), daysWindow(), refreshCurrentCredentials);
              }}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: nodeUsageScope() === "personal" ? tokens().accentBg : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: nodeUsageScope() === "personal" ? tokens().accentFg : tokens().textPrimary }}>
                Personal History
              </Text>
            </Button>
            <If when={nodeUsageAllowed()}>
              <Button
                testID="usage-scope-node"
                onPress={() => {
                  nodeUsageScope.set("node");
                  void refreshPersonalAndNodeUsageAction(connectionMode(), credentials(), daysWindow(), refreshCurrentCredentials);
                }}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: nodeUsageScope() === "node" ? tokens().accentBg : tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: nodeUsageScope() === "node" ? tokens().accentFg : tokens().textPrimary }}>
                  Node Leader Report
                </Text>
              </Button>
            </If>
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {[7, 30, 90].map((d) => (
              <Button
                testID={`usage-days-${d}`}
                onPress={() => {
                  daysWindow.set(d);
                  void refreshPersonalAndNodeUsageAction(connectionMode(), credentials(), d, refreshCurrentCredentials);
                }}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 3,
                  borderRadius: 5,
                  backgroundColor: daysWindow() === d ? tokens().accentSoft : tokens().surfaceElevated,
                }}
              >
                <Text style={{ fontSize: 10, color: tokens().textPrimary }}>{`${d}d`}</Text>
              </Button>
            ))}
          </View>
        </View>

        <If when={nodeUsageScope() === "personal"}>
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
              {`Cross-Node Total (${daysWindow()}d): ${(totalHistoryTokens() / 1000).toFixed(1)}k tokens across ${personalUsageHistoryRows().length} day-model rows`}
            </Text>
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textPrimary }}>
              Session Token Ranking
            </Text>
            <View style={{ gap: 4 }}>
              <Each of={personalUsageTaskRanking().slice(0, 8)} key={(row) => row.session_id}>
                {(row) => (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary, flex: 1, numberOfLines: 1, textOverflow: "ellipsis" }}>
                      {`${row().title || row().session_id} (${row().model || row().engine || "-"})`}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentBg }}>
                      {`${Math.round(Number(row().total_tokens ?? 0) / 1000)}k tok`}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={nodeUsageScope() === "node" ? nodeUsageQuotas() : null}>
          {(q) => (
            <View testID="usage-node-quotas-table" style={{ gap: 6 }}>
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                {`Node: ${q().node.name} (${q().members.length} members)`}
              </Text>
              <Each of={q().members} key={(m) => m.user_id}>
                {(member) => (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 5,
                      borderRadius: 6,
                      backgroundColor: tokens().surfaceElevated,
                      flexDirection: "row",
                      justifyContent: "space-between",
                    }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                      {`${member().name} (@${member().username})`}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                      {`${member().token_quota_used_percent ?? 0}% used`}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          )}
        </If>
      </View>
    </View>
  );
}

/** Remote Control extras: load saved SSH host secret & register/unregister remote SSH projects. */
export function SshHostP2RemoteToolsCard(props: {
  cardStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const selectedHost = signal(sshHosts()[0]?.id ?? "");
  const remoteDirDraft = signal("/srv/app");
  const loadedSecretHint = signal("");

  return (
    <View testID="settings-p2-ssh-tools" style={props.cardStyle()}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
        Server SSH Projects & Saved Credential Inspection
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <Each of={sshHosts()} key={(h) => h.id}>
          {(h) => (
            <Button
              testID={`ssh-p2-pick-${h().id}`}
              onPress={() => selectedHost.set(h().id)}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                backgroundColor: selectedHost() === h().id ? tokens().accentSoft : tokens().surfaceElevated,
              }}
            >
              <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{h().id}</Text>
            </Button>
          )}
        </Each>
        <Button
          testID="ssh-p2-load-secret-btn"
          onPress={async () => {
            const id = selectedHost() || sshHosts()[0]?.id;
            if (!id) return;
            const res = await loadSshHostSecretAction(connectionMode(), credentials(), id, refreshCurrentCredentials);
            loadedSecretHint.set(`Host ${id}: auth=${res.auth ?? "key"} (${res.secret ? "secret present" : "no secret"})`);
          }}
          style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Inspect Saved Secret</Text>
        </Button>
      </View>
      <If when={Boolean(loadedSecretHint())}>
        <Text testID="ssh-p2-secret-hint" style={{ fontSize: 11, color: tokens().info }}>
          {loadedSecretHint()}
        </Text>
      </If>
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="ssh-p2-dir-input"
            value={remoteDirDraft()}
            placeholder="/srv/project-dir"
            onChange={({ value }) => remoteDirDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 11,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="ssh-p2-add-proj-btn"
          onPress={async () => {
            const host = selectedHost() || sshHosts()[0]?.id || "dev-227";
            await registerSshProjectAction(connectionMode(), credentials(), host, remoteDirDraft(), refreshCurrentCredentials);
            showToast({ title: `Registered ssh://${host}${remoteDirDraft()}`, tone: "success" });
          }}
          style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>Bind SSH Project</Text>
        </Button>
        <Button
          testID="ssh-p2-remove-proj-btn"
          onPress={async () => {
            const host = selectedHost() || sshHosts()[0]?.id || "dev-227";
            await unregisterSshProjectAction(connectionMode(), credentials(), host, remoteDirDraft(), refreshCurrentCredentials);
            showToast({ title: `Removed ssh://${host}${remoteDirDraft()}`, tone: "info" });
          }}
          style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 11, color: tokens().destructive }}>Unbind</Text>
        </Button>
      </View>
    </View>
  );
}

/** Account Server Profile Editor (`/team/v1/me/profile`). */
export function ServerProfileP2Card(props: {
  cardStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const nameDraft = signal(serverProfile().display_name || "Allen");

  return (
    <View testID="settings-p2-profile-card" style={props.cardStyle()}>
      <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
        {`${tr("app.title")} Server Profile`}
      </Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="settings-profile-display-name"
            value={nameDraft()}
            placeholder="Display Name"
            onChange={({ value }) => nameDraft.set(value)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 6,
              borderRadius: 7,
              borderWidth: 1,
              borderColor: tokens().chatInputBorder,
              backgroundColor: tokens().chatInputBg,
              fontSize: 12,
              color: tokens().textPrimary,
            }}
          />
        </View>
        <Button
          testID="settings-profile-sync-btn"
          onPress={async () => {
            await manageSquadSkillTemplateSpaceP2Action(
              connectionMode(),
              credentials(),
              { kind: "profile-load" },
              refreshCurrentCredentials,
            );
            nameDraft.set(serverProfile().display_name || nameDraft());
          }}
          style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Sync</Text>
        </Button>
        <Button
          testID="settings-profile-save-btn"
          onPress={async () => {
            await manageSquadSkillTemplateSpaceP2Action(
              connectionMode(),
              credentials(),
              { kind: "profile-save", displayName: nameDraft().trim() || "Operator" },
              refreshCurrentCredentials,
            );
            showToast({ title: "Profile updated", tone: "success" });
          }}
          style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7, backgroundColor: tokens().accentBg }}
        >
          <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>Save Profile</Text>
        </Button>
      </View>
    </View>
  );
}

/** AWB In-App Feedback Updates & Issue Detail Tracker (`feedback-updates` + `issue_get` RPC). */
export function AwbFeedbackTrackerPanel(props: {
  cardStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const issueNumDraft = signal("42");

  return (
    <View testID="settings-p2-feedback-tracker" style={props.cardStyle()}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="message-square" size={14} color={tokens().accentBg} />
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {`In-App Feedback Updates (${feedbackUpdatesList().length})`}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Button
            testID="feedback-refresh-btn"
            onPress={() => void loadAndAckFeedbackUpdatesAction(connectionMode(), credentials(), undefined, refreshCurrentCredentials)}
            style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
          >
            <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Refresh</Text>
          </Button>
          <If when={feedbackUpdatesList().length > 0}>
            <Button
              testID="feedback-ack-all-btn"
              onPress={() =>
                void loadAndAckFeedbackUpdatesAction(
                  connectionMode(),
                  credentials(),
                  feedbackUpdatesList().map((e) => e.id),
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 11, color: tokens().accentBg }}>Mark Read</Text>
            </Button>
          </If>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
        <View style={{ width: 90 }}>
          <Input
            testID="feedback-issue-num-input"
            value={issueNumDraft()}
            placeholder="#42"
            onChange={({ value }) => issueNumDraft.set(value)}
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
        <Button
          testID="feedback-inspect-issue-btn"
          onPress={() => {
            const num = Number(issueNumDraft().trim());
            if (Number.isFinite(num) && num > 0) {
              void loadFeedbackIssueDetailAction(connectionMode(), credentials(), num, refreshCurrentCredentials);
            }
          }}
          style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, backgroundColor: tokens().surfaceElevated }}
        >
          <Text style={{ fontSize: 11, color: tokens().textPrimary }}>Inspect Issue</Text>
        </Button>
      </View>

      <View style={{ gap: 4 }}>
        <Each of={feedbackUpdatesList()} key={(ev) => ev.id}>
          {(ev) => (
            <Button
              onPress={() => void loadFeedbackIssueDetailAction(connectionMode(), credentials(), ev().number, refreshCurrentCredentials)}
              style={{
                paddingHorizontal: 8,
                paddingVertical: 5,
                borderRadius: 6,
                backgroundColor: tokens().surfaceElevated,
                flexDirection: "row",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{`#${ev().number} · ${ev().kind}`}</Text>
              <Text style={{ fontSize: 10, color: tokens().textTertiary }}>{ev().occurredAt}</Text>
            </Button>
          )}
        </Each>
      </View>

      <If when={activeFeedbackIssueDetail()}>
        {(detail) => (
          <View testID="feedback-issue-detail-card" style={{ padding: 8, borderRadius: 7, backgroundColor: tokens().surfaceElevated, gap: 4 }}>
            <Text style={{ fontSize: 12, fontWeight: "700", color: tokens().textPrimary }}>
              {`#${detail().item.number} ${detail().item.title} [${detail().item.state}]`}
            </Text>
            <If when={Boolean(detail().item.description)}>
              <Text style={{ fontSize: 11, color: tokens().textSecondary }}>{detail().item.description}</Text>
            </If>
            <Text style={{ fontSize: 10, color: tokens().textTertiary }}>
              {`Comments: ${detail().comments?.length ?? 0}`}
            </Text>
          </View>
        )}
      </If>
    </View>
  );
}
