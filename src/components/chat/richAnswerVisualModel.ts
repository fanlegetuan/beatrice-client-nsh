/**
 * Visual styling, vector shape sanitizer, and SVG data-URI builder for `RichAnswer`.
 * Verbatim port of upstream `packages/maker-shared/src/richAnswerVisual.ts` plus safe
 * SVG serialization for rendering declarative vector diagrams and line charts inside NSH `<Image>`.
 */

export const RICH_COLOR_ROLES = [
  "primary",
  "secondary",
  "tertiary",
  "success",
  "warning",
  "danger",
] as const;

export type RichColorRole = (typeof RICH_COLOR_ROLES)[number];
export type RichPalette = Record<RichColorRole | "border", string>;
export type RichVisualStyle = Record<string, string | number>;

export interface RichNodeLike {
  props: Record<string, unknown>;
}

const LENGTH_KEYS = new Set([
  "width",
  "maxWidth",
  "minWidth",
  "height",
  "minHeight",
  "maxHeight",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "marginTop",
  "marginBottom",
  "gap",
  "borderRadius",
  "borderWidth",
  "fontSize",
  "lineHeight",
  "letterSpacing",
  "flexGrow",
  "flexShrink",
]);

const ENUM_MAP: Record<string, readonly string[]> = {
  textAlign: ["left", "center", "right", "justify"],
  fontStyle: ["normal", "italic"],
  alignItems: ["flex-start", "center", "flex-end", "stretch"],
  justifyContent: [
    "flex-start",
    "center",
    "flex-end",
    "space-between",
    "space-around",
    "space-evenly",
  ],
  flexDirection: ["row", "column", "row-reverse", "column-reverse"],
  flexWrap: ["wrap", "nowrap"],
  textDecorationLine: ["none", "underline", "line-through"],
  borderStyle: ["solid", "dashed", "dotted"],
};

export function richColor(value: unknown, palette: RichPalette): string | undefined {
  return typeof value === "string" && (RICH_COLOR_ROLES as readonly string[]).includes(value)
    ? palette[value as RichColorRole]
    : undefined;
}

