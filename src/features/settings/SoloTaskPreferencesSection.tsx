/**
 * Solo Tasks preferences section on General tab (M5 Batch 2):
 *   1. Default project for blank tasks opened from New
 *   2. Archive idle tasks (Off / 7 / 14 / 30 / 90 / 180 days)
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/settings/SoloTaskPreferencesSection.tsx`
 *   - `client/apps/desktop/src/renderer/components/settings/SettingsView.tsx:433-437`
 */
import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../components/Icon";
import { AppPopover, showToast } from "../../components/ui";
import { tr, trVars } from "../../i18n";
import { workspaces } from "../../state/app/coreSignals";
import { reportSilentError } from "../../state/diagnosticsStore";
import { FONT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import {
  IDLE_ARCHIVE_DAYS,
  setSoloDefaultProjectPref,
  setSoloIdleArchiveDaysPref,
  soloDefaultProject,
  soloIdleArchiveDays,
} from "./settingsAppearanceSoloModel";
import {
  SETTINGS_ROW_PAD,
  SettingsCardContainer,
  SettingsSectionHeading,
} from "./settingsRowStyles";

interface SelectOptionItem {
  value: string;
  label: string;
  description?: string;
}

function SettingsSelectPopover(props: {
  testIDPrefix: string;
  ariaLabel: string;
  value: string;
  options: readonly SelectOptionItem[];
  onValueChange: (value: string) => void;
}) {
  const tokens = () => activeTheme().tokens;
  const open = signal(false);

  const selectedLabel = () => {
    const hit = props.options.find((opt) => opt.value === props.value);
    return hit ? hit.label : (props.options[0]?.label ?? "");
  };

  return (
    <AppPopover
      testID={`${props.testIDPrefix}-popover`}
      open={open()}
      placement="bottom"
      align="end"
      offset={SPACE["1.5"]}
      onOpenChange={({ open: next }) => open.set(next)}
      popupStyle={{
        minWidth: 220,
        maxWidth: 340,
        padding: SPACE["1.5"],
        borderRadius: RADIUS.xl,
        borderWidth: 1,
        borderColor: themeColor("settings-input-border", tokens().borderDefault),
        backgroundColor: themeColor("settings-theme-card-bg", tokens().surfaceElevated),
      }}
      trigger={
        <Button
          testID={`${props.testIDPrefix}-trigger`}
          accessibilityLabel={props.ariaLabel}
          hoverStyle={{
            backgroundColor: themeColor("settings-menu-bg-hover", tokens().surfaceHover),
          }}
          activeStyle={{
            backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover),
          }}
          style={{
            height: SPACE["9"],
            minWidth: 168,
            maxWidth: 280,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: SPACE["3.5"],
            borderRadius: RADIUS.full,
            borderWidth: 1,
            borderColor: themeColor("settings-input-border", tokens().borderDefault),
            backgroundColor: themeColor("settings-input-bg", tokens().surfaceElevated),
            gap: SPACE["2"],
            flexShrink: 0,
          }}
        >
          <Text
            testID={`${props.testIDPrefix}-value`}
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: FONT["13"],
              color: themeColor("settings-input-text", tokens().textPrimary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {selectedLabel()}
          </Text>
          <Icon
            name="chevron-down"
            size={14}
            color={themeColor("settings-eye-icon", tokens().textSecondary)}
          />
        </Button>
      }
    >
      <Scroll style={{ maxHeight: 288 }}>
        <View role="listbox" accessibilityLabel={props.ariaLabel} style={{ gap: SPACE["0.5"] }}>
          <Each of={props.options} key={(opt) => opt.value || "__default__"}>
            {(opt) => {
              const isSelected = () => opt().value === props.value;
              const optionSlug = () =>
                (opt().value || "default").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48);
              return (
                <Button
                  testID={`${props.testIDPrefix}-opt-${optionSlug()}`}
                  role="option"
                  accessibilityState={{ selected: isSelected() }}
                  onPress={() => {
                    props.onValueChange(opt().value);
                    open.set(false);
                  }}
                  hoverStyle={{
                    backgroundColor: isSelected()
                      ? themeColor("settings-menu-bg-selected", tokens().surfaceHover)
                      : themeColor("settings-menu-bg-hover", tokens().surfaceHover),
                  }}
                  activeStyle={{
                    backgroundColor: themeColor("settings-menu-bg-selected", tokens().surfaceHover),
                  }}
                  style={{
                    minHeight: 34,
                    width: "100%",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingHorizontal: SPACE["2.5"],
                    paddingVertical: SPACE["1.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: isSelected()
                      ? themeColor("settings-menu-bg-selected", tokens().surfaceHover)
                      : "transparent",
                    gap: SPACE["2"],
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: SPACE["0.5"] }}>
                    <Text
                      style={{
                        fontSize: FONT["13"],
                        color: isSelected()
                          ? themeColor("settings-menu-text-selected", tokens().textPrimary)
                          : themeColor("settings-input-text", tokens().textPrimary),
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {opt().label}
                    </Text>
                    <If when={Boolean(opt().description)}>
                      <Text
                        style={{
                          fontSize: FONT.xs,
                          color: themeColor("text-tertiary", tokens().textTertiary),
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                        }}
                      >
                        {opt().description ?? ""}
                      </Text>
                    </If>
                  </View>
                  <If when={isSelected()}>
                    <Icon
                      name="check"
                      size={15}
                      color={themeColor("settings-theme-icon-active", tokens().accentBg)}
                    />
                  </If>
                </Button>
              );
            }}
          </Each>
        </View>
      </Scroll>
    </AppPopover>
  );
}

export function SoloTaskPreferencesSection(props: {
  highlighted?: boolean;
  onIdleArchiveDaysChanged?: () => void;
}) {
  const tokens = () => activeTheme().tokens;

  const projectOptions = (): SelectOptionItem[] => [
    { value: "", label: tr("settings.soloTasks.lastProject") },
    ...workspaces().map((ws) => ({
      value: ws.rootUri,
      label: ws.name,
      description: ws.rootUri !== ws.name ? ws.rootUri : undefined,
    })),
  ];

  // Upstream `SoloTaskPreferencesSection.tsx:14`: fall back to "" if saved workspace no longer exists.
  const effectiveProjectValue = () => {
    const saved = soloDefaultProject();
    return workspaces().some((ws) => ws.rootUri === saved) ? saved : "";
  };

  const idleArchiveOptions = (): SelectOptionItem[] => [
    { value: "", label: tr("settings.soloTasks.off") },
    ...IDLE_ARCHIVE_DAYS.map((days) => ({
      value: String(days),
      label: trVars("settings.soloTasks.idleDays", { count: days }),
    })),
  ];

  const handleDefaultProjectChange = (next: string) => {
    void setSoloDefaultProjectPref(next).catch((err) => {
      reportSilentError("settings.soloTasks.defaultProject", err);
      showToast({ title: tr("settings.soloTasks.saveFailed"), tone: "error" });
    });
  };

  const handleIdleArchiveChange = (next: string) => {
    void setSoloIdleArchiveDaysPref(next)
      .then((parsed) => {
        if (parsed !== null) props.onIdleArchiveDaysChanged?.();
      })
      .catch((err) => {
        reportSilentError("settings.soloTasks.idleArchive", err);
        showToast({ title: tr("settings.soloTasks.saveFailed"), tone: "error" });
      });
  };

  return (
    <View testID="settings-solo-tasks-section" style={{ gap: SPACE["3"] }}>
      <SettingsSectionHeading title={tr("settings.soloTasks.title")} />

      <SettingsCardContainer
        testID="settings-solo-default-project-card"
        highlighted={props.highlighted}
        padding={SETTINGS_ROW_PAD}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text
              style={{
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("settings-section-title", tokens().textPrimary),
              }}
            >
              {tr("settings.soloTasks.defaultProject")}
            </Text>
            <Text
              style={{
                marginTop: SPACE["1"],
                fontSize: FONT.xs,
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("settings.soloTasks.defaultProjectHint")}
            </Text>
          </View>
          <SettingsSelectPopover
            testIDPrefix="settings-solo-default-project"
            ariaLabel={tr("settings.soloTasks.defaultProject")}
            value={effectiveProjectValue()}
            options={projectOptions()}
            onValueChange={handleDefaultProjectChange}
          />
        </View>
      </SettingsCardContainer>

      <SettingsCardContainer
        testID="settings-solo-idle-archive-card"
        highlighted={props.highlighted}
        padding={SETTINGS_ROW_PAD}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: SPACE["3"],
          }}
        >
          <View style={{ flex: 1, minWidth: 180 }}>
            <Text
              style={{
                fontSize: FONT.sm,
                fontWeight: WEIGHT.medium,
                color: themeColor("settings-section-title", tokens().textPrimary),
              }}
            >
              {tr("settings.soloTasks.idleArchive")}
            </Text>
            <Text
              style={{
                marginTop: SPACE["1"],
                fontSize: FONT.xs,
                color: themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("settings.soloTasks.idleArchiveHint")}
            </Text>
          </View>
          <SettingsSelectPopover
            testIDPrefix="settings-solo-idle-archive"
            ariaLabel={tr("settings.soloTasks.idleArchive")}
            value={soloIdleArchiveDays()?.toString() ?? ""}
            options={idleArchiveOptions()}
            onValueChange={handleIdleArchiveChange}
          />
        </View>
      </SettingsCardContainer>
    </View>
  );
}
