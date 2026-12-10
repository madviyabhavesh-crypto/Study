import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  type FunctionDeclaration,
  GoogleGenAI,
  type LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Live API (BidiGenerateContent) requires v1beta at construction time
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface VoiceProfileConfig {
  id: string;
  prebuiltVoiceName: string;
  ttsStyle: string;
  livePersonaInstruction?: string;
  isIndian: boolean;
}

const VOICE_PROFILES: Record<string, VoiceProfileConfig> = {
  'india-ananya': {
    id: 'india-ananya',
    prebuiltVoiceName: 'Sulafat',
    ttsStyle:
      'Warm, natural Indian female conversational voice speaking Hindi, Hinglish, and Indian English with authentic Indian intonation',
    livePersonaInstruction:
      'Speak with a warm, natural Indian accent and everyday Indian Hindi/Hinglish/Indian-English cadence.',
    isIndian: true,
  },
  'india-rohan': {
    id: 'india-rohan',
    prebuiltVoiceName: 'Achird',
    ttsStyle:
      'Friendly, relaxed Indian male voice speaking natural Hinglish, Hindi, and Indian English',
    livePersonaInstruction:
      'Speak like a friendly young Indian man with natural Indian English, Hinglish, and Hindi pronunciation.',
    isIndian: true,
  },
  'india-diya': {
    id: 'india-diya',
    prebuiltVoiceName: 'Leda',
    ttsStyle:
      'Bright, expressive Indian female voice with cheerful Hindi and Indian English pronunciation',
    livePersonaInstruction:
      'Speak with an expressive, warm Indian female voice suited for Hindi and Indian English conversation.',
    isIndian: true,
  },
  'india-aarav': {
    id: 'india-aarav',
    prebuiltVoiceName: 'Orus',
    ttsStyle:
      'Calm, steady Indian male voice with clear Hindi and Indian English articulation',
    livePersonaInstruction:
      'Speak with a calm, grounded Indian male voice and natural Indian English/Hindi rhythm.',
    isIndian: true,
  },
  'india-meera': {
    id: 'india-meera',
    prebuiltVoiceName: 'Gacrux',
    ttsStyle:
      'Clear, composed Indian female voice speaking crisp Indian English and fluent Hindi',
    livePersonaInstruction:
      'Speak clearly with a composed, educated Indian English and Hindi accent.',
    isIndian: true,
  },
  'india-kabir': {
    id: 'india-kabir',
    prebuiltVoiceName: 'Alnilam',
    ttsStyle:
      'Deep, confident Indian male voice with rich Hindi and Hinglish delivery',
    livePersonaInstruction:
      'Speak with a deep, confident Indian male voice and natural Hindi/Indian-English pronunciation.',
    isIndian: true,
  },
  Zephyr: {
    id: 'Zephyr',
    prebuiltVoiceName: 'Zephyr',
    ttsStyle: 'Warm, natural everyday conversational voice',
    isIndian: false,
  },
  Puck: {
    id: 'Puck',
    prebuiltVoiceName: 'Puck',
    ttsStyle: 'Friendly, energetic conversational voice',
    isIndian: false,
  },
  Kore: {
    id: 'Kore',
    prebuiltVoiceName: 'Kore',
    ttsStyle: 'Calm, balanced conversational voice',
    isIndian: false,
  },
  Aoede: {
    id: 'Aoede',
    prebuiltVoiceName: 'Aoede',
    ttsStyle: 'Expressive, natural conversational voice',
    isIndian: false,
  },
  Charon: {
    id: 'Charon',
    prebuiltVoiceName: 'Charon',
    ttsStyle: 'Deep, calm conversational voice',
    isIndian: false,
  },
  Fenrir: {
    id: 'Fenrir',
    prebuiltVoiceName: 'Fenrir',
    ttsStyle: 'Crisp, clear conversational voice',
    isIndian: false,
  },
};

function resolveVoiceProfile(raw?: string): VoiceProfileConfig {
  const clean = (raw || '').trim();
  return VOICE_PROFILES[clean] ?? VOICE_PROFILES.Zephyr;
}

interface HistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

type QuotaLimitType = 'RPM' | 'TPM' | 'RPD' | 'QUOTA';

interface QuotaState {
  quotaType: QuotaLimitType;
  quotaLabel: string;
  retryAfterSeconds: number;
  retryAt: number;
  message: string;
}

interface CommandResponsePayload {
  replyText: string;
  language: 'hi' | 'en';
  action: 'none' | 'open_app' | 'stop_listening' | 'music_control' | 'phone_control';
  appName?: string;
  searchQuery?: string;
  requiresConfirmation?: boolean;
  confirmationSummary?: string;
  cached?: boolean;
  musicIntent?: {
    action:
      | 'search_play'
      | 'play'
      | 'pause'
      | 'next'
      | 'previous'
      | 'volume'
      | 'favorite'
      | 'open_music';
    query?: string;
    category?: 'all' | 'hindi' | 'gujarati' | 'punjabi' | 'english';
    volumePercent?: number;
  };
  phoneAction?: {
    action:
      | 'make_call'
      | 'end_call'
      | 'answer_call'
      | 'send_sms'
      | 'read_messages'
      | 'toggle_flashlight'
      | 'open_phone_setting'
      | 'set_volume'
      | 'understand_screen'
      | 'open_phone_control'
      | 'read_screen_aloud'
      | 'scroll_screen'
      | 'inspect_ui'
      | 'click_element'
      | 'input_text'
      | 'global_nav'
      | 'open_accessibility_settings'
      | 'start_screen_share'
      | 'stop_screen_share'
      | 'ask_screen';
    targetNumber?: string;
    contactName?: string;
    messageBody?: string;
    settingTarget?:
      | 'wifi'
      | 'bluetooth'
      | 'sound'
      | 'display'
      | 'battery'
      | 'accessibility'
      | 'location'
      | 'apps'
      | 'general';
    enableState?: boolean;
    volumePercent?: number;
    scrollDirection?: 'up' | 'down' | 'left' | 'right';
    targetLabel?: string;
    inputText?: string;
    globalAction?: 'back' | 'home' | 'recents' | 'notifications';
    screenQuestion?: string;
  };
}

interface ServerMusicTrack {
  id: string;
  provider: 'audius' | 'itunes';
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string;
  streamUrl: string;
  durationSeconds: number;
  category: 'hindi' | 'gujarati' | 'punjabi' | 'english';
  isPreview: boolean;
  externalUrl?: string;
}

const COMMAND_CACHE_TTL_MS = 10 * 60 * 1000;
const COMMAND_CACHE_MAX = 100;
const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
const TTS_CACHE_MAX = 80;
const MUSIC_CACHE_TTL_MS = 5 * 60 * 1000;
const MUSIC_CACHE_MAX = 60;

const commandCache = new Map<
  string,
  { value: CommandResponsePayload; expiresAt: number }
>();
const inFlightCommands = new Map<string, Promise<CommandResponsePayload>>();
const ttsCache = new Map<
  string,
  { audioBase64: string; mimeType: string; expiresAt: number }
>();
const musicSearchCache = new Map<
  string,
  { tracks: ServerMusicTrack[]; expiresAt: number }
