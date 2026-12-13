/**
 * Pure declarative RichAnswer engine — port of upstream `packages/maker-shared/src/richAnswer.ts`.
 * No code evaluation or I/O: parses ```cindy-ui NDJSON streams, resolves whitelisted arithmetic
 * expressions & forward references, builds bar/line chart coordinates, and manages bounded
 * per-account interactive view-state memory & submission receipts.
 */

export {
  RICH_COLOR_ROLES,
  buildRichLineChartSvgDataUri,
  buildRichVectorSvgDataUri,
  richColor,
  richVector,
  richVisualStyle,
  type RichColorRole,
  type RichPalette,
  type RichVectorShape,
  type RichVisualStyle,
} from "./richAnswerVisualModel";

export const RICH_ANSWER_LANGUAGE = "cindy-ui";

export const RICH_ANSWER_KINDS = [
  "text",
  "markdown",
  "heading",
  "icon",
  "stack",
  "row",
  "grid",
  "group",
  "divider",
  "image",
  "video",
  "audio",
  "code",
  "math",
  "diagram",
  "stat",
  "chart",
  "svg",
  "range",
  "input",
  "check",
  "select",
  "button",
  "form",
  "details",
  "tabs",
] as const;

export type RichAnswerKind = (typeof RICH_ANSWER_KINDS)[number];
export type RichValue = string | number | boolean;
export type RichValues = Readonly<Record<string, RichValue | undefined>>;

export interface RichNode {
  id: string;
  kind: RichAnswerKind;
  props: Record<string, unknown>;
  children: string[];
}

export interface RichDocument {
  nodes: ReadonlyMap<string, RichNode>;
  roots: readonly string[];
  revision: number;
  issues: number;
}

export type RichPart = {
  kind: "markdown" | "rich";
  key: number;
  source: string;
  complete: boolean;
};

const ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
export const RICH_MAX_SOURCE = 2_000_000;
export const RICH_MAX_NODES = 2048;
export const RICH_MAX_DEPTH = 32;

const CONTAINER_KINDS: readonly RichAnswerKind[] = [
  "stack",
  "row",
  "grid",
  "group",
  "form",
  "details",
  "tabs",
];

const TEXT_PROP_KINDS: readonly RichAnswerKind[] = [
  "text",
  "markdown",
  "heading",
  "code",
  "math",
  "diagram",
];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

const isRichValue = (v: unknown): v is RichValue =>
  typeof v === "string" ||
  typeof v === "boolean" ||
  (typeof v === "number" && Number.isFinite(v));

