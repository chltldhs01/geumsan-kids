import { IconCloudOff } from './Icons';

export function SetupBanner() {
  return (
    <div className="setup-banner" role="status">
      <span className="setup-banner-icon" aria-hidden="true">
        <IconCloudOff width={18} height={18} />
      </span>
      <p>실시간 동기화 연결 대기 중 — Supabase 연결 시 전 교사 실시간 공유가 켜집니다</p>
    </div>
  );
}
