import { useState, type FormEvent } from 'react';
import { describeAuthError } from '../lib/errors';
import { supabase } from '../lib/supabase';
import type { TabKey } from './BottomTabs';
import { IconLock, IconRainbow, IconRefresh } from './Icons';

const COPY: Record<TabKey, { title: string; description: string }> = {
  attendance: {
    title: '교사·스텝 로그인',
    description:
      '서기(관리자)가 등록한 이메일과 비밀번호로 로그인하면 출석부가 열립니다. 로그인한 모든 교사가 같은 출석부를 실시간으로 함께 봅니다.',
  },
  stats: {
    title: '스텝 로그인',
    description: '출석 통계와 월별 히스토리는 등록된 교사·스텝 계정으로 로그인하면 볼 수 있습니다.',
  },
  admin: {
    title: '관리자(서기) 로그인',
    description:
      '서기(관리자) 권한이 있는 계정으로 로그인하면 학생·교사·스텝 명단 관리가 열립니다. 일반 교사 계정은 읽기 전용 명단만 볼 수 있습니다.',
  },
};

export function AuthGate({ tab }: { tab: TabKey }) {
  const copy = COPY[tab];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (!email.trim() || !password) {
      setError('이메일과 비밀번호를 모두 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setSubmitting(false);
    if (authError) setError(describeAuthError(authError));
  };

  return (
    <div className="tab-page auth-page">
      <section className="auth-card">
        <div className="auth-logo" aria-hidden="true">
          <IconRainbow width={52} height={52} />
        </div>
        <h2 className="auth-title">{copy.title}</h2>
        <p className="auth-desc">{copy.description}</p>

        <form className="form" onSubmit={onSubmit} noValidate>
          <label className="field">
            <span className="field-label">이메일</span>
            <input
              className="field-input"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={submitting}
            />
          </label>
          <label className="field">
            <span className="field-label">비밀번호</span>
            <input
              className="field-input"
              type="password"
              autoComplete="current-password"
              placeholder="비밀번호"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
            {submitting ? '로그인 중…' : '로그인'}
          </button>
        </form>

        <div className="auth-note">
          <IconLock width={16} height={16} />
          <p>
            계정은 서기(관리자)가 Supabase Authentication에 만든 스텝 계정만 사용할 수 있습니다. 계정이
            없다면 서기(관리자)에게 요청하세요.
          </p>
        </div>
      </section>
    </div>
  );
}

export function LoadingView({ label }: { label: string }) {
  return (
    <div className="tab-page state-page" role="status">
      <div className="spinner" aria-hidden="true" />
      <p className="state-text">{label}</p>
    </div>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="tab-page state-page">
      <div className="state-card">
        <h2>불러오지 못했어요</h2>
        <p role="alert">{message}</p>
        <button type="button" className="btn btn-soft" onClick={onRetry}>
          <IconRefresh width={18} height={18} /> 다시 시도
        </button>
      </div>
    </div>
  );
}

interface BlockedViewProps {
  email: string;
  inactive: boolean;
  onSignOut: () => void;
}

export function BlockedView({ email, inactive, onSignOut }: BlockedViewProps) {
  return (
    <div className="tab-page state-page">
      <section className="state-card">
        <div className="state-icon" aria-hidden="true">
          <IconLock width={26} height={26} />
        </div>
        <h2>{inactive ? '비활성화된 스텝 계정입니다' : '등록된 스텝 계정이 아닙니다'}</h2>
        <p>
          <b>{email}</b> 계정은 아직 금산제일교회 아동부 스텝 명단(staff)에 연결되지 않았거나 비활성
          상태입니다.
        </p>
        <p className="muted">
          서기(관리자)에게 스텝 등록과 로그인 계정 연결(<code>user_id</code>)을 요청하세요.
        </p>
        <button type="button" className="btn btn-soft" onClick={onSignOut}>
          다른 계정으로 로그인
        </button>
      </section>
    </div>
  );
}
