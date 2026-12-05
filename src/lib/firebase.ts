import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  doc,
  getDoc,
  getFirestore,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import type { TimetableState } from '../types/timetable';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const LOCAL_STORAGE_KEY = 'learn_table_state_v1';
const FIRESTORE_COLLECTION = 'timetables';
const FIRESTORE_DOC_ID = 'it-901-2569';

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
}

export function getFirestoreDb(): Firestore | null {
  if (!isFirebaseConfigured()) return null;
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
    dbInstance = getFirestore(appInstance);
  }
  return dbInstance;
}

export function loadLocalState(): TimetableState | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TimetableState;
  } catch {
    return null;
  }
}

export function saveLocalState(state: TimetableState): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadFromFirestore(): Promise<{
  state: TimetableState | null;
  connected: boolean;
  error?: string;
}> {
  const db = getFirestoreDb();
  if (!db) {
    return { state: null, connected: false, error: 'ไม่ได้ตั้งค่า Firebase' };
  }
  try {
    const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return { state: snap.data() as TimetableState, connected: true };
    }
    return { state: null, connected: true };
  } catch (err) {
    return {
      state: null,
      connected: false,
      error: err instanceof Error ? err.message : 'เชื่อมต่อ Firestore ไม่สำเร็จ',
    };
  }
}

export async function saveToFirestore(
  state: TimetableState
): Promise<{ ok: boolean; error?: string }> {
  saveLocalState(state);
  const db = getFirestoreDb();
  if (!db) {
    return { ok: false, error: 'ไม่ได้ตั้งค่า Firebase (บันทึกเฉพาะในเครื่อง)' };
  }
  try {
    const ref = doc(db, FIRESTORE_COLLECTION, FIRESTORE_DOC_ID);
    const sanitized = JSON.parse(JSON.stringify(state)) as TimetableState;
    await setDoc(ref, sanitized);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'บันทึกขึ้น Firestore ไม่สำเร็จ',
    };
  }
}

