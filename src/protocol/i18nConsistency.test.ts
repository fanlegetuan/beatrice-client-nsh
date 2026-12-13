import { expect, test } from "nsh/test";
import { EN_US_TRANSLATIONS } from "../i18n/en-US";
import { ZH_CN_TRANSLATIONS } from "../i18n/zh-CN";

function extractPlaceholders(value: string): string[] {
  const names = new Set<string>();
  for (const match of value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
    names.add(match[1]);
  }
  return [...names].sort();
}

test("i18n zh-CN and en-US have identical key sets, non-empty values, and matching placeholders", () => {
  const zhKeys = Object.keys(ZH_CN_TRANSLATIONS).sort();
  const enKeys = Object.keys(EN_US_TRANSLATIONS).sort();

  const missingInEn = zhKeys.filter((k) => !(k in EN_US_TRANSLATIONS));
  const missingInZh = enKeys.filter((k) => !(k in ZH_CN_TRANSLATIONS));
  expect(missingInEn).toEqual([]);
  expect(missingInZh).toEqual([]);
  expect(zhKeys.length).toBeGreaterThan(0);
  expect(zhKeys).toEqual(enKeys);

  const emptyZh: string[] = [];
  const emptyEn: string[] = [];
  const placeholderMismatches: string[] = [];
  const hardcodedBrand: string[] = [];

  for (const key of zhKeys) {
    const zhVal = ZH_CN_TRANSLATIONS[key];
    const enVal = EN_US_TRANSLATIONS[key];
    if (typeof zhVal !== "string" || zhVal.trim().length === 0) emptyZh.push(key);
    if (typeof enVal !== "string" || enVal.trim().length === 0) emptyEn.push(key);
    if (key !== "app.title") {
      if (/\bBeatrice\b/.test(zhVal)) hardcodedBrand.push(`zh-CN:${key}`);
      if (/\bBeatrice\b/.test(enVal)) hardcodedBrand.push(`en-US:${key}`);
    }
    const zhPh = extractPlaceholders(zhVal).join(",");
    const enPh = extractPlaceholders(enVal).join(",");
    if (zhPh !== enPh) {
      placeholderMismatches.push(`${key} (zh={${zhPh}} vs en={${enPh}})`);
    }
  }

  expect(emptyZh).toEqual([]);
  expect(emptyEn).toEqual([]);
  expect(placeholderMismatches).toEqual([]);
  expect(hardcodedBrand).toEqual([]);
});
