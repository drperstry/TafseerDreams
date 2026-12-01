// Sign in with Apple server calls: exchange the one-time authorization code for a
// refresh token, and revoke it on account deletion (App Store requirement).
// Secrets: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (.p8 contents), APPLE_CLIENT_ID (iOS bundle id).
const APPLE = "https://appleid.apple.com";

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

export function appleConfigured(): boolean {
  return ["APPLE_TEAM_ID", "APPLE_KEY_ID", "APPLE_PRIVATE_KEY", "APPLE_CLIENT_ID"].every((k) => !!Deno.env.get(k));
}

/** ES256 client secret JWT (valid 5 minutes). */
async function clientSecret(): Promise<string> {
  const pem = Deno.env.get("APPLE_PRIVATE_KEY")!.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: "ES256", kid: Deno.env.get("APPLE_KEY_ID") });
  const body = enc({ iss: Deno.env.get("APPLE_TEAM_ID"), iat: now, exp: now + 300, aud: APPLE, sub: Deno.env.get("APPLE_CLIENT_ID") });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

async function post(path: string, form: Record<string, string>): Promise<Response> {
  return await fetch(`${APPLE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(10_000),
  });
}

/** Authorization code -> refresh token (null if Apple refuses the code). */
export async function exchangeAppleCode(code: string): Promise<string | null> {
  const res = await post("/auth/token", {
    client_id: Deno.env.get("APPLE_CLIENT_ID")!, client_secret: await clientSecret(), code, grant_type: "authorization_code",
  });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data.refresh_token === "string" ? data.refresh_token : null;
}

export async function revokeAppleToken(refreshToken: string): Promise<boolean> {
  const res = await post("/auth/revoke", {
    client_id: Deno.env.get("APPLE_CLIENT_ID")!, client_secret: await clientSecret(), token: refreshToken, token_type_hint: "refresh_token",
  });
  return res.ok;
}
