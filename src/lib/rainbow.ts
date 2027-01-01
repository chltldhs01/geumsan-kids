import type { AttendanceStatus, ClassRow, ClassSlug, StaffRow, StaffRole } from './types';

export interface RainbowClassDef {
  slug: ClassSlug;
  name: string;
  shortName: string;
  colorHex: string;
  tintHex: string;
  textHex: string;
  sortOrder: number;
  targetSize: number;
}

/** 무지개 7반 — supabase/schema.sql 시드와 1:1로 맞춘 상수 */
export const RAINBOW_CLASSES: readonly RainbowClassDef[] = [
  { slug: 'red', name: '빨강반', shortName: '빨강', colorHex: '#DC5A54', tintHex: '#FCECEA', textHex: '#A63B36', sortOrder: 1, targetSize: 8 },
  { slug: 'orange', name: '주황반', shortName: '주황', colorHex: '#E8893F', tintHex: '#FDF1E6', textHex: '#A65A1D', sortOrder: 2, targetSize: 8 },
  { slug: 'yellow', name: '노랑반', shortName: '노랑', colorHex: '#D9A526', tintHex: '#FBF5DF', textHex: '#856112', sortOrder: 3, targetSize: 8 },
  { slug: 'green', name: '초록반', shortName: '초록', colorHex: '#4E9E69', tintHex: '#E9F4EC', textHex: '#2E6E44', sortOrder: 4, targetSize: 8 },
  { slug: 'blue', name: '파랑반', shortName: '파랑', colorHex: '#3F7FC4', tintHex: '#E8F1FA', textHex: '#2A5B95', sortOrder: 5, targetSize: 8 },
  { slug: 'indigo', name: '남색반', shortName: '남색', colorHex: '#46549E', tintHex: '#ECEEF9', textHex: '#2F3B7B', sortOrder: 6, targetSize: 8 },
  { slug: 'violet', name: '보라반', shortName: '보라', colorHex: '#7D5BB5', tintHex: '#F2ECFA', textHex: '#593B8B', sortOrder: 7, targetSize: 8 },
] as const;

/** Supabase 연결 전(대기 모드)에 보여 줄 무지개 7반 틀 — schema.sql 의 classes 시드와 같은 id */
export const TEMPLATE_CLASSES: ClassRow[] = RAINBOW_CLASSES.map((c, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index + 1}`,
  slug: c.slug,
  name: c.name,
  color_hex: c.colorHex,
  sort_order: c.sortOrder,
  target_size: c.targetSize,
}));

export function rainbowDefBySlug(slug: string): RainbowClassDef | undefined {
  return RAINBOW_CLASSES.find((c) => c.slug === slug);
}

export function classDefBySlug(slug: string): RainbowClassDef {
  return rainbowDefBySlug(slug) ?? RAINBOW_CLASSES[0];
}

/** 정원 상수 — 교사 14명(7반 × 2명) + 전도사·부장·스텝 8명 = 전체 스텝 22명 */
export const STAFF_QUOTA = {
  teacherSlots: 14,
  supportSlots: 8,
  totalSlots: 22,
  teachersPerClass: 2,
  targetClassSize: 8,
} as const;

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  admin: '서기(관리자)',
  teacher: '교사',
  pastor: '전도사',
  director: '부장',
  staff: '스텝',
};

export const STAFF_ROLE_OPTIONS: { value: StaffRole; label: string; hint: string }[] = [
  { value: 'teacher', label: '교사', hint: '무지개 7반 중 한 반 담당 (반당 2명)' },
  { value: 'pastor', label: '전도사', hint: '아동부 전도사' },
  { value: 'director', label: '부장', hint: '아동부 부장' },
  { value: 'staff', label: '스텝', hint: '아동부 스텝' },
  { value: 'admin', label: '서기(관리자)', hint: '명단·출석 관리 권한' },
];

export type StaffQuotaGroup = 'teacher' | 'support' | 'admin';

export function roleQuotaGroup(role: StaffRole): StaffQuotaGroup {
  if (role === 'teacher') return 'teacher';
  if (role === 'admin') return 'admin';
  return 'support';
}

export interface StaffQuotaSummary {
  teachers: number;
  support: number;
  admins: number;
  activeTotal: number;
  quotaUsed: number;
  classTeacherCounts: Record<string, number>;
}

export function summarizeStaffQuota(
  staff: Pick<StaffRow, 'role' | 'class_id' | 'is_active'>[],
): StaffQuotaSummary {
  const active = staff.filter((s) => s.is_active);
  const teachers = active.filter((s) => s.role === 'teacher').length;
  const support = active.filter((s) => s.role === 'pastor' || s.role === 'director' || s.role === 'staff').length;
  const admins = active.filter((s) => s.role === 'admin').length;
  const classTeacherCounts: Record<string, number> = {};
  for (const s of active) {
    if (s.role === 'teacher' && s.class_id) {
      classTeacherCounts[s.class_id] = (classTeacherCounts[s.class_id] ?? 0) + 1;
    }
  }
  return {
    teachers,
    support,
    admins,
    activeTotal: active.length,
    quotaUsed: teachers + support,
    classTeacherCounts,
  };
}

export const ATTENDANCE_STATUSES: readonly AttendanceStatus[] = ['present', 'late', 'absent'] as const;

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: '출석',
  late: '지각',
  absent: '결석',
};

export const STATUS_STYLES: Record<AttendanceStatus, { solid: string; soft: string; text: string }> = {
  present: { solid: '#3E9B63', soft: '#E7F4EC', text: '#2C7A4B' },
  late: { solid: '#E3AE3F', soft: '#FBF2DC', text: '#8A6412' },
  absent: { solid: '#C25F58', soft: '#F9EAE8', text: '#A3423B' },
};
