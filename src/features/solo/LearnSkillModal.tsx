import { Text, View } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { Icon } from "../../components/Icon";
import { showToast } from "../../components/ui";
import { tr } from "../../i18n";
import { connectionMode, credentials, refreshCurrentCredentials } from "../../state/appStore";
import { installSkillAction } from "../../state/m3Store";
import {
  closeLearnSkillModal,
  learnSkillBodyDraft,
  learnSkillModalOpen,
  learnSkillNameDraft,
} from "../../state/rightSidebarExtrasStore";
import { activeTheme } from "../../theme/themeStore";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";

/** Modal overlay for distilling the current Solo conversation into a reusable personal SKILL.md. */
export function LearnSkillModal() {
  const tokens = () => activeTheme().tokens;

  async function handleSave(): Promise<void> {
    const name = learnSkillNameDraft().trim();
    const body = learnSkillBodyDraft().trim();
    if (!name || !body) return;
    await installSkillAction(
      connectionMode(),
      credentials(),
      name,
      body,
      refreshCurrentCredentials,
    );
    closeLearnSkillModal();
    showToast({
      id: "learn-skill-installed",
      title: tr("toast.skillInstalled"),
      description: name,
      tone: "success",
    });
  }

  return (
    <Dialog
      testID="learn-skill-modal"
      open={learnSkillModalOpen()}
      role="dialog"
      animation="fade"
      accessibilityLabel={tr("learnSkill.title")}
      onOpenChange={({ open }) => {
        if (!open) closeLearnSkillModal();
      }}
      backdropStyle={{ backgroundColor: modalOverlayColor() }}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        pointerEvents: "box-none",
      }}
    >
        <View
          style={{
            width: 560,
            maxWidth: "94%",
            padding: 18,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: tokens().borderDefault,
            backgroundColor: tokens().surfaceElevated,
            gap: 12,
            pointerEvents: "auto",
            boxShadow: themeShadow("softPanel"),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Icon name="sparkles" size={16} color={tokens().accentBg} />
              <Text style={{ fontSize: 15, fontWeight: "700", color: tokens().textPrimary }}>
                {tr("learnSkill.title")}
              </Text>
            </View>
            <Button
              testID="learn-skill-close-btn"
              onPress={() => closeLearnSkillModal()}
              hoverStyle={{ backgroundColor: tokens().surfaceHover }}
              style={{
                width: 26,
                height: 26,
                borderRadius: 6,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="x" size={14} color={tokens().textSecondary} />
            </Button>
          </View>

          <Text style={{ fontSize: 13, color: tokens().textSecondary }}>
            {tr("learnSkill.desc")}
          </Text>

          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
              {tr("learnSkill.nameLabel")}
            </Text>
            <Input
              testID="learn-skill-name-input"
              value={learnSkillNameDraft()}
              placeholder="session-workflow-skill"
              onChange={({ value }) => learnSkillNameDraft.set(value)}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 7,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().chatInputBorder,
                backgroundColor: tokens().chatInputBg,
                fontSize: 13,
                color: tokens().textPrimary,
                placeholderColor: tokens().textTertiary,
                caretColor: tokens().accentBg,
              }}
            />
          </View>

          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
              SKILL.md
            </Text>
            <Input
              testID="learn-skill-body-input"
              multiline
              value={learnSkillBodyDraft()}
              onChange={({ value }) => learnSkillBodyDraft.set(value)}
              style={{
                minHeight: 180,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().chatInputBorder,
                backgroundColor: tokens().chatInputBg,
                fontSize: 13,
                color: tokens().textPrimary,
                caretColor: tokens().accentBg,
              }}
            />
          </View>

          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button
              testID="learn-skill-cancel-btn"
              onPress={() => closeLearnSkillModal()}
              style={{
                height: 32,
                paddingHorizontal: 14,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().borderSubtle,
                backgroundColor: tokens().surfaceCard,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 13, color: tokens().textPrimary }}>{tr("dialog.cancel")}</Text>
            </Button>
            <Button
              testID="learn-skill-save-btn"
              onPress={() => {
                void handleSave();
              }}
              style={{
                height: 32,
                paddingHorizontal: 14,
                borderRadius: 8,
                backgroundColor: tokens().accentBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
                {tr("plugins.installSkill")}
              </Text>
            </Button>
          </View>
        </View>
    </Dialog>
  );
}