const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Splits explicit ```cindy-ui answer fences without hijacking examples inside other fences. */
export function splitRichAnswer(source: string): RichPart[] {
  const parts: RichPart[] = [];
  let cursor = 0;
  let start = 0;
  let richStart = -1;
  let fence: { char: string; count: number; rich: boolean } | undefined;

  for (const line of source.split(/(?<=\n)/)) {
    const body = line.replace(/\r?\n$/, "");
    if (!fence) {
      const open = body.match(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)$/);
      if (open) {
        fence = {
          char: open[1][0],
          count: open[1].length,
          rich: open[2].trim() === RICH_ANSWER_LANGUAGE,
        };
        if (fence.rich) {
          if (cursor > start) {
            parts.push({
              kind: "markdown",
              key: start,
              source: source.slice(start, cursor),
              complete: true,
            });
          }
          richStart = cursor;
          start = cursor + line.length;
        }
      }
    } else if (new RegExp(`^ {0,3}${fence.char}{${fence.count},}\\s*$`).test(body)) {
      if (fence.rich && richStart >= 0) {
        parts.push({
          kind: "rich",
          key: richStart,
          source: source.slice(start, cursor),
          complete: true,
        });
        start = cursor + line.length;
        richStart = -1;
      }
      fence = undefined;
    }
    cursor += line.length;
  }

  if (richStart >= 0) {
    parts.push({
      kind: "rich",
      key: richStart,
      source: source.slice(start),
      complete: false,
    });
  } else if (start < source.length) {
    parts.push({
      kind: "markdown",
      key: start,
      source: source.slice(start),
      complete: false,
    });
  }
  return parts;
}

export const hasRichAnswer = (source: string): boolean =>
  splitRichAnswer(source).some((p) => p.kind === "rich");

export class RichAnswerStream {
  private source = "";
  private offset = 0;
  private seq = 0;
  private nodes = new Map<string, RichNode>();
  private roots: string[] = [];
  private implicitText = new Map<string, string>();
  private revision = 0;
  private issues = 0;
  private failedFinalLine: { offset: number; seq: number; issues: number } | null = null;
  private sourceTooLong = false;

  update(source: string, complete = false): RichDocument {
    if (!source.startsWith(this.source)) {
      this.source = "";
      this.offset = 0;
      this.seq = 0;
      this.nodes = new Map();
      this.roots = [];
      this.implicitText.clear();
      this.issues = 0;
      this.failedFinalLine = null;
      this.revision += 1;
    } else if (
      this.failedFinalLine &&
      source.length > this.source.length &&
      source.length <= RICH_MAX_SOURCE
    ) {
      this.offset = this.failedFinalLine.offset;
      this.seq = this.failedFinalLine.seq;
      this.issues = this.failedFinalLine.issues;
      this.failedFinalLine = null;
    }
    if (source.length > RICH_MAX_SOURCE) {
      this.sourceTooLong = true;
      return this.snapshot();
    }
    this.sourceTooLong = false;
    this.source = source;
    this.nodes = new Map(this.nodes);

    let end: number;
    while ((end = source.indexOf("\n", this.offset)) !== -1) {
      this.applyLine(source.slice(this.offset, end));
      this.failedFinalLine = null;
      this.offset = end + 1;
    }
    if (complete && this.offset < source.length) {
      const checkpoint = { offset: this.offset, seq: this.seq, issues: this.issues };
      const failed = !this.applyLine(source.slice(this.offset));
      this.failedFinalLine =
        failed && (this.offset === 0 || source[this.offset - 1] === "\n") ? checkpoint : null;
      this.offset = source.length;
    }
    return this.snapshot();
  }

  private snapshot(): RichDocument {
    return {
      nodes: this.nodes,
      roots: this.roots,
      revision: this.revision,
      issues: this.sourceTooLong ? Math.max(1, this.issues) : this.issues,
    };
  }

  private applyLine(line: string): boolean {
    if (!line.trim()) return true;
    try {
      const op: unknown = JSON.parse(line);
      if (!isRecord(op) || !Number.isSafeInteger(op.seq) || Number(op.seq) < 1) {
        throw new Error("sequence");
      }
      const seq = Number(op.seq);
      if (seq <= this.seq) return true;
      this.issues += Math.min(seq - this.seq - 1, RICH_MAX_NODES);
      this.seq = seq;

      if (op.version !== undefined && op.version !== 1) throw new Error("version");
      if (typeof op.id !== "string" || !ID_RE.test(op.id)) throw new Error("id");
      const current = this.nodes.get(op.id);
      const props = this.sanitizeProps(op.props, op.kind as RichAnswerKind);
      if (isRecord(op.style) && props.style === undefined) {
        props.style = this.sanitizeProps(op.style);
      }

      if (op.op === "create") {
        if (
          current ||
          this.nodes.size >= RICH_MAX_NODES ||
          !(RICH_ANSWER_KINDS as readonly string[]).includes(String(op.kind))
        ) {
          throw new Error("component");
        }
        const parent =
          op.parent === undefined || op.parent === "root"
            ? null
            : this.nodes.get(String(op.parent));
        if (op.parent && op.parent !== "root" && !parent) throw new Error("parent");
        if (parent && !CONTAINER_KINDS.includes(parent.kind)) throw new Error("leaf");
        if (parent && this.depth(parent.id) >= RICH_MAX_DEPTH) throw new Error("depth");

        const node: RichNode = {
          id: op.id,
          kind: op.kind as RichAnswerKind,
          props,
          children: [],
        };
        this.nodes.set(node.id, node);
        const index = Number.isInteger(op.index) ? Math.max(0, Number(op.index)) : Infinity;
        if (parent) {
          const children = [...parent.children];
          children.splice(index, 0, node.id);
          this.nodes.set(parent.id, { ...parent, children });
        } else {
          this.roots = [...this.roots];
          this.roots.splice(index, 0, node.id);
        }
        const inline = node.props.children;
        if (Array.isArray(inline) && CONTAINER_KINDS.includes(node.kind)) {
          delete node.props.children;
          this.attachInlineChildren(node.id, inline, this.depth(node.id) + 1);
        }
      } else if (op.op === "append") {
        if (!current || typeof op.text !== "string") throw new Error("text");
        if (TEXT_PROP_KINDS.includes(current.kind)) {
          this.nodes.set(current.id, {
            ...current,
            props: { ...current.props, text: richString(current, "text") + op.text },
          });
        } else if (CONTAINER_KINDS.includes(current.kind)) {
          const existing = this.implicitText.get(current.id);
          const child = existing ? this.nodes.get(existing) : undefined;
          if (child && child.kind === "markdown" && current.children[current.children.length - 1] === existing) {
            this.nodes.set(child.id, {
              ...child,
              props: { ...child.props, text: richString(child, "text") + op.text },
            });
          } else {
            if (this.nodes.size >= RICH_MAX_NODES || this.depth(current.id) >= RICH_MAX_DEPTH) {
              throw new Error("depth");
            }
            const id = this.inlineChildId(current.id, 1);
            this.nodes.set(id, {
              id,
              kind: "markdown",
              props: this.sanitizeProps({ text: op.text }, "markdown"),
              children: [],
            });
            this.nodes.set(current.id, { ...current, children: [...current.children, id] });
            this.implicitText.set(current.id, id);
          }
        } else {
          throw new Error("text");
        }
      } else if (op.op === "patch") {
        if (!current) throw new Error("target");
        this.nodes.set(current.id, { ...current, props: { ...current.props, ...props } });
      } else if (op.op === "remove") {
        if (!current) throw new Error("target");
        const remove = (id: string) => {
          this.nodes.get(id)?.children.forEach(remove);
          this.nodes.delete(id);
          this.implicitText.delete(id);
        };
        remove(current.id);
        for (const [container, child] of this.implicitText) {
          if (!this.nodes.has(child)) this.implicitText.delete(container);
        }
        this.roots = this.roots.filter((id) => id !== current.id);
        for (const [id, node] of this.nodes) {
          if (node.children.includes(current.id)) {
            this.nodes.set(id, { ...node, children: node.children.filter((x) => x !== current.id) });
          }
        }
      } else if (op.op === "move") {
        if (!current) throw new Error("target");
        const parent = op.parent === "root" ? null : this.nodes.get(String(op.parent));
        if (op.parent !== "root" && !parent) throw new Error("parent");
        if (parent && (!CONTAINER_KINDS.includes(parent.kind) || this.descendant(current.id, parent.id))) {
          throw new Error("cycle");
        }
        const height = (id: string): number =>
          1 + Math.max(0, ...(this.nodes.get(id)?.children.map(height) ?? []));
        if ((parent ? this.depth(parent.id) : 0) + height(current.id) > RICH_MAX_DEPTH) {
          throw new Error("depth");
        }
        this.roots = this.roots.filter((id) => id !== current.id);
        for (const [id, node] of this.nodes) {
          if (node.children.includes(current.id)) {
            this.nodes.set(id, { ...node, children: node.children.filter((x) => x !== current.id) });
          }
        }
        const index = Number.isInteger(op.index) ? Math.max(0, Number(op.index)) : Infinity;
        if (parent) {
          const updatedParent = this.nodes.get(parent.id)!;
          const children = [...updatedParent.children];
          children.splice(index, 0, current.id);
          this.nodes.set(updatedParent.id, { ...updatedParent, children });
        } else {
          this.roots = [...this.roots];
          this.roots.splice(index, 0, current.id);
        }
      } else {
        throw new Error("operation");
      }

      this.revision += 1;
      return true;
    } catch {
      this.issues += 1;
      return false;
    }
  }

  private attachInlineChildren(parentId: string, drafts: unknown[], childDepth: number): void {
    const parent = this.nodes.get(parentId);
    if (!parent) return;
    const children = [...parent.children];
    drafts.forEach((draft, offset) => {
      if (
        !isRecord(draft) ||
        !(RICH_ANSWER_KINDS as readonly string[]).includes(String(draft.kind)) ||
        childDepth > RICH_MAX_DEPTH ||
        this.nodes.size >= RICH_MAX_NODES
      ) {
        this.issues += 1;
        return;
      }
      let props: Record<string, unknown>;
      try {
        props = this.sanitizeProps(
          draft.props ?? (typeof draft.text === "string" ? { text: draft.text } : {}),
          draft.kind as RichAnswerKind,
        );
      } catch {
        this.issues += 1;
        return;
      }
      const id: string =
        typeof draft.id === "string" && ID_RE.test(draft.id) && !this.nodes.has(draft.id)
          ? draft.id
          : this.inlineChildId(parentId, offset + 1);
      this.nodes.set(id, { id, kind: draft.kind as RichAnswerKind, props, children: [] });
      children.push(id);
      const nested = Array.isArray(draft.children) ? draft.children : props.children;
      if (Array.isArray(nested) && CONTAINER_KINDS.includes(draft.kind as RichAnswerKind)) {
        delete props.children;
        this.attachInlineChildren(id, nested, childDepth + 1);
      }
    });
    this.nodes.set(parentId, { ...parent, children });
  }

  private inlineChildId(parentId: string, ordinal: number): string {
    for (let attempt = 1; ; attempt += 1) {
      const suffix = attempt === 1 ? `-${ordinal}` : `-${ordinal}-${attempt}`;
      const id = `${parentId.slice(0, 80 - suffix.length)}${suffix}`;
      if (!this.nodes.has(id)) return id;
    }
  }

  private sanitizeProps(v: unknown, kind?: RichAnswerKind): Record<string, unknown> {
    if (v === undefined) return {};
    if (typeof v === "string") {
      if (kind && !TEXT_PROP_KINDS.includes(kind)) throw new Error("props");
      const text = { text: v };
      if (JSON.stringify(text).length > 65_536) throw new Error("props");
      return text;
    }
    if (!isRecord(v) || JSON.stringify(v).length > 65_536) throw new Error("props");
    return Object.fromEntries(
      Object.entries(v).filter(([key]) => !["__proto__", "constructor", "prototype"].includes(key)),
    );
  }

  private descendant(root: string, id: string): boolean {
    return (
      root === id ||
      Boolean(this.nodes.get(root)?.children.some((child) => this.descendant(child, id)))
    );
  }

  private depth(id: string): number {
    for (const node of this.nodes.values()) {
      if (node.children.includes(id)) return 1 + this.depth(node.id);
    }
    return 1;
  }
}

export function richString(node: RichNode, key: string, fallback = ""): string {
  return typeof node.props[key] === "string" ? (node.props[key] as string) : fallback;
}

export function richNumber(node: RichNode, key: string, fallback: number): number {
  const v = node.props[key];
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

export function richOptions(node: RichNode): Array<{ label: string; value: string }> {
  return Array.isArray(node.props.options)
    ? node.props.options
        .slice(0, 100)
        .filter(isRecord)
        .filter((x) => typeof x.label === "string" && typeof x.value === "string")
        .map((x) => ({ label: String(x.label), value: String(x.value) }))
    : [];
}

export function richDefaults(document: RichDocument): Record<string, RichValue> {
  return Object.fromEntries(
    [...document.nodes.values()]
      .filter((n) => ["input", "range", "select", "check", "tabs", "details"].includes(n.kind))
      .map((n) => [
        richString(n, "bind", n.id),
        isRichValue(n.props.default)
          ? n.props.default
          : n.kind === "check" || n.kind === "details"
            ? false
            : n.kind === "range"
              ? richNumber(n, "min", 0)
              : "",
      ]),
  );
}

export function richEvaluate(
  expr: unknown,
  values: RichValues,
  depth = 0,
  resolve?: (id: string) => RichValue | undefined,
): RichValue | undefined {
  if (isRichValue(expr)) return expr;
  if (!isRecord(expr) || depth > 16) return undefined;
  if (typeof expr.ref === "string") {
    return hasOwn(values, expr.ref) ? values[expr.ref] : resolve?.(expr.ref);
  }
  if (!Array.isArray(expr.args) || expr.args.length > 32) return undefined;
  const evalArg = (x: unknown) => richEvaluate(x, values, depth + 1, resolve);

  if (expr.op === "if") {
    if (expr.args.length !== 3) return undefined;
    const cond = evalArg(expr.args[0]);
    return cond === undefined ? undefined : evalArg(expr.args[cond ? 1 : 2]);
  }
  const args = expr.args.map(evalArg);
  if (args.some((x) => x === undefined)) return undefined;
  if (expr.op === "concat") {
    if (args.reduce<number>((sum, arg) => sum + String(arg).length, 0) > 65_536) return undefined;
    return args.join("");
  }
  if (["eq", "lt", "gt", "sub", "div"].includes(String(expr.op)) && args.length !== 2) {
    return undefined;
  }
  if (expr.op === "eq") return args[0] === args[1];
  if (args.length === 0 || args.some((x) => typeof x === "string" && !x.trim())) return undefined;
  const nums = args.map(Number);
  if (!nums.every(Number.isFinite)) return undefined;
  let result: number;
  switch (expr.op) {
    case "add":
      result = nums.reduce((a, b) => a + b, 0);
      break;
    case "mul":
      result = nums.reduce((a, b) => a * b, 1);
      break;
    case "sub":
      result = nums[0] - nums[1];
      break;
    case "div":
      result = nums[0] / nums[1];
      break;
    case "min":
      result = Math.min(...nums);
      break;
    case "max":
      result = Math.max(...nums);
      break;
    case "lt":
      return nums[0] < nums[1];
    case "gt":
      return nums[0] > nums[1];
    default:
      return undefined;
  }
  return Number.isFinite(result) ? result : undefined;
}

export function richResolvedValues(document: RichDocument, edited: RichValues = {}): RichValues {
  const values: Record<string, RichValue | undefined> = {
    ...richDefaults(document),
    ...edited,
  };
  const visiting = new Set<string>();
  const resolve = (id: string): RichValue | undefined => {
    if (hasOwn(values, id)) return values[id];
    if (visiting.has(id) || visiting.size >= RICH_MAX_DEPTH) return undefined;
    const node = document.nodes.get(id);
    if (!node || !["stat", "text", "heading"].includes(node.kind)) return undefined;
    visiting.add(id);
    const result = richEvaluate(node.props.value ?? node.props.text, values, 0, resolve);
    visiting.delete(id);
    Object.defineProperty(values, id, { value: result, enumerable: true, configurable: true });
    return result;
  };
  for (const node of document.nodes.values()) resolve(node.id);
  return values;
}

export function richValue(node: RichNode, values: RichValues): RichValue | undefined {
  return richEvaluate(node.props.value ?? node.props.text ?? "", values);
}

export function richLabel(node: RichNode, values: RichValues): string {
  const result = richValue(node, values);
  return result === undefined
    ? "—"
    : richString(node, "prefix") + String(result) + richString(node, "suffix");
}

export function richCalculationUnavailable(node: RichNode, values: RichValues): boolean {
  if (["stat", "text", "heading"].includes(node.kind)) return richValue(node, values) === undefined;
  return (
    node.kind === "chart" &&
    Array.isArray(node.props.data) &&
    node.props.data.some((item) => {
      if (!isRecord(item)) return true;
      const result = richEvaluate(item.value, values);
      return (
        result === undefined ||
        (typeof result === "string" && !result.trim()) ||
        !Number.isFinite(Number(result))
      );
    })
  );
}

export function richAction(node: RichNode, values: RichValues): Record<string, RichValue> {
  const action = node.props.set;
  if (!isRecord(action)) return {};
  const changes: Record<string, RichValue> = {};
  for (const [key, expr] of Object.entries(action)
    .filter(([key]) => ID_RE.test(key))
    .slice(0, 100)) {
    const result = richEvaluate(expr, values);
    if (result === undefined) return {};
    Object.defineProperty(changes, key, { value: result, enumerable: true, configurable: true });
  }
  return changes;
}

export function richSendText(node: RichNode, values: RichValues): string | undefined {
  if (node.kind !== "button" && node.kind !== "form") return undefined;
  const text = richEvaluate(node.props.send, values);
  return typeof text === "string" && text.trim() && text.length <= 16_000 ? text.trim() : undefined;
}

export function richMarkdown(node: RichNode): string | null {
  const text = richString(node, "text");
  const fenced = (language: string) => {
    const fence = "`".repeat(
      Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)),
    );
    return `${fence}${language}\n${text}\n${fence}`;
  };
  if (node.kind === "markdown") return text;
  if (node.kind === "code") return fenced(richString(node, "language").replace(/[^\w+-]/g, ""));
  if (node.kind === "diagram") return fenced("mermaid");
  if (node.kind === "math") return `$$\n${text}\n$$`;
  if (["image", "video", "audio"].includes(node.kind)) {
    const src = richString(node, "src").replace(/[\n\r<>]/g, "");
    const alt = richString(node, "alt").replace(/[\[\]\\\n\r]/g, "");
    return src ? `![${alt}](<${src}>)` : "";
  }
  return null;
}

