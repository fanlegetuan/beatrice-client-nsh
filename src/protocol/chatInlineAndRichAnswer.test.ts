import { expect, test } from "nsh/test";
import { BeatriceStore } from "beatrice-native";
import {
  MESSAGE_LINK_LABEL_MAX,
  buildProjectDeepLink,
  buildSessionDeepLink,
  buildSessionMessageDeepLink,
  buildSettingsDeepLink,
  clipBareHttpAutolink,
  compactMessageLinkLabel,
  findLinkifyMatches,
  parseProjectDeepLinkHref,
  parseSessionDeepLinkHref,
  parseSettingsDeepLinkHref,
  projectDisplayName,
  sentAgentReferenceDisplayLabel,
  splitUserMessageInlineSegments,
  strictEncodeURIComponent,
  stripAgentReferenceSpans,
  stripMarkdownCodeSpansAndFences,
  type AgentInputReference,
} from "../components/chat/inlineChipsModel";
import {
  RichAnswerStream,
  buildRichLineChartSvgDataUri,
  buildRichVectorSvgDataUri,
  hasRichAnswer,
  richAction,
  richAnswerText,
  richCalculationUnavailable,
  richChart,
  richColor,
  richEvaluate,
  richLabel,
  richLinePlot,
  richMediaSource,
  richResolvedValues,
  richSafeMediaUrl,
  richSendText,
  richVector,
  richVisualStyle,
  splitRichAnswer,
  type RichPalette,
} from "../components/chat/richAnswerModel";
import {
  hydrateRealAccountState,
  persistRealAccountState,
  setActivePersistenceOwner,
} from "../state/persistence";
import {
  hydrateRichAnswerState,
  patchRichAnswerValues,
  resetRichAnswerState,
  richAnswerStateMap,
} from "../state/richAnswerStore";
import type { SoloMessage, SoloSessionItem, SoloWorkspaceItem } from "../transport/types";

const TEST_PALETTE: RichPalette = {
  primary: "#111111",
  secondary: "#666666",
  tertiary: "#999999",
  success: "#16a34a",
  warning: "#d97706",
  danger: "#dc2626",
  border: "#e5e7eb",
};

test("M2 Batch 6b deep link builders & parsers support beatrice://, cindy://, xdt-maker:// and RFC 3986 encoding", () => {
  expect(buildSessionDeepLink("sess-1")).toBe("beatrice://session/sess-1");
  expect(buildSessionMessageDeepLink("sess-1", "msg-9")).toBe("beatrice://session/sess-1?message=msg-9");
  expect(strictEncodeURIComponent("a(b)!'*")).toBe("a%28b%29%21%27%2A");
  expect(buildProjectDeepLink("/Users/dev/app (v2)")).toBe("beatrice://project/%2FUsers%2Fdev%2Fapp%20%28v2%29");
  expect(buildSettingsDeepLink("builtin-tools")).toBe("beatrice://settings/builtin-tools");

  // All 3 schemes decode cleanly
  expect(parseSessionDeepLinkHref("beatrice://session/s1?message=m2")).toEqual({
    sessionId: "s1",
    messageClientId: "m2",
  });
  expect(parseSessionDeepLinkHref("cindy://session/s2/")).toEqual({
    sessionId: "s2",
    messageClientId: null,
  });
  expect(parseSessionDeepLinkHref("xdt-maker://session/s3?foo=1&message=m9#frag")).toEqual({
    sessionId: "s3",
    messageClientId: "m9",
  });
  expect(parseSessionDeepLinkHref("https://example.com/session/s1")).toBeNull();

  // Project links
  expect(parseProjectDeepLinkHref("beatrice://project/awb%3A%2F%2Fbeatrice-client-nsh")).toEqual({
    workingDir: "awb://beatrice-client-nsh",
  });
  expect(projectDisplayName("awb://beatrice-client-nsh/")).toBe("beatrice-client-nsh");
  expect(projectDisplayName("C:\\Users\\dev\\repo\\")).toBe("repo");

  // Settings links including upstream settings-link/ prefix
  expect(parseSettingsDeepLinkHref("beatrice://settings-link/computer-use")).toEqual({
    tab: "computer-use",
    section: undefined,
  });
  expect(parseSettingsDeepLinkHref("cindy://settings/appearance")).toEqual({
    tab: "appearance",
    section: undefined,
  });
  expect(parseSettingsDeepLinkHref("/settings?tab=providers&section=openai")).toEqual({
    tab: "providers",
    section: "openai",
  });
});

