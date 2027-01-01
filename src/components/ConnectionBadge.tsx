import type { ConnectionStatus } from '../hooks/useChurchData';

interface ConnectionBadgeProps {
  configured: boolean;
  connection: ConnectionStatus;
  hasSession: boolean;
  baseLoaded: boolean;
  isStaff: boolean;
}

export function ConnectionBadge({ configured, connection, hasSession, baseLoaded, isStaff }: ConnectionBadgeProps) {
  let label = '연결 대기';
  let tone: 'waiting' | 'live' | 'error' = 'waiting';

  if (configured) {
    if (!hasSession) {
      label = '로그인 필요';
      tone = 'waiting';
    } else if (baseLoaded && !isStaff) {
      label = '스텝 아님';
      tone = 'error';
    } else if (connection === 'connected') {
      label = '실시간 연결됨';
      tone = 'live';
    } else if (connection === 'error') {
      label = '연결 오류';
      tone = 'error';
    } else {
      label = '연결 중…';
      tone = 'waiting';
    }
  }

  return (
    <span className={`conn-badge conn-${tone}`} role="status">
      <i className="conn-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
