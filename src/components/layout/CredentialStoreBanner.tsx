/**
 * CredentialStoreBanner — global persistent credential storage fault alert bar (#1687).
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/components/layout/CredentialStoreBanner.tsx`
 *
 * Behavior contract:
 *   - Driven by `credentialStoreUnavailable` signal; auto-hides and resets process-level dismiss
 *     memory once credential storage recovers (`false`).
 *   - Dismiss (X) persists in module-level memory across route transitions/remounts within the
 *     process, and clears when availability recovers.
 *   - Recovery dialog lists platform-aware numbered steps (macOS prepends Keychain Access step;
 *     all platforms end with Restart -> Relogin), interpolating `tr("app.title")`.
 */
import { effect, platform, signal, Text, View } from "nsh";
import { Button, Dialog } from "nsh/base";
import { tr, trVars } from "../../i18n";
import { credentialStoreUnavailable } from "../../state/appStore";
import { modalOverlayColor, themeShadow } from "../../theme/elevation";
import { FONT, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip } from "../ui";
import {
  __resetCredentialStoreBannerDismissForTest,
  closeCredentialStoreHelpDialog,
  credentialStoreDismissedInProcess,
  credentialStoreHelpOpen,
  resolveCredentialStoreStepKeys,
  shouldShowCredentialStoreBanner,
} from "./shellBannersModel";

export { __resetCredentialStoreBannerDismissForTest };

