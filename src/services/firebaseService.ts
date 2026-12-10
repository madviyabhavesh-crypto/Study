import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AssistantSettings,
  CloudUser,
  ConversationEntry,
  DriveFileItem,
  DriveFilePin,
  MemoryCategory,
  MusicCategory,
  MusicEqualizerPreset,
  MusicPlaylist,
  MusicTrack,
  SmartMemoryItem,
} from '../types/assistant';

export const WORKSPACE_SCOPES = [
  // Google Drive scopes
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  // Gmail scopes
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
] as const;

export const DRIVE_SCOPES = WORKSPACE_SCOPES;

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Strictly in-memory OAuth access token cache (never persisted to Web Storage)
let cachedAccessToken: string | null = null;
let connectionTested = false;

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  const errMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: errMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Firestore client is offline.');
    }
  }
}

void testConnection();

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `item_${Date.now()}`;
}

function toCloudUser(user: User): CloudUser {
  return {
    uid: user.uid,
    displayName: (user.displayName || 'Bhavesh AI User').trim().slice(0, 120),
    email: (user.email || 'user@example.com').trim().slice(0, 200),
    photoURL: user.photoURL ? user.photoURL.trim().slice(0, 500) : undefined,
  };
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
}

export function initAuth(onUserChange: (user: CloudUser | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, (firebaseUser) => {
    if (!firebaseUser) {
      cachedAccessToken = null;
      onUserChange(null);
      return;
    }
    onUserChange(toCloudUser(firebaseUser));
  });
}

