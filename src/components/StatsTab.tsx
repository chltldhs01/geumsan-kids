import { useMemo } from 'react';
import {
  attendanceCsvFilename,
  buildAttendanceCsv,
  type AttendanceExportRow,
} from '../lib/csv';
import {
  formatDateLabel,
  formatYearMonth,
  monthBounds,
  shiftMonth,
} from '../lib/date';
import { classDefBySlug } from '../lib/rainbow';
import { buildMonthlyHistory, countInRange, summarizeAttendance } from '../lib/stats';
import type { AttendanceRow, ClassRow, StudentRow } from '../lib/types';
import { DateBar } from './DateBar';
import { IconChevronLeft, IconChevronRight, IconDownload } from './Icons';
import type { ToastTone } from './Toast';

interface StatsTabProps {
  classes: ClassRow[];
  students: StudentRow[];
  attendance: AttendanceRow[];
  selectedDate: string;
  onSelectDate: (next: string) => void;
  year: number;
  month: number;
  onChangeMonth: (next: { year: number; month: number }) => void;
  notify: (message: string, tone?: ToastTone) => void;
}

export function StatsTab({
  classes,
  students,
  attendance,
  selectedDate,
  onSelectDate,
  year,
  month,
  onChangeMonth,
  notify,
}: StatsTabProps) {
  const summary = useMemo(
    () => summarizeAttendance(classes, students, attendance, selectedDate),
    [classes, students, attendance, selectedDate],
  );
  const total = summary.total;

  const history = useMemo(
    () => buildMonthlyHistory(classes, students, attendance, year, month),
    [classes, students, attendance, year, month],
  );

  const range = useMemo(() => monthBounds(year, month), [year, month]);
  const monthRecordCount = useMemo(
    () => countInRange(attendance, range.start, range.end),
    [attendance, range],
  );

  const onDownloadCsv = () => {
    const classById = new Map(classes.map((c) => [c.id, c]));
    const studentById = new Map(students.map((s) => [s.id, s]));
    const rows: AttendanceExportRow[] = [];
    for (const a of attendance) {
      if (a.attendance_date < range.start || a.attendance_date > range.end) continue;
      const st = studentById.get(a.student_id);
      if (!st) continue;
      const cls = classById.get(st.class_id);
      rows.push({
        attendance: a,
        studentName: st.name,
        className: cls?.name ?? '알 수 없음',
        classSortOrder: cls?.sort_order ?? 99,
      });
    }
    const csv = buildAttendanceCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attendanceCsvFilename(year, month);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (rows.length > 0) {
      notify(`${month}월 출석 ${rows.length}건을 CSV로 저장했어요.`, 'success');
    } else {
      notify('이 달에는 기록이 없어 헤더만 있는 빈 CSV를 저장했어요.', 'info');
    }
  };

  return (
    <div className="tab-page stats-page">
      <section className="panel date-panel">
        <DateBar date={selectedDate} onChange={onSelectDate} compact />
      </section>

      <section className="hero-card" aria-label="전체 출석 요약">
        <div className="hero-top">
          <div>
            <p className="hero-eyebrow">{formatDateLabel(selectedDate)} 예배</p>
            <h2 className="hero-title">전체 출석 현황</h2>
          </div>
          <div className="hero-rate">
            <span className="hero-rate-num">
              {total.rate}
              <small>%</small>
            </span>
            <span className="hero-rate-label">출석률</span>
          </div>
        </div>
        <div className="hero-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(100, total.rate)}%` }} />
        </div>
        <div className="hero-stats">
          <div className="hero-stat">
            <i className="dot dot-present" />
            <b>{total.present}</b>
            <small>출석</small>
          </div>
          <div className="hero-stat">
            <i className="dot dot-late" />
            <b>{total.late}</b>
            <small>지각</small>
          </div>
          <div className="hero-stat">
            <i className="dot dot-absent" />
            <b>{total.absent}</b>
            <small>결석</small>
          </div>
          <div className="hero-stat">
            <i className="dot dot-none" />
            <b>{total.unchecked}</b>
            <small>미체크</small>
          </div>
          <div className="hero-stat hero-stat-total">
            <b>{total.enrolled}</b>
            <small>재적</small>
          </div>
        </div>
      </section>

      <section aria-label="반별 출석 요약">
        <h2 className="section-title">반별 요약</h2>
        <div className="class-summary-grid">
          {summary.byClass.map((c) => {
            const def = classDefBySlug(c.slug ?? 'red');
            return (
              <article key={c.classId ?? c.name} className="class-summary-card" style={{ borderTopColor: c.colorHex }}>
                <div className="cs-head">
                  <span className="dot" style={{ background: c.colorHex }} />
                  <h3 style={{ color: def.textHex }}>{c.name}</h3>
                  <span className="cs-rate">{c.rate}%</span>
                </div>
                <div className="cs-bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, c.rate)}%`, background: c.colorHex }} />
                </div>
                <div className="cs-nums">
                  <span>
                    <i className="dot dot-present" />출석 {c.present}
                  </span>
                  <span>
                    <i className="dot dot-late" />지각 {c.late}
                  </span>
                  <span>
                    <i className="dot dot-absent" />결석 {c.absent}
                  </span>
                  <span>
                    <i className="dot dot-none" />미체크 {c.unchecked}
                  </span>
                </div>
                <p className="cs-foot">{c.enrolled > 0 ? `재적 ${c.enrolled}명` : '등록된 학생 없음'}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="history-section" aria-label="월별 출석 히스토리">
        <div className="section-head">
          <h2 className="section-title">월별 출석 히스토리</h2>
          <div className="month-nav" role="group" aria-label="월 이동">
            <button
              type="button"
              className="date-nav date-nav-sm"
              onClick={() => onChangeMonth(shiftMonth(year, month, -1))}
              aria-label="이전 달"
            >
              <IconChevronLeft width={18} height={18} />
            </button>
            <span className="month-label">{formatYearMonth(year, month)}</span>
            <button
              type="button"
              className="date-nav date-nav-sm"
              onClick={() => onChangeMonth(shiftMonth(year, month, 1))}
              aria-label="다음 달"
            >
              <IconChevronRight width={18} height={18} />
            </button>
          </div>
        </div>

        <div className="history-card">
          <div className="table-scroll" tabIndex={0} aria-label="주일별 반별 출석 표 (가로로 스크롤)">
            <table className="history-table">
              <thead>
                <tr>
                  <th className="sticky-col" scope="col">
                    주일
                  </th>
                  {classes.map((cls) => (
                    <th key={cls.id} scope="col">
                      <span className="th-dot" style={{ background: cls.color_hex }} />
                      {cls.name.replace(/반$/, '')}
                    </th>
                  ))}
                  <th scope="col">전체</th>
                </tr>
              </thead>
              <tbody>
                {history.map((row) => (
                  <tr key={row.date} className={row.date === selectedDate ? 'is-selected' : undefined}>
                    <th className="sticky-col" scope="row">
                      {row.label}
                    </th>
                    {classes.map((cls) => {
                      const cell = row.cells[cls.id];
                      return (
                        <td key={cls.id}>
                          {cell?.recorded ? `${cell.present}/${cell.enrolled}` : <span className="none-dash">–</span>}
                        </td>
                      );
                    })}
                    <td className="cell-total">
                      {row.total.recorded ? (
                        `${row.total.present}/${row.total.enrolled}`
                      ) : (
                        <span className="none-dash">–</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="table-caption">
            셀은 <b>출석/재적</b> 인원 · 기록이 없는 주일은 <b>–</b> · 이번 달 기록 {monthRecordCount}건
          </p>
          <button type="button" className="btn btn-secondary btn-block" onClick={onDownloadCsv}>
            <IconDownload />
            {formatYearMonth(year, month)} 출석 CSV 다운로드
          </button>
          <p className="csv-note">엑셀 한글 깨짐 방지(UTF-8 BOM) 포함</p>
        </div>
      </section>
    </div>
  );
}
