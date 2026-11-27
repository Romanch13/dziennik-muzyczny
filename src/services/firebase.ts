import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer, 
  setDoc, 
  deleteDoc,
  onSnapshot,
  Unsubscribe 
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  WorkshopDatabase,
  WorkspaceType,
  MonthData,
  JournalSnapshot,
  JournalSnapshotEntry,
  JournalSnapshotSummary
} from '../types/journal';

// Initialize Firebase App
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// CRITICAL: Initialize Firestore using the specific database ID provisioned
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Strip undefined properties recursively so Firestore setDoc never rejects optional fields
function sanitizeForFirestore<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// Validate connection
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'journal', 'current'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase Firestore is offline or not reachable.');
    }
    return false;
  }
}

const JOURNAL_DOC_PATH = 'journal/current';
const HISTORY_META_DOC_PATH = 'journal_meta/history_index';
const LOCAL_HISTORY_KEY = 'wm_journal_history';
const MAX_LOCAL_SNAPSHOTS = 15;
const MAX_CLOUD_HISTORY_ENTRIES = 40;

/**
 * Fetch the current journal database directly from Firestore server (with offline cache fallback)
 */
export async function getJournalFromFirestore(): Promise<WorkshopDatabase | null> {
  try {
    const journalDocRef = doc(db, 'journal', 'current');
    let snap;
    try {
      snap = await getDocFromServer(journalDocRef);
    } catch (serverErr) {
      const msg = serverErr instanceof Error ? serverErr.message : String(serverErr);
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('network')) {
        snap = await getDoc(journalDocRef);
      } else {
        throw serverErr;
      }
    }
    if (snap.exists()) {
      return snap.data() as WorkshopDatabase;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, JOURNAL_DOC_PATH);
  }
}

/**
 * Save or update the entire journal database in Firestore
 */
export async function saveJournalToFirestore(database: WorkshopDatabase): Promise<void> {
  try {
    const journalDocRef = doc(db, 'journal', 'current');
    const cleanDb = sanitizeForFirestore(database);
    const payload = {
      ...cleanDb,
      updatedAt: new Date().toISOString()
    };
    await setDoc(journalDocRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, JOURNAL_DOC_PATH);
  }
}

/**
 * Subscribe to real-time updates for multi-device sync
 */
export function subscribeToJournal(
  onData: (data: WorkshopDatabase) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const journalDocRef = doc(db, 'journal', 'current');
  return onSnapshot(
    journalDocRef,
    (snap) => {
      if (snap.exists() && !snap.metadata.hasPendingWrites) {
        const remoteData = snap.data() as WorkshopDatabase;
        if (remoteData && Array.isArray(remoteData.months)) {
          onData(remoteData);
        }
      }
    },
    (error) => {
      console.warn('Firestore subscription warning:', error);
      onError?.(error);
      handleFirestoreError(error, OperationType.GET, JOURNAL_DOC_PATH);
    }
  );
}

function summarizeMonths(months: MonthData[] | undefined): {
  monthsCount: number;
  total: number;
  lessonsCount: number;
} {
  if (!Array.isArray(months)) {
    return { monthsCount: 0, total: 0, lessonsCount: 0 };
  }
  let total = 0;
  let lessonsCount = 0;
  for (const m of months) {
    total += Number(m.grandTotal || 0);
    for (const w of m.weeks || []) {
      const days = [w.monday, w.friday, w.singleDay, ...(w.days || [])];
      for (const d of days) {
        if (d && Array.isArray(d.lessons)) {
          lessonsCount += d.lessons.length;
        }
      }
    }
    lessonsCount += (m.additional || []).length;
  }
  return {
    monthsCount: months.length,
    total,
    lessonsCount
  };
}

export function computeDatabaseSummary(dbData: WorkshopDatabase): JournalSnapshotSummary {
  const jag = summarizeMonths(dbData.months);
  const priv = summarizeMonths(dbData.privateMonths);
  return {
    jagodnoMonthsCount: jag.monthsCount,
    jagodnoTotal: jag.total,
    jagodnoLessonsCount: jag.lessonsCount,
    privateMonthsCount: priv.monthsCount,
    privateTotal: priv.total,
    privateLessonsCount: priv.lessonsCount
  };
}

