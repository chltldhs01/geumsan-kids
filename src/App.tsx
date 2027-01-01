import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AdminPinGate } from './components/AdminPinGate';
import { AdminSetupGuide } from './components/AdminSetupGuide';
import { AttendanceTab } from './components/AttendanceTab';
import { AuthGate, BlockedView, ErrorView, LoadingView } from './components/AuthGate';
import { BottomTabs, type TabKey } from './components/BottomTabs';
import { ClassChips } from './components/ClassChips';
import { ConnectionBadge } from './components/ConnectionBadge';
import { DateBar } from './components/DateBar';
import { IconRainbow, IconRefresh } from './components/Icons';
import { ReadOnlyView } from './components/ReadOnlyView';
import { SetupBanner } from './components/SetupBanner';
import { StatsTab } from './components/StatsTab';
import { Toast, type ToastState, type ToastTone } from './components/Toast';
import { useChurchData } from './hooks/useChurchData';
import { useSession } from './hooks/useSession';
import { backendMode } from './lib/backend';
import { maxDate, minDate, monthBounds, monthOf, nearestSunday } from './lib/date';
import { describeDataError } from './lib/errors';
import { TEMPLATE_CLASSES } from './lib/rainbow';
import { supabase } from './lib/supabase';
import type { AttendanceStatus, StaffRow } from './lib/types';

/** Google Sheets 모드에서 관리자 화면에 보여 줄 가상의 서기 신원 (실제 명단에는 들어가지 않음) */
const SHEETS_ADMIN_IDENTITY: StaffRow = {
  id: 'sheets-admin',
  user_id: null,
  name: '서기(관리자)',
  role: 'admin',
  class_id: null,
  photo_path: null,
  phone_note: null,
  is_active: true,
  created_at: '',
};

