import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { defaultPatternForHours } from '../data/excelSeed';
import { computeTeacherHours } from '../lib/solver';
import type {
  CourseAssignment,
  EducationLevel,
  RoomType,
  TimetableState,
} from '../types/timetable';

interface CoursesTabProps {
  state: TimetableState;
  onUpdateAssignments: (next: CourseAssignment[]) => void;
}

function parsePattern(raw: string): number[] | null {
  const parts = raw
    .split(/[\s+,/]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= 11);
  return parts.length > 0 ? parts : null;
}

export const CoursesTab: React.FC<CoursesTabProps> = ({
  state,
  onUpdateAssignments,
}) => {
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [patternDrafts, setPatternDrafts] = useState<Record<string, string>>({});
  const [showAddModal, setShowAddModal] = useState(false);

  // Add course form state
  const [newCode, setNewCode] = useState('21901-0000');
  const [newName, setNewName] = useState('');
  const [newTheory, setNewTheory] = useState(1);
  const [newPractice, setNewPractice] = useState(2);
  const [newCredit, setNewCredit] = useState(2);
  const [newHours, setNewHours] = useState(3);
  const [newLevel, setNewLevel] = useState<EducationLevel>('ปวช.');
  const [newYearLabel, setNewYearLabel] = useState('ปวช. 1');
  const [newGroupIds, setNewGroupIds] = useState<string[]>(['692190101']);
  const [newTeacherId, setNewTeacherId] = useState(state.teachers[0]?.id ?? '901001');
  const [newRoomType, setNewRoomType] = useState<RoomType>('lab');

  const teacherHours = useMemo(
    () => computeTeacherHours(state.teachers, state.assignments, state.schedule),
    [state.teachers, state.assignments, state.schedule]
  );

  const groupMap = useMemo(
    () => new Map(state.groups.map((g) => [g.id, g])),
    [state.groups]
  );

  const yearLabels = useMemo(() => {
    const set = new Set(state.assignments.map((a) => a.yearLabel));
    return ['ALL', ...Array.from(set)];
  }, [state.assignments]);

  const filtered = useMemo(() => {
    if (filterYear === 'ALL') return state.assignments;
    return state.assignments.filter((a) => a.yearLabel === filterYear);
  }, [state.assignments, filterYear]);

  const handleTeacherChange = (id: string, teacherId: string) => {
    onUpdateAssignments(
      state.assignments.map((a) => (a.id === id ? { ...a, teacherId } : a))
    );
  };

  const handleRoomPrefChange = (id: string, value: string) => {
    if (value.startsWith('ROOM:')) {
      const rid = value.slice(5);
      onUpdateAssignments(
        state.assignments.map((a) =>
          a.id === id ? { ...a, fixedRoomId: rid } : a
        )
      );
    } else {
      onUpdateAssignments(
        state.assignments.map((a) =>
          a.id === id
            ? { ...a, fixedRoomId: undefined, preferredRoomType: value as RoomType }
            : a
        )
      );
    }
  };

  const handlePatternChange = (a: CourseAssignment, text: string) => {
    setPatternDrafts((prev) => ({ ...prev, [a.id]: text }));
    const parsed = parsePattern(text);
    if (parsed && parsed.reduce((s, n) => s + n, 0) === a.hoursPerWeek) {
      onUpdateAssignments(
        state.assignments.map((item) =>
          item.id === a.id ? { ...item, blockPattern: parsed } : item
        )
      );
    }
  };

  const handleHoursChange = (a: CourseAssignment, hours: number) => {
    const safeHours = Math.max(1, Math.min(20, hours));
    const nextPattern = defaultPatternForHours(safeHours, a.theory);
    setPatternDrafts((prev) => {
      const copy = { ...prev };
      delete copy[a.id];
      return copy;
    });
    onUpdateAssignments(
      state.assignments.map((item) =>
        item.id === a.id
          ? { ...item, hoursPerWeek: safeHours, blockPattern: nextPattern }
          : item
      )
    );
  };

  const handleAddCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || newGroupIds.length === 0) return;
    const created: CourseAssignment = {
      id: `c-custom-${Date.now()}`,
      code: newCode.trim() || '00000-0000',
      name: newName.trim(),
      theory: newTheory,
      practice: newPractice,
      credit: newCredit,
      hoursPerWeek: newHours,
      level: newLevel,
      yearLabel: newYearLabel,
      groupIds: newGroupIds,
      isCombined: newGroupIds.length > 1,
      teacherId: newTeacherId,
      blockPattern: defaultPatternForHours(newHours, newTheory),
      preferredRoomType: newRoomType,
    };
    onUpdateAssignments([...state.assignments, created]);
    setShowAddModal(false);
    setNewName('');
  };

  return (
    <div className="space-y-4">
      {/* Live Teacher Load Summary Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              สรุปภาระงานสอนครูรายสัปดาห์ (เกณฑ์ {state.settings.minTeacherHours}–
              {state.settings.maxTeacherHours} คาบ/สัปดาห์)
            </h2>
            <p className="text-xs text-slate-500">
              เปลี่ยนครูผู้สอนหรือปรับรูปแบบการแบ่งคาบในตารางด้านล่างได้ทันที
            </p>
          </div>
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="w-4 h-4" />
            เพิ่มรายวิชา
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {state.teachers.map((t) => {
            const hrs = teacherHours[t.id]?.assignedCourseHours ?? 0;
            const ok =
              hrs >= state.settings.minTeacherHours &&
              hrs <= state.settings.maxTeacherHours;
            return (
              <div
                key={t.id}
                className={`rounded-lg border p-2.5 ${
                  ok
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-rose-50/80 border-rose-200'
                }`}
              >
                <div className="text-xs font-semibold text-slate-800 truncate">
                  {t.lookupNumber}. {t.name.replace(/^(นาย|นางสาว|นาง)/, 'อ.')}
                </div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span
                    className={`text-lg font-bold ${
                      ok ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {hrs}
                  </span>
                  <span className="text-[10px] text-slate-600">
                    {ok
                      ? 'ผ่านเกณฑ์'
                      : hrs < state.settings.minTeacherHours
                        ? `ขาด ${state.settings.minTeacherHours - hrs} คาบ`
                        : `เกิน ${hrs - state.settings.maxTeacherHours} คาบ`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter & Courses Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-slate-50">
          <span className="text-xs font-semibold text-slate-600">ระดับชั้น:</span>
          {yearLabels.map((yl) => (
            <button
              key={yl}
              onClick={() => setFilterYear(yl)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                filterYear === yl
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {yl === 'ALL' ? `ทั้งหมด (${state.assignments.length})` : yl}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-xs font-semibold text-slate-700">
                <th className="p-2.5">ระดับ / กลุ่มเรียน</th>
                <th className="p-2.5">รหัสวิชา</th>
                <th className="p-2.5">ชื่อรายวิชา</th>
                <th className="p-2.5 text-center">ท-ป-น</th>
                <th className="p-2.5 text-center w-20">ชม./สัปดาห์</th>
                <th className="p-2.5 w-44">แบ่งคาบ (เช่น 3+2)</th>
                <th className="p-2.5 w-52">ครูผู้สอน</th>
                <th className="p-2.5 w-44">ห้องเรียน / ประเภท</th>
                <th className="p-2.5 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.map((a) => {
                const draft =
                  patternDrafts[a.id] ?? a.blockPattern.join('+');
                const parsed = parsePattern(draft);
                const validPattern =
                  parsed !== null &&
                  parsed.reduce((s, n) => s + n, 0) === a.hoursPerWeek;
                const grpText = a.groupIds
                  .map((gid) => groupMap.get(gid)?.shortName ?? gid)
                  .join(' + ');

                return (
                  <tr key={a.id} className="hover:bg-slate-50/80">
                    <td className="p-2.5 text-xs">
                      <div className="font-semibold text-slate-800">
                        {a.yearLabel}
                      </div>
                      <div className="text-slate-500">{grpText}</div>
                    </td>
                    <td className="p-2.5 font-mono text-xs text-slate-700">
                      {a.code}
                    </td>
                    <td className="p-2.5">
                      <div className="font-medium text-slate-900">{a.name}</div>
                      {a.note && (
                        <div className="text-[11px] text-amber-700">{a.note}</div>
                      )}
                    </td>
                    <td className="p-2.5 text-center text-xs text-slate-600">
                      {a.theory}-{a.practice}-{a.credit}
                    </td>
                    <td className="p-2.5 text-center">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={a.hoursPerWeek}
                        onChange={(e) =>
                          handleHoursChange(a, Number(e.target.value))
                        }
                        className="w-16 rounded border border-slate-300 px-2 py-1 text-center text-sm"
                      />
                    </td>
                    <td className="p-2.5">
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) => handlePatternChange(a, e.target.value)}
                        placeholder="เช่น 3+2"
                        className={`w-full rounded border px-2 py-1 text-xs font-mono ${
                          validPattern
                            ? 'border-slate-300 bg-white'
                            : 'border-rose-400 bg-rose-50 text-rose-800'
                        }`}
                      />
                      {!validPattern && (
                        <div className="text-[10px] text-rose-600 mt-0.5">
                          ผลรวมต้องเท่ากับ {a.hoursPerWeek} คาบ
                        </div>
                      )}
                    </td>
                    <td className="p-2.5">
                      <select
                        value={a.teacherId}
                        onChange={(e) =>
                          handleTeacherChange(a.id, e.target.value)
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        {state.teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.lookupNumber}. {t.name} ({teacherHours[t.id]?.assignedCourseHours ?? 0} ชม.)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-2.5">
                      <select
                        value={
                          a.fixedRoomId
                            ? `ROOM:${a.fixedRoomId}`
                            : a.preferredRoomType
                        }
                        onChange={(e) =>
                          handleRoomPrefChange(a.id, e.target.value)
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="lab">ห้องปฏิบัติการ (Lab ใดก็ได้)</option>
                        <option value="lecture">ห้องบรรยาย (Lecture)</option>
                        <option value="external">สถานประกอบการ / ออนไลน์</option>
                        <option value="any">ห้องใดก็ได้</option>
                        <optgroup label="ระบุห้องเฉพาะ">
                          {state.rooms.map((r) => (
                            <option key={r.id} value={`ROOM:${r.id}`}>
                              เจาะจง: {r.id}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                    </td>
                    <td className="p-2.5 text-center">
                      <button
                        onClick={() =>
                          onUpdateAssignments(
                            state.assignments.filter((item) => item.id !== a.id)
                          )
                        }
                        title="ลบรายวิชา"
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Course Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddCourse}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">เพิ่มรายวิชาใหม่</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  รหัสวิชา
                </label>
                <input
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ระดับ / ชั้นปี
                </label>
                <select
                  value={newYearLabel}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewYearLabel(val);
                    setNewLevel(val.startsWith('ปวส') ? 'ปวส.' : 'ปวช.');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="ปวช. 1">ปวช. 1</option>
                  <option value="ปวช. 2">ปวช. 2</option>
                  <option value="ปวช. 3">ปวช. 3</option>
                  <option value="ปวส. 1">ปวส. 1</option>
                  <option value="ปวส. 2">ปวส. 2</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                ชื่อรายวิชา
              </label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="เช่น การพัฒนาเว็บแอปพลิเคชัน"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              <div>
                <label className="block text-xs text-slate-600 mb-1">ท.</label>
                <input
                  type="number"
                  min={0}
                  value={newTheory}
                  onChange={(e) => setNewTheory(Number(e.target.value))}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">ป.</label>
                <input
                  type="number"
                  min={0}
                  value={newPractice}
                  onChange={(e) => setNewPractice(Number(e.target.value))}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">น.</label>
                <input
                  type="number"
                  min={0}
                  value={newCredit}
                  onChange={(e) => setNewCredit(Number(e.target.value))}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">ชม./สัปดาห์</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={newHours}
                  onChange={(e) => setNewHours(Number(e.target.value))}
                  className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ครูผู้สอน
                </label>
                <select
                  value={newTeacherId}
                  onChange={(e) => setNewTeacherId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  {state.teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ประเภทห้อง
                </label>
                <select
                  value={newRoomType}
                  onChange={(e) => setNewRoomType(e.target.value as RoomType)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="lab">ห้องปฏิบัติการ (Lab)</option>
                  <option value="lecture">ห้องบรรยาย</option>
                  <option value="external">สถานประกอบการ</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                กลุ่มเรียน (เลือกหลายกลุ่มกรณีเรียนรวม)
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 border border-slate-200 rounded-lg">
                {state.groups
                  .filter((g) => g.active)
                  .map((g) => {
                    const checked = newGroupIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs cursor-pointer border ${
                          checked
                            ? 'bg-blue-50 border-blue-400 text-blue-800'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewGroupIds([...newGroupIds, g.id]);
                            } else {
                              setNewGroupIds(
                                newGroupIds.filter((id) => id !== g.id)
                              );
                            }
                          }}
                        />
                        {g.shortName}
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                เพิ่มวิชา
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

