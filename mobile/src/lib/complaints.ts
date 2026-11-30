import { t } from "./i18n";

export const COMPLAINT_CATEGORIES = ["payment", "interpretation", "interpreter", "technical", "other"] as const;
export const COMPLAINT_STATUSES = ["open", "in_review", "resolved", "rejected"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const categoryLabel = (c: string) => t(`cc_${c}` as any);
export const statusLabel = (s: string) => t(`cs_${s}` as any);
export const statusTone = (s: string) =>
  s === "resolved" ? "success" as const : s === "rejected" ? "danger" as const : s === "in_review" ? "accent" as const : "muted" as const;
