import { Image, Text, View, signal } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { BRAND_ASSETS } from "../../components/BrandLockup";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  activeTeamNav,
  createSkillInSpace,
  createSquadInSpace,
  startChatWithEmployee,
} from "../../state/appStore";
import {
  selectedSkillId,
  spaceEmployees,
  spaceSkills,
  spaceSquads,
} from "../../state/teamStore";
import { resolveActorName } from "../../team/spaceCatalog";
import { activeTheme } from "../../theme/themeStore";

/** Team Employees (with Beatrice/Codex avatars), Squads (+ create), and Skills (+ create). */
export function TeamAiDirectoryView(props: {
  cardStyle: () => Record<string, unknown>;
  inputStyle: () => Record<string, unknown>;
}) {
  const tokens = () => activeTheme().tokens;
  const activeSkill = () =>
    spaceSkills().find((s) => s.id === selectedSkillId()) ?? spaceSkills()[0] ?? null;
  const newSquadName = signal("");
  const newSkillName = signal("");
  const newSkillBody = signal("");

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
        <View testID="team-employees-list" style={{ gap: 10 }}>
          <Each of={spaceEmployees()} key={(emp) => emp.id}>
            {(emp) => (
              <View
                testID={`team-employee-${emp().id}`}
                style={{
                  ...props.cardStyle(),
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Image
                    src={
                      emp().engine === "codex"
                        ? BRAND_ASSETS.codexAvatar
                        : BRAND_ASSETS.beatriceAvatar
                    }
                    style={{ width: 34, height: 34, borderRadius: 17 }}
                  />
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                      {emp().display_name}
                    </Text>
                    <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                      {`${emp().role} · ${emp().engine} / ${emp().model} · ${emp().status}`}
                    </Text>
                  </View>
                </View>
                <Button
                  testID={`team-emp-chat-${emp().id}`}
                  onPress={() => {
                    void startChatWithEmployee(emp());
                  }}
                  style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 7, backgroundColor: tokens().accentBg }}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                    {tr("team.chatStart")}
                  </Text>
                </Button>
              </View>
            )}
          </Each>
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newSquad")}
            </Text>
          </Button>
        </View>

        <View testID="team-squads-list" style={{ gap: 10 }}>
          <Each of={spaceSquads()} key={(sq) => sq.id}>
            {(sq) => (
              <View testID={`team-squad-${sq().id}`} style={props.cardStyle()}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                  {sq().name}
                </Text>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{sq().description}</Text>
                <Text style={{ fontSize: 11, color: tokens().accentBg }}>
                  {`Members: ${sq()
                    .member_ids.map((id) => resolveActorName(activeSpaceId(), "employee", id, id))
                    .join(", ")}`}
                </Text>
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
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
              {tr("team.newSkill")}
            </Text>
          </Button>
        </View>

        <View testID="team-skills-panel" style={{ gap: 10 }}>
          <Each of={spaceSkills()} key={(sk) => sk.id}>
            {(sk) => (
              <Button
                testID={`team-skill-${sk().id}`}
                onPress={() => selectedSkillId.set(sk().id)}
                style={{
                  ...props.cardStyle(),
                  borderColor:
                    activeSkill()?.id === sk().id ? tokens().accentBg : tokens().borderSubtle,
                  alignItems: "flex-start",
                }}
              >
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
                    {sk().name}
                  </Text>
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{sk().description}</Text>
                </View>
              </Button>
            )}
          </Each>
          <If when={activeSkill()}>
            {(skill) => (
              <View style={props.cardStyle()}>
                <TextView markdown={skill().content} selectable />
              </View>
            )}
          </If>
        </View>
      </If>
    </View>
  );
}
