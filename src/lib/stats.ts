import { formatDateShort, monthBounds, sundaysInMonth } from './date';
import type { AttendanceRow, ClassRow, ClassSlug, StudentRow } from './types';

export interface AttendanceSummary {
  classId: string | null;
  slug: ClassSlug | null;
  name: string;
  colorHex: string;
  /** 재적: 활성 학생 수 */
  enrolled: number;
  present: number;
  late: number;
  absent: number;
  unchecked: number;
  /** 출석률(%) = 출석 ÷ 재적 × 100 (반올림) */
  rate: number;
}

export interface DaySummary {
  byClass: AttendanceSummary[];
  total: AttendanceSummary;
}

/** 특정 날짜의 반별·전체 출석 요약 */
export function summarizeAttendance(
  classes: ClassRow[],
  students: StudentRow[],
  attendance: AttendanceRow[],
  date: string,
): DaySummary {
  const active = students.filter((s) => s.is_active);
  const dayRows = new Map<string, AttendanceRow>();
  for (const row of attendance) {
    if (row.attendance_date === date) dayRows.set(row.student_id, row);
  }

  const byClass: AttendanceSummary[] = classes.map((cls) => {
    const members = active.filter((s) => s.class_id === cls.id);
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const m of members) {
      const status = dayRows.get(m.id)?.status;
      if (status === 'present') present += 1;
      else if (status === 'late') late += 1;
      else if (status === 'absent') absent += 1;
    }
    const enrolled = members.length;
    const unchecked = Math.max(0, enrolled - present - late - absent);
    return {
      classId: cls.id,
      slug: cls.slug,
      name: cls.name,
      colorHex: cls.color_hex,
      enrolled,
      present,
      late,
      absent,
      unchecked,
      rate: enrolled > 0 ? Math.round((present / enrolled) * 100) : 0,
    };
  });

  const sum = (key: 'enrolled' | 'present' | 'late' | 'absent' | 'unchecked') =>
    byClass.reduce((acc, c) => acc + c[key], 0);
  const enrolled = sum('enrolled');
  const present = sum('present');
  const total: AttendanceSummary = {
    classId: null,
    slug: null,
    name: '전체',
    colorHex: '#2E2824',
    enrolled,
    present,
    late: sum('late'),
    absent: sum('absent'),
    unchecked: sum('unchecked'),
    rate: enrolled > 0 ? Math.round((present / enrolled) * 100) : 0,
  };
  return { byClass, total };
}

export interface HistoryCell {
  present: number;
  enrolled: number;
  /** 그 날 그 반 학생의 출석 기록이 하나라도 있는지 */
  recorded: boolean;
}

export interface HistoryRow {
  date: string;
  label: string;
  cells: Record<string, HistoryCell>;
  total: HistoryCell;
}

/** 한 달의 주일별 × 반별 출석 히스토리 (현재 재적 기준) */
export function buildMonthlyHistory(
  classes: ClassRow[],
  students: StudentRow[],
  attendance: AttendanceRow[],
  year: number,
  month: number,
): HistoryRow[] {
  const active = students.filter((s) => s.is_active);
  const { start, end } = monthBounds(year, month);
  const dates = sundaysInMonth(year, month);

  const byDate = new Map<string, Map<string, AttendanceRow>>();
  for (const row of attendance) {
    if (row.attendance_date < start || row.attendance_date > end) continue;
    let m = byDate.get(row.attendance_date);
    if (!m) {
      m = new Map();
      byDate.set(row.attendance_date, m);
    }
    m.set(row.student_id, row);
  }

  const membersByClass: Record<string, StudentRow[]> = {};
  for (const cls of classes) membersByClass[cls.id] = active.filter((s) => s.class_id === cls.id);

  return dates.map((date) => {
    const rows = byDate.get(date) ?? new Map<string, AttendanceRow>();
    const cells: Record<string, HistoryCell> = {};
    let totalPresent = 0;
    let totalEnrolled = 0;
    let totalRecorded = false;
    for (const cls of classes) {
      const members = membersByClass[cls.id] ?? [];
      let present = 0;
      let recordedCount = 0;
      for (const m of members) {
        const row = rows.get(m.id);
        if (!row) continue;
        recordedCount += 1;
        if (row.status === 'present') present += 1;
      }
      cells[cls.id] = { present, enrolled: members.length, recorded: recordedCount > 0 };
      totalPresent += present;
      totalEnrolled += members.length;
      if (recordedCount > 0) totalRecorded = true;
    }
    return {
      date,
      label: formatDateShort(date),
      cells,
      total: { present: totalPresent, enrolled: totalEnrolled, recorded: rows.size > 0 && totalRecorded },
    };
  });
}

export function countInRange(attendance: AttendanceRow[], start: string, end: string): number {
  return attendance.filter((r) => r.attendance_date >= start && r.attendance_date <= end).length;
}
