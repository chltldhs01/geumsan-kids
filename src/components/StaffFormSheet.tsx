import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { ChurchData } from '../hooks/useChurchData';
import { buildLinkStaffUserSql } from '../lib/adminSql';
import { describeDataError } from '../lib/errors';
import { isSupportedImageFile } from '../lib/image';
import {
  classDefBySlug,
  STAFF_QUOTA,
  STAFF_ROLE_LABELS,
  STAFF_ROLE_OPTIONS,
} from '../lib/rainbow';
import type { ClassRow, StaffRole, StaffRow } from '../lib/types';
import { CopyButton } from './CopyButton';
import { IconKey } from './Icons';
import { PhotoField } from './PhotoField';
import { Sheet } from './Sheet';
import type { ToastTone } from './Toast';

interface StaffFormSheetProps {
  editing: StaffRow | null;
  classes: ClassRow[];
  staff: StaffRow[];
  currentUserId: string | null;
  photoUrls: Record<string, string>;
  createStaff: ChurchData['createStaff'];
  updateStaff: ChurchData['updateStaff'];
  uploadPhoto: ChurchData['uploadPhoto'];
  removePhotos: ChurchData['removePhotos'];
  sheetsMode?: boolean;
  notify: (message: string, tone?: ToastTone) => void;
  onClose: () => void;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function StaffFormSheet({
  editing,
  classes,
  staff,
  currentUserId,
  photoUrls,
  createStaff,
  updateStaff,
  uploadPhoto,
  removePhotos,
  sheetsMode = false,
  notify,
  onClose,
}: StaffFormSheetProps) {
  const isSelf = Boolean(editing && currentUserId && editing.user_id === currentUserId);
  const [name, setName] = useState(editing?.name ?? '');
  const [role, setRole] = useState<StaffRole>(editing?.role ?? 'teacher');
  const [classId, setClassId] = useState(editing?.class_id ?? classes[0]?.id ?? '');
  const [phone, setPhone] = useState(editing?.phone_note ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [cleared, setCleared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const localPreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  const existingPreview = editing?.photo_path && !cleared ? photoUrls[editing.photo_path] ?? null : null;
  const previewUrl = localPreview ?? existingPreview;
  const selectedDef = classDefBySlug(classes.find((c) => c.id === classId)?.slug ?? 'red');

  const otherTeachersInClass =
    role === 'teacher'
      ? staff.filter(
          (s) => s.is_active && s.role === 'teacher' && s.class_id === classId && s.id !== editing?.id,
        ).length
      : 0;
  const classTeacherWarning = role === 'teacher' && classId && otherTeachersInClass >= STAFF_QUOTA.teachersPerClass;

  const onSelectFile = (f: File) => {
    if (!isSupportedImageFile(f)) {
      setError('이미지 파일(사진)만 등록할 수 있어요.');
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      setError('사진 용량이 너무 커요. 25MB 이하 사진을 선택해 주세요.');
      return;
    }
    setError(null);
    setCleared(false);
    setFile(f);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('이름을 입력해 주세요.');
      return;
    }
    if (role === 'teacher' && !classId) {
      setError('교사는 담당할 반을 선택해 주세요.');
      return;
    }
    setSaving(true);
    setError(null);
    let uploadedPath: string | null = null;
    try {
      let photoPath = cleared ? null : editing?.photo_path ?? null;
      if (file) {
        uploadedPath = await uploadPhoto('staff', file);
        photoPath = uploadedPath;
      }
      const payload = {
        name: trimmed,
        role,
        class_id: role === 'teacher' ? classId : null,
        photo_path: photoPath,
        phone_note: phone.trim() ? phone.trim() : null,
      };
      if (editing) {
        await updateStaff(editing.id, isSelf ? { ...payload, role: editing.role } : payload);
      } else {
        await createStaff(payload);
      }
      const oldPath = editing?.photo_path ?? null;
      if (oldPath && oldPath !== photoPath) {
        await removePhotos([oldPath]);
      }
      notify(
        editing
          ? `${trimmed} ${STAFF_ROLE_LABELS[isSelf ? editing.role : role]} 정보를 수정했어요.`
          : `${trimmed} ${STAFF_ROLE_LABELS[role]}을(를) 등록했어요.`,
        'success',
      );
      onClose();
    } catch (err) {
      if (uploadedPath) await removePhotos([uploadedPath]);
      setError(describeDataError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open
      title={editing ? '교사·스텝 정보 수정' : '교사·스텝 추가'}
      subtitle={editing ? `${editing.name} · ${STAFF_ROLE_LABELS[editing.role]}` : '사진·이름·역할·담당 반을 등록할 수 있어요.'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            취소
          </button>
          <button type="submit" form="staff-form" className="btn btn-primary" disabled={saving}>
            {saving ? '저장 중…' : editing ? '수정 저장' : '스텝 등록'}
          </button>
        </>
      }
    >
      <form id="staff-form" className="form" onSubmit={onSubmit} noValidate>
        <PhotoField
          name={name}
          previewUrl={previewUrl}
          tintHex={selectedDef.tintHex}
          textHex={selectedDef.textHex}
          canClear={Boolean(previewUrl)}
          disabled={saving}
          onSelectFile={onSelectFile}
          onClear={() => {
            setFile(null);
            setCleared(true);
          }}
        />

        <label className="field">
          <span className="field-label">이름</span>
          <input
            className="field-input"
            type="text"
            value={name}
            maxLength={20}
            placeholder="이름"
            autoComplete="off"
            disabled={saving}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">역할</span>
          <select
            className="field-input field-select"
            value={role}
            disabled={saving || isSelf}
            onChange={(e) => setRole(e.target.value as StaffRole)}
          >
            {STAFF_ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <span className="field-hint">
            {isSelf
              ? '현재 로그인한 본인 계정의 역할은 여기서 바꿀 수 없어요. (Supabase SQL로만 변경)'
              : STAFF_ROLE_OPTIONS.find((o) => o.value === role)?.hint}
          </span>
        </label>

        {role === 'teacher' && (
          <label className="field">
            <span className="field-label">담당 반</span>
            <select
              className="field-input field-select"
              value={classId}
              disabled={saving}
              onChange={(e) => setClassId(e.target.value)}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className={`field-hint ${classTeacherWarning ? 'is-warn' : ''}`}>
              {classTeacherWarning
                ? `${classes.find((c) => c.id === classId)?.name ?? ''} 담당 교사가 이미 ${STAFF_QUOTA.teachersPerClass}명입니다. 반당 2명 배정 가이드입니다.`
                : `반당 ${STAFF_QUOTA.teachersPerClass}명 배정 가이드 · 현재 이 반 담당 교사 ${otherTeachersInClass}명`}
            </span>
          </label>
        )}

        <label className="field">
          <span className="field-label">
            연락처 메모 <small>(선택)</small>
          </span>
          <input
            className="field-input"
            type="text"
            value={phone}
            maxLength={40}
            placeholder="예: 010-0000-0000"
            autoComplete="off"
            disabled={saving}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>

        {editing && !sheetsMode && (
          <div className="link-box">
            <div className="link-box-head">
              <IconKey width={16} height={16} />
              <span>로그인 계정 연결 (user_id)</span>
            </div>
            {editing.user_id ? (
              <p className="link-status is-linked">
                로그인 계정이 연결되어 있습니다. <code>{editing.user_id}</code>
              </p>
            ) : (
              <>
                <p className="link-status">
                  아직 로그인 계정이 연결되지 않았습니다. Supabase Dashboard → Authentication → Users에서
                  이 사람의 이메일·비밀번호로 계정을 만든 뒤, 아래 SQL의 이메일을 바꿔 SQL Editor에서
                  실행하세요.
                </p>
                <pre className="code-block">{buildLinkStaffUserSql(editing.id)}</pre>
                <CopyButton text={buildLinkStaffUserSql(editing.id)} label="연결 SQL 복사" />
              </>
            )}
          </div>
        )}
        {!editing && !sheetsMode && (
          <p className="field-hint">
            등록 후 ‘수정’을 열면 로그인 계정을 연결하는 SQL을 복사할 수 있어요. 계정은 Supabase
            Authentication → Users에서 먼저 만듭니다.
          </p>
        )}
        {sheetsMode && (
          <p className="field-hint">
            Google Sheets 모드에서는 별도 로그인 계정 연결이 필요 없습니다. 선생님들은 공유 링크를 열면 바로
            출석부를 함께 사용합니다.
          </p>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
