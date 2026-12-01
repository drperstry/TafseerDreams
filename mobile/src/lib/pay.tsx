// Native payments: Apple Pay / Google Pay through Stripe Platform Pay, and
// card (incl. mada via Stripe) through the Stripe Payment Sheet.
// The web build uses pay.web.tsx instead (Metro picks it by platform).
import { PlatformPay, StripeProvider, usePlatformPay, useStripe } from "@stripe/stripe-react-native";
import { useCallback, type ReactNode } from "react";
import { Platform } from "react-native";
import { APP_NAME, APPLE_MERCHANT_ID, STRIPE_PUBLISHABLE_KEY } from "./config";
import { t } from "./i18n";

export type PayResult = { error?: { code: string; message: string } };
export type PayRequest = { clientSecret: string; label: string; amountCents: number; currency: string; orderId?: string };

export function PayProvider({ children }: { children: ReactNode }) {
  return (
    <StripeProvider publishableKey={STRIPE_PUBLISHABLE_KEY} merchantIdentifier={APPLE_MERCHANT_ID} urlScheme="tafseer">
      <>{children}</>
    </StripeProvider>
  );
}

export function usePay() {
  const { isPlatformPaySupported, confirmPlatformPayPayment } = usePlatformPay();
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const isSupported = useCallback(
    () => isPlatformPaySupported(Platform.OS === "android" ? { googlePay: { testEnv: __DEV__ } } : undefined).catch(() => false),
    [isPlatformPaySupported],
  );
  const confirm = useCallback(async (r: PayRequest): Promise<PayResult> => {
    const amount = (r.amountCents / 100).toFixed(2);
    const { error } = await confirmPlatformPayPayment(r.clientSecret, Platform.OS === "ios"
      ? { applePay: { cartItems: [{ label: r.label, amount, paymentType: PlatformPay.PaymentType.Immediate }], merchantCountryCode: "SA", currencyCode: r.currency } }
      : { googlePay: { testEnv: __DEV__, merchantName: APP_NAME, merchantCountryCode: "SA", currencyCode: r.currency } });
    return error ? { error: { code: String(error.code), message: error.message } } : {};
  }, [confirmPlatformPayPayment]);
  const confirmCard = useCallback(async (r: PayRequest): Promise<PayResult> => {
    const init = await initPaymentSheet({
      paymentIntentClientSecret: r.clientSecret,
      merchantDisplayName: APP_NAME,
      returnURL: "tafseer://stripe-redirect",
      allowsDelayedPaymentMethods: false,
    });
    if (init.error) return { error: { code: String(init.error.code), message: init.error.message } };
    const { error } = await presentPaymentSheet();
    return error ? { error: { code: String(error.code), message: error.message } } : {};
  }, [initPaymentSheet, presentPaymentSheet]);
  return { isSupported, confirm, confirmCard, cardSupported: true, buttonTitle: Platform.OS === "ios" ? t("payApple") : t("payGoogle") };
}