>();

const MUSIC_CATEGORY_DEFAULT_QUERIES: Record<
  'all' | 'hindi' | 'gujarati' | 'punjabi' | 'english',
  string
> = {
  all: 'hindi bollywood hits',
  hindi: 'arijit singh hindi hits',
  gujarati: 'gujarati garba folk hits',
  punjabi: 'punjabi hits',
  english: 'english pop hits',
};

function inferMusicCategory(
  rawText: string,
  requestedCategory: string
): 'hindi' | 'gujarati' | 'punjabi' | 'english' {
  if (
    requestedCategory === 'hindi' ||
    requestedCategory === 'gujarati' ||
    requestedCategory === 'punjabi' ||
    requestedCategory === 'english'
  ) {
    return requestedCategory;
  }
  const lower = rawText.toLowerCase();
  if (/gujarati|garba|dandiya|kirtidan|kinjal|geeta rabari/i.test(lower)) {
    return 'gujarati';
  }
  if (/punjabi|bhangra|sidhu|diljit|ap dhillon|karan aujla/i.test(lower)) {
    return 'punjabi';
  }
  if (/hindi|bollywood|arijit|shreya|atif|jubin|sonu|lata|kishore/i.test(lower)) {
    return 'hindi';
  }
  return 'english';
}

const cooldownByScope: Record<'command' | 'tts' | 'transcribe' | 'live', QuotaState | null> = {
  command: null,
  tts: null,
  transcribe: null,
  live: null,
};

function getActiveCooldown(
  scope: 'command' | 'tts' | 'transcribe' | 'live'
): QuotaState | null {
  const entry = cooldownByScope[scope];
  if (!entry) return null;
  const now = Date.now();
  if (now >= entry.retryAt) {
    cooldownByScope[scope] = null;
    return null;
  }
  return {
    ...entry,
    retryAfterSeconds: Math.max(1, Math.ceil((entry.retryAt - now) / 1000)),
  };
}

function getQuotaLabel(type: QuotaLimitType): string {
  switch (type) {
    case 'RPM':
      return 'Requests Per Minute (RPM)';
    case 'TPM':
      return 'Tokens Per Minute (TPM)';
    case 'RPD':
      return 'Requests Per Day (RPD)';
    default:
      return 'API Quota Limit';
  }
}

function parseRetrySeconds(text: string, fallbackSeconds: number): number {
  const retryDelayMatch = text.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i);
  if (retryDelayMatch) {
    return Math.max(5, Math.ceil(Number(retryDelayMatch[1])));
  }
  const pleaseRetryMatch = text.match(/retry\s+in\s+(?:(\d+)m\s*)?(\d+(?:\.\d+)?)s/i);
  if (pleaseRetryMatch) {
    const mins = pleaseRetryMatch[1] ? Number(pleaseRetryMatch[1]) * 60 : 0;
    const secs = Number(pleaseRetryMatch[2]);
    return Math.max(5, Math.ceil(mins + secs));
  }
  const secMatch = text.match(/(\d+)\s*seconds?/i);
  if (secMatch) {
    return Math.max(5, Math.ceil(Number(secMatch[1])));
  }
  return fallbackSeconds;
}

function parseQuotaError(err: unknown): QuotaState | null {
  const errObj = err as {
    status?: number;
    code?: number;
    message?: string;
    details?: unknown;
  };
  const rawDetails = errObj?.details ? JSON.stringify(errObj.details) : '';
  const combined = `${errObj?.message || ''} ${rawDetails}`;
  const is429 =
    errObj?.status === 429 ||
    errObj?.code === 429 ||
    /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(combined);

  if (!is429) return null;

  let quotaType: QuotaLimitType = 'QUOTA';
  if (/RequestsPerDay|PerDay|requests_per_day|\bRPD\b|daily/i.test(combined)) {
    quotaType = 'RPD';
  } else if (/TokensPerMinute|InputTokensPerMinute|tokens_per_minute|\bTPM\b/i.test(combined)) {
    quotaType = 'TPM';
  } else if (/RequestsPerMinute|requests_per_minute|GenerateRequestsPerMinute|\bRPM\b|PerMinute/i.test(combined)) {
    quotaType = 'RPM';
  }

  const defaultDelay = quotaType === 'RPD' ? 300 : quotaType === 'QUOTA' ? 45 : 60;
  const retryAfterSeconds = parseRetrySeconds(combined, defaultDelay);
  const quotaLabel = getQuotaLabel(quotaType);

  return {
    quotaType,
    quotaLabel,
    retryAfterSeconds,
    retryAt: Date.now() + retryAfterSeconds * 1000,
    message:
      quotaType === 'RPD'
        ? `Daily Gemini API quota (${quotaLabel}) reached. Wait ${retryAfterSeconds}s or try again after quota resets.`
        : `Gemini API limit reached: ${quotaLabel}. Please wait ${retryAfterSeconds}s before retrying.`,
  };
}

function recordCooldown(
  scope: 'command' | 'tts' | 'transcribe' | 'live',
  quota: QuotaState
): void {
  cooldownByScope[scope] = quota;
}

function isCacheableCommand(transcript: string, history: HistoryTurn[]): boolean {
  const lower = transcript.trim().toLowerCase();
  if (lower.length < 3 || lower.length > 140) return false;
  // Never cache time-sensitive or live info queries
  if (/\b(time|date|today|now|weather|mausam|news|score|price|aaj|abhi|kal|samay)\b/i.test(lower)) {
    return false;
  }
  // Never cache context-dependent follow-ups when conversation history exists
  if (
    history.length > 0 &&
    /\b(it|that|this|they|them|he|she|more|why|how|explain|continue|isko|uska|uske|iska|iske|aur|phir|matlab|kyun)\b/i.test(
      lower
    )
  ) {
    return false;
  }
  return history.length === 0 || lower.split(/\s+/).length >= 3;
}

function setLruMap<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  if (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) {
      map.delete(oldest);
    }
  }
}