export function CredentialStoreBanner() {
  const tokens = () => activeTheme().tokens;
  const helpHovered = signal(false);
  const dismissHovered = signal(false);

  // Upstream CredentialStoreBanner.tsx:48-50: clear in-process dismiss & dialog memory on recovery
  // so any subsequent credential store failure always re-surfaces cleanly without auto-popping modal.
  effect(() => {
    if (!credentialStoreUnavailable()) {
      credentialStoreDismissedInProcess.set(false);
      credentialStoreHelpOpen.set(false);
    }
  });

  const visible = () =>
    shouldShowCredentialStoreBanner(
      credentialStoreUnavailable(),
      credentialStoreDismissedInProcess(),
    );

  const isMac = () => platform.os === "macos";
  const appTitle = () => tr("app.title");

  const steps = () =>
    resolveCredentialStoreStepKeys(isMac()).map((key) =>
      key === "credentialStore.dialog.stepRelogin"
        ? tr(key)
        : trVars(key, { appTitle: appTitle() }),
    );

  return (
    <If when={visible()}>
      <View
        testID="credential-store-banner"
        accessibilityLabel={tr("credentialStore.banner.message")}
        style={{
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          backgroundColor: themeColor("warning-bg-soft", tokens().surfaceCard),
          paddingHorizontal: SPACE["4"],
          paddingVertical: SPACE["2"],
        }}
      >
        <Icon
          name="triangle-alert"
          size={16}
          strokeWidth={2}
          color={themeColor("warning-fg", tokens().warning)}
        />

        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: FONT.xs,
            color: themeColor("text-primary", tokens().textPrimary),
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {tr("credentialStore.banner.message")}
        </Text>

        <View
          onMouseEnter={() => helpHovered.set(true)}
          onMouseLeave={() => helpHovered.set(false)}
          style={{ flexShrink: 0 }}
        >
          <Button
            testID="credential-store-help-btn"
            onPress={() => credentialStoreHelpOpen.set(true)}
            style={{
              flexShrink: 0,
              borderRadius: RADIUS.full,
              paddingHorizontal: SPACE["1"],
              paddingVertical: 1,
            }}
          >
            <Text
              style={{
                fontSize: FONT.xs,
                textDecorationLine: "underline",
                color: helpHovered()
                  ? themeColor("text-primary", tokens().textPrimary)
                  : themeColor("text-secondary", tokens().textSecondary),
              }}
            >
              {tr("credentialStore.banner.viewHelp")}
            </Text>
          </Button>
        </View>

        <View
          onMouseEnter={() => dismissHovered.set(true)}
          onMouseLeave={() => dismissHovered.set(false)}
          style={{ flexShrink: 0 }}
        >
          <Button
            testID="credential-store-dismiss-btn"
            accessibilityLabel={tr("credentialStore.banner.dismiss")}
            tooltip={beatriceTooltip(tr("credentialStore.banner.dismiss"), undefined, "bottom")}
            onPress={() => {
              credentialStoreHelpOpen.set(false);
              credentialStoreDismissedInProcess.set(true);
            }}
            style={{
              width: 20,
              height: 20,
              flexShrink: 0,
              borderRadius: RADIUS.full,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon
              name="x"
              size={14}
              strokeWidth={2}
              color={
                dismissHovered()
                  ? themeColor("text-primary", tokens().textPrimary)
                  : themeColor("text-secondary", tokens().textSecondary)
              }
            />
          </Button>
        </View>

        <If when={credentialStoreHelpOpen()}>
          <Dialog
            testID="credential-store-help-dialog"
            open={credentialStoreHelpOpen()}
            role="alertdialog"
            animation="fade"
            accessibilityLabel={tr("credentialStore.dialog.title")}
            accessibilityDescription={trVars("credentialStore.dialog.intro", {
              appTitle: appTitle(),
            })}
            onOpenChange={({ open }) => {
              if (!open) closeCredentialStoreHelpDialog();
            }}
            backdropStyle={{
              backgroundColor: modalOverlayColor(),
            }}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              padding: SPACE["5"],
              pointerEvents: "box-none",
            }}
          >
            <View
              testID="credential-store-help-card"
              style={{
                width: 400,
                maxWidth: "90%",
                padding: SPACE["5"],
                borderRadius: RADIUS.xl,
                borderWidth: 1,
                borderColor: themeColor("border-default", tokens().borderDefault),
                backgroundColor: themeColor("confirm-bg", tokens().surfaceElevated),
                gap: SPACE["3"],
                pointerEvents: "auto",
                boxShadow: themeShadow("softPanel"),
              }}
            >
              <View style={{ gap: SPACE["2"] }}>
                <Text
                  style={{
                    fontSize: FONT.lg,
                    fontWeight: "500",
                    color: themeColor("confirm-title", tokens().textPrimary),
                  }}
                >
                  {tr("credentialStore.dialog.title")}
                </Text>
                <Text
                  style={{
                    fontSize: FONT.base,
                    lineHeight: 22,
                    color: themeColor("confirm-desc", tokens().textSecondary),
                  }}
                >
                  {trVars("credentialStore.dialog.intro", { appTitle: appTitle() })}
                </Text>
              </View>

              <View
                testID="credential-store-help-steps"
                style={{
                  gap: SPACE["1.5"],
                  paddingLeft: SPACE["1"],
                }}
              >
                <Each of={steps().map((text, index) => ({ id: String(index), index, text }))} key={(item) => item.id}>
                  {(item) => (
                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"] }}>
                      <Text
                        style={{
                          fontSize: FONT.sm,
                          lineHeight: 20,
                          color: themeColor("text-secondary-mid", tokens().textSecondary),
                          flexShrink: 0,
                        }}
                      >
                        {`${item().index + 1}.`}
                      </Text>
                      <Text
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: FONT.sm,
                          lineHeight: 20,
                          color: themeColor("text-secondary-mid", tokens().textSecondary),
                        }}
                      >
                        {item().text}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>

              <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingTop: SPACE["1"] }}>
                <Button
                  testID="credential-store-help-confirm"
                  onPress={closeCredentialStoreHelpDialog}
                  hoverStyle={{
                    backgroundColor: themeColor("confirm-btn-primary-hover", tokens().accentBg),
                  }}
                  style={{
                    height: 32,
                    paddingHorizontal: SPACE["3.5"],
                    borderRadius: RADIUS.lg,
                    backgroundColor: themeColor("confirm-btn-primary-bg", tokens().accentBg),
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text
                    style={{
                      fontSize: FONT.xs,
                      fontWeight: "600",
                      color: themeColor("confirm-btn-primary-text", tokens().accentFg),
                    }}
                  >
                    {tr("credentialStore.dialog.confirm")}
                  </Text>
                </Button>
              </View>
            </View>
          </Dialog>
        </If>
      </View>
    </If>
  );
}
