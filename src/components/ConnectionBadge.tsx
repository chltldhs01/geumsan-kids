import type { ConnectionStatus } from '../hooks/useChurchData';
import type { BackendMode } from '../lib/backend';

interface ConnectionBadgeProps {
  mode: BackendMode;
  connection: ConnectionStatus;
  hasSession: boolean;
  baseLoaded: boolean;
  isStaff: boolean;
  lastSyncedAt?: number | null;
}

export function ConnectionBadge({ mode, connection, hasSession, baseLoaded, isStaff, lastSyncedAt }: ConnectionBadgeProps) {
  let label = '연결 대기';
  let tone: 'waiting' | 'live' | 'error' = 'waiting';

  if (mode === 'sheets') {
    if (connection === 'connected') {
      label = '동기화됨';
      tone = 'live';
    } else if (connection === 'error') {
      label = '연결 오류';
      tone = 'error';
    } else {
      label = '연결 중…';
    }
  } else if (mode === 'supabase') {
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
    }
  }

  const title =
    mode === 'sheets' && lastSyncedAt
      ? `마지막 동기화 ${new Date(lastSyncedAt).toLocaleTimeString('ko-KR', { hour12: false })}`
      : undefined;

  return (
    <span className={`conn-badge conn-${tone}`} role="status" title={title}>
      <i className="conn-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
