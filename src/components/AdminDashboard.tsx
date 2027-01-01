import { useState } from 'react';
import type { ChurchData } from '../hooks/useChurchData';
import type { ClassRow, StaffRow } from '../lib/types';
import { AdminGuide } from './AdminGuide';
import { AdminStaff } from './AdminStaff';
import { AdminStudents } from './AdminStudents';
import { IconLogout, IconShield } from './Icons';
import type { ToastTone } from './Toast';

type AdminSection = 'students' | 'staff' | 'guide';

const SECTIONS: { key: AdminSection; label: string }[] = [
  { key: 'students', label: '학생 관리' },
  { key: 'staff', label: '교사·스텝 관리' },
  { key: 'guide', label: '관리자 지정 안내' },
];

interface AdminDashboardProps {
  data: ChurchData;
  classes: ClassRow[];
  me: StaffRow;
  email: string;
  currentUserId: string | null;
  notify: (message: string, tone?: ToastTone) => void;
  onSignOut: () => void;
  signOutLabel?: string;
}

export function AdminDashboard({
  data,
  classes,
  me,
  email,
  currentUserId,
  notify,
  onSignOut,
  signOutLabel = '로그아웃',
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('students');
  const sheetsMode = data.mode === 'sheets';

  return (
    <div className="tab-page admin-page">
      <section className="admin-account-card">
        <div className="admin-account-main">
          <span className="admin-account-icon" aria-hidden="true">
            <IconShield width={22} height={22} />
          </span>
          <div>
            <span className="admin-badge">서기(관리자)</span>
            <h2 className="admin-account-name">{me.name}</h2>
            {email && <p className="admin-account-email">{email}</p>}
            {sheetsMode && <p className="admin-account-email">Google Sheets · 인증 6시간</p>}
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onSignOut}>
          <IconLogout width={16} height={16} /> {signOutLabel}
        </button>
      </section>

      <div className="segmented" role="tablist" aria-label="관리자 메뉴">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={section === s.key}
            className={`segmented-btn ${section === s.key ? 'is-active' : ''}`}
            onClick={() => setSection(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === 'students' && <AdminStudents data={data} classes={classes} notify={notify} />}
      {section === 'staff' && (
        <AdminStaff
          data={data}
          classes={classes}
          currentUserId={currentUserId}
          notify={notify}
          sheetsMode={sheetsMode}
        />
      )}
      {section === 'guide' && (
        <AdminGuide mode={data.mode} onChangePin={data.adminSetPin} notify={notify} />
      )}
    </div>
  );
}
