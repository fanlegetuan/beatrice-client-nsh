/**
 * Monochrome SVG brand marks for Agent harnesses and Model Providers.
 *
 * Exact SVG geometry copied from upstream read-only reference:
 *   - `components/icons/ClaudeMark.tsx` (Claude Code pixel face)
 *   - `components/icons/CodexMark.tsx` (Codex CLI flower + `>_` prompt)
 *   - `components/icons/AnthropicMark.tsx` (Anthropic "AA" wordmark)
 *   - `components/icons/OpenAIMark.tsx` (OpenAI hex-knot)
 *   - `components/icons/XDIncMark.tsx` (XD Inc glyph)
 *   - `components/new-chat/ModelSelector.tsx:244-346` (`ProviderMark`, `ModelIconMark`)
 */
import { Image, Text, View } from "nsh";
import { FONT, RADIUS, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import type { ProviderCatalogView, UnifiedEngine } from "./unifiedModelSelectionModel";

const CLAUDE_PATH =
  "M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0v-3.1h3V5h17.998zM6 10.949h1.488V8.102H6zm10.51 0H18V8.102h-1.49z";

const CODEX_FLOWER_OUTLINE =
  "M9.064 3.344a4.6 4.6 0 0 1 2.285-.312q1.5.173 2.673 1.275.016.015.037.021a.1.1 0 0 0 .043 0 4.55 4.55 0 0 1 3.046.275l.047.022.116.057a4.58 4.58 0 0 1 2.188 2.399q.313.765.315 1.595a4.2 4.2 0 0 1-.134 1.223.12.12 0 0 0 .03.115q.89.91 1.183 2.17.433 2.138-.887 3.854l-.136.166a4.55 4.55 0 0 1-2.201 1.388.12.12 0 0 0-.081.076c-.191.551-.383 1.023-.74 1.494-.9 1.187-2.222 1.846-3.711 1.838q-1.78-.009-3.157-1.302a.11.11 0 0 0-.105-.024c-.388.125-.78.143-1.204.138a4.44 4.44 0 0 1-1.945-.466 4.54 4.54 0 0 1-1.61-1.335c-.152-.202-.303-.392-.414-.617a6 6 0 0 1-.37-.961 4.6 4.6 0 0 1-.014-2.298.1.1 0 0 0 .006-.056.1.1 0 0 0-.027-.048 4.5 4.5 0 0 1-1.034-1.651 3.9 3.9 0 0 1-.251-1.192 5.2 5.2 0 0 1 .141-1.6Q3.659 7.92 5.086 6.97q.318-.212.601-.33a6 6 0 0 1 .646-.227.1.1 0 0 0 .065-.066 4.5 4.5 0 0 1 .829-1.615 4.54 4.54 0 0 1 1.837-1.388";

const CODEX_PROMPT_GLYPHS =
  "M12.546 13.909a.637.637 0 0 0 0 1.272h3.636a.637.637 0 1 0 0-1.272zM8.462 9.23a.637.637 0 0 0-1.106.631l1.272 2.224-1.266 2.136a.636.636 0 1 0 1.095.649l1.454-2.455a.64.64 0 0 0 .005-.64z";

const ANTHROPIC_PATH =
  "M13.827 3.52h3.603L24 20h-3.603l-6.57-16.48zm-7.258 0h3.767L16.906 20h-3.674l-1.343-3.461H5.017l-1.344 3.461H0L6.57 3.52zm4.132 9.876L8.453 7.247 6.205 13.396z";

const OPENAI_PATH =
  "M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.142-.08 4.778-2.758a.795.795 0 0 0 .393-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.495 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.787a4.49 4.49 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.674zm2.01-3.026l-.142-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.607 1.5-2.602-1.5z";

const XD_PATHS = [
  "M397.1,150.3c-7.1-5.5-15.4-9.2-24.3-10.8c-28.2-5.2-45.3,2.2-59.5,10.8c-12.8,7.8-21,18.9-25.7,27.2v0.1c-1,1.9-0.3,4.2,1.5,5.2c0.6,0.3,1.3,0.5,1.9,0.5h0.2c26.5-3,53.1,4.7,73.9,21.4c0.6,0.5,1.2,1,1.8,1.4l1,0.8c10,8,20.2,10.6,28.6,7.6c8-2.9,13.9-10.8,16-21.6C415.9,176.3,410.3,160.7,397.1,150.3z",
  "M302.9,197.1c-26.5,0.6-55.1-9-76.6-34.6c-1.9-2.2-3.5-4.3-4.9-6.3c-2.6-3-7.1-3.3-10.1-0.7c-0.8,0.7-1.5,1.6-1.9,2.7l0,0c-0.8,2.3-1.7,4.8-2.7,7.7c-4.4,14.6-7.1,37.6,1.2,60s20.9,41.1,49.4,56.2c31.1,16.5,69.7,10.2,87.3-24.2C359.9,228,344.2,196.1,302.9,197.1z",
  "M196.6,237.2c-0.3-0.7-0.6-1.6-0.9-2.4c-9.4-24.4-10.1-51.3-2-76.2c0.1-0.5,0.2-1,0.2-1.5c-0.1-2.3-2.1-4-4.4-3.9c0,0,0,0,0,0c-0.4,0-0.8,0.1-1.2,0.3c-7.7,2.8-14.9,7-21.1,12.3c-9.1,7.9-18.3,17.4-24.1,33.6c-2.3,6.6-3.9,13.3-4.7,20.2c-1.2,8.6-0.3,17.4,2.7,25.5c5.5,14.7,17.7,24.1,33.6,25.9c9.6,1.1,17.5-1.4,21.8-6.9c1-1.3,1.9-2.9,2.4-4.5l0,0c2-5.6,1.4-13-1.7-21.3C196.9,238,196.8,237.6,196.6,237.2z",
] as const;

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function resolveColor(color?: string): string {
  return color ?? themeColor("model-trigger-text", activeTheme().tokens.textPrimary);
}

/** Claude Code pixel-face monochrome SVG mark (upstream `ClaudeMark.tsx`). */
export function ClaudeMark(props: { size?: number; color?: string }) {
  const size = () => props.size ?? 14;
  const src = () => {
    const fill = resolveColor(props.color);
    return svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="${fill}" fill-rule="evenodd" clip-rule="evenodd" d="${CLAUDE_PATH}"/></svg>`,
    );
  };
  return <Image src={src()} style={{ width: size(), height: size(), flexShrink: 0, objectFit: "contain" }} />;
}

/** OpenAI Codex flower + `>_` monochrome SVG mark (upstream `CodexMark.tsx`). */
export function CodexMark(props: { size?: number; color?: string }) {
  const size = () => props.size ?? 14;
  const src = () => {
    const stroke = resolveColor(props.color);
    const sw = size() <= 14 ? 2 : 1.6;
    return svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g transform="translate(12 12) scale(1.1) translate(-12 -12)"><path fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" d="${CODEX_FLOWER_OUTLINE}z"/><path fill="${stroke}" stroke="${stroke}" stroke-width="0.5" stroke-linejoin="round" d="${CODEX_PROMPT_GLYPHS}"/></g></svg>`,
    );
  };
  return <Image src={src()} style={{ width: size(), height: size(), flexShrink: 0, objectFit: "contain" }} />;
}

