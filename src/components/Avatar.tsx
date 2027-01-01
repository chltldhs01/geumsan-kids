import { useEffect, useState } from 'react';
import { requestPhotoFallback } from '../lib/photoFallback';

interface AvatarProps {
  name: string;
  photoUrl?: string | null;
  tintHex: string;
  textHex: string;
  size?: number;
  className?: string;
}

/** 사진이 있으면 사진, 없으면 이름 첫 글자 아바타. (가짜 사진/기본 이미지 없음) */
export function Avatar({ name, photoUrl, tintHex, textHex, size = 44, className }: AvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    // URL 이 바뀌면(폴백 data URL 도착 포함) 다시 이미지를 시도한다.
    setFailedUrl(null);
  }, [photoUrl]);

  const initial = Array.from(name.trim())[0] ?? '?';
  const showImage = Boolean(photoUrl) && failedUrl !== photoUrl;

  return (
    <span
      className={`avatar ${className ?? ''}`}
      style={{
        width: size,
        height: size,
        background: tintHex,
        color: textHex,
        fontSize: Math.round(size * 0.42),
      }}
    >
      {showImage ? (
        <img
          src={photoUrl as string}
          alt={`${name} 사진`}
          loading="lazy"
          decoding="async"
          onError={() => {
            const url = photoUrl as string;
            setFailedUrl(url);
            // Google Sheets 모드: Drive 썸네일이 막힌 경우 Apps Script photo.get(base64) 폴백 요청
            requestPhotoFallback(url);
          }}
        />
      ) : (
        <span className="avatar-initial" aria-hidden="true">
          {initial}
        </span>
      )}
    </span>
  );
}
