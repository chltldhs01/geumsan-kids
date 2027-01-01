import { describe, expect, it } from 'vitest';
import { TEMPLATE_CLASSES } from '../src/lib/rainbow';
import { buildMonthlyHistory, countInRange, summarizeAttendance } from '../src/lib/stats';
import type { AttendanceRow, AttendanceStatus, StudentRow } from '../src/lib/types';

const RED = TEMPLATE_CLASSES[0].id;
const ORANGE = TEMPLATE_CLASSES[1].id;

function student(id: string, name: string, classId: string, isActive = true): StudentRow {
  return {
    id,
    name,
    class_id: classId,
    photo_path: null,
    memo: null,
    is_active: isActive,
    created_at: '2027-01-01T00:00:00Z',
    updated_at: '2027-01-01T00:00:00Z',
  };
}

function attendance(
  id: string,
  date: string,
  studentId: string,
  status: AttendanceStatus,
): AttendanceRow {
  return {
    id,
    attendance_date: date,
    student_id: studentId,
    status,
    note: null,
    checked_by: null,
    updated_at: `${date}T01:00:00Z`,
  };
}

describe('summarizeAttendance — 날짜·반별 출석 요약', () => {
  const students = [
    student('s1', '학생1', RED),
    student('s2', '학생2', RED),
    student('s3', '학생3', RED, false), // 비활성 → 재적에서 제외
    student('s4', '학생4', ORANGE),
  ];
  const rows = [
    attendance('a1', '2027-01-03', 's1', 'present'),
    attendance('a2', '2027-01-03', 's2', 'late'),
    attendance('a3', '2027-01-03', 's3', 'present'), // 비활성 학생 기록은 무시
    attendance('a4', '2027-01-03', 's4', 'absent'),
    attendance('a5', '2027-01-10', 's1', 'present'), // 다른 날짜는 무시
  ];

  it('반별 출석·지각·결석·미체크와 출석률을 계산한다', () => {
    const { byClass } = summarizeAttendance(TEMPLATE_CLASSES, students, rows, '2027-01-03');
    expect(byClass).toHaveLength(7);
    expect(byClass[0]).toMatchObject({
      classId: RED,
      slug: 'red',
      name: '빨강반',
      enrolled: 2,
      present: 1,
      late: 1,
      absent: 0,
      unchecked: 0,
      rate: 50,
    });
    expect(byClass[1]).toMatchObject({
      classId: ORANGE,
      enrolled: 1,
      present: 0,
      late: 0,
      absent: 1,
      unchecked: 0,
      rate: 0,
    });
    expect(byClass[2]).toMatchObject({
      classId: TEMPLATE_CLASSES[2].id,
      enrolled: 0,
      unchecked: 0,
      rate: 0,
    });
  });

  it('전체 합계를 계산한다', () => {
    const { total } = summarizeAttendance(TEMPLATE_CLASSES, students, rows, '2027-01-03');
    expect(total).toMatchObject({
      name: '전체',
      enrolled: 3,
      present: 1,
      late: 1,
      absent: 1,
      unchecked: 0,
      rate: 33, // 1/3 반올림
    });
  });

  it('기록이 없는 날은 모두 미체크로 센다', () => {
    const { byClass, total } = summarizeAttendance(TEMPLATE_CLASSES, students, rows, '2027-01-17');
    expect(byClass[0].unchecked).toBe(2);
    expect(total.unchecked).toBe(3);
    expect(total.rate).toBe(0);
  });

  it('등록된 학생이 없으면 모두 0이다', () => {
    const { byClass, total } = summarizeAttendance(TEMPLATE_CLASSES, [], [], '2027-01-03');
    expect(total.enrolled).toBe(0);
    expect(total.rate).toBe(0);
    expect(byClass.every((c) => c.enrolled === 0 && c.present === 0)).toBe(true);
  });
});

describe('buildMonthlyHistory — 월별 주일 히스토리', () => {
  const students = [
    student('s1', '학생1', RED),
    student('s2', '학생2', RED),
    student('s4', '학생4', ORANGE),
  ];
  const rows = [
    attendance('a1', '2027-01-03', 's1', 'present'),
    attendance('a2', '2027-01-03', 's2', 'present'),
    attendance('a3', '2027-01-03', 's4', 'absent'),
    attendance('a4', '2027-01-10', 's1', 'late'),
    attendance('a5', '2027-02-07', 's1', 'present'), // 다음 달은 제외
  ];

  it('그 달의 모든 주일 행을 만들고 반별 출석/재적을 채운다', () => {
    const history = buildMonthlyHistory(TEMPLATE_CLASSES, students, rows, 2027, 1);
    expect(history.map((h) => h.date)).toEqual([
      '2027-01-03',
      '2027-01-10',
      '2027-01-17',
      '2027-01-24',
      '2027-01-31',
    ]);
    expect(history[0].label).toBe('1월 3일');
    expect(history[0].cells[RED]).toEqual({ present: 2, enrolled: 2, recorded: true });
    expect(history[0].cells[ORANGE]).toEqual({ present: 0, enrolled: 1, recorded: true });
    expect(history[0].cells[TEMPLATE_CLASSES[2].id]).toEqual({
      present: 0,
      enrolled: 0,
      recorded: false,
    });
    expect(history[0].total).toEqual({ present: 2, enrolled: 3, recorded: true });
  });

  it('출석 행이 있어도 지각만 있으면 출석은 0으로 센다', () => {
    const history = buildMonthlyHistory(TEMPLATE_CLASSES, students, rows, 2027, 1);
    expect(history[1].cells[RED]).toEqual({ present: 0, enrolled: 2, recorded: true });
    expect(history[1].cells[ORANGE]).toEqual({ present: 0, enrolled: 1, recorded: false });
    expect(history[1].total).toEqual({ present: 0, enrolled: 3, recorded: true });
  });

  it('기록이 없는 주일은 recorded=false', () => {
    const history = buildMonthlyHistory(TEMPLATE_CLASSES, students, rows, 2027, 1);
    expect(history[2].total.recorded).toBe(false);
    expect(history[3].cells[RED].recorded).toBe(false);
  });

  it('countInRange 는 기간 안의 출석 행 수를 센다', () => {
    expect(countInRange(rows, '2027-01-01', '2027-01-31')).toBe(4);
    expect(countInRange(rows, '2027-02-01', '2027-02-28')).toBe(1);
  });
});
