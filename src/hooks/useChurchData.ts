import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimePostgresChangesPayload, Session } from '@supabase/supabase-js';
import { backendMode, sheetsApiUrl, type BackendMode } from '../lib/backend';
import { describeDataError } from '../lib/errors';
import { AVATAR_MAX_SIZE, AVATAR_QUALITY, prepareAvatar } from '../lib/image';
import { setPhotoFallbackHandler } from '../lib/photoFallback';
import { createSignedUrlMap, removeAvatars, SIGNED_URL_TTL_SECONDS, uploadAvatar, type AvatarFolder } from '../lib/photo';
import {
  SHEETS_POLL_INTERVAL_MS,
  SheetsApiError,
  blobToBase64,
  clearAdminSession,
  isDriveFileId,
  loadAdminSession,
  photoUrlForSheets,
  saveAdminSession,
  sheetsPost,
  type SheetsAdminSessionResponse,
  type SheetsAttendanceSetResponse,
  type SheetsDeleteResponse,
  type SheetsPhotoUploadResponse,
  type SheetsRowResponse,
  type SheetsSnapshotResponse,
  type StoredAdminSession,
} from '../lib/sheetsBackend';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AttendanceRow, AttendanceStatus, ClassRow, StaffRole, StaffRow, StudentRow } from '../lib/types';

export type ConnectionStatus = 'disabled' | 'connecting' | 'connected' | 'error';

export interface StudentPayload {
  name: string;
  class_id: string;
  memo: string | null;
  photo_path: string | null;
}

export interface StudentUpdatePayload {
  name?: string;
  class_id?: string;
  memo?: string | null;
  photo_path?: string | null;
  is_active?: boolean;
}

export interface StaffPayload {
  name: string;
  role: StaffRole;
  class_id: string | null;
  photo_path: string | null;
  phone_note: string | null;
}

export interface StaffUpdatePayload {
  name?: string;
  role?: StaffRole;
  class_id?: string | null;
  photo_path?: string | null;
  phone_note?: string | null;
  is_active?: boolean;
}

function inWindow(date: string, win: { from: string; to: string }): boolean {
  return date >= win.from && date <= win.to;
}

function applyRowChange<T extends { id: string }>(
  prev: T[],
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>,
): T[] {
  if (payload.eventType === 'DELETE') {
    const oldId = (payload.old as Partial<T> | null)?.id;
    return oldId ? prev.filter((row) => row.id !== oldId) : prev;
  }
  const next = payload.new as unknown as T | null;
  if (!next || !next.id) return prev;
  const exists = prev.some((row) => row.id === next.id);
  if (exists) return prev.map((row) => (row.id === next.id ? { ...row, ...next } : row));
  return [...prev, next];
}

function applyAttendanceChange(
  prev: AttendanceRow[],
  payload: RealtimePostgresChangesPayload<Record<string, unknown>>,
  win: { from: string; to: string },
): AttendanceRow[] {
  if (payload.eventType === 'DELETE') {
    const old = payload.old as Partial<AttendanceRow> | null;
    if (!old) return prev;
    return prev.filter((row) => {
      if (old.id && row.id === old.id) return false;
      if (old.attendance_date && old.student_id && row.attendance_date === old.attendance_date && row.student_id === old.student_id) {
        return false;
      }
      return true;
    });
  }
  const next = payload.new as unknown as AttendanceRow | null;
  if (!next || !next.id) return prev;
  const withoutSame = prev.filter(
    (row) =>
      row.id !== next.id &&
      !(row.attendance_date === next.attendance_date && row.student_id === next.student_id),
  );
  if (!inWindow(next.attendance_date, win)) return withoutSame;
  return [...withoutSame, next];
}

