import { DAYS, makeSlotKey } from '../data/excelSeed';
import type {
  ConstraintViolation,
  CourseAssignment,
  DayOfWeek,
  DepartmentSettings,
  PeriodNumber,
  ScheduledBlock,
  StudentGroup,
  Teacher,
  TimetableState,
} from '../types/timetable';

export interface SolverResult {
  schedule: ScheduledBlock[];
  violations: ConstraintViolation[];
  unscheduledAssignments: {
    assignmentId: string;
    blockIndex: number;
    duration: number;
    code: string;
    title: string;
  }[];
  stats: {
    totalCourseBlocks: number;
    scheduledCourseBlocks: number;
    homeroomsRequested: number;
    homeroomsScheduled: number;
    softPenalty: number;
    durationMs: number;
  };
}

interface PendingTask {
  id: string;
  assignment: CourseAssignment;
  blockIndex: number;
  duration: number;
}

function periodsOf(start: PeriodNumber, duration: number): PeriodNumber[] {
  const res: PeriodNumber[] = [];
  for (let i = 0; i < duration; i++) {
    res.push((start + i) as PeriodNumber);
  }
  return res;
}

function isActivitySlot(
  day: DayOfWeek,
  period: PeriodNumber,
  settings: DepartmentSettings
): boolean {
  return day === settings.activityDay && settings.activityPeriods.includes(period);
}

/**
 * Generates the fixed Wednesday activity blocks for all active student groups.
 */
export function buildActivityBlocks(
  groups: StudentGroup[],
  settings: DepartmentSettings
): ScheduledBlock[] {
  const activeGroups = groups.filter((g) => g.active);
  if (activeGroups.length === 0 || settings.activityPeriods.length === 0) return [];
  const sortedPeriods = [...settings.activityPeriods].sort((a, b) => a - b);
  const startPeriod = sortedPeriods[0];
  const duration = sortedPeriods.length;

  return activeGroups.map((g) => ({
    id: `act-${g.id}`,
    assignmentId: `activity-${g.id}`,
    blockIndex: 0,
    day: settings.activityDay,
    startPeriod,
    duration,
    roomId: 'ACTIVITY',
    teacherId: 'ACTIVITY',
    groupIds: [g.id],
    kind: 'activity',
    code: '30000-2002',
    title: 'กิจกรรมองค์การวิชาชีพ / กิจกรรมแผนก',
    isLocked: true,
  }));
}

/**
 * Computes weekly teaching, homeroom, and activity hours per teacher.
 */
export function computeTeacherHours(
  teachers: Teacher[],
  assignments: CourseAssignment[],
  schedule: ScheduledBlock[]
): Record<
  string,
  {
    assignedCourseHours: number;
    scheduledCourseHours: number;
    homeroomHours: number;
  }
> {
  const result: Record<
    string,
    {
      assignedCourseHours: number;
      scheduledCourseHours: number;
      homeroomHours: number;
    }
  > = {};

  for (const t of teachers) {
    result[t.id] = {
      assignedCourseHours: 0,
      scheduledCourseHours: 0,
      homeroomHours: 0,
    };
  }

  for (const a of assignments) {
    if (result[a.teacherId]) {
      result[a.teacherId].assignedCourseHours += a.hoursPerWeek;
    }
  }

  for (const b of schedule) {
    if (b.kind === 'course' && result[b.teacherId]) {
      result[b.teacherId].scheduledCourseHours += b.duration;
    } else if (b.kind === 'homeroom' && result[b.teacherId]) {
      result[b.teacherId].homeroomHours += b.duration;
    }
  }

  return result;
}

/**
 * Checks all Hard & Soft constraints on a given TimetableState.
 */
