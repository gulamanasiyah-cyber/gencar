import { useEffect, useState } from "react";
import {
  DAPUKAN_PRESETS,
  DAPUKAN_TINGKAT,
  formatDapukanTag,
  parseDapukanTag,
  type DapukanTingkat,
} from "../../../shared/dapukan";

const CUSTOM_SENTINEL = "__CUSTOM__";

type DapukanRow = {
  id: number;
  roleSelect: string; // preset name, "", or CUSTOM_SENTINEL
  customRole: string;
  tingkat: DapukanTingkat | "";
};

export type DapukanPickerProps = {
  value: string[];
  onChange: (next: string[]) => void;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
  /** Izinkan pilih "Semua Tingkat" (berguna di filter target kegiatan) */
  allowAnyTingkat?: boolean;
};

let nextRowId = 1;

function rowsFromTags(tags: string[], allowAnyTingkat: boolean): DapukanRow[] {
  return tags.map((raw) => {
    const { role, tingkat } = parseDapukanTag(raw);
    const matchedPreset = DAPUKAN_PRESETS.find(
      (p) => p.toLowerCase() === role.toLowerCase()
    );
    const resolvedTingkat: DapukanTingkat | "" =
      tingkat ?? (allowAnyTingkat ? "" : "Kelompok");
    if (matchedPreset) {
      return {
        id: nextRowId++,
        roleSelect: matchedPreset,
        customRole: "",
        tingkat: resolvedTingkat,
      };
    }
    return {
      id: nextRowId++,
      roleSelect: CUSTOM_SENTINEL,
      customRole: role,
      tingkat: resolvedTingkat,
    };
  });
}

function rowToTag(row: DapukanRow): string {
  const role =
    row.roleSelect === CUSTOM_SENTINEL ? row.customRole.trim() : row.roleSelect.trim();
  if (!role) return "";
  return formatDapukanTag(role, row.tingkat || null);
}

function tagsFromRows(rows: DapukanRow[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of rows) {
    const tag = rowToTag(row);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
  }
  return out;
}

function sameTagList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].trim().toLowerCase() !== b[i].trim().toLowerCase()) return false;
  }
  return true;
}

