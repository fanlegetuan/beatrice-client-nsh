/**
 * Settings → About auto-update card backed by `nsh/updater` (`M7` platform parity).
 */
import { openUrl, Text, View } from "nsh";
import { Button } from "nsh/base";
import {
  applyAppUpdateAction,
  availableAppUpdate,
  cancelAppUpdateDownload,
  checkAppUpdateAction,
  downloadAppUpdateAction,
  formatBytesMb,
  getAppVersionSummary,
  updateDownloadProgress,
  updaterError,
  updaterInstallScheduledOnQuit,
  updaterStatus,
} from "../../app/updaterModel";
import { Icon } from "../../components/Icon";
import { currentLocale, tr, trVars } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";

export function AppUpdaterCard(props: { cardStyle: () => Record<string, unknown> }) {
  const tokens = () => activeTheme().tokens;
  const info = () => getAppVersionSummary();
  const status = () => updaterStatus();
  const upd = () => availableAppUpdate();
  const progress = () => updateDownloadProgress();
  const err = () => updaterError();

  return (
    <View testID="settings-updater-card" style={props.cardStyle()}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE["2"], flexWrap: "wrap" }}>
        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
          <Text style={{ fontSize: FONT.sm, fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {tr("updater.title")}
          </Text>
          <Text testID="settings-updater-version" style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {trVars("updater.versionSummary", {
              version: info().build ? `${info().version} (${info().build})` : info().version,
              runtime: info().nshVersion,
            })}
          </Text>
        </View>
        <Button
          testID="settings-updater-check-btn"
          disabled={status() === "checking" || status() === "downloading"}
          onPress={() => void checkAppUpdateAction({ locale: currentLocale(), quiet: false })}
          hoverStyle={{ backgroundColor: themeColor("surface-hover", tokens().surfaceHover) }}
          style={{
            height: 32,
            paddingHorizontal: SPACE["3"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderSubtle),
            backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["1.5"],
            opacity: status() === "checking" || status() === "downloading" ? 0.5 : 1,
          }}
        >
          <Icon name="refresh-cw" size={13} color={themeColor("text-secondary", tokens().textSecondary)} />
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: themeColor("text-primary", tokens().textPrimary) }}>
            {status() === "checking" ? tr("updater.checking") : tr("updater.checkBtn")}
          </Text>
        </Button>
      </View>

      <If when={status() === "up-to-date"}>
        <Text testID="settings-updater-uptodate" style={{ fontSize: FONT.xs, color: themeColor("settings-badge-connected", tokens().success) }}>
          {tr("updater.upToDate")}
        </Text>
      </If>

      <If when={status() === "available" && Boolean(upd())}>
        <View testID="settings-updater-available" style={{ gap: SPACE["2"], paddingTop: SPACE["1"] }}>
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("text-primary", tokens().textPrimary) }}>
            {trVars("updater.availableTitle", { version: upd()?.version ?? "" })}
          </Text>
          <If when={Boolean(upd()?.notes)}>
            <Text style={{ fontSize: FONT.xs, lineHeight: 18, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {upd()?.notes ?? ""}
            </Text>
          </If>
          <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
            <If
              when={Boolean(upd()?.canInstall)}
              else={
                <Button
                  testID="settings-updater-open-url-btn"
                  onPress={() => {
                    const url = upd()?.url;
                    if (url) void openUrl(url).catch((e) => reportSilentError("updater.openUrl", e));
                  }}
                  style={{
                    height: 32,
                    paddingHorizontal: SPACE["3"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                    {tr("updater.openDownloadBtn")}
                  </Text>
                </Button>
              }
            >
              <Button
                testID="settings-updater-download-btn"
                onPress={() => void downloadAppUpdateAction()}
                style={{
                  height: 32,
                  paddingHorizontal: SPACE["3"],
                  borderRadius: RADIUS.lg,
                  backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                  {tr("updater.downloadBtn")}
                </Text>
              </Button>
            </If>
          </View>
        </View>
      </If>

      <If when={status() === "downloading"}>
        <View testID="settings-updater-downloading" style={{ gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
            {trVars("updater.downloading", { percent: progress().percent })}
          </Text>
          <View style={{ height: 8, borderRadius: RADIUS.full, backgroundColor: themeColor("surface-chip", tokens().surfaceChip), overflow: "hidden" }}>
            <View style={{ width: `${progress().percent}%`, height: "100%", borderRadius: RADIUS.full, backgroundColor: themeColor("accent-cta-bg", tokens().accentBg) }} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
              {[
                progress().speedLabel,
                progress().total ? `${formatBytesMb(progress().received)} / ${formatBytesMb(progress().total ?? 0)}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Button
              testID="settings-updater-cancel-btn"
              onPress={cancelAppUpdateDownload}
              style={{ paddingHorizontal: SPACE["2"], paddingVertical: SPACE["0.5"], borderRadius: RADIUS.md }}
            >
              <Text style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
                {tr("updater.cancelBtn")}
              </Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={status() === "ready"}>
        <View testID="settings-updater-ready" style={{ gap: SPACE["2"] }}>
          <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("settings-badge-connected", tokens().success) }}>
            {trVars("updater.readyTitle", { version: upd()?.version ?? "" })}
          </Text>
          <If when={updaterInstallScheduledOnQuit()}>
            <Text testID="settings-updater-onquit-hint" style={{ fontSize: FONT.xs, color: themeColor("text-secondary", tokens().textSecondary) }}>
              {tr("updater.scheduledOnQuit")}
            </Text>
          </If>
          <View style={{ flexDirection: "row", gap: SPACE["2"], flexWrap: "wrap" }}>
            <Button
              testID="settings-updater-restart-btn"
              onPress={() => void applyAppUpdateAction("restart")}
              style={{
                height: 32,
                paddingHorizontal: SPACE["3"],
                borderRadius: RADIUS.lg,
                backgroundColor: themeColor("accent-cta-bg", tokens().accentBg),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.semibold, color: themeColor("accent-pure-cta-fg", tokens().accentFg) }}>
                {tr("updater.installRestartBtn")}
              </Text>
            </Button>
            <Button
              testID="settings-updater-onquit-btn"
              onPress={() => void applyAppUpdateAction("on-quit")}
              style={{
                height: 32,
                paddingHorizontal: SPACE["3"],
                borderRadius: RADIUS.lg,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderSubtle),
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: FONT["13"], color: themeColor("text-primary", tokens().textPrimary) }}>
                {tr("updater.installOnQuitBtn")}
              </Text>
            </Button>
          </View>
        </View>
      </If>

      <If when={status() === "error" && Boolean(err())}>
        <View style={{ gap: SPACE["2"] }}>
          <Text testID="settings-updater-error" style={{ fontSize: FONT.xs, color: themeColor("error-fg", tokens().destructive) }}>
            {trVars("updater.errorPrefix", { message: err()?.message ?? "" })}
          </Text>
          <If when={Boolean(upd()?.url)}>
            <View style={{ flexDirection: "row", gap: SPACE["2"] }}>
              <Button
                testID="settings-updater-error-download-btn"
                onPress={() => {
                  const url = upd()?.url;
                  if (url) void openUrl(url).catch((e) => reportSilentError("updater.openUrl", e));
                }}
                style={{
                  height: 30,
                  paddingHorizontal: SPACE["3"],
                  borderRadius: RADIUS.lg,
                  borderWidth: 1,
                  borderColor: themeColor("border-default", tokens().borderSubtle),
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: FONT.xs, color: themeColor("text-primary", tokens().textPrimary) }}>
                  {tr("updater.openDownloadBtn")}
                </Text>
              </Button>
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}
