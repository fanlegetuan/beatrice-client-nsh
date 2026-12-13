/**
 * RichAnswer — declarative ```cindy-ui answer renderer for NSH, ported from upstream
 * `components/chat/RichAnswer.tsx` & `rich-answer.css`.
 *
 * Security & architecture invariants:
 * - Zero code evaluation, zero raw HTML execution, zero arbitrary model CSS colors
 *   (all colors map exclusively through Beatrice theme token palette roles).
 * - Interactive form/range/input/check/select/tabs/details state persists per account
 *   via `src/state/richAnswerStore.ts` (isolated by `scopedStorageKey`, cleared on logout).
 * - `button` / `form` `send` actions persist click receipts (`idle` -> `sending` -> `sent` / `failed`).
 * - Vector `svg` nodes and `chart` (`variant="line"`) serialize strictly sanitized SVG data URIs
 *   rendered inside NSH `<Image>`.
 * - Every `RichAnswerNode` reads `doc()`, `values()`, and `palette()` reactively inside JSX
 *   expressions so tabs, checkboxes, sliders, inputs, selects, details, computed stats, and
 *   streaming updates stay live without full-tree remounting.
 */
import { Image, Text, View, computed, type JSX } from "nsh";
import { Button, Input, Slider, type SliderValue } from "nsh/base";
import { tr, trVars } from "../../i18n";
import {
  patchRichAnswerValues,
  richAnswerStateMap,
  richSendFailedMap,
  richSendPendingMap,
} from "../../state/richAnswerStore";
import { FONT, LINE_HEIGHT, RADIUS, SPACE, WEIGHT } from "../../theme/scale";
import { activeTheme, themeColor } from "../../theme/themeStore";
import { Icon, type IconName } from "../Icon";
import { ChatAudioCard } from "./ChatAudioCard";
import { ChatImageView, ChatVideoView, VideoSitePreview } from "./ChatMediaViews";
import { ds8CompactButtonAppearance } from "./ErrorNotice";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { youtubeVideo } from "./chatMediaModel";
import {
  RichAnswerStream,
  buildRichLineChartSvgDataUri,
  buildRichVectorSvgDataUri,
  richAction,
  richCalculationUnavailable,
  richChart,
  richColor,
  richLabel,
  richLinePlot,
  richMarkdown,
  richMediaSource,
  richNumber,
  richOptions,
  richRange,
  richResolvedValues,
  richSafeMediaUrl,
  richSendText,
  richString,
  richVector,
  richVisualStyle,
  type RichDocument,
  type RichNode,
  type RichPalette,
  type RichValue,
  type RichValues,
} from "./richAnswerModel";

export { hydrateRichAnswerState, resetRichAnswerState } from "../../state/richAnswerStore";

const ANSWER_ICONS: Record<string, IconName> = {
  mail: "mail",
  calendar: "calendar-days",
  folder: "folder",
  chart: "chart-column",
  check: "check",
  info: "info",
  clock: "clock",
  location: "map-pin",
  coffee: "coffee",
  image: "image",
  users: "users",
  star: "star",
};

export interface RichAnswerProps {
  testID?: string;
  source: string;
  complete: boolean;
  stateKey: string;
  onSendMessage?: (text: string) => Promise<boolean> | boolean;
}

interface RichNodeCtx {
  doc: () => RichDocument;
  values: () => RichValues;
  palette: () => RichPalette;
  complete: () => boolean;
  stateKey: () => string;
  onSetField: (bind: string, value: RichValue) => void;
  onApplyAction: (node: RichNode) => void;
  onSend: (receiptKey: string, text: string) => Promise<void>;
  hasSendHandler: () => boolean;
}