export default function DapukanPicker({
  value,
  onChange,
  label,
  compact = false,
  disabled = false,
  allowAnyTingkat = false,
}: DapukanPickerProps) {
  const normalizedValue = Array.isArray(value) ? value : [];
  const [rows, setRows] = useState<DapukanRow[]>(() =>
    rowsFromTags(normalizedValue, allowAnyTingkat)
  );

  // Sync external value changes (e.g. switching edited member or resetting form)
  useEffect(() => {
    const currentTags = tagsFromRows(rows);
    if (!sameTagList(currentTags, normalizedValue)) {
      setRows(rowsFromTags(normalizedValue, allowAnyTingkat));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedValue.join("|"), allowAnyTingkat]);

  const commitRows = (nextRows: DapukanRow[]) => {
    setRows(nextRows);
    const nextTags = tagsFromRows(nextRows);
    if (!sameTagList(nextTags, normalizedValue)) {
      onChange(nextTags);
    }
  };

  const addRow = () => {
    if (disabled) return;
    setRows((prev) => [
      ...prev,
      {
        id: nextRowId++,
        roleSelect: "",
        customRole: "",
        tingkat: allowAnyTingkat ? "" : "Kelompok",
      },
    ]);
  };

  const updateRow = (id: number, patch: Partial<DapukanRow>) => {
    if (disabled) return;
    const nextRows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
    commitRows(nextRows);
  };

  const removeRow = (id: number) => {
    if (disabled) return;
    const nextRows = rows.filter((r) => r.id !== id);
    commitRows(nextRows);
  };

  const inputPadding = compact ? "7px 10px" : "9px 12px";
  const fontSize = compact ? 12 : 13;

  // Detect duplicate rows for inline hint
  const seenKeys = new Set<string>();
  const duplicateRowIds = new Set<number>();
  for (const r of rows) {
    const tag = rowToTag(r);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seenKeys.has(key)) {
      duplicateRowIds.add(r.id);
    } else {
      seenKeys.add(key);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 8 : 10 }}>
      {label && (
        <label
          style={{
            fontSize: compact ? 12 : 13,
            fontWeight: 700,
            color: "var(--ink)",
            display: "block",
          }}
        >
          {label}
        </label>
      )}

      {disabled ? (
        normalizedValue.length > 0 ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {normalizedValue.map((tag) => (
              <span
                key={tag}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: compact ? "3px 9px" : "4px 10px",
                  borderRadius: 999,
                  fontSize,
                  fontWeight: 600,
                  background: "var(--primary-subtle, #fff1e6)",
                  color: "var(--primary)",
                  border: "1px solid var(--primary)",
                }}
              >
                {tag}
              </span>
            ))}
          </div>
        ) : (
          <span style={{ fontSize, color: "var(--muted)" }}>Belum ada dapukan</span>
        )
      ) : (
        <>
          {rows.length === 0 ? (
            <div
              style={{
                fontSize: compact ? 12 : 12.5,
                color: "var(--muted)",
                padding: compact ? "8px 10px" : "10px 12px",
                borderRadius: 10,
                border: "1px dashed var(--line)",
                background: "#fafafa",
              }}
            >
              {allowAnyTingkat
                ? "Belum ada filter dapukan (berlaku untuk semua dapukan)."
                : "Belum ada dapukan dipilih. Klik tombol di bawah untuk menambah."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: compact ? 6 : 8 }}>
              {rows.map((row) => {
                const isCustom = row.roleSelect === CUSTOM_SENTINEL;
                const isDup = duplicateRowIds.has(row.id);
                return (
                  <div
                    key={row.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        alignItems: "center",
                      }}
                    >
                      {/* Dropdown Dapukan */}
                      <select
                        value={row.roleSelect}
                        onChange={(e) =>
                          updateRow(row.id, {
                            roleSelect: e.target.value,
                            customRole:
                              e.target.value === CUSTOM_SENTINEL ? row.customRole : "",
                          })
                        }
                        aria-label="Pilih Dapukan"
                        style={{
                          flex: "2 1 180px",
                          minWidth: 160,
                          padding: inputPadding,
                          fontSize,
                          borderRadius: 10,
                          border: isDup ? "1px solid #ef4444" : "1px solid var(--line)",
                          background: "#fff",
                          color: row.roleSelect ? "var(--ink)" : "var(--muted)",
                        }}
                      >
                        <option value="">-- Pilih Dapukan --</option>
                        {DAPUKAN_PRESETS.map((preset) => (
                          <option key={preset} value={preset}>
                            {preset}
                          </option>
                        ))}
                        <option value={CUSTOM_SENTINEL}>Lainnya (ketik manual)...</option>
                      </select>

                      {/* Dropdown Tingkat */}
                      <select
                        value={row.tingkat}
                        onChange={(e) =>
                          updateRow(row.id, {
                            tingkat: e.target.value as DapukanTingkat | "",
                          })
                        }
                        aria-label="Pilih Tingkat Dapukan"
                        style={{
                          flex: "1 1 120px",
                          minWidth: 115,
                          padding: inputPadding,
                          fontSize,
                          borderRadius: 10,
                          border: isDup ? "1px solid #ef4444" : "1px solid var(--line)",
                          background: "#fff",
                          color: "var(--ink)",
                        }}
                      >
                        {allowAnyTingkat && <option value="">Semua Tingkat</option>}
                        {DAPUKAN_TINGKAT.map((t) => (
                          <option key={t} value={t}>
                            Tingkat {t}
                          </option>
                        ))}
                      </select>

                      {/* Tombol Hapus Baris */}
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        title="Hapus baris dapukan"
                        aria-label="Hapus baris dapukan"
                        style={{
                          width: compact ? 32 : 36,
                          height: compact ? 32 : 36,
                          flexShrink: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 10,
                          border: "1px solid #fecaca",
                          background: "#fef2f2",
                          color: "#dc2626",
                          fontSize: 16,
                          fontWeight: 700,
                          cursor: "pointer",
                          lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </div>

                    {/* Input manual jika pilih "Lainnya" */}
                    {isCustom && (
                      <input
                        type="text"
                        value={row.customRole}
                        onChange={(e) =>
                          updateRow(row.id, { customRole: e.target.value })
                        }
                        placeholder="Ketik nama dapukan (mis. Seksi Konsumsi)..."
                        style={{
                          padding: inputPadding,
                          fontSize,
                          borderRadius: 10,
                          border: "1px solid var(--line)",
                          background: "#fff",
                          color: "var(--ink)",
                        }}
                      />
                    )}

                    {isDup && (
                      <span style={{ fontSize: 11, color: "#dc2626" }}>
                        Dapukan & tingkat ini sudah dipilih di baris lain.
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={addRow}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: compact ? "6px 12px" : "8px 14px",
                fontSize: compact ? 12 : 13,
                fontWeight: 700,
                borderRadius: 10,
                border: "1px dashed var(--primary)",
                background: "var(--primary-subtle, #fff1e6)",
                color: "var(--primary)",
                cursor: "pointer",
              }}
            >
              + Tambah Dapukan
            </button>
          </div>
        </>
      )}
    </div>
  );
}
