// Native: hosted checkout pages (Moyasar: mada, cards, Apple Pay, STC Pay) open in
// the system browser and close when the page redirects back to the app.
// The web build uses hosted-pay.web.ts (full-page redirect).
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

/** Where the checkout page sends the dreamer back (the orders tab). */
export function hostedReturnUrl(): string {
  return Linking.createURL("orders");
}

/** "returned" when the paid page redirected back, "dismissed" when the dreamer closed it or pressed back. */
export async function openHostedCheckout(url: string, returnUrl: string): Promise<"returned" | "dismissed" | "redirected"> {
  const res = await WebBrowser.openAuthSessionAsync(url, returnUrl);
  if (res.type !== "success") return "dismissed";
  return /[?&]moyasar=success\b/.test(res.url) ? "returned" : "dismissed";
}
