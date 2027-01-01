import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimePostgresChangesPayload, Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { describeDataError } from '../lib/errors';
import { createSignedUrlMap, removeAvatars, SIGNED_URL_TTL_SECONDS } from '../lib/photo';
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
  classes: ClassRow[];
  staff: StaffRow[];
  students: StudentRow[];
  attendance: AttendanceRow[];
  loading: boolean;
  baseLoaded: boolean;
  error: string | null;
  connection: ConnectionStatus;
  photoUrls: Record<string, string>;
  reload: () => void;
  setAttendanceStatus: (date: string, studentId: string, status: AttendanceStatus | null) => Promise<void>;
  createStudent: (payload: StudentPayload) => Promise<StudentRow>;
  updateStudent: (id: string, patch: StudentUpdatePayload) => Promise<StudentRow>;
  deleteStudent: (student: StudentRow) => Promise<void>;
  createStaff: (payload: StaffPayload) => Promise<StaffRow>;
  updateStaff: (id: string, patch: StaffUpdatePayload) => Promise<StaffRow>;
  deleteStaff: (staff: StaffRow) => Promise<void>;
}

export function useChurchData(session: Session | null, windowFrom: string, windowTo: string): ChurchData {
  const userId = session?.user?.id ?? null;

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [baseLoaded, setBaseLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connection, setConnection] = useState<ConnectionStatus>(
    isSupabaseConfigured ? 'connecting' : 'disabled',
  );
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [reloadTick, setReloadTick] = useState(0);

  const attendanceRef = useRef<AttendanceRow[]>(attendance);
  useEffect(() => {
    attendanceRef.current = attendance;
  }, [attendance]);

  const windowRef = useRef({ from: windowFrom, to: windowTo });
  useEffect(() => {
    windowRef.current = { from: windowFrom, to: windowTo };
  }, [windowFrom, windowTo]);

  // ------------------------------------------------------------------
  // 기본 명단(반·스텝·학생) 불러오기
  // ------------------------------------------------------------------
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) {
      setClasses([]);
      setStaff([]);
      setStudents([]);
      setAttendance([]);
      setPhotoUrls({});
      setBaseLoaded(false);
      setLoading(false);
      setError(null);
      setConnection(isSupabaseConfigured ? 'connecting' : 'disabled');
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
  }, [userId, reloadTick]);

  // ------------------------------------------------------------------
  // 선택 날짜 + 통계 월 범위의 출석 행 불러오기
  // ------------------------------------------------------------------
  useEffect(() => {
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
  }, [userId, windowFrom, windowTo, reloadTick]);

  // ------------------------------------------------------------------
  // 실시간 구독 (attendance · students · staff)
  // ------------------------------------------------------------------
  useEffect(() => {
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
  }, [userId]);

  // ------------------------------------------------------------------
  // 비공개 버킷 사진 → 서명 URL (1시간 유효, 45분마다 갱신)
  // ------------------------------------------------------------------
  useEffect(() => {
    const client = supabase;
    if (!client || !userId) {
      setPhotoUrls({});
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
        if (!cancelled) setPhotoUrls((prev) => ({ ...prev, ...map }));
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
  }, [userId, students, staff]);

  const reload = useCallback(() => setReloadTick((t) => t + 1), []);

  // ------------------------------------------------------------------
  // 출석 상태 저장 (낙관적 반영 → 실패 시 롤백)
  // ------------------------------------------------------------------
  const setAttendanceStatus = useCallback(
    async (date: string, studentId: string, nextStatus: AttendanceStatus | null) => {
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
    [session?.user?.id],
  );

  // ------------------------------------------------------------------
  // 학생 CRUD (관리자 전용 — RLS 가 최종 방어)
  // ------------------------------------------------------------------
  const createStudent = useCallback(async (payload: StudentPayload): Promise<StudentRow> => {
    const client = supabase;
    if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
    const { data, error: e } = await client.from('students').insert(payload).select('*').single();
    if (e) throw e;
    const row = data as StudentRow;
    setStudents((prev) => (prev.some((s) => s.id === row.id) ? prev : [...prev, row]));
    return row;
  }, []);

  const updateStudent = useCallback(async (id: string, patch: StudentUpdatePayload): Promise<StudentRow> => {
    const client = supabase;
    if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
    const { data, error: e } = await client.from('students').update(patch).eq('id', id).select('*').single();
    if (e) throw e;
    const row = data as StudentRow;
    setStudents((prev) => prev.map((s) => (s.id === row.id ? row : s)));
    return row;
  }, []);

  const deleteStudent = useCallback(async (student: StudentRow): Promise<void> => {
    const client = supabase;
    if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
    const { error: e } = await client.from('students').delete().eq('id', student.id);
    if (e) throw e;
    setStudents((prev) => prev.filter((s) => s.id !== student.id));
    setAttendance((prev) => prev.filter((r) => r.student_id !== student.id));
    await removeAvatars(client, [student.photo_path]);
  }, []);

  // ------------------------------------------------------------------
  // 교사·스텝 CRUD (관리자 전용)
  // ------------------------------------------------------------------
  const createStaff = useCallback(async (payload: StaffPayload): Promise<StaffRow> => {
    const client = supabase;
    if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
    const normalized = { ...payload, class_id: payload.role === 'teacher' ? payload.class_id : null };
    const { data, error: e } = await client.from('staff').insert(normalized).select('*').single();
    if (e) throw e;
    const row = data as StaffRow;
    setStaff((prev) => (prev.some((s) => s.id === row.id) ? prev : [...prev, row]));
    return row;
  }, []);

  const updateStaff = useCallback(async (id: string, patch: StaffUpdatePayload): Promise<StaffRow> => {
    const client = supabase;
    if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
    const next: StaffUpdatePayload = { ...patch };
    if (patch.role !== undefined && patch.role !== 'teacher' && patch.class_id === undefined) {
      next.class_id = null;
    }
    if (next.role !== undefined && next.role !== 'teacher') {
      next.class_id = null;
    }
    const { data, error: e } = await client.from('staff').update(next).eq('id', id).select('*').single();
    if (e) throw e;
    const row = data as StaffRow;
    setStaff((prev) => prev.map((s) => (s.id === row.id ? row : s)));
    return row;
  }, []);

  const deleteStaff = useCallback(async (member: StaffRow): Promise<void> => {
    const client = supabase;
    if (!client) throw new Error('Supabase가 연결되지 않았습니다.');
    const { error: e } = await client.from('staff').delete().eq('id', member.id);
    if (e) throw e;
    setStaff((prev) => prev.filter((s) => s.id !== member.id));
    await removeAvatars(client, [member.photo_path]);
  }, []);

  return {
    classes,
    staff,
    students,
    attendance,
    loading,
    baseLoaded,
    error,
    connection,
    photoUrls,
    reload,
    setAttendanceStatus,
    createStudent,
    updateStudent,
    deleteStudent,
    createStaff,
    updateStaff,
    deleteStaff,
  };
}
