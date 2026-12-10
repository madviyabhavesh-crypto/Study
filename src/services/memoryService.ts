import type {
  ConversationEntry,
  MemoryCategory,
  SmartMemoryItem,
} from '../types/assistant';

const DB_NAME = 'bhavesh_ai_memory_db';
const DB_VERSION = 1;
const STORE_MEMORIES = 'memories';
const STORE_CONVERSATIONS = 'conversations';
const FALLBACK_MEMORIES_KEY = 'bhavesh_ai_memories_fallback_v1';

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  projects: 'Projects',
  preferences: 'Preferences',
  tasks: 'Tasks',
  reminders: 'Reminders',
  notes: 'Important Notes',
};

function openMemoryDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_MEMORIES)) {
          db.createObjectStore(STORE_MEMORIES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CONVERSATIONS)) {
          db.createObjectStore(STORE_CONVERSATIONS, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLocalMemories(): Promise<SmartMemoryItem[]> {
  const db = await openMemoryDb();
  if (!db) {
    try {
      const raw = window.localStorage.getItem(FALLBACK_MEMORIES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEMORIES, 'readonly');
      const store = tx.objectStore(STORE_MEMORIES);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result)
          ? (req.result as SmartMemoryItem[])
          : [];
        items.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function replaceLocalMemories(
  memories: SmartMemoryItem[]
): Promise<void> {
  const db = await openMemoryDb();
  if (!db) {
    try {
      window.localStorage.setItem(
        FALLBACK_MEMORIES_KEY,
        JSON.stringify(memories)
      );
    } catch {
      // Ignore storage quota errors
    }
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEMORIES, 'readwrite');
      const store = tx.objectStore(STORE_MEMORIES);
      store.clear();
      for (const mem of memories) {
        store.put(mem);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function putLocalMemory(memory: SmartMemoryItem): Promise<void> {
  const db = await openMemoryDb();
  if (!db) {
    const existing = await loadLocalMemories();
    const filtered = existing.filter((m) => m.id !== memory.id);
    await replaceLocalMemories([memory, ...filtered]);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEMORIES, 'readwrite');
      tx.objectStore(STORE_MEMORIES).put(memory);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteLocalMemory(memoryId: string): Promise<void> {
  const db = await openMemoryDb();
  if (!db) {
    const existing = await loadLocalMemories();
    await replaceLocalMemories(existing.filter((m) => m.id !== memoryId));
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEMORIES, 'readwrite');
      tx.objectStore(STORE_MEMORIES).delete(memoryId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearLocalMemories(): Promise<void> {
  const db = await openMemoryDb();
  if (!db) {
    try {
      window.localStorage.removeItem(FALLBACK_MEMORIES_KEY);
    } catch {
      // Ignore
    }
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MEMORIES, 'readwrite');
      tx.objectStore(STORE_MEMORIES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadLocalConversations(): Promise<ConversationEntry[]> {
  const db = await openMemoryDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readonly');
      const req = tx.objectStore(STORE_CONVERSATIONS).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result)
          ? (req.result as Array<ConversationEntry & { savedOrder?: number }>)
          : [];
        items.sort((a, b) => (b.savedOrder || 0) - (a.savedOrder || 0));
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function replaceLocalConversations(
  entries: ConversationEntry[]
): Promise<void> {
  const db = await openMemoryDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CONVERSATIONS, 'readwrite');
      const store = tx.objectStore(STORE_CONVERSATIONS);
      store.clear();
      const limited = entries.slice(0, 60);
      limited.forEach((entry, idx) => {
        store.put({ ...entry, savedOrder: limited.length - idx });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Blocks saving passwords, API keys, tokens, OTPs, PINs, or private credentials.
 */
export function containsSensitiveCredential(text: string): {
  blocked: boolean;
  reason?: string;
} {
  const trimmed = text.trim();
  if (!trimmed) {
    return { blocked: false };
  }

  const patterns: Array<{ regex: RegExp; reason: string }> = [
    {
      regex: /\b(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,}|pk_(?:live|test)_[0-9A-Za-z]{12,}|ghp_[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z-]{12,})\b/,
      reason: 'API key or access token format detected.',
    },
    {
      regex: /-----BEGIN\s+(?:RSA|EC|OPENSSH|PRIVATE)?\s*PRIVATE KEY-----/i,
      reason: 'Private cryptographic key detected.',
    },
    {
      regex: /\bBearer\s+[A-Za-z0-9._-]{16,}/i,
      reason: 'Authorization Bearer token detected.',
    },
    {
      regex: /\b(password|passcode|passphrase|pin\s*(?:number|code)?|atm\s*pin|upi\s*pin|cvv|otp|secret\s*key|api\s*key|access\s*token|refresh\s*token|client\s*secret|private\s*key|पासवर्ड|पिन|ओटीपी)\b\s*(?:is|hai|हैं|है|=|:|-)?\s*\S+/i,
      reason: 'Passwords, PINs, OTPs, and API secrets cannot be stored in memory.',
    },
    {
      regex: /\bmy\s+(?:bank|debit|credit)\s+card\s+(?:number|cvv|pin)\b/i,
      reason: 'Financial credentials cannot be stored in memory.',
    },
  ];

  for (const item of patterns) {
    if (item.regex.test(trimmed)) {
      return { blocked: true, reason: item.reason };
    }
  }

  return { blocked: false };
}

export function formatReminderTimestamp(ms: number): string {
  const target = new Date(ms);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  );
  const diffDays = Math.round(
    (startOfTarget.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000)
  );
  const timePart = target.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  if (diffDays === 0) return `Today, ${timePart}`.slice(0, 60);
  if (diffDays === 1) return `Tomorrow, ${timePart}`.slice(0, 60);
  const datePart = target.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
  return `${datePart}, ${timePart}`.slice(0, 60);
}

export function toDateTimeLocalInput(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function parseClockTime(
  hourRaw: string,
  minuteRaw: string | undefined,
  meridiemRaw: string | undefined,
  dayPartHint?: string
): { hours: number; minutes: number } | null {
  let hours = Number(hourRaw);
  const minutes = minuteRaw ? Number(minuteRaw) : 0;
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes > 59 || hours > 23) {
    return null;
  }
  const mer = (meridiemRaw || '').toLowerCase();
  const hint = (dayPartHint || '').toLowerCase();

  if (mer === 'pm' && hours < 12) {
    hours += 12;
  } else if (mer === 'am' && hours === 12) {
    hours = 0;
  } else if (!mer && hint) {
    if (/(evening|night|tonight|shaam|raat|शाम|रात)/.test(hint) && hours < 12) {
      hours += 12;
    } else if (/(afternoon|dopahar|दोपहर)/.test(hint) && hours >= 1 && hours <= 6) {
      hours += 12;
    }
  }
  return { hours, minutes };
}

export function parseReminderSchedule(rawInput: string): {
  reminderAt?: string;
  reminderDueAtMs?: number;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return {};

  // 1. HTML datetime-local format: YYYY-MM-DDTHH:mm
  const isoLocalMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (isoLocalMatch) {
    const [, y, m, d, hh, mm] = isoLocalMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), 0, 0);
    if (!Number.isNaN(dt.getTime())) {
      const ms = dt.getTime();
      return {
        reminderDueAtMs: ms,
        reminderAt: formatReminderTimestamp(ms),
      };
    }
  }

  // 2. Relative duration: "in 10 minutes", "in 2 hours", "10 minute baad", "1 ghante baad"
  const relEn = trimmed.match(
    /\bin\s+(\d+)\s*(minute|min|minutes|mins|hour|hr|hours|hrs)\b/i
  );
  const relHi = trimmed.match(
    /\b(\d+)\s*(minute|min|minutes|mins|घंटे|घंटा|मिनट|ghante|ghanta)\s*(?:baad|बाद|mein|में)\b/i
  );
  const relMatch = relEn || relHi;
  if (relMatch) {
    const qty = Number(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    if (Number.isFinite(qty) && qty > 0 && qty <= 10080) {
      const isHour = /(hour|hr|ghant|घंट)/.test(unit);
      const ms = Date.now() + qty * (isHour ? 3600_000 : 60_000);
      return {
        reminderDueAtMs: ms,
        reminderAt: formatReminderTimestamp(ms),
      };
    }
  }

  // 3. Explicit YYYY-MM-DD HH:MM or DD/MM(/YYYY) HH:MM
  const ymdMatch = trimmed.match(
    /\b(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?\b/i
  );
  if (ymdMatch) {
    const clock = ymdMatch[4]
      ? parseClockTime(ymdMatch[4], ymdMatch[5], ymdMatch[6])
      : { hours: 9, minutes: 0 };
    if (clock) {
      const dt = new Date(
        Number(ymdMatch[1]),
        Number(ymdMatch[2]) - 1,
        Number(ymdMatch[3]),
        clock.hours,
        clock.minutes,
        0,
        0
      );
      if (!Number.isNaN(dt.getTime())) {
        const ms = dt.getTime();
        return { reminderDueAtMs: ms, reminderAt: formatReminderTimestamp(ms) };
      }
    }
  }

  const dmyMatch = trimmed.match(
    /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?:\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?\b/i
  );
  if (dmyMatch) {
    const now = new Date();
    const rawYear = dmyMatch[3];
    const year = rawYear
      ? rawYear.length === 2
        ? 2000 + Number(rawYear)
        : Number(rawYear)
      : now.getFullYear();
    const clock = dmyMatch[4]
      ? parseClockTime(dmyMatch[4], dmyMatch[5], dmyMatch[6])
      : { hours: 9, minutes: 0 };
    if (clock) {
      const dt = new Date(
        year,
        Number(dmyMatch[2]) - 1,
        Number(dmyMatch[1]),
        clock.hours,
        clock.minutes,
        0,
        0
      );
      if (!Number.isNaN(dt.getTime())) {
        const ms = dt.getTime();
        return { reminderDueAtMs: ms, reminderAt: formatReminderTimestamp(ms) };
      }
    }
  }

  // 4. Natural day + optional time (English + Hindi/Hinglish)
  const dayMatch = trimmed.match(
    /\b(today|tonight|tomorrow|kal|aaj|parso|आज|कल|परसों)\b/i
  );
  const partMatch = trimmed.match(
    /\b(morning|afternoon|evening|night|tonight|subah|dopahar|shaam|raat|सुबह|दोपहर|शाम|रात)\b/i
  );
  const timeMatch = trimmed.match(
    /(?:\b(?:at|ko|par)\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|बजे)\b/i
  );

  if (dayMatch || timeMatch) {
    const base = new Date();
    base.setSeconds(0, 0);
    const dayWord = (dayMatch?.[1] || '').toLowerCase();

    if (dayWord === 'tomorrow' || dayWord === 'kal' || dayWord === 'कल') {
      base.setDate(base.getDate() + 1);
    } else if (dayWord === 'parso' || dayWord === 'परसों') {
      base.setDate(base.getDate() + 2);
    }

    if (timeMatch) {
      const clock = parseClockTime(
        timeMatch[1],
        timeMatch[2],
        timeMatch[3]?.toLowerCase() === 'am' || timeMatch[3]?.toLowerCase() === 'pm'
          ? timeMatch[3]
          : undefined,
        partMatch?.[1] || dayWord
      );
      if (clock) {
        base.setHours(clock.hours, clock.minutes, 0, 0);
        if (!dayMatch && base.getTime() <= Date.now()) {
          base.setDate(base.getDate() + 1);
        }
        const ms = base.getTime();
        return { reminderDueAtMs: ms, reminderAt: formatReminderTimestamp(ms) };
      }
    } else if (dayMatch) {
      const part = (partMatch?.[1] || dayWord).toLowerCase();
      if (/(evening|shaam|शाम)/.test(part)) base.setHours(18, 0, 0, 0);
      else if (/(night|tonight|raat|रात)/.test(part)) base.setHours(20, 0, 0, 0);
      else if (/(afternoon|dopahar|दोपहर)/.test(part)) base.setHours(14, 0, 0, 0);
      else base.setHours(9, 0, 0, 0);

      if (base.getTime() <= Date.now()) {
        base.setDate(base.getDate() + 1);
      }
      const ms = base.getTime();
      return { reminderDueAtMs: ms, reminderAt: formatReminderTimestamp(ms) };
    }
  }

  // Fallback: capture human-readable time expression without breaking manual text
  const textMatch = trimmed.match(
    /\b((?:today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|kal|aaj|parso|आज|कल|परसों)(?:\s+(?:at|ko|par|morning|evening|night|subah|shaam|raat|सुबह|शाम|रात))?(?:\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|baje|बजे)?)?|\d{1,2}(?::\d{2})?\s*(?:am|pm|baje|बजे))\b/i
  );
  if (textMatch?.[1]) {
    return { reminderAt: textMatch[1].trim().slice(0, 60) };
  }

  return { reminderAt: trimmed.slice(0, 60) };
}

export function extractReminderTime(content: string): string | undefined {
  const parsed = parseReminderSchedule(content);
  if (parsed.reminderDueAtMs) {
    return parsed.reminderAt;
  }
  const match = content
    .trim()
    .match(
      /\b((?:today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|kal|aaj|parso|आज|कल|परसों)(?:\s+(?:at|ko|par|morning|evening|night|subah|shaam|raat|सुबह|शाम|रात))?(?:\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|baje|बजे)?)?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?:\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?|\d{1,2}(?::\d{2})?\s*(?:am|pm|baje|बजे))\b/i
    );
  return match?.[1]?.trim().slice(0, 60) || undefined;
}

export function inferMemoryCategory(
  content: string,
  reminderAt?: string
): MemoryCategory {
  const lower = content.toLowerCase();
  if (
    reminderAt ||
    /\b(remind|reminder|alarm|schedule|meeting|appointment|birthday|anniversary|yaad\s*dilana|baje|tomorrow|kal|रिमाइंडर|याद\s*दिलाना)\b/i.test(
      lower
    )
  ) {
    return 'reminders';
  }
  if (
    /\b(project|app|build|code|repo|firebase|api|deadline|milestone|launch|design|client|प्रोजेक्ट)\b/i.test(
      lower
    )
  ) {
    return 'projects';
  }
  if (
    /\b(todo|to-do|task|finish|complete|submit|buy|call|email|send|fix|review|karna\s*hai|टास्क|काम)\b/i.test(
      lower
    )
  ) {
    return 'tasks';
  }
  if (
    /\b(prefer|favorite|favourite|like|love|hate|always|never|style|language|tone|speed|call\s*me|my\s*name|mera\s*naam|मेरा\s*नाम|pasand|पसंद)\b/i.test(
      lower
    )
  ) {
    return 'preferences';
  }
  return 'notes';
}

export function createMemoryId(): string {
  return `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function searchMemories(
  memories: SmartMemoryItem[],
  queryText: string,
  category: MemoryCategory | 'all' = 'all'
): SmartMemoryItem[] {
  const q = queryText.trim().toLowerCase();
  return memories.filter((item) => {
    if (category !== 'all' && item.category !== category) {
      return false;
    }
    if (!q) return true;
    return (
      item.content.toLowerCase().includes(q) ||
      MEMORY_CATEGORY_LABELS[item.category].toLowerCase().includes(q) ||
      (item.memoryKind === 'conversation' && 'saved chat conversation'.includes(q)) ||
      (item.reminderAt ? item.reminderAt.toLowerCase().includes(q) : false)
    );
  });
}

/**
 * Retrieves up to `maxItems` compact memory snippets relevant to the utterance
 * to save Gemini prompt tokens. Includes ONLY explicitly saved memories & saved conversations.
 */
export function buildCompactMemoryContext(
  utterance: string,
  memories: SmartMemoryItem[],
  maxItems = 4
): string {
  if (memories.length === 0) return '';
  const tokens = utterance
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const asksConversation =
    /\b(conversation|chat|talk|talked|discussed|earlier|previous|baat|baatcheet|बातचीत|पिछली)\b/i.test(
      utterance
    );

  const scored = memories.map((mem) => {
    const haystack = `${mem.content} ${mem.category} ${mem.reminderAt || ''} ${
      mem.memoryKind === 'conversation' ? 'saved conversation chat' : ''
    }`.toLowerCase();
    let score = 0;
    if (mem.category === 'preferences') {
      score += 1;
    }
    if (asksConversation && mem.memoryKind === 'conversation') {
      score += 4;
    }
    for (const tok of tokens) {
      if (haystack.includes(tok)) {
        score += 3;
      }
    }
    return { mem, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.mem.updatedAtMs - a.mem.updatedAtMs;
  });

  const relevant = scored.filter((s) => s.score > 0).slice(0, maxItems);
  const chosen = relevant.length > 0 ? relevant.map((s) => s.mem) : [];
  if (chosen.length === 0) return '';

  return chosen
    .map((m) => {
      const rem = m.reminderAt ? ` (${m.reminderAt})` : '';
      const prefix =
        m.memoryKind === 'conversation' ? 'saved_chat' : m.category;
      return `[${prefix}] ${m.content.slice(0, 95)}${rem}`;
    })
    .join('; ')
    .slice(0, 340);
}

export type MemoryVoiceAction =
  | {
      type: 'remember';
      content: string;
      category: MemoryCategory;
      reminderAt?: string;
      reminderDueAtMs?: number;
      language: 'hi' | 'en';
    }
  | {
      type: 'save_conversation_request';
      language: 'hi' | 'en';
    }
  | {
      type: 'forget';
      targetMemory: SmartMemoryItem | null;
      queryText: string;
      language: 'hi' | 'en';
    }
  | {
      type: 'show';
      categoryFilter?: MemoryCategory;
      language: 'hi' | 'en';
    }
  | {
      type: 'delete_all_request';
      language: 'hi' | 'en';
    }
  | {
      type: 'recall';
      replyText: string;
      language: 'hi' | 'en';
    };

function isHindiSpeech(text: string): boolean {
  return /[\u0900-\u097F]|\b(yaad|rakho|rakhna|dilana|bhool|jao|meri|mera|mere|dikhao|batao|saari|sab|kya|hai|hain|karo|baat|pichli|naam|kitne)\b/i.test(
    text
  );
}

function findBestMatchingMemory(
  queryText: string,
  memories: SmartMemoryItem[],
  selectedMemoryId?: string | null
): SmartMemoryItem | null {
  if (memories.length === 0) return null;
  const cleanQuery = queryText.trim().toLowerCase();

  if (
    selectedMemoryId &&
    (!cleanQuery || /^(this|that|it|selected|isko|ye|yeh)$/i.test(cleanQuery))
  ) {
    const selected = memories.find((m) => m.id === selectedMemoryId);
    if (selected) return selected;
  }

  if (!cleanQuery || /^(this|that|it|last|latest|isko|ye|yeh)$/i.test(cleanQuery)) {
    return memories[0];
  }

  const queryWords = cleanQuery
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  let best: SmartMemoryItem | null = null;
  let bestScore = 0;

  for (const mem of memories) {
    const lower = mem.content.toLowerCase();
    if (lower.includes(cleanQuery)) {
      return mem;
    }
    let score = 0;
    for (const w of queryWords) {
      if (lower.includes(w)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = mem;
    }
  }

  return bestScore > 0 ? best : null;
}

/**
 * Parses explicit Smart Memory voice commands locally with 0 Gemini API calls.
 * Never saves memories implicitly unless the user explicitly invokes Remember / Yaad rakho / Remind me
 * or Save conversation, and respects unsaved-conversation honesty.
 */
export function parseMemoryVoiceCommand(
  transcript: string,
  memories: SmartMemoryItem[],
  selectedMemoryId?: string | null
): MemoryVoiceAction | null {
  const raw = transcript.trim();
  if (!raw) return null;
  const stripped = raw.replace(/[.!?।]+$/g, '').trim();
  const hi = isHindiSpeech(raw);

  // 1. "Delete all memories" (requires explicit confirmation before deleting!)
  if (
    /^(?:please\s+)?(?:delete|clear|remove|erase|forget)\s+(?:all\s+(?:my\s+)?memor(?:y|ies)|everything\s+you\s+remember)$/i.test(
      stripped
    ) ||
    /^(?:meri\s+)?(?:saari|sabhi|all)\s+memor(?:y|ies)\s+(?:delete|clear|hata|mitaa)\s*(?:karo|kardo|do)?$/i.test(
      stripped
    ) ||
    /^(?:सारी|सभी)\s+(?:मेमोरी|यादें)\s+(?:डिलीट|हटा|मिटा)\s*(?:करो|कर\s*दो|दो)?$/i.test(
      stripped
    )
  ) {
    return {
      type: 'delete_all_request',
      language: hi ? 'hi' : 'en',
    };
  }

  // 2. Explicit Save Conversation voice command
  if (
    /^(?:please\s+)?(?:save|remember|keep)\s+(?:this|our|last|the)?\s*(?:conversation|chat|discussion)(?:\s+(?:to|in)\s+memory)?$/i.test(
      stripped
    ) ||
    /^(?:yeh|ye|is|hamari)\s+(?:baat|baatcheet|conversation|chat)\s+(?:ko\s+)?(?:memory\s+(?:mein|me)\s+)?(?:save|yaad)\s*(?:karo|kardo|rakho|rakhna)$/i.test(
      stripped
    ) ||
    /^(?:यह|इस)\s+(?:बात|बातचीत|चैट)\s+(?:को\s+)?(?:मेमोरी\s+में\s+)?(?:सेव|याद)\s*(?:करो|रखो)$/i.test(
      stripped
    )
  ) {
    return {
      type: 'save_conversation_request',
      language: hi ? 'hi' : 'en',
    };
  }

  // 3. "Show my memory" / category open
  if (
    /^(?:please\s+)?(?:show|open|view|list)\s+(?:my\s+)?(?:saved\s+)?memor(?:y|ies)$/i.test(
      stripped
    ) ||
    /^(?:meri\s+)?memor(?:y|ies)\s+(?:dikhao|show\s*karo|kholo|batao)$/i.test(
      stripped
    ) ||
    /^(?:मेरी\s+)?(?:मेमोरी|यादें)\s+(?:दिखाओ|खोलो|बताओ)$/i.test(stripped)
  ) {
    return {
      type: 'show',
      language: hi ? 'hi' : 'en',
    };
  }

  // 4. "Remember this ..." / "Yaad rakho ..." / "Remind me ..."
  const rememberMatchEn = stripped.match(
    /^(?:please\s+)?(?:remember\s+(?:this|that|my)|save\s+(?:this\s+)?(?:to\s+)?(?:memory|projects?|tasks?|preferences?|reminders?|notes?)|add\s+(?:a\s+)?(?:memory|reminder|task|project|note)|remind\s+me\s+(?:to|that|about)?)\s*[:,]?\s*(.+)$/i
  );
  const rememberMatchHi = stripped.match(
    /^(?:yaad\s+rakho|yaad\s+rakhna|yaad\s+dilana|isko\s+yaad\s+rakho|isko\s+yaad\s+rakhna|याद\s+रखो|याद\s+रखना|याद\s+दिलाना|इसको\s+याद\s+रखो|मुझे\s+याद\s+दिलाना)\s*(?:ki|that)?\s*[:,]?\s*(.+)$/i
  );
  const rememberSolo =
    /^(?:remember\s+this|yaad\s+rakho|isko\s+yaad\s+rakho|याद\s+रखो|याद\s+दिलाना)$/i.test(
      stripped
    );

  if (rememberSolo) {
    return {
      type: 'remember',
      content: '',
      category: 'notes',
      language: hi ? 'hi' : 'en',
    };
  }

  const capturedRemember = rememberMatchEn?.[1] || rememberMatchHi?.[1];
  if (capturedRemember && capturedRemember.trim()) {
    const content = capturedRemember
      .trim()
      .replace(/^(?:that|ki|कि)\s+/i, '')
      .trim();

    let explicitCategory: MemoryCategory | undefined;
    if (/\b(?:add\s+(?:a\s+)?project|save\s+to\s+projects?)\b/i.test(stripped)) {
      explicitCategory = 'projects';
    } else if (/\b(?:add\s+(?:a\s+)?task|save\s+to\s+tasks?)\b/i.test(stripped)) {
      explicitCategory = 'tasks';
    } else if (/\b(?:save\s+(?:to|in)\s+preferences?)\b/i.test(stripped)) {
      explicitCategory = 'preferences';
    } else if (/\b(?:add\s+(?:a\s+)?note|save\s+to\s+notes?)\b/i.test(stripped)) {
      explicitCategory = 'notes';
    } else if (
      /\b(?:remind\s+me|add\s+(?:a\s+)?reminder|yaad\s+dilana|याद\s+दिलाना)\b/i.test(
        stripped
      )
    ) {
      explicitCategory = 'reminders';
    }

    const schedule = parseReminderSchedule(content);
    const hasExplicitSchedule = Boolean(
      schedule.reminderDueAtMs ||
        /\b(today|tomorrow|tonight|kal|aaj|parso|am|pm|baje|बजे|मिनट|घंटे|minutes?|hours?)\b/i.test(
          content
        )
    );
    const reminderAt = hasExplicitSchedule ? schedule.reminderAt : undefined;
    const reminderDueAtMs = hasExplicitSchedule
      ? schedule.reminderDueAtMs
      : undefined;

    const category =
      explicitCategory || inferMemoryCategory(content, reminderAt);
    return {
      type: 'remember',
      content,
      category,
      reminderAt,
      reminderDueAtMs,
      language: hi ? 'hi' : 'en',
    };
  }

  // 5. "Forget this ..." / "Bhool jao ..."
  const forgetMatch =
    stripped.match(
      /^(?:please\s+)?(?:forget(?:\s+about)?|delete\s+memory(?:\s+about)?|remove\s+memory(?:\s+about)?)\s*(.*)$/i
    ) ||
    stripped.match(
      /^(?:bhool\s+jao|isko\s+bhool\s+jao|भूल\s+जाओ|इसको\s+भूल\s+जाओ)\s*(.*)$/i
    );

  if (forgetMatch) {
    const queryText = (forgetMatch[1] || '')
      .replace(/^(?:this|that|it|about|को)\s*/i, '')
      .trim();
    const targetMemory = findBestMatchingMemory(
      queryText,
      memories,
      selectedMemoryId
    );
    return {
      type: 'forget',
      targetMemory,
      queryText,
      language: hi ? 'hi' : 'en',
    };
  }

  // 6. Recall queries for saved conversations (strictly honest about unsaved chats!)
  if (
    /\b(?:do\s+you\s+remember|what\s+did\s+we\s+talk\s+about|what\s+was\s+our)\b.*\b(?:previous|last|earlier|saved)?\s*(?:conversation|chat|discussion)\b/i.test(
      stripped
    ) ||
    /\b(?:pichli|purani|humari|hamari)\s+(?:baat|baatcheet|chat|conversation)\s+(?:yaad|kya)\b/i.test(
      stripped
    ) ||
    /(?:पिछली|हमारी)\s+(?:बात|बातचीत|चैट)\s+(?:याद|क्या)/i.test(stripped)
  ) {
    const savedChats = memories.filter((m) => m.memoryKind === 'conversation');
    if (savedChats.length === 0) {
      return {
        type: 'recall',
        replyText: hi
          ? 'मैं केवल वही बातचीत याद रखती हूँ जिसे आपने सेव किया हो। किसी चैट को याद रखने के लिए History में "Save to Memory" दबाएँ या "इस बातचीत को सेव करो" बोलें।'
          : 'I only remember conversations that you explicitly saved. Open History and tap "Save to Memory", or say "Save this conversation".',
        language: hi ? 'hi' : 'en',
      };
    }
    const latestChat = savedChats[0];
    return {
      type: 'recall',
      replyText: hi
        ? `आपकी सेव की गई बातचीत: ${latestChat.content}`
        : `From your saved conversations: ${latestChat.content}`,
      language: hi ? 'hi' : 'en',
    };
  }

  // 7. Category recall queries (Hindi + English, 0 Gemini API calls!)
  const categoryQueries: Array<{
    cat: MemoryCategory;
    pattern: RegExp;
    labelEn: string;
    labelHi: string;
  }> = [
    {
      cat: 'reminders',
      pattern:
        /\b(?:what\s+are\s+my\s+reminders|show\s+my\s+reminders|list\s+my\s+reminders|mere\s+reminders|मेरा\s+रिमाइंडर|मेरे\s+रिमाइंडर|रिमाइंडर\s+बताओ)\b/i,
      labelEn: 'reminder',
      labelHi: 'रिमाइंडर',
    },
    {
      cat: 'tasks',
      pattern:
        /\b(?:what\s+are\s+my\s+tasks|show\s+my\s+tasks|list\s+my\s+tasks|mere\s+tasks|मेरे\s+टास्क|टास्क\s+बताओ)\b/i,
      labelEn: 'task',
      labelHi: 'टास्क',
    },
    {
      cat: 'projects',
      pattern:
        /\b(?:what\s+are\s+my\s+projects|show\s+my\s+projects|list\s+my\s+projects|mere\s+projects|मेरे\s+प्रोजेक्ट|प्रोजेक्ट\s+बताओ)\b/i,
      labelEn: 'project',
      labelHi: 'प्रोजेक्ट',
    },
    {
      cat: 'preferences',
      pattern:
        /\b(?:what\s+are\s+my\s+preferences|show\s+my\s+preferences|meri\s+preferences|मेरी\s+पसंद)\b/i,
      labelEn: 'preference',
      labelHi: 'पसंद',
    },
    {
      cat: 'notes',
      pattern:
        /\b(?:what\s+are\s+my\s+notes|show\s+my\s+notes|mere\s+notes|मेरे\s+नोट्स|नोट्स\s+दिखाओ)\b/i,
      labelEn: 'note',
      labelHi: 'नोट',
    },
  ];

  for (const cq of categoryQueries) {
    if (cq.pattern.test(stripped)) {
      const items = memories.filter((m) => m.category === cq.cat);
      const replyText =
        items.length === 0
          ? hi
            ? `अभी कोई ${cq.labelHi} सेव नहीं है।`
            : `You have no saved ${cq.labelEn}s right now.`
          : hi
            ? `आपके ${items.length} ${cq.labelHi} हैं: ${items
                .slice(0, 3)
                .map((it) =>
                  it.reminderAt ? `${it.content} (${it.reminderAt})` : it.content
                )
                .join('; ')}।`
            : `You have ${items.length} saved ${cq.labelEn}${
                items.length > 1 ? 's' : ''
              }: ${items
                .slice(0, 3)
                .map((it) =>
                  it.reminderAt ? `${it.content} (${it.reminderAt})` : it.content
                )
                .join('; ')}.`;
      return {
        type: 'recall',
        replyText,
        language: hi ? 'hi' : 'en',
      };
    }
  }

  // 8. Name recall ("What is my name?" / "Mera naam kya hai?")
  if (
    /^(?:what(?:'s| is)\s+my\s+name|who\s+am\s+i|mera\s+naam\s+kya\s+hai|मेरा\s+नाम\s+क्या\s+है)$/i.test(
      stripped
    )
  ) {
    const nameMem = memories.find((m) =>
      /\b(my\s+name\s+is|call\s+me|i\s+am|mera\s+naam|मेरा\s+नाम)\b/i.test(
        m.content
      )
    );
    const replyText = nameMem
      ? hi
        ? `आपने सेव किया था: ${nameMem.content}।`
        : `You asked me to remember: ${nameMem.content}.`
      : hi
        ? 'आपका नाम अभी मेमोरी में सेव नहीं है। सेव करने के लिए बोलें "याद रखो मेरा नाम ... है"।'
        : 'You haven’t saved your name in Smart Memory yet. Say "Remember my name is ..." to save it.';
    return {
      type: 'recall',
      replyText,
      language: hi ? 'hi' : 'en',
    };
  }

  // 9. General Hindi/English "What do you remember about ..." recall
  const recallMatchEn = stripped.match(
    /^(?:what\s+(?:do\s+you\s+remember|did\s+i\s+(?:ask|tell)\s+you\s+to\s+remember)\s+(?:about\s+)?|do\s+you\s+remember\s+)(.+)$/i
  );
  const recallMatchHi = stripped.match(
    /^(?:tumhe|aapko|तुम्हें|आपको)\s+(.+?)\s+(?:ke\s+baare\s+mein\s+|के\s+बारे\s+में\s+)?(?:kya\s+)?(?:yaad\s+hai|याद\s+है)$/i
  );
  const recallTopic = recallMatchEn?.[1] || recallMatchHi?.[1];
  if (recallTopic) {
    const match = findBestMatchingMemory(recallTopic, memories, selectedMemoryId);
    const replyText = match
      ? hi
        ? `मुझे याद है: ${match.content}${
            match.reminderAt ? ` (${match.reminderAt})` : ''
          }।`
        : `I remember: ${match.content}${
            match.reminderAt ? ` (${match.reminderAt})` : ''
          }.`
      : hi
        ? 'इस बारे में कोई मेमोरी सेव नहीं मिली।'
        : "I don't have a saved memory about that yet.";
    return {
      type: 'recall',
      replyText,
      language: hi ? 'hi' : 'en',
    };
  }

  return null;
}