function RichSendActionView(props: {
  nodeId: string;
  label: () => string;
  text: () => string | undefined;
  receiptKey: () => string;
  ready: () => boolean;
  ctx: RichNodeCtx;
}) {
  const status = () => {
    const rk = props.receiptKey();
    const txt = props.text();
    if (richSendPendingMap()[rk]) return "sending" as const;
    if (txt !== undefined && richAnswerStateMap()[rk]?.text === txt) return "sent" as const;
    return richSendFailedMap()[rk] ? ("failed" as const) : ("idle" as const);
  };
  const isDisabled = () =>
    !props.ready() ||
    !props.ctx.hasSendHandler() ||
    !props.text() ||
    status() === "sending" ||
    status() === "sent";
  const btn = () => ds8CompactButtonAppearance("secondary");

  return (
    <View testID={`rich-send-${props.nodeId}`} style={{ gap: SPACE["2"], minWidth: 0 }}>
      <If when={Boolean(props.text())}>
        <Text
          style={{
            fontSize: FONT.xs,
            lineHeight: LINE_HEIGHT.xs,
            color: props.ctx.palette().secondary,
          }}
        >
          {props.text() ?? ""}
        </Text>
      </If>
      <Button
        testID={`rich-send-btn-${props.nodeId}`}
        disabled={isDisabled()}
        onPress={() => {
          const txt = props.text();
          if (!isDisabled() && txt) void props.ctx.onSend(props.receiptKey(), txt);
        }}
        hoverStyle={btn().hoverStyle}
        activeStyle={btn().activeStyle}
        style={{
          ...btn().style,
          alignSelf: "flex-start",
          opacity: isDisabled() ? 0.55 : 1,
        }}
      >
        <Text style={btn().textStyle}>
          {status() === "sending"
            ? tr("richAnswer.sending")
            : status() === "sent"
              ? tr("richAnswer.sent")
              : props.label() || tr("richAnswer.send")}
        </Text>
      </Button>
      <If when={status() === "failed"}>
        <Text style={{ fontSize: FONT.xs, color: props.ctx.palette().danger }}>
          {tr("richAnswer.sendFailed")}
        </Text>
      </If>
    </View>
  );
}