function readLocalHistory(): JournalSnapshot[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHistory(snapshots: JournalSnapshot[]): void {
  try {
    const trimmed = snapshots.slice(0, MAX_LOCAL_SNAPSHOTS);
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(trimmed));
  } catch (err) {
    // If localStorage quota is tight, keep fewer snapshots
    try {
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(snapshots.slice(0, 5)));
    } catch {
      console.warn('Could not save local history snapshot:', err);
    }
  }
}

async function writeSnapshotToFirestore(snapshotRecord: JournalSnapshot): Promise<void> {
  const snapPath = `journal_history/${snapshotRecord.id}`;
  try {
    const snapDocRef = doc(db, 'journal_history', snapshotRecord.id);
    await setDoc(snapDocRef, sanitizeForFirestore(snapshotRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, snapPath);
  }

  try {
    const metaRef = doc(db, 'journal_meta', 'history_index');
    let existingEntries: JournalSnapshotEntry[] = [];
    try {
      const metaSnap = await getDocFromServer(metaRef);
      if (metaSnap.exists()) {
        const data = metaSnap.data() as { entries?: JournalSnapshotEntry[] };
        if (Array.isArray(data.entries)) {
          existingEntries = data.entries;
        }
      }
    } catch {
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists()) {
        const data = metaSnap.data() as { entries?: JournalSnapshotEntry[] };
        if (Array.isArray(data.entries)) {
          existingEntries = data.entries;
        }
      }
    }

    const entry: JournalSnapshotEntry = {
      id: snapshotRecord.id,
      createdAt: snapshotRecord.createdAt,
      action: snapshotRecord.action,
      workspace: snapshotRecord.workspace,
      summary: snapshotRecord.summary
    };

    const nextEntries = [
      entry,
      ...existingEntries.filter((e) => e.id !== entry.id)
    ].slice(0, MAX_CLOUD_HISTORY_ENTRIES);

    await setDoc(metaRef, sanitizeForFirestore({
      entries: nextEntries,
      updatedAt: snapshotRecord.createdAt
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, HISTORY_META_DOC_PATH);
  }
}

/**
 * Save a point-in-time snapshot locally and in Cloud Firestore
 */
export async function saveJournalSnapshot(
  database: WorkshopDatabase,
  action: string,
  workspace: WorkspaceType
): Promise<JournalSnapshotEntry> {
  const now = new Date().toISOString();
  const id = `snap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const cleanDb = sanitizeForFirestore(database);
  const summary = computeDatabaseSummary(cleanDb);

  const snapshotRecord: JournalSnapshot = {
    id,
    createdAt: now,
    action: action.slice(0, 180) || 'Zapis automatyczny',
    workspace,
    summary,
    snapshot: cleanDb
  };

  // Always persist to local history first so we never lose a checkpoint offline
  const local = readLocalHistory();
  writeLocalHistory([snapshotRecord, ...local.filter((s) => s.id !== id)]);

  // Persist to Cloud Firestore
  try {
    await writeSnapshotToFirestore(snapshotRecord);
  } catch (err) {
    console.warn('Cloud snapshot save failed (kept locally):', err);
  }

  return {
    id: snapshotRecord.id,
    createdAt: snapshotRecord.createdAt,
    action: snapshotRecord.action,
    workspace: snapshotRecord.workspace,
    summary: snapshotRecord.summary
  };
}

/**
 * Fetch available snapshot history entries (cloud + local fallback merged)
 */
export async function getJournalHistoryEntries(): Promise<JournalSnapshotEntry[]> {
  const localEntries: JournalSnapshotEntry[] = readLocalHistory().map(
    ({ id, createdAt, action, workspace, summary }) => ({
      id,
      createdAt,
      action,
      workspace,
      summary
    })
  );

  let cloudEntries: JournalSnapshotEntry[] = [];
  try {
    const metaRef = doc(db, 'journal_meta', 'history_index');
    let metaSnap;
    try {
      metaSnap = await getDocFromServer(metaRef);
    } catch {
      metaSnap = await getDoc(metaRef);
    }
    if (metaSnap.exists()) {
      const data = metaSnap.data() as { entries?: JournalSnapshotEntry[] };
      if (Array.isArray(data.entries)) {
        cloudEntries = data.entries;
      }
    }
  } catch (error) {
    console.warn('Could not load cloud history index, falling back to local history:', error);
  }

  const mergedMap = new Map<string, JournalSnapshotEntry>();
  for (const entry of [...cloudEntries, ...localEntries]) {
    if (entry && entry.id && !mergedMap.has(entry.id)) {
      mergedMap.set(entry.id, entry);
    }
  }

  return Array.from(mergedMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Fetch full snapshot payload by ID for restoring or downloading
 */
export async function getJournalSnapshotById(snapshotId: string): Promise<JournalSnapshot | null> {
  const local = readLocalHistory().find((s) => s.id === snapshotId);
  if (local && local.snapshot) {
    return local;
  }

  const snapPath = `journal_history/${snapshotId}`;
  try {
    const snapRef = doc(db, 'journal_history', snapshotId);
    const snap = await getDoc(snapRef);
    if (snap.exists()) {
      return snap.data() as JournalSnapshot;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, snapPath);
  }
}

async function deleteSnapshotsFromFirestore(idsToDelete: string[]): Promise<void> {
  if (idsToDelete.length === 0) return;
  const idSet = new Set(idsToDelete);

  // Update history index first so deleted items disappear from the list immediately
  try {
    const metaRef = doc(db, 'journal_meta', 'history_index');
    let existingEntries: JournalSnapshotEntry[] = [];
    try {
      const metaSnap = await getDocFromServer(metaRef);
      if (metaSnap.exists()) {
        const data = metaSnap.data() as { entries?: JournalSnapshotEntry[] };
        if (Array.isArray(data.entries)) {
          existingEntries = data.entries;
        }
      }
    } catch {
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists()) {
        const data = metaSnap.data() as { entries?: JournalSnapshotEntry[] };
        if (Array.isArray(data.entries)) {
          existingEntries = data.entries;
        }
      }
    }

    const nextEntries = existingEntries.filter((e) => !idSet.has(e.id));
    await setDoc(
      metaRef,
      sanitizeForFirestore({
        entries: nextEntries,
        updatedAt: new Date().toISOString()
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, HISTORY_META_DOC_PATH);
  }

  for (const snapshotId of idsToDelete) {
    const snapPath = `journal_history/${snapshotId}`;
    try {
      await deleteDoc(doc(db, 'journal_history', snapshotId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, snapPath);
    }
  }
}

/**
 * Delete a single snapshot from local history and Cloud Firestore
 */
export async function deleteJournalSnapshot(snapshotId: string): Promise<void> {
  const local = readLocalHistory().filter((s) => s.id !== snapshotId);
  writeLocalHistory(local);

  try {
    await deleteSnapshotsFromFirestore([snapshotId]);
  } catch (err) {
    console.warn('Cloud snapshot delete failed:', err);
  }
}

/**
 * Delete older snapshots while keeping the newest `keepCount` entries
 */
export async function deleteOldJournalSnapshots(keepCount = 5): Promise<number> {
  const allEntries = await getJournalHistoryEntries();
  if (allEntries.length <= keepCount) return 0;

  const toDeleteIds = allEntries.slice(keepCount).map((e) => e.id);
  const keepSet = new Set(allEntries.slice(0, keepCount).map((e) => e.id));

  const local = readLocalHistory().filter((s) => keepSet.has(s.id));
  writeLocalHistory(local);

  try {
    await deleteSnapshotsFromFirestore(toDeleteIds);
  } catch (err) {
    console.warn('Cloud old snapshots cleanup failed:', err);
  }

  return toDeleteIds.length;
}

