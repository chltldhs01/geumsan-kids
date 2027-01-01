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
  const initial = Array.from(name.trim())[0] ?? '?';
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
      {photoUrl ? (
        <img src={photoUrl} alt={`${name} 사진`} loading="lazy" decoding="async" />
      ) : (
        <span className="avatar-initial" aria-hidden="true">
          {initial}
        </span>
      )}
    </span>
  );
}
