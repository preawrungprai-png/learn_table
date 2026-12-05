export type DayOfWeek = 0 | 1 | 2 | 3 | 4; // 0=Mon .. 4=Fri

export type PeriodNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type SlotKey = `${DayOfWeek}-${PeriodNumber}`;

export type EducationLevel = 'ปวช.' | 'ปวส.';

export type RoomType = 'lab' | 'lecture' | 'external' | 'any';

export interface Teacher {
  id: string;
  lookupNumber: number;
  name: string;
  degree: string;
  position: string;
  unavailableSlots: SlotKey[];
  homeRoom: {
    groupId: string;
    day: DayOfWeek;
    period: PeriodNumber;
    roomId?: string;
  } | null;
}

export interface StudentGroup {
  id: string;
  name: string;
  shortName: string;
  level: EducationLevel;
  year: 1 | 2 | 3;
  studentCount?: number;
  active: boolean;
  allowedSlots: SlotKey[];
}

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  capacity: number;
  isVirtual?: boolean;
}

export interface CourseAssignment {
  id: string;
  code: string;
  name: string;
  theory: number;
  practice: number;
  credit: number;
  hoursPerWeek: number;
  level: EducationLevel;
  yearLabel: string;
  groupIds: string[];
  isCombined: boolean;
  teacherId: string;
  blockPattern: number[];
  preferredRoomType: RoomType;
  fixedRoomId?: string;
  note?: string;
}

export type BlockKind = 'course' | 'activity' | 'homeroom';

export interface ScheduledBlock {
  id: string;
  assignmentId: string;
  blockIndex: number;
  day: DayOfWeek;
  startPeriod: PeriodNumber;
  duration: number;
  roomId: string;
  teacherId: string;
  groupIds: string[];
  kind: BlockKind;
  code: string;
  title: string;
  note?: string;
  isLocked?: boolean;
}

export type ViolationSeverity = 'hard' | 'soft';

export type ViolationCategory =
  | 'collision_teacher'
  | 'collision_group'
  | 'collision_room'
  | 'lunch_break'
  | 'wednesday_activity'
  | 'teacher_load'
  | 'group_allowed_slot'
  | 'unscheduled'
  | 'teacher_unavailable'
  | 'homeroom';

export interface ConstraintViolation {
  id: string;
  severity: ViolationSeverity;
  category: ViolationCategory;
  message: string;
  day?: DayOfWeek;
  period?: PeriodNumber;
  teacherId?: string;
  groupId?: string;
  roomId?: string;
  assignmentId?: string;
}

export interface Signatory {
  role: string;
  name: string;
}

export interface DepartmentSettings {
  collegeName: string;
  departmentCode: string;
  departmentName: string;
  semester: '1' | '2';
  academicYear: string;
  minTeacherHours: number;
  maxTeacherHours: number;
  activityDay: DayOfWeek;
  activityPeriods: PeriodNumber[];
  lunchPeriods: PeriodNumber[];
  signatories: Signatory[];
}

export interface TimetableState {
  settings: DepartmentSettings;
  teachers: Teacher[];
  groups: StudentGroup[];
  rooms: Room[];
  assignments: CourseAssignment[];
  schedule: ScheduledBlock[];
  updatedAt: string;
}