export function richChart(
  node: RichNode,
  values: RichValues,
): Array<{ label: string; value: number }> {
  return Array.isArray(node.props.data)
    ? node.props.data
        .slice(0, 100)
        .filter(isRecord)
        .map((item) => ({
          label: typeof item.label === "string" ? item.label : "",
          value: Number(richEvaluate(item.value, values)),
        }))
        .filter((item) => Number.isFinite(item.value))
    : [];
}

export function richLinePlot(
  data: Array<{ label: string; value: number }>,
  width: number,
  options: Record<string, unknown> = {},
) {
  const num = (key: string, fallback: number) =>
    typeof options[key] === "number" && Number.isFinite(options[key])
      ? (options[key] as number)
      : fallback;
  const w = Math.max(180, width);
  const height = Math.max(80, num("height", 220));
  const top = Math.max(0, num("top", 28));
  const bottom = height - Math.max(0, num("bottom", 28));
  let min = data.length ? Math.min(...data.map((item) => item.value)) : 0;
  let max = data.length ? Math.max(...data.map((item) => item.value)) : 1;
  if (options.includeZero === true) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  const pad = (max - min || Math.abs(max) * 0.05 || 1) * 0.1;
  min = num("yMin", min - pad);
  max = num("yMax", max + pad);
  if (max <= min) max = min + 1;
  const scale = Math.max(Math.abs(min), Math.abs(max), 1);
  const span = max / scale - min / scale;
  const y = (v: number) => bottom - ((v / scale - min / scale) / span) * (bottom - top);
  const tickCount = Math.max(2, Math.min(50, Math.round(num("ticks", 4))));
  const tickStep = (max - min) / (tickCount - 1);
  const decimals = Math.max(
    0,
    Math.min(12, num("decimals", Math.ceil(-Math.log10(tickStep)) + 1)),
  );
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const val = min + tickStep * i;
    return {
      value: val,
      y: y(val),
      label: Number(val.toFixed(decimals)).toLocaleString(undefined, {
        maximumFractionDigits: decimals,
      }),
    };
  });
  const left = Math.max(
    0,
    num("left", Math.max(...ticks.map((tick) => tick.label.length * 7)) + 12),
  );
  const right = Math.max(0, num("right", 20));
  const pointSpace = (w - left - right) / Math.max(1, data.length);
  const longest = Math.max(1, ...data.map((item) => String(item.value).length));
  const labelWidth = Math.max(
    1,
    ...data.map((item) =>
      Array.from(item.label).reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 12 : 7), 0),
    ),
  );
  const labelStep = Math.max(1, Math.ceil((labelWidth + 12) / Math.max(1, pointSpace)));
  return {
    width: w,
    height,
    labelY: height - 6,
    labels: data.flatMap((item, i) =>
      options.showLabels === false || i % labelStep !== 0
        ? []
        : [{ label: item.label, x: left + (i + 0.5) * pointSpace }],
    ),
    left,
    right,
    min,
    max,
    ticks,
    points: data.map((item, i) => ({
      ...item,
      x: left + (i + 0.5) * pointSpace,
      y: y(item.value),
    })),
    showValues:
      typeof options.showValues === "boolean"
        ? options.showValues
        : longest * 8 + 16 <= pointSpace,
  };
}

