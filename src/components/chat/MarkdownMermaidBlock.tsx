/**
 * MarkdownMermaidBlock — renders fenced ```mermaid blocks via pure-Rust `Mermaid.renderDataUri`
 * with deterministic auto-repair retry, streaming unterminated-fence placeholder guard,
 * diagram/source toggle, copy source with 1500ms Check swap, and MermaidLightbox zoom.
 *
 * Upstream source of truth:
 *   - client/apps/desktop/src/renderer/components/chat/MarkdownMermaidBlock.tsx
 *   - client/packages/maker-shared/src/mermaidAutofix.ts
 *
 * Intentional NSH deviation:
 *   Copy button copies raw Mermaid source text (NSH clipboard currently writes text/html, not PNG
 *   image blobs via offscreen canvas rasterization). Annotate button (which depends on PNG rasterization)
 *   is omitted accordingly.
 */
import { Clipboard, Image, Scroll, Text, View, computed, effect, signal } from "nsh";
import { Button } from "nsh/base";
import { Mermaid } from "beatrice-native";
import { tr } from "../../i18n";
import { reportSilentError } from "../../state/diagnosticsStore";
import { openMermaidLightbox } from "../../state/lightboxStore";
import { FONT, FONT_CODE, RADIUS, SPACE } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon } from "../Icon";
import { beatriceTooltip, showToast } from "../ui";
import { repairMermaidSource } from "./mermaidAutofixModel";

/** Upstream MarkdownMermaidBlock.tsx:228 copy-check reset duration. */
const COPY_RESET_MS = 1500;

export interface MarkdownMermaidBlockProps {
  raw: string;
  streaming?: boolean;
  unterminatedSource?: string | null;
}

interface MermaidRenderOutcome {
  uri: string | null;
  error: string | null;
  waitingClose: boolean;
}

function renderMermaidSafe(
  raw: string,
  streaming: boolean,
  unterminatedSource: string | null,
): MermaidRenderOutcome {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { uri: null, error: null, waitingClose: false };
  }
  if (streaming && unterminatedSource != null && trimmed === unterminatedSource.trim()) {
    return { uri: null, error: null, waitingClose: true };
  }
  try {
    return { uri: Mermaid.renderDataUri(trimmed), error: null, waitingClose: false };
  } catch (err) {
    const repaired = repairMermaidSource(trimmed);
    if (repaired !== trimmed) {
      try {
        return { uri: Mermaid.renderDataUri(repaired), error: null, waitingClose: false };
      } catch {
        // fall through to original error
      }
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { uri: null, error: msg, waitingClose: false };
  }
}

