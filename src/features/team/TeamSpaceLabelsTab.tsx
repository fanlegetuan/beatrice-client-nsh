import { Text, View, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { requestConfirm } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  createSpaceLabelAction,
  deleteSpaceLabelAction,
  spaceLabels,
  updateSpaceLabelAction,
} from "../../state/teamSpaceSettingsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { LABEL_COLOR_PALETTE } from "./spaceSettingsModel";

function useSettingsStyles() {
  const tokens = () => activeTheme().tokens;
  return {
    cardStyle: () => ({
      padding: SPACE["3.5"],
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
      backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceCard),
      gap: SPACE["2.5"],
    }),
    inputStyle: () => ({
      paddingHorizontal: SPACE["2.5"],
      paddingVertical: SPACE["1.5"],
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: themeColor("settings-input-border", tokens().chatInputBorder),
      backgroundColor: themeColor("settings-input-bg", tokens().chatInputBg),
      fontSize: FONT["13"],
      color: themeColor("settings-input-text", tokens().textPrimary),
      placeholderColor: themeColor("settings-input-placeholder", tokens().textTertiary),
      caretColor: themeColor("caret-accent", tokens().accentBg),
    }),
  };
}

/** Upstream `LabelsSettings.tsx`: dual-scope Issue Labels / Skill Labels, search, 12-color palette + custom hex, inline edit & delete. */
export function LabelsSettingsTab() {
  const tokens = () => activeTheme().tokens;
  const styles = useSettingsStyles();
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  const scope = signal<"issue" | "skill">("issue");
  const query = signal("");
  const newLabelName = signal("");
  const newLabelColor = signal("#3b82f6");
  const newLabelDesc = signal("");
  const editingId = signal<string | null>(null);
  const editName = signal("");
  const editDesc = signal("");
  const editColor = signal("#3b82f6");

  const issueLabels = () => spaceLabels().filter((l) => l.resource_type !== "skill");
  const skillLabels = () => spaceLabels().filter((l) => l.resource_type === "skill");
  const scopedLabels = () => (scope() === "skill" ? skillLabels() : issueLabels());
  const visibleLabels = () => {
    const q = query().trim().toLowerCase();
    const list = scopedLabels();
    if (!q) return list;
    return list.filter(
      (l) => l.name.toLowerCase().includes(q) || (l.description ?? "").toLowerCase().includes(q),
    );
  };

  async function handleAddLabel(): Promise<void> {
    const created = await createSpaceLabelAction({
      mode: connectionMode(),
      creds: credentials(),
      spaceId: spId(),
      name: newLabelName(),
      color: newLabelColor(),
      description: newLabelDesc(),
      resource_type: scope(),
      refreshToken: refreshCurrentCredentials,
    });
    if (created) {
      newLabelName.set("");
      newLabelDesc.set("");
    }
  }

  async function handleSaveEdit(): Promise<void> {
    const id = editingId();
    if (!id) return;
    const ok = await updateSpaceLabelAction({
      mode: connectionMode(),
      creds: credentials(),
      labelId: id,
      name: editName(),
      description: editDesc(),
      color: editColor(),
      refreshToken: refreshCurrentCredentials,
    });
    if (ok) editingId.set(null);
  }

  return (
    <View testID="team-settings-labels" style={{ gap: SPACE["3"] }}>
      {/* Issue Labels / Skill Labels tabs */}
      <View style={{ flexDirection: "row", gap: SPACE["2"], borderBottomWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}>
        {(["issue", "skill"] as const).map((sc) => {
          const selected = () => scope() === sc;
          const cnt = () => (sc === "issue" ? issueLabels().length : skillLabels().length);
          return (
            <Button
              testID={`team-labels-scope-${sc}`}
              onPress={() => {
                scope.set(sc);
                query.set("");
              }}
              style={{
                paddingHorizontal: SPACE["2.5"],
                paddingVertical: SPACE["2"],
                borderBottomWidth: 2,
                borderColor: selected() ? themeColor("text-primary", tokens().textPrimary) : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: FONT["13"],
                  fontWeight: selected() ? WEIGHT.semibold : WEIGHT.normal,
                  color: selected()
                    ? themeColor("text-primary", tokens().textPrimary)
                    : themeColor("text-secondary", tokens().textSecondary),
                }}
              >
                {`${tr(sc === "issue" ? "team.settings.labels.scopeIssue" : "team.settings.labels.scopeSkill")} ${cnt()}`}
              </Text>
            </Button>
          );
        })}
      </View>

      <Input
        testID="team-labels-search-input"
        value={query()}
        placeholder={tr("team.settings.labels.search")}
        onChange={({ value }) => query.set(value)}
        style={styles.inputStyle()}
      />

      {/* Create label card */}
      <View style={styles.cardStyle()}>
        <View style={{ flexDirection: "row", gap: SPACE["2"], alignItems: "center", flexWrap: "wrap" }}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Input
              testID="team-settings-label-name"
              value={newLabelName()}
              placeholder={tr("team.settings.labelNamePlaceholder")}
              onChange={({ value }) => newLabelName.set(value.slice(0, 64))}
              style={styles.inputStyle()}
            />
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Input
              testID="team-settings-label-desc"
              value={newLabelDesc()}
              placeholder={tr("team.settings.labels.descPlaceholder")}
              onChange={({ value }) => newLabelDesc.set(value.slice(0, 256))}
              style={styles.inputStyle()}
            />
          </View>
          <View style={{ width: 92 }}>
            <Input
              testID="team-settings-label-color"
              value={newLabelColor()}
              placeholder="#3b82f6"
              onChange={({ value }) => newLabelColor.set(value)}
              style={styles.inputStyle()}
            />
          </View>
          <Button
            testID="team-settings-label-add-btn"
            onPress={() => void handleAddLabel()}
            style={{
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["1.5"],
              borderRadius: RADIUS.lg,
              backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
            }}
          >
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
              {tr("team.settings.addLabel")}
            </Text>
          </Button>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
          <Each of={[...LABEL_COLOR_PALETTE]} key={(c) => c}>
            {(hex) => (
              <Button
                onPress={() => newLabelColor.set(hex())}
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: RADIUS.full,
                  backgroundColor: hex(),
                  borderWidth: newLabelColor() === hex() ? 2 : 0,
                  borderColor: themeColor("text-primary", tokens().textPrimary),
                }}
              />
            )}
          </Each>
        </View>
      </View>

      {/* Labels list */}
      <View style={{ ...styles.cardStyle(), padding: 0, gap: 0 }}>
        <Each of={visibleLabels()} key={(l) => l.id}>
          {(lbl) => (
            <View
              testID={`team-label-row-${lbl().id}`}
              style={{
                paddingHorizontal: SPACE["3.5"],
                paddingVertical: SPACE["2.5"],
                borderBottomWidth: 1,
                borderColor: themeColor("settings-theme-card-border", tokens().borderSubtle),
                gap: SPACE["2"],
              }}
            >
              <If when={editingId() === lbl().id}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["1.5"], alignItems: "center" }}>
                  <View style={{ flex: 1, minWidth: 120 }}>
                    <Input value={editName()} onChange={({ value }) => editName.set(value)} style={styles.inputStyle()} />
                  </View>
                  <View style={{ flex: 1, minWidth: 120 }}>
                    <Input value={editDesc()} onChange={({ value }) => editDesc.set(value)} style={styles.inputStyle()} />
                  </View>
                  <View style={{ width: 86 }}>
                    <Input value={editColor()} onChange={({ value }) => editColor.set(value)} style={styles.inputStyle()} />
                  </View>
                  <Button
                    testID={`team-label-save-${lbl().id}`}
                    onPress={() => void handleSaveEdit()}
                    style={{ paddingHorizontal: SPACE["2.5"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }}
                  >
                    <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                      {tr("team.settings.save")}
                    </Text>
                  </Button>
                  <Button
                    onPress={() => editingId.set(null)}
                    style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["1"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                  >
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                      {tr("common.cancel")}
                    </Text>
                  </Button>
                </View>
              </If>
              <If when={editingId() !== lbl().id}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"] }}>
                  <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: SPACE["2"] }}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: RADIUS.full,
                        backgroundColor: lbl().color ?? LABEL_COLOR_PALETTE[7],
                      }}
                    />
                    <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
                      {lbl().name}
                    </Text>
                    <Text style={{ flex: 1, minWidth: 0, fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary), numberOfLines: 1, textOverflow: "ellipsis" }}>
                      {lbl().description || "—"}
                    </Text>
                    <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
                      {trVars("team.settings.labels.usage", { count: lbl().usage_count ?? 0 })}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: SPACE["1.5"] }}>
                    <Button
                      testID={`team-label-edit-${lbl().id}`}
                      onPress={() => {
                        editingId.set(lbl().id);
                        editName.set(lbl().name);
                        editDesc.set(lbl().description ?? "");
                        editColor.set(lbl().color ?? "#3b82f6");
                      }}
                      style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                    >
                      <Icon name="pencil" size={12} color={themeColor("text-secondary", tokens().textSecondary)} />
                    </Button>
                    <Button
                      testID={`team-label-del-${lbl().id}`}
                      onPress={async () => {
                        const ok = await requestConfirm({
                          testID: "confirm-dialog",
                          title: trVars("team.settings.labels.deleteConfirm", {
                            name: lbl().name,
                            count: lbl().usage_count ?? 0,
                          }),
                          destructive: true,
                        });
                        if (!ok) return;
                        await deleteSpaceLabelAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          labelId: lbl().id,
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{ padding: SPACE["1.5"], borderRadius: RADIUS.md, borderWidth: 1, borderColor: themeColor("border-default", tokens().borderSubtle) }}
                    >
                      <Icon name="trash-2" size={12} color={themeColor("error-fg", tokens().destructive)} />
                    </Button>
                  </View>
                </View>
              </If>
            </View>
          )}
        </Each>
        <If when={visibleLabels().length === 0}>
          <Text style={{ padding: SPACE["5"], textAlign: "center", fontSize: FONT["13"], color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {query().trim() ? tr("team.settings.labels.noMatch") : tr("team.settings.labels.empty")}
          </Text>
        </If>
      </View>
    </View>
  );
}

