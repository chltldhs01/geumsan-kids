import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveBackendMode, resolveSheetsApiUrl } from '../src/lib/backend';
import {
  SHEETS_ADMIN_TOKEN_STORAGE_KEY,
  SHEETS_CONTENT_TYPE,
  SheetsApiError,
  buildSheetsRequest,
  clearAdminSession,
  driveThumbnailUrl,
  isDriveFileId,
  loadAdminSession,
  normalizeSheetsApiUrl,
  parseAdminSession,
  parseSheetsEnvelope,
  photoUrlForSheets,
  saveAdminSession,
  sheetsPost,
  stripDataUrlPrefix,
} from '../src/lib/sheetsBackend';

const originalFetch = globalThis.fetch;

afterEach(() => {
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
});

function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response> | Response) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('Google Sheets 요청 프로토콜 (CORS preflight 회피)', () => {
  it('POST + text/plain;charset=utf-8 + JSON 본문으로 보낸다', () => {
    const req = buildSheetsRequest('https://script.google.com/macros/s/abc/exec', 'attendance.set', {
      date: '2027-01-03',
      studentId: 's1',
      status: 'present',
    });
    expect(req.url).toBe('https://script.google.com/macros/s/abc/exec');
    expect(req.init.method).toBe('POST');
    expect((req.init.headers as Record<string, string>)['Content-Type']).toBe(SHEETS_CONTENT_TYPE);
    expect(SHEETS_CONTENT_TYPE).toBe('text/plain;charset=utf-8');
    const body = JSON.parse(String(req.init.body));
    expect(body).toEqual({
      action: 'attendance.set',
      date: '2027-01-03',
      studentId: 's1',
      status: 'present',
    });
    // application/json 이 아니어야 브라우저가 preflight(OPTIONS) 를 보내지 않는다.
    expect(String(req.init.headers)).not.toContain('application/json');
  });

  it('sheetsPost 는 응답 봉투의 data 를 돌려주고 요청 헤더/주소를 지킨다', async () => {
    const fetchMock = mockFetch(() =>
      new Response(JSON.stringify({ ok: true, data: { version: 'v1', pinConfigured: false } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const data = await sheetsPost<{ version: string; pinConfigured: boolean }>(
      'https://script.google.com/macros/s/abc/exec',
      'bootstrap',
      { from: '2027-01-01', to: '2027-01-31' },
    );
    expect(data).toEqual({ version: 'v1', pinConfigured: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://script.google.com/macros/s/abc/exec');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('text/plain;charset=utf-8');
    expect(JSON.parse(String(init?.body))).toEqual({
      action: 'bootstrap',
      from: '2027-01-01',
      to: '2027-01-31',
    });
  });

  it('오류 봉투는 코드·메시지를 담은 SheetsApiError 로 던진다', async () => {
    mockFetch(() =>
      new Response(
        JSON.stringify({ ok: false, error: { code: 'unauthorized', message: '관리자 인증이 필요합니다.' } }),
        { status: 200 },
      ),
    );
    await expect(sheetsPost('https://x.example/exec', 'students.create', {})).rejects.toMatchObject({
      name: 'SheetsApiError',
      code: 'unauthorized',
      message: '관리자 인증이 필요합니다.',
    });
  });

  it('HTTP 오류 상태면 http_error 코드로 던진다', async () => {
    mockFetch(() => new Response('oops', { status: 500 }));
    await expect(sheetsPost('https://x.example/exec', 'sync', {})).rejects.toMatchObject({
      code: 'http_error',
    });
  });

  it('타임아웃(AbortError)은 timeout 코드로 바꾼다', async () => {
    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    mockFetch(() => Promise.reject(abortErr));
    await expect(sheetsPost('https://x.example/exec', 'sync', {}, { timeoutMs: 5 })).rejects.toMatchObject({
      code: 'timeout',
    });
  });

  it('네트워크 오류는 그대로 전파되어 describeDataError 가 안내 문구로 바꾼다', async () => {
    mockFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(sheetsPost('https://x.example/exec', 'sync', {})).rejects.toThrow('Failed to fetch');
  });
});

describe('응답 봉투 파싱', () => {
  it('ok:true / ok:false 를 그대로 읽는다', () => {
    expect(parseSheetsEnvelope<{ a: number }>('{"ok":true,"data":{"a":1}}')).toEqual({
      ok: true,
      data: { a: 1 },
    });
    expect(parseSheetsEnvelope('{"ok":false,"error":{"code":"bad_request","message":"x"}}')).toEqual({
      ok: false,
      error: { code: 'bad_request', message: 'x' },
    });
  });

  it('JSON 이 아니거나 ok 가 없는 응답은 bad_response', () => {
    expect(() => parseSheetsEnvelope('<html>login</html>')).toThrow(SheetsApiError);
    try {
      parseSheetsEnvelope('<html>login</html>');
    } catch (e) {
      expect((e as SheetsApiError).code).toBe('bad_response');
    }
    expect(() => parseSheetsEnvelope('[]')).toThrow(SheetsApiError);
    expect(() => parseSheetsEnvelope('{"data":1}')).toThrow(SheetsApiError);
  });
});

describe('백엔드 모드 선택 (backend.ts)', () => {
  it('Google Sheets URL 이 있으면 Supabase 보다 우선한다', () => {
    expect(
      resolveBackendMode({
        sheetsUrl: 'https://script.google.com/macros/s/abc/exec',
        supabaseConfigured: true,
      }),
    ).toBe('sheets');
  });

  it('Sheets URL 이 없고 Supabase 가 설정됐으면 supabase, 둘 다 없으면 none', () => {
    expect(resolveBackendMode({ sheetsUrl: '', supabaseConfigured: true })).toBe('supabase');
    expect(resolveBackendMode({ sheetsUrl: '  ', supabaseConfigured: false })).toBe('none');
  });

  it('?api= 는 개발(dev)에서만 허용한다 — 운영 빌드에서 임의 서버로 PIN 이 가지 않게', () => {
    expect(resolveSheetsApiUrl('', { search: '?api=http://127.0.0.1:4174/exec', dev: false })).toBeNull();
    expect(resolveSheetsApiUrl('', { search: '?api=http://127.0.0.1:4174/exec', dev: true })).toBe(
      'http://127.0.0.1:4174/exec',
    );
    // 빌드에 주입된 URL 이 있으면 ?api= 보다 우선
    expect(
      resolveSheetsApiUrl('https://script.google.com/macros/s/baked/exec', {
        search: '?api=http://127.0.0.1:4174/exec',
        dev: true,
      }),
    ).toBe('https://script.google.com/macros/s/baked/exec');
  });

  it('URL 정리 — http(s) 만 허용', () => {
    expect(normalizeSheetsApiUrl(' https://script.google.com/macros/s/abc/exec ')).toBe(
      'https://script.google.com/macros/s/abc/exec',
    );
    expect(normalizeSheetsApiUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSheetsApiUrl('https://exa mple.com')).toBeNull();
    expect(normalizeSheetsApiUrl(undefined)).toBeNull();
  });
});

describe('Drive 사진 URL · data URL 도우미', () => {
  const driveId = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';

  it('Drive 파일 ID → thumbnail URL (sz=w512)', () => {
    expect(isDriveFileId(driveId)).toBe(true);
    expect(driveThumbnailUrl(driveId)).toBe(
      `https://drive.google.com/thumbnail?id=${driveId}&sz=w512`,
    );
    expect(photoUrlForSheets(driveId)).toBe(
      `https://drive.google.com/thumbnail?id=${driveId}&sz=w512`,
    );
  });

  it('data URL · https URL 은 그대로, Storage 경로 같은 값은 null', () => {
    expect(photoUrlForSheets('data:image/webp;base64,AAAA')).toBe('data:image/webp;base64,AAAA');
    expect(photoUrlForSheets('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
    expect(photoUrlForSheets('students/abc.webp')).toBeNull();
    expect(photoUrlForSheets(null)).toBeNull();
    expect(photoUrlForSheets('')).toBeNull();
  });

  it('data URL 접두어를 떼어낸다', () => {
    expect(stripDataUrlPrefix('data:image/webp;base64,SEVMTE8=')).toBe('SEVMTE8=');
    expect(stripDataUrlPrefix('SEVMTE8=')).toBe('SEVMTE8=');
  });
});

describe('관리자 세션(토큰) 보관 — PIN 은 저장하지 않는다', () => {
  const validSession = {
    token: 'a'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };

  it('유효한 토큰만 읽고 만료·손상된 값은 버린다', () => {
    expect(parseAdminSession(JSON.stringify(validSession))).toEqual(validSession);
    expect(
      parseAdminSession(
        JSON.stringify({ token: 'a'.repeat(64), expiresAt: new Date(Date.now() - 1).toISOString() }),
      ),
    ).toBeNull();
    expect(parseAdminSession(JSON.stringify({ token: 'short', expiresAt: validSession.expiresAt }))).toBeNull();
    expect(parseAdminSession('not json')).toBeNull();
    expect(parseAdminSession(null)).toBeNull();
  });

  it('Storage 에는 token/expiresAt 만 저장되고 PIN 관련 필드는 없다', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as unknown as Storage;
    saveAdminSession(validSession, storage);
    const raw = store.get(SHEETS_ADMIN_TOKEN_STORAGE_KEY) ?? '';
    expect(JSON.parse(raw)).toEqual({ token: validSession.token, expiresAt: validSession.expiresAt });
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['expiresAt', 'token']);
    expect(loadAdminSession(storage)).toEqual(validSession);
    clearAdminSession(storage);
    expect(loadAdminSession(storage)).toBeNull();
  });
});
