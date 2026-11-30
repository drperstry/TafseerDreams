// Web build: Apple Pay / Google Pay via the native Stripe SDK is not available,
// so paid requests are completed in the mobile app; free requests work on web.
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
  return { isSupported, confirm, buttonTitle: t("payInApp") };
}
