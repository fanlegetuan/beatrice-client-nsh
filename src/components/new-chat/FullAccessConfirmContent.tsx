/**
 * FullAccessConfirmContent — Structured 3-row checklist inside the Full access upgrade dialog.
 *
 * Ported from upstream `components/new-chat/FullAccessConfirmContent.tsx`:
 *   - Bordered `RADIUS.xl` (`border-default`) container with 3 rows (`files` / `commands` / `network`)
 *     separated by `1px` `border-default` dividers (`px-3 py-2.5`, `gap-2.5`).
 *   - `16px` `text-secondary` icon (`FolderOpen`, `Terminal`, `Globe`), `13px/20px medium`
 *     `text-primary` title, `12px/18px` `text-secondary` description.
 *   - `12px` top-margined footnote in `text-tertiary` reminding that built-in high-risk actions
 *     still require confirmation.
 */
import { Text, View } from "nsh";
import { tr, trVars } from "../../i18n";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { hasPendingConfirm, requestConfirm } from "../ui";

const ITEMS: ReadonlyArray<{ key: "files" | "commands" | "network"; icon: IconName }> = [
  { key: "files", icon: "folder-open" },
  { key: "commands", icon: "terminal" },
  { key: "network", icon: "globe" },
];

/** Opens the shared Full access upgrade confirmation dialog (used by PermissionSelector & Shift+Tab). */
export async function confirmFullAccessUpgrade(): Promise<boolean> {
  if (hasPendingConfirm()) return false;
  return requestConfirm({
    testID: "full-access-confirm-dialog",
    icon: "triangle-alert",
    title: tr("newChat.chatInput.fullAccessConfirmation.title"),
    description: trVars("newChat.chatInput.fullAccessConfirmation.description", {
      appTitle: tr("app.title"),
    }),
    body: () => <FullAccessConfirmContent />,
    confirmLabel: tr("newChat.chatInput.fullAccessConfirmation.confirm"),
    cancelLabel: tr("newChat.chatInput.fullAccessConfirmation.cancel"),
    destructive: true,
  });
}

export function FullAccessConfirmContent() {
  const tokens = () => activeTheme().tokens;
  const borderColor = () => themeColor("border-default", tokens().borderDefault);

  return (
    <View testID="full-access-confirm-content">
      <View
        style={{
          borderRadius: RADIUS.xl,
          borderWidth: 1,
          borderColor: borderColor(),
          overflow: "hidden",
        }}
      >
        <Each of={ITEMS} key={(item) => item.key}>
          {(item, index) => (
            <View
              testID={`full-access-item-${item().key}`}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: SPACE["2.5"],
                paddingHorizontal: SPACE["3"],
                paddingVertical: SPACE["2.5"],
                borderTopWidth: index() > 0 ? 1 : 0,
                borderTopColor: borderColor(),
              }}
            >
              <View style={{ marginTop: 2, flexShrink: 0 }}>
                <Icon
                  name={item().icon}
                  size={16}
                  color={themeColor("text-secondary", tokens().textSecondary)}
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    fontSize: FONT["13"],
                    fontWeight: WEIGHT.medium,
                    lineHeight: LINE_HEIGHT.sm,
                    color: themeColor("text-primary", tokens().textPrimary),
                  }}
                >
                  {tr(`newChat.chatInput.fullAccessConfirmation.items.${item().key}.title`)}
                </Text>
                <Text
                  style={{
                    fontSize: FONT.xs,
                    lineHeight: 18,
                    color: themeColor("text-secondary", tokens().textSecondary),
                  }}
                >
                  {tr(`newChat.chatInput.fullAccessConfirmation.items.${item().key}.description`)}
                </Text>
              </View>
            </View>
          )}
        </Each>
      </View>

      <Text
        testID="full-access-confirm-note"
        style={{
          marginTop: SPACE["3"],
          fontSize: FONT.xs,
          lineHeight: 18,
          color: themeColor("text-tertiary", tokens().textTertiary),
        }}
      >
        {tr("newChat.chatInput.fullAccessConfirmation.note")}
      </Text>
    </View>
  );
}
