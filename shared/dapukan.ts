export const DAPUKAN_PRESETS = [
  "Pengurus",
  "Keputrian",
  "Tim IT",
  "Admin Absensi",
  "Penerobos Muda-Mudi",
  "Ketua Muda-Mudi",
  "Wakil Ketua Muda-Mudi",
  "Bendahara Muda-Mudi",
  "Sekretaris Muda-Mudi",
] as const;

export const DAPUKAN_TINGKAT = ["Daerah", "Desa", "Kelompok"] as const;

export type DapukanPreset = (typeof DAPUKAN_PRESETS)[number];
export type DapukanTingkat = (typeof DAPUKAN_TINGKAT)[number];

export function formatDapukanTag(role: string, tingkat?: string | null): string {
  const cleanRole = role.trim();
  const cleanTingkat = (tingkat ?? "").trim();
  if (!cleanRole) return "";
  return cleanTingkat ? `${cleanRole} (${cleanTingkat})` : cleanRole;
}

export function parseDapukanTag(tag: string): { role: string; tingkat: DapukanTingkat | null } {
  const clean = tag.trim();
  const m = clean.match(/^(.+?)\s*\((Daerah|Desa|Kelompok)\)$/i);
  if (m) {
    const rawT = m[2].toLowerCase();
    const tingkat: DapukanTingkat =
      rawT === "daerah" ? "Daerah" : rawT === "desa" ? "Desa" : "Kelompok";
    return { role: m[1].trim(), tingkat };
  }
  return { role: clean, tingkat: null };
}

/**
 * Matches a generus's dapukan tags against target dapukan tags.
 * - Exact match: "Tim IT (Daerah)" matches "Tim IT (Daerah)"
 * - Role-only target: "Tim IT" matches "Tim IT (Daerah)", "Tim IT (Desa)", "Tim IT (Kelompok)", or "Tim IT"
 */
export function matchesDapukanTarget(generusTags: string[], targetTags: string[]): boolean {
  if (targetTags.length === 0) return true;
  if (generusTags.length === 0) return false;
  const parsedGen = generusTags.map((t) => ({
    raw: t.trim().toLowerCase(),
    ...parseDapukanTag(t),
  }));
  return targetTags.some((targetRaw) => {
    const tLower = targetRaw.trim().toLowerCase();
    const tParsed = parseDapukanTag(targetRaw);
    const tRoleLower = tParsed.role.toLowerCase();
    return parsedGen.some((g) => {
      if (g.raw === tLower) return true;
      if (!tParsed.tingkat && g.role.toLowerCase() === tRoleLower) return true;
      return false;
    });
  });
}

function cleanAndDedupe(items: unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    if (item == null) continue;
    const trimmed = String(item).trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/**
 * Safely parses a JSON array string, comma-separated string, or string[] into a
 * trimmed, deduplicated string[].
 */
export function parseJsonStringArray(val: unknown): string[] {
  if (val == null || val === "") return [];

  if (Array.isArray(val)) {
    return cleanAndDedupe(val);
  }

  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return cleanAndDedupe(parsed);
        }
      } catch {
        // Fallback to comma-separated parsing below
      }
    }

    return cleanAndDedupe(trimmed.split(","));
  }

  return [];
}

/**
 * Normalizes an input array/string and returns JSON.stringify(clean), or null if empty.
 */
export function serializeStringArray(arr: unknown): string | null {
  const clean = parseJsonStringArray(arr);
  return clean.length > 0 ? JSON.stringify(clean) : null;
}
