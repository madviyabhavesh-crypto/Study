export type NavDestination = 'history' | 'settings' | 'features' | 'my-ai';

export type VoiceCaptureStatus =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'disconnected'
  | 'permission_denied'
  | 'error';

export type MicrophoneAccessFailureReason =
  | 'permission_denied'
  | 'no_microphone'
  | 'mic_busy'
  | 'unsupported'
  | 'unknown';

export interface MicrophoneAccessResult {
  ok: boolean;
  reason?: MicrophoneAccessFailureReason;
  message?: string;
  hasSpeechRecognition: boolean;
}

export type SpeakingSpeed = 'slow' | 'normal' | 'fast' | 'very_fast';

export type VoiceName =
  | 'india-ananya'
  | 'india-rohan'
  | 'india-diya'
  | 'india-aarav'
  | 'india-meera'
  | 'india-kabir'
  | 'Zephyr'
  | 'Puck'
  | 'Kore'
  | 'Aoede'
  | 'Charon'
  | 'Fenrir';

export type MusicCategory = 'all' | 'hindi' | 'gujarati' | 'punjabi' | 'english';

export type MusicEqualizerPreset =
  | 'balanced'
  | 'bass_boost'
  | 'bollywood_pop'
  | 'vocal_clear'
  | 'acoustic'
  | 'club';

export interface MusicTrack {
  id: string;
  provider: 'audius' | 'itunes';
  title: string;
  artist: string;
  album?: string;
  artworkUrl: string;
  streamUrl: string;
  durationSeconds: number;
  category: Exclude<MusicCategory, 'all'>;
  isPreview: boolean;
  externalUrl?: string;
}

export interface MusicPlaylist {
  id: string;
  name: string;
  trackCount: number;
  tracks: MusicTrack[];
  createdAtMs: number;
  updatedAtMs: number;
}

export type MusicVoiceAction =
  | 'search_play'
  | 'play'
  | 'pause'
  | 'next'
  | 'previous'
  | 'volume'
  | 'favorite'
  | 'open_music';

export interface MusicVoiceIntent {
  action: MusicVoiceAction;
  query?: string;
  category?: MusicCategory;
  volumePercent?: number;
}

export interface AssistantSettings {
  glowIntensity: 'standard' | 'high';
  ambientMotion: boolean;
  hapticFeedback: boolean;
  voiceLanguage: 'English (India)' | 'Hindi' | 'English (US)';
  speakingSpeed: SpeakingSpeed;
  voiceName: VoiceName;
  lowBatteryThreshold: number;
  lowBatteryAlertsEnabled: boolean;
  batteryVoiceAlertsEnabled: boolean;
  smartBatterySaverEnabled: boolean;
  reminderNotificationsEnabled: boolean;
  musicVolume: number;
  musicEqPreset: MusicEqualizerPreset;
  musicEqBands: number[];
  musicBackgroundPlayback: boolean;
  phoneConfirmSensitive: boolean;
  phoneScreenAccessAuthorized: boolean;
}

export interface ConversationEntry {
  id: string;
  userText: string;
  replyText: string;
  language: 'hi' | 'en';
  actionLabel?: string;
  timestamp: string;
  savedToMemory?: boolean;
}

export type SupportedAppId =
  | 'whatsapp'
  | 'youtube'
  | 'instagram'
  | 'google_maps'
  | 'spotify'
  | 'gmail'
  | 'chrome'
  | 'phone'
  | 'camera'
  | 'settings'
  | 'clock'
  | 'calculator'
  | 'messages'
  | 'contacts'
  | 'files';

export type PhoneSettingTarget =
  | 'wifi'
  | 'bluetooth'
  | 'sound'
  | 'display'
  | 'battery'
  | 'accessibility'
  | 'location'
  | 'apps'
  | 'general';

export type PhoneControlActionType =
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

export interface PhoneControlActionPayload {
  callId?: string;
  action: PhoneControlActionType;
  targetNumber?: string;
  contactName?: string;
  messageBody?: string;
  settingTarget?: PhoneSettingTarget;
  enableState?: boolean;
  volumePercent?: number;
  scrollDirection?: 'up' | 'down' | 'left' | 'right';
  targetLabel?: string;
  inputText?: string;
  globalAction?: 'back' | 'home' | 'recents' | 'notifications';
  screenQuestion?: string;
}

