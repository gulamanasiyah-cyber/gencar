/** Ported from lib/audit.ts — framework agnostic, Workers-safe */
type AuditAction = "LOGIN_SUCCESS" | "LOGIN_FAILED" | "SECURITY_ALERT" | "DATA_MODIFIED" | string;
type AuditUser = { email?: string; id?: string; role?: string } | "GUEST";

interface AuditObjectPayload {
  action: AuditAction;
  userId?: string;
  targetId?: string;
  details?: Record<string, any>;
}

export function logAuditActivity(
  action: AuditAction,
  user: AuditUser,
  details: Record<string, any>
): void;
export function logAuditActivity(
  _env: unknown,
  payload: AuditObjectPayload
): void;
export function logAuditActivity(
  actionOrEnv: AuditAction | unknown,
  userOrPayload: AuditUser | AuditObjectPayload,
  details?: Record<string, any>
): void {
  const SENSITIVE_KEYS = ["password", "token", "secret", "authorization", "cookie"];
  const maskSensitiveData = (obj: any): any => {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(maskSensitiveData);
    const maskedObj: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (SENSITIVE_KEYS.includes(key.toLowerCase())) maskedObj[key] = "[REDACTED]";
      else if (typeof value === "object") maskedObj[key] = maskSensitiveData(value);
      else maskedObj[key] = value;
    }
    return maskedObj;
  };

  let action: AuditAction;
  let user: AuditUser;
  let rawDetails: Record<string, any>;

  if (
    details === undefined &&
    userOrPayload &&
    typeof userOrPayload === "object" &&
    "action" in userOrPayload
  ) {
    const p = userOrPayload as AuditObjectPayload;
    action = p.action;
    user = p.userId ? { id: p.userId } : "GUEST";
    rawDetails = { ...(p.details ?? {}), ...(p.targetId ? { targetId: p.targetId } : {}) };
  } else {
    action = String(actionOrEnv);
    user = userOrPayload as AuditUser;
    rawDetails = details ?? {};
  }

  const safeDetails = maskSensitiveData(rawDetails);
  const timestamp = new Date().toISOString();
  const logEntry = { timestamp, action, user, details: safeDetails };
  console.log(JSON.stringify({ severity: "INFO", source: "AuthAudit", ...logEntry }));
}
