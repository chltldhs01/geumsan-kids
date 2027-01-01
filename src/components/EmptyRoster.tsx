import { RAINBOW_CLASSES } from '../lib/rainbow';

interface EmptyRosterProps {
  configured: boolean;
  onGoAdmin: () => void;
  compact?: boolean;
}

export function EmptyRoster({ configured, onGoAdmin, compact }: EmptyRosterProps) {
  if (compact) {
    return <p className="empty-compact">이 반에는 등록된 학생이 아직 없습니다.</p>;
  }
  return (
    <div className="empty-state">
      <div className="empty-rainbow" aria-hidden="true">
        {RAINBOW_CLASSES.map((c) => (
          <span key={c.slug} style={{ background: c.colorHex }} />
        ))}
      </div>
      <h3>등록된 학생이 없습니다.</h3>
      <p>서기(관리자) 모드에서 학생을 등록해 주세요.</p>
      {!configured && (
        <p className="empty-sub">
          지금은 Supabase 연결 전이라 무지개 7반 틀만 빈 상태로 표시됩니다.
        </p>
      )}
      <button type="button" className="btn btn-soft" onClick={onGoAdmin}>
        관리자(서기) 탭으로 이동
      </button>
    </div>
  );
}
