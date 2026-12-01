// Passkeys (WebAuthn) on top of Supabase Auth.
//  register_options / register_verify : signed-in user adds a passkey
//  login_options / login_verify       : passwordless sign-in; returns a one-time
//                                        token_hash the app exchanges with
//                                        supabase.auth.verifyOtp({ type: 'email' }).
// Deploy with --no-verify-jwt (login happens before a session exists).
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "npm:@simplewebauthn/server@13";
import { isoBase64URL, isoUint8Array } from "npm:@simplewebauthn/server@13/helpers";
import { admin, HttpError, json, requireFeature, requireUser, serve } from "../_shared/http.ts";

const rpID = Deno.env.get("PASSKEY_RP_ID") ?? "tafseer.app";
const rpName = Deno.env.get("PASSKEY_RP_NAME") ?? "Tafseer";
// iOS: https://<rpID>; Android: android:apk-key-hash:<sha256 of signing cert, base64url>
const origins = (Deno.env.get("PASSKEY_ORIGINS") ?? `https://${rpID}`).split(",").map((s) => s.trim());

serve(async (req, body) => {
  const db = admin();

  if (body.action === "register_options" || body.action === "login_options") await requireFeature(db, "passkeys");

  switch (body.action) {
    case "register_options": {
      const { user } = await requireUser(req, db);
      const { data: existing } = await db.from("passkey_credentials").select("id, transports").eq("user_id", user.id);
      const options = await generateRegistrationOptions({
        rpName,
        rpID,
        userName: user.email ?? user.id,
        userID: isoUint8Array.fromUTF8String(user.id),
        attestationType: "none",
        excludeCredentials: (existing ?? []).map((c) => ({ id: c.id, transports: c.transports ?? undefined })),
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
      });
      const { data: ch } = await db.from("passkey_challenges")
        .insert({ challenge: options.challenge, user_id: user.id }).select("id").single();
      return json({ options, challenge_id: ch!.id });
    }

    case "register_verify": {
      const { user } = await requireUser(req, db);
      const ch = await takeChallenge(db, body.challenge_id);
      if (ch.user_id !== user.id) throw new HttpError(400, "challenge mismatch");
      const v = await verifyRegistrationResponse({
        response: body.credential,
        expectedChallenge: ch.challenge,
        expectedOrigin: origins,
        expectedRPID: rpID,
      });
      if (!v.verified || !v.registrationInfo) throw new HttpError(400, "verification failed");
      const { credential } = v.registrationInfo;
      await db.from("passkey_credentials").insert({
        id: credential.id,
        user_id: user.id,
        public_key: isoBase64URL.fromBuffer(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports ?? null,
        device_name: body.device_name ?? null,
      });
      return json({ ok: true });
    }

    case "login_options": {
      const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
      const { data: ch } = await db.from("passkey_challenges").insert({ challenge: options.challenge }).select("id").single();
      return json({ options, challenge_id: ch!.id });
    }

    case "login_verify": {
      const ch = await takeChallenge(db, body.challenge_id);
      const credId: string = body.credential?.id;
      const { data: cred } = await db.from("passkey_credentials").select("*").eq("id", credId).single();
      if (!cred) throw new HttpError(404, "unknown passkey");
      const v = await verifyAuthenticationResponse({
        response: body.credential,
        expectedChallenge: ch.challenge,
        expectedOrigin: origins,
        expectedRPID: rpID,
        credential: {
          id: cred.id,
          publicKey: isoBase64URL.toBuffer(cred.public_key),
          counter: Number(cred.counter),
          transports: cred.transports ?? undefined,
        },
      });
      if (!v.verified) throw new HttpError(401, "verification failed");
      await db.from("passkey_credentials")
        .update({ counter: v.authenticationInfo.newCounter, last_used_at: new Date().toISOString() }).eq("id", cred.id);

      const { data: prof } = await db.from("profiles").select("is_suspended").eq("id", cred.user_id).maybeSingle();
      if (!prof || prof.is_suspended) throw new HttpError(403, "account suspended");
      const { data: u } = await db.auth.admin.getUserById(cred.user_id);
      if (!u.user?.email) throw new HttpError(404, "user not found");
      const { data: link, error } = await db.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
      if (error) throw error;
      return json({ token_hash: link.properties.hashed_token, email: u.user.email });
    }

    default:
      throw new HttpError(400, "unknown action");
  }
});

async function takeChallenge(db: ReturnType<typeof admin>, id: string) {
  const { data } = await db.from("passkey_challenges").delete().eq("id", id).select("*").single();
  if (!data || new Date(data.expires_at) < new Date()) throw new HttpError(400, "challenge expired");
  return data as { challenge: string; user_id: string | null };
}