test("M2 Batch 6b userMessageLinkify clips URL prose/CJK/markdown wrappers and extracts deep-link chips", () => {
  expect(clipBareHttpAutolink("https://example.com/path),")).toBe("https://example.com/path".length);
  expect(clipBareHttpAutolink("https://example.com/a(1)")).toBe("https://example.com/a(1)".length);
  expect(
    clipBareHttpAutolink("https://example.com/283(base,OPEN)**", { prefix: "**" }),
  ).toBe("https://example.com/283".length);
  expect(clipBareHttpAutolink("https://example.com/docs。继续")).toBe("https://example.com/docs".length);

  const sample =
    "看 [主\\[计划\\]](beatrice://session/sess-1) 和 beatrice://project/awb%3A%2F%2Frepo 以及 beatrice://settings-link/computer-use 参考 https://docs.example.com/a，截图 /tmp/shot.png";
  const matches = findLinkifyMatches(sample);
  expect(matches.map((m) => m.kind)).toEqual(["session", "project", "settings", "url", "img"]);
  expect(matches[0].kind === "session" ? matches[0].label : "").toBe("主[计划]");
  expect(matches[3].text).toBe("https://docs.example.com/a");
  expect(matches[4].text).toBe("/tmp/shot.png");

  const segs = splitUserMessageInlineSegments(sample);
  expect(segs.filter((s) => s.kind !== "text").length).toBe(5);
});

test("M2 Batch 6b SentAgentReferenceChip display labels cover all 6 reference kinds and 240-char cap", () => {
  const longText = "A".repeat(MESSAGE_LINK_LABEL_MAX + 25);
  expect(compactMessageLinkLabel(longText).length).toBe(MESSAGE_LINK_LABEL_MAX);
  expect(compactMessageLinkLabel(longText).endsWith("…")).toBe(true);

  const fb = { messageFallback: "Quoted message", sessionFallback: "A session" };
  const refs: AgentInputReference[] = [
    { kind: "message", start: 0, end: 1, href: "beatrice://session/s1?message=m1", sessionId: "s1", messageClientId: "m1", text: longText },
    { kind: "message", start: 0, end: 1, href: "beatrice://session/s1?message=m2", sessionId: "s1", messageClientId: "m2" },
    { kind: "session", start: 0, end: 1, href: "beatrice://session/s1", sessionId: "s1" },
    { kind: "project", start: 0, end: 1, href: "beatrice://project/repo", name: "Repo", workingDir: "/repo" },
    { kind: "browser-tab", start: 0, end: 1, href: "https://ex.com", tabId: "t1", title: "Docs", url: "https://ex.com" },
    { kind: "desktop-window", start: 0, end: 1, href: "win://1", windowId: 1, pid: 2, appName: "Terminal" },
    { kind: "plugin-resource", start: 0, end: 1, href: "res://1", tool: "fs", resourceId: "r1", pluginName: "Drive", label: "Q4 Plan" },
  ];
  expect(sentAgentReferenceDisplayLabel(refs[0], fb).length).toBe(MESSAGE_LINK_LABEL_MAX);
  expect(sentAgentReferenceDisplayLabel(refs[1], fb)).toBe("Quoted message");
  expect(sentAgentReferenceDisplayLabel(refs[2], fb)).toBe("A session");
  expect(sentAgentReferenceDisplayLabel(refs[3], fb)).toBe("Repo");
  expect(sentAgentReferenceDisplayLabel(refs[4], fb)).toBe("Docs");
  expect(sentAgentReferenceDisplayLabel(refs[5], fb)).toBe("Terminal");
  expect(sentAgentReferenceDisplayLabel(refs[6], fb)).toBe("Q4 Plan");
});

