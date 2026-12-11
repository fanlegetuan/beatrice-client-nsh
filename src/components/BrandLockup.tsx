import { Image, View } from "nsh";

import accountAvatar from "../../assets/brand/cindy-avatar-account.png";
import beatriceAvatar from "../../assets/brand/avatar-beatrice.webp";
import claudeAvatar from "../../assets/brand/avatar-claude.webp";
import codexAvatar from "../../assets/brand/avatar-codex.webp";
import headImageDark from "../../assets/brand/head-image-dark.png";
import headImageLight from "../../assets/brand/head-image-light.png";
import kurisuAvatar from "../../assets/brand/avatar-kurisu.webp";
import logoDark from "../../assets/brand/logo-dark.png";
import logoLight from "../../assets/brand/logo-light.png";
import { activeTheme } from "../theme/themeStore";

export const BRAND_ASSETS = {
  accountAvatar,
  beatriceAvatar,
  claudeAvatar,
  codexAvatar,
  headDark: headImageDark,
  headLight: headImageLight,
  kurisuAvatar,
  logoDark,
  logoLight,
};

/** Beatrice horizontal brand lockup (circular head mark + wordmark), mirroring ThemeBrandLockup. */
export function BrandLockup(props: { size?: "default" | "sm"; testID?: string }) {
  const dark = () => activeTheme().type === "dark";
  const iconSize = () => (props.size === "sm" ? 36 : 50);
  const logoWidth = () => (props.size === "sm" ? 126 : 168);
  const logoHeight = () => (props.size === "sm" ? 30 : 40);

  return (
    <View
      testID={props.testID}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: props.size === "sm" ? 8 : 10,
      }}
    >
      <View
        style={{
          width: iconSize(),
          height: iconSize(),
          flexShrink: 0,
          borderRadius: iconSize() / 2,
          overflow: "hidden",
          borderWidth: 1,
          borderColor: activeTheme().tokens.borderSubtle,
        }}
      >
        <Image
          src={dark() ? headImageDark : headImageLight}
          style={{ width: iconSize(), height: iconSize(), objectFit: "cover" }}
        />
      </View>
      <View
        style={{
          width: logoWidth(),
          height: logoHeight(),
          flexShrink: 0,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Image
          src={dark() ? logoDark : logoLight}
          style={{
            width: logoWidth(),
            height: logoHeight(),
            objectFit: "contain",
          }}
        />
      </View>
    </View>
  );
}