export type QuotaLimitType = 'RPM' | 'TPM' | 'RPD' | 'QUOTA';

export interface QuotaLimitInfo {
  quotaType: QuotaLimitType;
  quotaLabel: string;
  retryAfterSeconds: number;
  retryAt: number;
  message: string;
}

export interface VoiceCommandResponse {
  replyText: string;
  language: 'hi' | 'en';
  action: 'none' | 'open_app' | 'stop_listening' | 'music_control' | 'phone_control';
  appName?: SupportedAppId | string;
  searchQuery?: string;
  requiresConfirmation?: boolean;
  confirmationSummary?: string;
  cached?: boolean;
  musicIntent?: MusicVoiceIntent;
  phoneAction?: PhoneControlActionPayload;
}

export interface PendingAppAction {
  actionType?:
    | 'open_app'
    | 'delete_all_memories'
    | 'toggle_battery_saver'
    | 'save_memory'
    | 'delete_memory'
    | 'save_conversation'
    | 'make_call'
    | 'end_call'
    | 'answer_call'
    | 'send_sms'
    | 'read_messages'
    | 'toggle_flashlight'
    | 'open_phone_setting'
    | 'understand_screen'
    | 'read_screen_aloud'
    | 'click_element'
    | 'input_text'
    | 'global_nav'
    | 'start_screen_share';
  enableBatterySaver?: boolean;
  memoryPayload?: {
    id?: string;
    content: string;
    category: MemoryCategory;
    reminderAt?: string;
    reminderDueAtMs?: number;
    memoryKind?: 'note' | 'conversation';
    conversationId?: string;
  };
  phonePayload?: {
    targetNumber?: string;
    contactName?: string;
    messageBody?: string;
    settingTarget?: PhoneSettingTarget;
    enableState?: boolean;
    targetLabel?: string;
    inputText?: string;
    globalAction?: 'back' | 'home' | 'recents' | 'notifications';
    readLanguage?: 'hi' | 'en';
    screenQuestion?: string;
  };
  appName: string;
  displayName: string;
  searchQuery?: string;
  summary: string;
  language: 'hi' | 'en';
}

export interface LaunchedAppInfo {
  appName: string;
  displayName: string;
  webUrl: string;
  deepLinkUrl: string;
  triggeredAt: number;
}

export interface CloudUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  trashed?: boolean;
}

export interface DriveActivityItem {
  timestamp: string;
  actionType: string;
  targetTitle: string;
}

export interface DriveFilePin {
  id: string;
  userId: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
}

export type MemoryCategory =
  | 'projects'
  | 'preferences'
  | 'tasks'
  | 'reminders'
  | 'notes';

export interface SmartMemoryItem {
  id: string;
  content: string;
  category: MemoryCategory;
  reminderAt?: string;
  reminderDueAtMs?: number;
  reminderNotified?: boolean;
  memoryKind?: 'note' | 'conversation';
  source: 'voice' | 'manual';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to?: string;
  date: string;
  snippet: string;
  isUnread: boolean;
  labelIds: string[];
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyText: string;
}

export interface AndroidAppBatteryItem {
  packageName: string;
  appName: string;
  foregroundTimeMs?: number;
  backgroundTimeMs?: number;
  batteryPercent?: number;
  isSystemProtected?: boolean;
  source: 'android_native_bridge' | 'user_selected';
}

export interface BatteryLiveState {
  supported: boolean;
  levelPercent: number | null;
  charging: boolean | null;
  chargingTimeSeconds: number | null;
  dischargingTimeSeconds: number | null;
  drainRatePercentPerHour: number | null;
  hasNativeUsageBridge: boolean;
  lastUpdatedMs: number;
}

export interface BatteryRecommendation {
  id: string;
  title: string;
  detail: string;
  actionType:
    | 'enable_smart_saver'
    | 'brightness_settings'
    | 'battery_usage_settings'
    | 'battery_saver_settings'
    | 'app_optimization_settings';
  targetAppName?: string;
  targetPackageName?: string;
}


