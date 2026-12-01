// Web: hosted checkout pages are a full-page redirect; the orders tab finishes
// the payment when the browser comes back with ?pay_order=…&moyasar=….

export function hostedReturnUrl(): string {
  return `${window.location.origin}/orders`;
}

export async function openHostedCheckout(url: string, _returnUrl: string): Promise<"returned" | "dismissed" | "redirected"> {
  window.location.assign(url);
  return "redirected";
}
