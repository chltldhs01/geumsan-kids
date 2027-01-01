/**
 * Google Sheets + Apps Script 백엔드 프로토콜 클라이언트
 * ----------------------------------------------------------------------------
 * CORS preflight 를 피하기 위해 항상
 *   POST + Content-Type: text/plain;charset=utf-8 + JSON 문자열 본문
 * 으로 요청합니다. (Apps Script doPost(e) 가 JSON.parse(e.postData.contents) 로 처리)
 * 응답은 항상 { ok: true, data } 또는 { ok: false, error: { code, message } }.
 */
import type { AttendanceRow, ClassRow, StaffRow, StudentRow } from './types';

export const SHEETS_CONTENT_TYPE = 'text/plain;charset=utf-8';
export const SHEETS_POLL_INTERVAL_MS = 15_000;
export const SHEETS_REQUEST_TIMEOUT_MS = 25_000;
export const SHEETS_PHOTO_THUMB_SIZE = 512;
export const SHEETS_ADMIN_TOKEN_STORAGE_KEY = 'geumsan-kids:sheets-admin-session';

const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;

export interface SheetsErrorPayload {
  code: string;
  message: string;
}

export interface SheetsEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: SheetsErrorPayload;
}

export class SheetsApiError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SheetsApiError';
    this.code = code;
  }
}

/** 환경변수/쿼리의 URL 문자열을 정리한다. http(s) 가 아니면 null. */
export function normalizeSheetsApiUrl(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  if (!/^https?:\/\/\S+$/i.test(trimmed)) return null;
  return trimmed;
}

/** CORS preflight 없는 simple POST 요청 만들기 (순수 함수 — 테스트 대상) */
export function buildSheetsRequest(
  url: string,
  action: string,
  payload: Record<string, unknown> = {},
): { url: string; init: RequestInit } {
  return {
    url,
    init: {
      method: 'POST',
      headers: { 'Content-Type': SHEETS_CONTENT_TYPE },
      body: JSON.stringify({ action, ...payload }),
      redirect: 'follow',
    },
  };
}

/** 응답 텍스트를 봉투({ ok, data | error })로 읽는다. 형식이 깨졌으면 SheetsApiError. */
export function parseSheetsEnvelope<T>(text: string): SheetsEnvelope<T> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new SheetsApiError(
      'bad_response',
      '서버 응답을 읽을 수 없습니다. 웹 앱 배포 주소(…/exec)와 액세스 권한(모든 사용자)을 확인해 주세요.',
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SheetsApiError('bad_response', '서버 응답 형식이 올바르지 않습니다.');
  }
  const env = parsed as Partial<SheetsEnvelope<T>>;
  if (typeof env.ok !== 'boolean') {
    throw new SheetsApiError('bad_response', '서버 응답 형식이 올바르지 않습니다.');
  }
  return env as SheetsEnvelope<T>;
}

