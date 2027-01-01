/** 날짜는 모두 로컬 기준 'YYYY-MM-DD' 문자열로 다룬다. (UTC 변환으로 인한 하루 밀림 방지) */

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toDateString(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDateString(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function isDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseDateString(s);
  return !Number.isNaN(d.getTime()) && toDateString(d) === s;
}

export function addDays(s: string, delta: number): string {
  const d = parseDateString(s);
  d.setDate(d.getDate() + delta);
  return toDateString(d);
}

/**
 * 가장 가까운 주일(일요일)을 'YYYY-MM-DD' 로 돌려준다.
 * - 일요일: 오늘
 * - 월·화·수: 지난 주일 (1~3일 전)
 * - 목·금·토: 다가오는 주일 (1~3일 뒤)
 */
export function nearestSunday(input: Date | string): string {
  const base =
    typeof input === 'string'
      ? parseDateString(input)
      : new Date(input.getFullYear(), input.getMonth(), input.getDate());
  const day = base.getDay(); // 0 = 일요일
  let delta: number;
  if (day === 0) delta = 0;
  else if (day <= 3) delta = -day;
  else delta = 7 - day;
  base.setDate(base.getDate() + delta);
  return toDateString(base);
}

export function isSunday(s: string): boolean {
  return parseDateString(s).getDay() === 0;
}

export function weekdayName(s: string): string {
  const day = parseDateString(s).getDay();
  return day === 0 ? '주일' : `${WEEKDAY_KO[day]}요일`;
}

export function formatDateShort(s: string): string {
  const d = parseDateString(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/** 예: "1월 3일 주일" */
export function formatDateLabel(s: string): string {
  return `${formatDateShort(s)} ${weekdayName(s)}`;
}

export function formatYear(s: string): string {
  return `${parseDateString(s).getFullYear()}년`;
}

export function formatYearMonth(year: number, month: number): string {
  return `${year}년 ${month}월`;
}

export function monthOf(s: string): { year: number; month: number } {
  const d = parseDateString(s);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

/** month: 1~12, start/end 모두 포함 */
export function monthBounds(year: number, month: number): { start: string; end: string } {
  const start = new Date(year, month - 1, 1);
  const end = new Date(year, month, 0);
  return { start: toDateString(start), end: toDateString(end) };
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

/** 해당 월의 모든 주일 날짜 */
export function sundaysInMonth(year: number, month: number): string[] {
  const { start, end } = monthBounds(year, month);
  const out: string[] = [];
  let cur = start;
  while (cur <= end) {
    if (isSunday(cur)) out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function minDate(a: string, b: string): string {
  return a <= b ? a : b;
}

export function maxDate(a: string, b: string): string {
  return a >= b ? a : b;
}

/** ISO 타임스탬프 → 한국 시간(KST, Asia/Seoul) 'YYYY-MM-DD HH:mm' */
export function formatDateTimeKst(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}
