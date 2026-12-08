import type { ExtractedRow } from './types';

function escapeCsvCell(value: string): string {
  const needsQuotes = /[",\n\r]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function toCsv(columns: string[], rows: ExtractedRow[]): string {
  const headerLine = columns.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(row[col] ?? '')).join(','),
  );
  // Prepend UTF-8 BOM so Excel opens CJK/Unicode text cleanly
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
}

export function toTsv(columns: string[], rows: ExtractedRow[]): string {
  const sanitize = (v: string) => v.replace(/[\t\r\n]+/g, ' ').trim();
  const headerLine = columns.map(sanitize).join('\t');
  const dataLines = rows.map((row) =>
    columns.map((col) => sanitize(row[col] ?? '')).join('\t'),
  );
  return [headerLine, ...dataLines].join('\n');
}

export function toJson(columns: string[], rows: ExtractedRow[]): string {
  const projected = rows.map((row) => {
    const obj: Record<string, string> = {};
    for (const col of columns) {
      obj[col] = row[col] ?? '';
    }
    return obj;
  });
  return JSON.stringify(projected, null, 2);
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function slugifyFilename(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'snaplist-export';
}
