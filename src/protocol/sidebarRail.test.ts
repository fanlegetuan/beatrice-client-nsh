import { expect, test } from "nsh/test";
import { pinnedTileLabel, resolveLeftSidebarDrag } from "../components/sidebar/railModel";
import {
  LEFT_SIDEBAR_RAIL_WIDTH,
  leftSidebarRail,
  leftSidebarWidth,
  setLeftSidebarRail,
  setLeftSidebarWidth,
} from "../state/appStore";

// Upstream RailNav pinnedTileLabel: Latin first word (≥2) up to 7 chars, otherwise first 4 chars.
test("rail pinned tile label matches upstream pinnedTileLabel", () => {
  expect(pinnedTileLabel("  Refactor the parser")).toBe("Refacto");
  expect(pinnedTileLabel("v2.1-hotfix notes")).toBe("v2.1-ho");
  expect(pinnedTileLabel("修复登录页面问题")).toBe("修复登录");
  expect(pinnedTileLabel("A 计划")).toBe("A 计划");
  expect(pinnedTileLabel("")).toBe("");
});

// Upstream useSidebarResize / useHorizontalResize: <120 enters the 78px rail, ≥120 leaves it, 180–480 clamp.
test("left sidebar drag enters and leaves rail mode at the 120px threshold", () => {
  setLeftSidebarRail(false);
  setLeftSidebarWidth(300);
  expect(leftSidebarWidth()).toBe(300);
  expect(LEFT_SIDEBAR_RAIL_WIDTH).toBe(78);

  setLeftSidebarWidth(100);
  expect(leftSidebarRail()).toBe(true);
  expect(leftSidebarWidth()).toBe(300); // expanded width kept for leaving rail
  setLeftSidebarWidth(78);
  expect(leftSidebarRail()).toBe(true);

  setLeftSidebarWidth(130);
  expect(leftSidebarRail()).toBe(false);
  expect(leftSidebarWidth()).toBe(180);
  setLeftSidebarWidth(900);
  expect(leftSidebarWidth()).toBe(480);
  setLeftSidebarWidth(Number.NaN);
  expect(leftSidebarWidth()).toBe(480);
  setLeftSidebarWidth(260);
});

test("resolveLeftSidebarDrag is the pure rail rule", () => {
  expect(resolveLeftSidebarDrag(119)).toEqual({ rail: true, width: null });
  expect(resolveLeftSidebarDrag(120)).toEqual({ rail: false, width: 180 });
  expect(resolveLeftSidebarDrag(333.4)).toEqual({ rail: false, width: 333 });
  expect(resolveLeftSidebarDrag(Number.POSITIVE_INFINITY)).toBe(null);
});
