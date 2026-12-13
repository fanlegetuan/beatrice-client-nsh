/**
 * ShellBanners — global banners mounted immediately below ContentHeader and outside FadeSwitcher
 * so top chrome (ChromeActions / WindowControls) stays flush at y=0 and banners do not animate on
 * route switches (upstream `MainLayout.tsx:1571-1572`).
 */
import { View } from "nsh";
import { AwbOfflineBanner } from "./AwbOfflineBanner";
import { CredentialStoreBanner } from "./CredentialStoreBanner";

export function ShellBanners() {
  return (
    <View testID="shell-banners" style={{ flexShrink: 0 }}>
      <CredentialStoreBanner />
      <AwbOfflineBanner />
    </View>
  );
}
