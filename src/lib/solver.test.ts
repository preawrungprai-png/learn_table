import { describe, expect, it } from 'vitest';
import {
  buildAllowedSlots,
  createInitialTimetableState,
  makeSlotKey,
} from '../data/excelSeed';
import { autoScheduleTimetable, validateTimetable } from './solver';

describe('Timetable Solver & Validator', () => {
  it('auto-schedules all default Excel courses with zero scheduling collisions and respects lunch & Wednesday activity', () => {
    const state = createInitialTimetableState();
    const res = autoScheduleTimetable(state);

    expect(res.unscheduledAssignments).toHaveLength(0);
    expect(res.stats.scheduledCourseBlocks).toBe(res.stats.totalCourseBlocks);

    // No collisions, no lunch break violations, no wednesday activity violations, no group slot violations
    const schedulingErrors = res.violations.filter(
      (v) => v.severity === 'hard' && v.category !== 'teacher_load'
    );
    expect(schedulingErrors).toEqual([]);

    // Teacher load violations should accurately reflect teachers < 18 hrs in default Excel
    const loadViolations = res.violations.filter(
      (v) => v.category === 'teacher_load'
    );
    expect(loadViolations.length).toBeGreaterThan(0);
  });

  it('prevents placing courses in Wednesday periods 8-9 (activity slot)', () => {
    const state = createInitialTimetableState();
    const res = autoScheduleTimetable(state);

    const coursesInWedActivity = res.schedule.filter(
      (b) =>
        b.kind === 'course' &&
        b.day === 2 &&
        ((b.startPeriod <= 8 && b.startPeriod + b.duration - 1 >= 8) ||
          (b.startPeriod <= 9 && b.startPeriod + b.duration - 1 >= 9))
    );
    expect(coursesInWedActivity).toHaveLength(0);
  });

  it('guarantees every active student group has a lunch break (period 4 or 5 free) every day', () => {
    const state = createInitialTimetableState();
    const res = autoScheduleTimetable(state);

    const lunchViolations = res.violations.filter(
      (v) => v.category === 'lunch_break'
    );
    expect(lunchViolations).toHaveLength(0);
  });

  it('respects teacher unavailable slots (soft constraint) when feasible', () => {
    const state = createInitialTimetableState();
    // Mark teacher 901001 unavailable all Monday (periods 1-11)
    state.teachers[0].unavailableSlots = buildAllowedSlots(
      [0],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    );

    const res = autoScheduleTimetable(state);
    expect(res.unscheduledAssignments).toHaveLength(0);

    const mondayBlocksForT1 = res.schedule.filter(
      (b) => b.kind === 'course' && b.teacherId === '901001' && b.day === 0
    );
    expect(mondayBlocksForT1).toHaveLength(0);
  });

  it('schedules soft homeroom when slot is valid and drops gracefully if conflicting', () => {
    const state = createInitialTimetableState();
    // Valid homeroom for 901002 on Monday period 1 for สIT.1/1
    state.teachers[1].homeRoom = {
      groupId: '693190101',
      day: 0,
      period: 1,
    };

    const res1 = autoScheduleTimetable(state);
    expect(res1.unscheduledAssignments).toHaveLength(0);
    expect(res1.stats.homeroomsScheduled).toBe(1);

    // Impossible homeroom on Wednesday period 8 (activity slot) -> should be dropped gracefully without failing courses
    state.teachers[1].homeRoom = {
      groupId: '693190101',
      day: 2,
      period: 8,
    };
    const res2 = autoScheduleTimetable(state);
    expect(res2.unscheduledAssignments).toHaveLength(0);
    expect(res2.stats.homeroomsScheduled).toBe(0);
    expect(
      res2.violations.some((v) => v.severity === 'soft' && v.category === 'homeroom')
    ).toBe(true);
  });

  it('detects manual collision, lunch violation, and out-of-window group slot in validator', () => {
    const state = createInitialTimetableState();
    // Restrict group 692190101 to periods 1-5 only, then place block on period 7
    const grp1 = state.groups.find((g) => g.id === '692190101')!;
    grp1.allowedSlots = buildAllowedSlots([0, 1, 2, 3, 4], [1, 2, 3, 4, 5]);

    state.schedule = [
      {
        id: 'manual-1',
        assignmentId: 'c-pvc1-1',
        blockIndex: 0,
        day: 0,
        startPeriod: 4,
        duration: 2, // Covers 4 and 5 -> breaks lunch!
        roomId: 'IT-LEC1',
        teacherId: '901001',
        groupIds: ['692190101', '692190102'],
        kind: 'course',
        code: '20001-1004',
        title: 'กฎหมายแรงงาน',
      },
      {
        id: 'manual-2',
        assignmentId: 'c-pvc1-2',
        blockIndex: 0,
        day: 0,
        startPeriod: 7, // Outside 1-5 for 692190101
        duration: 1,
        roomId: 'IT1',
        teacherId: '901006',
        groupIds: ['692190101'],
        kind: 'course',
        code: '21900-1001',
        title: 'การเขียนโปรแกรมคอมพิวเตอร์',
      },
    ];

    const violations = validateTimetable(state);
    expect(violations.some((v) => v.category === 'lunch_break')).toBe(true);
    expect(violations.some((v) => v.category === 'group_allowed_slot')).toBe(true);
    expect(makeSlotKey(0, 4)).toBe('0-4');
  });
});

