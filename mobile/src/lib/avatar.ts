import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { avatarPath, AVATAR_SIZE } from "./avatarPath";
import { supabase } from "./supabase";

export { avatarPath, AVATAR_SIZE };

/**
 * Lets the user pick a square photo, resizes it on-device to 256px JPEG
 * (keeps storage + egress tiny), uploads it to the public `avatars` bucket
 * under `<uid>/…` (enforced by storage RLS) and saves the URL on the profile.
 * Returns the new public URL, or null if the user cancelled.
 */
export async function pickAndUploadAvatar(userId: string): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1,
  });
  if (picked.canceled || !picked.assets?.[0]) return null;

  const ref = await ImageManipulator.manipulate(picked.assets[0].uri)
    .resize({ width: AVATAR_SIZE, height: AVATAR_SIZE }).renderAsync();
  const img = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });

  const path = avatarPath(userId);
  const bytes = await (await fetch(img.uri)).arrayBuffer();
  const { error } = await supabase.storage.from("avatars").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
  if (error) throw error;

  const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  const { error: e2 } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", userId);
  if (e2) throw e2;
  return url;
}
