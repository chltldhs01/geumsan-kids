import { useMemo, useState } from 'react';
import type { ChurchData } from '../hooks/useChurchData';
import { describeDataError } from '../lib/errors';
import { classDefBySlug } from '../lib/rainbow';
import type { ClassRow, StudentRow } from '../lib/types';
import { Avatar } from './Avatar';
import { IconPlus } from './Icons';
import { Sheet } from './Sheet';
import { StudentFormSheet } from './StudentFormSheet';
import type { ToastTone } from './Toast';

interface AdminStudentsProps {
  data: ChurchData;
  classes: ClassRow[];
  notify: (message: string, tone?: ToastTone) => void;
}

export function AdminStudents({ data, classes, notify }: AdminStudentsProps) {
  const [filter, setFilter] = useState<'all' | string>('all');
  const [form, setForm] = useState<{ editing: StudentRow | null; classId?: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [busy, setBusy] = useState(false);

  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const orderByClass = useMemo(() => new Map(classes.map((c, i) => [c.id, i])), [classes]);

  const activeCount = data.students.filter((s) => s.is_active).length;
  const activeByClass = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of data.students) {
      if (s.is_active) counts[s.class_id] = (counts[s.class_id] ?? 0) + 1;
    }
    return counts;
  }, [data.students]);

  const visible = useMemo(() => {
    const list = data.students.filter((s) => filter === 'all' || s.class_id === filter);
    return [...list].sort((a, b) => {
      const oa = orderByClass.get(a.class_id) ?? 99;
      const ob = orderByClass.get(b.class_id) ?? 99;
      if (oa !== ob) return oa - ob;
      if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [data.students, filter, orderByClass]);

  const onToggleActive = async (student: StudentRow) => {
    setBusy(true);
    try {
      await data.updateStudent(student.id, { is_active: !student.is_active });
      notify(
        !student.is_active ? `${student.name} 학생을 다시 활성화했어요.` : `${student.name} 학생을 비활성 처리했어요.`,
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
      await data.deleteStudent(deleteTarget);
      notify(`${deleteTarget.name} 학생을 삭제했어요.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      notify(describeDataError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-section">
      <div className="admin-section-head">
        <div>
          <h2 className="section-title">학생 명단</h2>
          <p className="section-sub">
            활성 {activeCount}명 · 전체 {data.students.length}명
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ editing: null })}>
          <IconPlus width={17} height={17} /> 학생 추가
        </button>
      </div>

      <div className="filter-chips" role="group" aria-label="반별 학생 필터">
        <button
          type="button"
          className={`filter-chip ${filter === 'all' ? 'is-active' : ''}`}
          aria-pressed={filter === 'all'}
          onClick={() => setFilter('all')}
        >
          전체 {activeCount}
        </button>
        {classes.map((cls) => {
          const def = classDefBySlug(cls.slug);
          const isActive = filter === cls.id;
          return (
            <button
              key={cls.id}
              type="button"
              className={`filter-chip ${isActive ? 'is-active' : ''}`}
              aria-pressed={isActive}
              style={isActive ? { background: def.tintHex, borderColor: def.colorHex, color: def.textHex } : undefined}
              onClick={() => setFilter(cls.id)}
            >
              <span className="chip-dot" style={{ background: cls.color_hex }} aria-hidden="true" />
              {cls.name.replace(/반$/, '')} {activeByClass[cls.id] ?? 0}
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <div className="admin-empty">
          <p>등록된 학생이 없습니다.</p>
          <p className="muted">‘학생 추가’를 눌러 사진과 이름으로 첫 학생을 등록해 보세요.</p>
        </div>
      ) : (
        <ul className="roster-list">
          {visible.map((s) => {
            const cls = classById.get(s.class_id);
            const def = classDefBySlug(cls?.slug ?? 'red');
            return (
              <li key={s.id} className={`roster-row ${!s.is_active ? 'is-inactive' : ''}`}>
                <Avatar
                  name={s.name}
                  photoUrl={data.photoUrls[s.photo_path ?? '']}
                  tintHex={def.tintHex}
                  textHex={def.textHex}
                  size={46}
                />
                <div className="roster-info">
                  <div className="roster-name-line">
                    <span className="roster-name">{s.name}</span>
                    {cls && (
                      <span className="pill" style={{ background: def.tintHex, color: def.textHex }}>
                        {cls.name}
                      </span>
                    )}
                    {!s.is_active && <span className="pill pill-muted">비활성</span>}
                  </div>
                  {s.memo && <p className="roster-memo">{s.memo}</p>}
                </div>
                <div className="roster-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setForm({ editing: s, classId: s.class_id })}
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => void onToggleActive(s)}
                  >
                    {s.is_active ? '비활성' : '활성'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    disabled={busy}
                    onClick={() => setDeleteTarget(s)}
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
        <StudentFormSheet
          editing={form.editing}
          defaultClassId={form.classId ?? (filter !== 'all' ? filter : undefined)}
          classes={classes}
          photoUrls={data.photoUrls}
          createStudent={data.createStudent}
          updateStudent={data.updateStudent}
          uploadPhoto={data.uploadPhoto}
          removePhotos={data.removePhotos}
          notify={notify}
          onClose={() => setForm(null)}
        />
      )}

      {deleteTarget && (
        <Sheet
          open
          title="학생 삭제"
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
            <b>{deleteTarget.name}</b> 학생을 명단에서 삭제할까요?
          </p>
          <p className="confirm-sub">
            이 학생의 출석 기록도 함께 삭제되며 되돌릴 수 없습니다. 명단에서만 잠시 숨기려면 ‘비활성’을
            사용하세요.
          </p>
        </Sheet>
      )}
    </div>
  );
}
