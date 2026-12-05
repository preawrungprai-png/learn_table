import React, { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { DAYS, PERIODS } from '../data/excelSeed';
import type { PeriodNumber, TimetableState } from '../types/timetable';

interface PrintViewProps {
  state: TimetableState;
}

type PrintTargetMode = 'teacher' | 'group' | 'room';

export const PrintView: React.FC<PrintViewProps> = ({ state }) => {
  const [mode, setMode] = useState<PrintTargetMode>('teacher');
  const activeGroups = useMemo(
    () => state.groups.filter((g) => g.active),
    [state.groups]
  );

  const [targetId, setTargetId] = useState<string>(
    state.teachers[1]?.id ?? state.teachers[0]?.id ?? ''
  );

  const effectiveId = useMemo(() => {
    if (mode === 'teacher') {
      return state.teachers.some((t) => t.id === targetId)
        ? targetId
        : (state.teachers[0]?.id ?? '');
    }
    if (mode === 'group') {
      return activeGroups.some((g) => g.id === targetId)
        ? targetId
        : (activeGroups[0]?.id ?? '');
    }
    return state.rooms.some((r) => r.id === targetId)
      ? targetId
      : (state.rooms[0]?.id ?? '');
  }, [mode, targetId, state.teachers, activeGroups, state.rooms]);

  const teacherMap = useMemo(
    () => new Map(state.teachers.map((t) => [t.id, t])),
    [state.teachers]
  );
  const groupMap = useMemo(
    () => new Map(state.groups.map((g) => [g.id, g])),
    [state.groups]
  );
  const assignmentMap = useMemo(
    () => new Map(state.assignments.map((a) => [a.id, a])),
    [state.assignments]
  );

  const selectedTeacher =
    mode === 'teacher' ? teacherMap.get(effectiveId) : undefined;
  const selectedGroup =
    mode === 'group' ? groupMap.get(effectiveId) : undefined;
  const selectedRoom =
    mode === 'room' ? state.rooms.find((r) => r.id === effectiveId) : undefined;

  const filteredBlocks = useMemo(() => {
    return state.schedule.filter((b) => {
      if (mode === 'teacher') {
        if (b.kind === 'activity') return false;
        return b.teacherId === effectiveId;
      }
      if (mode === 'group') return b.groupIds.includes(effectiveId);
      return b.roomId === effectiveId;
    });
  }, [state.schedule, mode, effectiveId]);

  // Summarize unique courses shown in this timetable
  const summaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        code: string;
        name: string;
        t: number;
        p: number;
        c: number;
        hours: number;
      }
    >();

    for (const b of filteredBlocks) {
      const a = assignmentMap.get(b.assignmentId);
      const key = `${b.code}::${b.title}`;
      const existing = map.get(key);
      if (existing) {
        existing.hours += b.duration;
      } else {
        map.set(key, {
          code: b.code,
          name: b.title,
          t: a?.theory ?? 0,
          p: a?.practice ?? (b.kind === 'activity' ? 2 : 0),
          c: a?.credit ?? 0,
          hours: b.duration,
        });
      }
    }

    // Add standard Wednesday Activity entry for teacher view if teacher has classes
    if (mode === 'teacher' && filteredBlocks.length > 0) {
      map.set('30000-2002::กิจกรรมองค์การวิชาชีพ', {
        code: '30000-2002',
        name: 'กิจกรรมองค์การวิชาชีพ / กิจกรรมแผนก',
        t: 0,
        p: 2,
        c: 0,
        hours: 2,
      });
    }

    return Array.from(map.values());
  }, [filteredBlocks, assignmentMap, mode]);

  const totals = useMemo(() => {
    return summaryRows.reduce(
      (acc, r) => ({
        t: acc.t + r.t,
        p: acc.p + r.p,
        c: acc.c + r.c,
        hours: acc.hours + r.hours,
      }),
      { t: 0, p: 0, c: 0, hours: 0 }
    );
  }, [summaryRows]);

  const leftRows = summaryRows.slice(0, 7);
  const rightRows = summaryRows.slice(7, 14);
  const paddedRowCount = Math.max(leftRows.length, 5);

  return (
    <div className="space-y-4">
      {/* Toolbar (hidden when printing) */}
      <div className="no-print bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-1">
            {(
              [
                ['teacher', 'ตารางสอนรายครู'],
                ['group', 'ตารางเรียนรายกลุ่ม'],
                ['room', 'ตารางการใช้ห้อง'],
              ] as [PrintTargetMode, string][]
            ).map(([m, label]) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  if (m === 'teacher') setTargetId(state.teachers[0]?.id ?? '');
                  else if (m === 'group') setTargetId(activeGroups[0]?.id ?? '');
                  else setTargetId(state.rooms[0]?.id ?? '');
                }}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition ${
                  mode === m
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={effectiveId}
            onChange={(e) => setTargetId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium"
          >
            {mode === 'teacher' &&
              state.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.lookupNumber}. {t.name}
                </option>
              ))}
            {mode === 'group' &&
              activeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.shortName} — {g.name}
                </option>
              ))}
            {mode === 'room' &&
              state.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} — {r.name}
                </option>
              ))}
          </select>
        </div>

        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          พิมพ์ / บันทึก PDF (A4 แนวนอน)
        </button>
      </div>

      {/* Printable A4 Landscape Sheet (modeled after ตัวอย่างตารางสอน) */}
      <div className="print-sheet bg-white rounded-xl border border-slate-300 shadow-sm p-6 text-black text-[11px] leading-snug max-w-[1200px] mx-auto">
        {/* Top Section: Header Info (left) + Course Summary 2-col (right) */}
        <div className="grid grid-cols-12 gap-3 mb-3 items-start">
          <div className="col-span-4 space-y-0.5 text-[12px]">
            <div className="font-bold text-[15px]">
              {state.settings.collegeName}
            </div>
            <div className="font-semibold">
              ภาคเรียน {state.settings.semester}/{state.settings.academicYear}
            </div>
            {selectedTeacher && (
              <>
                <div>
                  <span className="font-semibold">ผู้สอน</span>{' '}
                  {selectedTeacher.name}
                </div>
                <div>
                  <span className="font-semibold">วุฒิการศึกษา</span>{' '}
                  {selectedTeacher.degree}
                </div>
                <div>
                  <span className="font-semibold">แผนกวิชา</span>{' '}
                  {state.settings.departmentName}
                </div>
                <div>
                  <span className="font-semibold">หน้าที่พิเศษ</span>{' '}
                  {selectedTeacher.position || '-'}
                </div>
              </>
            )}
            {selectedGroup && (
              <>
                <div>
                  <span className="font-semibold">กลุ่มเรียน</span>{' '}
                  {selectedGroup.shortName} ({selectedGroup.name})
                </div>
                <div>
                  <span className="font-semibold">รหัสกลุ่ม</span>{' '}
                  {selectedGroup.id}
                </div>
                <div>
                  <span className="font-semibold">ระดับชั้น</span>{' '}
                  {selectedGroup.level} ปีที่ {selectedGroup.year}
                </div>
                <div>
                  <span className="font-semibold">แผนกวิชา</span>{' '}
                  {state.settings.departmentName}
                </div>
              </>
            )}
            {selectedRoom && (
              <>
                <div>
                  <span className="font-semibold">ห้องเรียน</span>{' '}
                  {selectedRoom.id} — {selectedRoom.name}
                </div>
                <div>
                  <span className="font-semibold">แผนกวิชา</span>{' '}
                  {state.settings.departmentName}
                </div>
              </>
            )}
          </div>

          {/* 2-Column Summary Table */}
          <div className="col-span-8">
            <table className="w-full border-collapse border border-black text-[10px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-black px-1 py-0.5 w-16">รหัสวิชา</th>
                  <th className="border border-black px-1 py-0.5">ชื่อรายวิชา</th>
                  <th className="border border-black px-1 py-0.5 w-6">ท.</th>
                  <th className="border border-black px-1 py-0.5 w-6">ป.</th>
                  <th className="border border-black px-1 py-0.5 w-6">น.</th>
                  <th className="border border-black px-1 py-0.5 w-7">ช.</th>
                  <th className="border border-black px-1 py-0.5 w-16">รหัสวิชา</th>
                  <th className="border border-black px-1 py-0.5">ชื่อรายวิชา</th>
                  <th className="border border-black px-1 py-0.5 w-6">ท.</th>
                  <th className="border border-black px-1 py-0.5 w-6">ป.</th>
                  <th className="border border-black px-1 py-0.5 w-6">น.</th>
                  <th className="border border-black px-1 py-0.5 w-7">ช.</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: paddedRowCount }).map((_, idx) => {
                  const l = leftRows[idx];
                  const r = rightRows[idx];
                  return (
                    <tr key={idx}>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {l?.code ?? ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 truncate max-w-[140px]">
                        {l?.name ?? ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {l ? l.t : ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {l ? l.p : ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {l ? l.c : ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center font-semibold">
                        {l ? l.hours : ''}
                      </td>

                      <td className="border border-black px-1 py-0.5 text-center">
                        {r?.code ?? ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 truncate max-w-[140px]">
                        {r?.name ?? ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {r ? r.t : ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {r ? r.p : ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        {r ? r.c : ''}
                      </td>
                      <td className="border border-black px-1 py-0.5 text-center font-semibold">
                        {r ? r.hours : ''}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-50 font-bold">
                  <td
                    colSpan={2}
                    className="border border-black px-1 py-0.5 text-right"
                  >
                    รวม
                  </td>
                  <td className="border border-black px-1 py-0.5 text-center">
                    {totals.t}
                  </td>
                  <td className="border border-black px-1 py-0.5 text-center">
                    {totals.p}
                  </td>
                  <td className="border border-black px-1 py-0.5 text-center">
                    {totals.c}
                  </td>
                  <td className="border border-black px-1 py-0.5 text-center">
                    {totals.hours}
                  </td>
                  <td colSpan={6} className="border border-black px-1 py-0.5" />
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Timetable Grid */}
        <table className="w-full border-collapse border border-black table-fixed text-[10px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-black p-1 w-20">เวลา</th>
              <th className="border border-black p-1 w-14 text-[9px]">
                08:00-08:30
              </th>
              {PERIODS.map((p) => (
                <th key={p.id} className="border border-black p-1 text-[9px]">
                  {p.time}
                </th>
              ))}
            </tr>
            <tr className="bg-slate-100">
              <th className="border border-black p-1">วัน / คาบ</th>
              <th className="border border-black p-1 text-[9px]">
                หน้าเสาธง
              </th>
              {PERIODS.map((p) => (
                <th key={p.id} className="border border-black p-1">
                  {p.id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAYS.map((day, dIdx) => {
              const cells: React.ReactNode[] = [];
              let p = 1;
              while (p <= 11) {
                const period = p as PeriodNumber;

                // Show Wednesday Activity in teacher view too on Wed 8-9
                const isWedActWindow =
                  mode === 'teacher' &&
                  day.id === state.settings.activityDay &&
                  period === 8 &&
                  filteredBlocks.length > 0;

                if (isWedActWindow) {
                  cells.push(
                    <td
                      key={`${day.id}-act`}
                      colSpan={2}
                      className="border border-black p-1 text-center bg-amber-50 font-semibold"
                    >
                      <div>30000-2002</div>
                      <div className="text-[9px]">กิจกรรมองค์การวิชาชีพ</div>
                    </td>
                  );
                  p += 2;
                  continue;
                }

                const block = filteredBlocks.find(
                  (b) => b.day === day.id && b.startPeriod === period
                );

                if (block) {
                  const span = Math.min(block.duration, 12 - p);
                  const grpText = block.groupIds
                    .map((gid) => groupMap.get(gid)?.shortName ?? gid)
                    .join(', ');
                  const teacher = teacherMap.get(block.teacherId);
                  cells.push(
                    <td
                      key={`${day.id}-${p}`}
                      colSpan={span}
                      className="border border-black p-1 text-center align-middle"
                    >
                      <div className="font-bold">{block.code}</div>
                      {block.roomId !== 'ACTIVITY' && (
                        <div className="font-semibold">{block.roomId}</div>
                      )}
                      {mode !== 'group' && <div>{grpText}</div>}
                      {mode !== 'teacher' && teacher && (
                        <div className="text-[9px]">
                          {teacher.name.replace(/^(นาย|นางสาว|นาง)/, 'อ.')}
                        </div>
                      )}
                      {block.note && (
                        <div className="text-[9px]">({block.note})</div>
                      )}
                    </td>
                  );
                  p += span;
                  continue;
                }

                const covered = filteredBlocks.some(
                  (b) =>
                    b.day === day.id &&
                    b.startPeriod < period &&
                    b.startPeriod + b.duration > period
                );
                if (covered) {
                  p += 1;
                  continue;
                }

                cells.push(
                  <td
                    key={`${day.id}-${p}`}
                    className="border border-black p-1 h-12"
                  />
                );
                p += 1;
              }

              return (
                <tr key={day.id}>
                  <td className="border border-black p-1.5 font-bold text-center bg-slate-50">
                    {day.label}
                  </td>
                  {dIdx === 0 && (
                    <td
                      rowSpan={DAYS.length}
                      className="border border-black p-1 text-center align-middle text-[10px] font-medium bg-slate-50/50"
                    >
                      <div className="[writing-mode:vertical-rl] rotate-180 mx-auto">
                        กิจกรรมหน้าเสาธง
                      </div>
                    </td>
                  )}
                  {cells}
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* 4 Signatories Footer */}
        <div className="grid grid-cols-4 gap-4 mt-8 text-center text-[11px]">
          {state.settings.signatories.map((sig, i) => (
            <div key={i} className="space-y-1">
              <div className="pt-4">ลงชื่อ.................................................</div>
              <div>({sig.name})</div>
              <div className="font-semibold">{sig.role}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