test("M2 Batch 6b RichAnswerStream parses streaming cindy-ui fences, evaluates safe expressions, and guards cycles/colors/SVGs", () => {
  const md = [
    "Intro text",
    "",
    "```cindy-ui",
    JSON.stringify({
      seq: 1,
      op: "create",
      id: "root",
      kind: "stack",
      props: {
        children: [
          { id: "qty", kind: "range", props: { bind: "qty", label: "Qty", min: 1, max: 10, default: 3 } },
          { id: "total", kind: "stat", props: { label: "Total", value: { op: "mul", args: [{ ref: "qty" }, 20] } } },
          { id: "btn", kind: "button", props: { label: "Double", set: { qty: { op: "mul", args: [{ ref: "qty" }, 2] } } } },
          {
            id: "sendBtn",
            kind: "button",
            props: {
              label: "Confirm",
              send: { op: "concat", args: ["Order ", { ref: "qty" }, " items totaling ", { ref: "total" }] },
            },
          },
        ],
      },
    }),
    "```",
    "Outro",
  ].join("\n");

  expect(hasRichAnswer(md)).toBe(true);
  const parts = splitRichAnswer(md);
  expect(parts.map((p) => p.kind)).toEqual(["markdown", "rich", "markdown"]);
  expect(parts[1].complete).toBe(true);

  const stream = new RichAnswerStream();
  const doc = stream.update(parts[1].source, true);
  expect(doc.issues).toBe(0);
  expect(doc.roots).toEqual(["root"]);

  const vals = richResolvedValues(doc, {});
  expect(vals.qty).toBe(3);
  expect(vals.total).toBe(60);

  const btnNode = doc.nodes.get("btn")!;
  const patch = richAction(btnNode, vals);
  expect(patch.qty).toBe(6);

  const updatedVals = richResolvedValues(doc, patch);
  expect(updatedVals.total).toBe(120);
  expect(richLabel(doc.nodes.get("total")!, updatedVals)).toBe("120");
  expect(richSendText(doc.nodes.get("sendBtn")!, updatedVals)).toBe("Order 6 items totaling 120");

  // Cycle detection marks calculation unavailable instead of recursing forever
  const cycleStream = new RichAnswerStream();
  const cycleDoc = cycleStream.update(
    [
      JSON.stringify({ seq: 1, op: "create", id: "a", kind: "stat", props: { value: { ref: "b" } } }),
      JSON.stringify({ seq: 2, op: "create", id: "b", kind: "stat", props: { value: { ref: "a" } } }),
    ].join("\n"),
    true,
  );
  const cycleVals = richResolvedValues(cycleDoc, {});
  expect(richCalculationUnavailable(cycleDoc.nodes.get("a")!, cycleVals)).toBe(true);
  expect(richEvaluate({ op: "div", args: [10, 0] }, {})).toBeUndefined();

  // Arbitrary hex/CSS colors are rejected; only Beatrice theme palette roles resolve
  expect(richColor("#ff00ff", TEST_PALETTE)).toBeUndefined();
  expect(richColor("danger", TEST_PALETTE)).toBe("#dc2626");
  const vis = richVisualStyle(
    { props: { style: { color: "success", fontSize: 18, padding: 12 } } },
    TEST_PALETTE,
  );
  expect(vis.color).toBe("#16a34a");
  expect(vis.fontSize).toBe(18);

  // Media URL guard blocks javascript: / data:text/html
  expect(richMediaSource({ id: "m1", kind: "image", props: { src: "javascript:alert(1)" }, children: [] })).toBeNull();
  expect(richMediaSource({ id: "m2", kind: "image", props: { src: "https://example.com/a.png" }, children: [] })).toBe(
    "https://example.com/a.png",
  );

  // Sanitized SVG & Line Chart data URIs
  const vec = richVector(
    {
      props: {
        width: 200,
        height: 100,
        shapes: [{ type: "rect", x: 10, y: 10, width: 50, height: 30, fill: "primary" }],
      },
    },
    TEST_PALETTE,
  );
  const svgUri = buildRichVectorSvgDataUri(vec, TEST_PALETTE.primary);
  expect(svgUri.startsWith("data:image/svg+xml;utf8,")).toBe(true);
  expect(decodeURIComponent(svgUri)).toContain("<rect");

  const chartData = richChart(
    {
      id: "c1",
      kind: "chart",
      props: { variant: "line", data: [{ label: "D1", value: 10 }, { label: "D2", value: 25 }] },
      children: [],
    },
    {},
  );
  const plot = richLinePlot(chartData, 400, {});
  const lineUri = buildRichLineChartSvgDataUri({
    ...plot,
    showGrid: true,
    showPoints: true,
    strokeWidth: 2,
    pointRadius: 3,
    lineColor: TEST_PALETTE.primary,
    gridColor: TEST_PALETTE.border,
    axisColor: TEST_PALETTE.secondary,
    valueColor: TEST_PALETTE.primary,
  });
  expect(decodeURIComponent(lineUri)).toContain("<polyline");
});

