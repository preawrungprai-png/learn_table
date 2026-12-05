import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GripVertical,
  Lock,
  Play,
  RotateCcw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { DAYS, PERIODS, makeSlotKey } from '../data/excelSeed';
import type {
  ConstraintViolation,
  DayOfWeek,
  PeriodNumber,
  ScheduledBlock,
  TimetableState,
} from '../types/timetable';

interface ScheduleBoardProps {
  state: TimetableState;
  violations: ConstraintViolation[];
  lastSolveMsg: string | null;
  onAutoSchedule: () => void;
  onClearSchedule: () => void;
  onUpdateSchedule: (next: ScheduledBlock[]) => void;
}

type ViewMode = 'group' | 'teacher' | 'room';

export const ScheduleBoard: React.FC<ScheduleBoardProps> = ({
  state,
  violations,
  lastSolveMsg,
  onAutoSchedule,
  onClearSchedule,
  onUpdateSchedule,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('group');
  const activeGroups = useMemo(
    () => state.groups.filter((g) => g.active),
    [state.groups]
  );
  const [selectedId, setSelectedId] = useState<string>(
    activeGroups[0]?.id ?? state.teachers[0]?.id ?? state.rooms[0]?.id ?? ''
  );

  const [dragPayload, setDragPayload] = useState<
    | { type: 'existing'; blockId: string }
    | {
        type: 'unscheduled';
        assignmentId: string;
        blockIndex: number;
        duration: number;
      }
    | null
  >(null);

  const [editingBlock, setEditingBlock] = useState<ScheduledBlock | null>(null);

  const teacherMap = useMemo(
    () => new Map(state.teachers.map((t) => [t.id, t])),
    [state.teachers]
  );
  const groupMap = useMemo(
    () => new Map(state.groups.map((g) => [g.id, g])),
    [state.groups]
  );
  const roomMap = useMemo(
    () => new Map(state.rooms.map((r) => [r.id, r])),
    [state.rooms]
  );

  const effectiveSelectedId = useMemo(() => {
    if (viewMode === 'group') {
      if (activeGroups.some((g) => g.id === selectedId)) return selectedId;
      return activeGroups[0]?.id ?? '';
    }
    if (viewMode === 'teacher') {
      if (state.teachers.some((t) => t.id === selectedId)) return selectedId;
      return state.teachers[0]?.id ?? '';
    }
    if (state.rooms.some((r) => r.id === selectedId)) return selectedId;
    return state.rooms[0]?.id ?? '';
  }, [viewMode, selectedId, activeGroups, state.teachers, state.rooms]);

  // Blocks visible in current view
  const visibleBlocks = useMemo(() => {
    return state.schedule.filter((b) => {
      if (viewMode === 'group') return b.groupIds.includes(effectiveSelectedId);
      if (viewMode === 'teacher') return b.teacherId === effectiveSelectedId;
      return b.roomId === effectiveSelectedId;
    });
  }, [state.schedule, viewMode, effectiveSelectedId]);

  // Unscheduled course blocks
  const unscheduledBlocks = useMemo(() => {
    const list: {
      assignmentId: string;
      blockIndex: number;
      duration: number;
      code: string;
      title: string;
      teacherId: string;
      groupIds: string[];
      preferredRoomType: string;
      fixedRoomId?: string;
      note?: string;
    }[] = [];

    for (const a of state.assignments) {
      const grpActive = a.groupIds.filter((gid) => groupMap.get(gid)?.active);
      if (grpActive.length === 0) continue;
      for (let idx = 0; idx < a.blockPattern.length; idx++) {
        const placed = state.schedule.some(
          (b) =>
            b.kind === 'course' && b.assignmentId === a.id && b.blockIndex === idx
        );
        if (!placed) {
          list.push({
            assignmentId: a.id,
            blockIndex: idx,
            duration: a.blockPattern[idx],
            code: a.code,
            title: a.name,
            teacherId: a.teacherId,
            groupIds: grpActive,
            preferredRoomType: a.preferredRoomType,
            fixedRoomId: a.fixedRoomId,
            note: a.note,
          });
        }
      }
    }
    return list;
  }, [state.assignments, state.schedule, groupMap]);

  const hardViolations = violations.filter((v) => v.severity === 'hard');
  const softViolations = violations.filter((v) => v.severity === 'soft');

  const handleModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    if (mode === 'group') setSelectedId(activeGroups[0]?.id ?? '');
    else if (mode === 'teacher') setSelectedId(state.teachers[0]?.id ?? '');
    else setSelectedId(state.rooms[0]?.id ?? '');
  };

  const handleDropOnCell = (day: DayOfWeek, period: PeriodNumber) => {
    if (!dragPayload) return;

    if (dragPayload.type === 'existing') {
      const target = state.schedule.find((b) => b.id === dragPayload.blockId);
      if (!target || target.kind === 'activity') {
        setDragPayload(null);
        return;
      }
      const clampedStart = Math.min(period, 11 - target.duration + 1) as PeriodNumber;
      const next = state.schedule.map((b) =>
        b.id === target.id
          ? {
              ...b,
              day,
              startPeriod: clampedStart,
              roomId:
                viewMode === 'room' && effectiveSelectedId
                  ? effectiveSelectedId
                  : b.roomId,
            }
          : b
      );
      onUpdateSchedule(next);
    } else {
      const assign = state.assignments.find(
        (a) => a.id === dragPayload.assignmentId
      );
      if (!assign) {
        setDragPayload(null);
        return;
      }
      const clampedStart = Math.min(
        period,
        11 - dragPayload.duration + 1
      ) as PeriodNumber;
      const defaultRoom =
        assign.fixedRoomId ||
        (viewMode === 'room' ? effectiveSelectedId : '') ||
        state.rooms.find(
          (r) => !r.isVirtual && r.type === assign.preferredRoomType
        )?.id ||
        state.rooms.find((r) => !r.isVirtual)?.id ||
        'IT1';

      const newBlock: ScheduledBlock = {
        id: `${assign.id}__${dragPayload.blockIndex}`,
        assignmentId: assign.id,
        blockIndex: dragPayload.blockIndex,
        day,
        startPeriod: clampedStart,
        duration: dragPayload.duration,
        roomId: defaultRoom,
        teacherId: assign.teacherId,
        groupIds: assign.groupIds.filter((gid) => groupMap.get(gid)?.active),
        kind: 'course',
        code: assign.code,
        title: assign.name,
        note: assign.note,
      };
      onUpdateSchedule([...state.schedule, newBlock]);
    }
    setDragPayload(null);
  };

  const currentGroup = viewMode === 'group' ? groupMap.get(effectiveSelectedId) : null;
  const currentTeacher =
    viewMode === 'teacher' ? teacherMap.get(effectiveSelectedId) : null;

  const isSlotBlockedForView = (day: DayOfWeek, period: PeriodNumber) => {
    const key = makeSlotKey(day, period);
    if (
      day === state.settings.activityDay &&
      state.settings.activityPeriods.includes(period)
    ) {
      return 'activity';
    }
    if (currentGroup && !currentGroup.allowedSlots.includes(key)) {
      return 'disallowed';
    }
    if (currentTeacher && currentTeacher.unavailableSlots.includes(key)) {
      return 'unavailable';
    }
    return null;
  };

  const blockColor = (block: ScheduledBlock) => {
    if (block.kind === 'activity') {
      return 'bg-amber-100 border-amber-400 text-amber-950';
    }
    if (block.kind === 'homeroom') {
      return 'bg-emerald-100 border-emerald-400 text-emerald-950';
    }
    // Check if any violation touches this block's slots
    const hasHard = hardViolations.some(
      (v) =>
        v.day === block.day &&
        v.period !== undefined &&
        v.period >= block.startPeriod &&
        v.period < block.startPeriod + block.duration &&
        ((v.teacherId && v.teacherId === block.teacherId) ||
          (v.groupId && block.groupIds.includes(v.groupId)) ||
          (v.roomId && v.roomId === block.roomId) ||
          v.assignmentId === block.assignmentId)
    );
    if (hasHard) {
      return 'bg-rose-100 border-rose-500 text-rose-950 ring-2 ring-rose-400';
    }
    return 'bg-sky-50 border-sky-300 text-slate-900 hover:bg-sky-100';
  };

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(
              [
                ['group', 'ตามกลุ่มเรียน'],
                ['teacher', 'ตามครูผู้สอน'],
                ['room', 'ตามห้องเรียน'],
              ] as [ViewMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => handleModeChange(m)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition ${
                  viewMode === m
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={effectiveSelectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
          >
            {viewMode === 'group' &&
              activeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.shortName} — {g.name} ({g.level})
                </option>
              ))}
            {viewMode === 'teacher' &&
              state.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.lookupNumber}. {t.name}
                </option>
              ))}
            {viewMode === 'room' &&
              state.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} — {r.name}
                </option>
              ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onAutoSchedule}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 active:scale-[0.99] transition cursor-pointer"
          >
            <Play className="w-4 h-4" />
            จัดตารางอัตโนมัติ
          </button>
          <button
            onClick={onClearSchedule}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            ล้างตาราง
          </button>
        </div>
      </div>

      {/* Solve Status Banner */}
      {lastSolveMsg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 flex items-center justify-between">
          <span>{lastSolveMsg}</span>
          <span className="text-xs text-blue-700">
            ลากวางบล็อกในตารางเพื่อปรับเองได้ทันที
          </span>
        </div>
      )}

      {/* Main Grid + Side Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Timetable Grid */}
        <div className="xl:col-span-9 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[980px] table-fixed">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200">
                  <th className="w-24 p-2 text-xs font-semibold text-slate-700 border-r border-slate-200">
                    วัน / คาบ
                  </th>
                  {PERIODS.map((p) => (
                    <th
                      key={p.id}
                      className={`p-1.5 text-center border-r border-slate-200 last:border-r-0 ${
                        p.id === 4 || p.id === 5
                          ? 'bg-emerald-50/70'
                          : p.id >= 10
                            ? 'bg-indigo-50/60'
                            : ''
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-800">
                        คาบ {p.id}
                      </div>
                      <div className="text-[10px] text-slate-500">{p.time}</div>
                      {(p.id === 4 || p.id === 5) && (
                        <div className="text-[9px] font-medium text-emerald-700">
                          พักได้
                        </div>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAYS.map((day) => {
                  // Render cells with colSpan for multi-period blocks
                  const cells: React.ReactNode[] = [];
                  let p = 1;
                  while (p <= 11) {
                    const period = p as PeriodNumber;
                    const startingHere = visibleBlocks.filter(
                      (b) => b.day === day.id && b.startPeriod === period
                    );

                    // If multiple blocks collide at exact same start period, render stacked
                    if (startingHere.length > 0) {
                      const primary = startingHere[0];
                      const span = Math.min(primary.duration, 12 - p);
                      cells.push(
                        <td
                          key={`${day.id}-${p}`}
                          colSpan={span}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => handleDropOnCell(day.id, period)}
                          className="p-1 border-r border-b border-slate-200 align-top bg-white"
                        >
                          <div className="space-y-1">
                            {startingHere.map((block) => {
                              const teacher = teacherMap.get(block.teacherId);
                              const groupLabels = block.groupIds
                                .map((gid) => groupMap.get(gid)?.shortName ?? gid)
                                .join(', ');
                              const room = roomMap.get(block.roomId);
                              return (
                                <div
                                  key={block.id}
                                  draggable={block.kind !== 'activity'}
                                  onDragStart={() =>
                                    setDragPayload({
                                      type: 'existing',
                                      blockId: block.id,
                                    })
                                  }
                                  onClick={() => {
                                    if (block.kind !== 'activity') {
                                      setEditingBlock(block);
                                    }
                                  }}
                                  className={`rounded-lg border p-1.5 text-left transition ${
                                    block.kind !== 'activity'
                                      ? 'cursor-grab active:cursor-grabbing'
                                      : ''
                                  } ${blockColor(block)}`}
                                >
                                  <div className="flex items-start justify-between gap-1">
                                    <span className="text-[11px] font-bold leading-tight">
                                      {block.code}
                                    </span>
                                    {block.kind !== 'activity' && (
                                      <span className="text-slate-400">
                                        {block.isLocked ? (
                                          <Lock className="w-3 h-3 text-amber-600" />
                                        ) : (
                                          <GripVertical className="w-3 h-3" />
                                        )}
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-medium leading-tight line-clamp-2 mt-0.5">
                                    {block.title}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] opacity-85">
                                    {viewMode !== 'group' && (
                                      <span className="bg-white/70 px-1 rounded">
                                        {groupLabels}
                                      </span>
                                    )}
                                    {viewMode !== 'teacher' && teacher && (
                                      <span className="truncate max-w-[110px]">
                                        {teacher.name.replace(/^(นาย|นางสาว|นาง)/, 'อ.')}
                                      </span>
                                    )}
                                    {block.roomId !== 'ACTIVITY' && (
                                      <span className="font-semibold text-blue-800 bg-blue-100/70 px-1 rounded">
                                        {room?.id ?? block.roomId}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      );
                      p += span;
                      continue;
                    }

                    // Check if covered by an earlier multi-period block in same day
                    const covered = visibleBlocks.some(
                      (b) =>
                        b.day === day.id &&
                        b.startPeriod < period &&
                        b.startPeriod + b.duration > period
                    );
                    if (covered) {
                      p += 1;
                      continue;
                    }

                    const status = isSlotBlockedForView(day.id, period);
                    cells.push(
                      <td
                        key={`${day.id}-${p}`}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropOnCell(day.id, period)}
                        className={`h-20 p-1 border-r border-b border-slate-200 text-center align-middle transition ${
                          status === 'activity'
                            ? 'bg-amber-50 text-amber-700'
                            : status === 'disallowed'
                              ? 'bg-slate-100 text-slate-400'
                              : status === 'unavailable'
                                ? 'bg-rose-50/60 text-rose-500'
                                : 'hover:bg-blue-50/50'
                        }`}
                      >
                        {status === 'activity' && (
                          <div className="text-[10px] font-medium">
                            กิจกรรม
                          </div>
                        )}
                        {status === 'disallowed' && (
                          <div className="text-[10px]">ปิดเรียน</div>
                        )}
                        {status === 'unavailable' && (
                          <div className="text-[10px]">ไม่สะดวก</div>
                        )}
                      </td>
                    );
                    p += 1;
                  }

                  return (
                    <tr key={day.id}>
                      <td className="p-2 text-xs font-bold text-slate-700 bg-slate-50 border-r border-b border-slate-200 text-center">
                        {day.label}
                      </td>
                      {cells}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* Legend */}
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-sky-100 border border-sky-300" />
              รายวิชาปกติ (ลากย้าย / คลิกแก้ไขได้)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-100 border border-amber-400" />
              กิจกรรมวันพุธ คาบ 8–9
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-400" />
              Home Room / คาบพัก 4 หรือ 5
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-slate-200 border border-slate-300" />
              ช่วงเวลาที่กลุ่มไม่ได้เปิดเรียน
            </span>
          </div>
        </div>

        {/* Right Panel: Unscheduled + Violations */}
        <div className="xl:col-span-3 space-y-4">
          {/* Unscheduled Blocks */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-800">
                วิชาที่ยังไม่ลงตาราง ({unscheduledBlocks.length})
              </h3>
            </div>
            {unscheduledBlocks.length === 0 ? (
              <div className="text-xs text-emerald-700 bg-emerald-50 rounded-lg p-3 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                จัดรายวิชาลงตารางครบทุกช่วงแล้ว
              </div>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {unscheduledBlocks.map((item) => {
                  const teacher = teacherMap.get(item.teacherId);
                  const grpText = item.groupIds
                    .map((gid) => groupMap.get(gid)?.shortName ?? gid)
                    .join(', ');
                  return (
                    <div
                      key={`${item.assignmentId}-${item.blockIndex}`}
                      draggable
                      onDragStart={() =>
                        setDragPayload({
                          type: 'unscheduled',
                          assignmentId: item.assignmentId,
                          blockIndex: item.blockIndex,
                          duration: item.duration,
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs cursor-grab hover:border-blue-400 hover:bg-blue-50/40 transition"
                    >
                      <div className="flex items-center justify-between font-semibold text-slate-800">
                        <span>{item.code}</span>
                        <span className="bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded text-[10px]">
                          {item.duration} คาบ
                        </span>
                      </div>
                      <div className="text-slate-700 truncate">{item.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex justify-between">
                        <span>{grpText}</span>
                        <span className="truncate max-w-[110px]">
                          {teacher?.name.replace(/^(นาย|นางสาว|นาง)/, 'อ.')}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Violations Inspector */}
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-800 mb-2">
              ตรวจสอบเงื่อนไข (Constraints)
            </h3>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              <div>
                <div className="text-xs font-semibold text-rose-700 mb-1 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  เงื่อนไขหลัก (Hard): {hardViolations.length} รายการ
                </div>
                {hardViolations.length === 0 ? (
                  <p className="text-xs text-emerald-700 bg-emerald-50 rounded p-2">
                    ผ่านเงื่อนไขหลักทั้งหมด
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {hardViolations.map((v) => (
                      <li
                        key={v.id}
                        onClick={() => {
                          if (v.teacherId) {
                            setViewMode('teacher');
                            setSelectedId(v.teacherId);
                          } else if (v.groupId) {
                            setViewMode('group');
                            setSelectedId(v.groupId);
                          } else if (v.roomId) {
                            setViewMode('room');
                            setSelectedId(v.roomId);
                          }
                        }}
                        className="text-[11px] bg-rose-50 border border-rose-200 text-rose-900 rounded p-1.5 cursor-pointer hover:bg-rose-100"
                      >
                        {v.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-amber-700 mb-1">
                  เงื่อนไขรอง (Soft): {softViolations.length} รายการ
                </div>
                {softViolations.length === 0 ? (
                  <p className="text-xs text-slate-500">ไม่มีข้อขัดแย้งเงื่อนไขรอง</p>
                ) : (
                  <ul className="space-y-1">
                    {softViolations.map((v) => (
                      <li
                        key={v.id}
                        className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 rounded p-1.5"
                      >
                        {v.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Block Edit Modal */}
      {editingBlock && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-bold text-blue-600">
                  {editingBlock.code} ({editingBlock.duration} คาบ)
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingBlock.title}
                </h3>
              </div>
              <button
                onClick={() => setEditingBlock(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  วัน
                </label>
                <select
                  value={editingBlock.day}
                  onChange={(e) =>
                    setEditingBlock({
                      ...editingBlock,
                      day: Number(e.target.value) as DayOfWeek,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  {DAYS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  คาบเริ่มต้น
                </label>
                <select
                  value={editingBlock.startPeriod}
                  onChange={(e) =>
                    setEditingBlock({
                      ...editingBlock,
                      startPeriod: Number(e.target.value) as PeriodNumber,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  {PERIODS.filter(
                    (p) => p.id <= 11 - editingBlock.duration + 1
                  ).map((p) => (
                    <option key={p.id} value={p.id}>
                      คาบ {p.id} ({p.time})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                ห้องเรียน
              </label>
              <select
                value={editingBlock.roomId}
                onChange={(e) =>
                  setEditingBlock({ ...editingBlock, roomId: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
              >
                {state.rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} — {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    setEditingBlock({
                      ...editingBlock,
                      isLocked: !editingBlock.isLocked,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border ${
                    editingBlock.isLocked
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-slate-50 border-slate-300 text-slate-700'
                  }`}
                >
                  {editingBlock.isLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5" /> ล็อกคาบไว้
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5" /> ไม่ล็อก
                    </>
                  )}
                </button>
                <button
                  onClick={() => {
                    onUpdateSchedule(
                      state.schedule.filter((b) => b.id !== editingBlock.id)
                    );
                    setEditingBlock(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                >
                  <Trash2 className="w-3.5 h-3.5" /> เอาออกจากตาราง
                </button>
              </div>

              <button
                onClick={() => {
                  onUpdateSchedule(
                    state.schedule.map((b) =>
                      b.id === editingBlock.id ? editingBlock : b
                    )
                  );
                  setEditingBlock(null);
                }}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                บันทึก
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

