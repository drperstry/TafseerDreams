export const AVATAR_SIZE = 256;

/** Storage path for a new avatar. First folder must be the user id (storage RLS);
 * a timestamped name busts CDN/image caches when the photo changes. */
export function avatarPath(userId: string, now = Date.now()): string {
  return `${userId}/avatar-${now}.jpg`;
}
