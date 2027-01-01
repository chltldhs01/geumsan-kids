import { IconCloudOff, IconInfo, IconShield } from './Icons';

const REPO_URL = 'https://github.com/chltldhs01/geumsan-kids';

/** 백엔드가 아직 연결되지 않았을 때 관리자 탭에 보여 주는 연결 안내 (Google Sheets 우선 + Supabase 접힘) */
export function AdminSetupGuide() {
  return (
    <div className="tab-page admin-guide-page">
      <section className="guide-hero">
        <div className="guide-icon" aria-hidden="true">
          <IconShield width={30} height={30} />
        </div>
        <h2>Google Sheets 로 3분 만에 연결</h2>
        <p>
          구글 시트 + Apps Script 백엔드를 연결하면 선생님 22명이 별도 로그인 없이 같은 출석부를 실시간으로 함께
          씁니다. 지금은 연결 대기 중이라 무지개 7반 틀만 빈 상태로 표시됩니다.
        </p>
        <span className="pill pill-waiting">Google Sheets 연결 대기 중</span>
      </section>

      <section className="guide-card">
        <h3>Google Sheets 연결 3단계</h3>
        <ol className="guide-steps">
          <li>
            <b>빈 구글 시트에서 확장 프로그램 → Apps Script 열기</b>
            <span>
              새 스프레드시트를 만든 뒤 <code>확장 프로그램 &gt; Apps Script</code> 를 엽니다. 저장소의{' '}
              <code>google-apps-script/Code.gs</code> 전체를 붙여넣고 저장하세요.
            </span>
          </li>
          <li>
            <b>
              편집기에서 <code>initSheets()</code> 실행
            </b>
            <span>
              시트 4개(<code>classes</code>·<code>staff</code>·<code>students</code>·<code>attendance</code>)와
              무지개 7반 시드가 자동으로 생깁니다. 관리자 PIN 은 앱 관리자 탭에서 최초 1회 직접 설정하거나{' '}
              <code>setAdminPin(&apos;1234&apos;)</code> 로 정할 수 있어요.
            </span>
          </li>
          <li>
            <b>
              [배포 → 새 배포 → 웹 앱] 후 <code>VITE_SHEETS_API_URL</code> 에 주소 넣기
            </b>
            <span>
              실행: 나 · 액세스 권한: <strong>모든 사용자</strong> 로 배포해 받은 <code>…/exec</code> 주소를 빌드 환경변수
              (또는 GitHub Actions Secrets)에 넣고 다시 배포하면 끝!
            </span>
          </li>
        </ol>
        <div className="guide-actions">
          <a
            className="btn btn-primary btn-block"
            href={`${REPO_URL}/blob/main/GOOGLE_SHEETS_SETUP.md`}
            target="_blank"
            rel="noreferrer"
          >
            단계별 설치 가이드(GOOGLE_SHEETS_SETUP.md) 보기
          </a>
          <a
            className="btn btn-soft btn-block"
            href={`${REPO_URL}/blob/main/google-apps-script/Code.gs`}
            target="_blank"
            rel="noreferrer"
          >
            서버 코드 google-apps-script/Code.gs 보기
          </a>
        </div>
      </section>

      <section className="guide-card">
        <h3>안전 원칙</h3>
        <ul className="guide-list">
          <li>하드코딩된 비밀번호나 백도어는 없습니다.</li>
          <li>
            관리자(서기) PIN 은 평문으로 저장하지 않고 솔트 + SHA-256 해시로만 Apps Script 속성에 보관합니다.
            명단·사진 변경은 검증된 관리자 토큰(6시간 유효)이 있을 때만 허용됩니다.
          </li>
          <li>
            이 저장소에는 실제 교사·스텝·학생 개인정보가 0건입니다. 명단과 사진은 선생님들의 구글 시트와 Drive
            폴더에만 저장됩니다.
          </li>
          <li>시트에는 무지개 7반 틀만 시드되며, 교사·스텝·학생 명단은 빈 상태로 시작합니다.</li>
        </ul>
        <p className="guide-tip">
          <IconInfo width={16} height={16} /> 연결 전에는 출석 체크·통계도 빈 명단 기준으로만 표시됩니다.
        </p>
      </section>

      <details className="guide-card guide-fold">
        <summary>
          <span>
            <IconCloudOff width={16} height={16} /> Supabase 로 연결하는 방법 (보조 · 접힘)
          </span>
        </summary>
        <div className="guide-fold-body">
          <p className="guide-tip">
            Google Sheets 주소(<code>VITE_SHEETS_API_URL</code>)가 없고 Supabase 환경변수가 있을 때만 Supabase
            모드로 동작합니다.
          </p>
          <ol className="guide-steps">
            <li>
              <b>Supabase 무료 프로젝트 만들기</b>
              <span>supabase.com → New project (리전은 가까운 서울 선택)</span>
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
            Supabase 설치 가이드(SUPABASE_SETUP.md) 보기
          </a>
        </div>
      </details>
    </div>
  );
}