export async function googleSignIn(): Promise<{
  user: CloudUser;
  accessToken: string | null;
}> {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent',
    include_granted_scopes: 'true',
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  cachedAccessToken = credential?.accessToken ?? null;

  const cloudUser = toCloudUser(result.user);
  await upsertUserProfile(cloudUser);

  return {
    user: cloudUser,
    accessToken: cachedAccessToken,
  };
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export async function upsertUserProfile(user: CloudUser): Promise<void> {
  const uid = sanitizeDocId(user.uid);
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = {
    uid,
    displayName: (user.displayName || 'Bhavesh AI User').trim().slice(0, 120),
    email: (user.email || 'user@example.com').trim().slice(0, 200),
    updatedAt: serverTimestamp(),
  };
  if (user.photoURL && user.photoURL.trim()) {
    payload.photoURL = user.photoURL.trim().slice(0, 500);
  }

  try {
    await setDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const VALID_VOICE_NAMES = new Set([
  'india-ananya',
  'india-rohan',
  'india-diya',
  'india-aarav',
  'india-meera',
  'india-kabir',
  'Zephyr',
  'Puck',
  'Kore',
  'Aoede',
  'Charon',
  'Fenrir',
]);

function normalizeVoiceName(value: unknown): AssistantSettings['voiceName'] {
  return typeof value === 'string' && VALID_VOICE_NAMES.has(value)
    ? (value as AssistantSettings['voiceName'])
    : 'Zephyr';
}

function normalizeBatteryThreshold(value: unknown): number {
  const num = typeof value === 'number' ? Math.round(value) : 20;
  if (!Number.isFinite(num)) return 20;
  return Math.min(50, Math.max(5, num));
}

const VALID_EQ_PRESETS: ReadonlySet<MusicEqualizerPreset> = new Set([
  'balanced',
  'bass_boost',
  'bollywood_pop',
  'vocal_clear',
  'acoustic',
  'club',
]);

function normalizeMusicVolume(val: unknown): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : 0.85;
  return Math.max(0, Math.min(1, Number(num.toFixed(2))));
}

function normalizeEqPreset(val: unknown): MusicEqualizerPreset {
  return typeof val === 'string' && VALID_EQ_PRESETS.has(val as MusicEqualizerPreset)
    ? (val as MusicEqualizerPreset)
    : 'balanced';
}

function normalizeEqBands(val: unknown): number[] {
  if (Array.isArray(val) && val.length === 5) {
    return val.map((v) =>
      Math.max(-12, Math.min(12, Math.round(typeof v === 'number' && Number.isFinite(v) ? v : 0)))
    );
  }
  return [0, 0, 0, 0, 0];
}

export async function saveCloudSettings(
  uid: string,
  settings: AssistantSettings
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/settings/preferences`;
  const payload = {
    userId: safeUid,
    glowIntensity: settings.glowIntensity === 'standard' ? 'standard' : 'high',
    ambientMotion: Boolean(settings.ambientMotion),
    hapticFeedback: Boolean(settings.hapticFeedback),
    voiceLanguage:
      settings.voiceLanguage === 'Hindi' || settings.voiceLanguage === 'English (US)'
        ? settings.voiceLanguage
        : 'English (India)',
    speakingSpeed:
      settings.speakingSpeed === 'slow' ||
      settings.speakingSpeed === 'fast' ||
      settings.speakingSpeed === 'very_fast'
        ? settings.speakingSpeed
        : 'normal',
    voiceName: normalizeVoiceName(settings.voiceName),
    lowBatteryThreshold: normalizeBatteryThreshold(settings.lowBatteryThreshold),
    lowBatteryAlertsEnabled: Boolean(settings.lowBatteryAlertsEnabled),
    batteryVoiceAlertsEnabled: Boolean(settings.batteryVoiceAlertsEnabled),
    smartBatterySaverEnabled: Boolean(settings.smartBatterySaverEnabled),
    reminderNotificationsEnabled: Boolean(settings.reminderNotificationsEnabled),
    musicVolume: normalizeMusicVolume(settings.musicVolume),
    musicEqPreset: normalizeEqPreset(settings.musicEqPreset),
    musicEqBands: normalizeEqBands(settings.musicEqBands),
    musicBackgroundPlayback: settings.musicBackgroundPlayback !== false,
    phoneConfirmSensitive: settings.phoneConfirmSensitive !== false,
    phoneScreenAccessAuthorized: Boolean(settings.phoneScreenAccessAuthorized),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', safeUid, 'settings', 'preferences'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeCloudSettings(
  uid: string,
  onSettings: (settings: AssistantSettings) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/settings/preferences`;
  return onSnapshot(
    doc(db, 'users', safeUid, 'settings', 'preferences'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onSettings({
        glowIntensity: data.glowIntensity === 'standard' ? 'standard' : 'high',
        ambientMotion: typeof data.ambientMotion === 'boolean' ? data.ambientMotion : true,
        hapticFeedback: typeof data.hapticFeedback === 'boolean' ? data.hapticFeedback : true,
        voiceLanguage:
          data.voiceLanguage === 'Hindi' || data.voiceLanguage === 'English (US)'
            ? data.voiceLanguage
            : 'English (India)',
        speakingSpeed:
          data.speakingSpeed === 'slow' ||
          data.speakingSpeed === 'fast' ||
          data.speakingSpeed === 'very_fast'
            ? data.speakingSpeed
            : 'normal',
        voiceName: normalizeVoiceName(data.voiceName),
        lowBatteryThreshold: normalizeBatteryThreshold(data.lowBatteryThreshold),
        lowBatteryAlertsEnabled:
          typeof data.lowBatteryAlertsEnabled === 'boolean'
            ? data.lowBatteryAlertsEnabled
            : true,
        batteryVoiceAlertsEnabled:
          typeof data.batteryVoiceAlertsEnabled === 'boolean'
            ? data.batteryVoiceAlertsEnabled
            : true,
        smartBatterySaverEnabled:
          typeof data.smartBatterySaverEnabled === 'boolean'
            ? data.smartBatterySaverEnabled
            : false,
        reminderNotificationsEnabled:
          typeof data.reminderNotificationsEnabled === 'boolean'
            ? data.reminderNotificationsEnabled
            : false,
        musicVolume: normalizeMusicVolume(data.musicVolume),
        musicEqPreset: normalizeEqPreset(data.musicEqPreset),
        musicEqBands: normalizeEqBands(data.musicEqBands),
        musicBackgroundPlayback:
          typeof data.musicBackgroundPlayback === 'boolean'
            ? data.musicBackgroundPlayback
            : true,
        phoneConfirmSensitive:
          typeof data.phoneConfirmSensitive === 'boolean'
            ? data.phoneConfirmSensitive
            : true,
        phoneScreenAccessAuthorized:
          typeof data.phoneScreenAccessAuthorized === 'boolean'
            ? data.phoneScreenAccessAuthorized
            : false,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function saveCloudConversationEntry(
  uid: string,
  entry: ConversationEntry
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(entry.id);
  const path = `users/${safeUid}/conversations/${safeId}`;
  const cleanUserText = entry.userText.trim().slice(0, 1000) || '(voice)';
  const cleanReplyText = entry.replyText.trim().slice(0, 1500) || '(reply)';
  const cleanTimestamp = entry.timestamp.trim().slice(0, 40) || new Date().toLocaleTimeString();

  const payload: Record<string, unknown> = {
    id: safeId,
    userId: safeUid,
    userText: cleanUserText,
    replyText: cleanReplyText,
    language: entry.language === 'hi' ? 'hi' : 'en',
    timestamp: cleanTimestamp,
    createdAt: serverTimestamp(),
  };

  if (entry.actionLabel && entry.actionLabel.trim()) {
    payload.actionLabel = entry.actionLabel.trim().slice(0, 120);
  }
  if (entry.savedToMemory) {
    payload.savedToMemory = true;
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'conversations', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markCloudConversationSaved(
  uid: string,
  entryId: string,
  savedToMemory = true
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(entryId);
  const path = `users/${safeUid}/conversations/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', safeUid, 'conversations', safeId), {
      savedToMemory: Boolean(savedToMemory),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeCloudConversations(
  uid: string,
  onEntries: (entries: ConversationEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/conversations`;
  const q = query(
    collection(db, 'users', safeUid, 'conversations'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ConversationEntry[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: typeof d.id === 'string' ? d.id : docSnap.id,
          userText: typeof d.userText === 'string' ? d.userText : '',
          replyText: typeof d.replyText === 'string' ? d.replyText : '',
          language: d.language === 'hi' ? 'hi' : 'en',
          actionLabel: typeof d.actionLabel === 'string' ? d.actionLabel : undefined,
          timestamp: typeof d.timestamp === 'string' ? d.timestamp : '',
          savedToMemory: Boolean(d.savedToMemory),
        };
      });
      onEntries(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function clearCloudConversations(uid: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/conversations`;
  try {
    const snap = await getDocs(collection(db, 'users', safeUid, 'conversations'));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudDrivePin(
  uid: string,
  file: DriveFileItem
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeFileId = sanitizeDocId(file.id);
  const path = `users/${safeUid}/driveFiles/${safeFileId}`;
  const payload: Record<string, unknown> = {
    id: safeFileId,
    userId: safeUid,
    name: (file.name || 'Untitled').trim().slice(0, 255),
    mimeType: (file.mimeType || 'application/octet-stream').trim().slice(0, 150),
    updatedAt: serverTimestamp(),
  };

  if (file.webViewLink && file.webViewLink.trim()) {
    payload.webViewLink = file.webViewLink.trim().slice(0, 500);
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'driveFiles', safeFileId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudDrivePin(
  uid: string,
  fileId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeFileId = sanitizeDocId(fileId);
  const path = `users/${safeUid}/driveFiles/${safeFileId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'driveFiles', safeFileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudDrivePins(
  uid: string,
  onPins: (pins: DriveFilePin[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/driveFiles`;
  const q = query(
    collection(db, 'users', safeUid, 'driveFiles'),
    orderBy('updatedAt', 'desc'),
    limit(20)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const pins: DriveFilePin[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: typeof d.id === 'string' ? d.id : docSnap.id,
          userId: typeof d.userId === 'string' ? d.userId : safeUid,
          name: typeof d.name === 'string' ? d.name : 'Untitled',
          mimeType: typeof d.mimeType === 'string' ? d.mimeType : 'application/octet-stream',
          webViewLink: typeof d.webViewLink === 'string' ? d.webViewLink : undefined,
        };
      });
      onPins(pins);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

const VALID_MEMORY_CATEGORIES: ReadonlySet<MemoryCategory> = new Set([
  'projects',
  'preferences',
  'tasks',
  'reminders',
  'notes',
]);

function normalizeMemoryCategory(value: unknown): MemoryCategory {
  return typeof value === 'string' && VALID_MEMORY_CATEGORIES.has(value as MemoryCategory)
    ? (value as MemoryCategory)
    : 'notes';
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: unknown }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function saveCloudMemory(
  uid: string,
  memory: SmartMemoryItem
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(memory.id);
  const path = `users/${safeUid}/memories/${safeId}`;
  const cleanContent = memory.content.trim().slice(0, 1000);
  if (!cleanContent) return;

  const payload: Record<string, unknown> = {
    id: safeId,
    userId: safeUid,
    content: cleanContent,
    category: normalizeMemoryCategory(memory.category),
    source: memory.source === 'voice' ? 'voice' : 'manual',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (memory.reminderAt && memory.reminderAt.trim()) {
    payload.reminderAt = memory.reminderAt.trim().slice(0, 60);
  }
  if (
    typeof memory.reminderDueAtMs === 'number' &&
    Number.isFinite(memory.reminderDueAtMs) &&
    memory.reminderDueAtMs >= 0 &&
    memory.reminderDueAtMs <= 9999999999999
  ) {
    payload.reminderDueAtMs = Math.round(memory.reminderDueAtMs);
  }
  if (typeof memory.reminderNotified === 'boolean') {
    payload.reminderNotified = memory.reminderNotified;
  }
  if (memory.memoryKind === 'conversation' || memory.memoryKind === 'note') {
    payload.memoryKind = memory.memoryKind;
  }

  try {
    await setDoc(doc(db, 'users', safeUid, 'memories', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudMemory(
  uid: string,
  memoryId: string,
  updates: {
    content?: string;
    category?: MemoryCategory;
    reminderAt?: string | null;
    reminderDueAtMs?: number | null;
    reminderNotified?: boolean;
  }
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(memoryId);
  const path = `users/${safeUid}/memories/${safeId}`;

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.content === 'string') {
    const clean = updates.content.trim().slice(0, 1000);
    if (!clean) return;
    payload.content = clean;
  }
  if (updates.category !== undefined) {
    payload.category = normalizeMemoryCategory(updates.category);
  }
  if (updates.reminderAt !== undefined) {
    const cleanReminder = updates.reminderAt ? updates.reminderAt.trim().slice(0, 60) : '';
    payload.reminderAt = cleanReminder ? cleanReminder : deleteField();
  }
  if (updates.reminderDueAtMs !== undefined) {
    payload.reminderDueAtMs =
      typeof updates.reminderDueAtMs === 'number' &&
      Number.isFinite(updates.reminderDueAtMs) &&
      updates.reminderDueAtMs >= 0 &&
      updates.reminderDueAtMs <= 9999999999999
        ? Math.round(updates.reminderDueAtMs)
        : deleteField();
  }
  if (typeof updates.reminderNotified === 'boolean') {
    payload.reminderNotified = updates.reminderNotified;
  }

  try {
    await updateDoc(doc(db, 'users', safeUid, 'memories', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudMemory(
  uid: string,
  memoryId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeId = sanitizeDocId(memoryId);
  const path = `users/${safeUid}/memories/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'memories', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllCloudMemories(uid: string): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/memories`;
  try {
    const snap = await getDocs(collection(db, 'users', safeUid, 'memories'));
    if (snap.empty) return;
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(db);
      docs.slice(i, i + 450).forEach((docSnap) => batch.delete(docSnap.ref));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudMemories(
  uid: string,
  onMemories: (memories: SmartMemoryItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/memories`;
  const q = query(
    collection(db, 'users', safeUid, 'memories'),
    orderBy('updatedAt', 'desc'),
    limit(150)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SmartMemoryItem[] = snapshot.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: typeof d.id === 'string' ? d.id : docSnap.id,
          content: typeof d.content === 'string' ? d.content : '',
          category: normalizeMemoryCategory(d.category),
          reminderAt:
            typeof d.reminderAt === 'string' && d.reminderAt.trim()
              ? d.reminderAt
              : undefined,
          reminderDueAtMs:
            typeof d.reminderDueAtMs === 'number' && Number.isFinite(d.reminderDueAtMs)
              ? d.reminderDueAtMs
              : undefined,
          reminderNotified:
            typeof d.reminderNotified === 'boolean' ? d.reminderNotified : undefined,
          memoryKind:
            d.memoryKind === 'conversation' || d.memoryKind === 'note'
              ? d.memoryKind
              : undefined,
          source: d.source === 'voice' ? 'voice' : 'manual',
          createdAtMs: timestampToMs(d.createdAt),
          updatedAtMs: timestampToMs(d.updatedAt),
        };
      });
      onMemories(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

function normalizeMusicCategory(val: unknown): Exclude<MusicCategory, 'all'> {
  if (val === 'hindi' || val === 'gujarati' || val === 'punjabi' || val === 'english') {
    return val;
  }
  return 'hindi';
}

function buildCloudMusicTrackPayload(
  safeUid: string,
  safeTrackId: string,
  track: MusicTrack
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: safeTrackId,
    userId: safeUid,
    provider: track.provider === 'audius' ? 'audius' : 'itunes',
    title: (track.title || 'Untitled Track').trim().slice(0, 200),
    artist: (track.artist || 'Unknown Artist').trim().slice(0, 160),
    artworkUrl: (track.artworkUrl || '').trim().slice(0, 500),
    streamUrl: (track.streamUrl || '').trim().slice(0, 600),
    durationSeconds: Math.max(
      1,
      Math.min(7200, Math.round(Number(track.durationSeconds) || 30))
    ),
    category: normalizeMusicCategory(track.category),
    isPreview: Boolean(track.isPreview),
    updatedAt: serverTimestamp(),
  };
  if (track.album && track.album.trim()) {
    payload.album = track.album.trim().slice(0, 200);
  }
  if (track.externalUrl && track.externalUrl.trim()) {
    payload.externalUrl = track.externalUrl.trim().slice(0, 500);
  }
  return payload;
}

function mapDocToMusicTrack(id: string, d: Record<string, unknown>): MusicTrack {
  return {
    id: typeof d.id === 'string' ? d.id : id,
    provider: d.provider === 'audius' ? 'audius' : 'itunes',
    title: typeof d.title === 'string' ? d.title : 'Untitled Track',
    artist: typeof d.artist === 'string' ? d.artist : 'Unknown Artist',
    album: typeof d.album === 'string' ? d.album : undefined,
    artworkUrl: typeof d.artworkUrl === 'string' ? d.artworkUrl : '',
    streamUrl: typeof d.streamUrl === 'string' ? d.streamUrl : '',
    durationSeconds:
      typeof d.durationSeconds === 'number' && Number.isFinite(d.durationSeconds)
        ? d.durationSeconds
        : 30,
    category: normalizeMusicCategory(d.category),
    isPreview: Boolean(d.isPreview),
    externalUrl: typeof d.externalUrl === 'string' ? d.externalUrl : undefined,
  };
}

export async function saveCloudMusicFavorite(
  uid: string,
  track: MusicTrack
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeTrackId = sanitizeDocId(track.id);
  const path = `users/${safeUid}/musicFavorites/${safeTrackId}`;
  const payload = buildCloudMusicTrackPayload(safeUid, safeTrackId, track);
  try {
    await setDoc(doc(db, 'users', safeUid, 'musicFavorites', safeTrackId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudMusicFavorite(
  uid: string,
  trackId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safeTrackId = sanitizeDocId(trackId);
  const path = `users/${safeUid}/musicFavorites/${safeTrackId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'musicFavorites', safeTrackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeCloudMusicFavorites(
  uid: string,
  onFavorites: (tracks: MusicTrack[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/musicFavorites`;
  const q = query(
    collection(db, 'users', safeUid, 'musicFavorites'),
    orderBy('updatedAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((docSnap) =>
        mapDocToMusicTrack(docSnap.id, docSnap.data())
      );
      onFavorites(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function createCloudMusicPlaylist(
  uid: string,
  playlist: MusicPlaylist
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safePlaylistId = sanitizeDocId(playlist.id);
  const path = `users/${safeUid}/musicPlaylists/${safePlaylistId}`;
  const payload = {
    id: safePlaylistId,
    userId: safeUid,
    name: (playlist.name || 'My Playlist').trim().slice(0, 80),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', safeUid, 'musicPlaylists', safePlaylistId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudMusicPlaylist(
  uid: string,
  playlistId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safePlaylistId = sanitizeDocId(playlistId);
  const path = `users/${safeUid}/musicPlaylists/${safePlaylistId}`;
  try {
    const tracksSnap = await getDocs(
      collection(db, 'users', safeUid, 'musicPlaylists', safePlaylistId, 'tracks')
    );
    if (!tracksSnap.empty) {
      const batch = writeBatch(db);
      tracksSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', safeUid, 'musicPlaylists', safePlaylistId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudPlaylistTrack(
  uid: string,
  playlistId: string,
  track: MusicTrack
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safePlaylistId = sanitizeDocId(playlistId);
  const safeTrackId = sanitizeDocId(track.id);
  const path = `users/${safeUid}/musicPlaylists/${safePlaylistId}/tracks/${safeTrackId}`;
  const payload = buildCloudMusicTrackPayload(safeUid, safeTrackId, track);
  try {
    await setDoc(
      doc(db, 'users', safeUid, 'musicPlaylists', safePlaylistId, 'tracks', safeTrackId),
      payload
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudPlaylistTrack(
  uid: string,
  playlistId: string,
  trackId: string
): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const safePlaylistId = sanitizeDocId(playlistId);
  const safeTrackId = sanitizeDocId(trackId);
  const path = `users/${safeUid}/musicPlaylists/${safePlaylistId}/tracks/${safeTrackId}`;
  try {
    await deleteDoc(
      doc(db, 'users', safeUid, 'musicPlaylists', safePlaylistId, 'tracks', safeTrackId)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudMusicPlaylists(
  uid: string
): Promise<MusicPlaylist[]> {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}/musicPlaylists`;
  try {
    const playlistsSnap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'musicPlaylists'),
        orderBy('updatedAt', 'desc'),
        limit(25)
      )
    );
    const playlists: MusicPlaylist[] = [];
    for (const plDoc of playlistsSnap.docs) {
      const d = plDoc.data();
      const tracksSnap = await getDocs(
        query(
          collection(db, 'users', safeUid, 'musicPlaylists', plDoc.id, 'tracks'),
          orderBy('updatedAt', 'desc'),
          limit(60)
        )
      );
      const tracks = tracksSnap.docs.map((tDoc) =>
        mapDocToMusicTrack(tDoc.id, tDoc.data())
      );
      playlists.push({
        id: typeof d.id === 'string' ? d.id : plDoc.id,
        name: typeof d.name === 'string' ? d.name : 'My Playlist',
        trackCount: tracks.length,
        tracks,
        createdAtMs: timestampToMs(d.createdAt),
        updatedAtMs: timestampToMs(d.updatedAt),
      });
    }
    return playlists;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

