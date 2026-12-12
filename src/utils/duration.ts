/**
 * Port of upstream `packages/maker-shared/src/messageRender.ts` `formatDuration` with the
 * desktop `formatSessionDuration` long-duration localization (`usageDetails.duration*`).
 *
 *   < 60s   → "12s" (minimum 1s)
 *   < 1h    → "3m" / "3m 5s"
 *   >= 1h   → "2 小时 05 分" / "2h 05m" (long format supplied by the caller's locale)
 */
export function formatDuration(
  ms: number,
  formatLong?: (parts: { days: number; hours: string; minutes: string }) => string,
): string {
  const totalSec = Math.max(1, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  if (totalSec >= 3_600) {
    const days = Math.floor(totalSec / 86_400);
    const hours = Math.floor((totalSec % 86_400) / 3_600);
    const minutes = Math.floor((totalSec % 3_600) / 60);
    const parts = { days, hours: String(hours), minutes: String(minutes) };
    if (formatLong) return formatLong(parts);
    return days > 0 ? `${days}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m`;
  }
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
}

/** Fill `{name}` placeholders (the app's `tr()` has no interpolation of its own). */
export function fillTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in values ? String(values[key]) : m));
}
