import type { ChangeEvent } from 'react';
import { Avatar } from './Avatar';
import { IconCamera, IconImage } from './Icons';

interface PhotoFieldProps {
  name: string;
  previewUrl: string | null;
  tintHex: string;
  textHex: string;
  canClear: boolean;
  disabled?: boolean;
  onSelectFile: (file: File) => void;
  onClear: () => void;
}

/** 사진 촬영(capture) / 앨범 선택 — 클라이언트에서 512px 정사각형으로 자동 압축 */
export function PhotoField({
  name,
  previewUrl,
  tintHex,
  textHex,
  canClear,
  disabled,
  onSelectFile,
  onClear,
}: PhotoFieldProps) {
  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onSelectFile(file);
  };

  return (
    <div className="photo-field">
      <Avatar name={name.trim() || '?'} photoUrl={previewUrl} tintHex={tintHex} textHex={textHex} size={96} />
      <div className="photo-actions">
        <label className={`btn btn-secondary btn-sm photo-btn ${disabled ? 'is-disabled' : ''}`}>
          <IconCamera width={17} height={17} />
          사진 촬영
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={disabled}
            onChange={handleChange}
            aria-label="사진 촬영"
          />
        </label>
        <label className={`btn btn-secondary btn-sm photo-btn ${disabled ? 'is-disabled' : ''}`}>
          <IconImage width={17} height={17} />
          앨범에서 선택
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={disabled}
            onChange={handleChange}
            aria-label="앨범에서 사진 선택"
          />
        </label>
        {canClear && (
          <button type="button" className="link-btn" onClick={onClear} disabled={disabled}>
            사진 지우기
          </button>
        )}
      </div>
      <p className="photo-hint">사진은 512px 정사각형으로 자동 압축되어 안전한 저장소에 올라갑니다.</p>
    </div>
  );
}
