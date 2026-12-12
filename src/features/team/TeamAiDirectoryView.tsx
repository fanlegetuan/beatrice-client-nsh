import { Image, Text, View, signal } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  archiveEmployeeInSpace,
  connectionMode,
  copyEmployeeInSpace,
  createEmployeeInSpace,
  createSkillInSpace,
  createSquadInSpace,
  credentials,
  refreshCurrentCredentials,
  restoreEmployeeInSpace,
  startChatWithEmployee,
} from "../../state/appStore";
import {
  selectedSkillId,
  spaceEmployees,
  spaceSkills,
  spaceSquads,
} from "../../state/teamStore";
import {
  addEmployeeSshHostAction,
  employeeEnvById,
  employeeMcpById,
  employeeSshById,
  loadEmployeeDetailResources,
  removeEmployeeSshHostAction,
  saveEmployeeEnvAction,
  selectedEmployeeId,
  spaceMcpServers,
  toggleEmployeeMcpAssignmentAction,
} from "../../state/teamSpaceSettingsStore";
import {
  addSquadMemberAction,
  copySquadAction,
  loadSkillFilesAndVersions,
  removeSquadMemberAction,
  restoreSkillVersionAction,
  skillFilesById,
  skillVersionsById,
} from "../../state/teamWaveCStore";
import { loadEmployeeSkillsAction } from "../../state/teamP1Store";
import { resolveActorName } from "../../team/spaceCatalog";
import { activeTheme } from "../../theme/themeStore";
import type { AgentEngine } from "../../transport/types";
import { EmployeeWorkspaceAndSkillsPanel } from "./EmployeeP1AndUsageErrorsPanels";
import { EmployeeOrgP2Actions, SquadAndSkillP2Controls } from "./TeamOrgP2Panels";

