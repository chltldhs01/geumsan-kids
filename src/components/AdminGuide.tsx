import {
  buildAdminExistingAccountSql,
  buildAdminInsertSql,
  buildAdminPromoteSql,
} from '../lib/adminSql';
import { CopyButton } from './CopyButton';
import { IconInfo, IconLock, IconShield } from './Icons';

/** 관리자(서기) 지정 안내 — SQL 복사 버튼 포함 */
export function AdminGuide() {
  const promoteSql = buildAdminPromoteSql();
  const insertSql = buildAdminInsertSql();
  const existingSql = buildAdminExistingAccountSql();

  return (
    <div className="admin-section admin-guide">
      <section className="notice-card">
        <div className="notice-icon" aria-hidden="true">
          <IconLock width={22} height={22} />
        </div>
        <div>
          <h2>관리자(서기) 지정 안내</h2>
          <p>
            이 앱에는 하드코딩된 비밀번호나 백도어가 없습니다. 관리자(서기) 권한은 Supabase Auth 계정과{' '}
            <code>staff</code> 행을 연결하고 <code>role = &apos;admin&apos;</code> 으로 지정한 계정에만
            부여됩니다.
          </p>
        </div>
      </section>

      <section className="guide-card">
        <h3>
          <span className="step-num">1</span> 서기(관리자) 계정 만들기
        </h3>
        <ol className="guide-steps">
          <li>
            <b>Supabase Dashboard → Authentication → Users</b>
          </li>
          <li>
            <b>Add user → Create new user</b> 클릭
          </li>
          <li>
            서기로 쓸 <b>이메일·비밀번호</b>를 입력하고 <b>Auto Confirm User</b>를 켠 뒤 생성
          </li>
        </ol>
      </section>

      <section className="guide-card">
        <h3>
          <span className="step-num">2</span> SQL 한 줄로 서기 지정
        </h3>

        <div className="sql-case">
          <p className="sql-case-title">A. 명단에 이미 등록된 사람을 서기로 승격할 때</p>
          <pre className="code-block">{promoteSql}</pre>
          <div className="sql-case-actions">
            <CopyButton text={promoteSql} label="SQL 복사" />
            <span className="sql-case-hint">‘admin@example.com’ → 실제 이메일, ‘서기이름’ → 명단의 이름</span>
          </div>
        </div>

        <div className="sql-case">
          <p className="sql-case-title">B. 명단에 없는 새 서기 행을 바로 만들 때</p>
          <pre className="code-block">{insertSql}</pre>
          <div className="sql-case-actions">
            <CopyButton text={insertSql} label="SQL 복사" />
            <span className="sql-case-hint">‘서기이름’과 이메일을 실제 값으로 바꿔 실행</span>
          </div>
        </div>

        <div className="sql-case">
          <p className="sql-case-title">C. 이미 로그인 연결된 교사 계정을 서기로 바꿀 때</p>
          <pre className="code-block">{existingSql}</pre>
          <div className="sql-case-actions">
            <CopyButton text={existingSql} label="SQL 복사" />
            <span className="sql-case-hint">이메일만 실제 값으로 바꿔 실행</span>
          </div>
        </div>

        <p className="guide-tip">
          <IconInfo width={16} height={16} /> 실행 위치: Supabase Dashboard → SQL Editor. 같은 SQL이{' '}
          <code>supabase/schema.sql</code> 맨 아래 주석에도 들어 있습니다.
        </p>
      </section>

      <section className="guide-card">
        <h3>
          <span className="step-num">3</span> 반영 확인
        </h3>
        <ul className="guide-list">
          <li>SQL 실행 후 앱에서 로그아웃 → 다시 로그인하면 관리자(서기) 화면이 열립니다.</li>
          <li>
            일반 교사·스텝 계정은 <code>staff.user_id</code>만 연결하면 출석부를 실시간으로 함께 쓸 수
            있습니다. (교사·스텝 관리 → 수정 → ‘연결 SQL 복사’)
          </li>
          <li>관리자 권한이 없는 계정에는 명단 편집 버튼이 보이지 않고, 서버(RLS)에서도 차단됩니다.</li>
        </ul>
        <p className="guide-shield">
          <IconShield width={16} height={16} /> 관리자(서기) {`role = 'admin'`} · 활성 스텝만 접근
        </p>
      </section>
    </div>
  );
}
