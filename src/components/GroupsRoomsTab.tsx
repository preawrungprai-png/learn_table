import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  DAYS,
  PERIODS,
  PRESET_SLOTS,
  makeSlotKey,
} from '../data/excelSeed';
import type {
  DayOfWeek,
  PeriodNumber,
  Room,
  RoomType,
  StudentGroup,
  TimetableState,
} from '../types/timetable';

interface GroupsRoomsTabProps {
  state: TimetableState;
  onUpdateGroups: (next: StudentGroup[]) => void;
  onUpdateRooms: (next: Room[]) => void;
}

export const GroupsRoomsTab: React.FC<GroupsRoomsTabProps> = ({
  state,
  onUpdateGroups,
  onUpdateRooms,
}) => {
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    state.groups[0]?.id ?? ''
  );

  // Add room state
  const [newRoomId, setNewRoomId] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomType, setNewRoomType] = useState<RoomType>('lab');
  const [newRoomCap, setNewRoomCap] = useState(40);

  const selectedGroup =
    state.groups.find((g) => g.id === selectedGroupId) ?? state.groups[0];

  const toggleGroupSlot = (day: DayOfWeek, period: PeriodNumber) => {
    if (!selectedGroup) return;
    const key = makeSlotKey(day, period);
    const exists = selectedGroup.allowedSlots.includes(key);
    const nextSlots = exists
      ? selectedGroup.allowedSlots.filter((s) => s !== key)
      : [...selectedGroup.allowedSlots, key];

    onUpdateGroups(
      state.groups.map((g) =>
        g.id === selectedGroup.id ? { ...g, allowedSlots: nextSlots } : g
      )
    );
  };

  const applyPreset = (slots: typeof PRESET_SLOTS.pvcDaytime) => {
    if (!selectedGroup) return;
    onUpdateGroups(
      state.groups.map((g) =>
        g.id === selectedGroup.id ? { ...g, allowedSlots: [...slots] } : g
      )
    );
  };

  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const id = newRoomId.trim().toUpperCase();
    if (!id || state.rooms.some((r) => r.id === id)) return;
    const created: Room = {
      id,
      name: newRoomName.trim() || `ห้อง ${id}`,
      type: newRoomType,
      capacity: newRoomCap,
      isVirtual: newRoomType === 'external',
    };
    onUpdateRooms([...state.rooms, created]);
    setNewRoomId('');
    setNewRoomName('');
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Student Groups & Allowed Time Windows */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-3.5 border-b border-slate-200 bg-slate-50">
            <h2 className="text-sm font-bold text-slate-900">
              กลุ่มเรียนทั้งหมด ({state.groups.length} กลุ่ม)
            </h2>
            <p className="text-xs text-slate-500">
              เลือกกลุ่มเพื่อตั้งค่าช่วงเวลาเรียน (ปวช. / ปวส.) หรือเปิด-ปิดกลุ่ม
            </p>
          </div>
          <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
            {state.groups.map((g) => {
              const isSelected = selectedGroup?.id === g.id;
              return (
                <div
                  key={g.id}
                  onClick={() => setSelectedGroupId(g.id)}
                  className={`p-3 cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">
                        {g.shortName}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          g.level === 'ปวช.'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-purple-100 text-purple-800'
                        }`}
                      >
                        {g.level}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {g.id} • {g.name}
                    </div>
                  </div>
                  <label
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={g.active}
                      onChange={(e) =>
                        onUpdateGroups(
                          state.groups.map((item) =>
                            item.id === g.id
                              ? { ...item, active: e.target.checked }
                              : item
                          )
                        )
                      }
                    />
                    {g.active ? 'เปิดใช้งาน' : 'ปิด'}
                  </label>
                </div>
              );
            })}
          </div>
        </div>

        {/* Allowed Slots Matrix */}
        {selectedGroup && (
          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  ช่วงเวลาที่อนุญาตให้เรียน: {selectedGroup.shortName} ({selectedGroup.level})
                </h3>
                <p className="text-xs text-slate-500">
                  เปิดไว้ {selectedGroup.allowedSlots.length}/55 คาบ • คลิกช่องเพื่อเปิด/ปิดรายคาบ
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  onClick={() => applyPreset(PRESET_SLOTS.pvcDaytime)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100"
                >
                  ปวช. ปกติ (คาบ 1–9)
                </button>
                <button
                  onClick={() => applyPreset(PRESET_SLOTS.pvsFullDay)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 text-purple-900 hover:bg-purple-100"
                >
                  ปวส. เต็มวัน (คาบ 1–11)
                </button>
                <button
                  onClick={() => applyPreset(PRESET_SLOTS.pvsAfternoonEvening)}
                  className="text-xs px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 hover:bg-indigo-100"
                >
                  ปวส. บ่าย–ค่ำ (คาบ 5–11)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-slate-100 text-xs">
                    <th className="p-2 border border-slate-200 w-20">วัน</th>
                    {PERIODS.map((p) => (
                      <th
                        key={p.id}
                        className="p-1 border border-slate-200 text-center"
                      >
                        <div>{p.id}</div>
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
                      <td className="p-2 border border-slate-200 text-xs font-semibold bg-slate-50 text-center">
                        {d.shortLabel}
                      </td>
                      {PERIODS.map((p) => {
                        const key = makeSlotKey(d.id, p.id);
                        const allowed = selectedGroup.allowedSlots.includes(key);
                        const isWedAct =
                          d.id === state.settings.activityDay &&
                          state.settings.activityPeriods.includes(p.id);
                        return (
                          <td
                            key={p.id}
                            onClick={() => toggleGroupSlot(d.id, p.id)}
                            className={`p-2 border border-slate-200 text-center text-[11px] cursor-pointer select-none ${
                              isWedAct
                                ? 'bg-amber-100 text-amber-800 font-semibold'
                                : allowed
                                  ? 'bg-emerald-500 text-white font-semibold'
                                  : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            {isWedAct ? 'กิจ' : allowed ? 'เปิด' : 'ปิด'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Section 2: Rooms */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            ห้องเรียนและห้องปฏิบัติการ ({state.rooms.length} ห้อง)
          </h2>
          <p className="text-xs text-slate-500">
            ระบบจัดตารางจะป้องกันไม่ให้ 2 วิชาใช้ห้องเดียวกันในเวลาเดียวกัน (ยกเว้นห้องเสมือน เช่น สถานประกอบการ)
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {state.rooms.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-slate-200 p-3 flex items-start justify-between gap-2 bg-slate-50/70"
            >
              <div>
                <div className="text-sm font-bold text-slate-900">{r.id}</div>
                <div className="text-xs text-slate-600">{r.name}</div>
                <div className="mt-1 flex gap-1.5 text-[10px]">
                  <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-medium">
                    {r.type === 'lab'
                      ? 'ห้อง Lab'
                      : r.type === 'lecture'
                        ? 'ห้องบรรยาย'
                        : r.type === 'external'
                          ? 'สถานประกอบการ/ออนไลน์'
                          : 'ทั่วไป'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                    จุ {r.capacity}
                  </span>
                </div>
              </div>
              {state.rooms.length > 1 && (
                <button
                  onClick={() =>
                    onUpdateRooms(state.rooms.filter((item) => item.id !== r.id))
                  }
                  className="p-1 text-slate-400 hover:text-rose-600"
                  title="ลบห้อง"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddRoom}
          className="pt-3 border-t border-slate-200 flex flex-wrap items-end gap-2.5"
        >
          <div>
            <label className="block text-xs text-slate-600 mb-1">รหัสห้อง</label>
            <input
              value={newRoomId}
              onChange={(e) => setNewRoomId(e.target.value)}
              placeholder="เช่น IT7"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm w-28"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">ชื่อห้อง</label>
            <input
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              placeholder="เช่น ห้องปฏิบัติการ IT7"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm w-56"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">ประเภท</label>
            <select
              value={newRoomType}
              onChange={(e) => setNewRoomType(e.target.value as RoomType)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="lab">ห้องปฏิบัติการ (Lab)</option>
              <option value="lecture">ห้องบรรยาย</option>
              <option value="external">สถานประกอบการ/เสมือน</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">ความจุ</label>
            <input
              type="number"
              min={1}
              value={newRoomCap}
              onChange={(e) => setNewRoomCap(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm w-20"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            เพิ่มห้องเรียน
          </button>
        </form>
      </div>
    </div>
  );
};

