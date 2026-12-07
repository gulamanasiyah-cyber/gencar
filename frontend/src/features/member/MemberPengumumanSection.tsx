import { useCallback, useEffect, useState } from "react";
import { Megaphone, Pin, CheckCircle2, Vote, Clock, Eye, ChevronDown, ChevronUp } from "lucide-react";
import { apiFetch } from "../../lib/api";

export interface PollOptionResult {
  id: string;
  label: string;
  votes: number;
  percent: number;
  votedByMe: boolean;
}

export interface PengumumanItem {
  id: string;
  tipe: "pengumuman" | "polling";
  judul: string;
  isi: string;
  kategori: "info" | "penting" | "kegiatan";
  pinned: boolean;
  desaId: number | null;
  kelompokId: number | null;
  scopeLabel: string;
  pollAllowMultiple: boolean;
  pollOptions: { id: string; label: string }[];
  pollResults: PollOptionResult[];
  totalVoters: number;
  myVoteOptionIds: string[];
  expiresAt: string | null;
  isClosed: boolean;
  authorId: string | null;
  authorName: string;
  readCount: number;
  isReadByMe: boolean;
  canEdit: boolean;
  createdAt: string | null;
}

function formatAgo(iso?: string | null): string {
  if (!iso) return "";
  const norm = iso.includes("T") ? iso : iso.replace(" ", "T") + "Z";
  const ms = Date.parse(norm);
  if (isNaN(ms)) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "Baru saja";
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

function kategoriBadge(k: string): { label: string; cls: string } {
  if (k === "penting") return { label: "Penting", cls: "pill-red" };
  if (k === "kegiatan") return { label: "Kegiatan", cls: "pill-amber" };
  return { label: "Info", cls: "pill-primary" };
}

export default function MemberPengumumanSection() {
  const [items, setItems] = useState<PengumumanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [votingId, setVotingId] = useState<string | null>(null);
  const [multiDraft, setMultiDraft] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ data?: PengumumanItem[] }>("/api/pengumuman?limit=20");
      setItems(Array.isArray(res?.data) ? res.data : []);
    } catch {
      // silent on home
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markRead = async (item: PengumumanItem) => {
    if (item.isReadByMe) return;
    setItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, isReadByMe: true, readCount: x.readCount + 1 } : x))
    );
    try {
      await apiFetch(`/api/pengumuman/${item.id}/read`, { method: "POST" });
    } catch {
      // ignore
    }
  };

  const submitVote = async (item: PengumumanItem, optionIds: string[]) => {
    if (item.isClosed || optionIds.length === 0) return;
    setVotingId(item.id);
    try {
      const res = await apiFetch<{ pollResults?: PollOptionResult[]; totalVoters?: number; myVoteOptionIds?: string[] }>(
        `/api/pengumuman/${item.id}/vote`,
        {
          method: "POST",
          body: JSON.stringify({ optionIds }),
        }
      );
      if (res?.pollResults) {
        setItems((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? {
                  ...x,
                  pollResults: res.pollResults!,
                  totalVoters: res.totalVoters ?? x.totalVoters,
                  myVoteOptionIds: res.myVoteOptionIds ?? optionIds,
                  isReadByMe: true,
                }
              : x
          )
        );
      }
    } catch {
      // ignore
    } finally {
      setVotingId(null);
    }
  };

  if (loading || items.length === 0) return null;

  const visible = showAll ? items : items.slice(0, 3);
  const unreadCount = items.filter((i) => !i.isReadByMe).length;

  return (
    <div className="card" style={{ padding: 16, display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "linear-gradient(135deg, #d03804, #f59e0b)",
              color: "#fff",
              display: "grid",
              placeItems: "center",
              flexShrink: 0,
            }}
          >
            <Megaphone size={16} />
          </div>
          <div>
            <h3 style={{ fontSize: 13.5, fontWeight: 800, letterSpacing: "-0.02em", margin: 0 }}>
              Papan Pengumuman &amp; Polling
            </h3>
            <div style={{ fontSize: 11, color: "var(--muted)" }}>
              {unreadCount > 0 ? `${unreadCount} info baru belum dibaca` : `${items.length} info aktif`}
            </div>
          </div>
        </div>
        {items.length > 3 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowAll((v) => !v)}
            style={{ fontSize: 11, fontWeight: 800, color: "var(--primary)", padding: "4px 10px", borderRadius: 999 }}
          >
            {showAll ? "Tutup" : `Lihat Semua (${items.length})`}
          </button>
        )}
      </div>

      <div style={{ display: "grid", gap: 10 }}>
        {visible.map((item) => {
          const badge = kategoriBadge(item.kategori);
          const isExpanded = !!expandedIds[item.id];
          const isLong = item.isi.length > 150;
          const displayIsi = isLong && !isExpanded ? `${item.isi.slice(0, 150).trim()}…` : item.isi;
          const hasVoted = item.myVoteOptionIds.length > 0;
          const currentDraft = multiDraft[item.id] ?? item.myVoteOptionIds;

          return (
            <div
              key={item.id}
              style={{
                padding: "12px 14px",
                borderRadius: 14,
                border: item.pinned
                  ? "1.5px solid #fdba74"
                  : !item.isReadByMe
                  ? "1px solid #bfdbfe"
                  : "1px solid var(--line)",
                background: item.pinned ? "#fffaf5" : !item.isReadByMe ? "#f8fbff" : "#fff",
                display: "grid",
                gap: 8,
              }}
            >
              {/* Meta pills */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  {item.pinned && (
                    <span className="pill pill-amber" style={{ fontSize: 10, display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <Pin size={10} /> Disematkan
                    </span>
                  )}
                  <span className={`pill ${badge.cls}`} style={{ fontSize: 10 }}>
                    {item.tipe === "polling" ? "Polling" : badge.label}
                  </span>
                  <span className="pill pill-slate" style={{ fontSize: 10 }}>{item.scopeLabel}</span>
                </div>
                <span style={{ fontSize: 10.5, color: "var(--muted)" }}>{formatAgo(item.createdAt)}</span>
              </div>

              {/* Title & Body */}
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: "var(--ink)", lineHeight: 1.3 }}>{item.judul}</div>
                <div style={{ fontSize: 12.5, color: "var(--text)", lineHeight: 1.5, marginTop: 4, whiteSpace: "pre-wrap" }}>
                  {displayIsi}
                </div>
                {isLong && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedIds((p) => ({ ...p, [item.id]: !p[item.id] }));
                      void markRead(item);
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      padding: 0,
                      marginTop: 4,
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: "var(--primary)",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 3,
                    }}
                  >
                    {isExpanded ? <><ChevronUp size={13} /> Ringkas</> : <><ChevronDown size={13} /> Baca selengkapnya</>}
                  </button>
                )}
              </div>

              {/* Polling Interactive UI */}
              {item.tipe === "polling" && (
                <div style={{ display: "grid", gap: 6, marginTop: 2 }}>
                  {item.pollResults.map((opt) => {
                    const selected = item.pollAllowMultiple
                      ? currentDraft.includes(opt.id)
                      : opt.votedByMe;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={item.isClosed || votingId === item.id}
                        onClick={() => {
                          if (item.pollAllowMultiple) {
                            const next = currentDraft.includes(opt.id)
                              ? currentDraft.filter((x) => x !== opt.id)
                              : [...currentDraft, opt.id];
                            setMultiDraft((p) => ({ ...p, [item.id]: next }));
                          } else {
                            void submitVote(item, [opt.id]);
                          }
                        }}
                        style={{
                          position: "relative",
                          overflow: "hidden",
                          textAlign: "left",
                          padding: "9px 12px",
                          borderRadius: 10,
                          border: selected ? "1.5px solid var(--primary)" : "1px solid var(--line)",
                          background: "#fff",
                          cursor: item.isClosed ? "default" : "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        {(hasVoted || item.isClosed) && (
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              width: `${opt.percent}%`,
                              background: selected ? "rgba(208,56,4,0.12)" : "rgba(148,163,184,0.14)",
                              transition: "width 0.3s ease",
                              pointerEvents: "none",
                            }}
                          />
                        )}
                        <span style={{ position: "relative", zIndex: 1, fontSize: 12.5, fontWeight: selected ? 800 : 600, color: "var(--ink)", display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {selected && <CheckCircle2 size={14} color="var(--primary)" />}
                          {opt.label}
                        </span>
                        {(hasVoted || item.isClosed) && (
                          <span style={{ position: "relative", zIndex: 1, fontSize: 11.5, fontWeight: 800, color: selected ? "var(--primary)" : "var(--muted)", whiteSpace: "nowrap" }}>
                            {opt.percent}% ({opt.votes})
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {item.pollAllowMultiple && !item.isClosed && (
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={votingId === item.id || currentDraft.length === 0}
                        onClick={() => void submitVote(item, currentDraft)}
                        style={{ fontSize: 11.5, padding: "5px 12px" }}
                      >
                        {votingId === item.id ? "Menyimpan..." : hasVoted ? "Perbarui Pilihan" : "Kirim Suara"}
                      </button>
                    </div>
                  )}

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Vote size={12} /> {item.totalVoters} pemilih {item.pollAllowMultiple ? "· boleh pilih >1" : ""}
                    </span>
                    {item.expiresAt && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: item.isClosed ? "#dc2626" : "var(--muted)", fontWeight: item.isClosed ? 700 : 500 }}>
                        <Clock size={11} /> {item.isClosed ? "Voting ditutup" : `Batas: ${new Date(Date.parse(item.expiresAt) + 7 * 3600000).toISOString().slice(0, 10)}`}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Footer */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, borderTop: "1px solid #f1f5f9", paddingTop: 6, fontSize: 11, color: "var(--muted)" }}>
                <span>Oleh {item.authorName} · <Eye size={11} style={{ verticalAlign: "-1px" }} /> {item.readCount}</span>
                {item.tipe === "pengumuman" && (
                  item.isReadByMe ? (
                    <span style={{ color: "#15803d", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 3 }}>
                      <CheckCircle2 size={12} /> Sudah dibaca
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void markRead(item)}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        fontSize: 11,
                        fontWeight: 800,
                        color: "var(--primary)",
                        cursor: "pointer",
                      }}
                    >
                      Tandai Dibaca
                    </button>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