export interface ChurchData {
  mode: BackendMode;
  classes: ClassRow[];
  staff: StaffRow[];
  students: StudentRow[];
  attendance: AttendanceRow[];
  loading: boolean;
  baseLoaded: boolean;
  error: string | null;
  connection: ConnectionStatus;
  photoUrls: Record<string, string>;
  lastSyncedAt: number | null;
  refreshing: boolean;
  reload: () => void;
  setAttendanceStatus: (date: string, studentId: string, status: AttendanceStatus | null) => Promise<void>;
  createStudent: (payload: StudentPayload) => Promise<StudentRow>;
  updateStudent: (id: string, patch: StudentUpdatePayload) => Promise<StudentRow>;
  deleteStudent: (student: StudentRow) => Promise<void>;
  createStaff: (payload: StaffPayload) => Promise<StaffRow>;
  updateStaff: (id: string, patch: StaffUpdatePayload) => Promise<StaffRow>;
  deleteStaff: (staff: StaffRow) => Promise<void>;
  uploadPhoto: (folder: AvatarFolder, file: File) => Promise<string>;
  removePhotos: (paths: (string | null | undefined)[]) => Promise<void>;
  /** Google Sheets 모드 관리자 인증 (다른 모드에서는 미사용) */
  adminUnlocked: boolean;
  adminPinConfigured: boolean | null;
  adminLogin: (pin: string) => Promise<void>;
  adminSetPin: (newPin: string, currentPin?: string) => Promise<void>;
  adminLogout: () => void;
}

