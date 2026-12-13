import { signal } from "nsh";
import { addTranslations, setLocale, t } from "nsh/i18n";
import { EN_US_TRANSLATIONS } from "./en-US";
import { ZH_CN_TRANSLATIONS } from "./zh-CN";

export type AppLocale = "zh-CN" | "en-US";

export const currentLocale = signal<AppLocale>("zh-CN");

const TRANSLATIONS: Record<AppLocale, Record<string, string>> = {
  "zh-CN": ZH_CN_TRANSLATIONS,
  "en-US": EN_US_TRANSLATIONS,
};

let initialized = false;

export function initI18n(): void {
  if (initialized) return;
  addTranslations(TRANSLATIONS);
  setLocale("zh-CN");
  initialized = true;
}

export function setAppLocale(locale: AppLocale): void {
  initI18n();
  currentLocale.set(locale);
  setLocale(locale);
}

export function tr(key: string, fallback?: string): string {
  initI18n();
  const locale = currentLocale();
  let value = t(key);
  if (value === `${locale}.${key}` && fallback) {
    value = fallback;
  }
  if (key !== "app.title" && value.includes("{appTitle}")) {
    value = value.replace(/\{appTitle\}/g, () => t("app.title"));
  }
  return value;
}

export function trVars(key: string, vars: Record<string, string | number>): string {
  return tr(key).replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

