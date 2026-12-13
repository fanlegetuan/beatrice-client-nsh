/**
 * Employee Detail Capabilities (MCP / Tools) & Settings (General / Access / Env / SSH / History) Subtabs.
 * Extracted from `EmployeeDetailPanel.tsx` to keep every file < 1000 lines.
 */
import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppSwitch } from "../../components/ui";
import { tr } from "../../i18n";
import {
  connectionMode,
  credentials,
  patchEmployeeInSpace,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  addEmployeeSshHostAction,
  employeeEnvById,
  employeeMcpById,
  employeeSshById,
  removeEmployeeSshHostAction,
  saveEmployeeEnvAction,
  spaceMcpServers,
  spaceMembers,
  toggleEmployeeMcpAssignmentAction,
} from "../../state/teamSpaceSettingsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { AgentEngine, TeamEmployeeDetail } from "../../transport/types";
import { EmployeeOrgP2Actions } from "./TeamOrgP2Panels";
import { isEmployeeArchived, type EmployeeDetailTab } from "./employeesChatModel";

export function EmployeeEnvEditor(props: {
  employeeId: () => string;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const envKeyDraft = signal("");
  const envValDraft = signal("");
  const envEntries = () => Object.entries(employeeEnvById()[props.employeeId()] ?? {});

  async function handleAddEnvVar(): Promise<void> {
    const empId = props.employeeId();
    const k = envKeyDraft().trim();
    if (!k) return;
    const cur = employeeEnvById()[empId] ?? {};
    await saveEmployeeEnvAction({
      mode: connectionMode(),
      creds: credentials(),
      employeeId: empId,
      env: { ...cur, [k]: envValDraft() },
      refreshToken: refreshCurrentCredentials,
    });
    envKeyDraft.set("");
    envValDraft.set("");
  }

  async function handleDeleteEnvVar(key: string): Promise<void> {
    const empId = props.employeeId();
    const cur = { ...(employeeEnvById()[empId] ?? {}) };
    delete cur[key];
    await saveEmployeeEnvAction({
      mode: connectionMode(),
      creds: credentials(),
      employeeId: empId,
      env: cur,
      refreshToken: refreshCurrentCredentials,
    });
  }

  return (
    <View style={{ gap: SPACE["1.5"] }}>
      <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
        {tr("team.emp.envTitle")}
      </Text>
      <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-emp-env-key"
            value={envKeyDraft()}
            placeholder="KEY"
            onChange={({ value }) => envKeyDraft.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Input
            testID="team-emp-env-val"
            value={envValDraft()}
            placeholder="VALUE"
            onChange={({ value }) => envValDraft.set(value)}
            style={props.inputStyle()}
          />
        </View>
        <Button
          testID="team-emp-env-add-btn"
          onPress={() => void handleAddEnvVar()}
          style={{
            paddingHorizontal: SPACE["2.5"],
            paddingVertical: SPACE["1.5"],
            borderRadius: RADIUS.lg,
            backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
            justifyContent: "center",
          }}
        >
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
            {tr("team.emp.envAdd")}
          </Text>
        </Button>
      </View>
      <Each of={envEntries()} key={([k]) => k}>
        {(pair) => (
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              paddingHorizontal: SPACE["2"],
              paddingVertical: SPACE["1"],
              borderRadius: RADIUS.md,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
            }}
          >
            <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
              {`${pair()[0]}=${pair()[1]}`}
            </Text>
            <Button onPress={() => void handleDeleteEnvVar(pair()[0])} style={{ padding: SPACE["0.5"] }}>
              <Icon name="x" size={11} color={themeColor("text-tertiary", tokens().textTertiary)} />
            </Button>
          </View>
        )}
      </Each>
    </View>
  );
}

