/**
 * 백엔드 선택 어댑터
 * ----------------------------------------------------------------------------
 *  - VITE_SHEETS_API_URL 이 있으면  → Google Sheets(Apps Script) 모드 (최우선)
 *  - 없고 VITE_SUPABASE_URL 이 있으면 → Supabase 모드
 *  - 둘 다 없으면                     → 연결 대기 모드('none')
 *
 * 22명 선생님께는 빌드할 때 VITE_SHEETS_API_URL 을 주입해 배포하므로
 * 평소에는 일반 주소(https://chltldhs01.github.io/geumsan-kids/)만 열면 자동 연결됩니다.
 * 보안상 운영 빌드에서는 ?api= 같은 주소 바꾸기 값을 받지 않습니다.
 * (개발 서버에서만 ?api=http://localhost:... 로 목 서버를 가리킬 수 있음)
 */
import { normalizeSheetsApiUrl } from './sheetsBackend';
import { isSupabaseConfigured } from './supabase';

export type BackendMode = 'sheets' | 'supabase' | 'none';

export interface ResolveSheetsOptions {
  search?: string;
  dev?: boolean;
}

/** 빌드 시 주입된 URL 우선. 개발(dev)에서만 ?api= 쿼리 허용. */
export function resolveSheetsApiUrl(envUrl: string | undefined, options: ResolveSheetsOptions = {}): string | null {
  const baked = normalizeSheetsApiUrl(envUrl);
  if (baked) return baked;
  if (options.dev && options.search) {
    const fromQuery = normalizeSheetsApiUrl(new URLSearchParams(options.search).get('api'));
    if (fromQuery) return fromQuery;
  }
  return null;
}

export interface ResolveBackendInput {
  sheetsUrl?: string;
  supabaseConfigured: boolean;
  search?: string;
  dev?: boolean;
}

export function resolveBackendMode(input: ResolveBackendInput): BackendMode {
  if (resolveSheetsApiUrl(input.sheetsUrl, { search: input.search, dev: input.dev })) return 'sheets';
  if (input.supabaseConfigured) return 'supabase';
  return 'none';
}

// 주의: Vite 는 `import.meta.env.VITE_*` 를 정적 치환하므로 반드시 직접 접근해야 한다.
const envSheetsUrl = import.meta.env.VITE_SHEETS_API_URL;
const runtimeDev = Boolean(import.meta.env.DEV);
const runtimeSearch = typeof window !== 'undefined' ? window.location.search : '';

export const sheetsApiUrl: string | null = resolveSheetsApiUrl(envSheetsUrl, {
  search: runtimeSearch,
  dev: runtimeDev,
});

export const backendMode: BackendMode = resolveBackendMode({
  sheetsUrl: envSheetsUrl,
  supabaseConfigured: isSupabaseConfigured,
  search: runtimeSearch,
  dev: runtimeDev,
});