export function richVisualStyle(node: RichNodeLike, palette?: RichPalette): RichVisualStyle {
  const raw = node.props.style;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const style = raw as Record<string, unknown>;
  const out: RichVisualStyle = {};
  for (const [key, value] of Object.entries(style)) {
    if (key === "color") {
      const color = palette && richColor(value, palette);
      if (color) out[key] = color;
    } else if (key === "borderWidth" && typeof value === "number") {
      if (value > 0) out[key] = 1;
    } else if (LENGTH_KEYS.has(key) && typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    } else if (
      ["width", "maxWidth", "minWidth", "height", "minHeight", "maxHeight"].includes(key) &&
      typeof value === "string" &&
      /^(?:\d+(?:\.\d+)?%|auto)$/.test(value)
    ) {
      out[key] = value;
    } else if (key === "fontWeight" && /^(?:[1-9]00|normal|bold)$/.test(String(value))) {
      out[key] = String(value);
    } else if (key === "fontFamily" && typeof value === "string" && /^[\w ,'-]{1,120}$/.test(value)) {
      out[key] = value;
    } else if (key === "opacity" && typeof value === "number" && Number.isFinite(value)) {
      out[key] = Math.max(0, Math.min(1, value));
    } else if (ENUM_MAP[key]?.includes(String(value))) {
      out[key] = String(value);
    }
  }
  if (palette && (out.borderWidth || out.borderStyle)) {
    out.borderWidth ??= 1;
    out.borderStyle ??= "solid";
    out.borderColor = palette.border;
  }
  return out;
}

export type RichVectorShape = {
  type: "path" | "rect" | "circle" | "ellipse" | "line" | "polyline" | "polygon" | "text";
  props: Record<string, string | number>;
  text?: string;
};

const SHAPE_TYPES = new Set([
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
]);

const VECTOR_NUMBERS = new Set([
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "width",
  "height",
  "rx",
  "ry",
  "cx",
  "cy",
  "r",
  "strokeWidth",
  "opacity",
  "fillOpacity",
  "strokeOpacity",
  "fontSize",
  "letterSpacing",
]);

const SVG_ATTR_MAP: Record<string, string> = {
  strokeWidth: "stroke-width",
  fillOpacity: "fill-opacity",
  strokeOpacity: "stroke-opacity",
  fontSize: "font-size",
  letterSpacing: "letter-spacing",
  textAnchor: "text-anchor",
  fontWeight: "font-weight",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeDasharray: "stroke-dasharray",
};

export function richVector(
  node: RichNodeLike,
  palette: RichPalette,
): { viewBox: string; width: number; height: number; shapes: RichVectorShape[] } {
  const vb = Array.isArray(node.props.viewBox)
    ? node.props.viewBox
    : String(node.props.viewBox ?? "")
        .split(/[ ,]+/)
        .map(Number);
  const validVb =
    vb.length === 4 &&
    vb.every((v) => typeof v === "number" && Number.isFinite(v)) &&
    Number(vb[2]) > 0 &&
    Number(vb[3]) > 0;
  const viewBox = validVb ? vb.join(" ") : "0 0 640 360";
  const width = validVb ? Number(vb[2]) : 640;
  const height = validVb ? Number(vb[3]) : 360;

  const shapes: RichVectorShape[] = [];
  for (const raw of Array.isArray(node.props.shapes) ? node.props.shapes.slice(0, 2048) : []) {
    if (!raw || typeof raw !== "object" || !SHAPE_TYPES.has((raw as { type?: string }).type ?? "")) {
      continue;
    }
    const rec = raw as Record<string, unknown>;
    const props: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (VECTOR_NUMBERS.has(k) && typeof v === "number" && Number.isFinite(v)) {
        props[k] = v;
      } else if (["fill", "stroke"].includes(k)) {
        const c = v === "none" ? "none" : richColor(v, palette);
        if (c) props[k] = c;
      } else if (
        k === "d" &&
        typeof v === "string" &&
        /^[MmZzLlHhVvCcSsQqTtAa\d.,+eE\s-]+$/.test(v)
      ) {
        props[k] = v;
      } else if (
        ["points", "strokeDasharray"].includes(k) &&
        typeof v === "string" &&
        /^[\d.,+eE\s-]+$/.test(v)
      ) {
        props[k] = v;
      } else if (
        k === "transform" &&
        typeof v === "string" &&
        /^(?:(?:translate|scale|rotate|matrix|skewX|skewY)\([\d.,+eE\s-]+\)\s*)+$/.test(v)
      ) {
        props[k] = v;
      } else if (k === "textAnchor" && ["start", "middle", "end"].includes(String(v))) {
        props[k] = String(v);
      } else if (k === "fontWeight" && /^(?:[1-9]00|normal|bold)$/.test(String(v))) {
        props[k] = String(v);
      } else if (k === "strokeLinecap" && ["butt", "round", "square"].includes(String(v))) {
        props[k] = String(v);
      } else if (k === "strokeLinejoin" && ["miter", "round", "bevel"].includes(String(v))) {
        props[k] = String(v);
      }
    }
    shapes.push({
      type: rec.type as RichVectorShape["type"],
      props,
      text: rec.type === "text" ? String(rec.text ?? "") : undefined,
    });
  }
  return { viewBox, width, height, shapes };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Encodes a sanitized `richVector` structure into a safe `data:image/svg+xml` URI for NSH `<Image>`. */
export function buildRichVectorSvgDataUri(
  vector: { viewBox: string; width: number; height: number; shapes: RichVectorShape[] },
  defaultFill: string,
): string {
  const parts = vector.shapes.map((shape) => {
    const attrs = Object.entries(shape.props)
      .map(([k, v]) => `${SVG_ATTR_MAP[k] ?? k}="${escapeXml(String(v))}"`)
      .join(" ");
    const open = attrs ? `<${shape.type} ${attrs}` : `<${shape.type}`;
    if (shape.type === "text") {
      return `${open}>${escapeXml(shape.text ?? "")}</text>`;
    }
    return `${open}/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeXml(vector.viewBox)}" width="${vector.width}" height="${vector.height}" fill="${escapeXml(defaultFill)}">${parts.join("")}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** Encodes a `richLinePlot` chart into a crisp theme-colored `data:image/svg+xml` URI for NSH `<Image>`. */
export function buildRichLineChartSvgDataUri(input: {
  width: number;
  height: number;
  left: number;
  right: number;
  labelY: number;
  ticks: ReadonlyArray<{ value: number; y: number; label: string }>;
  labels: ReadonlyArray<{ label: string; x: number }>;
  points: ReadonlyArray<{ label: string; value: number; x: number; y: number }>;
  showValues: boolean;
  showGrid: boolean;
  showPoints: boolean;
  strokeWidth: number;
  pointRadius: number;
  lineColor: string;
  gridColor: string;
  axisColor: string;
  valueColor: string;
}): string {
  const els: string[] = [];
  for (const tick of input.ticks) {
    if (input.showGrid) {
      els.push(
        `<line x1="${input.left}" x2="${input.width - input.right}" y1="${tick.y}" y2="${tick.y}" stroke="${escapeXml(input.gridColor)}" stroke-width="1"/>`,
      );
    }
    els.push(
      `<text x="${input.left - 6}" y="${tick.y + 4}" text-anchor="end" fill="${escapeXml(input.axisColor)}" font-size="11">${escapeXml(tick.label)}</text>`,
    );
  }
  if (input.points.length > 0) {
    const pts = input.points.map((p) => `${p.x},${p.y}`).join(" ");
    els.push(
      `<polyline fill="none" stroke="${escapeXml(input.lineColor)}" stroke-width="${input.strokeWidth}" points="${pts}"/>`,
    );
  }
  for (const lbl of input.labels) {
    els.push(
      `<text x="${lbl.x}" y="${input.labelY}" text-anchor="middle" fill="${escapeXml(input.axisColor)}" font-size="11">${escapeXml(lbl.label)}</text>`,
    );
  }
  for (const p of input.points) {
    if (input.showPoints) {
      els.push(
        `<circle cx="${p.x}" cy="${p.y}" r="${input.pointRadius}" fill="${escapeXml(input.lineColor)}"/>`,
      );
    }
    if (input.showValues) {
      els.push(
        `<text x="${p.x}" y="${p.y - 10}" text-anchor="middle" fill="${escapeXml(input.valueColor)}" font-size="11">${escapeXml(String(p.value))}</text>`,
      );
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${input.width} ${input.height}" width="${input.width}" height="${input.height}">${els.join("")}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
