import { addDays, formatDateLabel, formatYear, nearestSunday } from '../lib/date';
import { IconChevronLeft, IconChevronRight } from './Icons';

interface DateBarProps {
  date: string;
  onChange: (next: string) => void;
  compact?: boolean;
}

export function DateBar({ date, onChange, compact }: DateBarProps) {
  const thisSunday = nearestSunday(new Date());
  const isNearest = date === thisSunday;
  return (
    <div className={`date-bar ${compact ? 'date-bar-compact' : ''}`}>
      <button
        type="button"
        className="date-nav"
        onClick={() => onChange(addDays(date, -7))}
        aria-label="이전 주일"
      >
        <IconChevronLeft />
      </button>
      <div className="date-center">
        <div className="date-main">{formatDateLabel(date)}</div>
        <div className="date-sub">
          <span>{formatYear(date)}</span>
          {!isNearest && (
            <button type="button" className="link-btn" onClick={() => onChange(thisSunday)}>
              이번 주일로
            </button>
          )}
        </div>
      </div>
      <button
        type="button"
        className="date-nav"
        onClick={() => onChange(addDays(date, 7))}
        aria-label="다음 주일"
      >
        <IconChevronRight />
      </button>
    </div>
  );
}
