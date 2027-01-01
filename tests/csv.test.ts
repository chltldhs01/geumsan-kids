import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_CSV_HEADER,
  attendanceCsvFilename,
  buildAttendanceCsv,
  escapeCsvCell,
  toCsv,
  UTF8_BOM,
} from '../src/lib/csv';
import type { AttendanceRow } from '../src/lib/types';

function row(partial: Partial<AttendanceRow>): AttendanceRow {
  return {
    id: 'a',
    attendance_date: '2027-01-03',
    student_id: 's',
    status: 'present',
    note: null,
    checked_by: null,
    updated_at: '2027-01-03T00:10:00Z',
    ...partial,
  };
}

describe('CSV 이스케이프', () => {
  it('쉼표·따옴표·줄바꿈을 감싸고 따옴표를 두 번 쓴다', () => {
    expect(escapeCsvCell('빨강반')).toBe('빨강반');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('he said "hi"')).toBe('"he said ""hi"""');
    expect(escapeCsvCell('줄1\n줄2')).toBe('"줄1\n줄2"');
    expect(escapeCsvCell(' 앞뒤 공백 ')).toBe('" 앞뒤 공백 "');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
    expect(escapeCsvCell(3)).toBe('3');
  });
});

describe('toCsv — UTF-8 BOM', () => {
  it('맨 앞에 BOM(\uFEFF)을 붙이고 CRLF 로 행을 나눈다', () => {
    const csv = toCsv([
      ['날짜', '이름'],
      ['2027-01-03', '학생1'],
    ]);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toBe('\uFEFF날짜,이름\r\n2027-01-03,학생1\r\n');
  });
});

describe('buildAttendanceCsv — 출석부 내보내기', () => {
  it('헤더와 상태 한글 라벨, 정렬, KST 시각을 포함한다', () => {
    const csv = buildAttendanceCsv([
      {
        attendance: row({ id: '2', attendance_date: '2027-01-10', status: 'late', note: '버스 지연', updated_at: '2027-01-10T00:05:00Z' }),
        studentName: '학생2',
        className: '주황반',
        classSortOrder: 2,
      },
      {
        attendance: row({ id: '1', attendance_date: '2027-01-03', status: 'present', note: null }),
        studentName: '학생1',
        className: '빨강반',
        classSortOrder: 1,
      },
      {
        attendance: row({ id: '3', attendance_date: '2027-01-03', status: 'absent', note: null }),
        studentName: '학생0',
        className: '빨강반',
        classSortOrder: 1,
      },
    ]);

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(ATTENDANCE_CSV_HEADER.join(','));
    // 같은 날짜 → 반 순서 → 이름 가나다 순
    expect(lines[1].startsWith('2027-01-03,빨강반,학생0,결석,')).toBe(true);
    expect(lines[2]).toBe('2027-01-03,빨강반,학생1,출석,,2027-01-03 09:10');
    expect(lines[3]).toBe('2027-01-10,주황반,학생2,지각,버스 지연,2027-01-10 09:05');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('기록이 없어도 헤더만 든 CSV 를 만든다', () => {
    const csv = buildAttendanceCsv([]);
    expect(csv).toBe('\uFEFF날짜,반,이름,상태,메모,기록시각\r\n');
  });

  it('파일 이름에 연·월이 들어간다', () => {
    expect(attendanceCsvFilename(2027, 1)).toBe('금산제일교회_아동부_출석_2027-01.csv');
    expect(attendanceCsvFilename(2027, 12)).toBe('금산제일교회_아동부_출석_2027-12.csv');
  });
});
