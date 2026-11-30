// Web build: Apple Pay / Google Pay via the native Stripe SDK is not available,
// so card/wallet payments happen in the mobile app; bank transfer and free requests work on web.
import { useCallback, type ReactNode } from "react";
import { t } from "./i18n";
import type { PayRequest, PayResult } from "./pay";

export type { PayRequest, PayResult } from "./pay";

export function PayProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function usePay() {
  const isSupported = useCallback(async () => false, []);
  const confirm = useCallback(async (_r: PayRequest): Promise<PayResult> => ({ error: { code: "Unsupported", message: t("payInApp") } }), []);
  const confirmCard = confirm;
  return { isSupported, confirm, confirmCard, cardSupported: false, buttonTitle: t("payInApp") };
}
