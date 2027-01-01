export type ClassSlug = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'indigo' | 'violet';

export type StaffRole = 'admin' | 'teacher' | 'pastor' | 'director' | 'staff';

export type AttendanceStatus = 'present' | 'late' | 'absent';

export interface ClassRow {
  id: string;
  slug: ClassSlug;
  name: string;
  color_hex: string;
  sort_order: number;
  target_size: number;
}

export interface StaffRow {
  id: string;
  user_id: string | null;
  name: string;
  role: StaffRole;
  class_id: string | null;
  photo_path: string | null;
  phone_note: string | null;
  is_active: boolean;
  created_at: string;
}

export interface StudentRow {
  id: string;
  name: string;
  class_id: string;
  photo_path: string | null;
  memo: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRow {
  id: string;
  attendance_date: string;
  student_id: string;
  status: AttendanceStatus;
  note: string | null;
  checked_by: string | null;
  updated_at: string;
}
