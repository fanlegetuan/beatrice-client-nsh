import { Image, Video, View } from "nsh";
import { activeTheme, activeWallpaper, wallpaperMode } from "../theme/themeStore";

/** Full-window Beatrice wallpaper layer supporting off, static .webp, and animated .mp4 modes. */
export function WallpaperBackdrop() {
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: activeTheme().tokens.surface,
      }}
    >
      <If when={wallpaperMode() === "static"}>
        <Image
          testID="wallpaper-static-image"
          src={activeWallpaper().staticAsset}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </If>
      <If when={wallpaperMode() === "video"}>
        <Video
          testID="wallpaper-video-player"
          src={activeWallpaper().videoSrc}
          muted
          repeat
          controls={false}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </If>
      <If when={wallpaperMode() !== "off"}>
        <View
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: activeTheme().type === "dark" ? "#0c0a0988" : "#fffcf970",
          }}
        />
      </If>
    </View>
  );
}
