import { Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import { BrandLockup } from "../../components/BrandLockup";
import { tr } from "../../i18n";
import {
  authBusy,
  authError,
  enterDemoMode,
  loginCpUrl,
  loginPassword,
  loginUsername,
  signInReal,
  signedOutMessage,
  signedOutReason,
} from "../../state/appStore";
import { activeTheme, wallpaperMode, withBackdropAlpha } from "../../theme/themeStore";
import { themeShadow } from "../../theme/elevation";

/** Beatrice Control Plane login screen with explicit local interactive demo entry. */
export function LoginView() {
  const tokens = () => activeTheme().tokens;

  return (
    <View
      testID="login-view"
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <View
        style={{
          width: 440,
          maxWidth: "100%",
          padding: 28,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: tokens().borderDefault,
          backgroundColor: withBackdropAlpha(tokens().surfaceElevated, wallpaperMode(), "eb"),
          boxShadow: themeShadow("softPanel"),
          gap: 16,
        }}
      >
        <View style={{ alignItems: "center", gap: 10 }}>
          <BrandLockup size="sm" />
          <Text style={{ fontSize: 13, color: tokens().textSecondary, textAlign: "center" }}>
            {tr("login.subtitle")}
          </Text>
        </View>

        <If when={signedOutMessage(signedOutReason())}>
          {(msg) => (
            <View
              testID="login-signed-out-banner"
              style={{
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().warning,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().warning }}>{msg()}</Text>
            </View>
          )}
        </If>

        <If when={authError()}>
          {(err) => (
            <View
              testID="login-error-banner"
              style={{
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: tokens().destructive,
                backgroundColor: tokens().surfaceCard,
              }}
            >
              <Text style={{ fontSize: 12, color: tokens().destructive }}>{err()}</Text>
            </View>
          )}
        </If>

        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: "600", color: tokens().textSecondary }}>
            {tr("login.cpUrl")}
          </Text>
          <Input
            testID="login-cp-url"
            value={loginCpUrl()}
            placeholder={tr("login.cpPlaceholder")}
            onChange={({ value }) => loginCpUrl.set(value)}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 8,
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
            {tr("login.username")}
          </Text>
          <Input
            testID="login-username"
            value={loginUsername()}
            placeholder={tr("login.usernamePlaceholder")}
            onChange={({ value }) => loginUsername.set(value)}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 8,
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
            {tr("login.password")}
          </Text>
          <Input
            testID="login-password"
            value={loginPassword()}
            masked
            placeholder={tr("login.passwordPlaceholder")}
            onChange={({ value }) => loginPassword.set(value)}
            onSubmit={() => {
              void signInReal();
            }}
            style={{
              paddingHorizontal: 10,
              paddingVertical: 8,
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

        <View style={{ gap: 10, marginTop: 4 }}>
          <Button
            testID="login-submit-btn"
            disabled={authBusy()}
            onPress={() => {
              void signInReal();
            }}
            style={{
              height: 40,
              borderRadius: 8,
              backgroundColor: tokens().accentBg,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: tokens().accentFg }}>
              {authBusy() ? tr("login.submitting") : tr("login.submit")}
            </Text>
          </Button>

          <Button
            testID="login-demo-btn"
            onPress={() => enterDemoMode()}
            style={{
              height: 36,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: tokens().borderDefault,
              backgroundColor: tokens().surfaceCard,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 12, color: tokens().textSecondary }}>
              {tr("login.demo")}
            </Text>
          </Button>
        </View>
      </View>
    </View>
  );
}
