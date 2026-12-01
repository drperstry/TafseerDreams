import { getLocale, t } from "./i18n";

export function money(cents: number, currency = "SAR"): string {
  try {
    return new Intl.NumberFormat(getLocale() === "ar" ? "ar-SA-u-nu-latn" : "en-US", {
      style: "currency", currency, maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function timeAgo(iso: string): string {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const ar = getLocale() === "ar";
  if (s < 60) return ar ? "الآن" : "now";
  const m = Math.round(s / 60);
  if (m < 60) return ar ? `قبل ${m} د` : `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return ar ? `قبل ${h} س` : `${h}h`;
  const d = Math.round(h / 24);
  return ar ? `قبل ${d} يوم` : `${d}d`;
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString(getLocale() === "ar" ? "ar-SA-u-nu-latn" : "en-US", { hour: "2-digit", minute: "2-digit" });
}

export function duration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString(getLocale() === "ar" ? "ar-SA-u-nu-latn" : "en-US", {
    weekday: "short", hour: "2-digit", minute: "2-digit", day: "numeric", month: "short",
  });
}

/** "١٢" / "۱۲" → "12" so number inputs accept Arabic-Indic digits. */
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** "12 min" / "3 h" label for an average response time. */
export function responseLabel(minutes: number): string {
  return minutes < 60 ? t("minutesShort", { n: Math.max(1, minutes) }) : t("hoursShort", { n: Math.round(minutes / 60) });
}
