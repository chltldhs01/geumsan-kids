import { useState, type FormEvent } from 'react';
import {
  buildAdminExistingAccountSql,
  buildAdminInsertSql,
  buildAdminPromoteSql,
} from '../lib/adminSql';
import type { BackendMode } from '../lib/backend';
import { describeDataError } from '../lib/errors';
import { CopyButton } from './CopyButton';
import { IconInfo, IconLock, IconShield } from './Icons';
import type { ToastTone } from './Toast';

const REPO_URL = 'https://github.com/chltldhs01/geumsan-kids';
const PIN_RE = /^\d{4,12}$/;

interface AdminGuideProps {
  mode: BackendMode;
  onChangePin?: (newPin: string, currentPin: string) => Promise<void>;
  notify?: (message: string, tone?: ToastTone) => void;
}

/** 관리자(서기) 안내 — 모드에 따라 Google Sheets 안내 / Supabase SQL 안내 */
export function AdminGuide({ mode, onChangePin, notify }: AdminGuideProps) {
  if (mode === 'sheets') return <SheetsAdminGuide onChangePin={onChangePin} notify={notify} />;
  return <SupabaseAdminGuide />;
}

function SheetsAdminGuide({
  onChangePin,
  notify,
}: {
  onChangePin?: (newPin: string, currentPin: string) => Promise<void>;
  notify?: (message: string, tone?: ToastTone) => void;
}) {
  const [newPin, setNewPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onChangePin || busy) return;
    const next = newPin.trim();
    if (!PIN_RE.test(next)) {
      setError('새 PIN 은 숫자 4~12자리로 정해 주세요.');
      return;
    }
    if (!PIN_RE.test(currentPin.trim())) {
      setError('기존 PIN 을 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onChangePin(next, currentPin.trim());
      setNewPin('');
      setCurrentPin('');
      notify?.('관리자 PIN 을 변경했어요. 기존 관리자 토큰은 모두 만료됩니다.', 'success');
    } catch (err) {
      setError(describeDataError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-section admin-guide">
      <section className="notice-card">
        <div className="notice-icon" aria-hidden="true">
          <IconLock width={22} height={22} />
        </div>
        <div>
          <h2>관리자(서기) 안내 · Google Sheets 모드</h2>
          <p>
            이 앱에는 하드코딩된 비밀번호나 백도어가 없습니다. 관리자 PIN 은 솔트 + SHA-256 해시로만 Apps Script
            속성에 저장되고, 명단·사진 변경은 PIN 으로 발급받은 <b>6시간 관리자 토큰</b>이 검증될 때만
            허용됩니다.
          </p>
        </div>
      </section>

      <section className="guide-card">
        <h3>
          <span className="step-num">1</span> PIN 변경
        </h3>
        <p className="guide-tip">
          <IconInfo width={16} height={16} />
          <span>
            이미 PIN 이 설정되어 있으면 변경할 때 <b>기존 PIN</b> 이 필요합니다. 새 PIN 은 숫자 4~12자리로
            정하세요.
          </span>
        </p>
        <form className="form" onSubmit={onSubmit} noValidate>
          <label className="field">
            <span className="field-label">기존 PIN</span>
            <input
              className="field-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              placeholder="현재 PIN"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value.replace(/[^\d]/g, ''))}
              disabled={busy}
            />
          </label>
          <label className="field">
            <span className="field-label">새 PIN</span>
            <input
              className="field-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={12}
              placeholder="새 PIN (숫자 4~12자리)"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/[^\d]/g, ''))}
              disabled={busy}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-secondary btn-block" disabled={busy}>
            {busy ? '변경 중…' : 'PIN 변경'}
          </button>
        </form>
      </section>

      <section className="guide-card">
        <h3>
          <span className="step-num">2</span> 권한 범위
        </h3>
        <ul className="guide-list">
          <li>
            <b>출석 조회·출석 체크</b> — 선생님 공유 링크(앱 주소)만 열면 로그인 없이 사용할 수 있습니다.
          </li>
          <li>
            <b>학생·교사·스텝 추가/수정/삭제, 사진 업로드</b> — 관리자 PIN 으로 발급받은 토큰(6시간)이 있을
            때만 허용됩니다. 토큰이 만료되면 이 화면에서 PIN 을 다시 입력하세요.
          </li>
          <li>
            <b>사진 저장 위치</b> — Google Drive 의 <code>금산제일교회 아동부 사진</code> 폴더. 512px 정사각형으로
            자동 압축된 WebP/JPEG 가 저장됩니다.
          </li>
          <li>
            <b>시트 구성</b> — <code>classes</code>(무지개 7반) · <code>students</code> · <code>staff</code> ·{' '}
            <code>attendance</code> 4개 탭에만 저장되며, 저장소에는 개인정보가 0건입니다.
          </li>
        </ul>
      </section>

      <section className="guide-card">
        <h3>
          <span className="step-num">3</span> PIN 을 잊었을 때 (편집기 전용 복구)
        </h3>
        <ol className="guide-steps">
          <li>
            <b>구글 시트 → 확장 프로그램 → Apps Script</b>
          </li>
          <li>
            <b>
              <code>clearAdminPin()</code> 실행
            </b>
            <span>PIN 과 모든 관리자 토큰이 초기화됩니다. 이후 앱 관리자 탭에서 새 PIN 을 다시 설정하세요.</span>
          </li>
          <li>
            <b>
              또는 <code>setAdminPin(&apos;1234&apos;)</code> 실행
            </b>
            <span>편집기에서 바로 새 PIN 을 지정할 수도 있습니다. (숫자 4~12자리)</span>
          </li>
        </ol>
        <div className="guide-actions">
          <a
            className="btn btn-soft btn-block"
            href={`${REPO_URL}/blob/main/GOOGLE_SHEETS_SETUP.md`}
            target="_blank"
            rel="noreferrer"
          >
            GOOGLE_SHEETS_SETUP.md 보기
          </a>
          <a
            className="btn btn-ghost btn-block"
            href={`${REPO_URL}/blob/main/google-apps-script/Code.gs`}
            target="_blank"
            rel="noreferrer"
          >
            google-apps-script/Code.gs 보기
          </a>
        </div>
        <p className="guide-shield">
          <IconShield width={16} height={16} /> PIN 해시 저장 · 관리자 토큰 6시간 · 쓰기 전 서버 검증
        </p>
      </section>
    </div>
  );
}

/** Supabase 모드 기존 안내 — SQL 복사 버튼 포함 */
function SupabaseAdminGuide() {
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
