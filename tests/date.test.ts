import { describe, expect, it } from 'vitest';
import {
  addDays,
  formatDateLabel,
  formatDateTimeKst,
  formatYearMonth,
  isDateString,
  isSunday,
  monthBounds,
  monthOf,
  nearestSunday,
  shiftMonth,
  sundaysInMonth,
  weekdayName,
} from '../src/lib/date';

describe('nearestSunday — 가장 가까운 주일 자동 선택', () => {
  it('주일이면 오늘 그대로', () => {
    expect(nearestSunday('2027-01-03')).toBe('2027-01-03');
  });

  it('월·화·수요일은 지난 주일을 고른다', () => {
    expect(nearestSunday('2027-01-04')).toBe('2027-01-03'); // 월
    expect(nearestSunday('2027-01-05')).toBe('2027-01-03'); // 화
    expect(nearestSunday('2027-01-06')).toBe('2027-01-03'); // 수
  });

  it('목·금·토요일은 다가오는 주일을 고른다', () => {
    expect(nearestSunday('2027-01-07')).toBe('2027-01-10'); // 목
    expect(nearestSunday('2027-01-01')).toBe('2027-01-03'); // 금
    expect(nearestSunday('2027-01-02')).toBe('2027-01-03'); // 토
  });

  it('Date 객체 입력도 로컬 기준으로 계산한다', () => {
    expect(nearestSunday(new Date(2027, 0, 1))).toBe('2027-01-03');
    expect(nearestSunday(new Date(2027, 0, 4))).toBe('2027-01-03');
  });

  it('연말·연초 경계에서도 날짜가 밀리지 않는다', () => {
    expect(nearestSunday('2026-12-31')).toBe('2027-01-03'); // 목
    expect(nearestSunday('2027-01-01')).toBe('2027-01-03'); // 금
  });
});

describe('날짜 이동·표기', () => {
  it('addDays 는 달·연 경계를 넘는다', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-01-03', -7)).toBe('2026-12-27');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('isSunday / weekdayName', () => {
    expect(isSunday('2027-01-03')).toBe(true);
    expect(isSunday('2027-01-01')).toBe(false);
    expect(weekdayName('2027-01-03')).toBe('주일');
    expect(weekdayName('2027-01-01')).toBe('금요일');
  });

  it('formatDateLabel 은 "1월 3일 주일" 형식', () => {
    expect(formatDateLabel('2027-01-03')).toBe('1월 3일 주일');
    expect(formatDateLabel('2027-12-25')).toBe('12월 25일 토요일');
  });

  it('isDateString 은 실제 달력 날짜만 통과시킨다', () => {
    expect(isDateString('2027-01-03')).toBe(true);
    expect(isDateString('2027-02-30')).toBe(false);
    expect(isDateString('2027-1-3')).toBe(false);
  });
});

describe('월 계산', () => {
  it('monthBounds 는 시작·끝을 포함한다', () => {
    expect(monthBounds(2027, 1)).toEqual({ start: '2027-01-01', end: '2027-01-31' });
    expect(monthBounds(2027, 2)).toEqual({ start: '2027-02-01', end: '2027-02-28' });
    expect(monthBounds(2028, 2)).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });

  it('shiftMonth 는 연 경계를 넘는다', () => {
    expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
    expect(shiftMonth(2027, 12, 1)).toEqual({ year: 2028, month: 1 });
    expect(shiftMonth(2027, 3, -1)).toEqual({ year: 2027, month: 2 });
  });

  it('sundaysInMonth 는 그 달의 모든 주일을 돌려준다', () => {
    expect(sundaysInMonth(2027, 1)).toEqual([
      '2027-01-03',
      '2027-01-10',
      '2027-01-17',
      '2027-01-24',
      '2027-01-31',
    ]);
    expect(sundaysInMonth(2027, 2)).toEqual([
      '2027-02-07',
      '2027-02-14',
      '2027-02-21',
      '2027-02-28',
    ]);
  });

  it('monthOf / formatYearMonth', () => {
    expect(monthOf('2027-01-03')).toEqual({ year: 2027, month: 1 });
    expect(formatYearMonth(2027, 1)).toBe('2027년 1월');
  });
});

describe('formatDateTimeKst', () => {
  it('UTC 타임스탬프를 한국 시간으로 표기한다', () => {
    expect(formatDateTimeKst('2027-01-03T00:05:00Z')).toBe('2027-01-03 09:05');
    expect(formatDateTimeKst('2027-01-03T15:30:00Z')).toBe('2027-01-04 00:30');
  });

  it('잘못된 값은 빈 문자열', () => {
    expect(formatDateTimeKst('not-a-date')).toBe('');
  });
});
