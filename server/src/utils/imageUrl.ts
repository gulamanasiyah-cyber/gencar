/**
 * Utilities for normalizing and verifying R2-backed `/api/images/<key>` URLs.
 *
 * Legacy uploads persisted temporary signed query strings (`?token=...&exp=...`)
 * into D1 columns, causing 403 Forbidden once the 1-hour token expired.
 */

export function normalizeStoredImageUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/images/")) {
    const clean = trimmed.split("?")[0].trim();
    return clean.length > "/api/images/".length ? clean : null;
  }
  return trimmed;
}

export function extractR2ImageKey(raw: unknown): string | null {
  const clean = normalizeStoredImageUrl(raw);
  if (!clean || !clean.startsWith("/api/images/")) return null;
  const key = clean.slice("/api/images/".length).trim();
  return key || null;
}

/**
 * Checks whether a stored `/api/images/<key>` actually exists in R2.
 * Returns:
 * - `true` if the URL is external/data-uri, R2_BUCKET is unavailable, or the object exists in R2.
 * - `false` ONLY when the URL points to `/api/images/<key>`, R2_BUCKET is bound,
 *   and neither `uploads/<key>` nor `<key>` exists in R2.
 */
export async function verifyStoredImageExistsInR2(
  r2Bucket: R2Bucket | undefined,
  rawUrl: unknown
): Promise<boolean> {
  const key = extractR2ImageKey(rawUrl);
  if (!key || !r2Bucket) return true;
  try {
    const head1 = await r2Bucket.head(`uploads/${key}`);
    if (head1) return true;
    const head2 = await r2Bucket.head(key);
    return Boolean(head2);
  } catch {
    // On transient R2 errors, fail open rather than wiping a valid user photo.
    return true;
  }
}
