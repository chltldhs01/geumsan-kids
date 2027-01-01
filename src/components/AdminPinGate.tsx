import { useState, type FormEvent } from 'react';
import type { ChurchData } from '../hooks/useChurchData';
import { describeDataError } from '../lib/errors';
import { IconInfo, IconLock, IconShield } from './Icons';
import type { ToastTone } from './Toast';

const REPO_URL = 'https://github.com/chltldhs01/geumsan-kids';
const PIN_RE = /^\d{4,12}$/;

interface AdminPinGateProps {
  data: ChurchData;
  notify: (message: string, tone?: ToastTone) => void;
}

/**
 * Google Sheets 모드 관리자(서기) 잠금 화면.
 * - PIN 이 아직 없으면 최초 1회 직접 설정(숫자 4~12자리) → 바로 관리자 모드 열림
 * - 이미 있으면 PIN 입력 → 6시간 관리자 토큰 발급
 */
export function AdminPinGate({ data, notify }: AdminPinGateProps) {
  const needsSetup = data.adminPinConfigured === false;
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = pin.trim();
    if (!PIN_RE.test(trimmed)) {
      setError('PIN 은 숫자 4~12자리로 입력해 주세요.');
      return;
    }
    if (needsSetup && trimmed !== confirmPin.trim()) {
      setError('두 PIN 입력이 서로 다릅니다. 다시 확인해 주세요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (needsSetup) {
        await data.adminSetPin(trimmed);
        notify('관리자 PIN 을 설정하고 관리자 모드를 열었어요.', 'success');
      } else {
        await data.adminLogin(trimmed);
        notify('관리자 모드가 열렸어요.', 'success');
      }
      setPin('');
      setConfirmPin('');
    } catch (err) {
      setError(describeDataError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="tab-page auth-page">
      <section className="auth-card pin-card">
        <div className="auth-logo" aria-hidden="true">
          {needsSetup ? <IconShield width={46} height={46} /> : <IconLock width={44} height={44} />}
        </div>
        <h2 className="auth-title">{needsSetup ? '관리자 PIN 최초 설정' : '관리자(서기) PIN 입력'}</h2>
        <p className="auth-desc">
          {needsSetup
            ? '구글 시트 연결이 준비됐어요. 학생·교사 명단과 사진 관리를 열 서기(관리자) PIN 을 처음 한 번만 정해 주세요. PIN 은 해시로만 저장되고 앱에는 보관하지 않아요.'
            : '학생·교사 명단과 사진 관리는 서기(관리자) PIN 이 있어야 열립니다. 일반 교사는 PIN 없이도 출석 체크와 통계를 그대로 사용할 수 있어요.'}
        </p>

        <form className="form" onSubmit={onSubmit} noValidate>
          <label className="field">
            <span className="field-label">{needsSetup ? '새 PIN (숫자 4~12자리)' : '관리자 PIN'}</span>
            <input
              className="field-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              pattern="\d*"
              maxLength={12}
              placeholder={needsSetup ? '예: 482913' : 'PIN 입력'}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^\d]/g, ''))}
              disabled={submitting}
              autoFocus
            />
          </label>
          {needsSetup && (
            <label className="field">
              <span className="field-label">새 PIN 한 번 더</span>
              <input
                className="field-input"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                pattern="\d*"
                maxLength={12}
                placeholder="같은 PIN 다시 입력"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/[^\d]/g, ''))}
                disabled={submitting}
              />
            </label>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
            {submitting ? '확인 중…' : needsSetup ? 'PIN 설정하고 관리자 열기' : '관리자 모드 열기'}
          </button>
        </form>

        <div className="auth-note">
          <IconInfo width={16} height={16} />
          <p>
            관리자 인증은 6시간 동안 유지되며, PIN 은 앱에 저장되지 않습니다. PIN 을 잊었다면 Apps Script
            편집기에서 <code>clearAdminPin()</code> 실행 후 다시 설정하세요.{' '}
            <a href={`${REPO_URL}/blob/main/GOOGLE_SHEETS_SETUP.md`} target="_blank" rel="noreferrer">
              연결·PIN 안내 보기
            </a>
          </p>
        </div>

        <p className="pin-status-line">
          <span className="conn-badge conn-live">
            <i className="conn-dot" aria-hidden="true" /> Google Sheets 동기화됨
          </span>
        </p>
      </section>
    </div>
  );
}