function tabFromHash(): TabKey {
  if (typeof window === 'undefined') return 'attendance';
  const h = window.location.hash.replace(/^#\/?/, '');
  return h === 'stats' || h === 'admin' ? h : 'attendance';
}

export default function App() {
  const mode = backendMode;
  const configured = mode !== 'none';
  const { session, ready: authReady } = useSession();

  const [tab, setTab] = useState<TabKey>(() => tabFromHash());
  const [selectedDate, setSelectedDate] = useState<string>(() => nearestSunday(new Date()));
  const [statsMonth, setStatsMonth] = useState<{ year: number; month: number }>(() =>
    monthOf(nearestSunday(new Date())),
  );
  const [activeClassId, setActiveClassId] = useState<'all' | string>('all');
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), tone === 'error' ? 4200 : 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // 선택 날짜 + 통계 월 범위를 아우르는 기간의 출석을 불러온다.
  const monthRange = useMemo(() => monthBounds(statsMonth.year, statsMonth.month), [statsMonth]);
  const windowFrom = minDate(selectedDate, monthRange.start);
  const windowTo = maxDate(selectedDate, monthRange.end);
  const data = useChurchData(session, windowFrom, windowTo);
  const { reload, setAttendanceStatus } = data;

  const me = useMemo(
    () =>
      mode === 'supabase' && session
        ? data.staff.find((s) => s.user_id === session.user.id && s.is_active) ?? null
        : null,
    [mode, data.staff, session],
  );
  const myAnyRow = useMemo(
    () =>
      mode === 'supabase' && session
        ? data.staff.find((s) => s.user_id === session.user.id) ?? null
        : null,
    [mode, data.staff, session],
  );

  // 탭 ↔ URL 해시 동기화 (출석 탭은 루트 경로 '/')
  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const changeTab = useCallback((next: TabKey) => {
    setTab(next);
    const url = next === 'attendance' ? window.location.pathname + window.location.search : `#${next}`;
    window.history.replaceState(null, '', url);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    try {
      await supabase.auth.signOut();
    } catch {
      // 이미 로그아웃 상태여도 화면에는 영향 없음
    }
  }, []);

  const classes = configured ? data.classes : TEMPLATE_CLASSES;
  const students = configured ? data.students : [];
  const attendance = configured ? data.attendance : [];

  // 선택해 둔 반이 사라지면 전체로 되돌린다.
  useEffect(() => {
    if (activeClassId !== 'all' && classes.length > 0 && !classes.some((c) => c.id === activeClassId)) {
      setActiveClassId('all');
    }
  }, [activeClassId, classes]);

  const handleSetStatus = useCallback(
    async (studentId: string, status: AttendanceStatus | null) => {
      try {
        await setAttendanceStatus(selectedDate, studentId, status);
      } catch (e) {
        notify(describeDataError(e), 'error');
      }
    },
    [setAttendanceStatus, selectedDate, notify],
  );

  const handleStatsDate = useCallback(
    (next: string) => {
      setSelectedDate(next);
      const m = monthOf(next);
      setStatsMonth((prev) => (prev.year === m.year && prev.month === m.month ? prev : m));
    },
    [],
  );

  const goAdmin = useCallback(() => changeTab('admin'), [changeTab]);

  const topBarReady =
    mode === 'none'
      ? true
      : mode === 'sheets'
        ? data.baseLoaded && data.classes.length > 0
        : Boolean(session) && data.baseLoaded && Boolean(me) && data.classes.length > 0;
  const showSubHeader = tab === 'attendance' && topBarReady;

  let content: ReactNode;
  if (mode === 'none') {
    if (tab === 'attendance') {
      content = (
        <AttendanceTab
          configured={false}
          classes={TEMPLATE_CLASSES}
          staff={[]}
          students={[]}
          attendance={[]}
          photoUrls={{}}
          selectedDate={selectedDate}
          activeClassId={activeClassId}
          editable={false}
          onSetStatus={() => undefined}
          onGoAdmin={goAdmin}
        />
      );
    } else if (tab === 'stats') {
      content = (
        <StatsTab
          classes={TEMPLATE_CLASSES}
          students={[]}
          attendance={[]}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          year={statsMonth.year}
          month={statsMonth.month}
          onChangeMonth={setStatsMonth}
          notify={notify}
        />
      );
    } else {
      content = <AdminSetupGuide />;
    }
  } else if (mode === 'sheets') {
    if (!data.baseLoaded) {
      content = data.error ? (
        <ErrorView message={data.error} onRetry={reload} />
      ) : (
        <LoadingView label="명단을 불러오는 중…" />
      );
    } else if (data.classes.length === 0) {
      content = (
        <ErrorView
          message={
            data.error ??
            '무지개 7반 정보를 불러오지 못했습니다. Apps Script 편집기에서 initSheets() 를 실행했는지 확인해 주세요.'
          }
          onRetry={reload}
        />
      );
    } else if (tab === 'attendance') {
      content = (
        <AttendanceTab
          configured
          classes={data.classes}
          staff={data.staff}
          students={data.students}
          attendance={data.attendance}
          photoUrls={data.photoUrls}
          selectedDate={selectedDate}
          activeClassId={activeClassId}
          editable
          onSetStatus={handleSetStatus}
          onGoAdmin={goAdmin}
        />
      );
    } else if (tab === 'stats') {
      content = (
        <StatsTab
          classes={data.classes}
          students={data.students}
          attendance={data.attendance}
          selectedDate={selectedDate}
          onSelectDate={handleStatsDate}
          year={statsMonth.year}
          month={statsMonth.month}
          onChangeMonth={setStatsMonth}
          notify={notify}
        />
      );
    } else if (!data.adminUnlocked) {
      content = <AdminPinGate data={data} notify={notify} />;
    } else {
      content = (
        <AdminDashboard
          data={data}
          classes={data.classes}
          me={SHEETS_ADMIN_IDENTITY}
          email=""
          currentUserId={null}
          notify={notify}
          onSignOut={data.adminLogout}
          signOutLabel="관리자 잠금"
        />
      );
    }
  } else if (!authReady) {
    content = <LoadingView label="로그인 확인 중…" />;
  } else if (!session) {
    content = <AuthGate tab={tab} />;
  } else if (!data.baseLoaded) {
    content = data.error ? (
      <ErrorView message={data.error} onRetry={reload} />
    ) : (
      <LoadingView label="명단을 불러오는 중…" />
    );
  } else if (!me) {
    content = data.error ? (
      <ErrorView message={data.error} onRetry={reload} />
    ) : (
      <BlockedView
        email={session.user.email ?? ''}
        inactive={Boolean(myAnyRow && !myAnyRow.is_active)}
        onSignOut={() => void signOut()}
      />
    );
  } else if (data.classes.length === 0) {
    content = (
      <ErrorView
        message={data.error ?? '무지개 7반 정보를 불러오지 못했습니다. supabase/schema.sql 을 실행했는지 확인해 주세요.'}
        onRetry={reload}
      />
    );
  } else if (tab === 'attendance') {
    content = (
      <AttendanceTab
        configured
        classes={data.classes}
        staff={data.staff}
        students={data.students}
        attendance={data.attendance}
        photoUrls={data.photoUrls}
        selectedDate={selectedDate}
        activeClassId={activeClassId}
        editable
        onSetStatus={handleSetStatus}
        onGoAdmin={goAdmin}
      />
    );
  } else if (tab === 'stats') {
    content = (
      <StatsTab
        classes={data.classes}
        students={data.students}
        attendance={data.attendance}
        selectedDate={selectedDate}
        onSelectDate={handleStatsDate}
        year={statsMonth.year}
        month={statsMonth.month}
        onChangeMonth={setStatsMonth}
        notify={notify}
      />
    );
  } else if (!me || me.role !== 'admin') {
    content = (
      <ReadOnlyView
        me={me}
        email={session.user.email ?? ''}
        classes={data.classes}
        staff={data.staff}
        students={data.students}
        photoUrls={data.photoUrls}
        onSignOut={() => void signOut()}
      />
    );
  } else {
    content = (
      <AdminDashboard
        data={data}
        classes={data.classes}
        me={me}
        email={session.user.email ?? ''}
        currentUserId={session.user.id}
        notify={notify}
        onSignOut={() => void signOut()}
      />
    );
  }

  const showErrorBanner =
    configured &&
    data.baseLoaded &&
    Boolean(data.error) &&
    (mode === 'sheets' ? data.classes.length > 0 : Boolean(session) && Boolean(me));

  return (
    <div className="app">
      <header className={`top-chrome ${showSubHeader ? 'has-subbar' : ''}`}>
        <div className="brand-row">
          <div className="brand">
            <IconRainbow width={36} height={36} className="brand-logo" />
            <div className="brand-text">
              <h1>금산제일교회 아동부</h1>
              <p>출석관리</p>
            </div>
          </div>
          <div className="brand-actions">
            <ConnectionBadge
              mode={mode}
              connection={data.connection}
              hasSession={Boolean(session)}
              baseLoaded={data.baseLoaded}
              isStaff={Boolean(me)}
              lastSyncedAt={data.lastSyncedAt}
            />
            {configured && (
              <button
                type="button"
                className={`icon-btn refresh-btn ${data.refreshing ? 'is-spinning' : ''}`}
                aria-label="지금 새로고침"
                title="지금 동기화"
                onClick={reload}
                disabled={data.refreshing || (mode === 'supabase' && !session)}
              >
                <IconRefresh width={18} height={18} />
              </button>
            )}
          </div>
        </div>
        {showSubHeader && (
          <div className="sub-header">
            <DateBar date={selectedDate} onChange={setSelectedDate} compact />
            <ClassChips
              classes={classes}
              active={activeClassId}
              onSelect={setActiveClassId}
              students={students}
              attendance={attendance}
              date={selectedDate}
            />
          </div>
        )}
      </header>

      <main className="app-main">
        {!configured && <SetupBanner />}
        {showErrorBanner && (
          <div className="error-banner" role="alert">
            <span>{data.error}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>
              <IconRefresh width={15} height={15} /> 다시 시도
            </button>
          </div>
        )}
        {content}
      </main>

      <BottomTabs active={tab} onChange={changeTab} />
      <Toast toast={toast} />
    </div>
  );
}