function RichAnswerNode(props: { id: string; ctx: RichNodeCtx }): JSX.Element {
  const tokens = () => activeTheme().tokens;
  const node = () => props.ctx.doc().nodes.get(props.id);
  const kind = () => node()?.kind ?? "";
  const pal = () => props.ctx.palette();
  const visual = () => {
    const n = node();
    return n ? richVisualStyle(n, pal()) : {};
  };
  const bind = () => {
    const n = node();
    return n ? richString(n, "bind", props.id) : props.id;
  };
  const label = () => {
    const n = node();
    return n ? richString(n, "label") : "";
  };
  const caption = () => {
    const n = node();
    return n ? richString(n, "caption") : "";
  };
  const childrenIds = () => node()?.children ?? [];

  const isInvalidCindyImage = () => {
    const n = node();
    if (!n || n.kind !== "image") return false;
    const src = richString(n, "src").trim();
    return (
      /^cindy-media:/i.test(src) &&
      !/^cindy-media:\/\/blobs\/[a-f0-9]{64}\.[a-zA-Z0-9]+$/.test(src) &&
      !/^cindy-media:\/\/client-wallpaper\/[a-f0-9]{64}\.(webp|mp4)$/.test(src)
    );
  };

  const calcUnavailable = () => {
    const n = node();
    return Boolean(n && richCalculationUnavailable(n, props.ctx.values()));
  };

  const markdownSource = () => {
    const n = node();
    return n ? richMarkdown(n) : null;
  };

  const renderByKind = (): JSX.Element => {
    const k = kind();
    if (k === "image" || k === "video" || k === "audio") {
      const safeSrc = () => {
        const n = node();
        return n ? richMediaSource(n) : null;
      };
      return (
        <If when={safeSrc()}>
          {(src) => (
            <View style={{ gap: SPACE["1.5"], minWidth: 0 }}>
              <If when={k === "image"}>
                <ChatImageView
                  src={src()}
                  filename={node() ? richString(node()!, "alt", label() || "image") : "image"}
                  variant="tool-output"
                />
              </If>
              <If when={k === "video"}>
                <If
                  when={Boolean(youtubeVideo(src()))}
                  else={
                    <ChatVideoView
                      src={src()}
                      filename={label() || "video"}
                      variant="tool-output"
                    />
                  }
                >
                  <VideoSitePreview
                    src={src()}
                    title={label() || (node() ? richString(node()!, "alt", "video") : "video")}
                  />
                </If>
              </If>
              <If when={k === "audio"}>
                <ChatAudioCard
                  track={{
                    audioUrl: src(),
                    title: label() || undefined,
                    tags: caption() || undefined,
                    coverUrl:
                      (node() ? richSafeMediaUrl(richString(node()!, "cover")) : null) || undefined,
                    durationSeconds: (node() ? richNumber(node()!, "duration", 0) : 0) || undefined,
                  }}
                />
              </If>
              <If when={Boolean(caption()) && k !== "audio"}>
                <Text style={{ fontSize: FONT.xs, color: pal().secondary }}>{caption()}</Text>
              </If>
            </View>
          )}
        </If>
      );
    }

    if (k === "markdown" || k === "code" || k === "math" || k === "diagram") {
      return (
        <View style={{ gap: SPACE["1.5"], minWidth: 0 }}>
          <MarkdownRenderer content={markdownSource() ?? ""} isStreaming={!props.ctx.complete()} />
          <If when={Boolean(caption())}>
            <Text style={{ fontSize: FONT.xs, color: pal().secondary }}>{caption()}</Text>
          </If>
        </View>
      );
    }

    const boxVisualStyle = () => {
      const v = visual();
      return {
        ...(typeof v.padding === "number" ? { padding: v.padding } : {}),
        ...(typeof v.paddingTop === "number" ? { paddingTop: v.paddingTop } : {}),
        ...(typeof v.paddingBottom === "number" ? { paddingBottom: v.paddingBottom } : {}),
        ...(typeof v.paddingLeft === "number" ? { paddingLeft: v.paddingLeft } : {}),
        ...(typeof v.paddingRight === "number" ? { paddingRight: v.paddingRight } : {}),
        ...(typeof v.borderWidth === "number"
          ? { borderWidth: v.borderWidth, borderColor: pal().border }
          : {}),
        ...(typeof v.borderRadius === "number" ? { borderRadius: v.borderRadius } : {}),
        ...(typeof v.opacity === "number" ? { opacity: v.opacity } : {}),
      };
    };

    const textVisualStyle = () => {
      const v = visual();
      const lh =
        typeof v.lineHeight === "number"
          ? v.lineHeight <= 4
            ? Math.round(
                (typeof v.fontSize === "number" ? v.fontSize : FONT["15"]) * v.lineHeight,
              )
            : v.lineHeight
          : undefined;
      return {
        ...(lh !== undefined ? { lineHeight: lh } : {}),
        ...(v.textAlign === "left" || v.textAlign === "center" || v.textAlign === "right"
          ? { textAlign: v.textAlign as "left" | "center" | "right" }
          : {}),
        ...(typeof v.opacity === "number" ? { opacity: v.opacity } : {}),
      };
    };

    if (k === "heading") {
      return (
        <Text
          testID={`rich-heading-${props.id}`}
          style={{
            fontSize: typeof visual().fontSize === "number" ? (visual().fontSize as number) : FONT.lg,
            fontWeight: WEIGHT.medium,
            lineHeight: 27,
            color: (visual().color as string) || pal().primary,
            ...textVisualStyle(),
          }}
        >
          {node() ? richLabel(node()!, props.ctx.values()) : ""}
        </Text>
      );
    }

    if (k === "text") {
      return (
        <Text
          testID={`rich-text-${props.id}`}
          style={{
            fontSize: typeof visual().fontSize === "number" ? (visual().fontSize as number) : FONT["15"],
            lineHeight: 24,
            color: (visual().color as string) || pal().primary,
            ...textVisualStyle(),
          }}
        >
          {node() ? richLabel(node()!, props.ctx.values()) : ""}
        </Text>
      );
    }

    if (k === "icon") {
      const iconKey = () => (node() ? richString(node()!, "name") : "");
      const iconName = (): IconName => {
        const key = iconKey();
        return Object.prototype.hasOwnProperty.call(ANSWER_ICONS, key)
          ? ANSWER_ICONS[key]
          : "info";
      };
      const subtext = () => (node() ? richString(node()!, "text") : "");
      return (
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            gap: SPACE["3"],
            minWidth: 0,
            ...boxVisualStyle(),
          }}
        >
          <View style={{ marginTop: SPACE["1"], flexShrink: 0 }}>
            <Icon
              name={iconName()}
              size={node() ? richNumber(node()!, "size", 20) : 20}
              color={pal().primary}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: SPACE["1"] }}>
            <Text style={{ fontSize: FONT["15"], fontWeight: WEIGHT.medium, color: pal().primary }}>
              {label() || iconKey()}
            </Text>
            <If when={Boolean(subtext())}>
              <Text style={{ fontSize: FONT["13"], lineHeight: LINE_HEIGHT.sm, color: pal().secondary }}>
                {subtext()}
              </Text>
            </If>
          </View>
        </View>
      );
    }

    if (k === "divider") {
      return (
        <View
          style={{
            height: 1,
            width: "100%",
            backgroundColor: pal().border,
            marginVertical: SPACE["2"],
          }}
        />
      );
    }

    if (k === "stack" || k === "group") {
      return (
        <View
          style={{
            gap: typeof visual().gap === "number" ? (visual().gap as number) : SPACE["4"],
            minWidth: 0,
            ...boxVisualStyle(),
          }}
        >
          <Each of={childrenIds()} key={(cid) => cid}>
            {(cid) => <RichAnswerNode id={cid()} ctx={props.ctx} />}
          </Each>
        </View>
      );
    }

    if (k === "row" || k === "grid") {
      return (
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: typeof visual().gap === "number" ? (visual().gap as number) : SPACE["4"],
            minWidth: 0,
            ...boxVisualStyle(),
          }}
        >
          <Each of={childrenIds()} key={(cid) => cid}>
            {(cid) => (
              <View style={{ flex: 1, minWidth: 0 }}>
                <RichAnswerNode id={cid()} ctx={props.ctx} />
              </View>
            )}
          </Each>
        </View>
      );
    }

    if (k === "stat") {
      return (
        <View
          testID={`rich-stat-${props.id}`}
          style={{
            borderTopWidth: 1,
            borderTopColor: pal().border,
            paddingVertical: SPACE["3"],
            gap: SPACE["1"],
            ...boxVisualStyle(),
          }}
        >
          <Text style={{ fontSize: FONT.xs, color: pal().secondary }}>{label()}</Text>
          <Text
            testID={`rich-stat-val-${props.id}`}
            style={{
              fontSize:
                typeof visual().fontSize === "number" ? (visual().fontSize as number) : FONT["2xl"],
              fontWeight: WEIGHT.semibold,
              color: (visual().color as string) || pal().primary,
              ...textVisualStyle(),
            }}
          >
            {node() ? richLabel(node()!, props.ctx.values()) : ""}
          </Text>
        </View>
      );
    }

    if (k === "range") {
      const rng = () =>
        node()
          ? richRange(node()!, props.ctx.values()[bind()])
          : { min: 0, max: 100, step: 1, value: 0 };
      const suffix = () => (node() ? richString(node()!, "suffix") : "");
      return (
        <View testID={`rich-range-${props.id}`} style={{ gap: SPACE["2"], minWidth: 0 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["3"] }}>
            <Text style={{ fontSize: FONT["13"], color: pal().primary }}>{label()}</Text>
            <Text
              testID={`rich-range-val-${props.id}`}
              style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: pal().primary }}
            >
              {`${rng().value}${suffix()}`}
            </Text>
          </View>
          <Slider
            accessibilityLabel={label()}
            min={rng().min}
            max={rng().max}
            step={rng().step}
            value={rng().value}
            onChange={({ value }: { value: SliderValue }) => {
              const v = Array.isArray(value) ? value[0] : value;
              props.ctx.onSetField(bind(), v);
            }}
            trackStyle={{ height: 22, justifyContent: "center" }}
            indicatorStyle={{
              height: 6,
              borderRadius: RADIUS.full,
              backgroundColor: themeColor("slider-track", tokens().borderDefault),
            }}
            rangeStyle={{ borderRadius: RADIUS.full, backgroundColor: pal().primary }}
            thumbStyle={{
              width: 14,
              height: 14,
              borderRadius: RADIUS.full,
              backgroundColor: pal().primary,
            }}
          />
        </View>
      );
    }

    if (k === "input") {
      return (
        <View testID={`rich-input-${props.id}`} style={{ gap: SPACE["1.5"], minWidth: 0 }}>
          <If when={Boolean(label())}>
            <Text style={{ fontSize: FONT["13"], color: pal().secondary }}>{label()}</Text>
          </If>
          <Input
            testID={`rich-input-field-${props.id}`}
            value={String(props.ctx.values()[bind()] ?? "")}
            placeholder={node() ? richString(node()!, "placeholder") : ""}
            maxLength={4096}
            onChange={({ value }) => props.ctx.onSetField(bind(), value)}
            style={{
              borderRadius: RADIUS.lg,
              borderWidth: 1,
              borderColor: pal().border,
              backgroundColor: themeColor("surface-elevated", tokens().surfaceCard),
              paddingHorizontal: SPACE["3"],
              paddingVertical: SPACE["2"],
              fontSize: FONT["13"],
              color: pal().primary,
            }}
          />
        </View>
      );
    }

    if (k === "check") {
      const checked = () => Boolean(props.ctx.values()[bind()]);
      const textLabel = () => label() || (node() ? richString(node()!, "text") : "");
      return (
        <Button
          testID={`rich-check-${props.id}`}
          onPress={() => props.ctx.onSetField(bind(), !checked())}
          hoverStyle={{ opacity: 0.85 }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SPACE["2.5"],
            minHeight: 36,
            alignSelf: "flex-start",
          }}
        >
          <Icon name={checked() ? "check-square" : "square"} size={16} color={pal().primary} />
          <Text style={{ fontSize: FONT["13"], color: pal().primary }}>{textLabel()}</Text>
        </Button>
      );
    }

    if (k === "select") {
      const options = () => (node() ? richOptions(node()!) : []);
      const currentVal = () => String(props.ctx.values()[bind()] ?? "");
      return (
        <View testID={`rich-select-${props.id}`} style={{ gap: SPACE["2"], minWidth: 0 }}>
          <If when={Boolean(label())}>
            <Text style={{ fontSize: FONT["13"], color: pal().secondary }}>{label()}</Text>
          </If>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] }}>
            <Each of={options()} key={(opt) => opt.value}>
              {(opt) => {
                const active = () => currentVal() === opt().value;
                const b = () => ds8CompactButtonAppearance(active() ? "primary" : "secondary");
                return (
                  <Button
                    testID={`rich-select-opt-${props.id}-${opt().value}`}
                    onPress={() => props.ctx.onSetField(bind(), opt().value)}
                    hoverStyle={b().hoverStyle}
                    activeStyle={b().activeStyle}
                    style={b().style}
                  >
                    <Text style={b().textStyle}>{opt().label}</Text>
                  </Button>
                );
              }}
            </Each>
          </View>
        </View>
      );
    }

    if (k === "button") {
      const isSend = () => Boolean(node() && Object.prototype.hasOwnProperty.call(node()!.props, "send"));
      const btn = () => ds8CompactButtonAppearance("secondary");
      return (
        <If
          when={isSend()}
          else={
            <Button
              testID={`rich-btn-${props.id}`}
              onPress={() => {
                const n = node();
                if (n) props.ctx.onApplyAction(n);
              }}
              hoverStyle={btn().hoverStyle}
              activeStyle={btn().activeStyle}
              style={{ ...btn().style, alignSelf: "flex-start" }}
            >
              <Text style={btn().textStyle}>
                {label() || (node() ? richString(node()!, "text") : "")}
              </Text>
            </Button>
          }
        >
          <RichSendActionView
            nodeId={props.id}
            label={() => label() || (node() ? richString(node()!, "text") : "")}
            text={() => (node() ? richSendText(node()!, props.ctx.values()) : undefined)}
            receiptKey={() => `${props.ctx.stateKey()}:sent:${props.id}`}
            ready={() => props.ctx.complete() && props.ctx.doc().issues === 0}
            ctx={props.ctx}
          />
        </If>
      );
    }

    if (k === "form") {
      const hasSend = () => Boolean(node() && Object.prototype.hasOwnProperty.call(node()!.props, "send"));
      const btn = () => ds8CompactButtonAppearance("secondary");
      return (
        <View testID={`rich-form-${props.id}`} style={{ gap: SPACE["3"], minWidth: 0 }}>
          <Each of={childrenIds()} key={(cid) => cid}>
            {(cid) => <RichAnswerNode id={cid()} ctx={props.ctx} />}
          </Each>
          <If
            when={hasSend()}
            else={
              <If when={Boolean(label())}>
                <Button
                  testID={`rich-form-submit-${props.id}`}
                  onPress={() => {
                    const n = node();
                    if (n) props.ctx.onApplyAction(n);
                  }}
                  hoverStyle={btn().hoverStyle}
                  activeStyle={btn().activeStyle}
                  style={{ ...btn().style, alignSelf: "flex-start" }}
                >
                  <Text style={btn().textStyle}>{label()}</Text>
                </Button>
              </If>
            }
          >
            <RichSendActionView
              nodeId={props.id}
              label={() => label()}
              text={() => (node() ? richSendText(node()!, props.ctx.values()) : undefined)}
              receiptKey={() => `${props.ctx.stateKey()}:sent:${props.id}`}
              ready={() => props.ctx.complete() && props.ctx.doc().issues === 0}
              ctx={props.ctx}
            />
          </If>
        </View>
      );
    }

    if (k === "details") {
      const open = () => Boolean(props.ctx.values()[bind()]);
      return (
        <View testID={`rich-details-${props.id}`} style={{ gap: SPACE["2"], minWidth: 0 }}>
          <Button
            testID={`rich-details-toggle-${props.id}`}
            onPress={() => props.ctx.onSetField(bind(), !open())}
            hoverStyle={{ opacity: 0.8 }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE["1.5"],
              minHeight: 36,
              alignSelf: "flex-start",
            }}
          >
            <Icon name={open() ? "chevron-down" : "chevron-right"} size={14} color={pal().secondary} />
            <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: pal().primary }}>
              {label()}
            </Text>
          </Button>
          <If when={open()}>
            <View
              testID={`rich-details-body-${props.id}`}
              style={{
                gap: SPACE["3"],
                paddingLeft: SPACE["3"],
                borderLeftWidth: 1,
                borderLeftColor: pal().border,
              }}
            >
              <Each of={childrenIds()} key={(cid) => cid}>
                {(cid) => <RichAnswerNode id={cid()} ctx={props.ctx} />}
              </Each>
            </View>
          </If>
        </View>
      );
    }

    if (k === "tabs") {
      const selected = () => {
        const ch = childrenIds();
        const raw = String(props.ctx.values()[bind()] ?? "");
        return ch.includes(raw) ? raw : ch[0];
      };
      return (
        <View testID={`rich-tabs-${props.id}`} style={{ gap: SPACE["3"], minWidth: 0 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] }}>
            <Each of={childrenIds()} key={(cid) => cid}>
              {(cid) => {
                const isSel = () => selected() === cid();
                const b = () => ds8CompactButtonAppearance(isSel() ? "primary" : "quiet");
                const tabTitle = () => {
                  const childNode = props.ctx.doc().nodes.get(cid());
                  return childNode ? richString(childNode, "label", cid()) : cid();
                };
                return (
                  <Button
                    testID={`rich-tab-btn-${cid()}`}
                    onPress={() => props.ctx.onSetField(bind(), cid())}
                    hoverStyle={b().hoverStyle}
                    activeStyle={b().activeStyle}
                    style={b().style}
                  >
                    <Text
                      style={{
                        ...b().textStyle,
                        fontWeight: isSel() ? WEIGHT.semibold : WEIGHT.medium,
                      }}
                    >
                      {tabTitle()}
                    </Text>
                  </Button>
                );
              }}
            </Each>
          </View>
          <Each of={selected() ? [selected()!] : []} key={(selId) => selId}>
            {(selId) => (
              <View testID={`rich-tab-panel-${selId()}`}>
                <RichAnswerNode id={selId()} ctx={props.ctx} />
              </View>
            )}
          </Each>
        </View>
      );
    }

    if (k === "svg") {
      const vec = () =>
        node()
          ? richVector(node()!, pal())
          : { viewBox: "0 0 320 180", width: 320, height: 180, shapes: [] };
      const uri = () => buildRichVectorSvgDataUri(vec(), pal().primary);
      const dims = () => {
        const v = vec();
        const w = Math.min(640, v.width);
        const aspect = v.width > 0 ? v.height / v.width : 0.5625;
        return { width: w, height: Math.max(80, Math.min(360, Math.round(w * aspect))) };
      };
      return (
        <Image
          testID={`rich-svg-${props.id}`}
          src={uri()}
          style={{
            width: dims().width,
            maxWidth: "100%",
            height: dims().height,
            objectFit: "contain",
          }}
        />
      );
    }

    if (k === "chart") {
      const isLine = () => (node() ? richString(node()!, "variant") === "line" : false);
      const data = () => (node() ? richChart(node()!, props.ctx.values()) : []);
      const linePlot = () => {
        const n = node();
        return richLinePlot(data(), 480, n?.props ?? {});
      };
      const lineUri = () => {
        const n = node();
        const p = pal();
        return buildRichLineChartSvgDataUri({
          ...linePlot(),
          showGrid: n?.props.showGrid !== false,
          showPoints: n?.props.showPoints !== false,
          strokeWidth: n ? richNumber(n, "strokeWidth", 2) : 2,
          pointRadius: n ? richNumber(n, "pointRadius", 3) : 3,
          lineColor: richColor(n?.props.color, p) ?? p.primary,
          gridColor: p.border,
          axisColor: p.secondary,
          valueColor: p.primary,
        });
      };
      const barBounds = () => {
        const d = data();
        const min = Math.min(0, ...d.map((item) => item.value));
        const max = Math.max(0, ...d.map((item) => item.value));
        const span = max - min || 1;
        return { min, span, zeroPct: ((0 - min) / span) * 100 };
      };
      const barColors = () => (Array.isArray(node()?.props.colors) ? (node()!.props.colors as unknown[]) : []);
      return (
        <If
          when={isLine()}
          else={
            <View testID={`rich-chart-bar-${props.id}`} style={{ gap: SPACE["3"], minWidth: 0 }}>
              <If when={Boolean(label())}>
                <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: pal().primary }}>{label()}</Text>
              </If>
              <Each of={data().map((item, idx) => ({ item, idx }))} key={(e) => `${e.idx}-${e.item.label}`}>
                {(entry) => {
                  const geom = () => {
                    const b = barBounds();
                    const v = entry().item.value;
                    const leftPct = v >= 0 ? b.zeroPct : Math.max(0, ((v - b.min) / b.span) * 100);
                    const widthPct = Math.max(0, Math.min(100 - leftPct, (Math.abs(v) / b.span) * 100));
                    return { leftPct, widthPct };
                  };
                  const barColor = () =>
                    richColor(barColors()[entry().idx], pal()) ?? richColor(node()?.props.color, pal()) ?? pal().secondary;
                  return (
                    <View style={{ gap: SPACE["1.5"] }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: SPACE["3"] }}>
                        <Text style={{ fontSize: FONT.xs, color: pal().primary }}>{entry().item.label}</Text>
                        <Text style={{ fontSize: FONT.xs, fontWeight: WEIGHT.medium, color: pal().primary }}>{String(entry().item.value)}</Text>
                      </View>
                      <View style={{ height: 8, width: "100%", borderRadius: 2, backgroundColor: themeColor("slider-track", tokens().borderDefault), overflow: "hidden" }}>
                        <View style={{ height: "100%", marginLeft: `${geom().leftPct}%`, width: `${geom().widthPct}%`, backgroundColor: barColor() }} />
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
          }
        >
          <View testID={`rich-chart-line-${props.id}`} style={{ gap: SPACE["2"], minWidth: 0 }}>
            <If when={Boolean(label())}>
              <Text style={{ fontSize: FONT["13"], fontWeight: WEIGHT.medium, color: pal().primary }}>
                {label()}
              </Text>
            </If>
            <Image
              src={lineUri()}
              style={{
                width: linePlot().width,
                maxWidth: "100%",
                height: linePlot().height,
                objectFit: "contain",
              }}
            />
          </View>
        </If>
      );
    }

    return <View />;
  };

  return (
    <If when={Boolean(node())}>
      <If
        when={isInvalidCindyImage()}
        else={
          <If when={calcUnavailable()} else={renderByKind()}>
            <Text
              testID={`rich-calc-unavailable-${props.id}`}
              style={{ fontSize: FONT.xs, color: pal().secondary }}
            >
              {props.ctx.complete() ? tr("richAnswer.calculationUnavailable") : "…"}
            </Text>
          </If>
        }
      >
        <View testID={`rich-invalid-img-${props.id}`} style={{ gap: SPACE["2"], minWidth: 0 }}>
          <Text style={{ fontSize: FONT.xs, color: pal().secondary }}>
            {props.ctx.complete() ? tr("richAnswer.invalidImageReference") : "…"}
          </Text>
          <If
            when={
              props.ctx.complete() &&
              Boolean(node() ? richString(node()!, "src").trim() : "") &&
              trVars("richAnswer.requestImageAgainMessage", {
                name: JSON.stringify(node() ? richString(node()!, "alt", props.id) : props.id),
                source: JSON.stringify(node() ? richString(node()!, "src").trim() : ""),
              }).length <= 16_000
            }
          >
            <RichSendActionView
              nodeId={`${props.id}-reask`}
              label={() => tr("richAnswer.requestImageAgain")}
              text={() =>
                trVars("richAnswer.requestImageAgainMessage", {
                  name: JSON.stringify(node() ? richString(node()!, "alt", props.id) : props.id),
                  source: JSON.stringify(node() ? richString(node()!, "src").trim() : ""),
                })
              }
              receiptKey={() => `${props.ctx.stateKey()}:missing-image:${props.id}`}
              ready={() => true}
              ctx={props.ctx}
            />
          </If>
        </View>
      </If>
    </If>
  );
}