export function richRange(
  node: RichNode,
  current: unknown,
): { min: number; max: number; step: number; value: number } {
  const min = richNumber(node, "min", 0);
  const max = Math.max(min + 1, richNumber(node, "max", 100));
  const step = Math.max(Number.EPSILON, richNumber(node, "step", 1));
  const n = Number(current);
  return {
    min,
    max,
    step,
    value: Math.min(max, Math.max(min, Number.isFinite(n) ? n : min)),
  };
}

/** Upstream `packages/maker-shared/src/richAnswer.ts:1105-1118`: strictly forbids `data:` / `javascript:`. */
export function richSafeMediaUrl(raw: string): string | null {
  const src = raw.trim();
  if (!src || /[\r\n]/.test(src)) return null;
  const allowed = /^(https?|file|xdt-(?:file|image|video|audio)|cindy-media):\/\//i.exec(src);
  if (/^[a-zA-Z][\w+.-]*:/.test(src) && !/^[a-zA-Z]:[\\/]/.test(src) && !allowed) {
    return null;
  }
  return allowed ? allowed[1].toLowerCase() + src.slice(allowed[1].length) : src;
}

export function richMediaSource(node: RichNode): string | null {
  return richSafeMediaUrl(richString(node, "src"));
}

/** Port of upstream `packages/maker-shared/src/richAnswer.ts:1025-1075`: plain Markdown/text projection for copy. */
export function richAnswerText(source: string): string {
  return splitRichAnswer(source)
    .map((part) => {
      if (part.kind === "markdown") return part.source;
      const doc = new RichAnswerStream().update(part.source, true);
      const values = richResolvedValues(doc);
      const visit = (id: string): string => {
        const node = doc.nodes.get(id);
        if (!node) return "";
        const md = richMarkdown(node);
        if (md !== null) {
          return md + (richString(node, "caption") ? `\n${richString(node, "caption")}` : "");
        }
        if (node.children.length) {
          return [richString(node, "label"), ...node.children.map(visit)]
            .filter(Boolean)
            .join("\n\n");
        }
        if (node.kind === "svg") return richString(node, "label", richString(node, "alt"));
        if (node.kind === "heading") return `### ${richLabel(node, values)}`;
        if (node.kind === "icon") {
          return [richString(node, "label"), richString(node, "text")].filter(Boolean).join("\n");
        }
        if (node.kind === "text") return richLabel(node, values);
        if (node.kind === "divider") return "---";
        if (node.kind === "stat") return `${richString(node, "label")}: ${richLabel(node, values)}`;
        if (node.kind === "chart") {
          return [
            richString(node, "label"),
            ...richChart(node, values).map((item) => `${item.label}: ${item.value}`),
          ].join("\n");
        }
        const current = values[richString(node, "bind", node.id)];
        if (node.kind === "check") {
          return `${current ? "☑" : "☐"} ${richString(node, "label", richString(node, "text"))}`;
        }
        return richString(node, "label") + (current === undefined ? "" : `: ${current}`);
      };
      return doc.roots.map(visit).filter(Boolean).join("\n\n");
    })
    .join("\n\n");
}

