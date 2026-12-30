import { PaginationMeta } from '@bustix/shared-types';

export function buildPaginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export function pageArgs(page: number, pageSize: number): { skip: number; take: number } {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function csvEscape(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(rows: Record<string, unknown>[], columns?: { key: string; header: string }[]): string {
  if (rows.length === 0) {
    return columns ? columns.map((c) => csvEscape(c.header)).join(',') : '';
  }
  const cols = columns ?? Object.keys(rows[0]).map((key) => ({ key, header: key }));
  const header = cols.map((c) => csvEscape(c.header)).join(',');
  const body = rows.map((row) => cols.map((c) => csvEscape(row[c.key])).join(',')).join('\n');
  return `${header}\n${body}\n`;
}
