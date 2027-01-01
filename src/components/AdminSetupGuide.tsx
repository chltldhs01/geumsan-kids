import { IconInfo, IconShield } from './Icons';

const REPO_URL = 'https://github.com/chltldhs01/geumsan-kids';

/** Supabase 환경변수가 아직 연결되지 않았을 때 관리자 탭에 보여 주는 연결 안내 */
export function AdminSetupGuide() {
  return (
    <div className="tab-page admin-guide-page">
      <section className="guide-hero">
        <div className="guide-icon" aria-hidden="true">
          <IconShield width={30} height={30} />
        </div>
        <h2>관리자(서기) 모드 준비 중</h2>
        <p>
          Supabase를 연결하면 서기 로그인과 학생·교사·스텝 명단 관리가 열립니다. 지금은 무지개 7반 틀만
          빈 상태로 표시됩니다.
        </p>
        <span className="pill pill-waiting">환경변수 연결 대기 중</span>
      </section>

      <section className="guide-card">
        <h3>3분 연결 순서</h3>
        <ol className="guide-steps">
          <li>
            <b>Supabase 무료 프로젝트 만들기</b>
            <span>
              supabase.com → New project (리전은 가까운 서울 선택)
            </span>
          </li>
          <li>
            <b>스키마 실행</b>
            <span>
              SQL Editor에 <code>supabase/schema.sql</code> 전체를 붙여넣고 Run
            </span>
          </li>
          <li>
            <b>첫 관리자(서기) 지정</b>
            <span>
              Authentication → Users에서 계정을 만든 뒤, <code>schema.sql</code> 맨 아래 “최초 관리자(서기)
              지정 SQL” 실행
            </span>
          </li>
          <li>
            <b>환경변수 등록 후 재배포</b>
            <span>
              GitHub 저장소 Settings → Secrets and variables → Actions에 <code>VITE_SUPABASE_URL</code>,{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> 추가
            </span>
          </li>
        </ol>
        <a
          className="btn btn-soft btn-block"
          href={`${REPO_URL}/blob/main/SUPABASE_SETUP.md`}
          target="_blank"
          rel="noreferrer"
        >
          단계별 설치 가이드(SUPABASE_SETUP.md) 보기
        </a>
      </section>

      <section className="guide-card">
        <h3>안전 원칙</h3>
        <ul className="guide-list">
          <li>하드코딩된 비밀번호나 백도어는 없습니다.</li>
          <li>
            관리자 권한은 Supabase Auth 계정 + <code>staff.role = &apos;admin&apos;</code> 연결로만
            부여됩니다.
          </li>
          <li>이 저장소에는 실제 교사·스텝·학생 개인정보가 0건입니다. 사진은 비공개 Storage 버킷에만 저장됩니다.</li>
          <li>스키마에는 무지개 7반 틀만 시드되며, 교사·스텝·학생 명단은 빈 상태로 시작합니다.</li>
        </ul>
        <p className="guide-tip">
          <IconInfo width={16} height={16} /> 연결 전에는 출석 체크·통계도 빈 명단 기준으로만 표시됩니다.
        </p>
      </section>
    </div>
  );
}
