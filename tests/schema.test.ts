import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAINBOW_CLASSES } from '../src/lib/rainbow';

const schemaPath = resolve(__dirname, '../supabase/schema.sql');
const rawSchema = readFileSync(schemaPath, 'utf8');
// 주석 줄(-- 로 시작)을 제거한 실행 SQL
const sql = rawSchema
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('--'))
  .join('\n');

describe('supabase/schema.sql 안전 원칙', () => {
  it('시드는 무지개 7반 classes 뿐 — staff/students/attendance 시드가 없다', () => {
    expect(sql).toMatch(/insert into public\.classes/i);
    expect(sql).not.toMatch(/insert into public\.staff/i);
    expect(sql).not.toMatch(/insert into public\.students/i);
    expect(sql).not.toMatch(/insert into public\.attendance/i);
  });

  it('classes 시드 7행이 앱 상수(무지개 7반)와 1:1로 일치한다', () => {
    const seedRe =
      /'00000000-0000-4000-8000-00000000000([1-7])',\s*'(\w+)',\s*'([^']+)',\s*'(#[0-9A-Fa-f]{6})',\s*(\d+),\s*(\d+)/g;
    const seeds = [...sql.matchAll(seedRe)].map((m) => ({
      index: Number(m[1]),
      slug: m[2],
      name: m[3],
      colorHex: m[4],
      sortOrder: Number(m[5]),
      targetSize: Number(m[6]),
    }));
    expect(seeds).toHaveLength(7);
    seeds.forEach((seed, i) => {
      const def = RAINBOW_CLASSES[i];
      expect(seed.index).toBe(i + 1);
      expect(seed.slug).toBe(def.slug);
      expect(seed.name).toBe(def.name);
      expect(seed.colorHex).toBe(def.colorHex);
      expect(seed.sortOrder).toBe(def.sortOrder);
      expect(seed.targetSize).toBe(8);
    });
  });

  it('4개 테이블 모두 RLS 활성화 + is_registered_staff / is_admin 정책', () => {
    expect(sql.match(/enable row level security/g)).toHaveLength(4);
    expect(sql).toMatch(/create or replace function public\.is_registered_staff\(\)/);
    expect(sql).toMatch(/create or replace function public\.is_admin\(\)/);
    // attendance 는 등록 스텝이 쓰기 가능
    expect(sql).toMatch(/create policy "attendance_staff_insert"[\s\S]*?public\.is_registered_staff\(\)/);
    // staff/students/classes 쓰기는 관리자만
    for (const table of ['classes', 'staff', 'students']) {
      for (const op of ['insert', 'update', 'delete']) {
        const re = new RegExp(
          `create policy "${table}_admin_${op}"[\\s\\S]*?public\\.is_admin\\(\\)`,
        );
        expect(sql).toMatch(re);
      }
    }
  });

  it('avatars 비공개 버킷과 Storage 정책 (업로드/삭제는 관리자, 조회는 스텝)', () => {
    expect(sql).toMatch(/insert into storage\.buckets \(id, name, public/);
    expect(sql).toMatch(/'avatars',\s*'avatars',\s*false/);
    expect(sql).toMatch(/create policy "avatars_staff_select"[\s\S]*?bucket_id = 'avatars' and public\.is_registered_staff\(\)/);
    expect(sql).toMatch(/create policy "avatars_admin_insert"[\s\S]*?bucket_id = 'avatars' and public\.is_admin\(\)/);
    expect(sql).toMatch(/create policy "avatars_admin_delete"[\s\S]*?bucket_id = 'avatars' and public\.is_admin\(\)/);
  });

  it('attendance · students · staff 가 실시간 publication 에 등록된다', () => {
    for (const table of ['attendance', 'students', 'staff']) {
      expect(sql).toContain(`alter publication supabase_realtime add table public.${table}`);
    }
  });

  it('최초 관리자 지정 SQL 예시가 주석으로 포함된다', () => {
    expect(rawSchema).toContain("set role = 'admin'");
    expect(rawSchema).toContain('admin@example.com');
    expect(rawSchema).toContain('최초 관리자(서기) 지정 SQL');
  });
});
