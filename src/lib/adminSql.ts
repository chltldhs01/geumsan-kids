/** 관리자(서기) 지정·계정 연결 안내에 쓰는 SQL 문자열 (복사 버튼용) */

export const EMAIL_PLACEHOLDER = 'admin@example.com';
export const NAME_PLACEHOLDER = '서기이름';

function quote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function buildAdminPromoteSql(email: string = EMAIL_PLACEHOLDER, name: string = NAME_PLACEHOLDER): string {
  return [
    'update public.staff',
    "set role = 'admin',",
    `    user_id = (select id from auth.users where email = ${quote(email)})`,
    `where name = ${quote(name)};`,
  ].join('\n');
}

export function buildAdminInsertSql(email: string = EMAIL_PLACEHOLDER, name: string = NAME_PLACEHOLDER): string {
  return [
    'insert into public.staff (name, role, user_id)',
    `values (${quote(name)}, 'admin', (select id from auth.users where email = ${quote(email)}));`,
  ].join('\n');
}

export function buildAdminExistingAccountSql(email: string = EMAIL_PLACEHOLDER): string {
  return [
    "update public.staff",
    "set role = 'admin'",
    `where user_id = (select id from auth.users where email = ${quote(email)});`,
  ].join('\n');
}

export function buildLinkStaffUserSql(staffId: string, email: string = EMAIL_PLACEHOLDER): string {
  return [
    'update public.staff',
    `set user_id = (select id from auth.users where email = ${quote(email)})`,
    `where id = ${quote(staffId)};`,
  ].join('\n');
}
