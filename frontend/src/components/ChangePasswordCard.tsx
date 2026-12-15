import { useState } from "react";
import { KeyRound, Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { apiFetch } from "../lib/api";

export default function ChangePasswordCard({ compact = false }: { compact?: boolean }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setOk(null);
    if (!currentPassword) {
      setErr("Password saat ini wajib diisi.");
      return;
    }
    if (newPassword.length < 8) {
      setErr("Password baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErr("Konfirmasi password baru tidak cocok.");
      return;
    }
    if (newPassword === currentPassword) {
      setErr("Password baru tidak boleh sama dengan password saat ini.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setOk("Password berhasil diperbarui.");
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Gagal mengganti password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card" style={{ padding: compact ? 16 : 20, display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: "rgba(15, 118, 110, 0.1)",
            color: "#0f766e",
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
          }}
        >
          <KeyRound size={18} />
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>Ganti Password</h3>
          <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
            Gunakan password minimal 8 karakter untuk menjaga keamanan akun.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "grid", gap: 10 }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>Password Saat Ini</span>
          <div style={{ position: "relative" }}>
            <input
              type={showCurrent ? "text" : "password"}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Masukkan password saat ini"
              autoComplete="current-password"
              style={{ width: "100%", padding: "9px 38px 9px 12px", borderRadius: 10, border: "1.5px solid var(--line)", fontSize: 13 }}
            />
            <button
              type="button"
              onClick={() => setShowCurrent((v) => !v)}
              aria-label="Tampilkan password saat ini"
              style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted)", padding: 4 }}
            >
              {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>Password Baru</span>
          <div style={{ position: "relative" }}>
            <input
              type={showNew ? "text" : "password"}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              autoComplete="new-password"
              style={{ width: "100%", padding: "9px 38px 9px 12px", borderRadius: 10, border: "1.5px solid var(--line)", fontSize: 13 }}
            />
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              aria-label="Tampilkan password baru"
              style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--muted)", padding: 4 }}
            >
              {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>Konfirmasi Password Baru</span>
          <input
            type={showNew ? "text" : "password"}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Ulangi password baru"
            autoComplete="new-password"
            style={{ width: "100%", padding: "9px 12px", borderRadius: 10, border: "1.5px solid var(--line)", fontSize: 13 }}
          />
        </label>

        {err && (
          <div style={{ fontSize: 12, color: "#991b1b", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 10, padding: "8px 10px" }}>
            {err}
          </div>
        )}
        {ok && (
          <div style={{ fontSize: 12, color: "#065f46", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 10, padding: "8px 10px", display: "flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={15} /> {ok}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={saving} style={{ justifySelf: "start", marginTop: 2 }}>
          {saving ? "Menyimpan..." : "Simpan Password Baru"}
        </button>
      </form>
    </div>
  );
}
