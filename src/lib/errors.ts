function rawMessage(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '');
  }
  return String(error);
}

export function describeAuthError(error: unknown): string {
  const msg = rawMessage(error);
  if (/invalid login credentials/i.test(msg)) return '이메일 또는 비밀번호가 올바르지 않습니다.';
  if (/email not confirmed/i.test(msg)) return '이메일 인증이 아직 완료되지 않았습니다. 서기(관리자)에게 계정 확인을 요청하세요.';
  if (/rate limit|too many/i.test(msg)) return '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.';
  if (/invalid api key|no api key/i.test(msg)) return 'Supabase 환경변수(URL · ANON KEY)를 확인해 주세요.';
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg)) {
    return '네트워크에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.';
  }
  return msg || '로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

export function describeDataError(error: unknown): string {
  const msg = rawMessage(error);
  if (/row-level security|permission denied|not authorized|jwt|anonymous/i.test(msg)) {
    return '권한이 없습니다. 등록된 스텝 계정으로 로그인했는지 확인해 주세요.';
  }
  if (/does not exist|schema cache|relation .* not found/i.test(msg)) {
    return 'Supabase 스키마가 아직 준비되지 않았습니다. supabase/schema.sql 을 실행해 주세요.';
  }
  if (/bucket/i.test(msg) && /not found/i.test(msg)) {
    return 'Storage 버킷(avatars)이 없습니다. supabase/schema.sql 을 다시 실행해 주세요.';
  }
  if (/duplicate key/i.test(msg)) {
    return '이미 같은 기록이 있습니다. 잠시 후 다시 시도해 주세요.';
  }
  if (/payload too large|exceeded the maximum allowed size/i.test(msg)) {
    return '사진 용량이 너무 큽니다. 다른 사진을 선택해 주세요.';
  }
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(msg)) {
    return '네트워크에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.';
  }
  return msg || '알 수 없는 오류가 발생했습니다.';
}

export function describeError(error: unknown): string {
  return describeDataError(error);
}
