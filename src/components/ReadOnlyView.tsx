import { useMemo } from 'react';
import { classDefBySlug, STAFF_ROLE_LABELS } from '../lib/rainbow';
import type { ClassRow, StaffRow, StudentRow } from '../lib/types';
import { Avatar } from './Avatar';
import { IconLogout, IconLock } from './Icons';

interface ReadOnlyViewProps {
  me: StaffRow;
  email: string;
  classes: ClassRow[];
  staff: StaffRow[];
  students: StudentRow[];
  photoUrls: Record<string, string>;
  onSignOut: () => void;
}

function roleOrder(role: StaffRow['role']): number {
  switch (role) {
    case 'admin':
      return 0;
    case 'pastor':
      return 1;
    case 'director':
      return 2;
    case 'teacher':
      return 3;
    default:
      return 4;
  }
}

/** 관리자(서기)가 아닌 등록 스텝에게 보여 주는 읽기 전용 명단 */
export function ReadOnlyView({ me, email, classes, staff, students, photoUrls, onSignOut }: ReadOnlyViewProps) {
  const activeStaff = useMemo(
    () => staff.filter((s) => s.is_active).sort((a, b) => roleOrder(a.role) - roleOrder(b.role)),
    [staff],
  );
  const activeStudents = useMemo(() => students.filter((s) => s.is_active), [students]);
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  return (
    <div className="tab-page readonly-page">
      <section className="notice-card">
        <div className="notice-icon" aria-hidden="true">
          <IconLock width={22} height={22} />
        </div>
        <div>
          <h2>관리자(서기) 권한이 필요합니다</h2>
          <p>
            <b>{me.name}</b>님은 <b>{STAFF_ROLE_LABELS[me.role]}</b> 권한으로 로그인했습니다. 명단 편집은
            서기(관리자) 계정에서만 할 수 있습니다.
          </p>
          <p className="muted">출석 체크와 통계는 그대로 사용할 수 있어요.</p>
          <p className="account-email">{email}</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onSignOut}>
          <IconLogout width={16} height={16} /> 로그아웃
        </button>
      </section>

      <section aria-label="읽기 전용 교사·스텝 명단">
        <h2 className="section-title">교사·스텝 명단 · {activeStaff.length}명</h2>
        {activeStaff.length === 0 ? (
          <p className="empty-compact">등록된 교사·스텝이 없습니다.</p>
        ) : (
          <ul className="roster-list">
            {activeStaff.map((m) => {
              const cls = m.class_id ? classById.get(m.class_id) : undefined;
              const def = cls ? classDefBySlug(cls.slug) : undefined;
              return (
                <li key={m.id} className="roster-row">
                  <Avatar
                    name={m.name}
                    photoUrl={photoUrls[m.photo_path ?? '']}
                    tintHex={def?.tintHex ?? '#F1ECE3'}
                    textHex={def?.textHex ?? '#6F655D'}
                    size={44}
                  />
                  <div className="roster-info">
                    <div className="roster-name-line">
                      <span className="roster-name">{m.name}</span>
                      <span className="pill pill-role">{STAFF_ROLE_LABELS[m.role]}</span>
                      {cls && (
                        <span
                          className="pill"
                          style={{ background: def?.tintHex, color: def?.textHex }}
                        >
                          {cls.name}
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="읽기 전용 학생 명단">
        <h2 className="section-title">학생 명단 · {activeStudents.length}명</h2>
        {activeStudents.length === 0 ? (
          <p className="empty-compact">등록된 학생이 없습니다.</p>
        ) : (
          classes.map((cls) => {
            const members = activeStudents.filter((s) => s.class_id === cls.id);
            if (members.length === 0) return null;
            const def = classDefBySlug(cls.slug);
            return (
              <div key={cls.id} className="readonly-class">
                <h3 style={{ color: def.textHex }}>
                  <span className="dot" style={{ background: cls.color_hex }} /> {cls.name}
                  <small>{members.length}명</small>
                </h3>
                <ul className="roster-list">
                  {members.map((s) => (
                    <li key={s.id} className="roster-row">
                      <Avatar
                        name={s.name}
                        photoUrl={photoUrls[s.photo_path ?? '']}
                        tintHex={def.tintHex}
                        textHex={def.textHex}
                        size={42}
                      />
                      <div className="roster-info">
                        <div className="roster-name-line">
                          <span className="roster-name">{s.name}</span>
                          {s.memo && <span className="roster-memo-inline">{s.memo}</span>}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
