import { useCallback, useEffect, useState } from "react";
import Select from "../../components/Select";
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Server,
  Smartphone,
  Trash2,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import PageHeader from "../../components/admin/PageHeader";
import KpiCard from "../../components/admin/KpiCard";
import SearchInput from "../../components/admin/SearchInput";
import { apiFetch } from "../../lib/api";

interface ErrorItem {
  id: string;
  source: "frontend" | "backend";
  level: "error" | "warning" | "fatal";
  message: string;
  stack?: string | null;
  route?: string | null;
  httpMethod?: string | null;
  statusCode?: number | null;
  userId?: string | null;
  userRole?: string | null;
  userName?: string | null;
  userAgent?: string | null;
  metaJson?: string | null;
  occurrences: number;
  status: "open" | "resolved" | "ignored";
  firstSeenAt: string;
  lastSeenAt: string;
}

interface ErrorStats {
  summary: {
    totalGroups: number;
    totalEvents: number;
    openGroups: number;
    openEvents: number;
    resolvedGroups: number;
    frontendOpen: number;
    backendOpen: number;
    last24hEvents: number;
  };
  daily: Array<{ day: string; frontend: number; backend: number }>;
}

export default function AdminErrorTrackingPage() {
  const [stats, setStats] = useState<ErrorStats | null>(null);
  const [items, setItems] = useState<ErrorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"open" | "resolved" | "ignored" | "all">("open");
  const [sourceFilter, setSourceFilter] = useState<"all" | "frontend" | "backend">("all");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: statusFilter, source: sourceFilter, limit: "60" });
      if (query.trim()) qs.set("q", query.trim());
      const [statsData, listData] = await Promise.all([
        apiFetch<ErrorStats>("/api/errors/stats"),
        apiFetch<{ items?: ErrorItem[] }>(`/api/errors?${qs.toString()}`),
      ]);
      if (statsData) setStats(statsData);
      setItems(Array.isArray(listData?.items) ? listData.items : []);
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [statusFilter, sourceFilter, query]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateStatus = async (id: string, nextStatus: "open" | "resolved" | "ignored") => {
    setBusyId(id);
    try {
      await apiFetch(`/api/errors/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadData();
    } catch {
      // handled gracefully
    } finally {
      setBusyId(null);
    }
  };

  const deleteItem = async (id: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/errors/${id}`, { method: "DELETE" });
      await loadData();
    } catch {
      // handled gracefully
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkResolve = async () => {
    setBusyId("bulk");
    try {
      await apiFetch("/api/errors/bulk-resolve", { method: "POST" });
      await loadData();
    } catch {
      // handled gracefully
    } finally {
      setBusyId(null);
    }
  };

  const s = stats?.summary;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <PageHeader
        title="Monitoring Error"
        sub="Pelacakan error frontend & backend real-time khusus Tim Daerah"
        action={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadData}
              disabled={loading}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <RefreshCw size={15} /> Refresh
            </button>
            {(s?.openGroups ?? 0) > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleBulkResolve}
                disabled={busyId === "bulk"}
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <CheckCircle2 size={15} /> Selesaikan Semua Open
              </button>
            )}
          </div>
        }
      />

      {/* KPI Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <KpiCard label="Error Aktif (Open)" value={s?.openGroups ?? 0} icon={<Bug size={18} />} />
        <KpiCard label="Kejadian 24 Jam" value={s?.last24hEvents ?? 0} icon={<AlertTriangle size={18} />} />
        <KpiCard label="Frontend Open" value={s?.frontendOpen ?? 0} icon={<Smartphone size={18} />} />
        <KpiCard label="Backend Open" value={s?.backendOpen ?? 0} icon={<Server size={18} />} />
        <KpiCard label="Sudah Selesai" value={s?.resolvedGroups ?? 0} icon={<CheckCircle2 size={18} />} />
      </div>

      {/* 14-day Trend Chart */}
      {stats && stats.daily.length > 0 && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>Tren Error 14 Hari Terakhir</div>
          <div style={{ width: "100%", height: 200 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.daily}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="frontend" name="Frontend" fill="#f97316" radius={[4, 4, 0, 0]} />
                <Bar dataKey="backend" name="Backend" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="card" style={{ padding: 14, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {(["open", "resolved", "ignored", "all"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={statusFilter === st ? "btn btn-primary" : "btn btn-secondary"}
              style={{ padding: "6px 12px", fontSize: 12.5, textTransform: "capitalize" }}
            >
              {st === "all" ? "Semua" : st}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ minWidth: 170 }}>
            <Select
              value={sourceFilter}
              onChange={(v) => setSourceFilter(v as any)}
              ariaLabel="Filter sumber error"
              searchable={false}
              options={[
                { value: "all", label: "Semua Sumber" },
                { value: "frontend", label: "Frontend (Browser)" },
                { value: "backend", label: "Backend (Worker)" },
              ]}
            />
          </div>
          <SearchInput value={query} onChange={setQuery} placeholder="Cari pesan / route / user..." />
        </div>
      </div>

      {/* Error List */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        {loading ? (
          <div style={{ padding: 28, textAlign: "center", opacity: 0.65, fontSize: 13.5 }}>Memuat data error...</div>
        ) : items.length === 0 ? (
          <div style={{ padding: 36, textAlign: "center", opacity: 0.7 }}>
            <CheckCircle2 size={28} style={{ margin: "0 auto 8px", color: "#16a34a" }} />
            <div style={{ fontWeight: 600 }}>Tidak ada error pada filter ini</div>
            <div style={{ fontSize: 12.5, marginTop: 4 }}>Sistem berjalan bersih.</div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column" }}>
            {items.map((item) => {
              const isOpen = expandedId === item.id;
              return (
                <div
                  key={item.id}
                  style={{
                    padding: "14px 16px",
                    borderBottom: "1px solid rgba(0,0,0,0.08)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 4 }}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: item.source === "backend" ? "#fee2e2" : "#ffedd5",
                            color: item.source === "backend" ? "#b91c1c" : "#c2410c",
                          }}
                        >
                          {item.source.toUpperCase()}
                        </span>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "rgba(0,0,0,0.06)",
                          }}
                        >
                          {item.occurrences}x
                        </span>
                        {item.route && (
                          <code style={{ fontSize: 11.5, opacity: 0.78 }}>
                            {item.httpMethod ? `${item.httpMethod} ` : ""}
                            {item.route}
                          </code>
                        )}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: 13.5, wordBreak: "break-word" }}>{item.message}</div>
                      <div style={{ fontSize: 11.5, opacity: 0.65, marginTop: 4 }}>
                        Terakhir: {item.lastSeenAt}
                        {item.userName ? ` • User: ${item.userName} (${item.userRole || "-"})` : ""}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      {item.status !== "resolved" ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === item.id}
                          onClick={() => updateStatus(item.id, "resolved")}
                          title="Tandai Selesai"
                          style={{ padding: "5px 9px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                        >
                          <CheckCircle2 size={14} /> Selesai
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === item.id}
                          onClick={() => updateStatus(item.id, "open")}
                          title="Buka Kembali"
                          style={{ padding: "5px 9px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                        >
                          <RotateCcw size={14} /> Reopen
                        </button>
                      )}
                      {item.status === "open" && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyId === item.id}
                          onClick={() => updateStatus(item.id, "ignored")}
                          title="Abaikan"
                          style={{ padding: "5px 8px", fontSize: 12 }}
                        >
                          <EyeOff size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === item.id}
                        onClick={() => deleteItem(item.id)}
                        title="Hapus"
                        style={{ padding: "5px 8px", fontSize: 12, color: "#dc2626" }}
                      >
                        <Trash2 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setExpandedId(isOpen ? null : item.id)}
                        style={{ padding: "5px 8px", fontSize: 12 }}
                      >
                        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div
                      style={{
                        marginTop: 6,
                        padding: 12,
                        borderRadius: 10,
                        background: "#18181b",
                        color: "#e4e4e7",
                        fontSize: 11.5,
                        fontFamily: "monospace",
                        overflowX: "auto",
                      }}
                    >
                      {item.userAgent && <div style={{ marginBottom: 6, opacity: 0.75 }}>UA: {item.userAgent}</div>}
                      {item.metaJson && <div style={{ marginBottom: 6, opacity: 0.85 }}>Meta: {item.metaJson}</div>}
                      <pre style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        {item.stack || "(Tidak ada stack trace)"}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
