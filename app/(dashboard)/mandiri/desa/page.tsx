"use client";

import Topbar from "@/components/Topbar";
import { useState, useEffect, useCallback } from "react";
import Swal from "sweetalert2";
import { Plus, Trash2, ChevronDown, ChevronRight, MapPin, Map, Users, Info, ToggleLeft, ToggleRight, Link2 } from "lucide-react";

interface MandiriDaerahItem { id: number; nama: string; isActive?: number; }
interface MandiriDesaItem { id: number; nama: string; mandiriDaerahId: number; daerahNama: string | null; kota: string | null; }
interface MandiriKelompokItem { id: number; nama: string; mandiriDesaId: number; desaNama: string | null; }
interface KegiatanItem { id: string; judul: string; tanggal: string; }

export default function MandiriDesaTreePage() {
  const [daerahList, setDaerahList] = useState<MandiriDaerahItem[]>([]);
  const [desaList, setDesaList] = useState<MandiriDesaItem[]>([]);
  const [kelompokList, setKelompokList] = useState<MandiriKelompokItem[]>([]);
  const [kegiatanList, setKegiatanList] = useState<KegiatanItem[]>([]);
  const [selectedKegiatan, setSelectedKegiatan] = useState("");
  const [activeKegiatanId, setActiveKegiatanId] = useState("");
  const [loading, setLoading] = useState(true);
  const [newDaerahName, setNewDaerahName] = useState("");
  const [error, setError] = useState("");
  const [userRole, setUserRole] = useState("");
  const [daftarWilayahStatus, setDaftarWilayahStatus] = useState("open");
  const [selectedFilterDaerah, setSelectedFilterDaerah] = useState("all");
  const [searchDaerahQuery, setSearchDaerahQuery] = useState("");
  
  // Collapse/Expand state
  const [collapsedDaerahs, setCollapsedDaerahs] = useState<Record<number, boolean>>({});
  const [collapsedDesas, setCollapsedDesas] = useState<Record<number, boolean>>({});

  const fetchAll = useCallback(async (kegId?: string) => {
    setLoading(true);
    try {
      const targetKegId = kegId !== undefined ? kegId : selectedKegiatan;
      const daerahUrl = targetKegId ? `/api/mandiri/daerah?kegiatanId=${targetKegId}` : "/api/mandiri/daerah";
      const [da, de, ke] = await Promise.all([
        fetch(daerahUrl, { cache: 'no-store' }).then((r) => r.json()),
        fetch("/api/mandiri/desa", { cache: 'no-store' }).then((r) => r.json()),
        fetch("/api/mandiri/kelompok", { cache: 'no-store' }).then((r) => r.json()),
      ]);
      setDaerahList(Array.isArray(da) ? da : []);
      setDesaList(Array.isArray(de) ? de : []);
      setKelompokList(Array.isArray(ke) ? ke : []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [selectedKegiatan]);

  useEffect(() => { 
    async function init() {
      let activeId = "";
      try {
        const [kegRes, activeRes, statusRes] = await Promise.all([
          fetch("/api/mandiri/kegiatan", { cache: 'no-store' }),
          fetch("/api/public/mandiri/settings?key=mandiri_active_kegiatan_id", { cache: 'no-store' }),
          fetch("/api/public/mandiri/settings?key=mandiri_daftar_wilayah_status", { cache: 'no-store' })
        ]);
        const [kegs, activeJson, statusJson] = await Promise.all([
          kegRes.json(),
          activeRes.json(),
          statusRes.json(),
        ]);

        setKegiatanList(Array.isArray(kegs) ? kegs : []);
        activeId = activeJson.value || (Array.isArray(kegs) && kegs.length > 0 ? kegs[0].id : "");
        setActiveKegiatanId(activeId);
        setSelectedKegiatan(activeId);
        setDaftarWilayahStatus(statusJson.value || "open");
      } catch (err) {
        console.error("Init error in MandiriDesaPage:", err);
      }

      // Dengan kegiatan aktif, daftar daerah/desa/kelompok dimuat oleh efek
      // `selectedKegiatan` di bawah (sebelumnya dimuat dua kali). Tanpa kegiatan
      // aktif efek itu tidak berjalan, jadi muat di sini.
      if (!activeId) await fetchAll("");
    }
    init();
    fetch("/api/profile", { cache: 'no-store' }).then(r => r.json()).then(d => setUserRole(d.role || ""));
  }, []);

  useEffect(() => {
    if (selectedKegiatan) {
      fetchAll(selectedKegiatan);
    }
  }, [selectedKegiatan]);

  const handleToggleDaftarWilayah = async () => {
    const newStatus = daftarWilayahStatus === "open" ? "closed" : "open";
    try {
      const res = await fetch("/api/mandiri/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: "mandiri_daftar_wilayah_status", value: newStatus }),
      });
      if(res.ok) {
         setDaftarWilayahStatus(newStatus);
         Swal.fire({ 
           icon: 'success', 
           title: 'Berhasil', 
           text: `Pendaftaran wilayah sekarang ${newStatus === "open" ? 'dibuka' : 'ditutup'}.`, 
           toast: true, position: 'top-end', showConfirmButton: false, timer: 1500 
         });
      } else {
         const err = await res.json();
         Swal.fire({ icon: 'error', title: 'Gagal', text: err.error || "Gagal mengubah status pendaftaran wilayah" });
      }
    } catch(err) {
      Swal.fire({ icon: 'error', title: 'Error', text: "Terjadi kesalahan koneksi" });
    }
  };

  const handleSetSystemActiveKegiatan = async (kegId: string) => {
    try {
      const res = await fetch("/api/mandiri/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "mandiri_active_kegiatan_id", value: kegId }),
      });
      if (res.ok) {
        setActiveKegiatanId(kegId);
        Swal.fire({
          icon: 'success',
          title: 'Berhasil',
          text: 'Kegiatan ini berhasil dijadikan Kegiatan Aktif Utama!',
          timer: 1500,
          showConfirmButton: false,
          toast: true,
          position: 'top-end'
        });
      }
    } catch {
      Swal.fire({ icon: 'error', title: 'Error', text: "Gagal mengubah kegiatan aktif utama" });
    }
  };

  const handleToggleDaerahActive = async (daerahId: number, currentActive: boolean) => {
    if (!selectedKegiatan) {
      Swal.fire({ icon: 'warning', title: 'Perhatian', text: 'Silakan pilih kegiatan terlebih dahulu' });
      return;
    }
    try {
      const res = await fetch("/api/mandiri/daerah", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: daerahId,
          kegiatanId: selectedKegiatan,
          isActive: !currentActive
        })
      });
      if (res.ok) {
        setDaerahList(prev => prev.map(d => d.id === daerahId ? { ...d, isActive: !currentActive ? 1 : 0 } : d));
        Swal.fire({
          icon: 'success',
          title: 'Status Diperbarui',
          text: `Daerah berhasil di-${!currentActive ? 'aktifkan' : 'nonaktifkan'} untuk kegiatan ini.`,
          timer: 1500,
          showConfirmButton: false,
          toast: true,
          position: 'top-end'
        });
      } else {
        const err = await res.json();
        Swal.fire({ icon: 'error', title: 'Gagal', text: err.error || "Gagal mengubah status aktif daerah" });
      }
    } catch (e) {
      console.error(e);
      Swal.fire({ icon: 'error', title: 'Error', text: "Terjadi kesalahan sistem" });
    }
  };

  const handleToggleAllDaerahActive = async (targetActive: boolean) => {
    if (!selectedKegiatan) {
      Swal.fire({ icon: 'warning', title: 'Perhatian', text: 'Silakan pilih kegiatan terlebih dahulu' });
      return;
    }
    try {
      setLoading(true);
      await Promise.all(
        daerahList.map(d =>
          fetch("/api/mandiri/daerah", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: d.id,
              kegiatanId: selectedKegiatan,
              isActive: targetActive
            })
          })
        )
      );
      setDaerahList(prev => prev.map(d => ({ ...d, isActive: targetActive ? 1 : 0 })));
      Swal.fire({
        icon: 'success',
        title: 'Status Diperbarui',
        text: `Semua daerah berhasil di-${targetActive ? 'aktifkan' : 'nonaktifkan'} untuk kegiatan ini.`,
        timer: 1500,
        showConfirmButton: false,
        toast: true,
        position: 'top-end'
      });
    } catch (e) {
      console.error(e);
      Swal.fire({ icon: 'error', title: 'Error', text: "Terjadi kesalahan sistem saat memperbarui semua daerah" });
    } finally {
      setLoading(false);
    }
  };

  const handleAddDaerah = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDaerahName.trim()) return;
    setError("");
    const res = await fetch("/api/mandiri/daerah", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nama: newDaerahName, kegiatanId: selectedKegiatan }),
    });
    if (!res.ok) { 
      const d = await res.json(); 
      Swal.fire({ icon: 'error', title: 'Gagal', text: d.error });
      setError(d.error); 
      return; 
    }
    Swal.fire({ icon: 'success', title: 'Berhasil', text: 'Daerah baru berhasil ditambahkan', timer: 1500, showConfirmButton: false });
    setNewDaerahName("");
    fetchAll();
  };

  const handleAddDesa = async (daerahId: number, daerahNama: string) => {
    const { value: desaNama } = await Swal.fire({
      title: 'Tambah Desa Baru',
      text: `Masukkan nama desa untuk daerah: ${daerahNama}`,
      input: 'text',
      inputPlaceholder: 'Nama desa...',
      showCancelButton: true,
      confirmButtonText: 'Tambah',
      cancelButtonText: 'Batal',
      inputValidator: (value) => {
        if (!value) {
          return 'Nama desa tidak boleh kosong!';
        }
      }
    });

    if (desaNama) {
      const res = await fetch("/api/mandiri/desa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama: desaNama.trim(), mandiriDaerahId: daerahId }),
      });
      if (res.ok) {
        Swal.fire({ icon: 'success', title: 'Berhasil', text: 'Desa berhasil ditambahkan', timer: 1500, showConfirmButton: false });
        fetchAll();
      } else {
        const d = await res.json();
        Swal.fire({ icon: 'error', title: 'Gagal', text: d.error || 'Gagal menambahkan desa' });
      }
    }
  };

  const handleAddKelompok = async (desaId: number, desaNama: string) => {
    const { value: kelompokNama } = await Swal.fire({
      title: 'Tambah Kelompok Baru',
      text: `Masukkan nama kelompok untuk desa: ${desaNama}`,
      input: 'text',
      inputPlaceholder: 'Nama kelompok...',
      showCancelButton: true,
      confirmButtonText: 'Tambah',
      cancelButtonText: 'Batal',
      inputValidator: (value) => {
        if (!value) {
          return 'Nama kelompok tidak boleh kosong!';
        }
      }
    });

    if (kelompokNama) {
      const res = await fetch("/api/mandiri/kelompok", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nama: kelompokNama.trim(), mandiriDesaId: desaId }),
      });
      if (res.ok) {
        Swal.fire({ icon: 'success', title: 'Berhasil', text: 'Kelompok berhasil ditambahkan', timer: 1500, showConfirmButton: false });
        fetchAll();
      } else {
        const d = await res.json();
        Swal.fire({ icon: 'error', title: 'Gagal', text: d.error || 'Gagal menambahkan kelompok' });
      }
    }
  };

  const handleDeleteDaerah = async (id: number, name: string) => {
    const res = await Swal.fire({
      title: 'Hapus Daerah?',
      text: `Seluruh data desa dan kelompok di bawah "${name}" akan ikut terhapus permanen!`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Hapus!',
      cancelButtonText: 'Batal'
    });
    
    if (res.isConfirmed) {
      await fetch(`/api/mandiri/daerah?id=${id}`, { method: "DELETE" });
      Swal.fire({ icon: 'success', title: 'Terhapus!', text: 'Daerah berhasil dihapus.', timer: 1500, showConfirmButton: false });
      fetchAll();
    }
  };

  const handleDeleteDesa = async (id: number, name: string) => {
    const res = await Swal.fire({
      title: 'Hapus Desa?',
      text: `Seluruh data kelompok di bawah "${name}" akan ikut terhapus!`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Hapus!',
      cancelButtonText: 'Batal'
    });
    
    if (res.isConfirmed) {
      await fetch(`/api/mandiri/desa?id=${id}`, { method: "DELETE" });
      Swal.fire({ icon: 'success', title: 'Terhapus!', text: 'Desa berhasil dihapus.', timer: 1500, showConfirmButton: false });
      fetchAll();
    }
  };

  const handleDeleteKelompok = async (id: number, name: string) => {
    const res = await Swal.fire({
      title: 'Hapus Kelompok?',
      text: `Data kelompok "${name}" akan terhapus permanen!`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Ya, Hapus!',
      cancelButtonText: 'Batal'
    });
    
    if (res.isConfirmed) {
      await fetch(`/api/mandiri/kelompok?id=${id}`, { method: "DELETE" });
      Swal.fire({ icon: 'success', title: 'Terhapus!', text: 'Kelompok berhasil dihapus.', timer: 1500, showConfirmButton: false });
      fetchAll();
    }
  };

  const handleShowAllLinks = () => {
    const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/mandiri/daftar-wilayah`;
    Swal.fire({
      title: '<span style="font-size:17px;font-weight:800">🔗 Link Pendaftaran</span>',
      html: `
        <div style="text-align:left">
          <div style="display:flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-bottom:14px">
            <span style="font-size:12px;color:#1e293b;word-break:break-all;flex:1;font-family:monospace">${url}</span>
            <button id="swal-copy-umum" onclick="navigator.clipboard.writeText('${url}').then(()=>{var b=document.getElementById('swal-copy-umum');b.textContent='✓ Tersalin';b.style.background='#dcfce7';b.style.color='#16a34a';setTimeout(()=>{b.textContent='Salin';b.style.background='#eff6ff';b.style.color='#2563eb';},2000)})" style="border:none;background:#eff6ff;color:#2563eb;padding:5px 12px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:700;white-space:nowrap;flex-shrink:0">Salin</button>
          </div>
          <div style="display:flex;justify-content:center;margin-bottom:8px">
            <img src="https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(url)}" alt="QR Code" style="border-radius:8px;border:1px solid #e2e8f0" onerror="this.style.display='none'" />
          </div>
          <p style="text-align:center;font-size:11px;color:#94a3b8;margin:0">Bagikan link atau scan QR code ini ke peserta</p>
        </div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      width: 420,
    });
  };

  // Toggle collapse handlers
  const toggleDaerahCollapse = (id: number) => {
    setCollapsedDaerahs(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleDesaCollapse = (id: number) => {
    setCollapsedDesas(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Build the hierarchical tree data
  const treeData = daerahList.map(daerah => {
    const desas = desaList
      .filter(desa => desa.mandiriDaerahId === daerah.id)
      .map(desa => {
        const kelompoks = kelompokList.filter(kel => kel.mandiriDesaId === desa.id);
        return { ...desa, kelompoks };
      });
    return { ...daerah, desas };
  });

  return (
    <div>
      <Topbar title="Usia Mandiri/Nikah - Kelola Wilayah" role={userRole} />
      <div className="page-content wil-page" style={{ maxWidth: "1400px", margin: "0 auto", padding: "24px" }}>
        
        <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px", marginBottom: "28px" }}>
          <div className="page-header-left">
            <h2 style={{ fontSize: "24px", fontWeight: 700, color: "#0f172a", marginBottom: "6px" }}>Kelola Wilayah & Kelompok (Tree View)</h2>
            <p style={{ color: "#64748b", fontSize: "14px" }}>Kelola daerah rujukan, desa, dan kelompok peserta dalam satu peta hirarki struktur</p>
          </div>
          <div className="wil-header-actions" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <div className="wil-wrapbox" style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", background: "#f8fafc", padding: "8px 14px", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
              <span style={{ fontSize: "14px", fontWeight: 600, color: "#475569" }}>Filter Kegiatan:</span>
              <select
                value={selectedKegiatan}
                onChange={(e) => setSelectedKegiatan(e.target.value)}
                style={{
                  padding: "8px 12px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  fontSize: "14px",
                  fontWeight: 600,
                  color: "#1e293b",
                  backgroundColor: "#fff",
                  outline: "none",
                  minWidth: "200px",
                  cursor: "pointer"
                }}
              >
                <option value="">Pilih Kegiatan</option>
                {kegiatanList.map(k => (
                  <option key={k.id} value={k.id}>{k.judul}</option>
                ))}
              </select>
              {selectedKegiatan && (
                selectedKegiatan === activeKegiatanId ? (
                  <span style={{ fontSize: "12px", fontWeight: 700, color: "#166534", background: "#dcfce7", border: "1px solid #bbf7d0", padding: "5px 10px", borderRadius: "8px", whiteSpace: "nowrap" }}>
                    ✓ Kegiatan Utama Aktif
                  </span>
                ) : (
                  <button
                    onClick={() => handleSetSystemActiveKegiatan(selectedKegiatan)}
                    style={{
                      fontSize: "12px", fontWeight: 700, color: "#2563eb", background: "#eff6ff", border: "1px solid #bfdbfe", padding: "5px 10px", borderRadius: "8px", cursor: "pointer", whiteSpace: "nowrap"
                    }}
                    title="Klik untuk menjadikan kegiatan yang dipilih ini sebagai kegiatan aktif utama di sistem"
                  >
                    ⭐ Jadikan Aktif Utama
                  </button>
                )
              )}
            </div>
            <button
              onClick={handleShowAllLinks}
              style={{
                display: "flex", alignItems: "center", gap: "6px",
                padding: "10px 16px", borderRadius: "12px",
                border: "1px solid #e2e8f0", background: "#fff",
                color: "#475569", fontSize: "14px", fontWeight: 600,
                cursor: "pointer", transition: "all 0.2s",
                boxShadow: "0 1px 3px rgba(0,0,0,0.06)"
              }}
              onMouseEnter={e => { e.currentTarget.style.background = '#f8fafc'; e.currentTarget.style.borderColor = '#6366f1'; e.currentTarget.style.color = '#6366f1'; }}
              onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.color = '#475569'; }}
            >
              <Link2 size={15} /> Link Pendaftaran
            </button>
            <div style={{
              display: "flex", alignItems: "center", gap: "10px",
              padding: "8px 12px", borderRadius: "12px",
              background: daftarWilayahStatus === "open" ? "#f0fdf4" : "#fef2f2",
              border: `1px solid ${daftarWilayahStatus === "open" ? "#bbf7d0" : "#fecaca"}`
            }}>
              <span style={{ fontSize: "12.5px", fontWeight: 700, color: daftarWilayahStatus === "open" ? "#166534" : "#991b1b" }}>
                Status: {daftarWilayahStatus === "open" ? "BUKA" : "TUTUP"}
              </span>
              <button
                onClick={handleToggleDaftarWilayah}
                style={{
                  display: "flex", alignItems: "center", gap: "4px",
                  padding: "4px 10px", borderRadius: "8px",
                  background: daftarWilayahStatus === "open" ? "#dc2626" : "#16a34a",
                  color: "#fff", fontSize: "12px", fontWeight: 600, border: "none", cursor: "pointer", transition: "all 0.2s"
                }}
                title={`Klik untuk ${daftarWilayahStatus === "open" ? "menutup" : "membuka"} pendaftaran`}
              >
                {daftarWilayahStatus === "open" ? <ToggleLeft size={14} /> : <ToggleRight size={14} />}
                {daftarWilayahStatus === "open" ? "Ubah ke Tutup" : "Ubah ke Buka"}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="alert alert-error" style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "20px", padding: "12px 16px", borderRadius: "10px" }}>
            <Info size={18} />
            <span>{error}</span>
          </div>
        )}

        <div className="wil-grid" style={{ display: "grid", gridTemplateColumns: "1fr 2.5fr", gap: "24px", alignItems: "start" }}>
          
          {/* Left Panel: Form Tambah Daerah */}
          <div className="card wil-card" style={{ padding: "24px", borderRadius: "16px", border: "1px solid #e2e8f0", background: "#fff", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.05)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px" }}>
              <div style={{ background: "#eff6ff", color: "#2563eb", padding: "10px", borderRadius: "10px" }}>
                <MapPin size={20} />
              </div>
              <h3 style={{ fontSize: "17px", fontWeight: 700, color: "#0f172a", margin: 0 }}>Tambah Daerah Rujukan</h3>
            </div>
            
            <form onSubmit={handleAddDaerah}>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div>
                  <label style={{ fontSize: "13px", fontWeight: 600, color: "#475569", marginBottom: "6px", display: "block" }}>Nama Daerah</label>
                  <input
                    className="form-control"
                    placeholder="Nama daerah rujukan baru (misal: Cengkareng)..."
                    value={newDaerahName}
                    onChange={(e) => setNewDaerahName(e.target.value)}
                    required
                    style={{ borderRadius: "8px", padding: "10px 12px", width: "100%" }}
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-full" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", borderRadius: "8px", padding: "12px", fontSize: "14px", fontWeight: 600 }}>
                  <Plus size={16} /> Tambah Daerah
                </button>
              </div>
            </form>
          </div>

          {/* Right Panel: Tree View Map */}
          <div className="card wil-card wil-tree-card" style={{ padding: "24px", borderRadius: "16px", border: "1px solid #e2e8f0", background: "#fff", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.05)", minHeight: "500px" }}>
            {(() => {
              const activeDaerahs = daerahList.filter(d => d.isActive !== 0);
              const visibleDaerahIds = new Set(daerahList.map(d => d.id));
              const activeDaerahIds = new Set(activeDaerahs.map(d => d.id));
              
              const visibleDesas = desaList.filter(d => visibleDaerahIds.has(d.mandiriDaerahId));
              const activeDesas = visibleDesas.filter(d => activeDaerahIds.has(d.mandiriDaerahId));
              
              const visibleDesaIds = new Set(visibleDesas.map(d => d.id));
              const activeDesaIds = new Set(activeDesas.map(d => d.id));
              
              const visibleKelompoks = kelompokList.filter(k => visibleDesaIds.has(k.mandiriDesaId));
              const activeKelompoks = visibleKelompoks.filter(k => activeDesaIds.has(k.mandiriDesaId));

              const filteredTreeData = treeData.filter(daerah => {
                if (selectedFilterDaerah === "active" && daerah.isActive === 0) return false;
                if (selectedFilterDaerah !== "all" && selectedFilterDaerah !== "active" && String(daerah.id) !== selectedFilterDaerah) {
                  return false;
                }
                if (searchDaerahQuery.trim()) {
                  const q = searchDaerahQuery.toLowerCase().trim();
                  const matchDaerah = daerah.nama.toLowerCase().includes(q);
                  const matchDesa = daerah.desas.some(d => d.nama.toLowerCase().includes(q) || d.kelompoks.some(k => k.nama.toLowerCase().includes(q)));
                  if (!matchDaerah && !matchDesa) return false;
                }
                return true;
              });

              return (
                <>
                  <div style={{ paddingBottom: "16px", borderBottom: "1px solid #f1f5f9", marginBottom: "20px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "12px" }}>
                      <div>
                        <h3 style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a", margin: 0 }}>Peta Hirarki Wilayah</h3>
                        {selectedKegiatan && (
                          <p style={{ fontSize: "12px", color: "#64748b", margin: "2px 0 0 0" }}>
                            Status Keaktifan Wilayah untuk Kegiatan: <b>{kegiatanList.find(k => k.id === selectedKegiatan)?.judul || selectedKegiatan}</b>
                          </p>
                        )}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", gap: "12px", fontSize: "12.5px", color: "#64748b" }}>
                          <span>Daerah: <b>{daerahList.length}</b> <span style={{ color: "#16a34a", fontWeight: 700 }}>({activeDaerahs.length} Aktif)</span></span>
                          <span>Desa: <b>{visibleDesas.length}</b> <span style={{ color: "#16a34a", fontWeight: 700 }}>({activeDesas.length} Aktif)</span></span>
                          <span>Kelompok: <b>{visibleKelompoks.length}</b> <span style={{ color: "#16a34a", fontWeight: 700 }}>({activeKelompoks.length} Aktif)</span></span>
                        </div>

                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            onClick={() => handleToggleAllDaerahActive(true)}
                            style={{
                              padding: "6px 10px",
                              borderRadius: "8px",
                              fontSize: "12px",
                              fontWeight: 600,
                              border: "1px solid #bbf7d0",
                              background: "#f0fdf4",
                              color: "#166534",
                              cursor: "pointer",
                              transition: "all 0.2s"
                            }}
                            title="Aktifkan semua daerah untuk kegiatan ini"
                          >
                            ✓ Aktifkan Semua
                          </button>
                          <button
                            onClick={() => handleToggleAllDaerahActive(false)}
                            style={{
                              padding: "6px 10px",
                              borderRadius: "8px",
                              fontSize: "12px",
                              fontWeight: 600,
                              border: "1px solid #fecaca",
                              background: "#fef2f2",
                              color: "#991b1b",
                              cursor: "pointer",
                              transition: "all 0.2s"
                            }}
                            title="Non-aktifkan semua daerah untuk kegiatan ini"
                          >
                            ✕ Non-Aktifkan Semua
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Filter Daerah Bar */}
                    <div className="wil-filterbar" style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap", background: "#f8fafc", padding: "10px 14px", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
                      <div className="wil-filter-select" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "13px", fontWeight: 600, color: "#475569", whiteSpace: "nowrap" }}>Filter Daerah:</span>
                        <select
                          value={selectedFilterDaerah}
                          onChange={(e) => setSelectedFilterDaerah(e.target.value)}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "8px",
                            border: "1px solid #cbd5e1",
                            fontSize: "13px",
                            fontWeight: 600,
                            color: "#1e293b",
                            backgroundColor: "#fff",
                            outline: "none",
                            cursor: "pointer"
                          }}
                        >
                          <option value="all">Semua Daerah ({daerahList.length})</option>
                          <option value="active">Hanya Daerah Aktif ({activeDaerahs.length})</option>
                          <optgroup label="Pilih Daerah Spesifik">
                            {daerahList.map(d => (
                              <option key={d.id} value={String(d.id)}>
                                {d.nama} {d.isActive !== 0 ? "✓ (Aktif)" : "(Non-Aktif)"}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>

                      <div className="wil-search" style={{ flex: 1, minWidth: "200px" }}>
                        <input
                          type="text"
                          placeholder="Cari nama daerah, desa, atau kelompok..."
                          value={searchDaerahQuery}
                          onChange={(e) => setSearchDaerahQuery(e.target.value)}
                          style={{
                            width: "100%",
                            padding: "6px 12px",
                            borderRadius: "8px",
                            border: "1px solid #cbd5e1",
                            fontSize: "13px",
                            backgroundColor: "#fff",
                            outline: "none"
                          }}
                        />
                      </div>

                      {(selectedFilterDaerah !== "all" || searchDaerahQuery) && (
                        <button
                          onClick={() => {
                            setSelectedFilterDaerah("all");
                            setSearchDaerahQuery("");
                          }}
                          style={{
                            fontSize: "12px",
                            color: "#64748b",
                            background: "#e2e8f0",
                            border: "none",
                            padding: "6px 10px",
                            borderRadius: "6px",
                            cursor: "pointer",
                            fontWeight: 600
                          }}
                        >
                          Reset Filter
                        </button>
                      )}
                    </div>
                  </div>

                  {loading ? (
                    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "300px" }}>
                      <div className="spinner" />
                    </div>
                  ) : filteredTreeData.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "300px", color: "#94a3b8" }}>
                      <Info size={36} style={{ marginBottom: "12px", color: "#cbd5e1" }} />
                      <span style={{ fontSize: "14px" }}>
                        {selectedFilterDaerah !== "all" || searchDaerahQuery
                          ? "Tidak ada daerah yang cocok dengan filter."
                          : "Belum ada data struktur wilayah."}
                      </span>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                      {filteredTreeData.map(daerah => {
                        const isDaerahCollapsed = !!collapsedDaerahs[daerah.id];
                        const isDaerahActive = daerah.isActive !== 0;
                        
                        return (
                          <div 
                            key={daerah.id} 
                            style={{ 
                              borderRadius: "12px", 
                              border: isDaerahActive ? "1px solid #e2e8f0" : "1px dashed #cbd5e1", 
                              background: isDaerahActive ? "#fafafa" : "#f8fafc",
                              opacity: isDaerahActive ? 1 : 0.8,
                              overflow: "hidden"
                            }}
                          >
                            {/* Daerah Node */}
                            <div 
                              className="wil-node"
                              style={{ 
                                display: "flex", 
                                justifyContent: "space-between", 
                                alignItems: "center", 
                                padding: "12px 16px",
                                background: isDaerahActive ? "#fff" : "#f1f5f9",
                                borderBottom: isDaerahCollapsed ? "none" : "1px solid #f1f5f9",
                              }}
                            >
                        <div 
                          className="wil-node-main"
                          onClick={() => toggleDaerahCollapse(daerah.id)}
                          style={{ 
                            display: "flex", 
                            alignItems: "center", 
                            gap: "8px", 
                            cursor: "pointer",
                            userSelect: "none"
                          }}
                        >
                          {isDaerahCollapsed ? <ChevronRight size={18} color="#64748b" /> : <ChevronDown size={18} color="#64748b" />}
                          <MapPin size={16} className="text-blue-500" />
                          <span style={{ fontWeight: 700, color: "#1e293b", fontSize: "15px" }}>{daerah.nama}</span>
                          <span style={{ fontSize: "11px", color: "#94a3b8", background: "#f1f5f9", padding: "2px 6px", borderRadius: "10px" }}>
                            {daerah.desas.length} Desa
                          </span>
                        </div>
                        
                        <div className="wil-node-actions" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          {/* Toggle Active Button */}
                          <button
                            onClick={() => handleToggleDaerahActive(daerah.id, daerah.isActive !== 0)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "4px 8px",
                              borderRadius: "6px",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              border: "none",
                              cursor: "pointer",
                              backgroundColor: daerah.isActive !== 0 ? "#dcfce7" : "#fee2e2",
                              color: daerah.isActive !== 0 ? "#166534" : "#991b1b",
                              transition: "all 0.2s"
                            }}
                            title={`Toggle keaktifan daerah untuk kegiatan ini`}
                          >
                            {daerah.isActive !== 0 ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                            {daerah.isActive !== 0 ? "Aktif" : "Non-Aktif"}
                          </button>

                          {/* Add Desa Button */}
                          <button
                            onClick={() => handleAddDesa(daerah.id, daerah.nama)}
                            style={{
                              padding: "4px 8px",
                              borderRadius: "6px",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              background: "#eff6ff",
                              color: "#2563eb",
                              border: "none",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              gap: "4px"
                            }}
                          >
                            <Plus size={12} /> Desa
                          </button>

                          {/* Delete Button */}
                          <button
                            onClick={() => handleDeleteDaerah(daerah.id, daerah.nama)}
                            style={{
                              padding: "6px",
                              background: "transparent",
                              color: "#ef4444",
                              border: "none",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              borderRadius: "6px"
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = '#fef2f2'}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {/* Desas List (Child of Daerah) */}
                      {!isDaerahCollapsed && (
                        <div className="wil-desa-list" style={{ padding: "8px 16px 12px 28px", display: "flex", flexDirection: "column", gap: "10px" }}>
                          {daerah.desas.length === 0 ? (
                            <div style={{ fontSize: "13px", color: "#94a3b8", padding: "4px 8px" }}>Belum ada data desa di daerah ini.</div>
                          ) : (
                            daerah.desas.map(desa => {
                              const isDesaCollapsed = !!collapsedDesas[desa.id];
                              
                              return (
                                <div 
                                  key={desa.id} 
                                  style={{ 
                                    background: "#fff", 
                                    borderRadius: "10px", 
                                    border: "1px solid #f1f5f9"
                                  }}
                                >
                                  {/* Desa Node */}
                                  <div 
                                    className="wil-node"
                                    style={{ 
                                      display: "flex", 
                                      justifyContent: "space-between", 
                                      alignItems: "center", 
                                      padding: "10px 14px",
                                      borderBottom: isDesaCollapsed ? "none" : "1px solid #f1f5f9"
                                    }}
                                  >
                                    <div 
                                      className="wil-node-main"
                                      onClick={() => toggleDesaCollapse(desa.id)}
                                      style={{ 
                                        display: "flex", 
                                        alignItems: "center", 
                                        gap: "6px", 
                                        cursor: "pointer",
                                        userSelect: "none"
                                      }}
                                    >
                                      {isDesaCollapsed ? <ChevronRight size={16} color="#64748b" /> : <ChevronDown size={16} color="#64748b" />}
                                      <Map size={14} className="text-purple-500" />
                                      <span style={{ fontWeight: 600, color: "#334155", fontSize: "14px" }}>{desa.nama}</span>
                                      <span style={{ fontSize: "10.5px", color: "#94a3b8", background: "#f8fafc", padding: "1px 5px", borderRadius: "8px" }}>
                                        {desa.kelompoks.length} Kelompok
                                      </span>
                                    </div>

                                    <div className="wil-node-actions" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                      {/* Add Kelompok Button */}
                                      <button
                                        onClick={() => handleAddKelompok(desa.id, desa.nama)}
                                        style={{
                                          padding: "3px 6px",
                                          borderRadius: "5px",
                                          fontSize: "11px",
                                          fontWeight: 600,
                                          background: "#faf5ff",
                                          color: "#7e22ce",
                                          border: "none",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "3px"
                                        }}
                                      >
                                        <Plus size={10} /> Kelompok
                                      </button>

                                      {/* Delete Button */}
                                      <button
                                        onClick={() => handleDeleteDesa(desa.id, desa.nama)}
                                        style={{
                                          padding: "5px",
                                          background: "transparent",
                                          color: "#ef4444",
                                          border: "none",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          borderRadius: "5px"
                                        }}
                                        onMouseEnter={e => e.currentTarget.style.background = '#fef2f2'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </div>

                                  {/* Kelompoks List (Child of Desa) */}
                                  {!isDesaCollapsed && (
                                    <div className="wil-kel-list" style={{ padding: "8px 12px 10px 24px", display: "flex", flexDirection: "column", gap: "6px", background: "#fafafa", borderBottomLeftRadius: "10px", borderBottomRightRadius: "10px" }}>
                                      {desa.kelompoks.length === 0 ? (
                                        <div style={{ fontSize: "12.5px", color: "#94a3b8", padding: "2px 6px" }}>Belum ada data kelompok di desa ini.</div>
                                      ) : (
                                        desa.kelompoks.map(kelompok => (
                                          <div 
                                            key={kelompok.id} 
                                            style={{ 
                                              display: "flex", 
                                              justifyContent: "space-between", 
                                              alignItems: "center", 
                                              padding: "6px 10px",
                                              background: "#fff",
                                              borderRadius: "6px",
                                              border: "1px solid #f1f5f9"
                                            }}
                                          >
                                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                              <Users size={12} className="text-green-500" />
                                              <span style={{ fontSize: "13.5px", color: "#475569", fontWeight: 500 }}>{kelompok.nama}</span>
                                            </div>

                                            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                                              {/* Delete Button */}
                                              <button
                                                onClick={() => handleDeleteKelompok(kelompok.id, kelompok.nama)}
                                                style={{ padding: "4px", background: "transparent", color: "#ef4444", border: "none", cursor: "pointer", display: "flex", alignItems: "center", borderRadius: "4px" }}
                                                onMouseEnter={e => e.currentTarget.style.background = '#fef2f2'}
                                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                              >
                                                <Trash2 size={13} />
                                              </button>
                                            </div>
                                          </div>
                                        ))
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        );
      })()}
    </div>

        </div>
      </div>
      {/* dangerouslySetInnerHTML agar tanda ">" tidak di-escape saat SSR (penyebab hydration mismatch). CSS ini statis. */}
      <style dangerouslySetInnerHTML={{ __html: `
        .wil-page { box-sizing: border-box; max-width: 100%; }
        .wil-card { box-sizing: border-box; min-width: 0; max-width: 100%; }
        .wil-grid > * { min-width: 0; }
        .wil-node { gap: 8px; }
        .wil-node-main { min-width: 0; flex: 1 1 auto; flex-wrap: wrap; }
        .wil-node-actions { flex-shrink: 0; }
        @media (max-width: 1024px) {
          .wil-grid { grid-template-columns: 1fr !important; gap: 16px !important; }
        }
        @media (max-width: 768px) {
          .wil-page { padding: 12px !important; }
          .wil-page h2 { font-size: 20px !important; }
          .wil-card { padding: 14px !important; border-radius: 12px !important; }
          .wil-tree-card { min-height: 0 !important; }
          .wil-header-actions { width: 100%; }
          .wil-header-actions > * { width: 100%; box-sizing: border-box; }
          .wil-header-actions > button { justify-content: center; }
          .wil-wrapbox select { min-width: 0 !important; flex: 1 1 160px; max-width: 100%; }
          .wil-filterbar { flex-direction: column; align-items: stretch !important; }
          .wil-filter-select { width: 100%; }
          .wil-filter-select select { flex: 1; min-width: 0; max-width: 100%; }
          .wil-search { min-width: 0 !important; width: 100%; }
          .wil-node { flex-direction: column; align-items: stretch !important; }
          .wil-node-actions { flex-wrap: wrap; justify-content: flex-end; flex-shrink: 1; }
          .wil-desa-list { padding: 8px 8px 10px 10px !important; }
          .wil-kel-list { padding: 8px 8px 10px 10px !important; }
        }
      ` }} />
    </div>
  );
}
