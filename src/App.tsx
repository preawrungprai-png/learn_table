import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Cloud,
  CloudOff,
  Printer,
  RefreshCw,
  Save,
  Settings,
  Users,
  Building2,
  X,
} from 'lucide-react';
import { createInitialTimetableState } from './data/excelSeed';
import {
  isFirebaseConfigured,
  loadFromFirestore,
  loadLocalState,
  saveLocalState,
  saveToFirestore,
} from './lib/firebase';
import { autoScheduleTimetable, validateTimetable } from './lib/solver';
import type {
  CourseAssignment,
  DepartmentSettings,
  Room,
  ScheduledBlock,
  StudentGroup,
  Teacher,
  TimetableState,
} from './types/timetable';
import { ScheduleBoard } from './components/ScheduleBoard';
import { CoursesTab } from './components/CoursesTab';
import { TeachersTab } from './components/TeachersTab';
import { GroupsRoomsTab } from './components/GroupsRoomsTab';
import { PrintView } from './components/PrintView';

type TabKey = 'schedule' | 'courses' | 'teachers' | 'groups' | 'print';

export function App() {
  const [state, setState] = useState<TimetableState>(() => {
    const local = loadLocalState();
    if (local) return local;
    const initial = createInitialTimetableState();
    const solved = autoScheduleTimetable(initial);
    return { ...initial, schedule: solved.schedule };
  });

  const [activeTab, setActiveTab] = useState<TabKey>('schedule');
  const [lastSolveMsg, setLastSolveMsg] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<
    'idle' | 'saving' | 'synced' | 'offline'
  >(isFirebaseConfigured() ? 'idle' : 'offline');
  const [syncMessage, setSyncMessage] = useState<string>('');
  const [showSettings, setShowSettings] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<DepartmentSettings>(
    state.settings
  );

  // Initial load from Firestore (if already saved there)
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!isFirebaseConfigured()) return;
      const res = await loadFromFirestore();
      if (!mounted) return;
      if (res.connected && res.state) {
        setState(res.state);
        saveLocalState(res.state);
        setSyncStatus('synced');
        setSyncMessage('ซิงค์จาก Firebase แล้ว');
      } else if (res.connected) {
        setSyncStatus('idle');
        setSyncMessage('เชื่อมต่อ Firebase แล้ว (ยังไม่มีข้อมูลบนคลาวด์)');
      } else {
        setSyncStatus('offline');
        setSyncMessage(res.error ?? 'โหมดออฟไลน์');
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Persist locally on every state edit
  useEffect(() => {
    saveLocalState(state);
  }, [state]);

  const violations = useMemo(() => validateTimetable(state), [state]);
  const hardCount = violations.filter((v) => v.severity === 'hard').length;
  const softCount = violations.filter((v) => v.severity === 'soft').length;

  const updateState = (updater: (prev: TimetableState) => TimetableState) => {
    setState((prev) => ({
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    }));
    if (syncStatus === 'synced') setSyncStatus('idle');
  };

  const handleAutoSchedule = () => {
    const res = autoScheduleTimetable(state);
    updateState((prev) => ({ ...prev, schedule: res.schedule }));
    setLastSolveMsg(
      `จัดตารางอัตโนมัติเสร็จสิ้น (${res.stats.durationMs} ms) — ลงตารางแล้ว ${res.stats.scheduledCourseBlocks}/${res.stats.totalCourseBlocks} ช่วงวิชา` +
        (res.stats.homeroomsRequested > 0
          ? ` • Home Room ${res.stats.homeroomsScheduled}/${res.stats.homeroomsRequested}`
          : '')
    );
  };

  const handleClearSchedule = () => {
    updateState((prev) => ({
      ...prev,
      schedule: prev.schedule.filter((b) => b.isLocked && b.kind === 'course'),
    }));
    setLastSolveMsg('ล้างตารางที่ไม่ถูกล็อกแล้ว');
  };

  const handleSaveCloud = async () => {
    setSyncStatus('saving');
    const res = await saveToFirestore(state);
    if (res.ok) {
      setSyncStatus('synced');
      setSyncMessage('บันทึกลง Firebase Firestore แล้ว');
    } else {
      setSyncStatus('offline');
      setSyncMessage(res.error ?? 'บันทึกไม่สำเร็จ');
    }
  };

  const handleResetToExcel = () => {
    if (
      !window.confirm(
        'ต้องการรีเซ็ตข้อมูลทั้งหมดกลับเป็นค่าเริ่มต้นจากไฟล์ Excel หรือไม่?'
      )
    ) {
      return;
    }
    const fresh = createInitialTimetableState();
    const solved = autoScheduleTimetable(fresh);
    const next = { ...fresh, schedule: solved.schedule };
    setState(next);
    setLastSolveMsg('รีเซ็ตเป็นข้อมูลจาก Excel และจัดตารางใหม่เรียบร้อยแล้ว');
  };

  const tabs: { key: TabKey; label: string; icon: React.ReactNode }[] = [
    {
      key: 'schedule',
      label: 'ตารางสอน & จัดตาราง',
      icon: <CalendarDays className="w-4 h-4" />,
    },
    {
      key: 'courses',
      label: 'รายวิชา & ภาระงานครู',
      icon: <BookOpen className="w-4 h-4" />,
    },
    {
      key: 'teachers',
      label: 'ครู & เงื่อนไขรอง',
      icon: <Users className="w-4 h-4" />,
    },
    {
      key: 'groups',
      label: 'กลุ่มเรียน & ห้องเรียน',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      key: 'print',
      label: 'พิมพ์ตารางสอน',
      icon: <Printer className="w-4 h-4" />,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-blue-600 text-white font-bold text-sm">
                IT
              </span>
              <div>
                <h1 className="text-base font-bold text-slate-900 leading-tight">
                  ระบบจัดตารางสอน — {state.settings.departmentName}
                </h1>
                <p className="text-xs text-slate-500">
                  {state.settings.collegeName} • ภาคเรียน{' '}
                  {state.settings.semester}/{state.settings.academicYear} •{' '}
                  <span
                    className={
                      hardCount === 0
                        ? 'text-emerald-700 font-semibold'
                        : 'text-rose-600 font-semibold'
                    }
                  >
                    Hard: {hardCount} แจ้งเตือน
                  </span>{' '}
                  •{' '}
                  <span className="text-amber-700">
                    Soft: {softCount}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Firebase Sync Badge & Button */}
            <div className="text-xs text-slate-500 hidden sm:flex items-center gap-1 mr-1">
              {syncStatus === 'offline' ? (
                <CloudOff className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Cloud className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span>
                {syncMessage ||
                  (syncStatus === 'synced'
                    ? 'ซิงค์แล้ว'
                    : syncStatus === 'saving'
                      ? 'กำลังบันทึก...'
                      : 'พร้อมซิงค์ Firebase')}
              </span>
            </div>

            <button
              onClick={handleSaveCloud}
              disabled={syncStatus === 'saving'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              บันทึก Firebase
            </button>

            <button
              onClick={() => {
                setSettingsDraft(structuredClone(state.settings));
                setShowSettings(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              ตั้งค่า
            </button>

            <button
              onClick={handleResetToExcel}
              title="รีเซ็ตข้อมูลกลับเป็นไฟล์ Excel เริ่มต้น"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              รีเซ็ต Excel
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-[1440px] mx-auto px-4 flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition cursor-pointer ${
                activeTab === t.key
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4">
        {activeTab === 'schedule' && (
          <ScheduleBoard
            state={state}
            violations={violations}
            lastSolveMsg={lastSolveMsg}
            onAutoSchedule={handleAutoSchedule}
            onClearSchedule={handleClearSchedule}
            onUpdateSchedule={(next: ScheduledBlock[]) =>
              updateState((prev) => ({ ...prev, schedule: next }))
            }
          />
        )}
        {activeTab === 'courses' && (
          <CoursesTab
            state={state}
            onUpdateAssignments={(next: CourseAssignment[]) =>
              updateState((prev) => ({ ...prev, assignments: next }))
            }
          />
        )}
        {activeTab === 'teachers' && (
          <TeachersTab
            state={state}
            onUpdateTeachers={(next: Teacher[]) =>
              updateState((prev) => ({ ...prev, teachers: next }))
            }
          />
        )}
        {activeTab === 'groups' && (
          <GroupsRoomsTab
            state={state}
            onUpdateGroups={(next: StudentGroup[]) =>
              updateState((prev) => ({ ...prev, groups: next }))
            }
            onUpdateRooms={(next: Room[]) =>
              updateState((prev) => ({ ...prev, rooms: next }))
            }
          />
        )}
        {activeTab === 'print' && <PrintView state={state} />}
      </main>

      {/* Department Settings Modal */}
      {showSettings && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                ตั้งค่าสถานศึกษา ภาคเรียน และผู้ลงนาม
              </h3>
              <button
                onClick={() => setShowSettings(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  สถานศึกษา
                </label>
                <input
                  value={settingsDraft.collegeName}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      collegeName: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  แผนกวิชา
                </label>
                <input
                  value={settingsDraft.departmentName}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      departmentName: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ภาคเรียนที่
                </label>
                <select
                  value={settingsDraft.semester}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      semester: e.target.value as '1' | '2',
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="1">1</option>
                  <option value="2">2</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  ปีการศึกษา
                </label>
                <input
                  value={settingsDraft.academicYear}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      academicYear: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  คาบสอนครูต่ำสุด/สัปดาห์
                </label>
                <input
                  type="number"
                  value={settingsDraft.minTeacherHours}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      minTeacherHours: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  คาบสอนครูสูงสุด/สัปดาห์
                </label>
                <input
                  type="number"
                  value={settingsDraft.maxTeacherHours}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      maxTeacherHours: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-700">
                ผู้ลงนามท้ายตารางสอน (4 ตำแหน่ง)
              </div>
              {settingsDraft.signatories.map((s, idx) => (
                <div key={idx} className="grid grid-cols-2 gap-2">
                  <input
                    value={s.role}
                    onChange={(e) => {
                      const next = [...settingsDraft.signatories];
                      next[idx] = { ...next[idx], role: e.target.value };
                      setSettingsDraft({ ...settingsDraft, signatories: next });
                    }}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <input
                    value={s.name}
                    onChange={(e) => {
                      const next = [...settingsDraft.signatories];
                      next[idx] = { ...next[idx], name: e.target.value };
                      setSettingsDraft({ ...settingsDraft, signatories: next });
                    }}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                onClick={() => setShowSettings(false)}
                className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm"
              >
                ยกเลิก
              </button>
              <button
                onClick={() => {
                  updateState((prev) => ({ ...prev, settings: settingsDraft }));
                  setShowSettings(false);
                }}
                className="rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                บันทึกการตั้งค่า
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

