import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

export function isServiceCall(req: Request): boolean {
  const auth = req.headers.get("Authorization") ?? "";
  return auth === `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`;
}

export interface Caller {
  user: User;
  profile: { id: string; role: "user" | "mofaser" | "admin"; display_name: string; is_suspended: boolean };
}

export async function requireUser(req: Request, db: SupabaseClient): Promise<Caller> {
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!token) throw new HttpError(401, "missing token");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "invalid token");
  const { data: profile } = await db.from("profiles").select("id, role, display_name, is_suspended")
    .eq("id", data.user.id).single();
  if (!profile) throw new HttpError(403, "no profile");
  if (profile.is_suspended) throw new HttpError(403, "account suspended");
  return { user: data.user, profile };
}

/** Wrap a handler with CORS, JSON parsing and error mapping. */
export function serve(handler: (req: Request, body: any) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
      return await handler(req, body);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "internal error" }, 500);
    }
  });
}

/** Admin feature switch (app_settings.feature_*). Same check SQL enforces, with a clean 403. */
export async function requireFeature(db: SupabaseClient, flag: string): Promise<void> {
  const { data, error } = await db.rpc("feature_enabled", { flag });
  if (error) throw error;
  if (data === false) throw new HttpError(403, `feature disabled: ${flag}`);
}