export function RichAnswer(props: RichAnswerProps) {
  const tokens = () => activeTheme().tokens;
  const stream = new RichAnswerStream();
  const doc = computed(() => stream.update(props.source, props.complete));

  const palette = (): RichPalette => ({
    primary: themeColor("text-primary", tokens().textPrimary),
    secondary: themeColor("text-secondary", tokens().textSecondary),
    tertiary: themeColor("text-tertiary", tokens().textTertiary),
    success: themeColor("diff-add-fg", tokens().success),
    warning: themeColor("warning-fg", tokens().warning),
    danger: themeColor("error-fg", tokens().destructive),
    border: themeColor("border-default", tokens().borderDefault),
  });

  const edited = () => richAnswerStateMap()[props.stateKey] ?? {};
  const values = computed<RichValues>(() => richResolvedValues(doc(), edited()));

  const handleSetField = (bind: string, value: RichValue) => {
    patchRichAnswerValues(props.stateKey, { [bind]: value });
  };

  const handleApplyAction = (node: RichNode) => {
    patchRichAnswerValues(props.stateKey, richAction(node, values()));
  };

  const handleSend = async (receiptKey: string, text: string) => {
    if (!props.onSendMessage) return;
    if (richSendPendingMap()[receiptKey]) return;
    if (richAnswerStateMap()[receiptKey]?.text === text) return;
    richSendPendingMap.set({ ...richSendPendingMap(), [receiptKey]: true });
    richSendFailedMap.set({ ...richSendFailedMap(), [receiptKey]: false });
    try {
      const ok = await props.onSendMessage(text);
      if (!ok) throw new Error("send-rejected");
      patchRichAnswerValues(receiptKey, { text });
    } catch {
      richSendFailedMap.set({ ...richSendFailedMap(), [receiptKey]: true });
    } finally {
      const nextPending = { ...richSendPendingMap() };
      delete nextPending[receiptKey];
      richSendPendingMap.set(nextPending);
    }
  };

  const ctx: RichNodeCtx = {
    doc,
    values,
    palette,
    complete: () => props.complete,
    stateKey: () => props.stateKey,
    onSetField: handleSetField,
    onApplyAction: handleApplyAction,
    onSend: handleSend,
    hasSendHandler: () => Boolean(props.onSendMessage),
  };

  return (
    <View testID={props.testID ?? "rich-answer"} style={{ width: "100%", minWidth: 0, gap: SPACE["4"] }}>
      <Each of={doc().roots} key={(rid) => rid}>
        {(rid) => <RichAnswerNode id={rid()} ctx={ctx} />}
      </Each>
      <If when={doc().issues > 0}>
        <Text testID="rich-answer-incomplete" style={{ fontSize: FONT.xs, color: palette().secondary }}>
          {tr("richAnswer.incomplete")}
        </Text>
      </If>
    </View>
  );
}