export function validateTimetable(state: TimetableState): ConstraintViolation[] {
  const { settings, teachers, groups, rooms, assignments, schedule } = state;
  const violations: ConstraintViolation[] = [];

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  // Track occupancy for collision detection
  const teacherOcc = new Map<string, ScheduledBlock[]>();
  const groupOcc = new Map<string, ScheduledBlock[]>();
  const roomOcc = new Map<string, ScheduledBlock[]>();

  for (const block of schedule) {
    if (block.startPeriod < 1 || block.startPeriod + block.duration - 1 > 11) {
      violations.push({
        id: `bounds-${block.id}`,
        severity: 'hard',
        category: 'group_allowed_slot',
        message: `${block.code} (${block.title}) อยู่นอกช่วงคาบ 1–11`,
        day: block.day,
        period: block.startPeriod,
        assignmentId: block.assignmentId,
      });
      continue;
    }

    const ps = periodsOf(block.startPeriod, block.duration);
    for (const p of ps) {
      const slot = makeSlotKey(block.day, p);

      // Wednesday activity reservation check
      if (block.kind !== 'activity' && isActivitySlot(block.day, p, settings)) {
        violations.push({
          id: `wed-act-${block.id}-${p}`,
          severity: 'hard',
          category: 'wednesday_activity',
          message: `${block.code} ทับช่วงกิจกรรมวันพุธ คาบ ${p}`,
          day: block.day,
          period: p,
          assignmentId: block.assignmentId,
        });
      }

      if (block.kind !== 'activity') {
        // Teacher occupancy
        if (block.teacherId && block.teacherId !== 'ACTIVITY') {
          const tKey = `${block.teacherId}:${slot}`;
          const list = teacherOcc.get(tKey) ?? [];
          list.push(block);
          teacherOcc.set(tKey, list);

          // Soft: Teacher unavailable
          const teacher = teacherMap.get(block.teacherId);
          if (teacher && teacher.unavailableSlots.includes(slot)) {
            violations.push({
              id: `unavail-${block.id}-${p}`,
              severity: 'soft',
              category: 'teacher_unavailable',
              message: `${teacher.name} ไม่สะดวกสอนในวัน${DAYS[block.day].shortLabel} คาบ ${p} (${block.code})`,
              day: block.day,
              period: p,
              teacherId: teacher.id,
              assignmentId: block.assignmentId,
            });
          }
        }

        // Room occupancy
        if (block.roomId && block.roomId !== 'ACTIVITY' && block.roomId !== 'NONE') {
          const room = roomMap.get(block.roomId);
          if (!room?.isVirtual) {
            const rKey = `${block.roomId}:${slot}`;
            const list = roomOcc.get(rKey) ?? [];
            list.push(block);
            roomOcc.set(rKey, list);
          }
        }
      }

      // Group occupancy + allowed slots
      for (const gid of block.groupIds) {
        const gKey = `${gid}:${slot}`;
        const list = groupOcc.get(gKey) ?? [];
        list.push(block);
        groupOcc.set(gKey, list);

        const grp = groupMap.get(gid);
        if (
          grp &&
          grp.active &&
          block.kind !== 'activity' &&
          !grp.allowedSlots.includes(slot)
        ) {
          violations.push({
            id: `gslot-${block.id}-${gid}-${p}`,
            severity: 'hard',
            category: 'group_allowed_slot',
            message: `กลุ่ม ${grp.shortName} ไม่เปิดเรียนในวัน${DAYS[block.day].shortLabel} คาบ ${p} (${block.code})`,
            day: block.day,
            period: p,
            groupId: gid,
            assignmentId: block.assignmentId,
          });
        }
      }
    }
  }

  // Report collisions
  for (const [key, list] of teacherOcc.entries()) {
    if (list.length > 1) {
      const [tid, slot] = key.split(':');
      const [d, p] = slot.split('-').map(Number);
      const t = teacherMap.get(tid);
      violations.push({
        id: `tcol-${key}`,
        severity: 'hard',
        category: 'collision_teacher',
        message: `ครูชนกัน: ${t?.name ?? tid} วัน${DAYS[d].shortLabel} คาบ ${p} (${list.map((b) => b.code).join(' / ')})`,
        day: d as DayOfWeek,
        period: p as PeriodNumber,
        teacherId: tid,
      });
    }
  }

  for (const [key, list] of groupOcc.entries()) {
    if (list.length > 1) {
      const [gid, slot] = key.split(':');
      const [d, p] = slot.split('-').map(Number);
      const g = groupMap.get(gid);
      violations.push({
        id: `gcol-${key}`,
        severity: 'hard',
        category: 'collision_group',
        message: `กลุ่มเรียนชนกัน: ${g?.shortName ?? gid} วัน${DAYS[d].shortLabel} คาบ ${p} (${list.map((b) => b.code).join(' / ')})`,
        day: d as DayOfWeek,
        period: p as PeriodNumber,
        groupId: gid,
      });
    }
  }

  for (const [key, list] of roomOcc.entries()) {
    if (list.length > 1) {
      const [rid, slot] = key.split(':');
      const [d, p] = slot.split('-').map(Number);
      const r = roomMap.get(rid);
      violations.push({
        id: `rcol-${key}`,
        severity: 'hard',
        category: 'collision_room',
        message: `ห้องเรียนชนกัน: ${r?.name ?? rid} วัน${DAYS[d].shortLabel} คาบ ${p} (${list.map((b) => b.code).join(' / ')})`,
        day: d as DayOfWeek,
        period: p as PeriodNumber,
        roomId: rid,
      });
    }
  }

  // Lunch break check per active group per day (must have at least 1 free period in {4, 5})
  const [pA, pB] = settings.lunchPeriods;
  for (const grp of groups) {
    if (!grp.active) continue;
    for (const d of DAYS) {
      const occA = (groupOcc.get(`${grp.id}:${makeSlotKey(d.id, pA)}`)?.length ?? 0) > 0;
      const occB = (groupOcc.get(`${grp.id}:${makeSlotKey(d.id, pB)}`)?.length ?? 0) > 0;
      if (occA && occB) {
        violations.push({
          id: `lunch-${grp.id}-${d.id}`,
          severity: 'hard',
          category: 'lunch_break',
          message: `กลุ่ม ${grp.shortName} วัน${d.shortLabel} ไม่มีคาบพัก (เรียนติดทั้งคาบ ${pA} และ ${pB})`,
          day: d.id,
          groupId: grp.id,
        });
      }
    }
  }

  // Teacher weekly load check (18 - 50 periods)
  const hoursMap = computeTeacherHours(teachers, assignments, schedule);
  for (const t of teachers) {
    const h = hoursMap[t.id];
    const basis = h.assignedCourseHours;
    if (basis < settings.minTeacherHours || basis > settings.maxTeacherHours) {
      violations.push({
        id: `tload-${t.id}`,
        severity: 'hard',
        category: 'teacher_load',
        message: `${t.name} มีภาระงานสอน ${basis} คาบ/สัปดาห์ (เกณฑ์ ${settings.minTeacherHours}–${settings.maxTeacherHours} คาบ)`,
        teacherId: t.id,
      });
    }
  }

  // Unscheduled course blocks check
  for (const a of assignments) {
    const activeGroups = a.groupIds.filter((gid) => groupMap.get(gid)?.active);
    if (activeGroups.length === 0) continue;
    for (let idx = 0; idx < a.blockPattern.length; idx++) {
      const found = schedule.some(
        (b) => b.kind === 'course' && b.assignmentId === a.id && b.blockIndex === idx
      );
      if (!found) {
        violations.push({
          id: `unsched-${a.id}-${idx}`,
          severity: 'hard',
          category: 'unscheduled',
          message: `ยังไม่ได้จัดลงตาราง: ${a.code} ${a.name} (ช่วงที่ ${idx + 1}: ${a.blockPattern[idx]} คาบ)`,
          assignmentId: a.id,
        });
      }
    }
  }

  // Soft: Homeroom check
  for (const t of teachers) {
    if (!t.homeRoom) continue;
    const hrBlock = schedule.find(
      (b) => b.kind === 'homeroom' && b.teacherId === t.id
    );
    if (!hrBlock) {
      const grp = groupMap.get(t.homeRoom.groupId);
      violations.push({
        id: `hr-miss-${t.id}`,
        severity: 'soft',
        category: 'homeroom',
        message: `ไม่สามารถจัด Home Room ของ ${t.name} (${grp?.shortName ?? ''}) วัน${DAYS[t.homeRoom.day].shortLabel} คาบ ${t.homeRoom.period} ได้`,
        teacherId: t.id,
        day: t.homeRoom.day,
        period: t.homeRoom.period,
      });
    }
  }

  return violations;
}