export function useChurchData(session: Session | null, windowFrom: string, windowTo: string): ChurchData {
  const mode = backendMode;
  const isSheets = mode === 'sheets';
  const isSupabase = mode === 'supabase';
  const apiUrl = sheetsApiUrl;
  const userId = isSupabase ? session?.user?.id ?? null : null;

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [baseLoaded, setBaseLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>(
    mode === 'none' ? 'disabled' : 'connecting',
  );
  const [supabasePhotoUrls, setSupabasePhotoUrls] = useState<Record<string, string>>({});
  const [reloadTick, setReloadTick] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Google Sheets 관리자 세션(토큰만 보관, PIN 은 저장하지 않음)
  const [adminSession, setAdminSession] = useState<StoredAdminSession | null>(() =>
    isSheets ? loadAdminSession() : null,
  );
  const [adminPinConfigured, setAdminPinConfigured] = useState<boolean | null>(null);
  const adminTokenRef = useRef<string | null>(adminSession?.token ?? null);
  const [photoFallbacks, setPhotoFallbacks] = useState<Record<string, string>>({});

  useEffect(() => {
    adminTokenRef.current = adminSession?.token ?? null;
  }, [adminSession]);

  const attendanceRef = useRef<AttendanceRow[]>(attendance);
  useEffect(() => {
    attendanceRef.current = attendance;
  }, [attendance]);

  const windowRef = useRef({ from: windowFrom, to: windowTo });
  useEffect(() => {
    windowRef.current = { from: windowFrom, to: windowTo };
  }, [windowFrom, windowTo]);

  const studentsRef = useRef(students);
  useEffect(() => {
    studentsRef.current = students;
  }, [students]);
  const staffRef = useRef(staff);
  useEffect(() => {
    staffRef.current = staff;
  }, [staff]);

  // ==========================================================================
  // Google Sheets 모드 — bootstrap / 15초 폴링 / 즉시 반영
  // ==========================================================================

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const baseLoadedRef = useRef(false);
  const versionRef = useRef<string | null>(null);
  const lastWindowKeyRef = useRef<string | null>(null);
  const syncBusyRef = useRef(false);
  const pendingResyncRef = useRef(false);
  const writeCounterRef = useRef(0);

  type SyncReason = 'window' | 'manual' | 'poll';

  const performSync = useCallback(
    async (reason: SyncReason) => {
      if (!isSheets || !apiUrl) return;
      if (syncBusyRef.current) {
        // 진행 중이면 이번 요청은 합치고, 끝난 뒤 전체 스냅샷 한 번만 더 받는다.
        pendingResyncRef.current = true;
        return;
      }
      syncBusyRef.current = true;
      const { from, to } = windowRef.current;
      const key = `${from}|${to}`;
      const initial = !baseLoadedRef.current;
      const isPoll = reason === 'poll';
      const canDelta = isPoll && Boolean(versionRef.current) && lastWindowKeyRef.current === key;
      const writeSeqAtStart = writeCounterRef.current;

      if (initial) setLoading(true);
      setRefreshing(true);
      if (!isPoll) setConnection((prev) => (prev === 'connected' ? prev : 'connecting'));

      let shouldResync = false;
      try {
        const payload: Record<string, unknown> = { from, to };
        if (canDelta && versionRef.current) payload.sinceVersion = versionRef.current;
        const snap = await sheetsPost<SheetsSnapshotResponse>(apiUrl, isPoll ? 'sync' : 'bootstrap', payload);
        if (!mountedRef.current) return;

        // 요청 도중 날짜 범위가 바뀌었으면 이 응답은 버리고 다시 받는다.
        if (windowRef.current.from !== from || windowRef.current.to !== to) {
          shouldResync = true;
          return;
        }
        // 요청 도중 저장(쓰기)이 일어났다면 오래된 스냅샷으로 덮지 않고 다시 받는다.
        if (writeCounterRef.current !== writeSeqAtStart) {
          shouldResync = true;
          return;
        }

        if (typeof snap.pinConfigured === 'boolean') setAdminPinConfigured(snap.pinConfigured);
        if (!snap.unchanged) {
          if (snap.classes) setClasses(snap.classes);
          if (snap.staff) setStaff(snap.staff);
          if (snap.students) setStudents(snap.students);
          if (snap.attendance) setAttendance(snap.attendance);
          if (snap.version) versionRef.current = snap.version;
          lastWindowKeyRef.current = key;
          setLastSyncedAt(Date.now());
        } else if (snap.version) {
          versionRef.current = snap.version;
          setLastSyncedAt(Date.now());
        }
        setConnection('connected');
        setError(null);
        if (!baseLoadedRef.current) {
          baseLoadedRef.current = true;
          setBaseLoaded(true);
        }
      } catch (e) {
        if (!mountedRef.current) return;
        setConnection('error');
        if (!baseLoadedRef.current) {
          setError(describeDataError(e));
          baseLoadedRef.current = true;
          setBaseLoaded(true);
        } else if (!isPoll) {
          setError(describeDataError(e));
        }
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
        syncBusyRef.current = false;
        if (pendingResyncRef.current) {
          pendingResyncRef.current = false;
          shouldResync = true;
        }
        if (shouldResync && mountedRef.current) {
          window.setTimeout(() => {
            if (mountedRef.current) void performSync('manual');
          }, 0);
        }
      }
    },
    [isSheets, apiUrl],
  );

  // 최초 로드 + 선택 날짜/통계 월 범위 변경 시 전체 동기화
  useEffect(() => {
    if (!isSheets) return;
    void performSync('window');
  }, [isSheets, windowFrom, windowTo, performSync]);

  // 상단 새로고침 버튼 / 오류 화면의 "다시 시도"
  useEffect(() => {
    if (!isSheets || reloadTick === 0) return;
    void performSync('manual');
  }, [isSheets, reloadTick, performSync]);

  // 15초 가벼운 폴링 (화면이 보일 때만) + 다시 화면으로 돌아왔을 때 즉시 확인
  useEffect(() => {
    if (!isSheets) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void performSync('poll');
    }, SHEETS_POLL_INTERVAL_MS);
    const onWake = () => {
      if (document.visibilityState === 'hidden') return;
      void performSync('poll');
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [isSheets, performSync]);

  // 사진 표시 URL — Drive 썸네일 + 실패 시 photo.get(base64) 폴백
  const loadSheetsPhotoFallback = useCallback(
    async (failedUrl: string) => {
      if (!isSheets || !apiUrl) return;
      const allRows: (StudentRow | StaffRow)[] = [...studentsRef.current, ...staffRef.current];
      const match = allRows.find((row) => row.photo_path && photoUrlForSheets(row.photo_path) === failedUrl);
      const path = match?.photo_path ?? null;
      if (!path || !isDriveFileId(path)) return;
      try {
        const res = await sheetsPost<{ id: string; dataUrl: string }>(apiUrl, 'photo.get', { id: path });
        if (typeof res?.dataUrl === 'string' && res.dataUrl.startsWith('data:image/')) {
          setPhotoFallbacks((prev) => ({ ...prev, [path]: res.dataUrl }));
        }
      } catch {
        // 폴백도 실패하면 이름 첫 글자 아바타로 표시된다.
      }
    },
    [isSheets, apiUrl],
  );

  useEffect(() => {
    if (!isSheets) return;
    setPhotoFallbackHandler((url) => {
      void loadSheetsPhotoFallback(url);
    });
    return () => setPhotoFallbackHandler(null);
  }, [isSheets, loadSheetsPhotoFallback]);

  const sheetsPhotoUrls = useMemo(() => {
    if (!isSheets) return {};
    const map: Record<string, string> = {};
    const add = (path: string | null) => {
      if (!path || map[path]) return;
      const url = photoFallbacks[path] ?? photoUrlForSheets(path);
      if (url) map[path] = url;
    };
    for (const s of students) add(s.photo_path);
    for (const m of staff) add(m.photo_path);
    return map;
  }, [isSheets, students, staff, photoFallbacks]);

  // 저장된 관리자 토큰이 아직 유효한지 확인
  useEffect(() => {
    if (!isSheets || !apiUrl || !adminSession) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await sheetsPost<{ valid: boolean; pinConfigured: boolean }>(apiUrl, 'auth.check', {
          token: adminSession.token,
        });
        if (cancelled) return;
        if (typeof res.pinConfigured === 'boolean') setAdminPinConfigured(res.pinConfigured);
        if (!res.valid && adminTokenRef.current === adminSession.token) {
          clearAdminSession();
          adminTokenRef.current = null;
          setAdminSession(null);
        }
      } catch {
        // 네트워크 오류일 때는 토큰을 지우지 않고 만료 시각까지 유지한다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSheets, apiUrl, adminSession]);

  // 토큰 만료 시각(6시간)이 지나면 자동 잠금
  useEffect(() => {
    if (!isSheets || !adminSession) return;
    const ms = Date.parse(adminSession.expiresAt) - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) {
      clearAdminSession();
      adminTokenRef.current = null;
      setAdminSession(null);
      return;
    }
    const timer = window.setTimeout(() => {
      clearAdminSession();
      adminTokenRef.current = null;
      setAdminSession(null);
    }, Math.min(ms, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [isSheets, adminSession]);

  const persistAdminSession = useCallback((next: { token: string; expiresAt: string }) => {
    const stored: StoredAdminSession = { token: next.token, expiresAt: next.expiresAt };
    saveAdminSession(stored);
    adminTokenRef.current = stored.token;
    setAdminSession(stored);
  }, []);

  const adminLogin = useCallback(
    async (pin: string) => {
      if (!isSheets || !apiUrl) throw new Error('Google Sheets 모드에서만 사용할 수 있습니다.');
      const res = await sheetsPost<SheetsAdminSessionResponse>(apiUrl, 'auth.login', { pin });
      persistAdminSession(res);
    },
    [isSheets, apiUrl, persistAdminSession],
  );

  const adminSetPin = useCallback(
    async (newPin: string, currentPin?: string) => {
      if (!isSheets || !apiUrl) throw new Error('Google Sheets 모드에서만 사용할 수 있습니다.');
      const res = await sheetsPost<SheetsAdminSessionResponse>(apiUrl, 'auth.setPin', {
        newPin,
        currentPin: currentPin ?? '',
      });
      persistAdminSession(res);
      setAdminPinConfigured(true);
    },
    [isSheets, apiUrl, persistAdminSession],
  );

  const adminLogout = useCallback(() => {
    const token = adminTokenRef.current;
    if (isSheets && apiUrl && token) {
      void sheetsPost(apiUrl, 'auth.logout', { token }).catch(() => undefined);
    }
    clearAdminSession();
    adminTokenRef.current = null;
    setAdminSession(null);
  }, [isSheets, apiUrl]);

  /** 관리자 토큰이 필요한 Sheets 쓰기 요청 공통 처리 */
  const callAdmin = useCallback(
    async <T,>(action: string, payload: Record<string, unknown>): Promise<T> => {
      if (!apiUrl) throw new Error('Google Sheets 서버 주소가 설정되지 않았습니다.');
      const token = adminTokenRef.current;
      if (!token) {
        throw new SheetsApiError('unauthorized', '관리자 인증이 필요합니다. 관리자 탭에서 PIN 을 다시 입력해 주세요.');
      }
      writeCounterRef.current += 1;
      try {
        return await sheetsPost<T>(apiUrl, action, { ...payload, token });
      } catch (e) {
        if (e instanceof SheetsApiError && e.code === 'unauthorized') {
          clearAdminSession();
          adminTokenRef.current = null;
          setAdminSession(null);
        }
        throw e;
      } finally {
        writeCounterRef.current += 1;
      }
    },
    [apiUrl],
  );

  // ==========================================================================
  // Supabase 모드 — 기존 실시간 구독 로직 그대로 유지
  // ==========================================================================

  const reload = useCallback(() => setReloadTick((t) => t + 1), []);

  // 기본 명단(반·스텝·학생) 불러오기 (Supabase)
  useEffect(() => {
    if (!isSupabase) return;
    const client = supabase;
    if (!client || !userId) {
      if (!isSupabaseConfigured) {
        setClasses([]);
        setStaff([]);
        setStudents([]);
        setAttendance([]);
        setSupabasePhotoUrls({});
        setBaseLoaded(false);
        setLoading(false);
        setError(null);
        setConnection('disabled');
      } else {
        setClasses([]);
        setStaff([]);
        setStudents([]);
        setAttendance([]);
        setSupabasePhotoUrls({});
        setBaseLoaded(false);
        setLoading(false);
        setError(null);
        setConnection('connecting');
      }
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setBaseLoaded(false);
    (async () => {
      try {
        const [classesRes, staffRes, studentsRes] = await Promise.all([
          client.from('classes').select('*').order('sort_order', { ascending: true }),
          client.from('staff').select('*').order('created_at', { ascending: true }),
          client.from('students').select('*').order('created_at', { ascending: true }),
        ]);
        if (classesRes.error) throw classesRes.error;
        if (staffRes.error) throw staffRes.error;
        if (studentsRes.error) throw studentsRes.error;
        if (cancelled) return;
        setClasses((classesRes.data ?? []) as ClassRow[]);
        setStaff((staffRes.data ?? []) as StaffRow[]);
        setStudents((studentsRes.data ?? []) as StudentRow[]);
      } catch (e) {
        if (!cancelled) setError(describeDataError(e));
      } finally {
        if (!cancelled) {
          setLoading(false);
          setBaseLoaded(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSupabase, userId, reloadTick]);

  // 선택 날짜 + 통계 월 범위의 출석 행 불러오기 (Supabase)
  useEffect(() => {
    if (!isSupabase) return;
    const client = supabase;
    if (!client || !userId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error: attError } = await client
          .from('attendance')
          .select('*')
          .gte('attendance_date', windowFrom)
          .lte('attendance_date', windowTo)
          .order('attendance_date', { ascending: true });
        if (attError) throw attError;
        if (cancelled) return;
        setAttendance((data ?? []) as AttendanceRow[]);
      } catch (e) {
        if (!cancelled) setError(describeDataError(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSupabase, userId, windowFrom, windowTo, reloadTick]);

  // 실시간 구독 (attendance · students · staff) (Supabase)
  useEffect(() => {
    if (!isSupabase) return;
    const client = supabase;
    if (!client || !userId) return;
    setConnection('connecting');
    const channel = client
      .channel(`geumsan-kids-${userId.slice(0, 8)}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance' },
        (payload) => {
          setAttendance((prev) => applyAttendanceChange(prev, payload, windowRef.current));
        },
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, (payload) => {
        setStudents((prev) => applyRowChange<StudentRow>(prev, payload));
        if (payload.eventType === 'DELETE') {
          const oldId = (payload.old as Partial<StudentRow> | null)?.id;
          if (oldId) setAttendance((prev) => prev.filter((r) => r.student_id !== oldId));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'staff' }, (payload) => {
        setStaff((prev) => applyRowChange<StaffRow>(prev, payload));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setConnection('connected');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnection('error');
      });
    return () => {
      client.removeChannel(channel);
    };
  }, [isSupabase, userId]);

  // 비공개 버킷 사진 → 서명 URL (1시간 유효, 45분마다 갱신) (Supabase)
  useEffect(() => {
    if (!isSupabase) return;
    const client = supabase;
    if (!client || !userId) {
      setSupabasePhotoUrls({});
      return;
    }
    const paths = Array.from(
      new Set(
        [...students.map((s) => s.photo_path), ...staff.map((s) => s.photo_path)].filter(
          (p): p is string => Boolean(p),
        ),
      ),
    );
    if (paths.length === 0) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const map = await createSignedUrlMap(client, paths, SIGNED_URL_TTL_SECONDS);
        if (!cancelled) setSupabasePhotoUrls((prev) => ({ ...prev, ...map }));
      } catch {
        // 서명 URL 실패 시 이니셜 아바타로 표시된다.
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 45 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isSupabase, userId, students, staff]);

  // ==========================================================================
  // 출석 상태 저장 (낙관적 반영 → 실패 시 롤백)
  // ==========================================================================

  const setAttendanceStatus = useCallback(
    async (date: string, studentId: string, nextStatus: AttendanceStatus | null) => {
      if (isSheets) {
        if (!apiUrl) throw new Error('Google Sheets 서버 주소가 설정되지 않았습니다.');
        const prev = attendanceRef.current;
        const existing = prev.find((r) => r.attendance_date === date && r.student_id === studentId);
        const nowIso = new Date().toISOString();
        writeCounterRef.current += 1;
        if (nextStatus === null) {
          setAttendance((rows) => rows.filter((r) => !(r.attendance_date === date && r.student_id === studentId)));
        } else {
          const optimistic: AttendanceRow = existing
            ? { ...existing, status: nextStatus, updated_at: nowIso }
            : {
                id: `optimistic-${date}-${studentId}`,
                attendance_date: date,
                student_id: studentId,
                status: nextStatus,
                note: null,
                checked_by: null,
                updated_at: nowIso,
              };
          setAttendance((rows) => [
            ...rows.filter((r) => !(r.attendance_date === date && r.student_id === studentId)),
            optimistic,
          ]);
        }
        try {
          const res = await sheetsPost<SheetsAttendanceSetResponse>(apiUrl, 'attendance.set', {
            date,
            studentId,
            status: nextStatus,
            checkedBy: null,
          });
          if (res.version) versionRef.current = res.version;
          if (res.row) {
            const saved = res.row;
            setAttendance((rows) => [
              ...rows.filter(
                (r) => r.id !== saved.id && !(r.attendance_date === date && r.student_id === studentId),
              ),
              saved,
            ]);
          } else {
            setAttendance((rows) => rows.filter((r) => !(r.attendance_date === date && r.student_id === studentId)));
          }
          setLastSyncedAt(Date.now());
          setConnection('connected');
          setError(null);
        } catch (e) {
          setAttendance(prev);
          throw e;
        } finally {
          writeCounterRef.current += 1;
        }
        // 다른 선생님의 변경이 섞여 있을 수 있으니 저장 직후 가볍게 한 번 더 맞춘다.
        void performSync('poll');
        return;
      }

      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const currentUserId = session?.user?.id ?? null;
      const prev = attendanceRef.current;
      const existing = prev.find((r) => r.attendance_date === date && r.student_id === studentId);
      const nowIso = new Date().toISOString();

      if (nextStatus === null) {
        setAttendance((rows) => rows.filter((r) => !(r.attendance_date === date && r.student_id === studentId)));
        const { error: delError } = await client
          .from('attendance')
          .delete()
          .eq('attendance_date', date)
          .eq('student_id', studentId);
        if (delError) {
          setAttendance(prev);
          throw delError;
        }
        return;
      }

      const optimistic: AttendanceRow = existing
        ? { ...existing, status: nextStatus, checked_by: currentUserId, updated_at: nowIso }
        : {
            id: `optimistic-${date}-${studentId}`,
            attendance_date: date,
            student_id: studentId,
            status: nextStatus,
            note: null,
            checked_by: currentUserId,
            updated_at: nowIso,
          };
      setAttendance((rows) => [
        ...rows.filter((r) => !(r.attendance_date === date && r.student_id === studentId)),
        optimistic,
      ]);

      const { data, error: upError } = await client
        .from('attendance')
        .upsert(
          { attendance_date: date, student_id: studentId, status: nextStatus, checked_by: currentUserId },
          { onConflict: 'attendance_date,student_id' },
        )
        .select('*')
        .single();
      if (upError) {
        setAttendance(prev);
        throw upError;
      }
      if (data) {
        const saved = data as AttendanceRow;
        setAttendance((rows) => [
          ...rows.filter((r) => r.id !== saved.id && !(r.attendance_date === date && r.student_id === studentId)),
          saved,
        ]);
      }
    },
    [isSheets, apiUrl, performSync, session?.user?.id],
  );

  // ==========================================================================
  // 학생 CRUD (관리자 전용)
  // ==========================================================================

  const createStudent = useCallback(
    async (payload: StudentPayload): Promise<StudentRow> => {
      if (isSheets) {
        const res = await callAdmin<SheetsRowResponse<StudentRow>>('students.create', { payload });
        if (res.version) versionRef.current = res.version;
        const row = res.row;
        setStudents((prev) => (prev.some((s) => s.id === row.id) ? prev : [...prev, row]));
        setLastSyncedAt(Date.now());
        void performSync('poll');
        return row;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const { data, error: e } = await client.from('students').insert(payload).select('*').single();
      if (e) throw e;
      const row = data as StudentRow;
      setStudents((prev) => (prev.some((s) => s.id === row.id) ? prev : [...prev, row]));
      return row;
    },
    [isSheets, callAdmin, performSync],
  );

  const updateStudent = useCallback(
    async (id: string, patch: StudentUpdatePayload): Promise<StudentRow> => {
      if (isSheets) {
        const res = await callAdmin<SheetsRowResponse<StudentRow>>('students.update', { id, patch });
        if (res.version) versionRef.current = res.version;
        const row = res.row;
        setStudents((prev) => prev.map((s) => (s.id === row.id ? row : s)));
        setLastSyncedAt(Date.now());
        void performSync('poll');
        return row;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const { data, error: e } = await client.from('students').update(patch).eq('id', id).select('*').single();
      if (e) throw e;
      const row = data as StudentRow;
      setStudents((prev) => prev.map((s) => (s.id === row.id ? row : s)));
      return row;
    },
    [isSheets, callAdmin, performSync],
  );

  const deleteStudent = useCallback(
    async (student: StudentRow): Promise<void> => {
      if (isSheets) {
        const res = await callAdmin<SheetsDeleteResponse>('students.delete', { id: student.id });
        if (res.version) versionRef.current = res.version;
        setStudents((prev) => prev.filter((s) => s.id !== student.id));
        setAttendance((prev) => prev.filter((r) => r.student_id !== student.id));
        setLastSyncedAt(Date.now());
        void performSync('poll');
        return;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const { error: e } = await client.from('students').delete().eq('id', student.id);
      if (e) throw e;
      setStudents((prev) => prev.filter((s) => s.id !== student.id));
      setAttendance((prev) => prev.filter((r) => r.student_id !== student.id));
      await removeAvatars(client, [student.photo_path]);
    },
    [isSheets, callAdmin, performSync],
  );

  // ==========================================================================
  // 교사·스텝 CRUD (관리자 전용)
  // ==========================================================================

  const createStaff = useCallback(
    async (payload: StaffPayload): Promise<StaffRow> => {
      const normalized = { ...payload, class_id: payload.role === 'teacher' ? payload.class_id : null };
      if (isSheets) {
        const res = await callAdmin<SheetsRowResponse<StaffRow>>('staff.create', { payload: normalized });
        if (res.version) versionRef.current = res.version;
        const row = res.row;
        setStaff((prev) => (prev.some((s) => s.id === row.id) ? prev : [...prev, row]));
        setLastSyncedAt(Date.now());
        void performSync('poll');
        return row;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const { data, error: e } = await client.from('staff').insert(normalized).select('*').single();
      if (e) throw e;
      const row = data as StaffRow;
      setStaff((prev) => (prev.some((s) => s.id === row.id) ? prev : [...prev, row]));
      return row;
    },
    [isSheets, callAdmin, performSync],
  );

  const updateStaff = useCallback(
    async (id: string, patch: StaffUpdatePayload): Promise<StaffRow> => {
      const next: StaffUpdatePayload = { ...patch };
      if (patch.role !== undefined && patch.role !== 'teacher' && patch.class_id === undefined) {
        next.class_id = null;
      }
      if (next.role !== undefined && next.role !== 'teacher') {
        next.class_id = null;
      }
      if (isSheets) {
        const res = await callAdmin<SheetsRowResponse<StaffRow>>('staff.update', { id, patch: next });
        if (res.version) versionRef.current = res.version;
        const row = res.row;
        setStaff((prev) => prev.map((s) => (s.id === row.id ? row : s)));
        setLastSyncedAt(Date.now());
        void performSync('poll');
        return row;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const { data, error: e } = await client.from('staff').update(next).eq('id', id).select('*').single();
      if (e) throw e;
      const row = data as StaffRow;
      setStaff((prev) => prev.map((s) => (s.id === row.id ? row : s)));
      return row;
    },
    [isSheets, callAdmin, performSync],
  );

  const deleteStaff = useCallback(
    async (member: StaffRow): Promise<void> => {
      if (isSheets) {
        const res = await callAdmin<SheetsDeleteResponse>('staff.delete', { id: member.id });
        if (res.version) versionRef.current = res.version;
        setStaff((prev) => prev.filter((s) => s.id !== member.id));
        setLastSyncedAt(Date.now());
        void performSync('poll');
        return;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      const { error: e } = await client.from('staff').delete().eq('id', member.id);
      if (e) throw e;
      setStaff((prev) => prev.filter((s) => s.id !== member.id));
      await removeAvatars(client, [member.photo_path]);
    },
    [isSheets, callAdmin, performSync],
  );

  // ==========================================================================
  // 사진 업로드/삭제 (모드별 어댑터)
  // ==========================================================================

  const uploadPhoto = useCallback(
    async (folder: AvatarFolder, file: File): Promise<string> => {
      if (isSheets) {
        // 기존 512px 정사각형 WebP/JPEG 자동 압축 로직 그대로 사용
        const prepared = await prepareAvatar(file, AVATAR_MAX_SIZE, AVATAR_QUALITY);
        const dataBase64 = await blobToBase64(prepared.blob);
        const res = await callAdmin<SheetsPhotoUploadResponse>('photo.upload', {
          folder,
          dataBase64,
          contentType: prepared.contentType,
          filename: `${folder}-${Date.now()}.${prepared.extension}`,
        });
        return res.fileId;
      }
      const client = supabase;
      if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
      return uploadAvatar(client, folder, file);
    },
    [isSheets, callAdmin],
  );

  const removePhotos = useCallback(
    async (paths: (string | null | undefined)[]): Promise<void> => {
      if (isSheets) {
        for (const path of paths) {
          if (!path || !isDriveFileId(path)) continue;
          try {
            await callAdmin<{ deleted: boolean }>('photo.delete', { fileId: path });
          } catch {
            // 사진 정리는 최선 노력 — 실패해도 명단 저장은 유지된다.
          }
        }
        return;
      }
      const client = supabase;
      if (!client) return;
      await removeAvatars(client, paths);
    },
    [isSheets, callAdmin],
  );

  const photoUrls = isSheets ? sheetsPhotoUrls : supabasePhotoUrls;

  return {
    mode,
    classes,
    staff,
    students,
    attendance,
    loading,
    baseLoaded,
    error,
    connection,
    photoUrls,
    lastSyncedAt,
    refreshing,
    reload,
    setAttendanceStatus,
    createStudent,
    updateStudent,
    deleteStudent,
    createStaff,
    updateStaff,
    deleteStaff,
    uploadPhoto,
    removePhotos,
    adminUnlocked: Boolean(adminSession),
    adminPinConfigured,
    adminLogin,
    adminSetPin,
    adminLogout,
  };
}