/** Apps Script 웹 앱에 action 요청을 보내고 data 를 돌려준다. 실패 시 SheetsApiError. */
export async function sheetsPost<T>(
  url: string,
  action: string,
  payload: Record<string, unknown> = {},
  options: { timeoutMs?: number } = {},
): Promise<T> {
  const req = buildSheetsRequest(url, action, payload);
  const timeoutMs = options.timeoutMs ?? SHEETS_REQUEST_TIMEOUT_MS;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  let response: Response;
  try {
    response = await fetch(req.url, {
      ...req.init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new SheetsApiError('timeout', '서버 응답이 늦어지고 있습니다. 잠시 후 다시 시도해 주세요.');
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }

  const text = await response.text();
  if (!response.ok) {
    throw new SheetsApiError(
      'http_error',
      `Google Sheets 서버에 연결하지 못했습니다. (${response.status}) 잠시 후 다시 시도해 주세요.`,
    );
  }
  const env = parseSheetsEnvelope<T>(text);
  if (!env.ok) {
    throw new SheetsApiError(
      env.error?.code ?? 'server_error',
      env.error?.message ?? '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    );
  }
  return (env.data ?? {}) as T;
}

// ---------------------------------------------------------------------------
// 응답 타입 (Code.gs 와 1:1)
// ---------------------------------------------------------------------------

export interface SheetsSnapshotResponse {
  unchanged?: boolean;
  version: string;
  serverTime?: string;
  pinConfigured?: boolean;
  classes?: ClassRow[];
  staff?: StaffRow[];
  students?: StudentRow[];
  attendance?: AttendanceRow[];
}

export interface SheetsAttendanceSetResponse {
  row: AttendanceRow | null;
  removed: boolean;
  version: string;
}

export interface SheetsRowResponse<T> {
  row: T;
  version: string;
}

export interface SheetsDeleteResponse {
  deleted: boolean;
  version: string;
}

export interface SheetsAdminSessionResponse {
  token: string;
  expiresAt: string;
  ttlSeconds?: number;
}

export interface SheetsPhotoUploadResponse {
  fileId: string;
  url?: string;
  contentType?: string;
  size?: number;
}

// ---------------------------------------------------------------------------
// 사진 — Drive 파일 ID ↔ 앱에서 표시할 URL
// ---------------------------------------------------------------------------

export function isDriveFileId(value: string | null | undefined): value is string {
  return typeof value === 'string' && DRIVE_FILE_ID_RE.test(value);
}

/** Drive 썸네일 URL (sz=w512) — 앱 <img> 에서 바로 표시 */
export function driveThumbnailUrl(fileId: string, size: number = SHEETS_PHOTO_THUMB_SIZE): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${size}`;
}

/**
 * photo_path → 표시 URL.
 * - Drive 파일 ID → drive.google.com/thumbnail
 * - 이미 http(s)/data URL 이면 그대로
 * - 그 밖의 값(예: Supabase Storage 경로)은 null
 */
export function photoUrlForSheets(path: string | null | undefined): string | null {
  if (!path) return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (isDriveFileId(trimmed)) return driveThumbnailUrl(trimmed);
  return null;
}

export function stripDataUrlPrefix(value: string): string {
  const trimmed = value.trim();
  const comma = trimmed.indexOf(',');
  if (trimmed.startsWith('data:') && comma !== -1) return trimmed.slice(comma + 1);
  return trimmed;
}

/** Blob → base64 (data URL 접두어 없이) */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(stripDataUrlPrefix(result));
    };
    reader.onerror = () => reject(new Error('사진을 읽지 못했어요. 다른 사진을 선택해 주세요.'));
    reader.readAsDataURL(blob);
  });
}

// ---------------------------------------------------------------------------
// 관리자 세션(토큰) 보관 — PIN 은 절대 저장하지 않는다. 6시간 만료 토큰만.
// ---------------------------------------------------------------------------

export interface StoredAdminSession {
  token: string;
  expiresAt: string;
}

export function parseAdminSession(raw: string | null, now: number = Date.now()): StoredAdminSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAdminSession>;
    if (typeof parsed.token !== 'string' || parsed.token.length < 32) return null;
    if (typeof parsed.expiresAt !== 'string') return null;
    const expires = Date.parse(parsed.expiresAt);
    if (!Number.isFinite(expires) || expires <= now) return null;
    return { token: parsed.token, expiresAt: parsed.expiresAt };
  } catch {
    return null;
  }
}

function safeLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadAdminSession(storage: Storage | null = safeLocalStorage()): StoredAdminSession | null {
  if (!storage) return null;
  try {
    return parseAdminSession(storage.getItem(SHEETS_ADMIN_TOKEN_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveAdminSession(session: StoredAdminSession, storage: Storage | null = safeLocalStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(SHEETS_ADMIN_TOKEN_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // 저장 실패(사생활 보호 모드 등)해도 현재 탭 메모리 상태로는 동작한다.
  }
}

export function clearAdminSession(storage: Storage | null = safeLocalStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(SHEETS_ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function isSheetsApiError(error: unknown): error is SheetsApiError {
  return error instanceof SheetsApiError;
}
