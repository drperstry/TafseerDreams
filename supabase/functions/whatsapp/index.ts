// WhatsApp Cloud API bridge for complaints (deploy with --no-verify-jwt).
//  GET  : Meta webhook verification (hub.challenge)
//  POST : Meta webhook (signed) -> whatsapp_inbound() in SQL
//  POST {action:"send", message_id} with the service-role key (from the
//        complaint_messages trigger) -> send an admin/system message to WhatsApp
// Secrets: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_VERIFY_TOKEN,
//          WHATSAPP_APP_SECRET, optional WHATSAPP_TEMPLATE (default "complaint_update")
//          and WHATSAPP_TEMPLATE_LANG (default "ar").
import { admin, isServiceCall } from "../_shared/http.ts";

const GRAPH = "https://graph.facebook.com/v21.0";
const ok = (data: unknown = { ok: true }, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

async function validSignature(raw: string, header: string | null): Promise<boolean> {
  const secret = Deno.env.get("WHATSAPP_APP_SECRET");
  if (!secret || !header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

async function sendWhatsApp(to: string, payload: Record<string, unknown>): Promise<string | null> {
  const res = await fetch(`${GRAPH}/${Deno.env.get("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${Deno.env.get("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/^\+/, ""), ...payload }),
  });
  if (!res.ok) {
    console.error("whatsapp send failed", res.status, await res.text());
    return null;
  }
  const j = await res.json();
  return j.messages?.[0]?.id ?? "sent";
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const verifyToken = Deno.env.get("WHATSAPP_VERIFY_TOKEN");
    if (verifyToken && url.searchParams.get("hub.mode") === "subscribe" &&
        url.searchParams.get("hub.verify_token") === verifyToken) {
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    }
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const raw = await req.text();
  let body: any = {};
  try { body = JSON.parse(raw); } catch { return ok({ error: "bad json" }, 400); }
  const db = admin();

  // Outbound: admin/system complaint message -> WhatsApp
  if (body.action === "send") {
    if (!isServiceCall(req)) return ok({ error: "service only" }, 401);
    const { data: m } = await db.from("complaint_messages")
      .select("id, body, complaint_id, complaints(number, whatsapp_phone)").eq("id", body.message_id).single();
    const c = (m as any)?.complaints;
    if (!m || !c?.whatsapp_phone) return ok({ sent: false });

    // Free-form text only inside WhatsApp's 24h window after the customer's last message;
    // otherwise an approved template is required.
    const { data: last } = await db.from("complaint_messages").select("created_at")
      .eq("complaint_id", m.complaint_id).eq("sender", "user").eq("via", "whatsapp")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    const inWindow = !!last && Date.now() - new Date(last.created_at).getTime() < 23.5 * 3600_000;
    const text = m.body.slice(0, 4000);
    const id = inWindow
      ? await sendWhatsApp(c.whatsapp_phone, { type: "text", text: { body: text } })
      : await sendWhatsApp(c.whatsapp_phone, {
        type: "template",
        template: {
          name: Deno.env.get("WHATSAPP_TEMPLATE") ?? "complaint_update",
          language: { code: Deno.env.get("WHATSAPP_TEMPLATE_LANG") ?? "ar" },
          components: [{ type: "body", parameters: [{ type: "text", text: String(c.number) }, { type: "text", text: text.slice(0, 900) }] }],
        },
      });
    await db.from("complaint_messages").update({ wa_status: id ? "sent" : "failed" }).eq("id", m.id);
    return ok({ sent: !!id });
  }

  // Inbound: Meta webhook
  if (!(await validSignature(raw, req.headers.get("x-hub-signature-256")))) return ok({ error: "bad signature" }, 401);
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const msg of change.value?.messages ?? []) {
        const text = msg.type === "text" ? msg.text?.body
          : msg.type === "button" ? msg.button?.text
          : msg.type === "interactive" ? (msg.interactive?.button_reply?.title ?? msg.interactive?.list_reply?.title)
          : null;
        if (!text) {
          // Owner decision: no files/voice. Tell the sender to write instead.
          await sendWhatsApp(`+${msg.from}`, { type: "text", text: { body: "نستقبل الرسائل النصية فقط، فضلاً اكتب شكواك." } });
          continue;
        }
        const { error } = await db.rpc("whatsapp_inbound", { phone: `+${msg.from}`, body: text, wa_id: msg.id });
        if (error) console.error("whatsapp_inbound", error.message);
      }
    }
  }
  return ok(); // always 200 so Meta doesn't retry handled events
});
