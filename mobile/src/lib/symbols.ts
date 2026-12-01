import { getLocale } from "./i18n";

/** A dream symbol from the admin-curated «رموز الأحلام» dictionary. */
export interface DreamSymbol {
  id: string;
  name_ar: string;
  name_en: string | null;
  meaning_ar: string;
  meaning_en: string | null;
  published: boolean;
  sort: number;
  letter: string;
  created_at: string;
  updated_at: string;
}

/** Arabic alphabet as stored in `dream_symbols.letter` (alef forms unified, ى→ي, ة→ه). */
export const ARABIC_LETTERS = [
  "ا", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س", "ش", "ص",
  "ض", "ط", "ظ", "ع", "غ", "ف", "ق", "ك", "ل", "م", "ن", "ه", "و", "ي",
] as const;

export const SYMBOLS_PAGE = 30;

/** Name and meaning in the app language (Arabic is the source; English optional). */
export function symbolText(s: Pick<DreamSymbol, "name_ar" | "name_en" | "meaning_ar" | "meaning_en">) {
  const en = getLocale() === "en";
  return {
    name: (en && s.name_en) || s.name_ar,
    meaning: (en && s.meaning_en) || s.meaning_ar,
  };
}
