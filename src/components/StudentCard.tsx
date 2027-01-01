import {
  ATTENDANCE_LABELS,
  ATTENDANCE_STATUSES,
  classDefBySlug,
  STATUS_STYLES,
} from '../lib/rainbow';
import type { AttendanceStatus, ClassRow, StudentRow } from '../lib/types';
import { Avatar } from './Avatar';
import { IconCheck, IconClock, IconX } from './Icons';

interface StudentCardProps {
  student: StudentRow;
  cls: ClassRow;
  status: AttendanceStatus | undefined;
  photoUrl?: string | null;
  disabled?: boolean;
  onSetStatus: (status: AttendanceStatus | null) => void;
}

export function StudentCard({ student, cls, status, photoUrl, disabled, onSetStatus }: StudentCardProps) {
  const def = classDefBySlug(cls.slug);
  const st = status ? STATUS_STYLES[status] : null;

  const onAvatarTap = () => {
    if (disabled) return;
    // 원탭 토글: 미체크 → 출석, 출석 → 미체크, 지각/결석 → 출석
    if (status === 'present') onSetStatus(null);
    else onSetStatus('present');
  };

  return (
    <article
      className={`student-card ${status ? `is-${status}` : ''}`}
      style={
        st
          ? {
              borderColor: `${st.solid}66`,
              background: `linear-gradient(180deg, ${st.soft} 0%, #FFFFFF 44%)`,
            }
          : undefined
      }
    >
      <button
        type="button"
        className="student-avatar-btn"
        onClick={onAvatarTap}
        disabled={disabled}
        aria-label={`${student.name} ${status ? `${ATTENDANCE_LABELS[status]} 상태 — 눌러서 변경` : '출석 체크'}`}
      >
        <span className="avatar-ring" style={st ? { boxShadow: `0 0 0 3px ${st.solid}` } : undefined}>
          <Avatar
            name={student.name}
            photoUrl={photoUrl}
            tintHex={def.tintHex}
            textHex={def.textHex}
            size={86}
          />
        </span>
        {status && st && (
          <span
            className="avatar-badge"
            style={{ background: st.solid, color: status === 'late' ? '#3B2F0B' : '#FFFFFF' }}
            aria-hidden="true"
          >
            {status === 'present' ? (
              <IconCheck width={15} height={15} strokeWidth={3} />
            ) : status === 'late' ? (
              <IconClock width={15} height={15} strokeWidth={2.6} />
            ) : (
              <IconX width={15} height={15} strokeWidth={3} />
            )}
          </span>
        )}
      </button>

      <h3 className="student-name" title={student.name}>
        {student.name}
      </h3>

      <div className="status-row" role="group" aria-label={`${student.name} 출석 상태 선택`}>
        {ATTENDANCE_STATUSES.map((s) => {
          const isActive = status === s;
          const sts = STATUS_STYLES[s];
          return (
            <button
              key={s}
              type="button"
              className={`status-btn ${isActive ? 'is-active' : ''}`}
              aria-pressed={isActive}
              disabled={disabled}
              style={
                isActive
                  ? { background: sts.solid, borderColor: sts.solid, color: s === 'late' ? '#3B2F0B' : '#FFFFFF' }
                  : { color: sts.text }
              }
              onClick={() => onSetStatus(isActive ? null : s)}
            >
              {ATTENDANCE_LABELS[s]}
            </button>
          );
        })}
      </div>
    </article>
  );
}