export function MarkdownMermaidBlock(props: MarkdownMermaidBlockProps) {
  const tokens = () => activeTheme().tokens;
  const showSource = signal(false);
  const copied = signal(false);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  effect(() => () => {
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
  });

  const outcome = computed(() =>
    renderMermaidSafe(props.raw, Boolean(props.streaming), props.unterminatedSource ?? null),
  );

  const showSourceView = () => showSource() || (outcome().uri === null && outcome().error !== null);

  const borderColor = () => themeColor("msg-code-block-border", tokens().borderDefault);
  const bgColor = () => themeColor("msg-code-block-bg", tokens().surfaceCard);
  const toolFg = () => themeColor("msg-tool-text", tokens().textSecondary);
  const hoverBg = () => themeColor("cmd-palette-item-hover", tokens().surfaceHover);
  const primaryFg = () => themeColor("msg-assistant-text", tokens().textPrimary);
  const errorFg = () => themeColor("msg-blockquote-text", tokens().textTertiary);

  async function handleCopySource(): Promise<void> {
    try {
      await Clipboard.writeText(props.raw);
      copied.set(true);
      if (copyTimer !== null) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copied.set(false);
        copyTimer = null;
      }, COPY_RESET_MS);
    } catch (err) {
      reportSilentError("components.chat.MarkdownMermaidBlock", err);
      showToast({ title: tr("chat.media.copyFailed"), tone: "error" });
    }
  }

  function openLightbox(): void {
    const uri = outcome().uri;
    if (!uri) return;
    openMermaidLightbox(uri, props.raw, tr("solo.mermaidTitle"));
  }

  const iconBtnStyle = () => ({
    width: SPACE["7"],
    height: SPACE["7"],
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: borderColor(),
    backgroundColor: bgColor(),
    alignItems: "center" as const,
    justifyContent: "center" as const,
  });

  return (
    <View
      testID="mermaid-diagram-card"
      style={{
        width: "100%",
        marginVertical: SPACE["3"],
        position: "relative",
      }}
    >
      <If
        when={showSourceView()}
        else={
          <If
            when={outcome().uri}
            else={
              <View
                testID="mermaid-placeholder-source"
                style={{
                  borderRadius: RADIUS.xl,
                  borderWidth: 1,
                  borderColor: borderColor(),
                  backgroundColor: bgColor(),
                  padding: SPACE["4"],
                  paddingTop: SPACE["10"],
                  opacity: 0.6,
                }}
              >
                <Scroll horizontal style={{ width: "100%" }}>
                  <Text
                    style={{
                      fontFamily: FONT_CODE,
                      fontSize: FONT.sm,
                      lineHeight: 21,
                      color: primaryFg(),
                    }}
                  >
                    {props.raw}
                  </Text>
                </Scroll>
              </View>
            }
          >
            {(uri) => (
              <Button
                testID="mermaid-diagram-surface"
                onPress={openLightbox}
                tooltip={beatriceTooltip(tr("chat.mermaid.clickToZoom"))}
                style={{
                  width: "100%",
                  borderRadius: RADIUS.xl,
                  borderWidth: 1,
                  borderColor: borderColor(),
                  backgroundColor: bgColor(),
                  padding: SPACE["4"],
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Image
                  src={uri()}
                  style={{ width: "100%", height: 220, objectFit: "contain" }}
                />
              </Button>
            )}
          </If>
        }
      >
        <View
          testID="mermaid-source-view"
          style={{
            borderRadius: RADIUS.xl,
            borderWidth: 1,
            borderColor: borderColor(),
            backgroundColor: bgColor(),
            padding: SPACE["4"],
            paddingTop: SPACE["10"],
          }}
        >
          <Scroll horizontal style={{ width: "100%" }}>
            <Text
              style={{
                fontFamily: FONT_CODE,
                fontSize: FONT.sm,
                lineHeight: 21,
                color: primaryFg(),
              }}
            >
              {props.raw}
            </Text>
          </Scroll>
        </View>
      </If>

      <If when={outcome().error !== null && outcome().uri === null}>
        <View
          testID="mermaid-render-error"
          style={{
            marginTop: SPACE["1"],
            paddingHorizontal: SPACE["3"],
            paddingVertical: SPACE["1"],
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: errorFg() }}>
            {tr("chat.mermaid.renderFailed")}
          </Text>
        </View>
      </If>

      {/* Top-right floating toolbar matching upstream right-2 top-2 flex gap-1 */}
      <View
        style={{
          position: "absolute",
          right: SPACE["2"],
          top: SPACE["2"],
          flexDirection: "row",
          gap: SPACE["1"],
        }}
      >
        <If when={outcome().uri !== null && !showSourceView()}>
          <Button
            testID="mermaid-open-lightbox-btn"
            onPress={openLightbox}
            tooltip={beatriceTooltip(tr("chat.mermaid.zoom"))}
            hoverStyle={{ backgroundColor: hoverBg() }}
            style={iconBtnStyle()}
          >
            <Icon name="expand" size={14} color={toolFg()} />
          </Button>
        </If>

        <If when={outcome().uri !== null}>
          <Button
            testID="mermaid-toggle-source-btn"
            onPress={() => showSource.set(!showSource())}
            tooltip={beatriceTooltip(
              showSourceView() ? tr("chat.mermaid.viewDiagram") : tr("chat.mermaid.viewSource"),
            )}
            hoverStyle={{ backgroundColor: hoverBg() }}
            style={iconBtnStyle()}
          >
            <Icon name={showSourceView() ? "eye" : "code-2"} size={14} color={toolFg()} />
          </Button>
        </If>

        <Button
          testID="mermaid-copy-source-btn"
          onPress={() => void handleCopySource()}
          tooltip={beatriceTooltip(
            copied() ? tr("chat.mermaid.copied") : tr("chat.mermaid.copy"),
          )}
          hoverStyle={{ backgroundColor: hoverBg() }}
          style={iconBtnStyle()}
        >
          <Icon name={copied() ? "check" : "copy"} size={14} color={copied() ? primaryFg() : toolFg()} />
        </Button>
      </View>
    </View>
  );
}
