import { expect, test } from "nsh/test";
import {
  bottomScrollOffset,
  distanceFromBottom,
  jumpChipActionOnScroll,
  resolveNearBottomOnScroll,
} from "../features/solo/scrollFollowModel";

// Port of upstream components/chat/autoFollowIntent.ts resolveNearBottomOnScroll + MessageStream chip rules.
test("scroll follow: near-bottom hysteresis and jump-to-bottom chip actions", () => {
  expect(distanceFromBottom({ offset: { y: 500 }, contentSize: { height: 1200 }, size: { height: 600 } })).toBe(100);
  expect(distanceFromBottom({ offset: { y: 700 }, contentSize: { height: 1200 }, size: { height: 600 } })).toBe(0);

  // Pinned + scrolling up past the threshold -> leaves the bottom.
  expect(resolveNearBottomOnScroll({ wasNearBottom: true, distanceFromBottom: 300, scrollDelta: -40 })).toBe(false);
  // Pinned + content grew under us (no upward scroll) -> stays pinned.
  expect(resolveNearBottomOnScroll({ wasNearBottom: true, distanceFromBottom: 300, scrollDelta: 0 })).toBe(true);
  // Away + reaching the bottom -> re-pinned.
  expect(resolveNearBottomOnScroll({ wasNearBottom: false, distanceFromBottom: 4, scrollDelta: 0 })).toBe(true);
  // Away + scrolling down inside the threshold -> re-pinned; scrolling up there -> not.
  expect(resolveNearBottomOnScroll({ wasNearBottom: false, distanceFromBottom: 60, scrollDelta: 20 })).toBe(true);
  expect(resolveNearBottomOnScroll({ wasNearBottom: false, distanceFromBottom: 60, scrollDelta: -20 })).toBe(false);
  expect(resolveNearBottomOnScroll({ wasNearBottom: false, distanceFromBottom: 400, scrollDelta: 50 })).toBe(false);

  expect(jumpChipActionOnScroll(true, 50)).toBe("hide");
  expect(jumpChipActionOnScroll(false, 50)).toBe("show-and-arm-idle");
  expect(jumpChipActionOnScroll(false, -50)).toBe("hide");
  expect(jumpChipActionOnScroll(false, 0.5)).toBe("keep");

  // Exact tail offset for auto-follow / jump (content shorter than viewport -> 0).
  expect(bottomScrollOffset(1234, 600)).toBe(634);
  expect(bottomScrollOffset(300, 600)).toBe(0);
});