test("M2 Batch 6b RichAnswer view-state isolates accounts on reload and SQLite preserves agentReferences", async () => {
  const acctA = "https://cp.test::rich-user-a";
  const acctB = "https://cp.test::rich-user-b";

  resetRichAnswerState();
  setActivePersistenceOwner(acctA);
  patchRichAnswerValues("sess-1:msg-1:rich-0", { activeTab: "tab-metrics", auditReady: false });
  expect(richAnswerStateMap()["sess-1:msg-1:rich-0"]?.activeTab).toBe("tab-metrics");

  // Logout wipes memory; account B must NOT inherit account A's RichAnswer state
  resetRichAnswerState();
  expect(Object.keys(richAnswerStateMap()).length).toBe(0);
  setActivePersistenceOwner(acctB);
  await hydrateRichAnswerState(acctB);
  expect(richAnswerStateMap()["sess-1:msg-1:rich-0"]).toBeUndefined();

  // Switching back to account A restores persisted RichAnswer state
  resetRichAnswerState();
  setActivePersistenceOwner(acctA);
  await hydrateRichAnswerState(acctA);
  expect(richAnswerStateMap()["sess-1:msg-1:rich-0"]?.activeTab).toBe("tab-metrics");
  expect(richAnswerStateMap()["sess-1:msg-1:rich-0"]?.auditReady).toBe(false);
  resetRichAnswerState();
  setActivePersistenceOwner(null);

  // SQLite cold-restart persistence round-trips SoloMessage.agentReferences
  const store = BeatriceStore.openPath(":memory:");
  const ws: SoloWorkspaceItem[] = [
    { id: "ws-1", name: "repo", kind: "awb", rootUri: "awb://repo", updatedAt: 1 },
  ];
  const sessList: SoloSessionItem[] = [
    {
      id: "sess-ref",
      workspaceId: "ws-1",
      title: "Ref Persist",
      engine: "claude-code",
      model: "claude-sonnet-4-6",
      permissionMode: "default",
      updatedAt: 2000,
    },
  ];
  const refMsg: SoloMessage = {
    id: "msg-ref-1",
    sessionId: "sess-ref",
    role: "user",
    content: "Inspect this tab",
    agentReferences: [
      {
        kind: "browser-tab",
        start: 0,
        end: 0,
        href: "https://docs.example.com",
        tabId: "t-9",
        title: "API Spec",
        url: "https://docs.example.com",
      },
    ],
    createdAt: 2000,
  };
  persistRealAccountState(acctA, store, sessList, { "sess-ref": [refMsg] });
  const hydrated = await hydrateRealAccountState(acctA, store, ws);
  expect(hydrated).not.toBeNull();
  const loaded = hydrated!.messagesBySession["sess-ref"][0];
  expect(loaded.agentReferences?.length).toBe(1);
  expect(loaded.agentReferences?.[0].kind).toBe("browser-tab");
});

