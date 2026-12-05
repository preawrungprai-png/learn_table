import React, { useState } from 'react';
import { CalendarOff, Home, Plus, Trash2 } from 'lucide-react';
import { DAYS, PERIODS, makeSlotKey } from '../data/excelSeed';
import type {
  DayOfWeek,
  PeriodNumber,
  Teacher,
  TimetableState,
} from '../types/timetable';

interface TeachersTabProps {
  state: TimetableState;
  onUpdateTeachers: (next: Teacher[]) => void;
}

export const TeachersTab: React.FC<TeachersTabProps> = ({
  state,
  onUpdateTeachers,
}) => {
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    state.teachers[0]?.id ?? ''
  );
  const [newName, setNewName] = useState('');
  const [newDegree, setNewDegree] = useState('');
  const [newPosition, setNewPosition] = useState('');

  const selected =
    state.teachers.find((t) => t.id === selectedTeacherId) ?? state.teachers[0];

  const activeGroups = state.groups.filter((g) => g.active);

  const toggleUnavailable = (day: DayOfWeek, period: PeriodNumber) => {
    if (!selected) return;
    const key = makeSlotKey(day, period);
    const exists = selected.unavailableSlots.includes(key);
    const nextSlots = exists
      ? selected.unavailableSlots.filter((s) => s !== key)
      : [...selected.unavailableSlots, key];

    onUpdateTeachers(
      state.teachers.map((t) =>
        t.id === selected.id ? { ...t, unavailableSlots: nextSlots } : t
      )
    );
  };

  const toggleWholeDay = (day: DayOfWeek) => {
    if (!selected) return;
    const dayKeys = PERIODS.map((p) => makeSlotKey(day, p.id));
    const allSelected = dayKeys.every((k) =>
      selected.unavailableSlots.includes(k)
    );
    const nextSlots = allSelected
      ? selected.unavailableSlots.filter((k) => !dayKeys.includes(k))
      : Array.from(new Set([...selected.unavailableSlots, ...dayKeys]));

    onUpdateTeachers(
      state.teachers.map((t) =>
        t.id === selected.id ? { ...t, unavailableSlots: nextSlots } : t
      )
    );
  };

  const updateHomeRoom = (
    patch: Partial<NonNullable<Teacher['homeRoom']>> | null
  ) => {
    if (!selected) return;
    if (patch === null) {
      onUpdateTeachers(
        state.teachers.map((t) =>
          t.id === selected.id ? { ...t, homeRoom: null } : t
        )
      );
      return;
    }

    const base = selected.homeRoom ?? {
      groupId: activeGroups[0]?.id ?? '',
      day: 0 as DayOfWeek,
      period: 1 as PeriodNumber,
      roomId: state.rooms.find((r) => !r.isVirtual)?.id ?? '',
    };

    onUpdateTeachers(
      state.teachers.map((t) =>
        t.id === selected.id ? { ...t, homeRoom: { ...base, ...patch } } : t
      )
    );
  };

  const handleAddTeacher = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const maxNum = state.teachers.reduce(
      (m, t) => Math.max(m, t.lookupNumber),
      0
    );
    const nextId = `9010${String(state.teachers.length + 1).padStart(2, '0')}`;
    const created: Teacher = {
      id: nextId,
      lookupNumber: maxNum + 1,
      name: newName.trim(),
      degree: newDegree.trim() || '-',
      position: newPosition.trim(),
      unavailableSlots: [],
      homeRoom: null,
    };
    onUpdateTeachers([...state.teachers, created]);
    setSelectedTeacherId(created.id);
    setNewName('');
    setNewDegree('');
    setNewPosition('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Teacher List */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-bold text-slate-800">
              รายชื่อครูผู้สอน ({state.teachers.length} คน)
            </h2>
          </div>
          <div className="divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
            {state.teachers.map((t) => {
              const isSelected = selected?.id === t.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setSelectedTeacherId(t.id)}
                  className={`p-3 cursor-pointer transition flex items-start justify-between gap-2 ${
                    isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {t.lookupNumber}. {t.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {t.id} • {t.degree}
                    </div>
                    {t.position && (
                      <div className="text-[11px] text-blue-700 mt-0.5">
                        {t.position}
                      </div>
                    )}
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {t.unavailableSlots.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] bg-rose-100 text-rose-800 px-1.5 py-0.5 rounded">
                          <CalendarOff className="w-3 h-3" />
                          ไม่สะดวก {t.unavailableSlots.length} คาบ
                        </span>
                      )}
                      {t.homeRoom && (
                        <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                          <Home className="w-3 h-3" />
                          Home Room
                        </span>
                      )}
                    </div>
                  </div>
                  {state.teachers.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateTeachers(
                          state.teachers.filter((item) => item.id !== t.id)
                        );
                      }}
                      title="ลบครู"
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Add Teacher Form */}
        <form
          onSubmit={handleAddTeacher}
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2.5"
        >
          <h3 className="text-xs font-bold text-slate-800">เพิ่มครูผู้สอนใหม่</h3>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="ชื่อ-สกุล (เช่น นายสมชาย ใจดี)"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            required
          />
          <input
            value={newDegree}
            onChange={(e) => setNewDegree(e.target.value)}
            placeholder="วุฒิการศึกษา"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
          <input
            value={newPosition}
            onChange={(e) => setNewPosition(e.target.value)}
            placeholder="หน้าที่พิเศษ / ตำแหน่ง (ถ้ามี)"
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-900"
          >
            <Plus className="w-4 h-4" />
            เพิ่มครู
          </button>
        </form>
      </div>

      {/* Right: Soft Constraints Editor for Selected Teacher */}
      {selected && (
        <div className="lg:col-span-8 space-y-4">
          {/* Teacher Profile Edit */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              ข้อมูลครู: {selected.name}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  ชื่อ-สกุล
                </label>
                <input
                  value={selected.name}
                  onChange={(e) =>
                    onUpdateTeachers(
                      state.teachers.map((t) =>
                        t.id === selected.id
                          ? { ...t, name: e.target.value }
                          : t
                      )
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  วุฒิการศึกษา
                </label>
                <input
                  value={selected.degree}
                  onChange={(e) =>
                    onUpdateTeachers(
                      state.teachers.map((t) =>
                        t.id === selected.id
                          ? { ...t, degree: e.target.value }
                          : t
                      )
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  หน้าที่พิเศษ
                </label>
                <input
                  value={selected.position}
                  onChange={(e) =>
                    onUpdateTeachers(
                      state.teachers.map((t) =>
                        t.id === selected.id
                          ? { ...t, position: e.target.value }
                          : t
                      )
                    )
                  }
                  placeholder="-"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Soft Constraint 1: Unavailable Slots */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  เงื่อนไขรอง: วัน/คาบที่ครูต้องการไม่สอน
                </h3>
                <p className="text-xs text-slate-500">
                  คลิกช่องวัน-คาบเพื่อทำเครื่องหมายว่าไม่สะดวกสอน (ระบบจะพยายามเลี่ยง แต่หากจัดไม่ลงจริงๆ อาจจัดลงได้)
                </p>
              </div>
              {selected.unavailableSlots.length > 0 && (
                <button
                  onClick={() =>
                    onUpdateTeachers(
                      state.teachers.map((t) =>
                        t.id === selected.id ? { ...t, unavailableSlots: [] } : t
                      )
                    )
                  }
                  className="text-xs text-rose-600 hover:underline"
                >
                  ล้างทั้งหมด
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-slate-100 text-xs">
                    <th className="p-2 border border-slate-200 w-24">
                      วัน (คลิกทั้งวัน)
                    </th>
                    {PERIODS.map((p) => (
                      <th
                        key={p.id}
                        className="p-1.5 border border-slate-200 text-center"
                      >
                        <div>คาบ {p.id}</div>
                        <div className="text-[9px] text-slate-500 font-normal">
                          {p.start}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((d) => (
                    <tr key={d.id}>
                      <td
                        onClick={() => toggleWholeDay(d.id)}
                        className="p-2 border border-slate-200 text-xs font-semibold text-slate-700 bg-slate-50 cursor-pointer hover:bg-slate-200 text-center"
                      >
                        {d.shortLabel}
                      </td>
                      {PERIODS.map((p) => {
                        const key = makeSlotKey(d.id, p.id);
                        const isOff = selected.unavailableSlots.includes(key);
                        const isWedAct =
                          d.id === state.settings.activityDay &&
                          state.settings.activityPeriods.includes(p.id);
                        return (
                          <td
                            key={p.id}
                            onClick={() => toggleUnavailable(d.id, p.id)}
                            className={`p-2 border border-slate-200 text-center text-xs cursor-pointer transition select-none ${
                              isOff
                                ? 'bg-rose-500 text-white font-bold'
                                : isWedAct
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-white hover:bg-rose-50 text-slate-400'
                            }`}
                          >
                            {isOff ? 'งด' : isWedAct ? 'กิจ' : 'ว่าง'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Soft Constraint 2: Home Room */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  เงื่อนไขรอง: กำหนดคาบ Home Room (1 คาบ/สัปดาห์)
                </h3>
                <p className="text-xs text-slate-500">
                  กำหนดกลุ่มเรียน วัน และคาบที่ครูท่านนี้จะพบนักเรียนประจำชั้น
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={selected.homeRoom !== null}
                  onChange={(e) => {
                    if (e.target.checked) updateHomeRoom({});
                    else updateHomeRoom(null);
                  }}
                />
                เปิดใช้ Home Room
              </label>
            </div>

            {selected.homeRoom && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-emerald-50/60 border border-emerald-200 rounded-xl p-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    กลุ่มเรียนที่ปรึกษา
                  </label>
                  <select
                    value={selected.homeRoom.groupId}
                    onChange={(e) => updateHomeRoom({ groupId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {activeGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.shortName} — {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    วัน
                  </label>
                  <select
                    value={selected.homeRoom.day}
                    onChange={(e) =>
                      updateHomeRoom({
                        day: Number(e.target.value) as DayOfWeek,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {DAYS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    คาบที่ (1 คาบ)
                  </label>
                  <select
                    value={selected.homeRoom.period}
                    onChange={(e) =>
                      updateHomeRoom({
                        period: Number(e.target.value) as PeriodNumber,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    {PERIODS.map((p) => (
                      <option key={p.id} value={p.id}>
                        คาบ {p.id} ({p.time})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ห้องเรียน
                  </label>
                  <select
                    value={selected.homeRoom.roomId ?? ''}
                    onChange={(e) => updateHomeRoom({ roomId: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                  >
                    <option value="">เลือกห้องว่างอัตโนมัติ</option>
                    {state.rooms
                      .filter((r) => !r.isVirtual)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id} — {r.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

