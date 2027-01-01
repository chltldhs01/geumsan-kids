import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { ChurchData } from '../hooks/useChurchData';
import { describeDataError } from '../lib/errors';
import { isSupportedImageFile } from '../lib/image';
import { removeAvatars, uploadAvatar } from '../lib/photo';
import { classDefBySlug } from '../lib/rainbow';
import { supabase } from '../lib/supabase';
import type { ClassRow, StudentRow } from '../lib/types';
import { PhotoField } from './PhotoField';
import { Sheet } from './Sheet';
import type { ToastTone } from './Toast';

interface StudentFormSheetProps {
  editing: StudentRow | null;
  defaultClassId?: string;
  classes: ClassRow[];
  photoUrls: Record<string, string>;
  createStudent: ChurchData['createStudent'];
  updateStudent: ChurchData['updateStudent'];
  notify: (message: string, tone?: ToastTone) => void;
  onClose: () => void;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function StudentFormSheet({
  editing,
  defaultClassId,
  classes,
  photoUrls,
  createStudent,
  updateStudent,
  notify,
  onClose,
}: StudentFormSheetProps) {
  const [name, setName] = useState(editing?.name ?? '');
  const [classId, setClassId] = useState(editing?.class_id ?? defaultClassId ?? classes[0]?.id ?? '');
  const [memo, setMemo] = useState(editing?.memo ?? '');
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

  const existingPreview =
    editing?.photo_path && !cleared ? photoUrls[editing.photo_path] ?? null : null;
  const previewUrl = localPreview ?? existingPreview;
  const selectedDef = classDefBySlug(classes.find((c) => c.id === classId)?.slug ?? 'red');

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
    if (!supabase || saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('학생 이름을 입력해 주세요.');
      return;
    }
    if (!classId) {
      setError('반을 선택해 주세요.');
      return;
    }
    setSaving(true);
    setError(null);
    let uploadedPath: string | null = null;
    try {
      let photoPath = cleared ? null : editing?.photo_path ?? null;
      if (file) {
        uploadedPath = await uploadAvatar(supabase, 'students', file);
        photoPath = uploadedPath;
      }
      const payload = {
        name: trimmed,
        class_id: classId,
        memo: memo.trim() ? memo.trim() : null,
        photo_path: photoPath,
      };
      if (editing) {
        await updateStudent(editing.id, payload);
      } else {
        await createStudent(payload);
      }
      const oldPath = editing?.photo_path ?? null;
      if (oldPath && oldPath !== photoPath) {
        await removeAvatars(supabase, [oldPath]);
      }
      notify(editing ? `${trimmed} 학생 정보를 수정했어요.` : `${trimmed} 학생을 등록했어요.`, 'success');
      onClose();
    } catch (err) {
      if (uploadedPath) await removeAvatars(supabase, [uploadedPath]);
      setError(describeDataError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open
      title={editing ? '학생 정보 수정' : '학생 추가'}
      subtitle={editing ? `${editing.name} 학생의 사진·이름·반을 바꿀 수 있어요.` : '무학년제라 반은 언제든 자유롭게 옮길 수 있어요.'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            취소
          </button>
          <button type="submit" form="student-form" className="btn btn-primary" disabled={saving}>
            {saving ? '저장 중…' : editing ? '수정 저장' : '학생 등록'}
          </button>
        </>
      }
    >
      <form id="student-form" className="form" onSubmit={onSubmit} noValidate>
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
            placeholder="학생 이름"
            autoComplete="off"
            disabled={saving}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label className="field">
          <span className="field-label">반</span>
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
        </label>

        <label className="field">
          <span className="field-label">
            메모 <small>(선택)</small>
          </span>
          <input
            className="field-input"
            type="text"
            value={memo}
            maxLength={60}
            placeholder="예: 알레르기, 형제 관계 등"
            autoComplete="off"
            disabled={saving}
            onChange={(e) => setMemo(e.target.value)}
          />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}
