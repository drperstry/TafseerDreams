import { Passkey } from "react-native-passkey";
import { callFn, supabase } from "./supabase";

export const passkeySupported = () => Passkey.isSupported();

export async function registerPasskey(deviceName?: string): Promise<void> {
  const { options, challenge_id } = await callFn<{ options: any; challenge_id: string }>("passkey", { action: "register_options" });
  const credential = await Passkey.create(options);
  await callFn("passkey", { action: "register_verify", challenge_id, credential, device_name: deviceName });
}

export async function signInWithPasskey(): Promise<void> {
  const { options, challenge_id } = await callFn<{ options: any; challenge_id: string }>("passkey", { action: "login_options" });
  const credential = await Passkey.get(options);
  const { token_hash } = await callFn<{ token_hash: string }>("passkey", { action: "login_verify", challenge_id, credential });
  const { error } = await supabase.auth.verifyOtp({ token_hash, type: "email" });
  if (error) throw error;
}