export function EmployeeSettingsSubtabs(props: {
  employee: () => TeamEmployeeDetail;
  activeTab: () => EmployeeDetailTab;
  canManage: () => boolean;
  inputStyle: () => Record<string, unknown>;
  nameDraft: () => string;
  setNameDraft: (v: string) => void;
  descDraft: () => string;
  setDescDraft: (v: string) => void;
  engineDraft: () => AgentEngine;
  setEngineDraft: (v: AgentEngine) => void;
  modelDraft: () => string;
  setModelDraft: (v: string) => void;
  maxConcurrentDraft: () => string;
  setMaxConcurrentDraft: (v: string) => void;
  generalDirty: () => boolean;
  generalSaving: () => boolean;
  generalSaved: () => boolean;
  generalError: () => string | null;
  onSaveGeneral: () => void;
}) {
  const tokens = () => activeTheme().tokens;
  const sshIdDraft = signal("");
  const sshHostDraft = signal("");
  const sshUserDraft = signal("deploy");
  const sshList = () => employeeSshById()[props.employee().id] ?? [];
  const assignedMcpIds = () => employeeMcpById()[props.employee().id] ?? [];

  async function handleAddEmpSsh(): Promise<void> {
    const empId = props.employee().id;
    const id = sshIdDraft().trim();
    const host = sshHostDraft().trim();
    if (!id || !host) return;
    await addEmployeeSshHostAction({
      mode: connectionMode(),
      creds: credentials(),
      employeeId: empId,
      host: { id, host, port: 22, user: sshUserDraft().trim() || "root", auth: "key" },
      refreshToken: refreshCurrentCredentials,
    });
    sshIdDraft.set("");
    sshHostDraft.set("");
  }

  return (
    <View style={{ gap: SPACE["2"] }}>
      {/* CAPABILITIES -> MCP */}
      <If when={props.activeTab() === "mcp"}>
        <View testID="team-emp-view-mcp" style={{ gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.emp.mcpTitle")}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
            <Each of={spaceMcpServers()} key={(s) => s.id}>
              {(srv) => {
                const assigned = () => assignedMcpIds().includes(srv().id);
                return (
                  <Button
                    testID={`team-emp-mcp-toggle-${srv().id}`}
                    onPress={() => {
                      void toggleEmployeeMcpAssignmentAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        employeeId: props.employee().id,
                        serverId: srv().id,
                        refreshToken: refreshCurrentCredentials,
                      });
                    }}
                    style={{
                      paddingHorizontal: SPACE["2.5"],
                      paddingVertical: SPACE["1"],
                      borderRadius: RADIUS.lg,
                      borderWidth: 1,
                      borderColor: assigned()
                        ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                        : themeColor("border-default", tokens().borderDefault),
                      backgroundColor: assigned()
                        ? themeColor("accent-soft", tokens().accentSoft)
                        : themeColor("surface-elevated", tokens().surfaceElevated),
                    }}
                  >
                    <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                      {`${assigned() ? "✓ " : "+ "}${srv().name}`}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </View>
      </If>

      {/* CAPABILITIES -> TOOLS */}
      <If when={props.activeTab() === "tools"}>
        <View testID="team-emp-view-tools" style={{ gap: SPACE["2"] }}>
          {(
            [
              ["memory_enabled", "team.emp.detail.toolMemory", Boolean(props.employee().memory_enabled ?? true)],
              ["ssh_enabled", "team.emp.detail.toolSsh", Boolean(props.employee().ssh_enabled ?? true)],
              ["docs_enabled", "team.emp.detail.toolDocs", Boolean(props.employee().docs_enabled ?? true)],
              ["host_enabled", "team.emp.detail.toolHost", Boolean(props.employee().host_enabled ?? false)],
              ...(props.employee().is_space_admin
                ? ([["allow_manage_employees", "team.emp.detail.toolManage", Boolean(props.employee().allow_manage_employees)]] as const)
                : []),
            ] as const
          ).map(([field, labelKey, checked]) => (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["2"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr(labelKey)}
              </Text>
              <AppSwitch
                testID={`team-emp-tool-${field}`}
                checked={checked}
                disabled={!props.canManage()}
                accessibilityLabel={tr(labelKey)}
                onChange={(val) => void patchEmployeeInSpace(props.employee().id, { [field]: val })}
              />
            </View>
          ))}
        </View>
      </If>

      {/* SETTINGS -> GENERAL */}
      <If when={props.activeTab() === "general"}>
        <View testID="team-emp-view-general" style={{ gap: SPACE["2.5"] }}>
          <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="team-emp-edit-name"
                value={props.nameDraft()}
                placeholder={tr("team.emp.namePlaceholder")}
                onChange={({ value }) => props.setNameDraft(value)}
                style={props.inputStyle()}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                testID="team-emp-edit-desc"
                value={props.descDraft()}
                placeholder={tr("team.emp.descPlaceholder")}
                onChange={({ value }) => props.setDescDraft(value)}
                style={props.inputStyle()}
              />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap", alignItems: "center" }}>
            <Button
              testID="team-emp-edit-engine-claude"
              onPress={() => props.setEngineDraft("claude-code")}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: props.engineDraft() === "claude-code" ? themeColor("accent-cta-bg-pure", tokens().accentBg) : themeColor("border-default", tokens().borderDefault),
                backgroundColor: props.engineDraft() === "claude-code" ? themeColor("accent-soft", tokens().accentSoft) : themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>Claude Code</Text>
            </Button>
            <Button
              testID="team-emp-edit-engine-codex"
              onPress={() => props.setEngineDraft("codex")}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: props.engineDraft() === "codex" ? themeColor("accent-cta-bg-pure", tokens().accentBg) : themeColor("border-default", tokens().borderDefault),
                backgroundColor: props.engineDraft() === "codex" ? themeColor("accent-soft", tokens().accentSoft) : themeColor("surface-elevated", tokens().surfaceElevated),
              }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>Codex</Text>
            </Button>
            <View style={{ flex: 1, minWidth: 140 }}>
              <Input
                testID="team-emp-edit-model"
                value={props.modelDraft()}
                placeholder={tr("team.emp.modelPlaceholder")}
                onChange={({ value }) => props.setModelDraft(value)}
                style={props.inputStyle()}
              />
            </View>
            <View style={{ width: 92 }}>
              <Input
                testID="team-emp-edit-concurrency"
                value={props.maxConcurrentDraft()}
                placeholder={tr("team.emp.detail.concurrency")}
                onChange={({ value }) => props.setMaxConcurrentDraft(value)}
                style={props.inputStyle()}
              />
            </View>
          </View>
          <If when={Boolean(props.generalError())}>
            <Text testID="team-emp-edit-error" style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
              {props.generalError() ?? ""}
            </Text>
          </If>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", gap: SPACE["2"] }}>
            <If when={props.generalSaved() && !props.generalDirty()}>
              <Text testID="team-emp-general-saved" style={{ fontSize: FONT.xs, color: themeColor("card-status-done", tokens().success) }}>
                {tr("team.emp.detail.saved")}
              </Text>
            </If>
            <Button
              testID="team-emp-general-save"
              disabled={!props.generalDirty() || props.generalSaving()}
              onPress={() => props.onSaveGeneral()}
              style={{
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.md,
                backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                opacity: !props.generalDirty() || props.generalSaving() ? 0.5 : 1,
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("team.emp.detail.save")}
              </Text>
            </Button>
          </View>
        </View>
      </If>

      {/* SETTINGS -> ACCESS (owner-only & non-archived, preserves access_members + human member picker) */}
      <If when={props.activeTab() === "access"}>
        {(() => {
          const emp = () => props.employee();
          const isOwner = () => emp().is_owner !== false;
          const archived = () => isEmployeeArchived(emp());
          const accessEditable = () => isOwner() && !archived();
          const selectedMembers = () => emp().access_members ?? [];
          const humanCandidates = () =>
            spaceMembers().filter((m) => m.kind !== "ai" && m.user_id !== emp().owner_id);

          const toggleMember = (userId: string) => {
            if (!accessEditable()) return;
            const cur = selectedMembers();
            const next = cur.includes(userId)
              ? cur.filter((id) => id !== userId)
              : [...cur, userId];
            void patchEmployeeInSpace(emp().id, {
              access: "members",
              access_members: next,
            });
          };

          return (
            <View testID="team-emp-view-access" style={{ gap: SPACE["2.5"] }}>
              <If when={!isOwner()}>
                <Text testID="team-emp-access-owner-only" style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                  {tr("team.emp.access.ownerOnly")}
                </Text>
              </If>
              <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
                {(["private", "members", "space"] as const).map((level) => {
                  const selected = () => (emp().access ?? "space") === level;
                  return (
                    <Button
                      testID={`team-emp-access-${level}`}
                      disabled={!accessEditable()}
                      onPress={() => {
                        if (!accessEditable()) return;
                        void patchEmployeeInSpace(emp().id, {
                          access: level,
                          ...(level === "members" ? { access_members: selectedMembers() } : {}),
                        });
                      }}
                      style={{
                        paddingHorizontal: SPACE["3"],
                        paddingVertical: SPACE["2"],
                        borderRadius: RADIUS.lg,
                        borderWidth: 1,
                        borderColor: selected()
                          ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                          : themeColor("border-default", tokens().borderDefault),
                        backgroundColor: selected()
                          ? themeColor("accent-soft", tokens().accentSoft)
                          : themeColor("surface-elevated", tokens().surfaceElevated),
                        opacity: accessEditable() ? 1 : 0.55,
                      }}
                    >
                      <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                        {tr(`team.emp.access.${level}`)}
                      </Text>
                    </Button>
                  );
                })}
              </View>
              <If when={(emp().access ?? "space") === "members"}>
                <View testID="team-emp-access-members-picker" style={{ gap: SPACE["1.5"] }}>
                  <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                    {tr("team.emp.access.pickMembers")}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"] }}>
                    <Each of={humanCandidates()} key={(m) => m.user_id}>
                      {(mem) => {
                        const checked = () => selectedMembers().includes(mem().user_id);
                        return (
                          <Button
                            testID={`team-emp-access-member-${mem().user_id}`}
                            disabled={!accessEditable()}
                            onPress={() => toggleMember(mem().user_id)}
                            style={{
                              paddingHorizontal: SPACE["2.5"],
                              paddingVertical: SPACE["1"],
                              borderRadius: RADIUS.full,
                              borderWidth: 1,
                              borderColor: checked()
                                ? themeColor("accent-cta-bg-pure", tokens().accentBg)
                                : themeColor("border-default", tokens().borderDefault),
                              backgroundColor: checked()
                                ? themeColor("accent-soft", tokens().accentSoft)
                                : themeColor("surface-elevated", tokens().surfaceElevated),
                              opacity: accessEditable() ? 1 : 0.55,
                            }}
                          >
                            <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                              {`${checked() ? "✓ " : "+ "}${mem().display_name || mem().username}`}
                            </Text>
                          </Button>
                        );
                      }}
                    </Each>
                  </View>
                </View>
              </If>
            </View>
          );
        })()}
      </If>

      {/* SETTINGS -> ENV */}
      <If when={props.activeTab() === "env" && props.canManage()}>
        <EmployeeEnvEditor employeeId={() => props.employee().id} inputStyle={props.inputStyle} />
      </If>

      {/* SETTINGS -> SSH */}
      <If when={props.activeTab() === "ssh" && props.canManage()}>
        <View testID="team-emp-view-ssh" style={{ gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("team.emp.sshTitle")}
          </Text>
          <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
            <View style={{ width: 110 }}>
              <Input
                testID="team-emp-ssh-id"
                value={sshIdDraft()}
                placeholder="host-id"
                onChange={({ value }) => sshIdDraft.set(value)}
                style={props.inputStyle()}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Input
                testID="team-emp-ssh-host"
                value={sshHostDraft()}
                placeholder="10.0.0.5"
                onChange={({ value }) => sshHostDraft.set(value)}
                style={props.inputStyle()}
              />
            </View>
            <Button
              testID="team-emp-ssh-add-btn"
              onPress={() => void handleAddEmpSsh()}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["1.5"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg-pure", tokens().accentBg),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("team.emp.sshAdd")}
              </Text>
            </Button>
          </View>
          <Each of={sshList()} key={(h) => h.id}>
            {(h) => (
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingHorizontal: SPACE["2"],
                  paddingVertical: SPACE["1"],
                  borderRadius: RADIUS.md,
                  backgroundColor: themeColor("surface-elevated", tokens().surfaceElevated),
                }}
              >
                <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                  {`${h().id} · ${h().user}@${h().host}:${h().port}`}
                </Text>
                <Button
                  onPress={() =>
                    void removeEmployeeSshHostAction({
                      mode: connectionMode(),
                      creds: credentials(),
                      employeeId: props.employee().id,
                      hostId: h().id,
                      refreshToken: refreshCurrentCredentials,
                    })
                  }
                  style={{ padding: SPACE["0.5"] }}
                >
                  <Icon name="trash-2" size={11} color={themeColor("error-fg", tokens().destructive)} />
                </Button>
              </View>
            )}
          </Each>
        </View>
      </If>

      {/* SETTINGS -> HISTORY */}
      <If when={props.activeTab() === "history"}>
        <EmployeeOrgP2Actions employeeId={props.employee().id} />
      </If>
    </View>
  );
}
