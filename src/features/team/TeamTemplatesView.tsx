import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import {
  activeSpaceId,
  connectionMode,
  credentials,
  refreshCurrentCredentials,
} from "../../state/appStore";
import {
  installTemplateAction,
  previewTemplateAction,
  teamTemplates,
  templateInstalls,
  templatePreviewById,
  undoTemplateInstallAction,
} from "../../state/teamWaveCStore";
import { activeTheme } from "../../theme/themeStore";
import { SpaceSettingsAndTemplateP2Controls } from "./TeamOrgP2Panels";

/** Team Space Templates marketplace: browse, preview, install, and undo template installations. */
export function TeamTemplatesView(props: { cardStyle: () => Record<string, unknown> }) {
  const tokens = () => activeTheme().tokens;
  const spId = () => activeSpaceId() || (connectionMode() === "demo" ? "space-eng" : "");

  return (
    <View testID="team-templates-view" style={{ gap: 14 }}>
      <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
        {tr("team.templates.subtitle")}
      </Text>

      <View style={{ gap: 10 }}>
        <Each of={teamTemplates()} key={(tpl) => tpl.id}>
          {(tpl) => {
            const preview = () => templatePreviewById()[tpl().id] ?? null;
            return (
              <View testID={`team-tpl-${tpl().id}`} style={props.cardStyle()}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: tokens().textPrimary }}>
                      {tpl().name}
                    </Text>
                    <Text style={{ fontSize: 11, color: tokens().textTertiary }}>
                      {`${tpl().category} · ${tpl().employees_count} employees · ${tpl().skills_count} skills`}
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 6 }}>
                    <Button
                      testID={`team-tpl-preview-${tpl().id}`}
                      onPress={() => {
                        void previewTemplateAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          templateId: tpl().id,
                          spaceId: spId(),
                          refreshToken: refreshCurrentCredentials,
                        });
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 7,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                      }}
                    >
                      <Text style={{ fontSize: 11, color: tokens().textPrimary }}>
                        {tr("team.templates.preview")}
                      </Text>
                    </Button>
                    <Button
                      testID={`team-tpl-install-${tpl().id}`}
                      onPress={() => {
                        void installTemplateAction({
                          mode: connectionMode(),
                          creds: credentials(),
                          template: tpl(),
                          spaceId: spId(),
                          refreshToken: refreshCurrentCredentials,
                        }).then((rec) => {
                          showToast({
                            title: tr("team.templates.installed"),
                            description: rec.template_name,
                            tone: "success",
                          });
                        });
                      }}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 5,
                        borderRadius: 7,
                        backgroundColor: tokens().accentBg,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().accentFg }}>
                        {tr("team.templates.install")}
                      </Text>
                    </Button>
                  </View>
                </View>
                <Text style={{ fontSize: 12, color: tokens().textSecondary }}>{tpl().description}</Text>

                <If when={preview()}>
                  {(pv) => (
                    <View
                      testID={`team-tpl-preview-box-${tpl().id}`}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: tokens().borderSubtle,
                        backgroundColor: tokens().surfaceElevated,
                        gap: 4,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: "600", color: tokens().info }}>
                        {tr("team.templates.previewHeading")}
                      </Text>
                      <Each of={pv().items} key={(it) => `${it.kind}-${it.name}`}>
                        {(it) => (
                          <Text style={{ fontSize: 11, color: tokens().textSecondary }}>
                            {`• [${it().kind}] ${it().name}${it().conflict ? " (conflict)" : ""}`}
                          </Text>
                        )}
                      </Each>
                    </View>
                  )}
                </If>
              </View>
            );
          }}
        </Each>
      </View>

      <If when={templateInstalls().length > 0}>
        <View testID="team-tpl-installs-list" style={props.cardStyle()}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: tokens().textPrimary }}>
            {tr("team.templates.installHistory")}
          </Text>
          <Each of={templateInstalls()} key={(rec) => rec.id}>
            {(rec) => (
              <View
                testID={`team-tpl-install-rec-${rec().id}`}
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingVertical: 4,
                }}
              >
                <Text style={{ fontSize: 12, color: tokens().textPrimary }}>
                  {`${rec().template_name} · ${rec().undone ? tr("team.templates.undone") : rec().installed_at}`}
                </Text>
                <If when={!rec().undone}>
                  <Button
                    testID={`team-tpl-undo-${rec().id}`}
                    onPress={() => {
                      void undoTemplateInstallAction({
                        mode: connectionMode(),
                        creds: credentials(),
                        installId: rec().id,
                        refreshToken: refreshCurrentCredentials,
                      });
                    }}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 6,
                      borderWidth: 1,
                      borderColor: tokens().warning,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    <Icon name="rotate-ccw" size={11} color={tokens().warning} />
                    <Text style={{ fontSize: 11, color: tokens().warning }}>
                      {tr("team.templates.undo")}
                    </Text>
                  </Button>
                </If>
              </View>
            )}
          </Each>
        </View>
      </If>
      <SpaceSettingsAndTemplateP2Controls mode="templates" />
    </View>
  );
}
