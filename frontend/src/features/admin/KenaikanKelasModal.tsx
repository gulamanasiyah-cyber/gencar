import { useState, useEffect, useMemo } from "react";
import { GraduationCap, ArrowRight, CheckCircle2, X, Search, AlertTriangle } from "lucide-react";
import { apiFetch } from "../../lib/api";

type PromotionCandidate = {
  id: string;
  nama: string;
  nomorUnik: string | null;
  desaNama: string;
  kelompokNama: string;
  currentKelas: string | null;
  currentPendidikan: string | null;
  groupKey: string;
  fromLabel: string;
  toLabel: string;
  nextKelas: string | null;
  nextPendidikan: string;
  nextKategori: string;
  nextKategoriUsia: string;
};

type PreviewResponse = {
  candidates: PromotionCandidate[];
  total: number;
  summary: Record<string, number>;
};

export default function KenaikanKelasModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [luluskanKelas12, setLuluskanKelas12] = useState(true);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [doneCount, setDoneCount] = useState<number | null>(null);
  const [candidates, setCandidates] = useState<PromotionCandidate[]>([]);
  const [summary, setSummary] = useState<Record<string, number>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr(null);
    apiFetch<PreviewResponse>(`/api/generus/naik-kelas/preview?luluskanKelas12=${luluskanKelas12 ? "1" : "0"}`)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.candidates) ? res.candidates : [];
        setCandidates(list);
        setSummary(res?.summary || {});
        setSelectedIds(new Set(list.map((c) => c.id)));
      })
      .catch((e: any) => {
        if (!active) return;
        setErr(e?.message || "Gagal memuat preview kenaikan kelas");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [luluskanKelas12]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return candidates;
    return candidates.filter(
      (c) =>
        c.nama.toLowerCase().includes(t) ||
        (c.nomorUnik || "").toLowerCase().includes(t) ||
        c.kelompokNama.toLowerCase().includes(t) ||
        c.desaNama.toLowerCase().includes(t) ||
        c.fromLabel.toLowerCase().includes(t) ||
        c.toLabel.toLowerCase().includes(t),
    );
  }, [candidates, q]);

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllFiltered() {
    const allChecked = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of filtered) {
        if (allChecked) next.delete(c.id);
        else next.add(c.id);
      }
      return next;
    });
  }

  async function handleApply() {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Naikkan kelas/jenjang untuk ${selectedIds.size} anggota terpilih? Perubahan ini langsung tersimpan ke database.`)) {
      return;
    }
    setApplying(true);
    setErr(null);
    try {
      const res = await apiFetch<{ ok: boolean; updatedCount: number }>("/api/generus/naik-kelas/apply", {
        method: "POST",
        body: JSON.stringify({
          ids: Array.from(selectedIds),
          luluskanKelas12,
        }),
      });
      setDoneCount(res.updatedCount ?? selectedIds.size);
      onSuccess();
    } catch (e: any) {
      setErr(e?.message || "Gagal menjalankan kenaikan kelas");
    } finally {
      setApplying(false);
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.55)",
        zIndex: 1000,
        display: "grid",
        placeItems: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="card"
        style={{
          width: "min(680px, 100%)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          padding: 0,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 18px",
            borderBottom: "1px solid var(--border, #e2e8f0)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: "#ecfdf5", color: "#059669", display: "grid", placeItems: "center" }}>
              <GraduationCap size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Wizard Kenaikan Kelas Tahunan</h3>
              <div className="muted" style={{ fontSize: 12 }}>Naikkan kelas Generus (7→12) &amp; luluskan Kelas 12 ke USMAN secara massal</div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 18, overflowY: "auto", display: "grid", gap: 14, flex: 1 }}>
          {doneCount !== null ? (
            <div style={{ textAlign: "center", padding: "24px 12px", display: "grid", gap: 10, justifyItems: "center" }}>
              <CheckCircle2 size={44} color="#059669" />
              <div style={{ fontSize: 17, fontWeight: 800 }}>Kenaikan Kelas Berhasil!</div>
              <div className="muted" style={{ fontSize: 13 }}>
                Sebanyak <strong>{doneCount} anggota</strong> telah diperbarui kelas dan jenjang pendidikannya.
              </div>
              <button type="button" className="btn btn-primary" onClick={onClose} style={{ marginTop: 6 }}>
                Selesai
              </button>
            </div>
          ) : (
            <>
              {/* Options */}
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: "#f8fafc",
                  border: "1px solid var(--border, #e2e8f0)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={luluskanKelas12}
                    onChange={(e) => setLuluskanKelas12(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Luluskan Kelas 12 SMA menjadi USMAN (Usia Mandiri)</span>
                </label>
                <span className="pill pill-emerald" style={{ fontSize: 11.5, fontWeight: 700 }}>
                  Terpilih: {selectedIds.size} / {candidates.length}
                </span>
              </div>

              {/* Summary badges */}
              {Object.keys(summary).length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {Object.entries(summary).map(([k, count]) => (
                    <span key={k} className="pill pill-slate" style={{ fontSize: 11.5, fontWeight: 700 }}>
                      {k.replace("->", " → ")}: {count}
                    </span>
                  ))}
                </div>
              )}

              {err && (
                <div style={{ padding: "10px 12px", borderRadius: 10, background: "#fef2f2", color: "#991b1b", fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
                  <AlertTriangle size={15} /> {err}
                </div>
              )}

              {/* Search & Select All */}
              {candidates.length > 0 && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <div style={{ position: "relative", flex: "1 1 200px" }}>
                    <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Filter nama, kelompok, atau kelas..."
                      style={{ width: "100%", paddingLeft: 32, fontSize: 13 }}
                    />
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={toggleAllFiltered}>
                    {filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id)) ? "Batal Pilih Semua" : "Pilih Semua"}
                  </button>
                </div>
              )}

              {loading ? (
                <div className="muted" style={{ textAlign: "center", padding: 24, fontSize: 13 }}>
                  Memindai data kelas Generus di wilayah Anda...
                </div>
              ) : filtered.length === 0 ? (
                <div className="muted" style={{ textAlign: "center", padding: 24, fontSize: 13 }}>
                  Tidak ada Generus dengan data kelas (7–12) yang memenuhi syarat kenaikan kelas.
                </div>
              ) : (
                <div style={{ display: "grid", gap: 6, maxHeight: 340, overflowY: "auto", paddingRight: 2 }}>
                  {filtered.map((c) => {
                    const checked = selectedIds.has(c.id);
                    return (
                      <label
                        key={c.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "9px 12px",
                          borderRadius: 10,
                          border: `1px solid ${checked ? "#a7f3d0" : "var(--border, #e2e8f0)"}`,
                          background: checked ? "#f0fdf4" : "#fff",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(c.id)}
                          style={{ width: 16, height: 16, flexShrink: 0 }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {c.nama}
                          </div>
                          <div className="muted" style={{ fontSize: 11.5 }}>
                            {c.kelompokNama} · {c.desaNama} {c.nomorUnik ? `· ${c.nomorUnik}` : ""}
                          </div>
                        </div>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700, flexShrink: 0 }}>
                          <span className="pill pill-slate">{c.fromLabel}</span>
                          <ArrowRight size={13} color="#059669" />
                          <span className={`pill ${c.groupKey === "12->USMAN" ? "pill-amber" : "pill-emerald"}`}>{c.toLabel}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {doneCount === null && (
          <div
            style={{
              padding: "12px 18px",
              borderTop: "1px solid var(--border, #e2e8f0)",
              display: "flex",
              justifyContent: "flex-end",
              gap: 8,
            }}
          >
            <button type="button" className="btn btn-ghost" onClick={onClose}>Batal</button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={applying || loading || selectedIds.size === 0}
              onClick={handleApply}
            >
              {applying ? "Memproses..." : `Terapkan Kenaikan (${selectedIds.size})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
