import { describe, expect, it } from 'vitest';
import {
  buildAdminExistingAccountSql,
  buildAdminInsertSql,
  buildAdminPromoteSql,
  buildLinkStaffUserSql,
  EMAIL_PLACEHOLDER,
} from '../src/lib/adminSql';

describe('관리자(서기) 지정 SQL 문구', () => {
  it('이메일 자리표시자를 포함한 승격 SQL 한 벌', () => {
    const sql = buildAdminPromoteSql();
    expect(sql).toContain("set role = 'admin'");
    expect(sql).toContain("email = 'admin@example.com'");
    expect(sql).toContain("where name = '서기이름'");
    expect(sql).toContain('public.staff');
    expect(EMAIL_PLACEHOLDER).toBe('admin@example.com');
  });

  it('새 서기 행 추가 SQL', () => {
    const sql = buildAdminInsertSql();
    expect(sql.startsWith('insert into public.staff (name, role, user_id)')).toBe(true);
    expect(sql).toContain("'admin'");
    expect(sql).toContain("auth.users where email = 'admin@example.com'");
  });

  it('이미 연결된 계정을 서기로 바꾸는 SQL', () => {
    const sql = buildAdminExistingAccountSql();
    expect(sql).toContain("set role = 'admin'");
    expect(sql).toContain('where user_id = (select id from auth.users');
  });

  it('스텝 로그인 연결 SQL 은 staff 행 id 를 고정한다', () => {
    const sql = buildLinkStaffUserSql('row-123', 'teacher@example.com');
    expect(sql).toContain("email = 'teacher@example.com'");
    expect(sql).toContain("where id = 'row-123'");
    expect(sql).toContain('set user_id =');
  });

  it('작은따옴표는 SQL 이스케이프한다', () => {
    const sql = buildAdminPromoteSql("o'brien@example.com", "O'Brien");
    expect(sql).toContain("email = 'o''brien@example.com'");
    expect(sql).toContain("where name = 'O''Brien'");
  });

  it('하드코딩된 비밀번호는 없다', () => {
    const all = [
      buildAdminPromoteSql(),
      buildAdminInsertSql(),
      buildAdminExistingAccountSql(),
      buildLinkStaffUserSql('x'),
    ].join('\n');
    expect(all.toLowerCase()).not.toContain('password');
  });
});
