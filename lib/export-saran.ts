import type ExcelJS from "exceljs";

export type SaranExportRow = {
    nama: string | null;
    isAnonim: number | boolean | null;
    statusPengirim: string | null;
    kepada: string | null;
    kegiatanJudul: string | null;
    saran: string;
    createdAt: string;
};

export type SaranExportInfo = { kegiatan: string; kepada: string };

const JUDUL = "DATA SARAN & MASUKAN ROMANTIC ROOM";

// createdAt dari database berformat UTC "YYYY-MM-DD HH:mm:ss"
export function formatWaktuWib(createdAt: string) {
    const iso = createdAt.replace(" ", "T") + (createdAt.endsWith("Z") ? "" : "Z");
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return createdAt;
    return date.toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) + " WIB";
}

export function buildSaranWorkbook(Excel: typeof ExcelJS, rows: SaranExportRow[], info: SaranExportInfo) {
    const workbook = new Excel.Workbook();
    const sheet = workbook.addWorksheet("Saran & Masukan", {
        pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "7:7" },
    });

    const columns = [
        { header: "No", width: 6 },
        { header: "Nama Pengirim", width: 28 },
        { header: "Status Pengirim", width: 17 },
        { header: "Kepada", width: 24 },
        { header: "Judul Kegiatan", width: 24 },
        { header: "Saran / Masukan", width: 80 },
        { header: "Tanggal Kirim", width: 26 },
    ];
    columns.forEach((c, i) => { sheet.getColumn(i + 1).width = c.width; });

    sheet.mergeCells("A1:G1");
    const title = sheet.getCell("A1");
    title.value = JUDUL;
    title.font = { bold: true, size: 16 };
    title.alignment = { horizontal: "center", vertical: "middle" };
    sheet.getRow(1).height = 28;

    const jumlahPanitia = rows.filter((r) => r.statusPengirim === "Panitia").length;
    const jumlahPeserta = rows.filter((r) => r.statusPengirim === "Peserta").length;
    const keterangan = [
        `Kegiatan: ${info.kegiatan}`,
        `Kepada: ${info.kepada}`,
        `Total: ${rows.length} masukan (Peserta: ${jumlahPeserta}, Panitia: ${jumlahPanitia}, Tidak diketahui: ${rows.length - jumlahPeserta - jumlahPanitia})`,
        `Diunduh: ${formatWaktuWib(new Date().toISOString())}`,
    ];
    keterangan.forEach((text, i) => {
        sheet.mergeCells(`A${i + 2}:G${i + 2}`);
        sheet.getCell(`A${i + 2}`).value = text;
    });

    const border: Partial<ExcelJS.Borders> = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };

    const headerRow = sheet.getRow(7);
    columns.forEach((c, i) => {
        const cell = headerRow.getCell(i + 1);
        cell.value = c.header;
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = border;
    });
    headerRow.height = 22;

    rows.forEach((item, index) => {
        const row = sheet.getRow(8 + index);
        const values = [
            index + 1,
            item.isAnonim ? "Anonim" : item.nama || "Anonim",
            item.statusPengirim || "Tidak diketahui",
            item.kepada || "-",
            item.kegiatanJudul || "Belum dikaitkan",
            item.saran,
            formatWaktuWib(item.createdAt),
        ];
        values.forEach((value, i) => {
            const cell = row.getCell(i + 1);
            cell.value = value;
            cell.alignment = { vertical: "top", wrapText: true, horizontal: i === 0 ? "center" : "left" };
            cell.border = border;
        });
        // Excel tidak menyesuaikan tinggi baris otomatis, jadi diperkirakan dari panjang teks
        const lines = item.saran.split("\n").reduce((total, line) => total + Math.max(1, Math.ceil(line.length / 85)), 0);
        row.height = Math.min(409, Math.max(20, lines * 15 + 5));
    });

    sheet.views = [{ state: "frozen", ySplit: 7 }];
    sheet.autoFilter = { from: "A7", to: `G${7 + rows.length}` };

    return workbook;
}
