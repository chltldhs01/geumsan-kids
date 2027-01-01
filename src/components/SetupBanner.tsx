import { IconCloudOff } from './Icons';

export function SetupBanner() {
  return (
    <div className="setup-banner" role="status">
      <span className="setup-banner-icon" aria-hidden="true">
        <IconCloudOff width={18} height={18} />
      </span>
      <p>실시간 동기화 연결 대기 중 — Google Sheets 를 연결하면 전 교사가 같은 출석부를 실시간으로 함께 봅니다</p>
    </div>
  );
}
