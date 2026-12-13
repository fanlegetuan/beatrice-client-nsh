/**
 * ImageDiffPreview — side-by-side or single-side raster image diff preview for the Review tab.
 *
 * Upstream source of truth:
 *   - `client/apps/desktop/src/renderer/features/right-sidebar/plugins/review/DiffViewer/ImageDiffPreview.tsx`
 */
import { createMotion, effect, Image, reduceMotion, signal, Text, View } from "nsh";
import { Button } from "nsh/base";
import { Icon } from "../../../components/Icon";
import { tr, trVars } from "../../../i18n";
import { openImageLightbox } from "../../../state/lightboxStore";
import { FONT, MOTION, RADIUS, SPACE } from "../../../theme/scale";
import { activeTheme, themeColor } from "../../../theme/themeStore";
import {
  formatPreviewBytes,
  type ReviewFileDiff,
  type ReviewImagePreviewData,
  type ReviewImagePreviewSide,
} from "./reviewDiffModel";

type ImagePreviewState =
  | { status: "loading" }
  | { status: "loaded"; data: ReviewImagePreviewData }
  | { status: "error"; message: string };

function sideMessage(side: ReviewImagePreviewSide, maxBytes: number): string {
  if (side.tooLarge) {
    return trVars("rightSidebar.review.imagePreview.tooLarge", {
      size: formatPreviewBytes(side.size) ?? "",
      maxSize: formatPreviewBytes(maxBytes) ?? "",
    });
  }
  if (!side.present) {
    return side.error ?? tr("rightSidebar.review.imagePreview.missing");
  }
  return side.error ?? tr("rightSidebar.review.imagePreview.loadFailed");
}

