import { useMemo, useState } from 'react';
import type { ChurchData } from '../hooks/useChurchData';
import { describeDataError } from '../lib/errors';
import {
  classDefBySlug,
  roleQuotaGroup,
  STAFF_QUOTA,
  STAFF_ROLE_LABELS,
  summarizeStaffQuota,
} from '../lib/rainbow';
import type { ClassRow, StaffRow } from '../lib/types';
import { Avatar } from './Avatar';
import { IconPlus } from './Icons';
import { Sheet } from './Sheet';
import { StaffFormSheet } from './StaffFormSheet';
import type { ToastTone } from './Toast';

interface AdminStaffProps {
  data: ChurchData;
  classes: ClassRow[];
  currentUserId: string | null;
  notify: (message: string, tone?: ToastTone) => void;
  sheetsMode?: boolean;
}

function staffSortOrder(member: StaffRow): number {
  switch (member.role) {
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

export function AdminStaff({ data, classes, currentUserId, notify, sheetsMode = false }: AdminStaffProps) {
  const [form, setForm] = useState<{ editing: StaffRow | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffRow | null>(null);
  const [busy, setBusy] = useState(false);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const quota = useMemo(() => summarizeStaffQuota(data.staff), [data.staff]);

  const visible = useMemo(() => {
    return [...data.staff].sort((a, b) => {
      const oa = staffSortOrder(a);
      const ob = staffSortOrder(b);
      if (oa !== ob) return oa - ob;
      if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
      return a.created_at.localeCompare(b.created_at);
    });
  }, [data.staff]);

  const onToggleActive = async (member: StaffRow) => {
    if (member.user_id && member.user_id === currentUserId) return;
    setBusy(true);
    try {
      await data.updateStaff(member.id, { is_active: !member.is_active });
      notify(
        !member.is_active ? `${member.name}님을 다시 활성화했어요.` : `${member.name}님을 비활성 처리했어요.`,
        'success',
      );
    } catch (err) {
      notify(describeDataError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await data.deleteStaff(deleteTarget);
      notify(`${deleteTarget.name}님을 명단에서 삭제했어요.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      notify(describeDataError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const teacherPercent = Math.min(100, Math.round((quota.teachers / STAFF_QUOTA.teacherSlots) * 100));
  const supportPercent = Math.min(100, Math.round((quota.support / STAFF_QUOTA.supportSlots) * 100));
  const totalPercent = Math.min(100, Math.round((quota.quotaUsed / STAFF_QUOTA.totalSlots) * 100));

  return (
    <div className="admin-section">
      <section className="quota-card" aria-label="교사·스텝 정원 게이지">
        <div className="quota-head">
          <h2 className="section-title">정원 게이지</h2>
          <span className="quota-total">
            전체 <b>{quota.quotaUsed}</b> / {STAFF_QUOTA.totalSlots}명
          </span>
        </div>
        <div className="quota-row">
          <div className="quota-label">
            <span>교사</span>
            <b>
              {quota.teachers} / {STAFF_QUOTA.teacherSlots}
            </b>
          </div>
          <div className="quota-bar" aria-hidden="true">
            <span style={{ width: `${teacherPercent}%`, background: '#3F7FC4' }} />
          </div>
        </div>
        <div className="quota-row">
          <div className="quota-label">
            <span>전도사 · 부장 · 스텝</span>
            <b>
              {quota.support} / {STAFF_QUOTA.supportSlots}
            </b>
          </div>
          <div className="quota-bar" aria-hidden="true">
            <span style={{ width: `${supportPercent}%`, background: '#7D5BB5' }} />
          </div>
        </div>
        <div className="quota-bar quota-bar-total" aria-hidden="true">
          <span style={{ width: `${totalPercent}%`, background: '#2E2824' }} />
        </div>
        {quota.admins > 0 && (
          <p className="quota-note">서기(관리자) {quota.admins}명은 정원 22명과 별도로 표시됩니다.</p>
        )}

        <div className="class-teacher-guide" aria-label="반별 담당 교사 배정 현황">
          {classes.map((cls) => {
            const count = quota.classTeacherCounts[cls.id] ?? 0;
            const full = count >= STAFF_QUOTA.teachersPerClass;
            return (
              <span
                key={cls.id}
                className={`teacher-guide-item ${full ? 'is-full' : ''}`}
                title={`${cls.name} 담당 교사 ${count}/${STAFF_QUOTA.teachersPerClass}명`}
              >
                <i style={{ background: cls.color_hex }} />
                {cls.name.replace(/반$/, '')} {count}/{STAFF_QUOTA.teachersPerClass}
              </span>
            );
          })}
        </div>
      </section>

      <div className="admin-section-head">
        <div>
          <h2 className="section-title">교사·스텝 명단</h2>
          <p className="section-sub">
            활성 {quota.activeTotal}명 · 전체 {data.staff.length}명
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ editing: null })}>
          <IconPlus width={17} height={17} /> 스텝 추가
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="admin-empty">
          <p>등록된 교사·스텝이 없습니다.</p>
          <p className="muted">‘스텝 추가’를 눌러 교사 14명과 전도사·부장·스텝 8명을 등록해 보세요.</p>
        </div>
      ) : (
        <ul className="roster-list">
          {visible.map((m) => {
            const cls = m.class_id ? classById.get(m.class_id) : undefined;
            const def = cls ? classDefBySlug(cls.slug) : undefined;
            const isSelf = Boolean(m.user_id && m.user_id === currentUserId);
            const group = roleQuotaGroup(m.role);
            return (
              <li key={m.id} className={`roster-row ${!m.is_active ? 'is-inactive' : ''}`}>
                <Avatar
                  name={m.name}
                  photoUrl={data.photoUrls[m.photo_path ?? '']}
                  tintHex={def?.tintHex ?? '#F1ECE3'}
                  textHex={def?.textHex ?? '#6F655D'}
                  size={46}
                />
                <div className="roster-info">
                  <div className="roster-name-line">
                    <span className="roster-name">{m.name}</span>
                    <span className={`pill pill-role pill-role-${group}`}>{STAFF_ROLE_LABELS[m.role]}</span>
                    {cls && (
                      <span className="pill" style={{ background: def?.tintHex, color: def?.textHex }}>
                        {cls.name}
                      </span>
                    )}
                    {isSelf && <span className="pill pill-me">내 계정</span>}
                    {!m.is_active && <span className="pill pill-muted">비활성</span>}
                  </div>
                  <p className="roster-memo">
                    {sheetsMode
                      ? m.phone_note || '교사 공유 링크로 출석부 사용'
                      : `${m.user_id ? '로그인 연결됨' : '로그인 미연결'}${m.phone_note ? ` · ${m.phone_note}` : ''}`}
                  </p>
                </div>
                <div className="roster-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setForm({ editing: m })}
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy || isSelf}
                    title={isSelf ? '현재 로그인한 계정은 비활성 처리할 수 없습니다.' : undefined}
                    onClick={() => void onToggleActive(m)}
                  >
                    {m.is_active ? '비활성' : '활성'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    disabled={busy || isSelf}
                    title={isSelf ? '현재 로그인한 계정은 삭제할 수 없습니다.' : undefined}
                    onClick={() => setDeleteTarget(m)}
                  >
                    삭제
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {form && (
        <StaffFormSheet
          editing={form.editing}
          classes={classes}
          staff={data.staff}
          currentUserId={currentUserId}
          photoUrls={data.photoUrls}
          createStaff={data.createStaff}
          updateStaff={data.updateStaff}
          uploadPhoto={data.uploadPhoto}
          removePhotos={data.removePhotos}
          sheetsMode={sheetsMode}
          notify={notify}
          onClose={() => setForm(null)}
        />
      )}

      {deleteTarget && (
        <Sheet
          open
          title="교사·스텝 삭제"
          subtitle="되돌릴 수 없어요."
          onClose={() => setDeleteTarget(null)}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)} disabled={busy}>
                취소
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void onConfirmDelete()} disabled={busy}>
                {busy ? '삭제 중…' : '삭제'}
              </button>
            </>
          }
        >
          <p className="confirm-text">
            <b>{deleteTarget.name}</b>님({STAFF_ROLE_LABELS[deleteTarget.role]})을 명단에서 삭제할까요?
          </p>
          <p className="confirm-sub">
            이 계정으로는 더 이상 출석부에 접근할 수 없게 됩니다. 잠시 숨기려면 ‘비활성’을 사용하세요.
          </p>
        </Sheet>
      )}
    </div>
  );
}
