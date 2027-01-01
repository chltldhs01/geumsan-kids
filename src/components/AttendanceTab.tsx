import { useMemo } from 'react';
import { summarizeAttendance } from '../lib/stats';
import type { AttendanceRow, AttendanceStatus, ClassRow, StaffRow, StudentRow } from '../lib/types';
import { ClassSection } from './ClassSection';
import { EmptyRoster } from './EmptyRoster';

interface AttendanceTabProps {
  configured: boolean;
  classes: ClassRow[];
  staff: StaffRow[];
  students: StudentRow[];
  attendance: AttendanceRow[];
  photoUrls: Record<string, string>;
  selectedDate: string;
  activeClassId: 'all' | string;
  editable: boolean;
  onSetStatus: (studentId: string, status: AttendanceStatus | null) => void;
  onGoAdmin: () => void;
}

export function AttendanceTab({
  configured,
  classes,
  staff,
  students,
  attendance,
  photoUrls,
  selectedDate,
  activeClassId,
  editable,
  onSetStatus,
  onGoAdmin,
}: AttendanceTabProps) {
  const activeStudents = useMemo(() => students.filter((s) => s.is_active), [students]);

  const { byClass, total } = useMemo(
    () => summarizeAttendance(classes, activeStudents, attendance, selectedDate),
    [classes, activeStudents, attendance, selectedDate],
  );
  const summaryByClass = useMemo(() => new Map(byClass.map((c) => [c.classId, c])), [byClass]);

  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRow>();
    for (const row of attendance) {
      if (row.attendance_date === selectedDate) map.set(row.student_id, row);
    }
    return map;
  }, [attendance, selectedDate]);

  const teachersByClass = useMemo(() => {
    const map = new Map<string, StaffRow[]>();
    for (const member of staff) {
      if (!member.is_active || member.role !== 'teacher' || !member.class_id) continue;
      const list = map.get(member.class_id) ?? [];
      list.push(member);
      map.set(member.class_id, list);
    }
    return map;
  }, [staff]);

  const studentsByClass = useMemo(() => {
    const map = new Map<string, StudentRow[]>();
    for (const s of activeStudents) {
      const list = map.get(s.class_id) ?? [];
      list.push(s);
      map.set(s.class_id, list);
    }
    return map;
  }, [activeStudents]);

  const visibleClasses =
    activeClassId === 'all' ? classes : classes.filter((c) => c.id === activeClassId);
  const sections = visibleClasses.length > 0 ? visibleClasses : classes;
  const showGlobalEmpty = activeClassId === 'all' && total.enrolled === 0;

  if (showGlobalEmpty) {
    return (
      <div className="tab-page attendance-page">
        <EmptyRoster configured={configured} onGoAdmin={onGoAdmin} />
      </div>
    );
  }

  return (
    <div className="tab-page attendance-page">
      {editable && (
        <p className="attendance-hint">
          학생 사진을 누르면 <b>출석</b>이 한 번에 체크되고, 아래 버튼으로 <b>지각·결석</b>도 바로 바꿀 수 있어요.
        </p>
      )}
      {sections.map((cls) => (
        <ClassSection
          key={cls.id}
          cls={cls}
          teachers={teachersByClass.get(cls.id) ?? []}
          students={studentsByClass.get(cls.id) ?? []}
          attendanceByStudent={attendanceByStudent}
          photoUrls={photoUrls}
          summary={summaryByClass.get(cls.id)}
          editable={editable}
          configured={configured}
          onSetStatus={onSetStatus}
          onGoAdmin={onGoAdmin}
        />
      ))}
    </div>
  );
}
