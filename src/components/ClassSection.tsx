import { classDefBySlug } from '../lib/rainbow';
import type { AttendanceRow, AttendanceStatus, ClassRow, StaffRow, StudentRow } from '../lib/types';
import type { AttendanceSummary } from '../lib/stats';
import { Avatar } from './Avatar';
import { EmptyRoster } from './EmptyRoster';
import { StudentCard } from './StudentCard';

interface ClassSectionProps {
  cls: ClassRow;
  teachers: StaffRow[];
  students: StudentRow[];
  attendanceByStudent: Map<string, AttendanceRow>;
  photoUrls: Record<string, string>;
  summary: AttendanceSummary | undefined;
  editable: boolean;
  configured: boolean;
  onSetStatus: (studentId: string, status: AttendanceStatus | null) => void;
  onGoAdmin: () => void;
}

export function ClassSection({
  cls,
  teachers,
  students,
  attendanceByStudent,
  photoUrls,
  summary,
  editable,
  configured,
  onSetStatus,
  onGoAdmin,
}: ClassSectionProps) {
  const def = classDefBySlug(cls.slug);
  const shownTeachers = teachers.slice(0, 2);
  const extraTeachers = teachers.length - shownTeachers.length;

  return (
    <section className="class-section" aria-label={cls.name}>
      <div
        className="class-banner"
        style={{
          background: `linear-gradient(135deg, ${def.tintHex} 0%, #FFFFFF 120%)`,
          borderColor: `${def.colorHex}33`,
        }}
      >
        <span className="class-bar" style={{ background: cls.color_hex }} aria-hidden="true" />
        <div className="class-banner-main">
          <div className="class-title-row">
            <h2 style={{ color: def.textHex }}>{cls.name}</h2>
            <span className="class-count">
              출석 {summary?.present ?? 0}명 · 전체 {summary?.enrolled ?? 0}명
            </span>
          </div>
          <div className="class-teachers">
            {shownTeachers.length > 0 ? (
              shownTeachers.map((t) => (
                <span key={t.id} className="teacher-chip">
                  <Avatar
                    name={t.name}
                    photoUrl={photoUrls[t.photo_path ?? '']}
                    tintHex={def.tintHex}
                    textHex={def.textHex}
                    size={24}
                  />
                  <span>{t.name}</span>
                </span>
              ))
            ) : (
              <span className="teacher-empty">담당 교사 미배정</span>
            )}
            {extraTeachers > 0 && <span className="teacher-more">+{extraTeachers}명</span>}
          </div>
        </div>
      </div>

      {students.length === 0 ? (
        <EmptyRoster configured={configured} onGoAdmin={onGoAdmin} compact={configured} />
      ) : (
        <div className="student-grid">
          {students.map((student) => {
            const row = attendanceByStudent.get(student.id);
            return (
              <StudentCard
                key={student.id}
                student={student}
                cls={cls}
                status={row?.status}
                photoUrl={photoUrls[student.photo_path ?? '']}
                disabled={!editable}
                onSetStatus={(status) => onSetStatus(student.id, status)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