test("M2 Batch 6b audit regressions: malformed %ZZ URIs, data: SVG block, richAnswerText, code-fence deep link exclusion, underscore boundary, and per-field merge", async () => {
  // 1. Malformed URI encoding, #hash stripping, and /settings path boundary never throw
  expect(parseSettingsDeepLinkHref("beatrice://settings?tab=%ZZ")).toBeNull();
  expect(parseSettingsDeepLinkHref("beatrice://settings/%E0%A4%A")).toBeNull();
  expect(parseSettingsDeepLinkHref("beatrice://settings/appearance#theme")).toEqual({
    tab: "appearance",
    section: undefined,
  });
  expect(parseSettingsDeepLinkHref("/settings-other?tab=foo")).toBeNull();
  expect(parseSettingsDeepLinkHref("/settings#sec")).toEqual({
    tab: "builtin-tools",
    section: undefined,
  });

  // 2. richMediaSource / richSafeMediaUrl forbid data: SVG XSS & javascript:
  expect(richSafeMediaUrl("data:image/svg+xml,<svg onload=alert(1)>")).toBeNull();
  expect(richSafeMediaUrl("data://image/png;base64,AAAA")).toBeNull();
  expect(richSafeMediaUrl("https://cdn.example.com/cover.png")).toBe("https://cdn.example.com/cover.png");
  expect(
    richMediaSource({
      id: "x",
      kind: "image",
      props: { src: "data:image/svg+xml,<svg onload=1>" },
      children: [],
    }),
  ).toBeNull();

  // 3. richAnswerText projects human-readable Markdown instead of raw cindy-ui NDJSON
  const richMd = [
    "Intro",
    "```cindy-ui",
    JSON.stringify({
      seq: 1,
      op: "create",
      id: "s1",
      kind: "stack",
      props: {
        children: [
          { id: "st", kind: "stat", props: { label: "Score", value: "98%" } },
          { id: "ck", kind: "check", props: { bind: "ok", label: "Verified", default: true } },
        ],
      },
    }),
    "```",
  ].join("\n");
  const copied = richAnswerText(richMd);
  expect(copied).toContain("Score: 98%");
  expect(copied).toContain("☑ Verified");
  expect(copied).not.toContain('"op":"create"');

  // 4. stripMarkdownCodeSpansAndFences prevents live chips from fenced/inline code examples
  const withCode =
    "示例 `beatrice://session/fake-inline`\n```md\nbeatrice://session/fake-fence\n```\n正文 beatrice://session/real-1";
  const liveMatches = findLinkifyMatches(stripMarkdownCodeSpansAndFences(withCode)).filter(
    (m) => m.kind === "session",
  );
  expect(liveMatches.length).toBe(1);
  expect(liveMatches[0].href).toBe("beatrice://session/real-1");

  // 5. clipBareHttpAutolink respects intra-word underscores & strips dangling open brackets
  expect(clipBareHttpAutolink("https://example.com/a_b_", { prefix: "_" })).toBe(
    "https://example.com/a_b".length,
  );
  expect(clipBareHttpAutolink("https://example.com/path(")).toBe(
    "https://example.com/path".length,
  );

  // 6. stripAgentReferenceSpans strips exact persisted spans without duplicating text
  const stripped = stripAgentReferenceSpans("请看 [Repo](beatrice://project/r) 的变更", [
    {
      kind: "project",
      start: 3,
      end: 31,
      href: "beatrice://project/r",
      name: "Repo",
      workingDir: "/r",
    },
  ]);
  expect(stripped).toBe("请看 的变更");

  // 7. hydrateRichAnswerState merges per-field when a live edit arrives while hydration is in flight
  const owner = "https://cp.test::rich-merge";
  resetRichAnswerState();
  setActivePersistenceOwner(owner);
  patchRichAnswerValues("k1", { fieldA: "persisted", fieldB: 10 });
  resetRichAnswerState();
  const hydratePromise = hydrateRichAnswerState(owner);
  // Simulate live edit to fieldB before cold hydration resolves
  patchRichAnswerValues("k1", { fieldB: 20 });
  await hydratePromise;
  expect(richAnswerStateMap().k1?.fieldA).toBe("persisted");
  expect(richAnswerStateMap().k1?.fieldB).toBe(20);
  resetRichAnswerState();
  setActivePersistenceOwner(null);
});

