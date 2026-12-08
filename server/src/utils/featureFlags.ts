import type { MiddlewareHandler } from "hono";
import { eq } from "drizzle-orm";
import { settings } from "../../../shared/schema";
import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAGS_SETTING_KEY,
  parseFeatureFlags,
  type FeatureFlagKey,
  type FeatureFlags,
} from "../../../shared/featureFlags";
import { getDb } from "./db";
import type { JWTPayload } from "../middleware/auth";

export async function getFeatureFlags(env: { DB: D1Database }): Promise<FeatureFlags> {
  try {
    const db = getDb(env);
    const row: any = await db.query.settings.findFirst({
      where: eq(settings.key, FEATURE_FLAGS_SETTING_KEY),
    });
    return parseFeatureFlags(row?.value);
  } catch {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
}

export function requireFeatureEnabled(flag: FeatureFlagKey): MiddlewareHandler {
  return async (c, next) => {
    const session = c.get("user" as any) as JWTPayload | undefined;
    // Admin Daerah tetap diizinkan mengakses endpoint untuk keperluan moderasi/inspeksi data
    if (session?.role === "admin_daerah") {
      await next();
      return;
    }
    const flags = await getFeatureFlags(c.env as any);
    if (!flags[flag]) {
      return c.json(
        {
          error: "Fitur ini sedang disembunyikan sementara oleh Admin Daerah.",
          featureDisabled: true,
          feature: flag,
        },
        403
      );
    }
    await next();
  };
}
