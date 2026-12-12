/**
 * Beatrice design scale — 1:1 with the reference client's DS-8 tokens.
 *
 * Source of truth (read-only reference `beatrice/client`):
 *   - apps/desktop/tailwind.config.ts            (TAILWIND_FONT_SIZE / SPACING / RADIUS / FONT_WEIGHT / MOTION_CSS)
 *   - apps/desktop/src/renderer/styles/generated/tokens.css  (--text-* / --space-* / --radius-* / --app-font-*)
 *   - apps/desktop/src/renderer/themes/colors.ts  (`radius` = 0.5rem)
 *
 * Use these instead of literal numbers so NSH layouts match the Tailwind classes upstream
 * (`text-xs` → `FONT.xs`, `rounded-md` → `RADIUS.md`, `p-3` → `SPACE[3]`).
 */

/** Tailwind `text-*` sizes (px). Named steps carry upstream's paired line heights in `LINE_HEIGHT`. */
export const FONT = {
  /** `text-[10px]` / `text-10` — badges, kbd hints. Smallest size upstream ships. */
  "10": 10,
  /** `text-11` — meta lines, timestamps. */
  "11": 11,
  /** `text-xs` / `text-12` — secondary UI text, sidebar meta, chips. Most common size upstream. */
  xs: 12,
  /** `text-13` — sidebar rows, menus, compact body. */
  "13": 13,
  /** `text-sm` / `text-14` — primary UI body, message text, inputs. */
  sm: 14,
  "15": 15,
  /** `text-base` / `text-16`. */
  base: 16,
  /** `text-lg` / `text-18` — dialog titles. */
  lg: 18,
  "20": 20,
  /** `text-2xl` / `text-24` — page headings. */
  "2xl": 24,
  "28": 28,
  "3xl": 30,
} as const;

/** Paired Tailwind line heights (px) for named font steps. */
export const LINE_HEIGHT = {
  xs: 16,
  sm: 20,
  base: 24,
  lg: 28,
  "2xl": 32,
  "3xl": 36,
} as const;

/** Tailwind `font-*` weights (DS-8 only ships these three). */
export const WEIGHT = {
  normal: "400",
  medium: "500",
  semibold: "600",
} as const;

/** Base `--radius` = 0.5rem. */
const RADIUS_BASE = 8;

/** Tailwind `rounded-*` (px). */
export const RADIUS = {
  none: 0,
  /** `rounded-sm` = calc(--radius - 4px) */
  sm: RADIUS_BASE - 4,
  /** `rounded` = 0.25rem */
  DEFAULT: 4,
  /** `rounded-md` = calc(--radius - 2px) */
  md: RADIUS_BASE - 2,
  /** `rounded-lg` = --radius */
  lg: RADIUS_BASE,
  /** `rounded-xl` = 0.75rem */
  xl: 12,
  /** `rounded-2xl` = 1rem */
  "2xl": 16,
  /** `rounded-3xl` = 1.5rem */
  "3xl": 24,
  /** `rounded-full` */
  full: 9999,
} as const;

/** Tailwind spacing scale (`p-*`, `gap-*`, `m-*`): n × 4px. */
export const SPACE = {
  px: 1,
  "0": 0,
  "0.5": 2,
  "1": 4,
  "1.5": 6,
  "2": 8,
  "2.5": 10,
  "3": 12,
  "3.5": 14,
  "4": 16,
  "5": 20,
  "6": 24,
  "7": 28,
  "8": 32,
  "9": 36,
  "10": 40,
  "12": 48,
  "16": 64,
} as const;

/** `--motion-*` durations (ms) and easings. Reduce-motion upstream zeroes all durations. */
export const MOTION = {
  instant: 80,
  fast: 150,
  base: 200,
  enter: 250,
  exit: 150,
  spinnerCycle: 1000,
  easeOut: "cubic-bezier(0.16, 1, 0.3, 1)",
  easeIn: "cubic-bezier(0.4, 0, 1, 1)",
  easeMove: "cubic-bezier(0.4, 0, 0.2, 1)",
} as const;

/** `--app-font-ui-default` (zh-CN / en stack; ja/ko are on the AWB hide list). */
export const FONT_UI =
  "'Inter Variable', Inter, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', " +
  "'HarmonyOS Sans SC', 'Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans CJK SC', " +
  "'Source Han Sans SC', 'Segoe UI', Roboto, sans-serif";

/** `--app-font-code-default`. */
export const FONT_CODE =
  "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, 'Liberation Mono', " +
  "'Courier New', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Microsoft YaHei', " +
  "'Noto Sans CJK SC', 'Source Han Sans SC', monospace";

/** Fixed chrome geometry used by upstream MainLayout / ContentHeader. */
export const CHROME = {
  /** ContentHeader / window top bar height (`h-[46px]`). */
  headerHeight: 46,
  /** Sidebar rail width when dragged to the narrowest state. */
  railWidth: 64,
  /** Minimum chat main area width (`min-w-[400px]`). */
  mainMinWidth: 400,
} as const;

