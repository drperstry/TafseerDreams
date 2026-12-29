// Web build: card payments (and the wallets Stripe offers in the browser) through the
// Stripe Payment Element, on the PaymentIntent client_secret the payments function returns.
// The order is activated by the stripe-webhook only (never from the client).
// Native builds use pay.tsx (Stripe React Native); neither file imports the other's packages.
import Ionicons from "@expo/vector-icons/Ionicons";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
// "/pure": Stripe.js is fetched only when a payment starts (not on every page load).
import type { Appearance, Stripe } from "@stripe/stripe-js";
import { loadStripe } from "@stripe/stripe-js/pure";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Modal, Pressable, ScrollView, useColorScheme, View } from "react-native";
import { Button, Card, Txt } from "@/components/ui";
import { releaseUnpaidOrder } from "./cancel-order";
import { STRIPE_PUBLISHABLE_KEY } from "./config";
import { dreamDraft } from "./dream-draft";
import { money } from "./format";
import { getLocale, t } from "./i18n";
import type { PayRequest, PayResult } from "./pay";
import { radius, space, useTheme } from "./theme";

export type { PayRequest, PayResult } from "./pay";

let stripePromise: Promise<Stripe | null> | null = null;
function getStripe(): Promise<Stripe | null> {
  stripePromise ??= loadStripe(STRIPE_PUBLISHABLE_KEY).catch(() => {
    stripePromise = null; // blocked/offline: try again next time
    return null;
  });
  return stripePromise;
}

type Pending = { req: PayRequest; resolve: (r: PayResult) => void };
const PayContext = createContext<((r: PayRequest) => Promise<PayResult>) | null>(null);

const RETURN_PARAMS = ["payment_intent", "payment_intent_client_secret", "redirect_status", "pay_order"];

/** Back from a redirect-based confirmation (some 3-D Secure banks / payment methods):
 *  Stripe appends redirect_status to our return_url. A failed attempt releases the order. */
function useRedirectReturn() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const status = url.searchParams.get("redirect_status");
    if (!status) return;
    const orderId = url.searchParams.get("pay_order");
    RETURN_PARAMS.forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (status === "succeeded" || status === "processing") dreamDraft.clear();
    if (status === "succeeded") Alert.alert(t("paymentDone"));
    else if (status === "processing") Alert.alert(t("payWebProcessing"));
    else {
      // The server knows the real state: the payment may have gone through after all.
      const release = orderId ? releaseUnpaidOrder(orderId).catch(() => "cancelled" as const) : Promise.resolve("cancelled" as const);
      release.then((outcome) => {
        if (outcome === "cancelled") return Alert.alert(t("error"), t("payWebFailed"));
        dreamDraft.clear();
        Alert.alert(t(outcome === "paid" ? "paymentDone" : "payWebProcessing"));
      });
    }
  }, []);
}

export function PayProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  useRedirectReturn();

  const open = useCallback((req: PayRequest) => new Promise<PayResult>((resolve) => {
    pendingRef.current?.resolve({ error: { code: "Canceled", message: "" } });
    const p = { req, resolve };
    pendingRef.current = p;
    setPending(p);
  }), []);

  const finish = useCallback((r: PayResult) => {
    const p = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    p?.resolve(r);
  }, []);

  return (
    <PayContext.Provider value={open}>
      {children}
      {pending ? <PaySheet req={pending.req} onDone={finish} /> : null}
    </PayContext.Provider>
  );
}

