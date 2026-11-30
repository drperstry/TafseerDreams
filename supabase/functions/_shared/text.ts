// Contact-info masking (mirrors public.mask_contact_info in SQL) — keeps
// consultations on-platform and protects users from off-platform scams.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /\+?[0-9٠-٩][0-9٠-٩ \-]{7,}[0-9٠-٩]/g;
const SOCIAL = /(wa\.me|t\.me|snapchat|instagram\.com|telegram)\S*/gi;

export function maskContactInfo(text: string): string {
  return text.replace(EMAIL, "•••").replace(PHONE, "•••").replace(SOCIAL, "•••");
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
