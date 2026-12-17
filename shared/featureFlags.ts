export type FeatureFlagKey = "pekerjaan" | "lapak" | "komunitas" | "registrationApproval" | "selfiePresensi";

export type FeatureFlags = Record<FeatureFlagKey, boolean>;

export const FEATURE_FLAGS_SETTING_KEY = "feature_flags";

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  pekerjaan: true,
  lapak: true,
  komunitas: true,
  registrationApproval: true,
  selfiePresensi: true,
};

export function parseFeatureFlags(raw?: string | null): FeatureFlags {
  if (!raw) return { ...DEFAULT_FEATURE_FLAGS };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_FEATURE_FLAGS };
    return {
      pekerjaan: typeof parsed.pekerjaan === "boolean" ? parsed.pekerjaan : DEFAULT_FEATURE_FLAGS.pekerjaan,
      lapak: typeof parsed.lapak === "boolean" ? parsed.lapak : DEFAULT_FEATURE_FLAGS.lapak,
      komunitas: typeof parsed.komunitas === "boolean" ? parsed.komunitas : DEFAULT_FEATURE_FLAGS.komunitas,
      registrationApproval:
        typeof parsed.registrationApproval === "boolean"
          ? parsed.registrationApproval
          : DEFAULT_FEATURE_FLAGS.registrationApproval,
      selfiePresensi:
        typeof parsed.selfiePresensi === "boolean"
          ? parsed.selfiePresensi
          : DEFAULT_FEATURE_FLAGS.selfiePresensi,
    };
  } catch {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
}
