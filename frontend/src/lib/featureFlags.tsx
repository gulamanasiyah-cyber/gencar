import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULT_FEATURE_FLAGS, type FeatureFlags } from "../../../shared/featureFlags";
import { apiFetch } from "./api";
import { setFaceRecognitionFeatureEnabled } from "./faceApi";

type FeatureFlagsContextValue = {
  features: FeatureFlags;
  loading: boolean;
  refresh: () => Promise<void>;
  updateFeatures: (patch: Partial<FeatureFlags>) => Promise<FeatureFlags>;
};

const FeatureFlagsContext = createContext<FeatureFlagsContextValue | null>(null);

export function useFeatureFlags(): FeatureFlagsContextValue {
  const ctx = useContext(FeatureFlagsContext);
  if (!ctx) {
    return {
      features: DEFAULT_FEATURE_FLAGS,
      loading: false,
      refresh: async () => {},
      updateFeatures: async (patch) => ({ ...DEFAULT_FEATURE_FLAGS, ...patch }),
    };
  }
  return ctx;
}

export function FeatureFlagsProvider({ children }: { children: React.ReactNode }) {
  const [features, setFeatures] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch<Partial<FeatureFlags>>("/api/settings/features");
      if (res && typeof res === "object") {
        setFeatures({
          pekerjaan: typeof res.pekerjaan === "boolean" ? res.pekerjaan : DEFAULT_FEATURE_FLAGS.pekerjaan,
          lapak: typeof res.lapak === "boolean" ? res.lapak : DEFAULT_FEATURE_FLAGS.lapak,
          komunitas: typeof res.komunitas === "boolean" ? res.komunitas : DEFAULT_FEATURE_FLAGS.komunitas,
          registrationApproval:
            typeof res.registrationApproval === "boolean"
              ? res.registrationApproval
              : DEFAULT_FEATURE_FLAGS.registrationApproval,
          selfiePresensi:
            typeof res.selfiePresensi === "boolean"
              ? res.selfiePresensi
              : DEFAULT_FEATURE_FLAGS.selfiePresensi,
        });
      }
    } catch {
      // Keep current/default flags on network failure
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setFaceRecognitionFeatureEnabled(Boolean(features.selfiePresensi));
  }, [features.selfiePresensi]);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const updateFeatures = useCallback(
    async (patch: Partial<FeatureFlags>) => {
      const prev = features;
      const optimistic: FeatureFlags = { ...prev, ...patch };
      setFeatures(optimistic);
      try {
        const res = await apiFetch<{ success: boolean; features?: FeatureFlags }>("/api/settings/features", {
          method: "PUT",
          body: JSON.stringify(optimistic),
        });
        const confirmed = res?.features ?? optimistic;
        setFeatures(confirmed);
        return confirmed;
      } catch (err) {
        setFeatures(prev);
        throw err;
      }
    },
    [features]
  );

  const value = useMemo<FeatureFlagsContextValue>(
    () => ({ features, loading, refresh, updateFeatures }),
    [features, loading, refresh, updateFeatures]
  );

  return <FeatureFlagsContext.Provider value={value}>{children}</FeatureFlagsContext.Provider>;
}