/**
 * Auto-schedules all CourseAssignments (+ Wednesday Activity + Soft Home Room).
 * Preserves any blocks with `isLocked === true` (except auto-rebuilt activity blocks).
 */
export function autoScheduleTimetable(state: TimetableState): SolverResult {
  const t0 = performance.now();
  const { settings, teachers, groups, rooms, assignments } = state;

  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  // 1. Fixed Wednesday Activity blocks
  const activityBlocks = buildActivityBlocks(groups, settings);

  // 2. Keep user-locked course blocks
  const lockedCourseBlocks = state.schedule.filter(
    (b) => b.kind === 'course' && b.isLocked
  );

  // 3. Build pending tasks from assignments (skip already locked blocks)
  const pendingTasks: PendingTask[] = [];
  for (const a of assignments) {
    const activeGroupIds = a.groupIds.filter((gid) => groupMap.get(gid)?.active);
    if (activeGroupIds.length === 0) continue;

    for (let idx = 0; idx < a.blockPattern.length; idx++) {
      const dur = a.blockPattern[idx];
      if (dur <= 0) continue;
      const isAlreadyLocked = lockedCourseBlocks.some(
        (b) => b.assignmentId === a.id && b.blockIndex === idx
      );
      if (!isAlreadyLocked) {
        pendingTasks.push({
          id: `${a.id}__${idx}`,
          assignment: { ...a, groupIds: activeGroupIds },
          blockIndex: idx,
          duration: dur,
        });
      }
    }
  }

  // Compute constraint difficulty score for MRV ordering
  const groupAllowedCount = new Map<string, number>();
  for (const g of groups) {
    groupAllowedCount.set(g.id, g.allowedSlots.length);
  }
  const teacherLoadMap = new Map<string, number>();
  const groupLoadMap = new Map<string, number>();
  for (const a of assignments) {
    teacherLoadMap.set(
      a.teacherId,
      (teacherLoadMap.get(a.teacherId) ?? 0) + a.hoursPerWeek
    );
    for (const gid of a.groupIds) {
      groupLoadMap.set(gid, (groupLoadMap.get(gid) ?? 0) + a.hoursPerWeek);
    }
  }

  function taskDifficulty(t: PendingTask): number {
    const minGroupSlots = Math.min(
      ...t.assignment.groupIds.map((gid) => groupAllowedCount.get(gid) ?? 55)
    );
    const maxGroupLoad = Math.max(
      ...t.assignment.groupIds.map((gid) => groupLoadMap.get(gid) ?? 0)
    );
    const tLoad = teacherLoadMap.get(t.assignment.teacherId) ?? 0;
    const fixedRoomBonus = t.assignment.fixedRoomId ? 30 : 0;
    const combinedBonus = t.assignment.groupIds.length > 1 ? 15 : 0;
    return (
      maxGroupLoad * 4 +
      t.duration * 25 +
      (60 - minGroupSlots) * 2 +
      tLoad +
      fixedRoomBonus +
      combinedBonus
    );
  }

  // Helper to run one randomized greedy+backtracking pass
  function runPass(
    seedOffset: number,
    includeHomerooms: boolean
  ): {
    placed: ScheduledBlock[];
    unscheduled: PendingTask[];
    softPenalty: number;
  } {
    const teacherBusy = new Set<string>();
    const groupBusy = new Set<string>();
    const roomBusy = new Set<string>();
    const groupDayLunch = new Map<string, { pA: boolean; pB: boolean }>();
    const assignmentDays = new Map<string, Set<DayOfWeek>>();
    const groupDayCount = new Map<string, number>();

    const [lunchA, lunchB] = settings.lunchPeriods;
    const placed: ScheduledBlock[] = [...activityBlocks, ...lockedCourseBlocks];

    const markSlot = (
      block: ScheduledBlock,
      add: boolean
    ) => {
      for (const p of periodsOf(block.startPeriod, block.duration)) {
        const slot = makeSlotKey(block.day, p);
        if (block.kind !== 'activity') {
          if (block.teacherId) {
            const k = `${block.teacherId}:${slot}`;
            if (add) teacherBusy.add(k);
            else teacherBusy.delete(k);
          }
          if (block.roomId && block.roomId !== 'NONE') {
            const room = roomMap.get(block.roomId);
            if (!room?.isVirtual) {
              const k = `${block.roomId}:${slot}`;
              if (add) roomBusy.add(k);
              else roomBusy.delete(k);
            }
          }
        }
        for (const gid of block.groupIds) {
          const gk = `${gid}:${slot}`;
          if (add) groupBusy.add(gk);
          else groupBusy.delete(gk);

          const lKey = `${gid}:${block.day}`;
          const cur = groupDayLunch.get(lKey) ?? { pA: false, pB: false };
          if (p === lunchA) cur.pA = add;
          if (p === lunchB) cur.pB = add;
          groupDayLunch.set(lKey, cur);

          const dcKey = `${gid}:${block.day}`;
          groupDayCount.set(dcKey, (groupDayCount.get(dcKey) ?? 0) + (add ? 1 : -1));
        }
      }
      if (block.kind === 'course') {
        const set = assignmentDays.get(block.assignmentId) ?? new Set();
        if (add) set.add(block.day);
        else set.delete(block.day);
        assignmentDays.set(block.assignmentId, set);
      }
    };

    // Initialize busy sets with activity + locked course blocks
    for (const b of placed) {
      markSlot(b, true);
    }

    const canPlace = (
      day: DayOfWeek,
      startPeriod: PeriodNumber,
      duration: number,
      teacherId: string,
      groupIds: string[],
      roomId: string,
      kind: 'course' | 'homeroom'
    ): boolean => {
      if (startPeriod + duration - 1 > 11) return false;
      const ps = periodsOf(startPeriod, duration);
      const room = roomMap.get(roomId);

      // Check lunch violation per group
      const hitsA = ps.includes(lunchA);
      const hitsB = ps.includes(lunchB);
      if (hitsA && hitsB) return false;

      for (const gid of groupIds) {
        const cur = groupDayLunch.get(`${gid}:${day}`) ?? { pA: false, pB: false };
        if ((hitsA && cur.pB) || (hitsB && cur.pA)) return false;
      }

      for (const p of ps) {
        if (isActivitySlot(day, p, settings)) return false;
        const slot = makeSlotKey(day, p);

        if (teacherId && teacherBusy.has(`${teacherId}:${slot}`)) return false;

        if (roomId && roomId !== 'NONE' && !room?.isVirtual) {
          if (roomBusy.has(`${roomId}:${slot}`)) return false;
        }

        for (const gid of groupIds) {
          if (groupBusy.has(`${gid}:${slot}`)) return false;
          const grp = groupMap.get(gid);
          if (!grp || !grp.active || !grp.allowedSlots.includes(slot)) {
            return false;
          }
        }
      }
      void kind;
      return true;
    };

    const pickRoom = (
      day: DayOfWeek,
      startPeriod: PeriodNumber,
      duration: number,
      assignment: CourseAssignment
    ): { roomId: string; roomPenalty: number } | null => {
      if (assignment.fixedRoomId) {
        const room = roomMap.get(assignment.fixedRoomId);
        if (!room) return null;
        if (room.isVirtual) return { roomId: room.id, roomPenalty: 0 };
        const ps = periodsOf(startPeriod, duration);
        const ok = ps.every(
          (p) => !roomBusy.has(`${room.id}:${makeSlotKey(day, p)}`)
        );
        return ok ? { roomId: room.id, roomPenalty: 0 } : null;
      }

      const ps = periodsOf(startPeriod, duration);
      const candidates = rooms.filter((r) => !r.isVirtual || assignment.preferredRoomType === 'external');
      // Sort preferred type first
      const sorted = [...candidates].sort((a, b) => {
        const aMatch = a.type === assignment.preferredRoomType ? 0 : 1;
        const bMatch = b.type === assignment.preferredRoomType ? 0 : 1;
        return aMatch - bMatch;
      });

      for (const r of sorted) {
        if (r.isVirtual) return { roomId: r.id, roomPenalty: 0 };
        const ok = ps.every(
          (p) => !roomBusy.has(`${r.id}:${makeSlotKey(day, p)}`)
        );
        if (ok) {
          const penalty =
            assignment.preferredRoomType !== 'any' &&
            r.type !== assignment.preferredRoomType
              ? 8
              : 0;
          return { roomId: r.id, roomPenalty: penalty };
        }
      }
      return null;
    };

    // Optionally reserve Soft Homerooms first
    let softPenalty = 0;
    if (includeHomerooms) {
      for (const t of teachers) {
        if (!t.homeRoom) continue;
        const { groupId, day, period, roomId } = t.homeRoom;
        const grp = groupMap.get(groupId);
        if (!grp || !grp.active) {
          softPenalty += 200;
          continue;
        }
        const chosenRoom =
          roomId ||
          rooms.find((r) => !r.isVirtual && r.type === 'lecture')?.id ||
          rooms.find((r) => !r.isVirtual)?.id ||
          'NONE';

        if (canPlace(day, period, 1, t.id, [groupId], chosenRoom, 'homeroom')) {
          const hrBlock: ScheduledBlock = {
            id: `hr-${t.id}`,
            assignmentId: `homeroom-${t.id}`,
            blockIndex: 0,
            day,
            startPeriod: period,
            duration: 1,
            roomId: chosenRoom,
            teacherId: t.id,
            groupIds: [groupId],
            kind: 'homeroom',
            code: 'HR',
            title: `Home Room (${grp.shortName})`,
          };
          placed.push(hrBlock);
          markSlot(hrBlock, true);
        } else {
          softPenalty += 200;
        }
      }
    }

    // Order tasks by difficulty + small deterministic perturbation per pass
    const orderedTasks = [...pendingTasks].sort((a, b) => {
      const diff = taskDifficulty(b) - taskDifficulty(a);
      if (diff !== 0) return diff;
      const hashA = (a.id.charCodeAt(0) + seedOffset * 17) % 13;
      const hashB = (b.id.charCodeAt(0) + seedOffset * 17) % 13;
      return hashA - hashB;
    });

    interface CandidateMove {
      day: DayOfWeek;
      startPeriod: PeriodNumber;
      roomId: string;
      score: number;
    }

    const listMoves = (task: PendingTask): CandidateMove[] => {
      const moves: CandidateMove[] = [];
      const teacher = teacherMap.get(task.assignment.teacherId);
      const usedDays = assignmentDays.get(task.assignment.id);

      for (const d of DAYS) {
        for (let p = 1; p <= 11 - task.duration + 1; p++) {
          const startPeriod = p as PeriodNumber;
          // Check group + teacher + lunch without room first
          if (
            !canPlace(
              d.id,
              startPeriod,
              task.duration,
              task.assignment.teacherId,
              task.assignment.groupIds,
              'NONE',
              'course'
            )
          ) {
            continue;
          }
          const picked = pickRoom(d.id, startPeriod, task.duration, task.assignment);
          if (!picked) continue;

          let score = picked.roomPenalty;

          // Anti-fragmentation (flush-packing): avoid leaving isolated 1-period gaps
          for (const gid of task.assignment.groupIds) {
            let leftFree = 0;
            for (let q = startPeriod - 1; q >= 1; q--) {
              const qp = q as PeriodNumber;
              if (
                isActivitySlot(d.id, qp, settings) ||
                groupBusy.has(`${gid}:${makeSlotKey(d.id, qp)}`) ||
                !groupMap.get(gid)?.allowedSlots.includes(makeSlotKey(d.id, qp))
              ) {
                break;
              }
              leftFree++;
            }
            let rightFree = 0;
            for (let q = startPeriod + task.duration; q <= 11; q++) {
              const qp = q as PeriodNumber;
              if (
                isActivitySlot(d.id, qp, settings) ||
                groupBusy.has(`${gid}:${makeSlotKey(d.id, qp)}`) ||
                !groupMap.get(gid)?.allowedSlots.includes(makeSlotKey(d.id, qp))
              ) {
                break;
              }
              rightFree++;
            }
            // Prefer flush against boundaries (0 gap) and strongly avoid 1-period orphan gaps
            if (leftFree === 1) score += 180;
            if (rightFree === 1) score += 180;
            if (leftFree > 0 && rightFree > 0) score += 45; // Avoid splitting a segment in the middle
          }

          // Soft: teacher unavailable slots
          if (teacher) {
            for (const pp of periodsOf(startPeriod, task.duration)) {
              if (teacher.unavailableSlots.includes(makeSlotKey(d.id, pp))) {
                score += 1000;
              }
            }
          }

          // Prefer spreading blocks of same course across different days
          if (usedDays?.has(d.id)) {
            score += 40;
          }

          // Prefer balancing daily load per group (mild tie-breaker)
          const maxDayLoad = Math.max(
            ...task.assignment.groupIds.map(
              (gid) => groupDayCount.get(`${gid}:${d.id}`) ?? 0
            )
          );
          score += maxDayLoad * 2;

          // Slight tie-breaker based on seedOffset for diversity
          score += ((d.id * 11 + p + seedOffset) % 5) * 0.1;

          moves.push({
            day: d.id,
            startPeriod,
            roomId: picked.roomId,
            score,
          });
        }
      }

      moves.sort((a, b) => a.score - b.score);
      return moves;
    };

    const unscheduled: PendingTask[] = [];
    const startTime = performance.now();

    // Greedy placement with bounded recursive backtracking + relocation repair
    function backtrack(idx: number, budgetRef: { steps: number }): boolean {
      if (idx >= orderedTasks.length) return true;
      if (budgetRef.steps <= 0 || performance.now() - startTime > 120) return false;
      budgetRef.steps--;

      const task = orderedTasks[idx];
      const moves = listMoves(task);
      const limit = Math.min(moves.length, 5);

      for (let i = 0; i < limit; i++) {
        const m = moves[i];
        const block: ScheduledBlock = {
          id: `${task.assignment.id}__${task.blockIndex}`,
          assignmentId: task.assignment.id,
          blockIndex: task.blockIndex,
          day: m.day,
          startPeriod: m.startPeriod,
          duration: task.duration,
          roomId: m.roomId,
          teacherId: task.assignment.teacherId,
          groupIds: task.assignment.groupIds,
          kind: 'course',
          code: task.assignment.code,
          title: task.assignment.name,
          note: task.assignment.note,
        };
        placed.push(block);
        markSlot(block, true);

        if (backtrack(idx + 1, budgetRef)) {
          return true;
        }

        placed.pop();
        markSlot(block, false);
      }
      return false;
    }

    const solvedAll = backtrack(0, { steps: 900 });

    if (!solvedAll) {
      // Fallback: greedy pass + 1-block relocation repair
      placed.length = 0;
      placed.push(...activityBlocks, ...lockedCourseBlocks);
      teacherBusy.clear();
      groupBusy.clear();
      roomBusy.clear();
      groupDayLunch.clear();
      assignmentDays.clear();
      groupDayCount.clear();
      for (const b of placed) markSlot(b, true);

      if (includeHomerooms) {
        for (const t of teachers) {
          if (!t.homeRoom) continue;
          const { groupId, day, period, roomId } = t.homeRoom;
          const grp = groupMap.get(groupId);
          if (!grp || !grp.active) continue;
          const chosenRoom =
            roomId ||
            rooms.find((r) => !r.isVirtual && r.type === 'lecture')?.id ||
            rooms.find((r) => !r.isVirtual)?.id ||
            'NONE';
          if (canPlace(day, period, 1, t.id, [groupId], chosenRoom, 'homeroom')) {
            const hrBlock: ScheduledBlock = {
              id: `hr-${t.id}`,
              assignmentId: `homeroom-${t.id}`,
              blockIndex: 0,
              day,
              startPeriod: period,
              duration: 1,
              roomId: chosenRoom,
              teacherId: t.id,
              groupIds: [groupId],
              kind: 'homeroom',
              code: 'HR',
              title: `Home Room (${grp.shortName})`,
            };
            placed.push(hrBlock);
            markSlot(hrBlock, true);
          }
        }
      }

      const taskById = new Map(orderedTasks.map((t) => [t.id, t]));
      for (const task of orderedTasks) {
        const moves = listMoves(task);
        if (moves.length > 0) {
          const m = moves[0];
          const block: ScheduledBlock = {
            id: `${task.assignment.id}__${task.blockIndex}`,
            assignmentId: task.assignment.id,
            blockIndex: task.blockIndex,
            day: m.day,
            startPeriod: m.startPeriod,
            duration: task.duration,
            roomId: m.roomId,
            teacherId: task.assignment.teacherId,
            groupIds: task.assignment.groupIds,
            kind: 'course',
            code: task.assignment.code,
            title: task.assignment.name,
            note: task.assignment.note,
          };
          placed.push(block);
          markSlot(block, true);
        } else {
          unscheduled.push(task);
        }
      }

      // Relocation repair: try evicting 1 movable course block to place an unscheduled task, then re-place evicted block
      for (let round = 0; round < 3 && unscheduled.length > 0; round++) {
        for (let uIdx = unscheduled.length - 1; uIdx >= 0; uIdx--) {
          const uTask = unscheduled[uIdx];
          let repaired = false;

          const movableCandidates = placed.filter(
            (b) =>
              b.kind === 'course' &&
              !b.isLocked &&
              (b.teacherId === uTask.assignment.teacherId ||
                b.groupIds.some((g) => uTask.assignment.groupIds.includes(g)))
          );

          for (const evict of movableCandidates) {
            const evictTask = taskById.get(evict.id);
            if (!evictTask) continue;

            const idxInPlaced = placed.indexOf(evict);
            if (idxInPlaced === -1) continue;
            placed.splice(idxInPlaced, 1);
            markSlot(evict, false);

            const uMoves = listMoves(uTask);
            if (uMoves.length > 0) {
              const um = uMoves[0];
              const uBlock: ScheduledBlock = {
                id: `${uTask.assignment.id}__${uTask.blockIndex}`,
                assignmentId: uTask.assignment.id,
                blockIndex: uTask.blockIndex,
                day: um.day,
                startPeriod: um.startPeriod,
                duration: uTask.duration,
                roomId: um.roomId,
                teacherId: uTask.assignment.teacherId,
                groupIds: uTask.assignment.groupIds,
                kind: 'course',
                code: uTask.assignment.code,
                title: uTask.assignment.name,
                note: uTask.assignment.note,
              };
              placed.push(uBlock);
              markSlot(uBlock, true);

              const eMoves = listMoves(evictTask);
              if (eMoves.length > 0) {
                const em = eMoves[0];
                const newEvict: ScheduledBlock = {
                  ...evict,
                  day: em.day,
                  startPeriod: em.startPeriod,
                  roomId: em.roomId,
                };
                placed.push(newEvict);
                markSlot(newEvict, true);
                unscheduled.splice(uIdx, 1);
                repaired = true;
                break;
              }

              // Rollback uBlock
              placed.pop();
              markSlot(uBlock, false);
            }

            // Restore evict
            placed.push(evict);
            markSlot(evict, true);
          }
          void repaired;
        }
      }
    }

    // Calculate total soft penalty on final placed blocks
    for (const b of placed) {
      if (b.kind === 'course') {
        const t = teacherMap.get(b.teacherId);
        if (t) {
          for (const pp of periodsOf(b.startPeriod, b.duration)) {
            if (t.unavailableSlots.includes(makeSlotKey(b.day, pp))) {
              softPenalty += 1000;
            }
          }
        }
      }
    }

    return { placed, unscheduled, softPenalty };
  }

  // Try multiple passes: first with Homerooms, then without Homerooms if courses fail
  let best = runPass(0, true);
  for (let s = 1; s <= 4; s++) {
    if (best.unscheduled.length === 0 && best.softPenalty === 0) break;
    const candidate = runPass(s, true);
    if (
      candidate.unscheduled.length < best.unscheduled.length ||
      (candidate.unscheduled.length === best.unscheduled.length &&
        candidate.softPenalty < best.softPenalty)
    ) {
      best = candidate;
    }
  }

  // If soft homerooms prevented some hard course blocks, re-run without forcing homerooms,
  // then insert homerooms only in remaining free slots!
  if (best.unscheduled.length > 0 && teachers.some((t) => t.homeRoom)) {
    const noHr = runPass(0, false);
    if (noHr.unscheduled.length < best.unscheduled.length) {
      best = noHr;
    }
  }

  const finalState: TimetableState = {
    ...state,
    schedule: best.placed,
  };
  const violations = validateTimetable(finalState);

  const homeroomsRequested = teachers.filter((t) => t.homeRoom).length;
  const homeroomsScheduled = best.placed.filter((b) => b.kind === 'homeroom').length;

  return {
    schedule: best.placed,
    violations,
    unscheduledAssignments: best.unscheduled.map((u) => ({
      assignmentId: u.assignment.id,
      blockIndex: u.blockIndex,
      duration: u.duration,
      code: u.assignment.code,
      title: u.assignment.name,
    })),
    stats: {
      totalCourseBlocks: pendingTasks.length + lockedCourseBlocks.length,
      scheduledCourseBlocks:
        pendingTasks.length - best.unscheduled.length + lockedCourseBlocks.length,
      homeroomsRequested,
      homeroomsScheduled,
      softPenalty: best.softPenalty,
      durationMs: Math.round(performance.now() - t0),
    },
  };
}
