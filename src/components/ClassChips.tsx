import { classDefBySlug } from '../lib/rainbow';
import { summarizeAttendance } from '../lib/stats';
import type { AttendanceRow, ClassRow, StudentRow } from '../lib/types';

interface ClassChipsProps {
  classes: ClassRow[];
  active: 'all' | string;
  onSelect: (id: 'all' | string) => void;
  students: StudentRow[];
  attendance: AttendanceRow[];
  date: string;
}

/** 가로 스크롤 무지개 7반 칩 — 반별 출석/전체(재적) 숫자 표시 */
export function ClassChips({ classes, active, onSelect, students, attendance, date }: ClassChipsProps) {
  const { byClass, total } = summarizeAttendance(classes, students, attendance, date);
  const countByClass = new Map(byClass.map((c) => [c.classId, c]));

  return (
    <div className="chips" role="group" aria-label="반 선택">
      <button
        type="button"
        className={`chip chip-all ${active === 'all' ? 'is-active' : ''}`}
        aria-pressed={active === 'all'}
        onClick={() => onSelect('all')}
      >
        <span className="chip-name">전체</span>
        <span className="chip-count">
          {total.present}/{total.enrolled}
        </span>
      </button>
      {classes.map((cls) => {
        const def = classDefBySlug(cls.slug);
        const c = countByClass.get(cls.id);
        const isActive = active === cls.id;
        const shortName = cls.name.replace(/반$/, '') || cls.name;
        return (
          <button
            key={cls.id}
            type="button"
            className={`chip ${isActive ? 'is-active' : ''}`}
            aria-pressed={isActive}
            style={
              isActive
                ? { background: def.tintHex, borderColor: def.colorHex, color: def.textHex }
                : undefined
            }
            onClick={() => onSelect(cls.id)}
          >
            <span className="chip-dot" style={{ background: cls.color_hex }} aria-hidden="true" />
            <span className="chip-name">{shortName}</span>
            <span className="chip-count">
              {c?.present ?? 0}/{c?.enrolled ?? 0}
            </span>
          </button>
        );
      })}
    </div>
  );
}
