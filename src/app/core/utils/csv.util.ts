export type CsvCell = string | number | null | undefined;

/** Builds a CSV (with a BOM so Excel reads ₹ and Tamil/Telugu names) and downloads it. */
export function downloadCsv(filename: string, header: string[], rows: CsvCell[][]): void {
  const esc = (v: CsvCell) => {
    const s = v === undefined || v === null ? '' : typeof v === 'number' ? String(Math.round(v * 100) / 100) : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
