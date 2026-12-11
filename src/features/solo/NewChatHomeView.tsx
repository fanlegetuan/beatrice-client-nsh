import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { BrandLockup } from "../../components/BrandLockup";
import { Icon, type IconName } from "../../components/Icon";
import { tr } from "../../i18n";
import { activeWorkspace, composerDraft } from "../../state/appStore";
import { activeTheme } from "../../theme/themeStore";
import { BeatriceComposer } from "./BeatriceComposer";

const HOME_SUGGESTIONS: ReadonlyArray<{
  icon: IconName;
  labelKey: string;
  promptKey: string;
}> = [
  { icon: "book-open", labelKey: "solo.suggestions.arch", promptKey: "solo.suggestions.archPrompt" },
  { icon: "git-compare", labelKey: "solo.suggestions.diff", promptKey: "solo.suggestions.diffPrompt" },
  { icon: "terminal", labelKey: "solo.suggestions.tests", promptKey: "solo.suggestions.testsPrompt" },
  { icon: "server", labelKey: "solo.suggestions.ssh", promptKey: "solo.suggestions.sshPrompt" },
];

/** Beatrice New Chat / Empty Session home screen mirroring NewMakerDraftRoute. */
export function NewChatHomeView() {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID="solo-home-view"
      style={{
        flex: 1,
        minHeight: 0,
        minWidth: 0,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 28,
        paddingBottom: 36,
        gap: 20,
      }}
    >
      <View style={{ alignItems: "center", gap: 10 }}>
        <BrandLockup testID="home-brand-lockup" />
        <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
          {activeWorkspace()
            ? `${tr("solo.homeSubtitle")} (${activeWorkspace()!.rootUri})`
            : tr("solo.homeSubtitle")}
        </Text>
      </View>

      <BeatriceComposer variant="home" />

      <View
        style={{
          width: "100%",
          maxWidth: 780,
          alignItems: "flex-start",
          gap: 4,
        }}
      >
        <Each of={HOME_SUGGESTIONS} key={(item) => item.labelKey}>
          {(item, index) => (
            <Button
              testID={`home-suggestion-${index()}`}
              onPress={() => composerDraft.set(tr(item().promptKey))}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                height: 34,
                paddingHorizontal: 12,
                borderRadius: 17,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <Icon name={item().icon} size={15} color={tokens().textSecondary} />
              <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
                {tr(item().labelKey)}
              </Text>
            </Button>
          )}
        </Each>
      </View>
    </View>
  );
}