function extractApiErrorMessage(err: unknown): {
  status: number;
  message: string;
  quota?: QuotaState;
} {
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
    };
  }
  const quota = parseQuotaError(err);
  if (quota) {
    return { status: 429, message: quota.message, quota };
  }
  const errObj = err as { status?: number; message?: string };
  const status = typeof errObj?.status === 'number' ? errObj.status : 500;
  const raw = errObj?.message || 'Unexpected Gemini API error';
  return { status, message: raw };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Fast bilingual Hindi + English Voice Command & Intent Endpoint
  app.post('/api/voice/command', async (req, res) => {
    try {
      const body = req.body as {
        transcript?: string;
        history?: HistoryTurn[];
        preferredLanguage?: string;
        memoryContext?: string;
      };

      const transcript = (body.transcript || '').trim();
      if (!transcript) {
        res.status(400).json({ error: 'Transcript is required.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured. Check Settings > Secrets.',
        });
        return;
      }

      const recentHistory = Array.isArray(body.history)
        ? body.history
            .slice(-8)
            .map((t) => ({
              role: t.role,
              text: String(t.text || '').trim().slice(0, 180),
            }))
            .filter((t) => t.text.length > 0)
        : [];

      const memoryContext = String(body.memoryContext || '')
        .trim()
        .slice(0, 340);
      const normalizedTranscript = transcript.toLowerCase().replace(/\s+/g, ' ');
      const cacheKey = `${body.preferredLanguage || 'en-IN'}::${memoryContext}::${normalizedTranscript}`;
      const canUseCache = isCacheableCommand(transcript, recentHistory);

      // 1. Reuse cached response (0 Gemini API calls / tokens)
      if (canUseCache) {
        const cached = commandCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          res.json({ ...cached.value, cached: true });
          return;
        }
        if (cached) {
          commandCache.delete(cacheKey);
        }
      }

      // 2. Enforce active 429 cooldown without calling Gemini API
      const activeCooldown = getActiveCooldown('command');
      if (activeCooldown) {
        res.setHeader('Retry-After', String(activeCooldown.retryAfterSeconds));
        res.status(429).json({
          error: activeCooldown.message,
          code: 'QUOTA_EXCEEDED',
          ...activeCooldown,
        });
        return;
      }

      const historyText = recentHistory
        .map((turn) => `${turn.role === 'user' ? 'U' : 'A'}: ${turn.text}`)
        .join('\n');

      const promptParts: string[] = [];
      if (memoryContext) {
        promptParts.push(`Saved User Memory:\n${memoryContext}`);
      }
      if (historyText) {
        promptParts.push(`History:\n${historyText}`);
      }
      promptParts.push(`U: ${transcript}`);
      const prompt = promptParts.join('\n\n');

      // 3. Deduplicate identical concurrent in-flight calls
      const inflightKey = `${cacheKey}::${recentHistory.length}:${recentHistory[recentHistory.length - 1]?.text || ''}`;
      let pendingCall = inFlightCommands.get(inflightKey);

      if (!pendingCall) {
        pendingCall = (async (): Promise<CommandResponsePayload> => {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                `You are Bhavesh AI, a warm, human-like bilingual (Hindi/English) Android voice assistant (${body.preferredLanguage || 'English (India)'}).\n` +
                `Style: Natural, concise (1-2 spoken sentences), varied phrasing, no cliché openers ("Sure", "Certainly", "As an AI") or echoing the user. Use History for follow-ups. Match language: Devanagari Hindi for Hindi/Hinglish, English for English.\n` +
                `Memory honesty: Only items in Saved User Memory (including [saved_chat]) are remembered long-term. NEVER claim to remember unsaved conversations from earlier sessions; if asked about an unsaved past conversation, honestly say you only remember conversations the user explicitly chooses to save.\n` +
                `Music Control: If the user asks to play/search/stream a song, Hindi/Gujarati/Punjabi/English music, pause/resume/next/previous song, adjust music volume, favorite a song, or open the music player inside Bhavesh AI, set action="music_control" with musicAction in [search_play,play,pause,next,previous,volume,favorite,open_music], optional musicQuery, musicCategory in [all,hindi,gujarati,punjabi,english], and optional musicVolume (0-100). Never use open_app for in-app music requests unless the user specifically names Spotify or YouTube.\n` +
                `Android Phone & Accessibility Control: For phone calls (make_call, answer_call, end_call), SMS/messages (send_sms, read_messages), flashlight (toggle_flashlight), Wi-Fi/Bluetooth/Sound/Display/Location/Accessibility/Apps/General Android settings (open_phone_setting), live screen sharing (start_screen_share, stop_screen_share), screen reading/Q&A (read_screen_aloud, understand_screen, ask_screen with phoneScreenQuestion), voice scrolling (scroll_screen with phoneScrollDirection up|down|left|right), inspecting buttons/UI (inspect_ui), clicking a button (click_element with phoneTargetLabel), typing text (input_text with phoneInputText & optional phoneTargetLabel), system navigation (global_nav with phoneGlobalAction back|home|recents|notifications), or opening Phone/Accessibility settings (open_phone_control, open_accessibility_settings), set action="phone_control" with phoneActionType and matching fields. Always set requiresConfirmation=true and confirmationSummary for sensitive phone/UI/screen actions (calls, SMS, start_screen_share, screen reading, clicking buttons, text input, toggles). Stop screen sharing needs NO delay (requiresConfirmation=false).\n` +
                `Actions: appName in [whatsapp,youtube,instagram,google_maps,spotify,gmail,chrome,phone,camera,settings,clock,calculator,messages,contacts,files] with optional searchQuery. Everyday apps: requiresConfirmation=false. Important actions (WhatsApp message, call, Phone, Camera, Gmail, Messages, Settings): requiresConfirmation=true + brief confirmationSummary + polite confirmation question. Stop/bye/band karo/ruk jao => action="stop_listening".`,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  replyText: { type: Type.STRING },
                  language: { type: Type.STRING },
                  action: { type: Type.STRING },
                  appName: { type: Type.STRING },
                  searchQuery: { type: Type.STRING },
                  requiresConfirmation: { type: Type.BOOLEAN },
                  confirmationSummary: { type: Type.STRING },
                  musicAction: { type: Type.STRING },
                  musicQuery: { type: Type.STRING },
                  musicCategory: { type: Type.STRING },
                  musicVolume: { type: Type.NUMBER },
                  phoneActionType: { type: Type.STRING },
                  phoneTargetNumber: { type: Type.STRING },
                  phoneContactName: { type: Type.STRING },
                  phoneMessageBody: { type: Type.STRING },
                  phoneSettingTarget: { type: Type.STRING },
                  phoneEnableState: { type: Type.BOOLEAN },
                  phoneScrollDirection: { type: Type.STRING },
                  phoneTargetLabel: { type: Type.STRING },
                  phoneInputText: { type: Type.STRING },
                  phoneGlobalAction: { type: Type.STRING },
                  phoneScreenQuestion: { type: Type.STRING },
                },
                required: ['replyText', 'language', 'action'],
              },
            },
          });

          const rawJson = (response.text ?? '{}').trim();
          const parsed = JSON.parse(rawJson) as {
            replyText?: string;
            language?: string;
            action?: string;
            appName?: string;
            searchQuery?: string;
            requiresConfirmation?: boolean;
            confirmationSummary?: string;
            musicAction?: string;
            musicQuery?: string;
            musicCategory?: string;
            musicVolume?: number;
            phoneActionType?: string;
            phoneTargetNumber?: string;
            phoneContactName?: string;
            phoneMessageBody?: string;
            phoneSettingTarget?: string;
            phoneEnableState?: boolean;
            phoneScrollDirection?: string;
            phoneTargetLabel?: string;
            phoneInputText?: string;
            phoneGlobalAction?: string;
            phoneScreenQuestion?: string;
          };

          const validMusicActions = new Set([
            'search_play',
            'play',
            'pause',
            'next',
            'previous',
            'volume',
            'favorite',
            'open_music',
          ]);
          const validCategories = new Set([
            'all',
            'hindi',
            'gujarati',
            'punjabi',
            'english',
          ]);
          const validPhoneActions = new Set([
            'make_call',
            'end_call',
            'answer_call',
            'send_sms',
            'read_messages',
            'toggle_flashlight',
            'open_phone_setting',
            'set_volume',
            'understand_screen',
            'open_phone_control',
            'read_screen_aloud',
            'scroll_screen',
            'inspect_ui',
            'click_element',
            'input_text',
            'global_nav',
            'open_accessibility_settings',
            'start_screen_share',
            'stop_screen_share',
            'ask_screen',
          ]);
          const validSettingTargets = new Set([
            'wifi',
            'bluetooth',
            'sound',
            'display',
            'battery',
            'accessibility',
            'location',
            'apps',
            'general',
          ]);

          const musicIntent =
            parsed.action === 'music_control' &&
            parsed.musicAction &&
            validMusicActions.has(parsed.musicAction)
              ? {
                  action: parsed.musicAction as NonNullable<
                    CommandResponsePayload['musicIntent']
                  >['action'],
                  query: parsed.musicQuery || undefined,
                  category:
                    parsed.musicCategory &&
                    validCategories.has(parsed.musicCategory)
                      ? (parsed.musicCategory as NonNullable<
                          CommandResponsePayload['musicIntent']
                        >['category'])
                      : undefined,
                  volumePercent:
                    typeof parsed.musicVolume === 'number' &&
                    Number.isFinite(parsed.musicVolume)
                      ? Math.max(0, Math.min(100, Math.round(parsed.musicVolume)))
                      : undefined,
                }
              : undefined;

          const phoneAction =
            parsed.action === 'phone_control' &&
            parsed.phoneActionType &&
            validPhoneActions.has(parsed.phoneActionType)
              ? {
                  action: parsed.phoneActionType as NonNullable<
                    CommandResponsePayload['phoneAction']
                  >['action'],
                  targetNumber: parsed.phoneTargetNumber || undefined,
                  contactName: parsed.phoneContactName || undefined,
                  messageBody: parsed.phoneMessageBody || undefined,
                  settingTarget:
                    parsed.phoneSettingTarget &&
                    validSettingTargets.has(parsed.phoneSettingTarget)
                      ? (parsed.phoneSettingTarget as NonNullable<
                          CommandResponsePayload['phoneAction']
                        >['settingTarget'])
                      : undefined,
                  enableState:
                    typeof parsed.phoneEnableState === 'boolean'
                      ? parsed.phoneEnableState
                      : undefined,
                  scrollDirection:
                    parsed.phoneScrollDirection === 'up' ||
                    parsed.phoneScrollDirection === 'down' ||
                    parsed.phoneScrollDirection === 'left' ||
                    parsed.phoneScrollDirection === 'right'
                      ? (parsed.phoneScrollDirection as 'up' | 'down' | 'left' | 'right')
                      : undefined,
                  targetLabel: parsed.phoneTargetLabel || undefined,
                  inputText: parsed.phoneInputText || undefined,
                  globalAction:
                    parsed.phoneGlobalAction === 'back' ||
                    parsed.phoneGlobalAction === 'home' ||
                    parsed.phoneGlobalAction === 'recents' ||
                    parsed.phoneGlobalAction === 'notifications'
                      ? (parsed.phoneGlobalAction as 'back' | 'home' | 'recents' | 'notifications')
                      : undefined,
                  screenQuestion: parsed.phoneScreenQuestion || undefined,
                }
              : undefined;

          return {
            replyText: parsed.replyText || 'Got it.',
            language: parsed.language === 'hi' ? 'hi' : 'en',
            action:
              parsed.action === 'open_app' ||
              parsed.action === 'stop_listening' ||
              parsed.action === 'music_control' ||
              parsed.action === 'phone_control'
                ? parsed.action
                : 'none',
            appName: parsed.appName || undefined,
            searchQuery: parsed.searchQuery || undefined,
            requiresConfirmation: Boolean(parsed.requiresConfirmation),
            confirmationSummary: parsed.confirmationSummary || undefined,
            musicIntent,
            phoneAction,
          };
        })();

        inFlightCommands.set(inflightKey, pendingCall);
      }

      let payload: CommandResponsePayload;
      try {
        payload = await pendingCall;
      } finally {
        inFlightCommands.delete(inflightKey);
      }

      if (canUseCache && payload.action !== 'stop_listening') {
        setLruMap(
          commandCache,
          cacheKey,
          { value: payload, expiresAt: Date.now() + COMMAND_CACHE_TTL_MS },
          COMMAND_CACHE_MAX
        );
      }

      res.json(payload);
    } catch (err) {
      const { status, message, quota } = extractApiErrorMessage(err);
      if (quota) {
        recordCooldown('command', quota);
        res.setHeader('Retry-After', String(quota.retryAfterSeconds));
        res.status(429).json({
          error: quota.message,
          code: 'QUOTA_EXCEEDED',
          ...quota,
        });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  // Fallback Speech-to-Text Transcription Endpoint (for browsers without Web Speech API)
  app.post('/api/voice/transcribe', async (req, res) => {
    try {
      const body = req.body as {
        audioBase64?: string;
        mimeType?: string;
        preferredLanguage?: string;
      };

      if (!body.audioBase64) {
        res.status(400).json({ error: 'Audio data is required.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }

      const activeCooldown = getActiveCooldown('transcribe');
      if (activeCooldown) {
        res.setHeader('Retry-After', String(activeCooldown.retryAfterSeconds));
        res.status(429).json({
          error: activeCooldown.message,
          code: 'QUOTA_EXCEEDED',
          ...activeCooldown,
        });
        return;
      }

      const audioPart = {
        inlineData: {
          mimeType: body.mimeType || 'audio/webm',
          data: body.audioBase64,
        },
      };

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            audioPart,
            {
              text: `Transcribe Hindi/English voice command (${body.preferredLanguage || 'en-IN'}). Output only text, or empty if silent.`,
            },
          ],
        },
      });

      res.json({ transcript: (response.text || '').trim() });
    } catch (err) {
      const { status, message, quota } = extractApiErrorMessage(err);
      if (quota) {
        recordCooldown('transcribe', quota);
        res.setHeader('Retry-After', String(quota.retryAfterSeconds));
        res.status(429).json({
          error: quota.message,
          code: 'QUOTA_EXCEEDED',
          ...quota,
        });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  // Natural AI Voice Reply TTS Endpoint (WAV audio via gemini-3.8-flash-lite-tts, with LRU cache & 429 guard)
  app.post('/api/voice/tts', async (req, res) => {
    try {
      const body = req.body as {
        text?: string;
        language?: 'hi' | 'en';
        voiceName?: string;
      };
      const text = (body.text || '').trim();
      if (!text) {
        res.status(400).json({ error: 'Text is required for TTS.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }

      const lang = body.language === 'hi' ? 'hi' : 'en';
      const voiceProfile = resolveVoiceProfile(body.voiceName);
      const ttsKey = `${lang}::${voiceProfile.id}::${text.toLowerCase()}`;
      const cachedTts = ttsCache.get(ttsKey);
      if (cachedTts && cachedTts.expiresAt > Date.now()) {
        res.json({
          audioBase64: cachedTts.audioBase64,
          mimeType: cachedTts.mimeType,
          cached: true,
        });
        return;
      }

      const activeCooldown = getActiveCooldown('tts');
      if (activeCooldown) {
        res.setHeader('Retry-After', String(activeCooldown.retryAfterSeconds));
        res.status(429).json({
          error: activeCooldown.message,
          code: 'QUOTA_EXCEEDED',
          ...activeCooldown,
        });
        return;
      }

      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: voiceProfile.ttsStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceProfile.prebuiltVoiceName },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.status(502).json({ error: 'No audio generated.' });
        return;
      }

      setLruMap(
        ttsCache,
        ttsKey,
        {
          audioBase64: base64Audio,
          mimeType: 'audio/wav',
          expiresAt: Date.now() + TTS_CACHE_TTL_MS,
        },
        TTS_CACHE_MAX
      );

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      const { status, message, quota } = extractApiErrorMessage(err);
      if (quota) {
        recordCooldown('tts', quota);
        res.setHeader('Retry-After', String(quota.retryAfterSeconds));
        res.status(429).json({
          error: quota.message,
          code: 'QUOTA_EXCEEDED',
          ...quota,
        });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  // Low-Latency Progressive Streaming TTS Endpoint (24kHz raw PCM chunks, with cache & 429 guard)
  app.post('/api/voice/tts-stream', async (req, res) => {
    try {
      const body = req.body as {
        text?: string;
        language?: 'hi' | 'en';
        voiceName?: string;
      };
      const text = (body.text || '').trim();
      if (!text) {
        res.status(400).json({ error: 'Text is required for TTS.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }

      const lang = body.language === 'hi' ? 'hi' : 'en';
      const voiceProfile = resolveVoiceProfile(body.voiceName);
      const ttsKey = `${lang}::${voiceProfile.id}::${text.toLowerCase()}`;
      const cachedTts = ttsCache.get(ttsKey);
      if (cachedTts && cachedTts.expiresAt > Date.now()) {
        const wavBytes = Buffer.from(cachedTts.audioBase64, 'base64');
        const pcmOnly = wavBytes.length > 44 ? wavBytes.subarray(44) : wavBytes;
        res.setHeader('Content-Type', 'application/x-ndjson');
        res.setHeader('Cache-Control', 'no-cache');
        res.write(`${JSON.stringify({ pcmBase64: pcmOnly.toString('base64') })}\n`);
        res.end();
        return;
      }

      const activeCooldown = getActiveCooldown('tts');
      if (activeCooldown) {
        res.setHeader('Retry-After', String(activeCooldown.retryAfterSeconds));
        res.status(429).json({
          error: activeCooldown.message,
          code: 'QUOTA_EXCEEDED',
          ...activeCooldown,
        });
        return;
      }

      res.setHeader('Content-Type', 'application/x-ndjson');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const responseStream = await ttsAi.models.generateContentStream({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: voiceProfile.ttsStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceProfile.prebuiltVoiceName },
            },
          },
        },
      });

      const pcmBuffers: Buffer[] = [];
      for await (const chunk of responseStream) {
        if (res.writableEnded) break;
        const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (data) {
          pcmBuffers.push(Buffer.from(data, 'base64'));
          res.write(`${JSON.stringify({ pcmBase64: data })}\n`);
        }
      }
      res.end();

      if (pcmBuffers.length > 0) {
        // Store header + PCM in cache for instant future replays without TTS API calls
        const pcm = Buffer.concat(pcmBuffers);
        const header = Buffer.alloc(44);
        header.write('RIFF', 0);
        header.writeUInt32LE(36 + pcm.length, 4);
        header.write('WAVEfmt ', 8);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(1, 22);
        header.writeUInt32LE(24000, 24);
        header.writeUInt32LE(48000, 28);
        header.writeUInt16LE(2, 32);
        header.writeUInt16LE(16, 34);
        header.write('data', 36);
        header.writeUInt32LE(pcm.length, 40);
        setLruMap(
          ttsCache,
          ttsKey,
          {
            audioBase64: Buffer.concat([header, pcm]).toString('base64'),
            mimeType: 'audio/wav',
            expiresAt: Date.now() + TTS_CACHE_TTL_MS,
          },
          TTS_CACHE_MAX
        );
      }
    } catch (err) {
      const { status, message, quota } = extractApiErrorMessage(err);
      if (quota) {
        recordCooldown('tts', quota);
      }
      if (!res.headersSent) {
        if (quota) {
          res.setHeader('Retry-After', String(quota.retryAfterSeconds));
          res.status(429).json({
            error: quota.message,
            code: 'QUOTA_EXCEEDED',
            ...quota,
          });
          return;
        }
        res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
      } else {
        res.end();
      }
    }
  });

  // Legal Online Music Search (Audius Open Streaming + Apple iTunes Official Search API)
  app.get('/api/music/search', async (req, res) => {
    try {
      const rawQ = String(req.query.q || '').trim().slice(0, 100);
      const rawCategory = String(req.query.category || 'all').toLowerCase();
      const category =
        rawCategory === 'hindi' ||
        rawCategory === 'gujarati' ||
        rawCategory === 'punjabi' ||
        rawCategory === 'english'
          ? rawCategory
          : 'all';
      const limitNum = Math.min(
        24,
        Math.max(4, Number(req.query.limit || 16) || 16)
      );

      const effectiveQuery = rawQ
        ? category !== 'all' && !rawQ.toLowerCase().includes(category)
          ? `${rawQ} ${category}`
          : rawQ
        : MUSIC_CATEGORY_DEFAULT_QUERIES[category];

      const cacheKey = `${category}::${limitNum}::${effectiveQuery.toLowerCase()}`;
      const cached = musicSearchCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({ tracks: cached.tracks, query: effectiveQuery, category, cached: true });
        return;
      }

      const [audiusResult, itunesResult] = await Promise.allSettled([
        fetch(
          `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(
            effectiveQuery
          )}&limit=${Math.min(10, limitNum)}&app_name=BhaveshAI`,
          { signal: AbortSignal.timeout(6000) }
        ).then((r) => (r.ok ? r.json() : { data: [] })),
        fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(
            effectiveQuery
          )}&media=music&entity=song&country=IN&limit=${limitNum}`,
          { signal: AbortSignal.timeout(6000) }
        ).then((r) => (r.ok ? r.json() : { results: [] })),
      ]);

      const combined: ServerMusicTrack[] = [];
      const seen = new Set<string>();

      if (audiusResult.status === 'fulfilled') {
        const rows = Array.isArray((audiusResult.value as { data?: unknown[] }).data)
          ? ((audiusResult.value as { data: unknown[] }).data as Array<{
              id?: string;
              title?: string;
              duration?: number;
              genre?: string;
              is_streamable?: boolean;
              permalink?: string;
              user?: { name?: string };
              artwork?: { '480x480'?: string; '150x150'?: string };
            }>)
          : [];

        for (const row of rows) {
          const trackId = String(row.id || '').trim();
          if (!trackId || !/^[a-zA-Z0-9]{2,32}$/.test(trackId)) continue;
          if (row.is_streamable === false) continue;
          const title = String(row.title || 'Untitled Track').trim();
          const artist = String(row.user?.name || 'Independent Artist').trim();
          const dedupKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);
          const artwork =
            row.artwork?.['480x480'] ||
            row.artwork?.['150x150'] ||
            '';
          combined.push({
            id: `audius_${trackId}`,
            provider: 'audius',
            title,
            artist,
            album: row.genre || 'Audius Stream',
            artworkUrl: artwork,
            streamUrl: `/api/music/stream/${encodeURIComponent(trackId)}`,
            durationSeconds:
              typeof row.duration === 'number' && row.duration > 0
                ? Math.round(row.duration)
                : 180,
            category: inferMusicCategory(`${title} ${artist} ${row.genre || ''} ${effectiveQuery}`, category),
            isPreview: false,
            externalUrl: row.permalink
              ? `https://audius.co${row.permalink}`
              : undefined,
          });
        }
      }

      if (itunesResult.status === 'fulfilled') {
        const rows = Array.isArray(
          (itunesResult.value as { results?: unknown[] }).results
        )
          ? ((itunesResult.value as { results: unknown[] }).results as Array<{
              trackId?: number;
              trackName?: string;
              artistName?: string;
              collectionName?: string;
              artworkUrl100?: string;
              artworkUrl60?: string;
              previewUrl?: string;
              trackTimeMillis?: number;
              primaryGenreName?: string;
              trackViewUrl?: string;
            }>)
          : [];

        for (const row of rows) {
          if (!row.trackId || !row.previewUrl || !row.previewUrl.startsWith('https://')) {
            continue;
          }
          const title = String(row.trackName || 'Untitled Track').trim();
          const artist = String(row.artistName || 'Unknown Artist').trim();
          const dedupKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const rawArt = row.artworkUrl100 || row.artworkUrl60 || '';
          const highResArt = rawArt
            ? rawArt.replace(/\/\d+x\d+bb\./, '/600x600bb.')
            : '';

          combined.push({
            id: `itunes_${row.trackId}`,
            provider: 'itunes',
            title,
            artist,
            album: row.collectionName || row.primaryGenreName || 'Album',
            artworkUrl: highResArt,
            streamUrl: row.previewUrl,
            durationSeconds: 30,
            category: inferMusicCategory(
              `${title} ${artist} ${row.collectionName || ''} ${row.primaryGenreName || ''} ${effectiveQuery}`,
              category
            ),
            isPreview: true,
            externalUrl: row.trackViewUrl,
          });
        }
      }

      const finalTracks = combined.slice(0, limitNum);
      setLruMap(
        musicSearchCache,
        cacheKey,
        { tracks: finalTracks, expiresAt: Date.now() + MUSIC_CACHE_TTL_MS },
        MUSIC_CACHE_MAX
      );

      res.json({
        tracks: finalTracks,
        query: effectiveQuery,
        category,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Music search failed.';
      res.status(502).json({ error: msg });
    }
  });

  // Same-origin legal audio stream proxy for Audius (enables CORS-safe Web Audio Equalizer + Range seeking, no downloads)
  app.get('/api/music/stream/:trackId', async (req, res) => {
    try {
      const trackId = String(req.params.trackId || '').trim();
      if (!/^[a-zA-Z0-9]{2,32}$/.test(trackId)) {
        res.status(400).json({ error: 'Invalid track ID.' });
        return;
      }

      const upstreamHeaders: Record<string, string> = {};
      if (typeof req.headers.range === 'string') {
        upstreamHeaders.Range = req.headers.range;
      }

      const upstream = await fetch(
        `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(
          trackId
        )}/stream?app_name=BhaveshAI`,
        {
          headers: upstreamHeaders,
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'Audio stream unavailable.' });
        return;
      }

      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      if (!upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      req.on('close', () => {
        void reader.cancel().catch(() => {});
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (res.writableEnded) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to stream audio track.' });
      } else {
        res.end();
      }
    }
  });

  // Explicitly User-Authorized Screen Content Understanding Endpoint (MediaProjection/DisplayMedia frame + Accessibility text)
  app.post('/api/vision/screen-understand', async (req, res) => {
    try {
      const body = req.body as {
        imageBase64?: string;
        mimeType?: string;
        screenText?: string;
        question?: string;
        mode?: 'summarize' | 'read_aloud' | 'qa';
        language?: string;
      };

      const screenText = String(body.screenText || '').trim().slice(0, 6000);
      const imageBase64 = String(body.imageBase64 || '').trim();
      const question = String(body.question || '').trim().slice(0, 400);
      const mode = body.mode || (question ? 'qa' : 'summarize');
      const mimeType =
        body.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';

      if (!screenText && !imageBase64) {
        res.status(400).json({
          error: 'Either authorized screen text or captured screen image is required.',
        });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }

      const activeCooldown = getActiveCooldown('command');
      if (activeCooldown) {
        res.setHeader('Retry-After', String(activeCooldown.retryAfterSeconds));
        res.status(429).json({
          error: activeCooldown.message,
          code: 'QUOTA_EXCEEDED',
          ...activeCooldown,
        });
        return;
      }

      const langHint =
        body.language === 'hi'
          ? 'Respond in clear, natural Hindi (Devanagari script).'
          : 'Respond in clear, natural English.';

      const privacyRule =
        'STRICT PRIVACY SHIELD: Never repeat, transcribe, or expose passwords, PINs, OTPs, CVVs, full card/account numbers, API keys, or private banking credentials. If the screen shows a banking or login password form, state clearly that sensitive credentials are hidden for user privacy.';

      const taskInstruction =
        mode === 'qa' && question
          ? `Answer this user question specifically about the visible shared screen content in 2-3 concise spoken sentences: "${question}".`
          : mode === 'read_aloud'
            ? 'Read the key visible non-sensitive text, headings, and interactive controls from the shared screen cleanly in natural spoken sentences.'
            : 'Explain clearly what is currently visible on the user screen and suggest helpful next steps or navigation actions in 2-3 concise spoken sentences.';

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        });
      }
      parts.push({
        text: screenText
          ? `${taskInstruction}\n\n${privacyRule}\n${langHint}\n\nAuthorized Accessibility Node Text:\n${screenText}`
          : `${taskInstruction}\n\n${privacyRule}\n${langHint}`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const summary = (response.text || '').trim();
      if (!summary) {
        res.status(502).json({ error: 'No screen summary returned.' });
        return;
      }

      res.json({ summary });
    } catch (err) {
      const { status, message, quota } = extractApiErrorMessage(err);
      if (quota) {
        recordCooldown('command', quota);
        res.setHeader('Retry-After', String(quota.retryAfterSeconds));
        res.status(429).json({
          error: quota.message,
          code: 'QUOTA_EXCEEDED',
          ...quota,
        });
        return;
      }
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  const server = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Real-time two-way Live Voice WebSocket bridge (Gemini Live API)
  const liveWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname === '/api/live-voice') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        liveWss.emit('connection', ws, request);
      });
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Bhavesh AI server listening on http://0.0.0.0:${PORT}`);
  });

  liveWss.on('connection', (clientWs, req) => {
    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
        })
      );
      clientWs.close();
      return;
    }

    const activeLiveCooldown = getActiveCooldown('live');
    if (activeLiveCooldown) {
      clientWs.send(
        JSON.stringify({
          error: activeLiveCooldown.message,
          code: 'QUOTA_EXCEEDED',
          ...activeLiveCooldown,
        })
      );
      clientWs.close();
      return;
    }

    let closed = false;
    const serverPingTimer = setInterval(() => {
      if (!closed && clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.ping();
        } catch {
          // Ignore ping failures on closing sockets
        }
      }
    }, 25000);
    const reqUrl = new URL(req.url || '/api/live-voice', 'http://localhost');
    const speedParam = reqUrl.searchParams.get('speed') || 'normal';
    const voiceProfile = resolveVoiceProfile(reqUrl.searchParams.get('voice') || undefined);
    const langParam = (reqUrl.searchParams.get('lang') || 'English (India)').slice(0, 40);
    const recentContextParam = (reqUrl.searchParams.get('context') || '').slice(0, 650).trim();
    const paceInstruction =
      speedParam === 'slow'
        ? 'Speak slowly and clearly.'
        : speedParam === 'fast'
          ? 'Speak briskly and clearly.'
          : speedParam === 'very_fast'
            ? 'Speak very fast while staying clear.'
            : 'Speak at a natural conversational pace.';

    const openAndroidAppTool: FunctionDeclaration = {
      name: 'open_android_app',
      description:
        'Opens YouTube, WhatsApp, Instagram, Google Maps, Spotify, Gmail, Chrome, Phone, Camera, Settings, Clock, Calculator, Messages, Contacts, or Files.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          appName: { type: Type.STRING },
          searchQuery: { type: Type.STRING },
        },
        required: ['appName'],
      },
    };

    const openWorkspaceTool: FunctionDeclaration = {
      name: 'open_workspace',
      description:
        'Opens Bhavesh AI internal workspace panels for Memory, Battery Assistant, Gmail, Google Drive, Music, Phone Control, Accessibility Settings, or Screen Share.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          section: { type: Type.STRING },
          query: { type: Type.STRING },
        },
        required: ['section'],
      },
    };

    const manageMemoryTool: FunctionDeclaration = {
      name: 'manage_memory',
      description:
        'Handles explicit user Smart Memory commands: save ("Remember this"), forget ("Forget this"), show ("Show my memory"), or delete_all ("Delete all memories"). Never store passwords or API keys.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING },
          content: { type: Type.STRING },
          category: { type: Type.STRING },
          reminderAt: { type: Type.STRING },
        },
        required: ['action'],
      },
    };

    const controlMusicTool: FunctionDeclaration = {
      name: 'control_music',
      description:
        'Controls Bhavesh AI Online Music Player: search_play, play, pause, next, previous, volume, favorite, or open_music. Supports Hindi, Gujarati, Punjabi, and English songs.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING },
          query: { type: Type.STRING },
          category: { type: Type.STRING },
          volumePercent: { type: Type.NUMBER },
        },
        required: ['action'],
      },
    };

    const phoneControlTool: FunctionDeclaration = {
      name: 'phone_control',
      description:
        'Handles Android phone, Screen Share & Accessibility controls: make_call, answer_call, end_call, send_sms, read_messages, toggle_flashlight, open_phone_setting (wifi|bluetooth|sound|display|battery|accessibility|location|apps|general), start_screen_share, stop_screen_share, ask_screen (screenQuestion), understand_screen, read_screen_aloud, scroll_screen (scrollDirection: up|down|left|right), inspect_ui, click_element (targetLabel), input_text (inputText, targetLabel), global_nav (globalAction: back|home|recents|notifications), open_phone_control, or open_accessibility_settings. Sensitive actions always require user confirmation.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING },
          targetNumber: { type: Type.STRING },
          contactName: { type: Type.STRING },
          messageBody: { type: Type.STRING },
          settingTarget: { type: Type.STRING },
          enableState: { type: Type.BOOLEAN },
          scrollDirection: { type: Type.STRING },
          targetLabel: { type: Type.STRING },
          inputText: { type: Type.STRING },
          globalAction: { type: Type.STRING },
          screenQuestion: { type: Type.STRING },
        },
        required: ['action'],
      },
    };

    const pendingToolCalls = new Map<
      string,
      (result: Record<string, unknown>) => void
    >();

    const contextAppendix = recentContextParam
      ? ` Prior context & saved memory:\n${recentContextParam}`
      : '';
    const voiceStyleAppendix = voiceProfile.livePersonaInstruction
      ? ` ${voiceProfile.livePersonaInstruction}`
      : '';

    const sessionPromise = liveAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voiceProfile.prebuiltVoiceName },
          },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        tools: [
          {
            functionDeclarations: [
              openAndroidAppTool,
              openWorkspaceTool,
              manageMemoryTool,
              controlMusicTool,
              phoneControlTool,
            ],
          },
        ],
        systemInstruction:
          `You are Bhavesh AI in Live Baatchit mode (primary locale: ${langParam}). Converse like a warm, friendly human (1-2 crisp sentences, no stock openers or repetition). ${paceInstruction}${voiceStyleAppendix} Understand Hindi, Hinglish, and English naturally and reply in the user's spoken language. Keep context and stop cleanly when interrupted. Memory rule: Only explicitly saved memories/saved conversations in context are remembered long-term; never claim to remember unsaved past conversations. When user says "Remember this", "Forget this", "Show my memory", or "Delete all memories", call manage_memory (action: save|forget|show|delete_all; categories: projects|preferences|tasks|reminders|notes) and ask verbal/tap confirmation before saving or deleting. Use control_music to search or play Hindi, Gujarati, Punjabi, or English music, pause/resume/next/previous tracks, change volume, or favorite a song. Use phone_control for phone calls, SMS, reading messages, flashlight, Wi-Fi/Bluetooth/Accessibility/Display settings, screen sharing (start_screen_share, stop_screen_share, ask_screen), reading screen text aloud, scrolling, identifying/clicking buttons, typing text, global Android navigation, or opening Phone/Accessibility/Screen Share settings, and ask confirmation for sensitive actions. Use open_workspace for memory, battery, gmail, drive, music, phone, accessibility, or screen panels, and open_android_app for installed Android apps.${contextAppendix}`,
      },
      callbacks: {
        onopen: () => {
          if (!closed && clientWs.readyState === clientWs.OPEN) {
            clientWs.send(JSON.stringify({ ready: true }));
          }
        },
        onmessage: (message: LiveServerMessage) => {
          if (closed || clientWs.readyState !== clientWs.OPEN) return;
          const content = message.serverContent;

          if (content?.inputTranscription?.text) {
            clientWs.send(
              JSON.stringify({ inputTranscript: content.inputTranscription.text })
            );
          }

          if (content?.outputTranscription?.text) {
            clientWs.send(
              JSON.stringify({ outputTranscript: content.outputTranscription.text })
            );
          }

          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
          }

          for (const call of message.toolCall?.functionCalls ?? []) {
            if (call.name === 'open_android_app') {
              const args = (call.args || {}) as {
                appName?: string;
                searchQuery?: string;
              };
              clientWs.send(
                JSON.stringify({
                  openApp: {
                    appName: args.appName || '',
                    searchQuery: args.searchQuery || '',
                  },
                })
              );
              void sessionPromise.then((session) => {
                if (!closed) {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          status: 'opened',
                          appName: args.appName || '',
                        },
                      },
                    ],
                  });
                }
              });
            } else if (call.name === 'open_workspace') {
              const args = (call.args || {}) as {
                section?: string;
                query?: string;
              };
              clientWs.send(
                JSON.stringify({
                  openWorkspace: {
                    section: args.section || 'memory',
                    query: args.query || '',
                  },
                })
              );
              void sessionPromise.then((session) => {
                if (!closed) {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          status: 'opened',
                          section: args.section || 'memory',
                        },
                      },
                    ],
                  });
                }
              });
            } else if (call.name === 'manage_memory') {
              const args = (call.args || {}) as {
                action?: string;
                content?: string;
                category?: string;
                reminderAt?: string;
              };
              clientWs.send(
                JSON.stringify({
                  memoryAction: {
                    action: args.action || 'show',
                    content: args.content || '',
                    category: args.category || 'notes',
                    reminderAt: args.reminderAt || '',
                  },
                })
              );
              void sessionPromise.then((session) => {
                if (!closed) {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          status:
                            args.action === 'show'
                              ? 'opened'
                              : 'confirmation_prompt_displayed',
                        },
                      },
                    ],
                  });
                }
              });
            } else if (call.name === 'control_music') {
              const args = (call.args || {}) as {
                action?: string;
                query?: string;
                category?: string;
                volumePercent?: number;
              };
              clientWs.send(
                JSON.stringify({
                  musicAction: {
                    action: args.action || 'open_music',
                    query: args.query || '',
                    category: args.category || 'all',
                    volumePercent:
                      typeof args.volumePercent === 'number'
                        ? args.volumePercent
                        : undefined,
                  },
                })
              );
              void sessionPromise.then((session) => {
                if (!closed) {
                  session.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          status: 'executed',
                          action: args.action || 'open_music',
                        },
                      },
                    ],
                  });
                }
              });
            } else if (call.name === 'phone_control') {
              const args = (call.args || {}) as {
                action?: string;
                targetNumber?: string;
                contactName?: string;
                messageBody?: string;
                settingTarget?: string;
                enableState?: boolean;
                scrollDirection?: string;
                targetLabel?: string;
                inputText?: string;
                globalAction?: string;
                screenQuestion?: string;
              };
              const actionName = args.action || 'open_phone_control';
              const callId = call.id || `pc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
              const awaitsClientResult =
                actionName === 'ask_screen' ||
                actionName === 'understand_screen' ||
                actionName === 'read_screen_aloud' ||
                actionName === 'inspect_ui' ||
                actionName === 'scroll_screen' ||
                actionName === 'global_nav';

              clientWs.send(
                JSON.stringify({
                  phoneAction: {
                    callId,
                    action: actionName,
                    targetNumber: args.targetNumber || '',
                    contactName: args.contactName || '',
                    messageBody: args.messageBody || '',
                    settingTarget: args.settingTarget || 'general',
                    enableState:
                      typeof args.enableState === 'boolean'
                        ? args.enableState
                        : undefined,
                    scrollDirection: args.scrollDirection || 'down',
                    targetLabel: args.targetLabel || '',
                    inputText: args.inputText || '',
                    globalAction: args.globalAction || '',
                    screenQuestion: args.screenQuestion || '',
                  },
                })
              );

              if (awaitsClientResult) {
                const clientResponsePromise = new Promise<Record<string, unknown>>(
                  (resolve) => {
                    const timer = setTimeout(() => {
                      pendingToolCalls.delete(callId);
                      resolve({
                        status: 'timeout',
                        action: actionName,
                        note: 'Screen or Accessibility action took too long.',
                      });
                    }, 8500);
                    pendingToolCalls.set(callId, (result) => {
                      clearTimeout(timer);
                      pendingToolCalls.delete(callId);
                      resolve(result);
                    });
                  }
                );
                void Promise.all([sessionPromise, clientResponsePromise]).then(
                  ([session, clientResult]) => {
                    if (!closed) {
                      session.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: clientResult,
                          },
                        ],
                      });
                    }
                  }
                );
              } else {
                void sessionPromise.then((session) => {
                  if (!closed) {
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: {
                            status: 'confirmation_prompt_or_executed',
                            action: actionName,
                          },
                        },
                      ],
                    });
                  }
                });
              }
            }
          }

          if (content?.interrupted) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }

          if (content?.turnComplete) {
            clientWs.send(JSON.stringify({ turnComplete: true }));
          }
        },
        onerror: (err: unknown) => {
          if (closed || clientWs.readyState !== clientWs.OPEN) return;
          const quota = parseQuotaError(err);
          if (quota) {
            recordCooldown('live', quota);
            clientWs.send(
              JSON.stringify({
                error: quota.message,
                code: 'QUOTA_EXCEEDED',
                ...quota,
              })
            );
            return;
          }
          const msg =
            err instanceof Error ? err.message : 'Live Voice connection error.';
          clientWs.send(JSON.stringify({ error: msg }));
        },
        onclose: () => {
          if (!closed && clientWs.readyState === clientWs.OPEN) {
            clientWs.close();
          }
        },
      },
    });

    sessionPromise.catch((err: unknown) => {
      if (closed || clientWs.readyState !== clientWs.OPEN) return;
      const quota = parseQuotaError(err);
      if (quota) {
        recordCooldown('live', quota);
        clientWs.send(
          JSON.stringify({
            error: quota.message,
            code: 'QUOTA_EXCEEDED',
            ...quota,
          })
        );
        clientWs.close();
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to start Gemini Live Voice session.';
      clientWs.send(JSON.stringify({ error: msg }));
      clientWs.close();
    });

    clientWs.on('message', (raw) => {
      if (closed) return;
      try {
        const payload = JSON.parse(raw.toString()) as {
          ping?: number;
          audio?: string;
          text?: string;
          toolResult?: {
            callId?: string;
            result?: Record<string, unknown>;
          };
        };
        if (typeof payload.ping === 'number') {
          if (clientWs.readyState === clientWs.OPEN) {
            clientWs.send(JSON.stringify({ pong: payload.ping }));
          }
          return;
        }
        if (payload.toolResult?.callId) {
          const resolver = pendingToolCalls.get(payload.toolResult.callId);
          if (resolver) {
            resolver(payload.toolResult.result || { status: 'ok' });
          }
          return;
        }
        if (payload.audio) {
          void sessionPromise.then((session) => {
            if (!closed) {
              session.sendRealtimeInput({
                audio: { data: payload.audio!, mimeType: 'audio/pcm;rate=16000' },
              });
            }
          });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      clearInterval(serverPingTimer);
      for (const resolver of pendingToolCalls.values()) {
        resolver({ status: 'closed' });
      }
      pendingToolCalls.clear();
      void sessionPromise
        .then((session) => {
          session.close();
        })
        .catch(() => {});
    });
  });
}

void startServer();