function ImageSidePanel(props: {
  sideKey: "old" | "new";
  label: string;
  side: ReviewImagePreviewSide;
  maxBytes: number;
  path: string;
  muted?: boolean;
  singleColumn?: boolean;
}) {
  const tokens = () => activeTheme().tokens;
  const sizeText = () => formatPreviewBytes(props.side.size);

  return (
    <View
      testID={`review-image-side-${props.sideKey}`}
      style={{
        ...(props.singleColumn ? { width: "100%" } : { flex: 1 }),
        minWidth: 0,
        overflow: "hidden",
        borderRadius: RADIUS.lg,
        borderWidth: 1,
        borderColor: themeColor("border-default", tokens().borderDefault),
        backgroundColor: themeColor("surface", tokens().surfaceCard),
        opacity: props.muted ? 0.85 : 1,
      }}
    >
      <View
        style={{
          height: 32,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SPACE["2"],
          borderBottomWidth: 1,
          borderColor: themeColor("border-default", tokens().borderDefault),
          paddingHorizontal: SPACE["3"],
        }}
      >
        <Text
          style={{
            fontSize: FONT["11"],
            fontWeight: "500",
            color: themeColor("text-primary", tokens().textPrimary),
          }}
        >
          {props.label}
        </Text>
        <If when={Boolean(sizeText())}>
          <Text
            style={{
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {sizeText() ?? ""}
          </Text>
        </If>
      </View>

      <If
        when={Boolean(props.side.dataUrl)}
        else={
          <View
            testID={`review-image-side-empty-${props.sideKey}`}
            style={{
              minHeight: 180,
              alignItems: "center",
              justifyContent: "center",
              gap: SPACE["2"],
              paddingHorizontal: SPACE["4"],
              paddingVertical: SPACE["6"],
            }}
          >
            <Icon
              name="triangle-alert"
              size={18}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
            <Text
              style={{
                fontSize: FONT.xs,
                color: themeColor("text-tertiary", tokens().textTertiary),
                textAlign: "center",
              }}
            >
              {sideMessage(props.side, props.maxBytes)}
            </Text>
          </View>
        }
      >
        <Button
          testID={`review-image-open-${props.sideKey}`}
          accessibilityLabel={trVars("rightSidebar.review.imagePreview.alt", {
            label: props.label,
            path: props.path,
          })}
          onPress={() => {
            if (props.side.dataUrl) {
              openImageLightbox(props.side.dataUrl, `${props.label} · ${props.path}`);
            }
          }}
          style={{
            minHeight: 180,
            width: "100%",
            alignItems: "center",
            justifyContent: "center",
            padding: SPACE["3"],
            backgroundColor: themeColor("surface-chip", tokens().surfaceElevated),
          }}
        >
          <Image
            src={props.side.dataUrl ?? ""}
            style={{
              width: "100%",
              maxHeight: 420,
              objectFit: "contain",
            }}
          />
        </Button>
      </If>
    </View>
  );
}

export interface ImageDiffPreviewProps {
  diff: ReviewFileDiff;
  loadImagePreview: (diff: ReviewFileDiff) => Promise<ReviewImagePreviewData>;
}

export function ImageDiffPreview(props: ImageDiffPreviewProps) {
  const tokens = () => activeTheme().tokens;
  const state = signal<ImagePreviewState>({ status: "loading" });
  const spinMotion = createMotion();

  effect(() => {
    if (state().status === "loading" && !reduceMotion()) {
      void spinMotion.play("spin", { duration: MOTION.spinnerCycle, iterations: "infinite" });
      return () => spinMotion.stop();
    }
    spinMotion.stop();
    return undefined;
  });

  let loadedDiffId: string | null = null;

  effect(() => {
    const diff = props.diff;
    const loader = props.loadImagePreview;
    let cancelled = false;
    // Upstream ImageDiffPreview.tsx:130-132: preserve loaded preview across same-file refreshes.
    if (loadedDiffId !== diff.id) {
      state.set({ status: "loading" });
    }
    loader(diff).then(
      (data) => {
        if (cancelled) return;
        loadedDiffId = data.diffId;
        state.set({ status: "loaded", data });
      },
      (err: unknown) => {
        if (!cancelled) {
          loadedDiffId = null;
          state.set({
            status: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  });

  const panels = () => {
    const cur = state();
    if (cur.status !== "loaded") return [];
    const list: Array<{
      key: "old" | "new";
      label: string;
      side: ReviewImagePreviewSide;
      path: string;
      muted: boolean;
    }> = [];
    if (cur.data.old) {
      list.push({
        key: "old",
        label: tr("rightSidebar.review.imagePreview.old"),
        side: cur.data.old,
        path: props.diff.oldPath ?? props.diff.path,
        muted: props.diff.status === "deleted",
      });
    }
    if (cur.data.new) {
      list.push({
        key: "new",
        label: tr("rightSidebar.review.imagePreview.new"),
        side: cur.data.new,
        path: props.diff.path,
        muted: false,
      });
    }
    return list;
  };

  return (
    <View testID="review-image-diff-preview" style={{ minWidth: 0 }}>
      <If when={state().status === "loading"}>
        <View
          testID="review-image-diff-loading"
          style={{
            minHeight: 160,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: SPACE["2"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
          }}
        >
          <View style={{ ...spinMotion.style }}>
            <Icon
              name="loader-circle"
              size={16}
              color={themeColor("text-tertiary", tokens().textTertiary)}
            />
          </View>
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("rightSidebar.review.imagePreview.loading")}
          </Text>
        </View>
      </If>

      <If when={state().status === "error"}>
        <View
          testID="review-image-diff-error"
          style={{
            minHeight: 160,
            alignItems: "center",
            justifyContent: "center",
            gap: SPACE["2"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
            paddingHorizontal: SPACE["4"],
            paddingVertical: SPACE["6"],
          }}
        >
          <Icon
            name="image"
            size={18}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("rightSidebar.review.imagePreview.loadFailed")}
          </Text>
          <Text
            style={{
              fontSize: FONT["11"],
              color: themeColor("text-tertiary", tokens().textTertiary),
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {(() => {
              const cur = state();
              return cur.status === "error" ? cur.message : "";
            })()}
          </Text>
        </View>
      </If>

      <If when={state().status === "loaded" && panels().length === 0}>
        <View
          testID="review-image-diff-missing"
          style={{
            minHeight: 160,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: SPACE["2"],
            borderRadius: RADIUS.lg,
            borderWidth: 1,
            borderColor: themeColor("border-default", tokens().borderDefault),
            backgroundColor: themeColor("surface", tokens().surfaceCard),
          }}
        >
          <Icon
            name="image"
            size={18}
            color={themeColor("text-tertiary", tokens().textTertiary)}
          />
          <Text style={{ fontSize: FONT.xs, color: themeColor("text-tertiary", tokens().textTertiary) }}>
            {tr("rightSidebar.review.imagePreview.missing")}
          </Text>
        </View>
      </If>

      <If when={state().status === "loaded" && panels().length > 0}>
        <View
          style={{
            flexDirection: panels().length > 1 ? "row" : "column",
            gap: SPACE["3"],
            minWidth: 0,
          }}
        >
          <Each of={panels()} key={(p) => p.key}>
            {(panel) => (
              <ImageSidePanel
                sideKey={panel().key}
                label={panel().label}
                side={panel().side}
                maxBytes={(() => {
                  const cur = state();
                  return cur.status === "loaded" ? cur.data.maxBytes : 4 * 1024 * 1024;
                })()}
                path={panel().path}
                muted={panel().muted}
                singleColumn={panels().length === 1}
              />
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
