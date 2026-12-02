// Call recording: LiveKit room-composite egress (audio only) uploaded to the private
// Supabase Storage bucket `call-recordings` through its S3 API. See migration 034.
// Secrets: LIVEKIT_URL/API_KEY/API_SECRET (already used for calls) and
// RECORDING_S3_ENDPOINT, RECORDING_S3_REGION, RECORDING_S3_ACCESS_KEY, RECORDING_S3_SECRET
// (Supabase → Storage → S3 connection). Missing secrets: calls still work, unrecorded.
import { EgressClient, EncodedFileOutput, EncodedFileType, S3Upload } from "npm:livekit-server-sdk@2";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export const RECORDINGS_BUCKET = "call-recordings";

export function recordingConfigured(): boolean {
  return ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "RECORDING_S3_ENDPOINT", "RECORDING_S3_ACCESS_KEY", "RECORDING_S3_SECRET"]
    .every((k) => !!Deno.env.get(k));
}

function egressClient(): EgressClient {
  // The HTTP API lives on the same host the app connects to over WebSocket.
  const host = (Deno.env.get("LIVEKIT_URL") ?? "").replace(/^ws(s?):\/\//, "http$1://");
  return new EgressClient(host, Deno.env.get("LIVEKIT_API_KEY"), Deno.env.get("LIVEKIT_API_SECRET"));
}

/**
 * Starts recording the room once (both participants consented and joined). Idempotent per
 * call: does nothing while a recording of this conversation started in the last 2 hours
 * is still marked `recording`.
 */
export async function startRecording(db: SupabaseClient, conversationId: string, orderId: string | null): Promise<void> {
  if (!recordingConfigured()) return;
  const since = new Date(Date.now() - 2 * 3600_000).toISOString();
  const { count } = await db.from("call_recordings").select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId).eq("status", "recording").gt("started_at", since);
  if (count) return;

  const path = `${conversationId}/${new Date().toISOString().replace(/[:.]/g, "-")}.ogg`;
  // Claim the slot first so two token requests can't start two recordings.
  const { data: row, error } = await db.from("call_recordings")
    .insert({ conversation_id: conversationId, order_id: orderId, storage_path: path, status: "recording" })
    .select("id").single();
  if (error || !row) return;
  try {
    const file = new EncodedFileOutput({
      fileType: EncodedFileType.OGG,
      filepath: path, // object key inside the bucket
      output: {
        case: "s3",
        value: new S3Upload({
          accessKey: Deno.env.get("RECORDING_S3_ACCESS_KEY")!,
          secret: Deno.env.get("RECORDING_S3_SECRET")!,
          region: Deno.env.get("RECORDING_S3_REGION") ?? "us-east-1",
          endpoint: Deno.env.get("RECORDING_S3_ENDPOINT")!,
          bucket: RECORDINGS_BUCKET,
          forcePathStyle: true,
        }),
      },
    });
    const info = await egressClient().startRoomCompositeEgress(conversationId, { file }, { audioOnly: true });
    await db.from("call_recordings").update({ egress_id: info.egressId }).eq("id", row.id);
  } catch (e) {
    console.error("recording start failed", (e as Error).message);
    await db.from("call_recordings").update({ status: "failed" }).eq("id", row.id);
  }
}

/** Short-lived playback link for a recording (caller access is checked by the caller). */
export async function recordingUrl(db: SupabaseClient, path: string): Promise<string | null> {
  const { data } = await db.storage.from(RECORDINGS_BUCKET).createSignedUrl(path, 10 * 60);
  return data?.signedUrl ?? null;
}
