// Web build: passkeys through the browser's WebAuthn API (no native module).
// The server's PASSKEY_RP_ID / PASSKEY_ORIGINS must include the web domain.
import { callFn, supabase } from "./supabase";

type PKC = typeof PublicKeyCredential & {
  parseCreationOptionsFromJSON?: (o: any) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (o: any) => PublicKeyCredentialRequestOptions;
};
const PK = (): PKC | undefined => (typeof window !== "undefined" ? (window.PublicKeyCredential as PKC | undefined) : undefined);

export const passkeySupported = () => !!PK()?.parseCreationOptionsFromJSON && !!PK()?.parseRequestOptionsFromJSON;

const toJSON = (c: Credential | null) => {
  if (!c) throw new Error("cancelled");
  return (c as any).toJSON();
};

export async function registerPasskey(deviceName?: string): Promise<void> {
  const { options, challenge_id } = await callFn<{ options: any; challenge_id: string }>("passkey", { action: "register_options" });
  const credential = toJSON(await navigator.credentials.create({ publicKey: PK()!.parseCreationOptionsFromJSON!(options) }));
  await callFn("passkey", { action: "register_verify", challenge_id, credential, device_name: deviceName ?? "web" });
}

export async function signInWithPasskey(): Promise<void> {
  const { options, challenge_id } = await callFn<{ options: any; challenge_id: string }>("passkey", { action: "login_options" });
  const credential = toJSON(await navigator.credentials.get({ publicKey: PK()!.parseRequestOptionsFromJSON!(options) }));
  const { token_hash } = await callFn<{ token_hash: string }>("passkey", { action: "login_verify", challenge_id, credential });
  const { error } = await supabase.auth.verifyOtp({ token_hash, type: "email" });
  if (error) throw error;
}
