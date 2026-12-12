import { expect, test } from "nsh/test";
import { setAppLocale } from "../i18n";
import { stampCompletion } from "../state/app/soloTurnActions";
import { parseToolDiffLines, toolDiffStats, toolRowVerbKey } from "../features/solo/ToolCallCard";
import {
  explorationKind,
  hasWorkContent,
  pureExplorationCounts,
  workGroupSummary,
} from "../features/solo/workGroupModel";
import type { SoloMessage, SoloToolCall } from "../transport/types";
import { fillTemplate, formatDuration } from "../utils/duration";

const tool = (id: string, name: string): SoloToolCall => ({ id, name, summary: "", output: "", expanded: false });
const assistant = (over: Partial<SoloMessage>): SoloMessage => ({
  id: "a1",
  sessionId: "s1",
  role: "assistant",
  content: "",
  createdAt: 1_000_000,
  ...over,
});

// Upstream packages/maker-shared/src/messageRender.ts formatDuration + usageDetails.duration* long format.
test("work group duration format matches upstream formatDuration", () => {
  expect(formatDuration(0)).toBe("1s");
  expect(formatDuration(12_400)).toBe("12s");
  expect(formatDuration(180_000)).toBe("3m");
  expect(formatDuration(185_000)).toBe("3m 5s");
  expect(formatDuration(2 * 3_600_000 + 5 * 60_000)).toBe("2h 5m");
  expect(formatDuration(26 * 3_600_000)).toBe("1d 2h 0m");
  expect(fillTemplate("已工作 {duration}", { duration: "3m" })).toBe("已工作 3m");
  expect(fillTemplate("{a}-{missing}", { a: 1 })).toBe("1-{missing}");
});

// Upstream WorkGroupBlock summary: working / worked {duration} / workDetails (+ pure exploration counts).
test("work group summary, exploration counts and completion stamp", () => {
  setAppLocale("zh-CN");
  expect(explorationKind("Read")).toBe("read");
  expect(explorationKind("Grep")).toBe("search");
  expect(explorationKind("list_dir")).toBe("list");
  expect(explorationKind("Bash")).toBe(null);
  expect(pureExplorationCounts([tool("1", "Read"), tool("2", "Read"), tool("3", "Glob")])).toEqual({ read: 2, search: 1, list: 0 });
  expect(pureExplorationCounts([tool("1", "Read"), tool("2", "Bash")])).toBe(null);
  expect(pureExplorationCounts([])).toBe(null);

  expect(hasWorkContent(assistant({}))).toBe(false);
  expect(hasWorkContent(assistant({ thinking: "plan" }))).toBe(true);
  expect(hasWorkContent(assistant({ toolCalls: [tool("1", "Bash")] }))).toBe(true);

  expect(workGroupSummary(assistant({ streaming: true, toolCalls: [tool("1", "Read")] }))).toBe("正在工作…");
  expect(workGroupSummary(assistant({ toolCalls: [tool("1", "Bash")] }))).toBe("工作过程");
  expect(workGroupSummary(assistant({ completedAt: 1_012_000, toolCalls: [tool("1", "Bash")] }))).toBe("已工作 12s");
  expect(
    workGroupSummary(assistant({ completedAt: 1_065_000, toolCalls: [tool("1", "Read"), tool("2", "Grep")] })),
  ).toBe("已工作 1m 5s · 读取 1 个文件 · 搜索 1 次");

  // Streaming -> done stamps completedAt once; non-transitions and user rows are untouched.
  const done = stampCompletion(assistant({ streaming: true }), assistant({ streaming: false }));
  expect(typeof done.completedAt).toBe("number");
  const kept = stampCompletion(assistant({ streaming: true }), assistant({ streaming: false, completedAt: 5 }));
  expect(kept.completedAt).toBe(5);
  expect(stampCompletion(assistant({}), assistant({})).completedAt).toBe(undefined);
  const user = assistant({ role: "user", streaming: true });
  expect(stampCompletion(user, { ...user, streaming: false }).completedAt).toBe(undefined);
});

// Upstream AgentActionRow: verb per tool family + `+add -del` stats from the edit diff.
test("compact tool row verbs and diff stats", () => {
  expect(toolRowVerbKey("Bash")).toBe("solo.tool.verb.ran");
  expect(toolRowVerbKey("Edit")).toBe("solo.tool.verb.edited");
  expect(toolRowVerbKey("Write")).toBe("solo.tool.verb.created");
  expect(toolRowVerbKey("Read")).toBe("solo.tool.verb.read");
  expect(toolRowVerbKey("Grep")).toBe("solo.tool.verb.searched");
  expect(toolRowVerbKey("list_dir")).toBe("solo.tool.verb.listed");
  expect(toolRowVerbKey("WebFetch")).toBe("solo.tool.verb.fetched");
  expect(toolRowVerbKey("mcp__x__y")).toBe("solo.tool.verb.used");
  expect(toolDiffStats(parseToolDiffLines("@@ -1 +1 @@\n-a\n+b\n+c"))).toEqual({ add: 2, del: 1 });
  expect(toolDiffStats(null)).toBe(null);
});
