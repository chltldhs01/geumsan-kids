import { formatDateTimeKst, pad2 } from './date';
import { ATTENDANCE_LABELS } from './rainbow';
import type { AttendanceRow, AttendanceStatus } from './types';

/** 엑셀에서 한글이 깨지지 않도록 UTF-8 BOM 을 붙인다. */
export const UTF8_BOM = '\uFEFF';

export function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** 2차원 행 → UTF-8 BOM + CRLF CSV 문자열 */
export function toCsv(rows: unknown[][]): string {
  const body = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  return `${UTF8_BOM}${body}\r\n`;
}

export const ATTENDANCE_CSV_HEADER = ['날짜', '반', '이름', '상태', '메모', '기록시각'] as const;

export interface AttendanceExportRow {
  attendance: AttendanceRow;
  studentName: string;
  className: string;
  classSortOrder: number;
}

export function buildAttendanceCsv(rows: AttendanceExportRow[]): string {
  const sorted = [...rows].sort((a, b) => {
    return (
      a.attendance.attendance_date.localeCompare(b.attendance.attendance_date) ||
      a.classSortOrder - b.classSortOrder ||
      a.studentName.localeCompare(b.studentName, 'ko')
    );
  });
  const lines: unknown[][] = sorted.map((r) => [
    r.attendance.attendance_date,
    r.className,
    r.studentName,
    ATTENDANCE_LABELS[r.attendance.status as AttendanceStatus] ?? r.attendance.status,
    r.attendance.note ?? '',
    formatDateTimeKst(r.attendance.updated_at),
  ]);
  return toCsv([[...ATTENDANCE_CSV_HEADER], ...lines]);
}

export function attendanceCsvFilename(year: number, month: number): string {
  return `금산제일교회_아동부_출석_${year}-${pad2(month)}.csv`;
}
