import { Text, View, effect, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { requestConfirm, showToast } from "../../../components/ui";
import { tr } from "../../../i18n";
import { connectionMode, credentials, refreshCurrentCredentials, resolveActiveSpaceId } from "../../../state/appStore";
import { manageSquadSkillTemplateSpaceP2Action, myServerLocalSkills, squadMembersStatusById } from "../../../state/teamP2Store";
import { spaceLabels } from "../../../state/teamSpaceSettingsStore";
import { spaceSkills, spaceSquads } from "../../../state/teamStore";
import { activeTheme } from "../../../theme/themeStore";

/** Squad & Team Skill P2 operations (PUT skill update, labels, refresh, versions, import URL & Server local skills). */
export function SquadAndSkillP2Controls(props: { mode: "squad" | "skill"; targetId: string }) {
  const tokens = () => activeTheme().tokens;
  const importUrlDraft = signal("");
  const currentSkill = () => spaceSkills().find((s) => s.id === props.targetId);
  const skillContentDraft = signal(currentSkill()?.content ?? "");
  const skillEditorOpen = signal(false);

  effect(() => {
    const sk = currentSkill();
    if (sk && !skillEditorOpen()) {
      skillContentDraft.set(sk.content);
    }
  });

  return (
    <View testID={`team-p2-${props.mode}-controls`} style={{ gap: 6, padding: 8, borderRadius: 8, backgroundColor: tokens().surfaceElevated }}>
      <If when={props.mode === "squad"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="squad-p2-status-btn"
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-status", squadId: props.targetId },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 12, color: tokens().accentBg }}>{tr("team.p2.memberStatus")}</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-detail", squadId: props.targetId },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("common.refresh")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-patch", squadId: props.targetId, patch: { collaboration_mode: "leader" } },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.leaderMode")}</Text>
            </Button>
            <Button
              onPress={async () => {
                const sq = spaceSquads().find((s) => s.id === props.targetId);
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.archiveSquadConfirm"),
                  description: sq?.name || props.targetId,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "squad-delete", squadId: props.targetId, permanent: false },
                  refreshCurrentCredentials,
                );
                spaceSquads.set(spaceSquads().filter((s) => s.id !== props.targetId));
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.archiveSquad")}</Text>
            </Button>
          </View>
          <If when={(squadMembersStatusById()[props.targetId]?.length ?? 0) > 0}>
            <View style={{ gap: 3 }}>
              <Each of={squadMembersStatusById()[props.targetId] ?? []} key={(m) => m.member_id}>
                {(m) => (
                  <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
                    {`${m().member_type}:${m().member_id} — ${m().status ?? "idle"}`}
                  </Text>
                )}
              </Each>
            </View>
          </If>
        </View>
      </If>

      <If when={props.mode === "skill"}>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            <Button
              testID="skill-p2-refresh-btn"
              onPress={async () => {
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-refresh", skillId: props.targetId },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.refreshSource")}</Text>
            </Button>
            <Button
              testID="skill-p2-edit-toggle-btn"
              onPress={() => {
                if (!skillEditorOpen()) {
                  skillContentDraft.set(currentSkill()?.content ?? "");
                }
                skillEditorOpen.set(!skillEditorOpen());
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                {skillEditorOpen() ? tr("team.p2.closeEditor") : tr("team.p2.editMarkdown")}
              </Text>
            </Button>
            <Button
              onPress={() => {
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-detail", skillId: props.targetId }, refreshCurrentCredentials);
                const ver = currentSkill()?.version ?? 1;
                void manageSquadSkillTemplateSpaceP2Action(connectionMode(), credentials(), { kind: "skill-version", skillId: props.targetId, versionId: ver }, refreshCurrentCredentials);
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.inspectDetail")}</Text>
            </Button>
            <Button
              onPress={() =>
                void manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "my-local-skills" },
                  refreshCurrentCredentials,
                )
              }
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().accentSoft }}
            >
              <Text style={{ fontSize: 12, color: tokens().accentBg }}>
                {`${tr("team.p2.serverLocalSkills")} (${myServerLocalSkills().length})`}
              </Text>
            </Button>
            <Button
              onPress={async () => {
                const ok = await requestConfirm({
                  testID: "confirm-dialog",
                  title: tr("team.p2.deleteSkillConfirm"),
                  description: currentSkill()?.name || props.targetId,
                  destructive: true,
                });
                if (!ok) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-delete", skillId: props.targetId },
                  refreshCurrentCredentials,
                );
                spaceSkills.set(spaceSkills().filter((s) => s.id !== props.targetId));
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{tr("team.p2.delete")}</Text>
            </Button>
          </View>

          <If when={skillEditorOpen()}>
            <View style={{ gap: 5 }}>
              <Input
                testID="skill-p2-markdown-input"
                multiline
                value={skillContentDraft()}
                placeholder={tr("team.p2.skillContentPlaceholder")}
                onChange={({ value }) => skillContentDraft.set(value)}
                style={{
                  minHeight: 72,
                  padding: 7,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: tokens().chatInputBorder,
                  backgroundColor: tokens().chatInputBg,
                  fontSize: 12,
                  color: tokens().textPrimary,
                }}
              />
              <Button
                testID="skill-p2-save-btn"
                onPress={async () => {
                  const nextContent = skillContentDraft();
                  if (!nextContent.trim()) return;
                  const ver = currentSkill()?.version ?? 1;
                  const msg = await manageSquadSkillTemplateSpaceP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "skill-update", skillId: props.targetId, content: nextContent, expectedVersion: ver },
                    refreshCurrentCredentials,
                  );
                  spaceSkills.set(
                    spaceSkills().map((s) =>
                      s.id === props.targetId ? { ...s, content: nextContent, version: ver + 1 } : s,
                    ),
                  );
                  skillEditorOpen.set(false);
                  showToast({ title: msg, tone: "success" });
                }}
                style={{ alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().accentFg }}>
                  {tr("team.settings.save")}
                </Text>
              </Button>
            </View>
          </If>

          <If when={spaceLabels().length > 0}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
              <Text style={{ fontSize: 12, color: tokens().textTertiary }}>{tr("team.p2.tagSkill")}</Text>
              <Each of={spaceLabels().slice(0, 6)} key={(l) => l.id}>
                {(lbl) => (
                  <Button
                    onPress={async () => {
                      const msg = await manageSquadSkillTemplateSpaceP2Action(
                        connectionMode(),
                        credentials(),
                        { kind: "skill-label", skillId: props.targetId, labelId: lbl().id, remove: false },
                        refreshCurrentCredentials,
                      );
                      showToast({ title: `${lbl().name}: ${msg}`, tone: "info" });
                    }}
                    style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, backgroundColor: tokens().surfaceCard }}
                  >
                    <Text style={{ fontSize: 11, color: tokens().textPrimary }}>{`+ ${lbl().name}`}</Text>
                  </Button>
                )}
              </Each>
            </View>
          </If>

          <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <Input
                testID="skill-p2-import-url"
                value={importUrlDraft()}
                placeholder={tr("team.p2.importSkillUrlPlaceholder")}
                onChange={({ value }) => importUrlDraft.set(value)}
                style={{
                  paddingHorizontal: 7,
                  paddingVertical: 4,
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
              testID="skill-p2-fetch-url-btn"
              onPress={async () => {
                if (!importUrlDraft().trim()) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-fetch-url", url: importUrlDraft().trim() },
                  refreshCurrentCredentials,
                );
                showToast({ title: msg, tone: "info" });
              }}
              style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
            >
              <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tr("team.p2.fetchInfo")}</Text>
            </Button>
            <Button
              testID="skill-p2-import-url-btn"
              onPress={async () => {
                const sp = resolveActiveSpaceId();
                if (!sp || !importUrlDraft().trim()) return;
                const msg = await manageSquadSkillTemplateSpaceP2Action(
                  connectionMode(),
                  credentials(),
                  { kind: "skill-import-url", spaceId: sp, url: importUrlDraft().trim() },
                  refreshCurrentCredentials,
                );
                importUrlDraft.set("");
                showToast({ title: msg, tone: "success" });
              }}
              style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().accentBg }}
            >
              <Text style={{ fontSize: 12, color: tokens().accentFg }}>{tr("team.p2.importUrl")}</Text>
            </Button>
            <If when={myServerLocalSkills().length > 0}>
              <Button
                testID="skill-p2-import-local-btn"
                onPress={async () => {
                  const sp = resolveActiveSpaceId();
                  const first = myServerLocalSkills()[0];
                  if (!sp || !first) return;
                  const msg = await manageSquadSkillTemplateSpaceP2Action(
                    connectionMode(),
                    credentials(),
                    { kind: "skill-import-local", spaceId: sp, path: first.path },
                    refreshCurrentCredentials,
                  );
                  showToast({ title: msg, tone: "success" });
                }}
                style={{ paddingHorizontal: 7, paddingVertical: 4, borderRadius: 6, backgroundColor: tokens().surfaceCard }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>{tr("team.p2.importLocal")}</Text>
              </Button>
            </If>
          </View>
        </View>
      </If>
    </View>
  );
}
