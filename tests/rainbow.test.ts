import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_STATUSES,
  RAINBOW_CLASSES,
  roleQuotaGroup,
  STAFF_QUOTA,
  STAFF_ROLE_LABELS,
  summarizeStaffQuota,
  TEMPLATE_CLASSES,
} from '../src/lib/rainbow';
import type { StaffRole } from '../src/lib/types';

describe('무지개 7반 상수', () => {
  it('빨강→보라 순서의 7반이 정확하다', () => {
    expect(RAINBOW_CLASSES).toHaveLength(7);
    expect(RAINBOW_CLASSES.map((c) => c.slug)).toEqual([
      'red',
      'orange',
      'yellow',
      'green',
      'blue',
      'indigo',
      'violet',
    ]);
    expect(RAINBOW_CLASSES.map((c) => c.name)).toEqual([
      '빨강반',
      '주황반',
      '노랑반',
      '초록반',
      '파랑반',
      '남색반',
      '보라반',
    ]);
    expect(RAINBOW_CLASSES.map((c) => c.shortName)).toEqual([
      '빨강',
      '주황',
      '노랑',
      '초록',
      '파랑',
      '남색',
      '보라',
    ]);
  });

  it('색상은 6자리 hex 이고 반마다 다르며 순서가 1..7 이다', () => {
    const colors = new Set<string>();
    RAINBOW_CLASSES.forEach((c, index) => {
      expect(c.colorHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(c.tintHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(c.textHex).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(c.sortOrder).toBe(index + 1);
      expect(c.targetSize).toBe(8);
      colors.add(c.colorHex);
    });
    expect(colors.size).toBe(7);
  });

  it('연결 대기 모드 틀(TEMPLATE_CLASSES)도 7반, 반당 8명 기준이다', () => {
    expect(TEMPLATE_CLASSES).toHaveLength(7);
    expect(TEMPLATE_CLASSES.every((c) => c.target_size === 8)).toBe(true);
    TEMPLATE_CLASSES.forEach((cls, index) => {
      expect(cls.slug).toBe(RAINBOW_CLASSES[index].slug);
      expect(cls.name).toBe(RAINBOW_CLASSES[index].name);
      expect(cls.color_hex).toBe(RAINBOW_CLASSES[index].colorHex);
      expect(cls.sort_order).toBe(index + 1);
      expect(cls.id).toBe(`00000000-0000-4000-8000-00000000000${index + 1}`);
    });
  });

  it('정원 상수는 교사 14 · 기타 스텝 8 · 전체 22명, 반당 교사 2명이다', () => {
    expect(STAFF_QUOTA.teacherSlots).toBe(14);
    expect(STAFF_QUOTA.supportSlots).toBe(8);
    expect(STAFF_QUOTA.totalSlots).toBe(22);
    expect(STAFF_QUOTA.teacherSlots + STAFF_QUOTA.supportSlots).toBe(STAFF_QUOTA.totalSlots);
    expect(STAFF_QUOTA.teachersPerClass).toBe(2);
    expect(STAFF_QUOTA.targetClassSize).toBe(8);
  });

  it('출석 상태는 present · late · absent 세 가지', () => {
    expect(ATTENDANCE_STATUSES).toEqual(['present', 'late', 'absent']);
  });
});

describe('역할 라벨과 정원 요약', () => {
  it('역할 5종 라벨', () => {
    expect(Object.keys(STAFF_ROLE_LABELS).sort()).toEqual(
      ['admin', 'director', 'pastor', 'staff', 'teacher'].sort(),
    );
    expect(STAFF_ROLE_LABELS.admin).toBe('서기(관리자)');
    expect(STAFF_ROLE_LABELS.teacher).toBe('교사');
  });

  it('역할을 정원 그룹으로 나눈다', () => {
    const group = (role: StaffRole) => roleQuotaGroup(role);
    expect(group('teacher')).toBe('teacher');
    expect(group('pastor')).toBe('support');
    expect(group('director')).toBe('support');
    expect(group('staff')).toBe('support');
    expect(group('admin')).toBe('admin');
  });

  it('활성 스텝만 세고 반별 담당 교사 수를 계산한다', () => {
    const red = TEMPLATE_CLASSES[0].id;
    const blue = TEMPLATE_CLASSES[4].id;
    const staff = [
      { role: 'teacher' as const, class_id: red, is_active: true },
      { role: 'teacher' as const, class_id: red, is_active: true },
      { role: 'teacher' as const, class_id: blue, is_active: true },
      { role: 'teacher' as const, class_id: blue, is_active: false }, // 비활성 제외
      { role: 'pastor' as const, class_id: null, is_active: true },
      { role: 'director' as const, class_id: null, is_active: true },
      { role: 'staff' as const, class_id: null, is_active: true },
      { role: 'admin' as const, class_id: null, is_active: true },
      { role: 'staff' as const, class_id: null, is_active: false }, // 비활성 제외
    ];
    const summary = summarizeStaffQuota(staff);
    expect(summary.teachers).toBe(3);
    expect(summary.support).toBe(3);
    expect(summary.admins).toBe(1);
    expect(summary.activeTotal).toBe(7);
    expect(summary.quotaUsed).toBe(6);
    expect(summary.classTeacherCounts[red]).toBe(2);
    expect(summary.classTeacherCounts[blue]).toBe(1);
    expect(summary.classTeacherCounts[TEMPLATE_CLASSES[1].id]).toBeUndefined();
  });

  it('빈 명단이면 모든 정원이 0에서 시작한다', () => {
    const summary = summarizeStaffQuota([]);
    expect(summary).toEqual({
      teachers: 0,
      support: 0,
      admins: 0,
      activeTotal: 0,
      quotaUsed: 0,
      classTeacherCounts: {},
    });
  });
});
