import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getIdToken,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  AiEngineMode,
  BudgetPlan,
  CalendarBlock,
  GripSettings,
  HabitItem,
  IntentionItem,
  LifeResetBlueprint,
  PointsLedgerEntry,
  StudyTask,
  WinRecord,
} from './types/grip';


const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function fetchAdminStatus(): Promise<{ isAdmin: boolean; role: string | null; permissions: string[] }> {
  const response = await authenticatedApiFetch('/api/admin/me');
  if (!response.ok) throw new Error('Unable to verify admin membership.');
  return response.json();
}

/** Sends Firebase ID-token-authenticated requests to the GRIP backend. */
export async function authenticatedApiFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in is required to use GRIP cloud services.');
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // A 401 is returned before protected route handlers execute, so one forced token
  // refresh and retry cannot duplicate an AI/admin mutation already accepted by GRIP.
  headers.set('Authorization', `Bearer ${await getIdToken(user)}`);
  const firstResponse = await fetch(input, { ...init, headers });
  if (firstResponse.status !== 401 || auth.currentUser?.uid !== user.uid) {
    return firstResponse;
  }

  headers.set('Authorization', `Bearer ${await getIdToken(user, true)}`);
  return fetch(input, { ...init, headers });
}

export async function signInWithGoogleAccount(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogleAccount(): Promise<void> {
  await signOut(auth);
}

function sanitizeCurrency(code?: string): string {
  const clean = (code || 'PTS').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
  return clean.length >= 3 ? clean : 'PTS';
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface WorkspaceSyncPayload {
  tasks: StudyTask[];
  blocks: CalendarBlock[];
  budget: BudgetPlan;
  ledger: PointsLedgerEntry[];
  intentions: IntentionItem[];
  wins: WinRecord[];
  dailyFocusLog: Record<string, number>;
  blueprint: LifeResetBlueprint;
  memoryText: string;
  habits?: HabitItem[];
}

export interface HydratedCloudState {
  preferences?: {
    lang?: 'ar' | 'en';
    theme?: 'dark' | 'light';
    bionicReading?: boolean;
    focusSpanMin?: number;
    dailyFocusGoalMin?: number;
    currency?: string;
    budgetTotal?: number;
    budgetPeriodDays?: number;
  };
  workspace?: Partial<WorkspaceSyncPayload>;
}

async function ensureUserProfileExists(
  user: User,
  preferredCurrency: string
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: (user.displayName || 'Grip User').slice(0, 120),
        email: (user.email || '').slice(0, 254),
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 1000) } : {}),
        role: 'user',
        preferredCurrency,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: (user.displayName || 'Grip User').slice(0, 120),
        ...(user.photoURL ? { photoURL: user.photoURL.slice(0, 1000) } : {}),
        preferredCurrency,
        role: 'user',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function syncUserProfileAndPreferences(
  user: User,
  settings: GripSettings,
  budget: BudgetPlan
): Promise<void> {
  if (!user.email || !user.emailVerified) return;

  const currency = sanitizeCurrency(budget.currency);
  await ensureUserProfileExists(user, currency);

  const prefPath = `users/${user.uid}/preferences/main`;
  const prefRef = doc(db, 'users', user.uid, 'preferences', 'main');
  try {
    await setDoc(prefRef, {
      uid: user.uid,
      lang: settings.lang === 'en' ? 'en' : 'ar',
      theme: settings.theme === 'light' ? 'light' : 'dark',
      bionicReading: Boolean(settings.bionicReading),
      focusSpanMin: Math.min(120, Math.max(5, Number(settings.focusSpanMin) || 25)),
      dailyFocusGoalMin: Math.min(720, Math.max(15, Number(settings.dailyFocusGoalMin) || 120)),
      currency,
      budgetTotal: Math.min(100_000_000, Math.max(0, Number(budget.totalEgp) || 0)),
      budgetPeriodDays: Math.min(365, Math.max(1, Number(budget.periodDays) || 7)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, prefPath);
  }
}

export async function loadUserPreferencesAndWorkspace(
  user: User
): Promise<HydratedCloudState | null> {
  if (!user.email || !user.emailVerified) return null;

  const prefPath = `users/${user.uid}/preferences/main`;
  const wsPath = `users/${user.uid}/workspace/main`;

  let preferences: HydratedCloudState['preferences'];
  let workspace: HydratedCloudState['workspace'];

  try {
    const prefSnap = await getDoc(doc(db, 'users', user.uid, 'preferences', 'main'));
    if (prefSnap.exists()) {
      const d = prefSnap.data();
      preferences = {
        lang: d.lang === 'en' ? 'en' : d.lang === 'ar' ? 'ar' : undefined,
        theme: d.theme === 'light' ? 'light' : d.theme === 'dark' ? 'dark' : undefined,
        bionicReading: typeof d.bionicReading === 'boolean' ? d.bionicReading : undefined,
        focusSpanMin: typeof d.focusSpanMin === 'number' ? d.focusSpanMin : undefined,
        dailyFocusGoalMin:
          typeof d.dailyFocusGoalMin === 'number' ? d.dailyFocusGoalMin : undefined,
        currency: typeof d.currency === 'string' ? d.currency : undefined,
        budgetTotal: typeof d.budgetTotal === 'number' ? d.budgetTotal : undefined,
        budgetPeriodDays: typeof d.budgetPeriodDays === 'number' ? d.budgetPeriodDays : undefined,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefPath);
  }

  try {
    const wsSnap = await getDoc(doc(db, 'users', user.uid, 'workspace', 'main'));
    if (wsSnap.exists()) {
      const w = wsSnap.data();
      workspace = {
        tasks: Array.isArray(w.tasks) ? (w.tasks as StudyTask[]) : undefined,
        blocks: Array.isArray(w.blocks) ? (w.blocks as CalendarBlock[]) : undefined,
        budget: w.budget && typeof w.budget === 'object' ? (w.budget as BudgetPlan) : undefined,
        ledger: Array.isArray(w.ledger) ? (w.ledger as PointsLedgerEntry[]) : undefined,
        intentions: Array.isArray(w.intentions) ? (w.intentions as IntentionItem[]) : undefined,
        wins: Array.isArray(w.wins) ? (w.wins as WinRecord[]) : undefined,
        dailyFocusLog:
          w.dailyFocusLog && typeof w.dailyFocusLog === 'object'
            ? (w.dailyFocusLog as Record<string, number>)
            : undefined,
        blueprint:
          w.blueprint && typeof w.blueprint === 'object'
            ? (w.blueprint as LifeResetBlueprint)
            : undefined,
        memoryText: typeof w.memoryText === 'string' ? w.memoryText : undefined,
        habits: Array.isArray(w.habits) ? (w.habits as HabitItem[]) : undefined,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }

  if (!preferences && !workspace) return null;
  return { preferences, workspace };
}

export async function saveUserWorkspaceSnapshot(
  user: User,
  payload: WorkspaceSyncPayload
): Promise<void> {
  if (!user.email || !user.emailVerified) return;

  const currency = sanitizeCurrency(payload.budget.currency);
  await ensureUserProfileExists(user, currency);

  const wsPath = `users/${user.uid}/workspace/main`;
  const wsRef = doc(db, 'users', user.uid, 'workspace', 'main');

  // Keep dailyFocusLog bounded to the latest 90 date keys
  const focusEntries = Object.entries(payload.dailyFocusLog || {})
    .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && v >= 0)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 90);
  const clampedFocusLog: Record<string, number> = Object.fromEntries(focusEntries);

  try {
    await setDoc(wsRef, {
      uid: user.uid,
      tasks: stripUndefined(payload.tasks.slice(0, 100)),
      blocks: stripUndefined(payload.blocks.slice(0, 100)),
      budget: stripUndefined({ ...payload.budget, currency }),
      ledger: stripUndefined(payload.ledger.slice(-200)),
      intentions: stripUndefined(payload.intentions.slice(0, 100)),
      wins: stripUndefined(payload.wins.slice(0, 100)),
      dailyFocusLog: clampedFocusLog,
      blueprint: stripUndefined(payload.blueprint || {}),
      memoryText: (payload.memoryText || '').slice(0, 16000),
      habits: stripUndefined((payload.habits || []).slice(0, 40)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, wsPath);
  }
}

export async function loadDeveloperAiEngine(user: User): Promise<AiEngineMode | null> {
  const path = 'developerConfig/ai';
  try {
    const snap = await getDoc(doc(db, 'developerConfig', 'ai'));
    if (!snap.exists()) return null;
    const engine = snap.data()?.aiEngine;
    if (
      engine === 'gemini' ||
      engine === 'ondevice' ||
      engine === 'opensource' ||
      engine === 'offline'
    ) {
      return engine;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveDeveloperAiEngine(
  user: User,
  aiEngine: AiEngineMode
): Promise<void> {
  const path = 'developerConfig/ai';
  try {
    await setDoc(doc(db, 'developerConfig', 'ai'), {
      aiEngine,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();
