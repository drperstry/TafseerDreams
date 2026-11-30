/**
 * Normalise a phone number typed by the user to E.164 ("+9665XXXXXXXX").
 * Saudi local formats are accepted without a country code (05XXXXXXXX, 5XXXXXXXX);
 * any other country needs its code (+44…, 0044…). Arabic-Indic digits are fine.
 * Returns null when the number can't be valid.
 */
export function normalizePhone(input: string): string | null {
  const latin = input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim();
  const plus = latin.startsWith("+");
  let d = latin.replace(/\D/g, "");
  if (!plus && d.startsWith("00")) d = d.slice(2);
  else if (!plus) {
    if (/^05\d{8}$/.test(d)) d = "966" + d.slice(1);
    else if (/^5\d{8}$/.test(d)) d = "966" + d;
    else if (!/^9665\d{8}$/.test(d)) return null; // other countries: ask for the country code
  }
  if (d.startsWith("9660")) d = "966" + d.slice(4); // "+966 05…"
  if (!/^[1-9]\d{7,14}$/.test(d)) return null;
  if (d.startsWith("966") && !/^9665\d{8}$/.test(d)) return null; // Saudi mobiles only
  return "+" + d;
}
