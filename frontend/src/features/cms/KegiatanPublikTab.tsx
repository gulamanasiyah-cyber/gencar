import { useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, Check, Eye, MapPin, Pencil as IcoEdit, Plus, Save, Share2, Timer, Trash2 as IcoTrash, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import Select from "../../components/Select";
import SearchInput from "../../components/admin/SearchInput";
import ImageUploadInput from "../../components/admin/ImageUploadInput";
import RichTextEditor from "../../components/admin/RichTextEditor";
import DeleteConfirmModal from "../../components/DeleteConfirmModal";
import ReviewModal from "../../components/ReviewModal";
import CategoryInput from "../../components/CategoryInput";
import MapPickerModal from "../../components/MapPickerModal";
import MiniMapPreview from "../../components/MiniMapPreview";
import { labelKategori } from "../../lib/labelKategori";
import SplitPreviewLayout from "./SplitPreviewLayout";

type Row = {
  id: string;
  slug: string;
  judul: string;
  excerpt?: string | null;
  konten?: string | null;
  coverImage?: string | null;
  kategori?: string | null;
  kategoriAcara?: string;
  kategoriCustom?: string | null;
  tanggal: string;
  jam?: string | null;
  lokasi?: string | null;
  lat?: number | null;
  lng?: number | null;
  status: string;
  authorId?: string;
};

type AdminRole = "admin_daerah" | "admin_desa" | "admin_kelompok";

export default function KegiatanPublikTab({ role, userId }: { role: AdminRole; userId?: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "editor">("list");
  const [editing, setEditing] = useState<Row | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Row | null>(null);
  const [reviewTarget, setReviewTarget] = useState<Row | null>(null);
  const [reviewAction, setReviewAction] = useState<"approve" | "reject">("approve");

  const load = () => {
    apiFetch<unknown>(`/api/cms/kegiatan-publik?q=${encodeURIComponent(q)}`)
      .then((j: any) => setRows(j.data || j || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (viewMode === "list") load();
  }, [q, viewMode]);

  const handleDelete = (r: Row) => {
    setDeleteTarget(r);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setRows((p) => p.filter((x) => x.id !== id));
    await apiFetch(`/api/cms/kegiatan-publik/${id}`, { method: "DELETE" });
  };

  const existingCategories = Array.from(
    new Set([
      "Sambung Rutin",
      "Keakraban",
      "Pemantapan",
      "Lainnya",
      ...rows.map((r) => r.kategori || r.kategoriAcara).filter(Boolean),
    ])
  );

  const canEditItem = (r: Row) => role === "admin_daerah" || r.authorId === userId;

  if (viewMode === "editor") {
    return (
      <KegiatanPublikEditorPage
        initial={editing}
        existingCategories={existingCategories as string[]}
        role={role}
        onBack={() => setViewMode("list")}
        onSaveSuccess={() => {
          setViewMode("list");
          load();
        }}
      />
    );
  }

  return (
    <div>
      <div className="admin-toolbar" style={{ marginBottom: 12 }}>
        <SearchInput value={q} onChange={setQ} placeholder="Cari judul..." />
        <button
          type="button"
          className="btn btn-primary btn-sm btn-auto"
          onClick={() => {
            setEditing(null);
            setViewMode("editor");
          }}
          style={{ whiteSpace: "nowrap" }}
        >
          <Plus size={16} /> Buat <span className="hide-mobile">Kegiatan</span>
        </button>
      </div>

      <p className="muted hide-mobile" style={{ marginBottom: 14 }}>
        Kegiatan publik = etalase web (berbeda dengan Kegiatan internal absensi/GPS). Tampil di <code>/kegiatan</code>.
      </p>

      <div className="cms-card-grid">
        {rows.length === 0 && (
          <div className="lp-empty-card" style={{ gridColumn: "1/-1" }}>
            Belum ada kegiatan publik. Klik <strong>+ Buat Kegiatan Publik</strong> untuk mulai membuat.
          </div>
        )}
        {rows.map((r) => (
          <div key={r.id} className="card" style={{ padding: 14, display: "grid", gap: 8 }}>
            {r.coverImage && (
              <img
                src={r.coverImage}
                alt={r.judul}
                style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }}
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            )}
            <strong style={{ fontSize: 13, lineHeight: 1.3 }}>{r.judul}</strong>
            <span className="muted" style={{ fontSize: 11 }}>
              {r.slug} &bull; {labelKategori(r.kategoriAcara)} &bull; {r.tanggal} {r.jam || ""}
            </span>
            <span
              className={`pill ${r.status === "published" ? "pill-emerald" : r.status === "pending_review" ? "pill-amber" : "pill-slate"}`}
              style={{ width: "fit-content", fontSize: 10, padding: "2px 8px" }}
            >
              {r.status}
            </span>
            <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
              {role === "admin_daerah" && r.status === "pending_review" && (
                <>
                  <button type="button" className="btn btn-primary row-icon-btn" aria-label="Approve" title="Approve" onClick={() => { setReviewTarget(r); setReviewAction("approve"); }}>
                    <Check size={16} />
                  </button>
                  <button type="button" className="btn btn-danger row-icon-btn" aria-label="Reject" title="Reject" onClick={() => { setReviewTarget(r); setReviewAction("reject"); }}>
                    <X size={16} />
                  </button>
                </>
              )}
              {canEditItem(r) && (
              <>
              <button
                type="button"
                className="btn btn-ghost row-icon-btn"
                aria-label="Edit"
                title="Edit"
                onClick={() => {
                  setEditing(r);
                  setViewMode("editor");
                }}
              >
                <IcoEdit size={16} />
              </button>
              <button type="button" className="btn btn-danger row-icon-btn" aria-label="Hapus" title="Hapus" onClick={() => handleDelete(r)}>
                <IcoTrash size={16} />
              </button>
              </>
              )}
              <a
                href={`/kegiatan/${r.slug}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-ghost row-icon-btn"
                aria-label="Preview web publik"
                title="Preview web publik"
              >
                <Eye size={16} />
              </a>
            </div>
          </div>
        ))}
      </div>

      {deleteTarget && (
        <DeleteConfirmModal
          itemName={deleteTarget.judul}
          description={`Kegiatan publik "${deleteTarget.judul}" akan dihapus permanen.`}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
        />
      )}

      {reviewTarget && (
        <ReviewModal
          itemName={reviewTarget.judul}
          action={reviewAction}
          onClose={() => setReviewTarget(null)}
          onConfirm={async () => {
            await apiFetch(`/api/cms/kegiatan-publik/${reviewTarget.id}/${reviewAction}`, { method: "POST" });
            setReviewTarget(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function KegiatanPublikEditorPage({
  initial,
  existingCategories = [],
  role,
  onBack,
  onSaveSuccess,
}: {
  initial: Row | null;
  existingCategories?: string[];
  role: AdminRole;
  onBack: () => void;
  onSaveSuccess: (saved: any) => void;
}) {
  const [f, setF] = useState(() => ({
    judul: initial?.judul ?? "",
    slug: initial?.slug ?? "",
    excerpt: initial?.excerpt ?? "",
    konten: initial?.konten ?? "",
    coverImage: initial?.coverImage ?? "",
    kategori: initial?.kategoriAcara ?? "Sambung Rutin",
    kategoriAcara: initial?.kategoriAcara ?? "sambung_rutin",
    tanggal: initial?.tanggal ?? new Date().toISOString().slice(0, 10),
    jam: initial?.jam ?? "19:30",
    lokasi: initial?.lokasi ?? "Musala Al-Falah",
    lat: initial?.lat ?? null,
    lng: initial?.lng ?? null,
    status: initial?.status ?? "published",
  }));
  const [showMap, setShowMap] = useState(false);
  const [saving, setSaving] = useState(false);

  const valid = f.judul.trim().length >= 2 && f.tanggal;

  const handleSave = async () => {
    if (!valid) return;
    setSaving(true);
    try {
      const isEdit = !!initial?.id;
      const url = isEdit ? `/api/cms/kegiatan-publik/${initial.id}` : "/api/cms/kegiatan-publik";
      const method = isEdit ? "PUT" : "POST";
      const data = await apiFetch(url, {
        method,
        body: JSON.stringify({
          id: initial?.id,
          slug: f.slug || undefined,
          judul: f.judul.trim(),
          excerpt: f.excerpt || null,
          konten: f.konten || null,
          coverImage: f.coverImage || null,
          kategori: f.kategori,
          kategoriAcara: f.kategori.toLowerCase().replace(/\s+/g, "_"),
          tanggal: f.tanggal,
          jam: f.jam || null,
          lokasi: f.lokasi || null,
          lat: f.lat,
          lng: f.lng,
          status: f.status,
        }),
      });
      onSaveSuccess(data);
    } catch (e: any) {
      alert(e.message || "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cms-tentang-container">
      {/* Top Header */}
      <div className="cms-tentang-header">
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
          <button type="button" className="btn btn-ghost btn-sm btn-auto cms-action-btn" onClick={onBack} aria-label="Kembali" title="Kembali">
            <ArrowLeft size={16} /> <span className="hide-mobile">Kembali</span>
          </button>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ fontSize: 15, fontWeight: 800, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {initial ? "Edit Kegiatan Publik" : "Buat Kegiatan Baru"}
            </h2>
            <span className="muted hide-mobile" style={{ fontSize: 11 }}>Editor lengkap &amp; Live Preview detail</span>
          </div>
        </div>
        <div className="cms-tentang-actions">
          <button type="button" className="btn btn-primary btn-sm btn-auto cms-action-btn" disabled={!valid || saving} onClick={handleSave} aria-label="Simpan" title="Simpan">
            <Save size={16} /> <span className="hide-mobile">{saving ? "Menyimpan..." : role === "admin_daerah" ? "Simpan" : "Kirim Review"}</span>
          </button>
        </div>
      </div>

      <SplitPreviewLayout
        storageKey="preview_kegiatan"
        defaultSplit={50}
        form={
          <div className="cms-section-card" style={{ padding: 18, display: "grid", gap: 14, overflow: "visible" }}>
            <div className="field">
              <label>Judul Kegiatan Publik *</label>
              <input
                value={f.judul}
                onChange={(e) => setF({ ...f, judul: e.target.value })}
                placeholder="Mis. Ngaji Rutin Selasa Malam &mdash; bedah kitab..."
                style={{ fontSize: 15, fontWeight: 700 }}
              />
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>Kategori</label>
                <CategoryInput
                  value={f.kategori}
                  onChange={(v) => setF({ ...f, kategori: v })}
                  existingCategories={existingCategories}
                  placeholder="Ketik atau pilih kategori..."
                />
              </div>

              <div className="field">
                <label>Status Publikasi</label>
                <Select
                  value={f.status}
                  onChange={(v) => setF({ ...f, status: v })}
                  ariaLabel="Status Publikasi"
                  searchable={false}
                  options={[
                    ...(role === "admin_daerah" ? [{ value: "published", label: "Published (Tayang)" }] : []),
                    { value: "pending_review", label: "Pending Review" },
                    { value: "draft", label: "Draft (Tersimpan)" },
                  ]}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label>Tanggal Acara *</label>
                <input type="date" value={f.tanggal} onChange={(e) => setF({ ...f, tanggal: e.target.value })} />
              </div>
              <div className="field">
                <label>Waktu / Jam</label>
                <input type="time" value={f.jam} onChange={(e) => setF({ ...f, jam: e.target.value })} />
              </div>
            </div>

            <div className="field">
              <label>Slug Custom (Opsional)</label>
              <input
                value={f.slug}
                onChange={(e) => setF({ ...f, slug: e.target.value })}
                placeholder="Auto-generate dari judul"
              />
            </div>

            <div className="field">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <label style={{ margin: 0 }}>Lokasi &amp; Alamat Acara</label>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ display: "inline-flex", gap: 6, alignItems: "center", padding: "4px 8px", fontSize: 12 }}
                  onClick={() => setShowMap(true)}
                >
                  <MapPin size={13} color="var(--primary)" />
                  <span>Pilih dari Peta (GPS)</span>
                </button>
              </div>
              <textarea
                rows={2}
                value={f.lokasi}
                onChange={(e) => setF({ ...f, lokasi: e.target.value })}
                placeholder="Tulis nama gedung, musala, atau alamat lengkap kegiatan..."
                style={{ resize: "vertical" }}
              />
              {f.lat != null && f.lng != null && (
                <>
                  <div className="muted" style={{ fontSize: 11, marginTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>📍 Titik GPS: <b>{f.lat.toFixed(5)}, {f.lng.toFixed(5)}</b></span>
                    <button
                      type="button"
                      className="btn btn-ghost row-icon-btn"
                      style={{ color: "#dc2626", width: 28, height: 28, padding: 0 }}
                      onClick={() => setF({ ...f, lat: null, lng: null })}
                      title="Hapus Titik GPS"
                      aria-label="Hapus Titik GPS"
                    >
                      <IcoTrash size={14} />
                    </button>
                  </div>
                  <MiniMapPreview lat={f.lat} lng={f.lng} label={f.lokasi || f.judul} height={150} />
                </>
              )}
            </div>

            <ImageUploadInput
              label="Banner / Cover Kegiatan"
              value={f.coverImage || ""}
              onChange={(val) => setF({ ...f, coverImage: val })}
              placeholder="Pilih file foto atau tempel URL gambar..."
            />

            <div className="field">
              <label>Ringkasan Singkat (Excerpt)</label>
              <textarea
                rows={2}
                value={f.excerpt}
                onChange={(e) => setF({ ...f, excerpt: e.target.value })}
                placeholder="Ringkasan 1-2 kalimat untuk kartu depan..."
                maxLength={300}
              />
            </div>

            <div className="field">
              <label>Konten Lengkap Kegiatan (Rich Text Editor)</label>
              <RichTextEditor
                value={f.konten || ""}
                onChange={(html) => setF({ ...f, konten: html })}
                placeholder="Tulis deskripsi detail kegiatan di sini... Gunakan toolbar untuk susunan acara, kutipan, poin, dll."
                minHeight={240}
              />
            </div>
          </div>
        }
        preview={
          <div className="pub-section pub-detail">
            <div style={{ fontSize: 13, fontWeight: 700, display: "inline-flex", gap: 6, alignItems: "center", width: "fit-content", color: "var(--pub-ink)" }}>
              <ArrowLeft size={14} /> Semua kegiatan
            </div>

            <div className="pub-detail-hero" style={{ marginTop: 12 }}>
              {f.coverImage ? (
                <img src={f.coverImage} alt={f.judul || "Cover"} style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 16 }} />
              ) : (
                <div style={{ height: 180, background: "var(--pub-paper-2)", borderRadius: 16, border: "1px dashed var(--pub-line)", display: "grid", placeItems: "center", color: "var(--pub-muted)" }}>
                  Tanpa Cover Banner
                </div>
              )}
            </div>

                  <div className="pub-detail-meta" style={{ marginTop: 12 }}>
                    <span className="pub-tag">{labelKategori(f.kategori) || "Kegiatan"}</span>
                    <span>
                      <CalendarDays size={12} /> {f.tanggal || "Tanggal"} {f.jam ? `· ${f.jam} WIB` : ""}
                    </span>
                    <span>
                      <MapPin size={12} /> {f.lokasi || "Lokasi kegiatan"}
                    </span>
                    <span className="pill pill-amber" style={{ gap: 4 }}>
                      <Timer size={11} /> Akan datang
                    </span>
                  </div>

            <h1 className="pub-detail-title" style={{ fontSize: 24, marginTop: 8 }}>
              {f.judul || "Judul Kegiatan Akan Muncul Di Sini"}
            </h1>

            {f.excerpt && <p className="pub-detail-excerpt">{f.excerpt}</p>}

            <div className="pub-prose" style={{ marginTop: 16 }}>
              {f.konten ? (
                <div dangerouslySetInnerHTML={{ __html: f.konten }} />
              ) : (
                <p style={{ color: "var(--pub-muted)", fontStyle: "italic" }}>
                  Deskripsi lengkap kegiatan publik belum diisi...
                </p>
              )}
            </div>

            <div className="pub-detail-actions" style={{ marginTop: 24 }}>
              <span className="btn-lime" style={{ pointerEvents: "none" }}>
                <Share2 size={14} /> Share ke WhatsApp
              </span>
            </div>
          </div>
        }
      />

      {showMap && (
        <MapPickerModal
          open={showMap}
          initialLat={f.lat}
          initialLng={f.lng}
          radiusM={100}
          onClose={() => setShowMap(false)}
          onPick={(lat, lng, label) => {
            setF((prev) => ({
              ...prev,
              lat,
              lng,
              lokasi: label && (!prev.lokasi || prev.lokasi === "Musala Al-Falah") ? label : prev.lokasi || label || "",
            }));
            setShowMap(false);
          }}
        />
      )}
    </div>
  );
}