function PaySheet({ req, onDone }: { req: PayRequest; onDone: (r: PayResult) => void }) {
  const c = useTheme();
  const dark = useColorScheme() === "dark";
  const cancel = () => onDone({ error: { code: "Canceled", message: "" } });
  const [stripe] = useState(getStripe); // Elements needs the same promise for its whole life
  const appearance: Appearance = {
    theme: dark ? "night" : "stripe",
    variables: {
      colorPrimary: c.primary,
      colorBackground: c.card,
      colorText: c.text,
      colorTextSecondary: c.muted,
      colorDanger: c.danger,
      borderRadius: "12px",
    },
  };
  return (
    <Modal visible animationType="slide" onRequestClose={cancel}>
      <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space(4), alignItems: "center" }}
        keyboardShouldPersistTaps="handled">
        <View style={{ width: "100%", maxWidth: 520, gap: space(3) }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Txt bold size={20} accessibilityRole="header">{t("payWebTitle")}</Txt>
            <Pressable onPress={cancel} accessibilityRole="button" accessibilityLabel={t("cancel")} hitSlop={12}
              style={{ padding: space(2), borderRadius: radius, backgroundColor: c.card }}>
              <Ionicons name="close" size={22} color={c.text} />
            </Pressable>
          </View>
          <Card>
            <Txt muted size={13}>{req.label}</Txt>
            <Txt bold size={18}>{money(req.amountCents, req.currency)}</Txt>
          </Card>
          <Elements
            stripe={stripe}
            options={{ clientSecret: req.clientSecret, appearance, locale: getLocale() === "ar" ? "ar" : "en" }}
          >
            <PayForm req={req} onDone={onDone} onCancel={cancel} />
          </Elements>
        </View>
      </ScrollView>
    </Modal>
  );
}

function PayForm({ req, onDone, onCancel }: { req: PayRequest; onDone: (r: PayResult) => void; onCancel: () => void }) {
  const c = useTheme();
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  // Stripe.js failed to load (no key, blocked, offline): say so instead of an empty form.
  useEffect(() => {
    if (!STRIPE_PUBLISHABLE_KEY) setUnavailable(true);
    else getStripe().then((s) => { if (!s) setUnavailable(true); });
  }, []);

  async function submit() {
    if (!stripe || !elements || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const returnUrl = new URL("/orders", window.location.origin);
      if (req.orderId) returnUrl.searchParams.set("pay_order", req.orderId);
      // 3-D Secure opens in Stripe's own frame; only methods that need a full redirect leave the page.
      const { error } = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: { return_url: returnUrl.toString() },
      });
      if (!error) return onDone({});
      // Card / form problems: Stripe's message is already localised; the form stays open to retry.
      setMessage(error.type === "card_error" || error.type === "validation_error" ? error.message ?? t("payWebFailed") : t("payWebFailed"));
    } catch {
      setMessage(t("payWebFailed"));
    } finally {
      setBusy(false);
    }
  }

  if (unavailable) {
    return (
      <View style={{ gap: space(3) }}>
        <Txt>{t("payWebUnavailable")}</Txt>
        <Button title={t("cancel")} variant="ghost" onPress={onCancel} />
      </View>
    );
  }
  return (
    <View style={{ gap: space(3) }}>
      <View style={{ minHeight: 120 }}>
        <PaymentElement options={{ layout: "tabs" }} onReady={() => setReady(true)}
          onLoadError={() => setUnavailable(true)} />
      </View>
      {message ? (
        <View accessibilityRole="alert" style={{ backgroundColor: c.dangerSoft, borderRadius: 12, padding: space(3) }}>
          <Txt style={{ color: c.danger }}>{message}</Txt>
        </View>
      ) : null}
      <Button title={t("payWebPay", { amount: money(req.amountCents, req.currency) })} onPress={submit}
        loading={busy} disabled={!ready || !stripe || !elements} />
      <Button title={t("cancel")} variant="ghost" onPress={onCancel} disabled={busy} />
    </View>
  );
}

export function usePay() {
  const open = useContext(PayContext);
  const isSupported = useCallback(async () => false, []);
  const confirmCard = useCallback(async (r: PayRequest): Promise<PayResult> => {
    if (!open || !STRIPE_PUBLISHABLE_KEY) return { error: { code: "Unsupported", message: t("payWebUnavailable") } };
    return open(r);
  }, [open]);
  // Apple Pay / Google Pay show inside the Payment Element when the browser supports them,
  // so the separate wallet button stays native-only.
  return { isSupported, confirm: confirmCard, confirmCard, cardSupported: !!STRIPE_PUBLISHABLE_KEY, buttonTitle: t("payCardButton") };
}