/** Team Employees (create + lifecycle + /env + /ssh-hosts + /mcp-servers), Squads, and Skills. */
export function TeamAiDirectoryView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const activeSkill = () =>
    spaceSkills().find((s) => s.id === selectedSkillId()) ?? spaceSkills()[0] ?? null;
  const managedEmployee = () =>
    spaceEmployees().find((e) => e.id === selectedEmployeeId()) ?? null;

  // New employee form state
  const showNewEmpForm = signal(false);
  const newEmpName = signal("");
  const newEmpEngine = signal<AgentEngine>("claude-code");
  const newEmpModel = signal("claude-sonnet-4-6");
  const newEmpDesc = signal("");
  const newEmpInstructions = signal("");
  const newEmpError = signal<string | null>(null);

  // Employee detail drafts
  const envKeyDraft = signal("");
  const envValDraft = signal("");
  const sshIdDraft = signal("");
  const sshHostDraft = signal("");
  const sshUserDraft = signal("deploy");

  // Squad & Skill drafts
  const newSquadName = signal("");
  const newSkillName = signal("");
  const newSkillBody = signal("");

  async function handleCreateEmployee(): Promise<void> {
    newEmpError.set(null);
    const res = await createEmployeeInSpace({
      name: newEmpName(),
      engine: newEmpEngine(),
      model: newEmpModel(),
      description: newEmpDesc(),
      instructions: newEmpInstructions(),
    });
    if (!res.ok) {
      newEmpError.set(res.error);
      return;
    }
    newEmpName.set("");
    newEmpDesc.set("");
    newEmpInstructions.set("");
    showNewEmpForm.set(false);
    selectedEmployeeId.set(res.employee.id);
    showToast({ title: tr("team.emp.created"), description: res.employee.display_name, tone: "success" });
  }

  function handleSelectManageEmployee(empId: string): void {
    const next = selectedEmployeeId() === empId ? null : empId;
    selectedEmployeeId.set(next);
    if (next) {
      void loadEmployeeDetailResources(connectionMode(), credentials(), next, refreshCurrentCredentials);
      void loadEmployeeSkillsAction(connectionMode(), credentials(), next, refreshCurrentCredentials);
    }
  }

  async function handleAddEnvVar(empId: string): Promise<void> {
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

  async function handleDeleteEnvVar(empId: string, key: string): Promise<void> {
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

  async function handleAddEmpSsh(empId: string): Promise<void> {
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

  async function handleCreateSquad(): Promise<void> {
    if (!newSquadName().trim()) return;
    await createSquadInSpace(newSquadName());
    newSquadName.set("");
  }

  async function handleCreateSkill(): Promise<void> {
    if (!newSkillName().trim()) return;
    await createSkillInSpace(newSkillName(), "团队技能规范", newSkillBody() || `# ${newSkillName()}`);
    newSkillName.set("");
    newSkillBody.set("");
  }

  return (
    <View style={{ gap: 14 }}>
      <If when={activeTeamNav() === "employees"}>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontSize: 14, color: tokens().textSecondary }}>
              {`${spaceEmployees().length} ${tr("team.emp.countSuffix")}`}
            </Text>
            <Button
              testID="team-new-emp-toggle"
              onPress={() => showNewEmpForm.set(!showNewEmpForm())}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: tokens().accentBg,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
              }}
            >
              <Icon name="plus" size={13} color={tokens().accentFg} />
              <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
                {tr("team.emp.new")}
              </Text>
            </Button>
          </View>

          <If when={showNewEmpForm()}>
            <View testID="team-new-emp-form" style={props.cardStyle()}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("team.emp.createTitle")}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-new-emp-name"
                    value={newEmpName()}
                    placeholder={tr("team.emp.namePlaceholder")}
                    onChange={({ value }) => newEmpName.set(value)}
                    style={props.inputStyle()}
                  />
                </View>
                <Button
                  testID="team-new-emp-engine-claude"
                  onPress={() => {
                    newEmpEngine.set("claude-code");
                    newEmpModel.set("claude-sonnet-4-6");
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: newEmpEngine() === "claude-code" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: newEmpEngine() === "claude-code" ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 13, color: tokens().textPrimary }}>Claude Code</Text>
                </Button>
                <Button
                  testID="team-new-emp-engine-codex"
                  onPress={() => {
                    newEmpEngine.set("codex");
                    newEmpModel.set("gpt-5.4");
                  }}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: newEmpEngine() === "codex" ? tokens().accentBg : tokens().borderSubtle,
                    backgroundColor: newEmpEngine() === "codex" ? tokens().accentSoft : tokens().surfaceElevated,
                  }}
                >
                  <Text style={{ fontSize: 13, color: tokens().textPrimary }}>Codex</Text>
                </Button>
              </View>

              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-new-emp-model"
                    value={newEmpModel()}
                    placeholder={tr("team.emp.modelPlaceholder")}
                    onChange={({ value }) => newEmpModel.set(value)}
                    style={props.inputStyle()}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Input
                    testID="team-new-emp-desc"
                    value={newEmpDesc()}
                    placeholder={tr("team.emp.descPlaceholder")}
                    onChange={({ value }) => newEmpDesc.set(value)}
                    style={props.inputStyle()}
                  />
                </View>
              </View>

              <Input
                testID="team-new-emp-instructions"
                value={newEmpInstructions()}
                placeholder={tr("team.emp.instructionsPlaceholder")}
                onChange={({ value }) => newEmpInstructions.set(value)}
                style={props.inputStyle()}
              />

              <If when={newEmpError()}>
                {(err) => <Text style={{ fontSize: 13, color: tokens().destructive }}>{err()}</Text>}
              </If>

              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <Button
                  onPress={() => showNewEmpForm.set(false)}
                  style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                >
                  <Text style={{ fontSize: 14, color: tokens().textSecondary }}>{tr("dialog.cancel")}</Text>
                </Button>
                <Button
                  testID="team-new-emp-submit"
                  onPress={() => {
                    void handleCreateEmployee();
                  }}
                  style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.emp.createSubmit")}
                  </Text>
                </Button>
              </View>
            </View>
          </If>

          <View testID="team-employees-list" style={{ gap: 10 }}>
            <Each of={spaceEmployees()} key={(emp) => emp.id}>
              {(emp) => (
                <View
                  testID={`team-employee-${emp().id}`}
                  style={{
                    ...props.cardStyle(),
                    borderColor:
                      selectedEmployeeId() === emp().id ? tokens().accentBg : tokens().borderSubtle,
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                    <Image
                      src={
                        emp().engine === "codex"
                          ? BRAND_ASSETS.codexAvatar
                          : BRAND_ASSETS.beatriceAvatar
                      }
                      style={{ width: 34, height: 34, borderRadius: 17 }}
                    />
                    <View style={{ gap: 2, flex: 1, minWidth: 0 }}>
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "700",
                          color: tokens().textPrimary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {emp().display_name}
                      </Text>
                      <Text
                        style={{
                          fontSize: 14,
                          color: tokens().textSecondary,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {`${emp().role} · ${emp().engine} / ${emp().model} · ${emp().status}`}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                    <Button
                      testID={`team-emp-manage-${emp().id}`}
                      onPress={() => handleSelectManageEmployee(emp().id)}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                        {tr("team.emp.manage")}
                      </Text>
                    </Button>
                    <Button
                      testID={`team-emp-chat-${emp().id}`}
                      onPress={() => {
                        void startChatWithEmployee(emp());
                      }}
                      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: tokens().accentBg }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.chatStart")}
                      </Text>
                    </Button>
                  </View>
                </View>
              )}
            </Each>
          </View>

          <If when={managedEmployee()}>
            {(emp) => {
              const envEntries = () => Object.entries(employeeEnvById()[emp().id] ?? {});
              const sshList = () => employeeSshById()[emp().id] ?? [];
              const assignedMcpIds = () => employeeMcpById()[emp().id] ?? [];
              return (
                <View testID="team-emp-detail-panel" style={{ ...props.cardStyle(), gap: 12 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontSize: 15, fontWeight: "700", color: tokens().textPrimary }}>
                        {`${emp().display_name} (${emp().status})`}
                      </Text>
                      <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                        {`${emp().engine} / ${emp().model}`}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      <Button
                        testID="team-emp-copy-btn"
                        onPress={() => {
                          void copyEmployeeInSpace(emp().id);
                          showToast({ title: tr("team.emp.copied"), tone: "info" });
                        }}
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: tokens().borderSubtle,
                        }}
                      >
                        <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("team.emp.copy")}</Text>
                      </Button>
                      <If
                        when={emp().status === "archived"}
                        else={
                          <Button
                            testID="team-emp-archive-btn"
                            onPress={() => {
                              void archiveEmployeeInSpace(emp().id);
                            }}
                            style={{
                              paddingHorizontal: 9,
                              paddingVertical: 5,
                              borderRadius: 6,
                              borderWidth: 1,
                              borderColor: tokens().warning,
                            }}
                          >
                            <Text style={{ fontSize: 13, color: tokens().warning }}>{tr("team.emp.archive")}</Text>
                          </Button>
                        }
                      >
                        <Button
                          testID="team-emp-restore-btn"
                          onPress={() => {
                            void restoreEmployeeInSpace(emp().id);
                          }}
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 5,
                            borderRadius: 6,
                            borderWidth: 1,
                            borderColor: tokens().success,
                          }}
                        >
                          <Text style={{ fontSize: 13, color: tokens().success }}>{tr("team.emp.restore")}</Text>
                        </Button>
                      </If>
                    </View>
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {tr("team.emp.envTitle")}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 6 }}>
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
                        onPress={() => {
                          void handleAddEnvVar(emp().id);
                        }}
                        style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: tokens().accentBg }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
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
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 6,
                            backgroundColor: tokens().surfaceElevated,
                          }}
                        >
                          <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                            {`${pair()[0]}=${pair()[1]}`}
                          </Text>
                          <Button onPress={() => { void handleDeleteEnvVar(emp().id, pair()[0]); }} style={{ padding: 2 }}>
                            <Icon name="x" size={11} color={tokens().textTertiary} />
                          </Button>
                        </View>
                      )}
                    </Each>
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {tr("team.emp.sshTitle")}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 6 }}>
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
                        onPress={() => {
                          void handleAddEmpSsh(emp().id);
                        }}
                        style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: tokens().accentBg }}
                      >
                        <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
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
                            paddingHorizontal: 8,
                            paddingVertical: 4,
                            borderRadius: 6,
                            backgroundColor: tokens().surfaceElevated,
                          }}
                        >
                          <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                            {`${h().id} · ${h().user}@${h().host}:${h().port}`}
                          </Text>
                          <Button
                            onPress={() => {
                              void removeEmployeeSshHostAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                employeeId: emp().id,
                                hostId: h().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            }}
                            style={{ padding: 2 }}
                          >
                            <Icon name="trash-2" size={11} color={tokens().destructive} />
                          </Button>
                        </View>
                      )}
                    </Each>
                  </View>

                  <View style={{ gap: 6 }}>
                    <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().textPrimary }}>
                      {tr("team.emp.mcpTitle")}
                    </Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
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
                                  employeeId: emp().id,
                                  serverId: srv().id,
                                  refreshToken: refreshCurrentCredentials,
                                });
                              }}
                              style={{
                                paddingHorizontal: 9,
                                paddingVertical: 5,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: assigned() ? tokens().accentBg : tokens().borderSubtle,
                                backgroundColor: assigned() ? tokens().accentSoft : tokens().surfaceElevated,
                              }}
                            >
                              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>
                                {`${assigned() ? "✓ " : "+ "}${srv().name}`}
                              </Text>
                            </Button>
                          );
                        }}
                      </Each>
                    </View>
                  </View>

                  <EmployeeWorkspaceAndSkillsPanel employeeId={emp().id} />
                  <EmployeeOrgP2Actions employeeId={emp().id} />
                </View>
              );
            }}
          </If>
        </View>
      </If>

      <If when={activeTeamNav() === "squads"}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-new-squad-name"
              value={newSquadName()}
              placeholder={tr("team.newSquadPlaceholder")}
              onChange={({ value }) => newSquadName.set(value)}
              style={props.inputStyle()}
            />
          </View>
          <Button
            testID="team-new-squad-submit"
            onPress={() => {
              void handleCreateSquad();
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newSquad")}
            </Text>
          </Button>
        </View>

        <View testID="team-squads-list" style={{ gap: 10 }}>
          <Each of={spaceSquads()} key={(sq) => sq.id}>
            {(sq) => (
              <View testID={`team-squad-${sq().id}`} style={props.cardStyle()}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {sq().name}
                  </Text>
                  <Button
                    testID={`team-squad-copy-${sq().id}`}
                    onPress={() => {
                      const sp = activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");
                      if (!sp) return;
                      void copySquadAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        squadId: sq().id,
                        targetSpaceId: sp,
                        refreshToken: refreshCurrentCredentials,
                      });
                    }}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().borderSubtle,
                    }}
                  >
                    <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("team.emp.copy")}</Text>
                  </Button>
                </View>
                <Text style={{ fontSize: 14, color: tokens().textSecondary }}>{sq().description}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Each of={spaceEmployees()} key={(emp) => emp.id}>
                    {(emp) => {
                      const inSquad = () => sq().member_ids.includes(emp().id);
                      return (
                        <Button
                          testID={`team-squad-member-${sq().id}-${emp().id}`}
                          onPress={() => {
                            if (inSquad()) {
                              void removeSquadMemberAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                squadId: sq().id,
                                employeeId: emp().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            } else {
                              void addSquadMemberAction({
                                mode: connectionMode(),
                                creds: credentials(),
                                squadId: sq().id,
                                employeeId: emp().id,
                                refreshToken: refreshCurrentCredentials,
                              });
                            }
                          }}
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: inSquad() ? tokens().accentBg : tokens().borderSubtle,
                            backgroundColor: inSquad() ? tokens().accentSoft : tokens().surfaceElevated,
                          }}
                        >
                          <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                            {`${inSquad() ? "✓ " : "+ "}${resolveActorName(activeSpaceId(), "employee", emp().id, emp().display_name)}`}
                          </Text>
                        </Button>
                      );
                    }}
                  </Each>
                </View>
                <SquadAndSkillP2Controls mode="squad" targetId={sq().id} />
              </View>
            )}
          </Each>
        </View>
      </If>

      <If when={activeTeamNav() === "skills"}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-new-skill-name"
              value={newSkillName()}
              placeholder={tr("team.newSkillPlaceholder")}
              onChange={({ value }) => newSkillName.set(value)}
              style={props.inputStyle()}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              testID="team-new-skill-body"
              value={newSkillBody()}
              placeholder="# Markdown 内容…"
              onChange={({ value }) => newSkillBody.set(value)}
              style={props.inputStyle()}
            />
          </View>
          <Button
            testID="team-new-skill-submit"
            onPress={() => {
              void handleCreateSkill();
            }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: tokens().accentBg }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newSkill")}
            </Text>
          </Button>
        </View>

        <View testID="team-skills-panel" style={{ gap: 10 }}>
          <Each of={spaceSkills()} key={(sk) => sk.id}>
            {(sk) => (
              <Button
                testID={`team-skill-${sk().id}`}
                onPress={() => {
                  selectedSkillId.set(sk().id);
                  void loadSkillFilesAndVersions(
                    connectionMode(),
                    credentials(),
                    sk().id,
                    refreshCurrentCredentials,
                  );
                }}
                style={{
                  ...props.cardStyle(),
                  borderColor:
                    activeSkill()?.id === sk().id ? tokens().accentBg : tokens().borderSubtle,
                  alignItems: "flex-start",
                }}
              >
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                    {`${sk().name} (${sk().updated_at})`}
                  </Text>
                  <Text style={{ fontSize: 14, color: tokens().textSecondary }}>{sk().description}</Text>
                </View>
              </Button>
            )}
          </Each>
          <If when={activeSkill()}>
            {(skill) => {
              const files = () => skillFilesById()[skill().id] ?? [];
              const versions = () => skillVersionsById()[skill().id] ?? [];
              return (
                <View style={{ gap: 10 }}>
                  <View style={props.cardStyle()}>
                    <TextView markdown={skill().content} selectable />
                  </View>
                  <SquadAndSkillP2Controls mode="skill" targetId={skill().id} />

                  <If when={files().length > 0}>
                    <View testID="team-skill-files" style={props.cardStyle()}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                        {tr("team.skills.files")}
                      </Text>
                      <Each of={files()} key={(f) => f.path}>
                        {(f) => (
                          <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                            {`📄 ${f().path} (${f().size} B)`}
                          </Text>
                        )}
                      </Each>
                    </View>
                  </If>

                  <If when={versions().length > 0}>
                    <View testID="team-skill-versions" style={props.cardStyle()}>
                      <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                        {tr("team.skills.versions")}
                      </Text>
                      <Each of={versions()} key={(v) => String(v.version)}>
                        {(ver) => (
                          <View
                            style={{
                              flexDirection: "row",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <Text style={{ fontSize: 13, color: tokens().textSecondary, flex: 1 }}>
                              {`v${ver().version} · ${ver().summary} (${ver().created_at})`}
                            </Text>
                            <Button
                              testID={`team-skill-restore-v${ver().version}`}
                              onPress={() => {
                                void restoreSkillVersionAction({
                                  mode: connectionMode(),
                                  creds: credentials(),
                                  skillId: skill().id,
                                  version: ver().version,
                                  refreshToken: refreshCurrentCredentials,
                                });
                              }}
                              style={{
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: 6,
                                borderWidth: 1,
                                borderColor: tokens().borderSubtle,
                              }}
                            >
                              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                                {tr("team.skills.restore")}
                              </Text>
                            </Button>
                          </View>
                        )}
                      </Each>
                    </View>
                  </If>
                </View>
              );
            }}
          </If>
        </View>
      </If>
    </View>
  );
}