/** Anthropic "AA" wordmark monochrome SVG (upstream `AnthropicMark.tsx`). */
export function AnthropicMark(props: { size?: number; color?: string }) {
  const size = () => props.size ?? 13;
  const src = () => {
    const fill = resolveColor(props.color);
    return svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="${fill}" d="${ANTHROPIC_PATH}"/></svg>`,
    );
  };
  return <Image src={src()} style={{ width: size(), height: size(), flexShrink: 0, objectFit: "contain" }} />;
}

/** OpenAI hex-knot monochrome SVG (upstream `OpenAIMark.tsx`). */
export function OpenAIMark(props: { size?: number; color?: string }) {
  const size = () => props.size ?? 13;
  const src = () => {
    const fill = resolveColor(props.color);
    return svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="${fill}" d="${OPENAI_PATH}"/></svg>`,
    );
  };
  return <Image src={src()} style={{ width: size(), height: size(), flexShrink: 0, objectFit: "contain" }} />;
}

/** XD Inc monochrome SVG mark (upstream `XDIncMark.tsx`). */
export function XDIncMark(props: { width?: number; height?: number; color?: string }) {
  const width = () => props.width ?? 15;
  const height = () => props.height ?? 9;
  const src = () => {
    const fill = resolveColor(props.color);
    const paths = XD_PATHS.map((d) => `<path d="${d}" fill="${fill}"/>`).join("");
    return svgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="136 137 282 158" preserveAspectRatio="xMidYMid meet">${paths}</svg>`,
    );
  };
  return <Image src={src()} style={{ width: width(), height: height(), flexShrink: 0, objectFit: "contain" }} />;
}

/** Agent harness brand glyph (`cc` -> ClaudeMark, `codex` -> CodexMark). */
export function AgentBrandMark(props: { engine: UnifiedEngine; size?: number; color?: string }) {
  return (
    <If when={props.engine === "codex"} else={<ClaudeMark size={props.size} color={props.color} />}>
      <CodexMark size={props.size} color={props.color} />
    </If>
  );
}

function providerMonogram(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
}

/** Provider logo or boxed monogram (upstream `ModelSelector.tsx:244-294`). */
export function ProviderMark(props: {
  providerId: string;
  name?: string;
  logoKind?: ProviderCatalogView["logoKind"];
  color?: string;
  dense?: boolean;
}) {
  const kind = () => {
    if (props.logoKind) return props.logoKind;
    if (props.providerId === "anthropic") return "anthropic";
    if (props.providerId === "openai") return "openai";
    if (props.providerId === "xd") return "xd";
    return null;
  };
  const markSize = () => (props.dense ? 12.3 : 13);
  const resolvedColor = () => resolveColor(props.color);
  const boxSize = () => (props.dense ? 14 : 15);

  return (
    <If
      when={kind() === "anthropic"}
      else={
        <If
          when={kind() === "openai"}
          else={
            <If
              when={kind() === "xd"}
              else={
                <If when={Boolean(props.name)}>
                  <View
                    style={{
                      width: boxSize(),
                      height: boxSize(),
                      borderRadius: RADIUS.sm,
                      borderWidth: 1,
                      borderColor: resolvedColor(),
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: FONT["10"],
                        fontWeight: WEIGHT.semibold,
                        color: resolvedColor(),
                        lineHeight: FONT["10"],
                      }}
                    >
                      {providerMonogram(props.name ?? props.providerId)}
                    </Text>
                  </View>
                </If>
              }
            >
              <XDIncMark width={props.dense ? 14 : 15} height={props.dense ? 8.5 : 9} color={resolvedColor()} />
            </If>
          }
        >
          <OpenAIMark size={markSize()} color={resolvedColor()} />
        </If>
      }
    >
      <AnthropicMark size={markSize()} color={resolvedColor()} />
    </If>
  );
}

/**
 * Unified model icon rule (upstream `ModelSelector.tsx:301-346`):
 * explicit `icon` from catalog wins; otherwise falls back to `ProviderMark`.
 * Never guesses vendor from model ID string.
 */
export function ModelIconMark(props: {
  icon?: string;
  providerId: string;
  name?: string;
  logoKind?: ProviderCatalogView["logoKind"];
  color?: string;
  dense?: boolean;
}) {
  const markSize = () => (props.dense ? 12.3 : 13);
  const resolvedColor = () => resolveColor(props.color);
  const iconKind = () => {
    const raw = props.icon?.trim().toLowerCase();
    if (raw === "claude" || raw === "anthropic") return "claude";
    if (raw === "codex" || raw === "openai") return "codex";
    if (raw === "xd") return "xd";
    return null;
  };

  return (
    <If
      when={iconKind() === "claude"}
      else={
        <If
          when={iconKind() === "codex"}
          else={
            <If
              when={iconKind() === "xd"}
              else={
                <ProviderMark
                  providerId={props.providerId}
                  name={props.name}
                  logoKind={props.logoKind}
                  color={resolvedColor()}
                  dense={props.dense}
                />
              }
            >
              <XDIncMark width={props.dense ? 14 : 15} height={props.dense ? 8.5 : 9} color={resolvedColor()} />
            </If>
          }
        >
          <OpenAIMark size={markSize()} color={resolvedColor()} />
        </If>
      }
    >
      <AnthropicMark size={markSize()} color={resolvedColor()} />
    </If>
  );
}
