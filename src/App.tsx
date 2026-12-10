import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BatteryLow,
  BellRing,
  Cast,
  MonitorStop,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { BottomNav } from './components/BottomNav';
import { LIVE_VOICE_CHOICES } from './components/LiveVoiceOverlay';
import { MicrophoneStage } from './components/MicrophoneStage';
import { NightCityBackdrop } from './components/NightCityBackdrop';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PanelModal, type MyAiSection } from './components/PanelModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TopHeader } from './components/TopHeader';
import {
  assistAccessibleTextInput,
  executeCallAction,
  executeNativeBluetoothToggle,
  executeNativeWifiToggle,
  executePhoneCall,
  executeSendSms,
  inspectVisibleUiElements,
  openPhoneSettingTarget,
  parsePhoneControlVoiceCommand,
  performAccessibleScroll,
  performPermittedButtonAction,
  performSystemNavigationAction,
  readNativeDeviceMessages,
  readScreenTextAloud,
  runVoiceMusicAction,
  subscribeNativeVoiceForegroundActions,
  toggleDeviceFlashlight,
  understandAuthorizedScreenContent,
} from './services/androidPhoneControlService';
import {
  launchAppByVoice,
  matchConfirmationReply,
  matchFastVoiceCommand,
  resolveAppDescriptor,
} from './services/appLauncher';
import {
  buildBatteryVoiceAlertMessage,
  evaluateBatteryVoiceAlertThreshold,
  loadSelectedBatteryAppPackages,
  loadTriggeredBatteryVoiceThresholds,
  parseBatteryVoiceCommand,
  releaseActiveWakeLock,
  saveTriggeredBatteryVoiceThresholds,
  subscribeBatteryStatus,
  tryNativeBatteryVoiceAlert,
  type BatteryVoiceThreshold,
} from './services/batteryService';
import {
  clearAccessToken,
  clearAllCloudMemories,
  clearCloudConversations,
  createCloudMusicPlaylist,
  deleteCloudDrivePin,
  deleteCloudMemory,
  deleteCloudMusicFavorite,
  deleteCloudMusicPlaylist,
  deleteCloudPlaylistTrack,
  fetchCloudMusicPlaylists,
  googleSignIn,
  initAuth,
  logout,
  markCloudConversationSaved,
  saveCloudConversationEntry,
  saveCloudDrivePin,
  saveCloudMemory,
  saveCloudMusicFavorite,
  saveCloudPlaylistTrack,
  saveCloudSettings,
  subscribeCloudConversations,
  subscribeCloudDrivePins,
  subscribeCloudMemories,
  subscribeCloudMusicFavorites,
  subscribeCloudSettings,
  updateCloudMemory,
} from './services/firebaseService';
import {
  MEMORY_CATEGORY_LABELS,
  buildCompactMemoryContext,
  clearLocalMemories,
  containsSensitiveCredential,
  createMemoryId,
  deleteLocalMemory,
  formatReminderTimestamp,
  loadLocalConversations,
  loadLocalMemories,
  parseMemoryVoiceCommand,
  putLocalMemory,
  replaceLocalConversations,
  replaceLocalMemories,
} from './services/memoryService';
import {
  loadLocalMusicFavorites,
  loadLocalMusicPlaylists,
  musicEngine,
  parseMusicVoiceCommand,
  saveLocalMusicFavorites,
  saveLocalMusicPlaylists,
  type MusicPlayerSnapshot,
} from './services/musicService';
import {
  screenShareEngine,
  type ScreenShareSnapshot,
} from './services/screenShareService';
import {
  LiveVoiceSessionClient,
  type LiveVoicePhase,
} from './services/liveVoiceService';
import { GeminiQuotaError, voiceService } from './services/voiceService';
import type {
  AssistantSettings,
  BatteryLiveState,
  CloudUser,
  ConversationEntry,
  DriveFileItem,
  DriveFilePin,
  LaunchedAppInfo,
  MemoryCategory,
  MusicCategory,
  MusicPlaylist,
  MusicTrack,
  MusicVoiceIntent,
  NavDestination,
  PendingAppAction,
  PhoneControlActionPayload,
  QuotaLimitInfo,
  SmartMemoryItem,
  VoiceCaptureStatus,
} from './types/assistant';

const HISTORY_STORAGE_KEY = 'bhavesh_ai_voice_history_v1';
const SETTINGS_STORAGE_KEY = 'bhavesh_ai_settings_v1';

const DEFAULT_SETTINGS: AssistantSettings = {
  glowIntensity: 'high',
  ambientMotion: true,
  hapticFeedback: true,
  voiceLanguage: 'English (India)',
  speakingSpeed: 'normal',
  voiceName: 'Zephyr',
  lowBatteryThreshold: 20,
  lowBatteryAlertsEnabled: true,
  batteryVoiceAlertsEnabled: true,
  smartBatterySaverEnabled: false,
  reminderNotificationsEnabled: false,
  musicVolume: 0.85,
  musicEqPreset: 'balanced',
  musicEqBands: [0, 0, 0, 0, 0],
  musicBackgroundPlayback: true,
  phoneConfirmSensitive: true,
  phoneScreenAccessAuthorized: false,
};

function loadInitialSettings(): AssistantSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AssistantSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadInitialHistory(): ConversationEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activePanel, setActivePanel] = useState<NavDestination | null>(null);
  const [livePhase, setLivePhase] = useState<LiveVoicePhase>('idle');
  const [liveUserLevel, setLiveUserLevel] = useState<number>(0);
  const [liveAiLevel, setLiveAiLevel] = useState<number>(0);
  const [liveInputTranscript, setLiveInputTranscript] = useState<string>('');
  const [liveOutputTranscript, setLiveOutputTranscript] = useState<string>('');
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveQuotaLimit, setLiveQuotaLimit] = useState<QuotaLimitInfo | null>(null);
  const [liveMuted, setLiveMuted] = useState<boolean>(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceCaptureStatus>('idle');
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [aiAudioLevel, setAiAudioLevel] = useState<number>(0);
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [aiReply, setAiReply] = useState<string>('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [quotaLimit, setQuotaLimit] = useState<QuotaLimitInfo | null>(null);
  const [launchedApp, setLaunchedApp] = useState<LaunchedAppInfo | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAppAction | null>(
    null
  );
  const [micPermission, setMicPermission] = useState<
    'granted' | 'denied' | 'prompt'
  >('prompt');

  const [settings, setSettings] = useState<AssistantSettings>(loadInitialSettings);

  const [historyEntries, setHistoryEntries] =
    useState<ConversationEntry[]>(loadInitialHistory);

  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pinnedFiles, setPinnedFiles] = useState<DriveFilePin[]>([]);
  const [driveSearchQuery, setDriveSearchQuery] = useState<string>('');
  const [gmailSearchQuery, setGmailSearchQuery] = useState<string>('');
  const [myAiSection, setMyAiSection] = useState<MyAiSection>('memory');
  const [memories, setMemories] = useState<SmartMemoryItem[]>([]);
  const [selectedMemoryId, setSelectedMemoryId] = useState<string | null>(null);
  const [fatalFirestoreError, setFatalFirestoreError] = useState<Error | null>(null);
  const [batteryState, setBatteryState] = useState<BatteryLiveState>({
    supported: false,
    levelPercent: null,
    charging: null,
    chargingTimeSeconds: null,
    dischargingTimeSeconds: null,
    drainRatePercentPerHour: null,
    hasNativeUsageBridge: false,
    lastUpdatedMs: Date.now(),
  });
  const [selectedBatteryApps, setSelectedBatteryApps] = useState<string[]>(
    loadSelectedBatteryAppPackages
  );
  const [lowBatteryBanner, setLowBatteryBanner] = useState<{
    levelPercent: number;
    message: string;
  } | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [dueReminderAlert, setDueReminderAlert] =
    useState<SmartMemoryItem | null>(null);
  const [musicFavorites, setMusicFavorites] = useState<MusicTrack[]>(
    loadLocalMusicFavorites
  );
  const [musicPlaylists, setMusicPlaylists] = useState<MusicPlaylist[]>(
    loadLocalMusicPlaylists
  );
  const [musicSearchQuery, setMusicSearchQuery] = useState<string>('');
  const [musicSnap, setMusicSnap] = useState<MusicPlayerSnapshot>(() =>
    musicEngine.getSnapshot()
  );
  const [screenShareSnap, setScreenShareSnap] = useState<ScreenShareSnapshot>(() =>
    screenShareEngine.getSnapshot()
  );

  const isLiveBaatchitActive =
    livePhase === 'connecting' ||
    livePhase === 'reconnecting' ||
    livePhase === 'listening' ||
    livePhase === 'speaking';
  const sessionActiveRef = useRef<boolean>(false);
  const isLiveBaatchitActiveRef = useRef<boolean>(isLiveBaatchitActive);
  isLiveBaatchitActiveRef.current = isLiveBaatchitActive;
  const liveClientRef = useRef<LiveVoiceSessionClient | null>(null);
  const liveTurnBufferRef = useRef<{ user: string; ai: string; completed: boolean }>({
    user: '',
    ai: '',
    completed: false,
  });
  const liveQuotaLimitRef = useRef<QuotaLimitInfo | null>(liveQuotaLimit);
  liveQuotaLimitRef.current = liveQuotaLimit;
  const liveRecentContextRef = useRef<string>('');
  const isHandlingCommandRef = useRef<boolean>(false);
  const interruptedSpeechRef = useRef<boolean>(false);
  const lowBatteryAlertSentCycleRef = useRef<boolean>(false);
  const triggeredBatteryVoiceThresholdsRef = useRef<number[]>(
    loadTriggeredBatteryVoiceThresholds()
  );
  const pendingBatteryVoiceSpeechRef = useRef<{
    threshold: BatteryVoiceThreshold;
    message: string;
  } | null>(null);
  const isSpeakingBatteryAlertRef = useRef<boolean>(false);
  const batteryStateRef = useRef<BatteryLiveState>(batteryState);
  batteryStateRef.current = batteryState;
  const cloudUserRef = useRef<CloudUser | null>(null);
  cloudUserRef.current = cloudUser;
  const memoriesRef = useRef<SmartMemoryItem[]>(memories);
  memoriesRef.current = memories;
  const historyEntriesRef = useRef<ConversationEntry[]>(historyEntries);
  historyEntriesRef.current = historyEntries;
  const selectedMemoryIdRef = useRef<string | null>(selectedMemoryId);
  selectedMemoryIdRef.current = selectedMemoryId;
  const applyingCloudSettingsRef = useRef<boolean>(false);
  const pendingActionRef = useRef<PendingAppAction | null>(null);
  pendingActionRef.current = pendingAction;
  // Keep only active-session turns in short-term context (never pre-load unsaved past sessions)
  const recentTurnsRef = useRef<
    Array<{ role: 'user' | 'assistant'; text: string }>
  >([]);
  const settingsRef = useRef<AssistantSettings>(settings);
  settingsRef.current = settings;
  const musicFavoritesRef = useRef<MusicTrack[]>(musicFavorites);
  musicFavoritesRef.current = musicFavorites;
  const musicPlaylistsRef = useRef<MusicPlaylist[]>(musicPlaylists);
  musicPlaylistsRef.current = musicPlaylists;

  const dispatchBatteryBackgroundNotification = useCallback(
    async (threshold: BatteryVoiceThreshold, message: string) => {
      if (
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        Notification.permission !== 'granted'
      ) {
        return;
      }
      const title = `Bhavesh AI · Low Battery (${threshold}%)`;
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg?.showNotification) {
            await reg.showNotification(title, {
              body: message,
              icon: '/pwa-192x192.png',
              tag: `bhavesh-battery-voice-${threshold}`,
            });
            return;
          }
        }
        new Notification(title, { body: message, icon: '/pwa-192x192.png' });
      } catch {
        // In-app banner & voice remain active
      }
    },
    []
  );

  const speakBatteryVoiceAlert = useCallback(
    async (threshold: BatteryVoiceThreshold, message: string) => {
      if (isSpeakingBatteryAlertRef.current) return;
      isSpeakingBatteryAlertRef.current = true;
      try {
        if (tryNativeBatteryVoiceAlert(message, threshold)) {
          pendingBatteryVoiceSpeechRef.current = null;
          return;
        }

        if (isLiveBaatchitActiveRef.current) {
          return;
        }

        const wasMicSessionActive = sessionActiveRef.current;
        if (wasMicSessionActive) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          setAiReply(message);
          const pendingSaver: PendingAppAction = {
            actionType: 'toggle_battery_saver',
            enableBatterySaver: true,
            appName: 'smart_battery_saver',
            displayName: 'Smart Battery Saver',
            summary: 'Turn on Smart Battery Saver to save battery?',
            language: 'en',
          };
          setPendingAction(pendingSaver);
          pendingActionRef.current = pendingSaver;
        }

        const played = await voiceService.speakReply(
          message,
          'en',
          settingsRef.current.speakingSpeed,
          settingsRef.current.voiceName
        );

        if (played) {
          pendingBatteryVoiceSpeechRef.current = null;
        } else {
          pendingBatteryVoiceSpeechRef.current = { threshold, message };
        }

        if (wasMicSessionActive && !interruptedSpeechRef.current && sessionActiveRef.current) {
          setLiveTranscript('');
          setVoiceStatus('listening');
          voiceService.resumeRecognitionAfterAiSpeech();
        }
      } finally {
        isSpeakingBatteryAlertRef.current = false;
      }
    },
    []
  );

  const processBatteryVoiceThreshold = useCallback(
    (nextBattery: BatteryLiveState) => {
      const currentSettings = settingsRef.current;
      const { thresholdToSpeak, nextTriggered } = evaluateBatteryVoiceAlertThreshold(
        nextBattery,
        triggeredBatteryVoiceThresholdsRef.current
      );

      if (nextBattery.charging === true) {
        pendingBatteryVoiceSpeechRef.current = null;
        if (triggeredBatteryVoiceThresholdsRef.current.length > 0) {
          triggeredBatteryVoiceThresholdsRef.current = [];
          saveTriggeredBatteryVoiceThresholds([]);
        }
        return;
      }

      if (!currentSettings.batteryVoiceAlertsEnabled) {
        return;
      }

      if (thresholdToSpeak === null) {
        if (nextTriggered.length !== triggeredBatteryVoiceThresholdsRef.current.length) {
          triggeredBatteryVoiceThresholdsRef.current = nextTriggered;
          saveTriggeredBatteryVoiceThresholds(nextTriggered);
        }
        return;
      }

      // Persist triggered threshold first so the exact same level never repeats continuously
      triggeredBatteryVoiceThresholdsRef.current = nextTriggered;
      saveTriggeredBatteryVoiceThresholds(nextTriggered);

      const message = buildBatteryVoiceAlertMessage(thresholdToSpeak);
      setLowBatteryBanner({
        levelPercent: thresholdToSpeak,
        message,
      });

      void dispatchBatteryBackgroundNotification(thresholdToSpeak, message);
      void speakBatteryVoiceAlert(thresholdToSpeak, message);
    },
    [dispatchBatteryBackgroundNotification, speakBatteryVoiceAlert]
  );

  useEffect(() => {
    void voiceService.checkPermissionState().then(setMicPermission);
    void loadLocalMemories().then((localItems) => {
      if (localItems.length > 0) {
        setMemories(localItems);
      }
    });
    void loadLocalConversations().then((idbHistory) => {
      if (idbHistory.length > 0) {
        setHistoryEntries((prev) => (prev.length > 0 ? prev : idbHistory));
      }
    });

    const unlockAndFlushBatterySpeech = () => {
      voiceService.unlockAudioOutput();
      const deferred = pendingBatteryVoiceSpeechRef.current;
      if (
        deferred &&
        settingsRef.current.batteryVoiceAlertsEnabled &&
        batteryStateRef.current.charging !== true
      ) {
        pendingBatteryVoiceSpeechRef.current = null;
        void speakBatteryVoiceAlert(deferred.threshold, deferred.message);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const deferred = pendingBatteryVoiceSpeechRef.current;
        if (
          deferred &&
          settingsRef.current.batteryVoiceAlertsEnabled &&
          batteryStateRef.current.charging !== true
        ) {
          pendingBatteryVoiceSpeechRef.current = null;
          void speakBatteryVoiceAlert(deferred.threshold, deferred.message);
        } else {
          processBatteryVoiceThreshold(batteryStateRef.current);
        }
      }
    };

    window.addEventListener('pointerdown', unlockAndFlushBatterySpeech, { passive: true });
    window.addEventListener('keydown', unlockAndFlushBatterySpeech, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const unsubBattery = subscribeBatteryStatus((nextBattery) => {
      setBatteryState(nextBattery);
      processBatteryVoiceThreshold(nextBattery);

      const currentSettings = settingsRef.current;
      if (
        nextBattery.supported &&
        nextBattery.levelPercent !== null &&
        nextBattery.charging === false &&
        currentSettings.lowBatteryAlertsEnabled &&
        nextBattery.levelPercent <= currentSettings.lowBatteryThreshold
      ) {
        if (!lowBatteryAlertSentCycleRef.current) {
          lowBatteryAlertSentCycleRef.current = true;
          const voiceMatch =
            currentSettings.batteryVoiceAlertsEnabled &&
            (nextBattery.levelPercent <= 20
              ? buildBatteryVoiceAlertMessage(
                  nextBattery.levelPercent <= 10
                    ? 10
                    : nextBattery.levelPercent <= 15
                      ? 15
                      : 20
                )
              : null);
          setLowBatteryBanner((prev) =>
            prev || {
              levelPercent: nextBattery.levelPercent!,
              message:
                voiceMatch ||
                `Low battery (${nextBattery.levelPercent}%). Open Smart Battery Assistant to save power.`,
            }
          );
        }
      } else if (
        nextBattery.charging === true ||
        (nextBattery.levelPercent !== null &&
          nextBattery.levelPercent > currentSettings.lowBatteryThreshold + 3)
      ) {
        lowBatteryAlertSentCycleRef.current = false;
        setLowBatteryBanner(null);
      }
    });

    return () => {
      window.removeEventListener('pointerdown', unlockAndFlushBatterySpeech);
      window.removeEventListener('keydown', unlockAndFlushBatterySpeech);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubBattery();
    };
  }, [processBatteryVoiceThreshold, speakBatteryVoiceAlert]);

  useEffect(() => {
    if (settings.batteryVoiceAlertsEnabled) {
      processBatteryVoiceThreshold(batteryStateRef.current);
    } else {
      pendingBatteryVoiceSpeechRef.current = null;
    }
  }, [settings.batteryVoiceAlertsEnabled, processBatteryVoiceThreshold]);

  useEffect(() => {
    const unsubscribe = initAuth((user) => {
      setCloudUser(user);
      if (!user) {
        setDriveToken(null);
        setPinnedFiles([]);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!cloudUser) return;
    const unsubSettings = subscribeCloudSettings(
      cloudUser.uid,
      (remoteSettings) => {
        applyingCloudSettingsRef.current = true;
        setSettings(remoteSettings);
        window.setTimeout(() => {
          applyingCloudSettingsRef.current = false;
        }, 0);
      },
      (err) => setFatalFirestoreError(err)
    );

    const unsubHistory = subscribeCloudConversations(
      cloudUser.uid,
      (remoteEntries) => {
        if (remoteEntries.length > 0) {
          setHistoryEntries(remoteEntries);
        }
      },
      (err) => setFatalFirestoreError(err)
    );

    const unsubPins = subscribeCloudDrivePins(
      cloudUser.uid,
      setPinnedFiles,
      (err) => setFatalFirestoreError(err)
    );

    const pushedLocalIds = new Set<string>();
    const unsubMemories = subscribeCloudMemories(
      cloudUser.uid,
      (remoteMemories) => {
        const remoteIds = new Set(remoteMemories.map((m) => m.id));
        const localOnly = memoriesRef.current.filter(
          (m) => !remoteIds.has(m.id) && !pushedLocalIds.has(m.id)
        );
        for (const unsynced of localOnly) {
          pushedLocalIds.add(unsynced.id);
          void saveCloudMemory(cloudUser.uid, unsynced).catch((err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          });
        }
        const merged = [...remoteMemories, ...localOnly].sort(
          (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)
        );
        setMemories(merged);
        void replaceLocalMemories(merged);
      },
      (err) => setFatalFirestoreError(err)
    );

    const unsubMusicFavs = subscribeCloudMusicFavorites(
      cloudUser.uid,
      (remoteFavs) => {
        setMusicFavorites(remoteFavs);
        saveLocalMusicFavorites(remoteFavs);
      },
      (err) => setFatalFirestoreError(err)
    );

    void fetchCloudMusicPlaylists(cloudUser.uid)
      .then((remotePlaylists) => {
        if (remotePlaylists.length > 0) {
          setMusicPlaylists(remotePlaylists);
          saveLocalMusicPlaylists(remotePlaylists);
        }
      })
      .catch((err) => {
        if (err instanceof Error) setFatalFirestoreError(err);
      });

    return () => {
      unsubSettings();
      unsubHistory();
      unsubPins();
      unsubMemories();
      unsubMusicFavs();
    };
  }, [cloudUser]);

  useEffect(() => {
    const unsubMusic = musicEngine.subscribe(setMusicSnap);
    const unsubScreen = screenShareEngine.subscribe(setScreenShareSnap);
    return () => {
      unsubMusic();
      unsubScreen();
    };
  }, []);

  useEffect(() => {
    musicEngine.setVolume(settings.musicVolume);
    musicEngine.setEqBands(settings.musicEqBands, settings.musicEqPreset);
    musicEngine.setBackgroundPlayback(settings.musicBackgroundPlayback);
  }, [
    settings.musicVolume,
    settings.musicEqBands,
    settings.musicEqPreset,
    settings.musicBackgroundPlayback,
  ]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(settings)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    const trimmed = historyEntries.slice(0, 40);
    try {
      window.localStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify(trimmed)
      );
    } catch {
      // Ignore storage quota errors
    }
    void replaceLocalConversations(trimmed);
  }, [historyEntries]);

  useEffect(() => {
    if (!quotaLimit) return;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((quotaLimit.retryAt - Date.now()) / 1000);
      if (remaining <= 0) {
        setQuotaLimit(null);
        setVoiceError((prev) => (prev === quotaLimit.message ? null : prev));
      } else {
        setQuotaLimit((prev) =>
          prev && prev.retryAfterSeconds !== remaining
            ? { ...prev, retryAfterSeconds: remaining }
            : prev
        );
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [quotaLimit]);

  const stopVoiceSession = useCallback((markDisconnected = false) => {
    sessionActiveRef.current = false;
    isHandlingCommandRef.current = false;
    voiceService.stopAll();
    setVoiceStatus(markDisconnected ? 'disconnected' : 'idle');
    setAudioLevel(0);
    setAiAudioLevel(0);
    setLiveTranscript('');
    setAiReply('');
    setVoiceError(null);
    setPendingAction(null);
  }, []);

  const handleAddMemory = useCallback(
    async (input: {
      content: string;
      category: MemoryCategory;
      reminderAt?: string;
      reminderDueAtMs?: number;
      memoryKind?: 'note' | 'conversation';
      source?: 'voice' | 'manual';
    }): Promise<{ ok: boolean; error?: string; item?: SmartMemoryItem }> => {
      const clean = input.content.trim();
      if (!clean) {
        return { ok: false, error: 'Memory content cannot be empty.' };
      }
      const guard = containsSensitiveCredential(clean);
      if (guard.blocked) {
        return {
          ok: false,
          error:
            guard.reason ||
            'Passwords, API keys, and sensitive credentials cannot be saved.',
        };
      }
      const now = Date.now();
      const item: SmartMemoryItem = {
        id: createMemoryId(),
        content: clean.slice(0, 1000),
        category: input.category,
        reminderAt: input.reminderAt?.trim()
          ? input.reminderAt.trim().slice(0, 60)
          : undefined,
        reminderDueAtMs:
          typeof input.reminderDueAtMs === 'number' &&
          Number.isFinite(input.reminderDueAtMs)
            ? Math.round(input.reminderDueAtMs)
            : undefined,
        reminderNotified:
          typeof input.reminderDueAtMs === 'number' ? false : undefined,
        memoryKind: input.memoryKind || 'note',
        source: input.source || 'manual',
        createdAtMs: now,
        updatedAtMs: now,
      };
      const nextMemories = [item, ...memoriesRef.current];
      memoriesRef.current = nextMemories;
      setMemories(nextMemories);
      await putLocalMemory(item);
      if (cloudUserRef.current) {
        void saveCloudMemory(cloudUserRef.current.uid, item).catch((err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        });
      }
      return { ok: true, item };
    },
    []
  );

  const handleUpdateMemory = useCallback(
    async (
      id: string,
      updates: {
        content: string;
        category: MemoryCategory;
        reminderAt?: string;
        reminderDueAtMs?: number | null;
        reminderNotified?: boolean;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      const clean = updates.content.trim();
      if (!clean) {
        return { ok: false, error: 'Memory content cannot be empty.' };
      }
      const guard = containsSensitiveCredential(clean);
      if (guard.blocked) {
        return {
          ok: false,
          error:
            guard.reason ||
            'Passwords, API keys, and sensitive credentials cannot be saved.',
        };
      }
      const now = Date.now();
      const cleanReminder = updates.reminderAt?.trim()
        ? updates.reminderAt.trim().slice(0, 60)
        : undefined;
      const nextDueMs =
        updates.reminderDueAtMs === null
          ? undefined
          : typeof updates.reminderDueAtMs === 'number' &&
              Number.isFinite(updates.reminderDueAtMs)
            ? Math.round(updates.reminderDueAtMs)
            : undefined;
      const nextNotified =
        typeof updates.reminderNotified === 'boolean'
          ? updates.reminderNotified
          : nextDueMs && nextDueMs > now
            ? false
            : undefined;

      let updatedItem: SmartMemoryItem | null = null;
      const nextMemories = memoriesRef.current.map((m) => {
        if (m.id !== id) return m;
        updatedItem = {
          ...m,
          content: clean.slice(0, 1000),
          category: updates.category,
          reminderAt: cleanReminder,
          reminderDueAtMs:
            updates.reminderDueAtMs !== undefined ? nextDueMs : m.reminderDueAtMs,
          reminderNotified:
            nextNotified !== undefined ? nextNotified : m.reminderNotified,
          updatedAtMs: now,
        };
        return updatedItem;
      });
      memoriesRef.current = nextMemories;
      setMemories(nextMemories);
      if (updatedItem) {
        await putLocalMemory(updatedItem);
      }
      if (cloudUserRef.current) {
        void updateCloudMemory(cloudUserRef.current.uid, id, {
          content: clean,
          category: updates.category,
          reminderAt: cleanReminder || '',
          ...(updates.reminderDueAtMs !== undefined
            ? { reminderDueAtMs: nextDueMs ?? null }
            : {}),
          ...(typeof nextNotified === 'boolean'
            ? { reminderNotified: nextNotified }
            : {}),
        }).catch((err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        });
      }
      return { ok: true };
    },
    []
  );

  const handleDeleteMemory = useCallback(async (id: string) => {
    const nextMemories = memoriesRef.current.filter((m) => m.id !== id);
    memoriesRef.current = nextMemories;
    setMemories(nextMemories);
    setSelectedMemoryId((curr) => (curr === id ? null : curr));
    setDueReminderAlert((curr) => (curr?.id === id ? null : curr));
    await deleteLocalMemory(id);
    if (cloudUserRef.current) {
      void deleteCloudMemory(cloudUserRef.current.uid, id).catch((err) => {
        if (err instanceof Error) setFatalFirestoreError(err);
      });
    }
  }, []);

  const handleClearAllMemories = useCallback(async () => {
    memoriesRef.current = [];
    setMemories([]);
    setSelectedMemoryId(null);
    setDueReminderAlert(null);
    await clearLocalMemories();
    if (cloudUserRef.current) {
      void clearAllCloudMemories(cloudUserRef.current.uid).catch((err) => {
        if (err instanceof Error) setFatalFirestoreError(err);
      });
    }
  }, []);

  const handleSaveConversationToMemory = useCallback(
    async (
      entry: ConversationEntry,
      category: MemoryCategory = 'notes',
      source: 'voice' | 'manual' = 'manual'
    ): Promise<{ ok: boolean; error?: string }> => {
      const combined = `User: ${entry.userText.trim().slice(0, 380)} | Bhavesh AI: ${entry.replyText
        .trim()
        .slice(0, 520)}`;
      const res = await handleAddMemory({
        content: combined,
        category,
        memoryKind: 'conversation',
        source,
      });
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      setHistoryEntries((prev) =>
        prev.map((h) => (h.id === entry.id ? { ...h, savedToMemory: true } : h))
      );
      if (cloudUserRef.current) {
        void markCloudConversationSaved(cloudUserRef.current.uid, entry.id, true).catch(
          () => {
            // Non-fatal if entry was local-only
          }
        );
      }
      return { ok: true };
    },
    [handleAddMemory]
  );

  const handleRequestNotificationPermission = useCallback(async (): Promise<
    NotificationPermission | 'unsupported'
  > => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return 'unsupported';
    }
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      return perm;
    } catch {
      return Notification.permission;
    }
  }, []);

  const handleRequestReminderNotifications = useCallback(async (): Promise<
    NotificationPermission | 'unsupported'
  > => {
    const perm = await handleRequestNotificationPermission();
    if (perm === 'unsupported') return 'unsupported';
    setSettings((prev) => {
      const updated: AssistantSettings = {
        ...prev,
        reminderNotificationsEnabled: perm === 'granted',
      };
      if (cloudUserRef.current && !applyingCloudSettingsRef.current) {
        void saveCloudSettings(cloudUserRef.current.uid, updated).catch((err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        });
      }
      return updated;
    });
    return perm;
  }, [handleRequestNotificationPermission]);

  const dispatchReminderNotification = useCallback(
    async (reminder: SmartMemoryItem) => {
      setDueReminderAlert(reminder);
      if (
        !settingsRef.current.reminderNotificationsEnabled ||
        typeof window === 'undefined' ||
        !('Notification' in window) ||
        Notification.permission !== 'granted'
      ) {
        return;
      }
      const title = 'Bhavesh AI Reminder';
      const body = reminder.reminderAt
        ? `${reminder.content} (${reminder.reminderAt})`
        : reminder.content;
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg?.showNotification) {
            await reg.showNotification(title, {
              body,
              icon: '/pwa-192x192.png',
              tag: `bhavesh-reminder-${reminder.id}`,
            });
            return;
          }
        }
        new Notification(title, { body, icon: '/pwa-192x192.png' });
      } catch {
        // In-app banner remains visible as fallback
      }
    },
    []
  );

  // Check for due date/time reminders every 15 seconds while app is open
  useEffect(() => {
    const checkDueReminders = () => {
      const now = Date.now();
      const dueItems = memoriesRef.current.filter(
        (m) =>
          typeof m.reminderDueAtMs === 'number' &&
          m.reminderDueAtMs <= now &&
          !m.reminderNotified
      );
      if (dueItems.length === 0) return;

      for (const item of dueItems) {
        void handleUpdateMemory(item.id, {
          content: item.content,
          category: item.category,
          reminderAt: item.reminderAt,
          reminderDueAtMs: item.reminderDueAtMs,
          reminderNotified: true,
        });
        void dispatchReminderNotification(item);
      }
    };

    checkDueReminders();
    const timer = window.setInterval(checkDueReminders, 15_000);
    return () => window.clearInterval(timer);
  }, [dispatchReminderNotification, handleUpdateMemory, memories.length]);

  const executeConfirmedAction = useCallback(
    async (action: PendingAppAction) => {
      setPendingAction(null);
      pendingActionRef.current = null;

      if (action.actionType === 'save_memory' && action.memoryPayload) {
        const saved = await handleAddMemory({
          content: action.memoryPayload.content,
          category: action.memoryPayload.category,
          reminderAt: action.memoryPayload.reminderAt,
          reminderDueAtMs: action.memoryPayload.reminderDueAtMs,
          memoryKind: action.memoryPayload.memoryKind || 'note',
          source: 'voice',
        });
        const catLabel = MEMORY_CATEGORY_LABELS[action.memoryPayload.category];
        const savedSpeech = saved.ok
          ? action.language === 'hi'
            ? `ठीक है, मैंने इसे ${catLabel} में सेव कर लिया है।`
            : `Confirmed and saved to ${catLabel}: "${action.memoryPayload.content}".`
          : saved.error || 'Could not save memory.';
        const savedEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: `Confirmed: Save to ${catLabel}`,
          replyText: savedSpeech,
          language: action.language,
          actionLabel: saved.ok ? `Saved ${catLabel}` : 'Save Blocked',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setAiReply(savedSpeech);
        setHistoryEntries((prev) => [savedEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(cloudUserRef.current.uid, savedEntry).catch(
            (err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            }
          );
        }
        if (sessionActiveRef.current) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            savedSpeech,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (interruptedSpeechRef.current) return;
          if (sessionActiveRef.current) {
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
        }
        return;
      }

      if (action.actionType === 'save_conversation' && action.memoryPayload) {
        const targetEntry = historyEntriesRef.current.find(
          (h) => h.id === action.memoryPayload?.conversationId
        );
        const res = targetEntry
          ? await handleSaveConversationToMemory(
              targetEntry,
              action.memoryPayload.category,
              'voice'
            )
          : await handleAddMemory({
              content: action.memoryPayload.content,
              category: action.memoryPayload.category,
              memoryKind: 'conversation',
              source: 'voice',
            });
        const chatSavedSpeech = res.ok
          ? action.language === 'hi'
            ? 'ठीक है, आपकी यह बातचीत स्मार्ट मेमोरी में सेव कर ली गई है।'
            : 'Saved that conversation to Smart Memory.'
          : res.error || 'Could not save conversation.';
        setAiReply(chatSavedSpeech);
        if (sessionActiveRef.current) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            chatSavedSpeech,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (interruptedSpeechRef.current) return;
          if (sessionActiveRef.current) {
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
        }
        return;
      }

      if (action.actionType === 'delete_memory' && action.memoryPayload?.id) {
        await handleDeleteMemory(action.memoryPayload.id);
        const delSpeech =
          action.language === 'hi'
            ? `मेमोरी हटा दी गई है: "${action.memoryPayload.content}"।`
            : `Deleted saved memory: "${action.memoryPayload.content}".`;
        const delEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: 'Confirmed: Delete memory',
          replyText: delSpeech,
          language: action.language,
          actionLabel: 'Deleted Memory',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setAiReply(delSpeech);
        setHistoryEntries((prev) => [delEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(cloudUserRef.current.uid, delEntry).catch(
            (err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            }
          );
        }
        if (sessionActiveRef.current) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            delSpeech,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (interruptedSpeechRef.current) return;
          if (sessionActiveRef.current) {
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
        }
        return;
      }

      if (action.actionType === 'delete_all_memories') {
        await handleClearAllMemories();
        const clearedSpeech =
          action.language === 'hi'
            ? 'सभी सेव की गई मेमोरी डिलीट कर दी गई हैं।'
            : 'All saved memories have been deleted.';
        const clearedEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: 'Confirmed: Delete all memories',
          replyText: clearedSpeech,
          language: action.language,
          actionLabel: 'Cleared Memories',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setAiReply(clearedSpeech);
        setHistoryEntries((prev) => [clearedEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(
            cloudUserRef.current.uid,
            clearedEntry
          ).catch((err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          });
        }
        if (sessionActiveRef.current) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            clearedSpeech,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (interruptedSpeechRef.current) return;
          if (sessionActiveRef.current) {
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
        }
        return;
      }

      if (action.actionType === 'toggle_battery_saver') {
        const enable = Boolean(action.enableBatterySaver);
        if (enable) {
          await releaseActiveWakeLock();
        }
        setSettings((prev) => {
          const updated: AssistantSettings = {
            ...prev,
            smartBatterySaverEnabled: enable,
            ambientMotion: !enable,
            glowIntensity: enable ? 'standard' : 'high',
          };
          if (cloudUserRef.current && !applyingCloudSettingsRef.current) {
            void saveCloudSettings(cloudUserRef.current.uid, updated).catch((err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            });
          }
          return updated;
        });

        const saverSpeech = enable
          ? action.language === 'hi'
            ? 'स्मार्ट बैटरी सेवर चालू कर दिया गया है।'
            : 'Smart Battery Saver is now enabled.'
          : action.language === 'hi'
            ? 'स्मार्ट बैटरी सेवर बंद कर दिया गया है।'
            : 'Smart Battery Saver is now disabled.';
        const saverEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: enable
            ? 'Confirmed: Enable Smart Battery Saver'
            : 'Confirmed: Disable Smart Battery Saver',
          replyText: saverSpeech,
          language: action.language,
          actionLabel: enable ? 'Battery Saver On' : 'Battery Saver Off',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setAiReply(saverSpeech);
        setHistoryEntries((prev) => [saverEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(cloudUserRef.current.uid, saverEntry).catch(
            (err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            }
          );
        }
        if (sessionActiveRef.current) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            saverSpeech,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (interruptedSpeechRef.current) return;
          if (sessionActiveRef.current) {
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
        }
        return;
      }

      if (
        action.actionType === 'make_call' ||
        action.actionType === 'end_call' ||
        action.actionType === 'answer_call' ||
        action.actionType === 'send_sms' ||
        action.actionType === 'read_messages' ||
        action.actionType === 'toggle_flashlight' ||
        action.actionType === 'open_phone_setting' ||
        action.actionType === 'understand_screen' ||
        action.actionType === 'read_screen_aloud' ||
        action.actionType === 'click_element' ||
        action.actionType === 'input_text' ||
        action.actionType === 'global_nav' ||
        action.actionType === 'start_screen_share'
      ) {
        const p = action.phonePayload || {};
        let phoneReply = '';
        let phoneLabel = action.displayName;

        if (action.actionType === 'make_call') {
          const res = executePhoneCall(p.targetNumber);
          phoneReply = res.message;
          phoneLabel = 'Phone Call';
        } else if (action.actionType === 'answer_call') {
          const res = executeCallAction('answer');
          phoneReply = res.message;
          phoneLabel = 'Answer Call';
        } else if (action.actionType === 'end_call') {
          const res = executeCallAction('end');
          phoneReply = res.message;
          phoneLabel = 'End Call';
        } else if (action.actionType === 'send_sms') {
          const res = executeSendSms(p.targetNumber || '', p.messageBody || '');
          phoneReply = res.message;
          phoneLabel = 'Send SMS';
        } else if (action.actionType === 'read_messages') {
          const res = readNativeDeviceMessages();
          phoneReply =
            res.ok && res.messages.length > 0
              ? res.messages
                  .slice(0, 3)
                  .map((m) => `${m.sender}: ${m.text}`)
                  .join('. ')
              : res.message;
          phoneLabel = 'Messages';
        } else if (action.actionType === 'toggle_flashlight') {
          const res = await toggleDeviceFlashlight(Boolean(p.enableState));
          phoneReply = res.message;
          phoneLabel = res.isOn ? 'Torch ON' : 'Torch OFF';
        } else if (action.actionType === 'open_phone_setting') {
          const target = p.settingTarget || 'general';
          if (target === 'wifi') {
            phoneReply = executeNativeWifiToggle(p.enableState ?? true).message;
          } else if (target === 'bluetooth') {
            phoneReply = executeNativeBluetoothToggle(p.enableState ?? true).message;
          } else {
            phoneReply = openPhoneSettingTarget(target).message;
          }
          phoneLabel = `${target.toUpperCase()} Settings`;
        } else if (action.actionType === 'start_screen_share') {
          const res = await screenShareEngine.startSharing();
          if (res.ok) {
            setSettings((prev) => ({
              ...prev,
              phoneScreenAccessAuthorized: true,
            }));
          }
          phoneReply = res.message;
          phoneLabel = res.ok ? 'Screen Sharing Active' : 'Screen Share';
        } else if (action.actionType === 'read_screen_aloud') {
          setSettings((prev) => ({
            ...prev,
            phoneScreenAccessAuthorized: true,
          }));
          if (screenShareEngine.getSnapshot().isSharing) {
            const res = await screenShareEngine.analyzeSharedScreen({
              mode: 'read_aloud',
              language: p.readLanguage || action.language,
            });
            phoneReply = res.summary;
          } else {
            const res = await readScreenTextAloud(p.readLanguage || action.language);
            phoneReply = res.text;
          }
          phoneLabel = 'Read Screen';
        } else if (action.actionType === 'understand_screen') {
          setSettings((prev) => ({
            ...prev,
            phoneScreenAccessAuthorized: true,
          }));
          if (screenShareEngine.getSnapshot().isSharing) {
            const res = await screenShareEngine.analyzeSharedScreen({
              mode: p.screenQuestion ? 'qa' : 'summarize',
              question: p.screenQuestion,
              language: p.readLanguage || action.language,
            });
            phoneReply = res.summary;
          } else {
            const res = await understandAuthorizedScreenContent(
              p.readLanguage || action.language,
              p.screenQuestion
            );
            phoneReply = res.summary;
          }
          phoneLabel = 'Screen Understanding';
        } else if (action.actionType === 'click_element') {
          const res = performPermittedButtonAction(p.targetLabel || '');
          phoneReply = res.message;
          phoneLabel = 'Accessibility Click';
        } else if (action.actionType === 'input_text') {
          const res = assistAccessibleTextInput(p.inputText || '', p.targetLabel);
          phoneReply = res.message;
          phoneLabel = 'Accessibility Type';
        } else if (action.actionType === 'global_nav') {
          const res = performSystemNavigationAction(p.globalAction || 'back');
          phoneReply = res.message;
          phoneLabel = 'Android Navigation';
        }

        const phoneEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: `Confirmed: ${action.displayName}`,
          replyText: phoneReply,
          language: action.language,
          actionLabel: phoneLabel,
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setAiReply(phoneReply);
        setHistoryEntries((prev) => [phoneEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(cloudUserRef.current.uid, phoneEntry).catch(
            (err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            }
          );
        }

        if (sessionActiveRef.current) {
          interruptedSpeechRef.current = false;
          voiceService.pauseRecognitionForAiSpeech();
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            phoneReply,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (interruptedSpeechRef.current) return;
          if (sessionActiveRef.current) {
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
        } else if (!isLiveBaatchitActiveRef.current && phoneReply) {
          void voiceService.speakReply(
            phoneReply,
            action.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
        }
        return;
      }

      const launched = launchAppByVoice(action.appName, action.searchQuery);
      if (launched) {
        setLaunchedApp(launched);
      }

      const confirmSpeech =
        action.language === 'hi'
          ? `${action.displayName} खोल रही हूँ।`
          : `Opening ${action.displayName}.`;

      const confirmEntry: ConversationEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userText: `Confirmed: ${action.displayName}`,
        replyText: confirmSpeech,
        language: action.language,
        actionLabel: `Opened ${action.displayName}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setAiReply(confirmSpeech);
      setHistoryEntries((prev) => [confirmEntry, ...prev.slice(0, 39)]);
      if (cloudUserRef.current) {
        void saveCloudConversationEntry(cloudUserRef.current.uid, confirmEntry).catch(
          (err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          }
        );
      }

      if (sessionActiveRef.current) {
        interruptedSpeechRef.current = false;
        voiceService.pauseRecognitionForAiSpeech();
        setVoiceStatus('speaking');
        await voiceService.speakReply(
          confirmSpeech,
          action.language,
          settingsRef.current.speakingSpeed,
          settingsRef.current.voiceName
        );
        if (interruptedSpeechRef.current) return;
        if (sessionActiveRef.current) {
          setLiveTranscript('');
          setVoiceStatus('listening');
          voiceService.resumeRecognitionAfterAiSpeech();
        }
      }
    },
    [
      handleAddMemory,
      handleClearAllMemories,
      handleDeleteMemory,
      handleSaveConversationToMemory,
    ]
  );

  const cancelPendingAction = useCallback(async () => {
    const pending = pendingActionRef.current;
    setPendingAction(null);
    pendingActionRef.current = null;
    if (!pending) return;

    const cancelSpeech =
      pending.language === 'hi'
        ? 'कार्रवाई रद्द कर दी गई है।'
        : 'Action cancelled.';

    setAiReply(cancelSpeech);
    if (sessionActiveRef.current) {
      interruptedSpeechRef.current = false;
      voiceService.pauseRecognitionForAiSpeech();
      setVoiceStatus('speaking');
      await voiceService.speakReply(
        cancelSpeech,
        pending.language,
        settingsRef.current.speakingSpeed,
        settingsRef.current.voiceName
      );
      if (interruptedSpeechRef.current) return;
      if (sessionActiveRef.current) {
        setLiveTranscript('');
        setVoiceStatus('listening');
        voiceService.resumeRecognitionAfterAiSpeech();
      }
    }
  }, []);

  const handleFinalUtterance = useCallback(
    async (transcript: string) => {
      if (!sessionActiveRef.current || isHandlingCommandRef.current) return;
      const cleanTranscript = transcript.trim();
      if (!cleanTranscript) return;

      isHandlingCommandRef.current = true;
      voiceService.pauseRecognitionForAiSpeech();
      setLiveTranscript(cleanTranscript);
      setVoiceError(null);
      setLaunchedApp(null);
      setAudioLevel(0);

      // 0. If an important action is awaiting confirmation, check spoken Yes/No first
      if (pendingActionRef.current) {
        const decision = matchConfirmationReply(cleanTranscript);
        if (decision === 'confirm') {
          await executeConfirmedAction(pendingActionRef.current);
          isHandlingCommandRef.current = false;
          return;
        }
        if (decision === 'cancel') {
          await cancelPendingAction();
          isHandlingCommandRef.current = false;
          return;
        }
        // User spoke a fresh unrelated command; clear old pending prompt
        setPendingAction(null);
        pendingActionRef.current = null;
      }

      // 0-live. Direct Hindi/Hinglish/English "Live batchit" trigger (0 Gemini command tokens, no duplicate mic)
      const isLiveBatchitRequest =
        /\b(live\s*(?:batchit|baatchit|baat(?:\s*chit)?|voice|call|chat|conversation)|baatchit\s*live|batchit\s*live)\b/i.test(
          cleanTranscript
        ) ||
        /लाइव\s*(?:बातचीत|बात|कॉल|वॉइस|चैट)/i.test(cleanTranscript);

      if (isLiveBatchitRequest) {
        const isHi =
          /[\u0900-\u097F]|\b(batchit|baatchit|baat|karo|kholo|shuru|chalu)\b/i.test(
            cleanTranscript
          );
        const liveEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: cleanTranscript,
          replyText: isHi
            ? 'लाइव बातचीत शुरू की गई।'
            : 'Started Live Baatchit voice mode.',
          language: isHi ? 'hi' : 'en',
          actionLabel: 'Live Baatchit',
          timestamp: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };
        setHistoryEntries((prev) => [liveEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(cloudUserRef.current.uid, liveEntry).catch(
            (err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            }
          );
        }
        setActivePanel(null);
        void startLiveBaatchitRef.current?.();
        return;
      }

      setVoiceStatus('processing');

      try {
        // 0a. Local Smart Memory voice commands ("Remember this", "Forget this", "Show my memory", "Delete all memories", local recall) — 0 Gemini tokens
        const memoryCommand = parseMemoryVoiceCommand(
          cleanTranscript,
          memoriesRef.current,
          selectedMemoryIdRef.current
        );
        if (memoryCommand) {
          let memReply = '';
          let memActionLabel = 'Smart Memory';

          if (memoryCommand.type === 'remember') {
            if (!memoryCommand.content) {
              memReply =
                memoryCommand.language === 'hi'
                  ? 'ज़रूर, बताइए क्या याद रखना है? बोलिए "याद रखो" और अपनी बात।'
                  : 'Tell me what to save by saying "Remember this" followed by your note.';
            } else {
              const guard = containsSensitiveCredential(memoryCommand.content);
              if (guard.blocked) {
                memReply =
                  memoryCommand.language === 'hi'
                    ? 'सुरक्षा के लिए पासवर्ड, पिन या API की मेमोरी में सेव नहीं किए जाते।'
                    : guard.reason ||
                      'For your privacy, passwords and API keys cannot be stored in memory.';
                memActionLabel = 'Blocked Secret';
              } else {
                const catLabel = MEMORY_CATEGORY_LABELS[memoryCommand.category];
                const remText = memoryCommand.reminderAt
                  ? ` (${memoryCommand.reminderAt})`
                  : '';
                const pendingSave: PendingAppAction = {
                  actionType: 'save_memory',
                  memoryPayload: {
                    content: memoryCommand.content,
                    category: memoryCommand.category,
                    reminderAt: memoryCommand.reminderAt,
                    reminderDueAtMs: memoryCommand.reminderDueAtMs,
                    memoryKind: 'note',
                  },
                  appName: 'smart_memory',
                  displayName: catLabel,
                  summary:
                    memoryCommand.language === 'hi'
                      ? `"${memoryCommand.content}"${remText} को ${catLabel} में सेव करें?`
                      : `Save "${memoryCommand.content}"${remText} to ${catLabel}?`,
                  language: memoryCommand.language,
                };
                setPendingAction(pendingSave);
                pendingActionRef.current = pendingSave;
                memReply =
                  memoryCommand.language === 'hi'
                    ? `क्या मैं "${memoryCommand.content}"${remText} को ${catLabel} में सेव करूँ? हाँ या नहीं बोलें।`
                    : `Save "${memoryCommand.content}"${remText} to ${catLabel}? Say yes to confirm or no to cancel.`;
                memActionLabel = `Confirm Save (${catLabel})`;
              }
            }
          } else if (memoryCommand.type === 'save_conversation_request') {
            const latestUnsaved = historyEntriesRef.current.find(
              (h) => !h.savedToMemory && !/smart memory|confirm save/i.test(h.actionLabel || '')
            );
            if (!latestUnsaved) {
              memReply =
                memoryCommand.language === 'hi'
                  ? 'सेव करने के लिए कोई नई बातचीत नहीं मिली।'
                  : 'There is no recent unsaved conversation to save yet.';
            } else {
              const combinedText = `User: ${latestUnsaved.userText.slice(0, 380)} | Bhavesh AI: ${latestUnsaved.replyText.slice(0, 520)}`;
              const guard = containsSensitiveCredential(combinedText);
              if (guard.blocked) {
                memReply =
                  memoryCommand.language === 'hi'
                    ? 'सुरक्षा कारणों से निजी पासवर्ड या पिन वाली बातचीत सेव नहीं की जा सकती।'
                    : 'This conversation contains private credentials and cannot be saved to memory.';
                memActionLabel = 'Blocked Secret';
              } else {
                const pendingChat: PendingAppAction = {
                  actionType: 'save_conversation',
                  memoryPayload: {
                    content: combinedText,
                    category: 'notes',
                    memoryKind: 'conversation',
                    conversationId: latestUnsaved.id,
                  },
                  appName: 'smart_memory',
                  displayName: 'Save Conversation',
                  summary:
                    memoryCommand.language === 'hi'
                      ? `पिछली बातचीत "${latestUnsaved.userText.slice(0, 55)}" को मेमोरी में सेव करें?`
                      : `Save conversation "${latestUnsaved.userText.slice(0, 55)}" to Memory?`,
                  language: memoryCommand.language,
                };
                setPendingAction(pendingChat);
                pendingActionRef.current = pendingChat;
                memReply =
                  memoryCommand.language === 'hi'
                    ? 'क्या आप अपनी पिछली बातचीत को स्मार्ट मेमोरी में सेव करना चाहते हैं? पुष्टि के लिए हाँ बोलें।'
                    : 'Save your last conversation to Smart Memory? Say yes to confirm or no to cancel.';
                memActionLabel = 'Confirm Save Chat';
              }
            }
          } else if (memoryCommand.type === 'forget') {
            if (memoryCommand.targetMemory) {
              const pendingForget: PendingAppAction = {
                actionType: 'delete_memory',
                memoryPayload: {
                  id: memoryCommand.targetMemory.id,
                  content: memoryCommand.targetMemory.content,
                  category: memoryCommand.targetMemory.category,
                },
                appName: 'smart_memory',
                displayName: 'Delete Memory',
                summary:
                  memoryCommand.language === 'hi'
                    ? `मेमोरी हटाएँ: "${memoryCommand.targetMemory.content}"?`
                    : `Forget "${memoryCommand.targetMemory.content}"?`,
                language: memoryCommand.language,
              };
              setPendingAction(pendingForget);
              pendingActionRef.current = pendingForget;
              memReply =
                memoryCommand.language === 'hi'
                  ? `क्या आप इस मेमोरी को हटाना चाहते हैं: "${memoryCommand.targetMemory.content}"? हाँ या नहीं बोलें।`
                  : `Confirm forgetting "${memoryCommand.targetMemory.content}"? Say yes or no.`;
              memActionLabel = 'Confirm Forget';
            } else {
              memReply =
                memoryCommand.language === 'hi'
                  ? 'हटाने के लिए कोई मिलती-जुलती मेमोरी नहीं मिली। आप मेमोरी सूची से चुन सकते हैं।'
                  : 'I could not find a matching memory to forget. You can select one in My AI Memory.';
            }
          } else if (memoryCommand.type === 'show') {
            setMyAiSection('memory');
            setActivePanel('settings');
            const count = memoriesRef.current.length;
            memReply =
              memoryCommand.language === 'hi'
                ? count === 0
                  ? 'आपकी स्मार्ट मेमोरी अभी खाली है।'
                  : `आपकी मेमोरी खोल रही हूँ। कुल ${count} आइटम सेव हैं।`
                : count === 0
                  ? 'Opening your Smart Memory. Nothing is saved yet.'
                  : `Opening your Smart Memory. You have ${count} saved item${count > 1 ? 's' : ''}.`;
            memActionLabel = 'Showed Memory';
          } else if (memoryCommand.type === 'delete_all_request') {
            const count = memoriesRef.current.length;
            if (count === 0) {
              memReply =
                memoryCommand.language === 'hi'
                  ? 'आपकी मेमोरी पहले से खाली है।'
                  : 'Your Smart Memory is already empty.';
            } else {
              const pendingDeleteAll: PendingAppAction = {
                actionType: 'delete_all_memories',
                appName: 'smart_memory',
                displayName: 'All Memories',
                summary:
                  memoryCommand.language === 'hi'
                    ? `क्या आप सभी ${count} सेव की गई मेमोरी हमेशा के लिए डिलीट करना चाहते हैं?`
                    : `Delete all ${count} saved memories permanently?`,
                language: memoryCommand.language,
              };
              setPendingAction(pendingDeleteAll);
              pendingActionRef.current = pendingDeleteAll;
              memReply =
                memoryCommand.language === 'hi'
                  ? `क्या आप सभी ${count} मेमोरी डिलीट करना चाहते हैं? पुष्टि के लिए हाँ बोलें या नहीं।`
                  : `Are you sure you want to delete all ${count} saved memories? Say yes to confirm or no to cancel.`;
              memActionLabel = 'Confirm Delete All';
            }
          } else if (memoryCommand.type === 'recall') {
            memReply = memoryCommand.replyText;
            memActionLabel = 'Memory Recall';
          }

          const memEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: memReply,
            language: memoryCommand.language,
            actionLabel: memActionLabel,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };

          setHistoryEntries((prev) => [memEntry, ...prev.slice(0, 39)]);
          if (cloudUserRef.current) {
            void saveCloudConversationEntry(cloudUserRef.current.uid, memEntry).catch(
              (err) => {
                if (err instanceof Error) setFatalFirestoreError(err);
              }
            );
          }

          interruptedSpeechRef.current = false;
          setAiReply(memReply);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            memReply,
            memoryCommand.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        // 0b. Direct Gmail & Google Drive voice shortcuts (0 Gemini tokens)
        const lowerClean = cleanTranscript.toLowerCase();
        const gmailSearchMatch =
          lowerClean.match(
            /(?:search|find|check)\s+(?:my\s+)?(?:gmail|emails?|inbox)\s+(?:for\s+)?(.+)/i
          ) ||
          cleanTranscript.match(
            /(?:जीमेल|ईमेल|gmail)\s+(?:में|mein)\s+(.+?)\s+(?:ढूंढो|खोजो|सर्च करो|dhundo|search karo)/i
          );
        const isDirectGmailOpen =
          /^(?:open|show|check|read)\s+(?:my\s+)?(?:gmail|inbox|emails?)$/i.test(
            lowerClean.replace(/[.!?]/g, '')
          ) ||
          /^(?:my\s+)?(?:gmail|email)\s+(?:kholo|khol|dikhao|खोलो|खोल|दिखाओ)$/i.test(
            lowerClean.replace(/[.!?।]/g, '')
          );

        if (isDirectGmailOpen || gmailSearchMatch) {
          const isHi = /[\u0900-\u097F]|\b(kholo|khol|dikhao|mein|dhundo|karo)\b/i.test(
            cleanTranscript
          );
          const extractedGmailQuery =
            !isDirectGmailOpen && gmailSearchMatch?.[1]
              ? gmailSearchMatch[1].trim()
              : '';
          setGmailSearchQuery(extractedGmailQuery);
          setMyAiSection('gmail');
          setActivePanel('settings');

          const gmailReply = extractedGmailQuery
            ? isHi
              ? `जीमेल में "${extractedGmailQuery}" खोज रही हूँ।`
              : `Searching Gmail for ${extractedGmailQuery}.`
            : isHi
              ? 'सेटिंग्स में आपका जीमेल खोल रही हूँ।'
              : 'Opening Gmail in Settings.';

          const gmailEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: gmailReply,
            language: isHi ? 'hi' : 'en',
            actionLabel: 'Gmail',
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };

          setHistoryEntries((prev) => [gmailEntry, ...prev.slice(0, 39)]);
          if (cloudUserRef.current) {
            void saveCloudConversationEntry(cloudUserRef.current.uid, gmailEntry).catch(
              (err) => {
                if (err instanceof Error) setFatalFirestoreError(err);
              }
            );
          }

          interruptedSpeechRef.current = false;
          setAiReply(gmailReply);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            gmailReply,
            isHi ? 'hi' : 'en',
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        const driveSearchMatch =
          lowerClean.match(
            /(?:search|find|open)\s+(?:google\s+)?drive\s+(?:for\s+)?(.+)/i
          ) ||
          cleanTranscript.match(
            /(?:गूगल\s*ड्राइव|drive)\s+(?:में|mein)\s+(.+?)\s+(?:ढूंढो|खोजो|सर्च करो|dhundo|search karo)/i
          );
        const isDirectDriveOpen =
          /^(?:open|show|launch)\s+(?:my\s+)?(?:google\s+)?drive$/i.test(
            lowerClean.replace(/[.!?]/g, '')
          ) ||
          /^(?:google\s+)?drive\s+(?:kholo|khol|खोलो|खोल)$/i.test(
            lowerClean.replace(/[.!?।]/g, '')
          );

        if (isDirectDriveOpen || driveSearchMatch) {
          const isHi = /[\u0900-\u097F]|\b(kholo|khol|mein|dhundo|karo)\b/i.test(
            cleanTranscript
          );
          const extractedQuery =
            !isDirectDriveOpen && driveSearchMatch?.[1]
              ? driveSearchMatch[1].trim()
              : '';
          setDriveSearchQuery(extractedQuery);
          setMyAiSection('drive');
          setActivePanel('settings');

          const driveReply = extractedQuery
            ? isHi
              ? `गूगल ड्राइव में "${extractedQuery}" खोज रही हूँ।`
              : `Searching Google Drive for ${extractedQuery}.`
            : isHi
              ? 'गूगल ड्राइव खोल रही हूँ।'
              : 'Opening Google Drive in Settings.';

          const driveEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: driveReply,
            language: isHi ? 'hi' : 'en',
            actionLabel: 'Google Drive',
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };

          setHistoryEntries((prev) => [driveEntry, ...prev.slice(0, 39)]);
          if (cloudUserRef.current) {
            void saveCloudConversationEntry(cloudUserRef.current.uid, driveEntry).catch(
              (err) => {
                if (err instanceof Error) setFatalFirestoreError(err);
              }
            );
          }

          interruptedSpeechRef.current = false;
          setAiReply(driveReply);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            driveReply,
            isHi ? 'hi' : 'en',
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        // 0c. Local Smart Battery Assistant voice commands (0 Gemini tokens)
        const batteryCommand = parseBatteryVoiceCommand(
          cleanTranscript,
          batteryStateRef.current,
          settingsRef.current
        );
        if (batteryCommand) {
          if (batteryCommand.type === 'open_panel') {
            setMyAiSection('battery');
            setActivePanel('settings');
          } else if (batteryCommand.type === 'request_smart_saver') {
            const pendingSaver: PendingAppAction = {
              actionType: 'toggle_battery_saver',
              enableBatterySaver: batteryCommand.enable,
              appName: 'smart_battery_saver',
              displayName: 'Smart Battery Saver',
              summary: batteryCommand.summary,
              language: batteryCommand.language,
            };
            setPendingAction(pendingSaver);
            pendingActionRef.current = pendingSaver;
          }

          const batEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: batteryCommand.replyText,
            language: batteryCommand.language,
            actionLabel: 'Battery Assistant',
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };

          setHistoryEntries((prev) => [batEntry, ...prev.slice(0, 39)]);
          if (cloudUserRef.current) {
            void saveCloudConversationEntry(cloudUserRef.current.uid, batEntry).catch(
              (err) => {
                if (err instanceof Error) setFatalFirestoreError(err);
              }
            );
          }

          interruptedSpeechRef.current = false;
          setAiReply(batteryCommand.replyText);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            batteryCommand.replyText,
            batteryCommand.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        // 0d. Local Online Music Streaming voice commands
        const musicIntent = parseMusicVoiceCommand(cleanTranscript);
        if (musicIntent) {
          const isHi = /[\u0900-\u097F]|\b(gaana|bajao|chalao|sunao|roko|awaz|kholo)\b/i.test(
            cleanTranscript
          );
          let musicReply = '';
          if (musicIntent.action === 'favorite') {
            const cur = musicEngine.getSnapshot().currentTrack;
            if (cur) {
              const alreadyLiked = musicFavoritesRef.current.some(
                (t) => t.id === cur.id
              );
              if (!alreadyLiked) {
                const nextFavs = [cur, ...musicFavoritesRef.current];
                musicFavoritesRef.current = nextFavs;
                setMusicFavorites(nextFavs);
                saveLocalMusicFavorites(nextFavs);
                if (cloudUserRef.current) {
                  void saveCloudMusicFavorite(cloudUserRef.current.uid, cur).catch(
                    () => {}
                  );
                }
              }
              musicReply = isHi
                ? `"${cur.title}" को आपके फेवरेट्स में जोड़ दिया गया है।`
                : `Added "${cur.title}" to your favorites.`;
            } else {
              musicReply = isHi
                ? 'अभी कोई गाना नहीं चल रहा है।'
                : 'No song is currently playing to favorite.';
            }
          } else {
            const musicRes = await runVoiceMusicAction(musicIntent);
            musicReply = musicRes.spokenText;
            if (musicIntent.action === 'volume') {
              const nextVol = Number(musicEngine.getSnapshot().volume.toFixed(2));
              setSettings((prev) => ({ ...prev, musicVolume: nextVol }));
            }
            if (musicRes.openMusicPanel) {
              if (musicIntent.query) setMusicSearchQuery(musicIntent.query);
              setMyAiSection('music');
              setActivePanel('settings');
            }
          }

          const musicEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: musicReply,
            language: isHi ? 'hi' : 'en',
            actionLabel: 'Music Player',
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };
          setHistoryEntries((prev) => [musicEntry, ...prev.slice(0, 39)]);
          if (cloudUserRef.current) {
            void saveCloudConversationEntry(
              cloudUserRef.current.uid,
              musicEntry
            ).catch((err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            });
          }
          interruptedSpeechRef.current = false;
          setAiReply(musicReply);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            musicReply,
            isHi ? 'hi' : 'en',
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        // 0e. Local Phone Control, Accessibility & Screen Sharing voice commands
        const isScreenSharingNow = screenShareEngine.getSnapshot().isSharing;
        const phoneCommand = parsePhoneControlVoiceCommand(
          cleanTranscript,
          settingsRef.current.phoneConfirmSensitive,
          isScreenSharingNow
        );
        if (phoneCommand) {
          let phoneReply = phoneCommand.replyText;
          let phoneActionLabel = 'Phone Control';

          if (phoneCommand.action === 'open_phone_control') {
            setMyAiSection('phone');
            setActivePanel('settings');
            phoneActionLabel = 'Phone Control';
          } else if (phoneCommand.action === 'open_accessibility_settings') {
            setMyAiSection('accessibility');
            setActivePanel('settings');
            phoneActionLabel = 'Accessibility Settings';
          } else if (phoneCommand.action === 'stop_screen_share') {
            screenShareEngine.stopSharing();
            phoneActionLabel = 'Screen Share Stopped';
          } else if (phoneCommand.action === 'scroll_screen') {
            const res = performAccessibleScroll(
              phoneCommand.scrollDirection || 'down'
            );
            phoneReply = res.message;
            phoneActionLabel = 'Accessibility Scroll';
          } else if (phoneCommand.action === 'inspect_ui') {
            const res = inspectVisibleUiElements();
            const sample = res.elements
              .slice(0, 5)
              .map((el) => el.label)
              .join(', ');
            phoneReply = sample
              ? `${res.message} Top buttons: ${sample}.`
              : res.message;
            phoneActionLabel = 'Identify UI';
          } else if (phoneCommand.action === 'global_nav') {
            const res = performSystemNavigationAction(
              phoneCommand.globalAction || 'back'
            );
            phoneReply = res.message;
            phoneActionLabel = 'Android Nav';
          } else if (phoneCommand.requiresConfirmation) {
            const pendingPhone: PendingAppAction = {
              actionType:
                phoneCommand.action === 'make_call' ||
                phoneCommand.action === 'end_call' ||
                phoneCommand.action === 'answer_call' ||
                phoneCommand.action === 'send_sms' ||
                phoneCommand.action === 'read_messages' ||
                phoneCommand.action === 'toggle_flashlight' ||
                phoneCommand.action === 'open_phone_setting' ||
                phoneCommand.action === 'understand_screen' ||
                phoneCommand.action === 'read_screen_aloud' ||
                phoneCommand.action === 'click_element' ||
                phoneCommand.action === 'input_text' ||
                phoneCommand.action === 'start_screen_share'
                  ? phoneCommand.action
                  : 'open_phone_setting',
              phonePayload: {
                targetNumber: phoneCommand.targetNumber,
                contactName: phoneCommand.contactName,
                messageBody: phoneCommand.messageBody,
                settingTarget: phoneCommand.settingTarget,
                enableState: phoneCommand.enableState,
                targetLabel: phoneCommand.targetLabel,
                inputText: phoneCommand.inputText,
                globalAction: phoneCommand.globalAction,
                readLanguage: phoneCommand.language,
                screenQuestion: phoneCommand.screenQuestion,
              },
              appName: phoneCommand.action,
              displayName: phoneCommand.action.replace(/_/g, ' '),
              summary: phoneCommand.summary,
              language: phoneCommand.language,
            };
            setPendingAction(pendingPhone);
            pendingActionRef.current = pendingPhone;
            phoneActionLabel = 'Confirm Phone Action';
          } else {
            // Immediate non-confirmed execution (when confirmation toggle is off, or active screen sharing Q&A)
            if (
              (phoneCommand.action === 'understand_screen' ||
                phoneCommand.action === 'read_screen_aloud') &&
              screenShareEngine.getSnapshot().isSharing
            ) {
              if (!settingsRef.current.phoneScreenAccessAuthorized) {
                phoneReply =
                  phoneCommand.language === 'hi'
                    ? 'वॉइस स्क्रीन सवालों के लिए Screen Share Settings में Voice Screen Q&A Authorization चालू करें।'
                    : 'Turn on Voice Screen Q&A Authorization in Screen Share Settings to ask questions about your shared screen.';
              } else {
                const res = await screenShareEngine.analyzeSharedScreen({
                  mode:
                    phoneCommand.action === 'read_screen_aloud'
                      ? 'read_aloud'
                      : phoneCommand.screenQuestion
                        ? 'qa'
                        : 'summarize',
                  question: phoneCommand.screenQuestion,
                  language: phoneCommand.language,
                });
                phoneReply = res.summary;
                phoneActionLabel = 'Shared Screen Q&A';
              }
            } else if (phoneCommand.action === 'toggle_flashlight') {
              const res = await toggleDeviceFlashlight(
                Boolean(phoneCommand.enableState)
              );
              phoneReply = res.message;
            } else if (phoneCommand.action === 'open_phone_setting') {
              const target = phoneCommand.settingTarget || 'general';
              phoneReply =
                target === 'wifi'
                  ? executeNativeWifiToggle(phoneCommand.enableState ?? true).message
                  : target === 'bluetooth'
                    ? executeNativeBluetoothToggle(phoneCommand.enableState ?? true)
                        .message
                    : openPhoneSettingTarget(target).message;
            } else if (phoneCommand.action === 'click_element') {
              phoneReply = performPermittedButtonAction(
                phoneCommand.targetLabel || ''
              ).message;
            } else if (phoneCommand.action === 'input_text') {
              phoneReply = assistAccessibleTextInput(
                phoneCommand.inputText || '',
                phoneCommand.targetLabel
              ).message;
            }
          }

          const phoneEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: phoneReply,
            language: phoneCommand.language,
            actionLabel: phoneActionLabel,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };
          setHistoryEntries((prev) => [phoneEntry, ...prev.slice(0, 39)]);
          if (cloudUserRef.current) {
            void saveCloudConversationEntry(
              cloudUserRef.current.uid,
              phoneEntry
            ).catch((err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            });
          }
          interruptedSpeechRef.current = false;
          setAiReply(phoneReply);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            phoneReply,
            phoneCommand.language,
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        // 0f. While live Screen Sharing is active, allow direct voice questions about the shared screen
        if (
          screenShareEngine.getSnapshot().isSharing &&
          /\b(screen|this page|page|what(?:'s| is)|which|where|read|explain|summarize|describe|button|click|error|message|text|image|photo|likha|kya hai|kya dikh|batao|samjhao|padho|kaunsa|yahan|ismein|isme)\b|स्क्रीन|यहाँ|पढ़|समझा|बता|क्या है|बटन/i.test(
            cleanTranscript
          )
        ) {
          const isHi =
            /[\u0900-\u097F]/.test(cleanTranscript) ||
            settingsRef.current.voiceLanguage === 'Hindi';
          const screenAns = !settingsRef.current.phoneScreenAccessAuthorized
            ? {
                summary: isHi
                  ? 'वॉइस स्क्रीन सवालों के लिए Screen Share Settings में Voice Screen Q&A Authorization चालू करें।'
                  : 'Turn on Voice Screen Q&A Authorization in Screen Share Settings to ask voice questions about your shared screen.',
              }
            : await screenShareEngine.analyzeSharedScreen({
                question: cleanTranscript,
                mode: 'qa',
                language: isHi ? 'hi' : 'en',
              });
          const screenEntry: ConversationEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userText: cleanTranscript,
            replyText: screenAns.summary,
            language: isHi ? 'hi' : 'en',
            actionLabel: 'Shared Screen Q&A',
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          };
          setHistoryEntries((prev) => [screenEntry, ...prev.slice(0, 39)]);
          interruptedSpeechRef.current = false;
          setAiReply(screenAns.summary);
          setVoiceStatus('speaking');
          await voiceService.speakReply(
            screenAns.summary,
            isHi ? 'hi' : 'en',
            settingsRef.current.speakingSpeed,
            settingsRef.current.voiceName
          );
          if (!interruptedSpeechRef.current && sessionActiveRef.current) {
            isHandlingCommandRef.current = false;
            setLiveTranscript('');
            setVoiceStatus('listening');
            voiceService.resumeRecognitionAfterAiSpeech();
          }
          return;
        }

        // 1. Check ultra-fast local command matcher first (WhatsApp, YouTube, Instagram, Stop)
        const fastMatch = matchFastVoiceCommand(cleanTranscript);
        const compactMemoryContext = buildCompactMemoryContext(
          cleanTranscript,
          memoriesRef.current
        );
        const result =
          fastMatch ||
          (await voiceService.sendCommandToAI(
            cleanTranscript,
            recentTurnsRef.current,
            settingsRef.current.voiceLanguage,
            compactMemoryContext
          ));

        if (!sessionActiveRef.current) return;

        // 2. Execute app launch, music control, or phone control OR ask confirmation
        let actionLabel: string | undefined;
        if (result.action === 'open_app' && result.appName) {
          const desc = resolveAppDescriptor(result.appName);
          const displayName = desc?.displayName || result.appName;

          if (result.requiresConfirmation) {
            const pending: PendingAppAction = {
              appName: result.appName,
              displayName,
              searchQuery: result.searchQuery,
              summary:
                result.confirmationSummary ||
                (result.language === 'hi'
                  ? `${displayName} खोलें?`
                  : `Open ${displayName}?`),
              language: result.language,
            };
            setPendingAction(pending);
            pendingActionRef.current = pending;
            actionLabel = `Confirm ${displayName}`;
          } else {
            const launched = launchAppByVoice(result.appName, result.searchQuery);
            if (launched) {
              setLaunchedApp(launched);
              actionLabel = `Opened ${launched.displayName}`;
            } else {
              actionLabel = `Open ${displayName}`;
            }
          }
        } else if (result.action === 'music_control' && result.musicIntent) {
          const musicRes = await runVoiceMusicAction(result.musicIntent);
          if (musicRes.openMusicPanel) {
            if (result.musicIntent.query) {
              setMusicSearchQuery(result.musicIntent.query);
            }
            setMyAiSection('music');
            setActivePanel('settings');
          }
          actionLabel = 'Music Player';
        } else if (result.action === 'phone_control' && result.phoneAction) {
          const pa = result.phoneAction;
          if (pa.action === 'open_phone_control') {
            setMyAiSection('phone');
            setActivePanel('settings');
            actionLabel = 'Phone Control';
          } else if (pa.action === 'open_accessibility_settings') {
            setMyAiSection('accessibility');
            setActivePanel('settings');
            actionLabel = 'Accessibility Settings';
          } else if (pa.action === 'stop_screen_share') {
            screenShareEngine.stopSharing();
            actionLabel = 'Screen Share Stopped';
          } else if (pa.action === 'scroll_screen') {
            const res = performAccessibleScroll(pa.scrollDirection || 'down');
            result.replyText = res.message;
            actionLabel = 'Accessibility Scroll';
          } else if (pa.action === 'inspect_ui') {
            const res = inspectVisibleUiElements();
            const sample = res.elements
              .slice(0, 5)
              .map((el) => el.label)
              .join(', ');
            result.replyText = sample
              ? `${res.message} Top buttons: ${sample}.`
              : res.message;
            actionLabel = 'Identify UI';
          } else if (pa.action === 'global_nav') {
            const res = performSystemNavigationAction(pa.globalAction || 'back');
            result.replyText = res.message;
            actionLabel = 'Android Nav';
          } else if (
            (pa.action === 'ask_screen' ||
              pa.action === 'understand_screen' ||
              pa.action === 'read_screen_aloud') &&
            screenShareEngine.getSnapshot().isSharing
          ) {
            if (!settingsRef.current.phoneScreenAccessAuthorized) {
              result.replyText =
                result.language === 'hi'
                  ? 'वॉइस स्क्रीन सवालों के लिए Screen Share Settings में Voice Screen Q&A Authorization चालू करें।'
                  : 'Turn on Voice Screen Q&A Authorization in Screen Share Settings to ask questions about your shared screen.';
            } else {
              const ans = await screenShareEngine.analyzeSharedScreen({
                question: pa.screenQuestion || cleanTranscript,
                mode:
                  pa.action === 'read_screen_aloud'
                    ? 'read_aloud'
                    : pa.screenQuestion
                      ? 'qa'
                      : 'summarize',
                language: result.language,
              });
              result.replyText = ans.summary;
            }
            actionLabel = 'Shared Screen Q&A';
          } else {
            const pendingPhone: PendingAppAction = {
              actionType:
                pa.action === 'make_call' ||
                pa.action === 'end_call' ||
                pa.action === 'answer_call' ||
                pa.action === 'send_sms' ||
                pa.action === 'read_messages' ||
                pa.action === 'toggle_flashlight' ||
                pa.action === 'open_phone_setting' ||
                pa.action === 'understand_screen' ||
                pa.action === 'read_screen_aloud' ||
                pa.action === 'click_element' ||
                pa.action === 'input_text' ||
                pa.action === 'start_screen_share'
                  ? pa.action
                  : 'open_phone_setting',
              phonePayload: {
                targetNumber: pa.targetNumber,
                contactName: pa.contactName,
                messageBody: pa.messageBody,
                settingTarget: pa.settingTarget,
                enableState: pa.enableState,
                targetLabel: pa.targetLabel,
                inputText: pa.inputText,
                globalAction: pa.globalAction,
                readLanguage: result.language,
                screenQuestion: pa.screenQuestion,
              },
              appName: pa.action,
              displayName: pa.action.replace(/_/g, ' '),
              summary:
                result.confirmationSummary ||
                `Confirm action: ${pa.action.replace(/_/g, ' ')}?`,
              language: result.language,
            };
            setPendingAction(pendingPhone);
            pendingActionRef.current = pendingPhone;
            actionLabel = 'Confirm Phone Action';
          }
        } else if (result.action === 'stop_listening') {
          actionLabel = 'Stopped Voice';
        }

        // 3. Save conversation turn to compact rolling context (8 turns) & persistent History
        recentTurnsRef.current = [
          ...recentTurnsRef.current.slice(-6),
          { role: 'user', text: cleanTranscript.slice(0, 180) },
          { role: 'assistant', text: result.replyText.slice(0, 180) },
        ];

        const timeString = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });

        const newEntry: ConversationEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          userText: cleanTranscript,
          replyText: result.replyText,
          language: result.language,
          actionLabel,
          timestamp: timeString,
        };

        setHistoryEntries((prev) => [newEntry, ...prev.slice(0, 39)]);
        if (cloudUserRef.current) {
          void saveCloudConversationEntry(cloudUserRef.current.uid, newEntry).catch(
            (err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            }
          );
        }

        // 4. Speak AI voice reply aloud at configured speed
        interruptedSpeechRef.current = false;
        setAiReply(result.replyText);
        setVoiceStatus('speaking');
        await voiceService.speakReply(
          result.replyText,
          result.language,
          settingsRef.current.speakingSpeed,
          settingsRef.current.voiceName
        );

        // 5. Stop if user requested stop, otherwise resume continuous listening
        if (result.action === 'stop_listening' || !sessionActiveRef.current) {
          stopVoiceSession(result.action === 'stop_listening');
          return;
        }
        if (interruptedSpeechRef.current) {
          return;
        }

        isHandlingCommandRef.current = false;
        setLiveTranscript('');
        setVoiceStatus('listening');
        voiceService.resumeRecognitionAfterAiSpeech();
      } catch (err) {
        if (err instanceof GeminiQuotaError) {
          setQuotaLimit(err.quotaInfo);
          setVoiceError(err.quotaInfo.message);
        } else {
          const message =
            err instanceof Error ? err.message : 'Unable to process voice command.';
          setVoiceError(message);
        }
        isHandlingCommandRef.current = false;
        if (sessionActiveRef.current) {
          setVoiceStatus('listening');
          voiceService.resumeRecognitionAfterAiSpeech();
        }
      }
    },
    [
      cancelPendingAction,
      executeConfirmedAction,
      stopVoiceSession,
    ]
  );

  const startVoiceSession = useCallback(async () => {
    if (sessionActiveRef.current) return;
    setVoiceError(null);
    setAiReply('');
    setLiveTranscript('');
    setLaunchedApp(null);
    setVoiceStatus('requesting_permission');

    const access = await voiceService.requestMicrophoneAccess();
    if (!access.ok) {
      sessionActiveRef.current = false;
      if (access.reason === 'permission_denied') {
        setMicPermission('denied');
        setVoiceStatus('permission_denied');
      } else {
        setVoiceStatus('error');
      }
      setVoiceError(
        access.message || 'Microphone access is unavailable on this device.'
      );
      return;
    }

    setMicPermission('granted');
    sessionActiveRef.current = true;
    isHandlingCommandRef.current = false;
    setVoiceStatus('listening');

    voiceService.startContinuousRecognition(settingsRef.current.voiceLanguage, {
      onInterimTranscript: (text) => {
        if (!isHandlingCommandRef.current) {
          setLiveTranscript(text);
        }
      },
      onFinalTranscript: (text) => {
        void handleFinalUtterance(text);
      },
      onSpeechActivity: (level) => {
        if (!isHandlingCommandRef.current) {
          setAudioLevel(level);
        }
      },
      onAiSpeechActivity: (level) => {
        setAiAudioLevel(level);
      },
      onError: (errMsg, reason) => {
        setVoiceError(errMsg);
        if (reason === 'permission_denied') {
          setMicPermission('denied');
          sessionActiveRef.current = false;
          setVoiceStatus('permission_denied');
        } else if (
          reason === 'no_microphone' ||
          reason === 'mic_busy' ||
          reason === 'unsupported'
        ) {
          sessionActiveRef.current = false;
          setVoiceStatus('error');
        }
      },
    });
  }, [handleFinalUtterance]);

  const startLiveBaatchitRef = useRef<(() => void) | null>(null);

  const handleRecordLiveTurn = useCallback(
    (userText: string, replyText: string) => {
      const hasHindi = /[\u0900-\u097F]/.test(`${userText} ${replyText}`);
      recentTurnsRef.current = [
        ...recentTurnsRef.current.slice(-6),
        { role: 'user', text: userText.slice(0, 180) },
        { role: 'assistant', text: replyText.slice(0, 180) },
      ];
      const liveEntry: ConversationEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        userText,
        replyText,
        language: hasHindi ? 'hi' : 'en',
        actionLabel: 'Live Baatchit',
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setHistoryEntries((prev) => [liveEntry, ...prev.slice(0, 39)]);
      if (cloudUserRef.current) {
        void saveCloudConversationEntry(cloudUserRef.current.uid, liveEntry).catch(
          (err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          }
        );
      }
    },
    []
  );

  const buildDynamicLiveContext = useCallback(() => {
    const turns = recentTurnsRef.current
      .slice(-4)
      .map(
        (t) =>
          `${t.role === 'user' ? 'User' : 'AI'}: ${t.text.replace(/\s+/g, ' ').slice(0, 90)}`
      )
      .join('\n');
    const mem = liveRecentContextRef.current.trim();
    if (turns && mem) {
      return `${mem}\nRecent turns:\n${turns}`.slice(0, 550);
    }
    return (turns || mem).slice(0, 550);
  }, []);

  const stopLiveBaatchit = useCallback(
    (markDisconnected = true) => {
      const { user, ai, completed } = liveTurnBufferRef.current;
      if (!completed && user.trim() && ai.trim()) {
        liveTurnBufferRef.current.completed = true;
        handleRecordLiveTurn(user.trim(), ai.trim());
      }
      liveClientRef.current?.disconnect();
      setLiveUserLevel(0);
      setLiveAiLevel(0);
      setLiveMuted(false);
      setLivePhase('idle');
      setLiveInputTranscript('');
      setLiveOutputTranscript('');
      if (markDisconnected) {
        setVoiceStatus('disconnected');
      }
    },
    [handleRecordLiveTurn]
  );

  const startLiveBaatchit = useCallback(() => {
    const activeQuota = liveQuotaLimitRef.current;
    if (activeQuota && Date.now() < activeQuota.retryAt) {
      return;
    }

    if (sessionActiveRef.current) {
      stopVoiceSession(false);
    }

    setVoiceError(null);
    setLiveError(null);
    setLiveQuotaLimit(null);
    setLiveInputTranscript('');
    setLiveOutputTranscript('');
    setLaunchedApp(null);
    setLiveUserLevel(0);
    setLiveAiLevel(0);
    setLiveMuted(false);
    setLivePhase('connecting');
    liveTurnBufferRef.current = { user: '', ai: '', completed: false };

    if (!liveClientRef.current) {
      liveClientRef.current = new LiveVoiceSessionClient();
    }

    void liveClientRef.current.connect(
      {
        onPhaseChange: (nextPhase) => setLivePhase(nextPhase),
        onUserLevel: (lvl) => setLiveUserLevel(lvl),
        onAiLevel: (lvl) => setLiveAiLevel(lvl),
        onInputTranscript: (txt) => {
          if (liveTurnBufferRef.current.completed || liveTurnBufferRef.current.ai) {
            const prevTurn = liveTurnBufferRef.current;
            if (!prevTurn.completed && prevTurn.user.trim() && prevTurn.ai.trim()) {
              handleRecordLiveTurn(prevTurn.user.trim(), prevTurn.ai.trim());
            }
            liveTurnBufferRef.current = { user: txt, ai: '', completed: false };
            setLiveInputTranscript(txt);
            setLiveOutputTranscript('');
          } else {
            const combined = liveTurnBufferRef.current.user
              ? `${liveTurnBufferRef.current.user} ${txt}`.trim()
              : txt;
            liveTurnBufferRef.current.user = combined;
            setLiveInputTranscript(combined);
          }
        },
        onOutputTranscript: (txt) => {
          liveTurnBufferRef.current.completed = false;
          const combined = liveTurnBufferRef.current.ai
            ? `${liveTurnBufferRef.current.ai} ${txt}`.trim()
            : txt;
          liveTurnBufferRef.current.ai = combined;
          setLiveOutputTranscript(combined);
        },
        onTurnComplete: () => {
          const { user, ai, completed } = liveTurnBufferRef.current;
          if (!completed && (user.trim() || ai.trim())) {
            liveTurnBufferRef.current.completed = true;
            if (user.trim() && ai.trim()) {
              handleRecordLiveTurn(user.trim(), ai.trim());
            }
          }
        },
        onOpenApp: (appName, searchQuery) => {
          const info = launchAppByVoice(appName, searchQuery);
          if (info) {
            setLaunchedApp(info);
          }
        },
        onOpenWorkspace: (section, query) => {
          const norm = section.toLowerCase();
          if (norm === 'gmail') {
            if (query) setGmailSearchQuery(query);
            setMyAiSection('gmail');
            setActivePanel('settings');
          } else if (norm === 'drive') {
            if (query) setDriveSearchQuery(query);
            setMyAiSection('drive');
            setActivePanel('settings');
          } else if (norm === 'battery') {
            setMyAiSection('battery');
            setActivePanel('settings');
          } else if (norm === 'music') {
            if (query) setMusicSearchQuery(query);
            setMyAiSection('music');
            setActivePanel('settings');
          } else if (norm === 'phone') {
            setMyAiSection('phone');
            setActivePanel('settings');
          } else if (norm === 'accessibility') {
            setMyAiSection('accessibility');
            setActivePanel('settings');
          } else if (norm === 'screen') {
            setMyAiSection('screen');
            setActivePanel('settings');
          } else {
            setMyAiSection('memory');
            setActivePanel('settings');
          }
        },
        onMemoryAction: (payload) => {
          const act = payload.action.toLowerCase();
          if (act === 'show') {
            setMyAiSection('memory');
            setActivePanel('settings');
            return;
          }
          if (act === 'save' && payload.content?.trim()) {
            const cleanContent = payload.content.trim();
            const guard = containsSensitiveCredential(cleanContent);
            if (guard.blocked) {
              setLiveError(
                guard.reason ||
                  'Passwords and API keys cannot be saved to Smart Memory.'
              );
              return;
            }
            const rawCat = (payload.category || 'notes').toLowerCase();
            const cat: MemoryCategory =
              rawCat === 'projects' ||
              rawCat === 'preferences' ||
              rawCat === 'tasks' ||
              rawCat === 'reminders'
                ? rawCat
                : 'notes';
            const catLabel = MEMORY_CATEGORY_LABELS[cat];
            const remAt = payload.reminderAt?.trim() || undefined;
            const pendingSave: PendingAppAction = {
              actionType: 'save_memory',
              memoryPayload: {
                content: cleanContent,
                category: cat,
                reminderAt: remAt,
                memoryKind: 'note',
              },
              appName: 'smart_memory',
              displayName: catLabel,
              summary: `Save "${cleanContent}"${remAt ? ` (${remAt})` : ''} to ${catLabel}?`,
              language: /[\u0900-\u097F]/.test(cleanContent) ? 'hi' : 'en',
            };
            setPendingAction(pendingSave);
            pendingActionRef.current = pendingSave;
            return;
          }
          if (act === 'forget') {
            const query = (payload.content || '').trim().toLowerCase();
            const selected = selectedMemoryIdRef.current
              ? memoriesRef.current.find(
                  (m) => m.id === selectedMemoryIdRef.current
                )
              : undefined;
            const target =
              selected ||
              (query
                ? memoriesRef.current.find((m) =>
                    m.content.toLowerCase().includes(query)
                  )
                : memoriesRef.current[0]);
            if (target) {
              const pendingForget: PendingAppAction = {
                actionType: 'delete_memory',
                memoryPayload: {
                  id: target.id,
                  content: target.content,
                  category: target.category,
                },
                appName: 'smart_memory',
                displayName: 'Delete Memory',
                summary: `Forget "${target.content}"?`,
                language: /[\u0900-\u097F]/.test(target.content) ? 'hi' : 'en',
              };
              setPendingAction(pendingForget);
              pendingActionRef.current = pendingForget;
            }
            return;
          }
          if (act === 'delete_all') {
            const count = memoriesRef.current.length;
            if (count > 0) {
              const pendingDeleteAll: PendingAppAction = {
                actionType: 'delete_all_memories',
                appName: 'smart_memory',
                displayName: 'All Memories',
                summary: `Delete all ${count} saved memories permanently?`,
                language: 'en',
              };
              setPendingAction(pendingDeleteAll);
              pendingActionRef.current = pendingDeleteAll;
            }
          }
        },
        onMusicAction: (payload) => {
          const validCat: MusicCategory | undefined =
            payload.category === 'all' ||
            payload.category === 'hindi' ||
            payload.category === 'gujarati' ||
            payload.category === 'punjabi' ||
            payload.category === 'english'
              ? payload.category
              : undefined;
          if (payload.action === 'favorite') {
            const cur = musicEngine.getSnapshot().currentTrack;
            if (cur && !musicFavoritesRef.current.some((t) => t.id === cur.id)) {
              const nextFavs = [cur, ...musicFavoritesRef.current];
              musicFavoritesRef.current = nextFavs;
              setMusicFavorites(nextFavs);
              saveLocalMusicFavorites(nextFavs);
              if (cloudUserRef.current) {
                void saveCloudMusicFavorite(cloudUserRef.current.uid, cur).catch(
                  () => {}
                );
              }
            }
            return;
          }
          void runVoiceMusicAction({
            action: payload.action,
            query: payload.query,
            category: validCat,
            volumePercent: payload.volumePercent,
          }).then((res) => {
            if (res.openMusicPanel) {
              if (payload.query) setMusicSearchQuery(payload.query);
              setMyAiSection('music');
              setActivePanel('settings');
            }
          });
        },
        onPhoneAction: (payload) => {
          if (payload.action === 'open_phone_control') {
            setMyAiSection('phone');
            setActivePanel('settings');
            return;
          }
          if (payload.action === 'open_accessibility_settings') {
            setMyAiSection('accessibility');
            setActivePanel('settings');
            return;
          }
          if (payload.action === 'stop_screen_share') {
            screenShareEngine.stopSharing();
            return;
          }
          if (payload.action === 'scroll_screen') {
            const res = performAccessibleScroll(payload.scrollDirection || 'down');
            liveClientRef.current?.sendToolResult(payload.callId, {
              ok: res.ok,
              source: res.source,
              message: res.message,
            });
            return;
          }
          if (payload.action === 'inspect_ui') {
            const res = inspectVisibleUiElements();
            liveClientRef.current?.sendToolResult(payload.callId, {
              source: res.source,
              message: res.message,
              elements: res.elements.slice(0, 12).map((e) => ({
                role: e.role,
                label: e.label,
                clickable: e.clickable,
              })),
            });
            return;
          }
          if (payload.action === 'global_nav') {
            const res = performSystemNavigationAction(payload.globalAction || 'back');
            liveClientRef.current?.sendToolResult(payload.callId, {
              ok: res.ok,
              message: res.message,
            });
            return;
          }
          if (
            payload.action === 'ask_screen' ||
            ((payload.action === 'understand_screen' ||
              payload.action === 'read_screen_aloud') &&
              screenShareEngine.getSnapshot().isSharing)
          ) {
            const lang =
              settingsRef.current.voiceLanguage === 'Hindi' ? 'hi' : 'en';
            if (!screenShareEngine.getSnapshot().isSharing) {
              const msg =
                lang === 'hi'
                  ? 'लाइव स्क्रीन शेयरिंग अभी चालू नहीं है। पहले Start Sharing पर टैप करें।'
                  : 'Live screen sharing is not active right now. Ask the user to tap Start Sharing first.';
              liveClientRef.current?.sendToolResult(payload.callId, {
                ok: false,
                summary: msg,
              });
              return;
            }
            if (!settingsRef.current.phoneScreenAccessAuthorized) {
              const msg =
                lang === 'hi'
                  ? 'Screen Share Settings में Voice Screen Q&A Authorization चालू करें।'
                  : 'Voice Screen Q&A Authorization is turned off in Screen Share Settings.';
              liveClientRef.current?.sendToolResult(payload.callId, {
                ok: false,
                summary: msg,
              });
              return;
            }
            void screenShareEngine
              .analyzeSharedScreen({
                question: payload.screenQuestion,
                mode:
                  payload.action === 'read_screen_aloud'
                    ? 'read_aloud'
                    : payload.screenQuestion
                      ? 'qa'
                      : 'summarize',
                language: lang,
              })
              .then((res) => {
                if (res.summary) setLiveOutputTranscript(res.summary);
                liveClientRef.current?.sendToolResult(payload.callId, {
                  ok: res.ok,
                  privacyBlocked: Boolean(res.privacyBlocked),
                  summary: res.summary,
                });
              });
            return;
          }
          const pendingLivePhone: PendingAppAction = {
            actionType:
              payload.action === 'make_call' ||
              payload.action === 'end_call' ||
              payload.action === 'answer_call' ||
              payload.action === 'send_sms' ||
              payload.action === 'read_messages' ||
              payload.action === 'toggle_flashlight' ||
              payload.action === 'open_phone_setting' ||
              payload.action === 'understand_screen' ||
              payload.action === 'read_screen_aloud' ||
              payload.action === 'click_element' ||
              payload.action === 'input_text' ||
              payload.action === 'start_screen_share'
                ? payload.action
                : 'open_phone_setting',
            phonePayload: {
              targetNumber: payload.targetNumber,
              contactName: payload.contactName,
              messageBody: payload.messageBody,
              settingTarget: payload.settingTarget,
              enableState: payload.enableState,
              targetLabel: payload.targetLabel,
              inputText: payload.inputText,
              globalAction: payload.globalAction,
              readLanguage:
                settingsRef.current.voiceLanguage === 'Hindi' ? 'hi' : 'en',
              screenQuestion: payload.screenQuestion,
            },
            appName: payload.action,
            displayName: payload.action.replace(/_/g, ' '),
            summary: `Confirm ${payload.action.replace(/_/g, ' ')}?`,
            language:
              settingsRef.current.voiceLanguage === 'Hindi' ? 'hi' : 'en',
          };
          setPendingAction(pendingLivePhone);
          pendingActionRef.current = pendingLivePhone;
        },
        onError: (msg, quotaInfo) => {
          setLiveError(msg);
          if (quotaInfo) {
            setLiveQuotaLimit(quotaInfo);
          }
        },
      },
      {
        speakingSpeed: settingsRef.current.speakingSpeed,
        voiceName: settingsRef.current.voiceName,
        voiceLanguage: settingsRef.current.voiceLanguage,
        recentContext: buildDynamicLiveContext(),
        getRecentContext: buildDynamicLiveContext,
      }
    );
  }, [buildDynamicLiveContext, handleRecordLiveTurn, stopVoiceSession]);

  startLiveBaatchitRef.current = startLiveBaatchit;

  const handleToggleVoice = useCallback(async () => {
    if (
      settings.hapticFeedback &&
      typeof navigator !== 'undefined' &&
      navigator.vibrate
    ) {
      navigator.vibrate(14);
    }

    if (isLiveBaatchitActiveRef.current) {
      stopLiveBaatchit(true);
      return;
    }

    if (
      voiceStatus === 'listening' ||
      voiceStatus === 'processing' ||
      voiceStatus === 'speaking' ||
      voiceStatus === 'requesting_permission'
    ) {
      stopVoiceSession(true);
      return;
    }

    setLiveError(null);
    setLivePhase('idle');
    await startVoiceSession();
  }, [
    settings.hapticFeedback,
    startVoiceSession,
    stopLiveBaatchit,
    stopVoiceSession,
    voiceStatus,
  ]);

  useEffect(() => {
    if (!liveQuotaLimit) return;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((liveQuotaLimit.retryAt - Date.now()) / 1000);
      if (remaining <= 0) {
        setLiveQuotaLimit(null);
        setLiveError((prev) => (prev === liveQuotaLimit.message ? null : prev));
      } else {
        setLiveQuotaLimit((prev) =>
          prev && prev.retryAfterSeconds !== remaining
            ? { ...prev, retryAfterSeconds: remaining }
            : prev
        );
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveQuotaLimit]);

  const prevLiveVoicePrefsRef = useRef({
    speakingSpeed: settings.speakingSpeed,
    voiceName: settings.voiceName,
    voiceLanguage: settings.voiceLanguage,
  });
  useEffect(() => {
    const prev = prevLiveVoicePrefsRef.current;
    const changed =
      prev.speakingSpeed !== settings.speakingSpeed ||
      prev.voiceName !== settings.voiceName ||
      prev.voiceLanguage !== settings.voiceLanguage;
    prevLiveVoicePrefsRef.current = {
      speakingSpeed: settings.speakingSpeed,
      voiceName: settings.voiceName,
      voiceLanguage: settings.voiceLanguage,
    };
    if (changed && isLiveBaatchitActiveRef.current) {
      startLiveBaatchit();
    }
  }, [
    settings.speakingSpeed,
    settings.voiceLanguage,
    settings.voiceName,
    startLiveBaatchit,
  ]);

  useEffect(() => {
    const resumeActiveVoice = () => {
      if (liveClientRef.current?.isActive()) {
        liveClientRef.current.ensureBackgroundContinuity();
      }
      if (sessionActiveRef.current) {
        voiceService.ensureRecognitionHealthyOnResume();
      }
    };

    const handleVisibility = () => {
      musicEngine.handleVisibilityChange(document.hidden);
      if (document.visibilityState === 'visible') {
        resumeActiveVoice();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', resumeActiveVoice);
    window.addEventListener('online', resumeActiveVoice);
    const unsubForegroundActions = subscribeNativeVoiceForegroundActions(
      (action) => {
        if (action === 'stop') {
          if (isLiveBaatchitActiveRef.current) {
            stopLiveBaatchit(true);
          } else if (sessionActiveRef.current) {
            stopVoiceSession(true);
          }
        } else if (action === 'mute') {
          if (isLiveBaatchitActiveRef.current) {
            setLiveMuted(true);
            liveClientRef.current?.setMuted(true);
          }
        } else if (action === 'unmute') {
          if (isLiveBaatchitActiveRef.current) {
            setLiveMuted(false);
            liveClientRef.current?.setMuted(false);
          }
        } else if (action === 'resume') {
          resumeActiveVoice();
        }
      }
    );

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', resumeActiveVoice);
      window.removeEventListener('online', resumeActiveVoice);
      unsubForegroundActions();
    };
  }, [stopLiveBaatchit, stopVoiceSession]);

  useEffect(() => {
    return () => {
      stopVoiceSession(false);
      liveClientRef.current?.disconnect();
    };
  }, [stopVoiceSession]);

  const handleToggleMusicFavorite = useCallback(async (track: MusicTrack) => {
    const exists = musicFavoritesRef.current.some((t) => t.id === track.id);
    const next = exists
      ? musicFavoritesRef.current.filter((t) => t.id !== track.id)
      : [track, ...musicFavoritesRef.current];
    musicFavoritesRef.current = next;
    setMusicFavorites(next);
    saveLocalMusicFavorites(next);
    if (cloudUserRef.current) {
      if (exists) {
        await deleteCloudMusicFavorite(cloudUserRef.current.uid, track.id).catch(
          (err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          }
        );
      } else {
        await saveCloudMusicFavorite(cloudUserRef.current.uid, track).catch(
          (err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          }
        );
      }
    }
  }, []);

  const handleCreateMusicPlaylist = useCallback(
    async (name: string): Promise<MusicPlaylist | null> => {
      const clean = name.trim().slice(0, 80);
      if (!clean) return null;
      const now = Date.now();
      const created: MusicPlaylist = {
        id: `pl_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: clean,
        trackCount: 0,
        tracks: [],
        createdAtMs: now,
        updatedAtMs: now,
      };
      const next = [created, ...musicPlaylistsRef.current];
      musicPlaylistsRef.current = next;
      setMusicPlaylists(next);
      saveLocalMusicPlaylists(next);
      if (cloudUserRef.current) {
        await createCloudMusicPlaylist(cloudUserRef.current.uid, created).catch(
          (err) => {
            if (err instanceof Error) setFatalFirestoreError(err);
          }
        );
      }
      return created;
    },
    []
  );

  const handleDeleteMusicPlaylist = useCallback(async (playlistId: string) => {
    const next = musicPlaylistsRef.current.filter((p) => p.id !== playlistId);
    musicPlaylistsRef.current = next;
    setMusicPlaylists(next);
    saveLocalMusicPlaylists(next);
    if (cloudUserRef.current) {
      await deleteCloudMusicPlaylist(cloudUserRef.current.uid, playlistId).catch(
        (err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        }
      );
    }
  }, []);

  const handleAddTrackToPlaylist = useCallback(
    async (playlistId: string, track: MusicTrack) => {
      const next = musicPlaylistsRef.current.map((p) => {
        if (p.id !== playlistId) return p;
        if (p.tracks.some((t) => t.id === track.id)) return p;
        const tracks = [track, ...p.tracks];
        return {
          ...p,
          tracks,
          trackCount: tracks.length,
          updatedAtMs: Date.now(),
        };
      });
      musicPlaylistsRef.current = next;
      setMusicPlaylists(next);
      saveLocalMusicPlaylists(next);
      if (cloudUserRef.current) {
        await saveCloudPlaylistTrack(
          cloudUserRef.current.uid,
          playlistId,
          track
        ).catch((err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        });
      }
    },
    []
  );

  const handleRemoveTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      const next = musicPlaylistsRef.current.map((p) => {
        if (p.id !== playlistId) return p;
        const tracks = p.tracks.filter((t) => t.id !== trackId);
        return {
          ...p,
          tracks,
          trackCount: tracks.length,
          updatedAtMs: Date.now(),
        };
      });
      musicPlaylistsRef.current = next;
      setMusicPlaylists(next);
      saveLocalMusicPlaylists(next);
      if (cloudUserRef.current) {
        await deleteCloudPlaylistTrack(
          cloudUserRef.current.uid,
          playlistId,
          trackId
        ).catch((err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        });
      }
    },
    []
  );

  const handleUpdateSettings = useCallback((next: Partial<AssistantSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...next };
      if (next.voiceLanguage && sessionActiveRef.current) {
        voiceService.updateRecognitionLanguage(next.voiceLanguage);
      }
      if (cloudUserRef.current && !applyingCloudSettingsRef.current) {
        void saveCloudSettings(cloudUserRef.current.uid, updated).catch((err) => {
          if (err instanceof Error) setFatalFirestoreError(err);
        });
      }
      return updated;
    });
  }, []);

  const handleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const { user, accessToken } = await googleSignIn();
      setCloudUser(user);
      setDriveToken(accessToken);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in could not complete.';
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setAuthError(null);
    await logout();
    setCloudUser(null);
    setDriveToken(null);
    setPinnedFiles([]);
  }, []);

  const handleDriveTokenInvalid = useCallback(() => {
    clearAccessToken();
    setDriveToken(null);
  }, []);

  const handlePinFile = useCallback(async (file: DriveFileItem) => {
    if (!cloudUserRef.current) return;
    await saveCloudDrivePin(cloudUserRef.current.uid, file);
  }, []);

  const handleUnpinFile = useCallback(async (fileId: string) => {
    if (!cloudUserRef.current) return;
    await deleteCloudDrivePin(cloudUserRef.current.uid, fileId);
  }, []);

  const handleSpeakText = useCallback((text: string) => {
    const hasHindi = /[\u0900-\u097F]/.test(text);
    void voiceService.speakReply(
      text,
      hasHindi ? 'hi' : 'en',
      settingsRef.current.speakingSpeed,
      settingsRef.current.voiceName
    );
  }, []);

  const handleSelectNav = useCallback((dest: NavDestination) => {
    setActivePanel((current) => (current === dest ? null : dest));
  }, []);

  const handleOpenLiveVoice = useCallback(() => {
    if (
      settings.hapticFeedback &&
      typeof navigator !== 'undefined' &&
      navigator.vibrate
    ) {
      navigator.vibrate(14);
    }
    setActivePanel(null);
    if (isLiveBaatchitActiveRef.current) {
      stopLiveBaatchit(true);
    } else {
      startLiveBaatchit();
    }
  }, [settings.hapticFeedback, startLiveBaatchit, stopLiveBaatchit]);

  const handleToggleLiveMute = useCallback(() => {
    if (!isLiveBaatchitActiveRef.current) return;
    setLiveMuted((prev) => {
      const next = !prev;
      liveClientRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleInterruptSpeech = useCallback(() => {
    if (!sessionActiveRef.current) return;
    interruptedSpeechRef.current = true;
    isHandlingCommandRef.current = false;
    setLiveTranscript('');
    setVoiceStatus('listening');
    voiceService.interruptSpeakingAndResume();
  }, []);

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  const liveRecentContext = memories
    .slice(0, 5)
    .map(
      (m) =>
        `- [${m.memoryKind === 'conversation' ? 'saved_chat' : m.category}] ${m.content.slice(
          0,
          70
        )}${m.reminderAt ? ` (${m.reminderAt})` : ''}`
    )
    .join('\n');
  liveRecentContextRef.current = liveRecentContext;

  const effectiveVoiceStatus: VoiceCaptureStatus = isLiveBaatchitActive
    ? livePhase === 'speaking'
      ? 'speaking'
      : livePhase === 'listening'
        ? 'listening'
        : 'processing'
    : livePhase === 'error'
      ? 'error'
      : voiceStatus;
  const effectiveAudioLevel = isLiveBaatchitActive ? liveUserLevel : audioLevel;
  const effectiveAiAudioLevel = isLiveBaatchitActive ? liveAiLevel : aiAudioLevel;
  const effectiveLiveTranscript = isLiveBaatchitActive
    ? liveInputTranscript
    : liveTranscript;
  const effectiveAiReply = isLiveBaatchitActive ? liveOutputTranscript : aiReply;
  const effectiveVoiceError = liveError ?? voiceError;
  const effectiveQuotaLimit = liveQuotaLimit ?? quotaLimit;

  return (
    <main className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#02081f] text-white">
      {/* Realistic Night City Background with Buildings, Bridge & Water Reflections */}
      <NightCityBackdrop
        ambientMotion={settings.ambientMotion}
        glowIntensity={settings.glowIntensity}
      />

      {/* Top Header: Bhavesh AI Logo + Title + Single "My AI" Button */}
      <TopHeader
        ambientMotion={settings.ambientMotion}
        onLogoClick={() => setActivePanel(null)}
        onMyAiClick={() => handleSelectNav('my-ai')}
        isMyAiActive={activePanel === 'my-ai'}
      />

      <OfflineIndicator />
      <PWAInstallButton variant="banner" />

      {dueReminderAlert && (
        <div
          role="alert"
          className="neon-box-glow fixed top-20 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-2 rounded-2xl border border-cyan-300/75 bg-[#04184a]/95 px-3.5 py-2.5 text-xs text-white shadow-lg backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-cyan-200">
                  Smart Reminder{dueReminderAlert.reminderAt ? ` · ${dueReminderAlert.reminderAt}` : ''}
                </p>
                <p className="mt-0.5 text-xs font-medium text-white">
                  {dueReminderAlert.content}
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss reminder alert"
              onClick={() => setDueReminderAlert(null)}
              className="cursor-pointer rounded-lg p-1 text-sky-200/80 hover:bg-cyan-500/20 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                const target = dueReminderAlert;
                const snoozeMs = Date.now() + 10 * 60_000;
                setDueReminderAlert(null);
                void handleUpdateMemory(target.id, {
                  content: target.content,
                  category: target.category,
                  reminderAt: formatReminderTimestamp(snoozeMs),
                  reminderDueAtMs: snoozeMs,
                  reminderNotified: false,
                });
              }}
              className="cursor-pointer rounded-lg border border-cyan-300/50 bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/35"
            >
              Snooze 10m
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMemoryId(dueReminderAlert.id);
                setMyAiSection('memory');
                setActivePanel('settings');
                setDueReminderAlert(null);
              }}
              className="cursor-pointer rounded-lg border border-cyan-300/70 bg-cyan-500/35 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/50"
            >
              View
            </button>
          </div>
        </div>
      )}

      {lowBatteryBanner && (
        <div
          role="status"
          className="fixed top-20 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-2.5 rounded-2xl border border-amber-300/60 bg-[#1a1304]/92 px-3.5 py-2.5 text-xs text-amber-100 shadow-lg backdrop-blur-md"
        >
          <div className="flex min-w-0 items-center gap-2">
            <BatteryLow className="h-4 w-4 shrink-0 text-amber-300" />
            <span className="line-clamp-2">{lowBatteryBanner.message}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!settings.smartBatterySaverEnabled && (
              <button
                type="button"
                onClick={() => {
                  void releaseActiveWakeLock();
                  handleUpdateSettings({
                    smartBatterySaverEnabled: true,
                    ambientMotion: false,
                    glowIntensity: 'standard',
                  });
                  setLowBatteryBanner(null);
                  void voiceService.speakReply(
                    'Smart Battery Saver is now enabled.',
                    'en',
                    settingsRef.current.speakingSpeed,
                    settingsRef.current.voiceName
                  );
                }}
                className="cursor-pointer rounded-lg border border-cyan-300/60 bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/40"
              >
                Turn On
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMyAiSection('battery');
                setActivePanel('settings');
                setLowBatteryBanner(null);
              }}
              className="cursor-pointer rounded-lg border border-amber-300/50 bg-amber-500/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500/40"
            >
              Battery
            </button>
            <button
              type="button"
              aria-label="Dismiss low battery alert"
              onClick={() => setLowBatteryBanner(null)}
              className="cursor-pointer rounded-lg p-1 text-amber-200/80 hover:bg-amber-500/20"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Live Screen Sharing Active Indicator */}
      {screenShareSnap.isSharing && (
        <div
          role="status"
          className="fixed top-20 left-1/2 z-30 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-2 rounded-2xl border border-emerald-300/75 bg-[#052936]/95 px-3 py-2 text-xs text-emerald-100 shadow-lg backdrop-blur-md"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-300" />
            <Cast className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
            <span className="truncate font-semibold">
              Screen Sharing Active · Protected
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void screenShareEngine
                  .analyzeSharedScreen({
                    mode: 'summarize',
                    language: settings.voiceLanguage === 'Hindi' ? 'hi' : 'en',
                  })
                  .then((res) => {
                    if (res.summary) handleSpeakText(res.summary);
                  });
              }}
              className="cursor-pointer rounded-lg border border-cyan-300/60 bg-cyan-500/25 px-2 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/40"
            >
              Explain
            </button>
            <button
              type="button"
              onClick={() => {
                setMyAiSection('screen');
                setActivePanel('settings');
              }}
              className="cursor-pointer rounded-lg border border-cyan-300/45 bg-[#020b28] px-2 py-1 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/20"
            >
              Panel
            </button>
            <button
              type="button"
              onClick={() => screenShareEngine.stopSharing()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-300/75 bg-rose-500/35 px-2 py-1 text-[11px] font-bold text-white hover:bg-rose-500/55"
            >
              <MonitorStop className="h-3 w-3" />
              <span>Stop</span>
            </button>
          </div>
        </div>
      )}

      {/* Center Stage: Large Glowing Microphone Button + Concentric Rings + Integrated Live Baatchit */}
      <MicrophoneStage
        voiceStatus={effectiveVoiceStatus}
        audioLevel={effectiveAudioLevel}
        aiAudioLevel={effectiveAiAudioLevel}
        ambientMotion={settings.ambientMotion}
        glowIntensity={settings.glowIntensity}
        onToggleVoice={() => void handleToggleVoice()}
        onOpenLiveVoice={handleOpenLiveVoice}
        isLiveBaatchitMode={isLiveBaatchitActive}
        livePhase={livePhase}
        liveMuted={liveMuted}
        onToggleLiveMute={handleToggleLiveMute}
        voiceName={settings.voiceName}
        speakingSpeed={settings.speakingSpeed}
        liveVoiceChoices={LIVE_VOICE_CHOICES}
        onUpdateSettings={handleUpdateSettings}
        liveTranscript={effectiveLiveTranscript}
        aiReply={effectiveAiReply}
        voiceError={effectiveVoiceError}
        quotaLimit={effectiveQuotaLimit}
        launchedApp={launchedApp}
        pendingAction={pendingAction}
        onConfirmPendingAction={() => {
          if (pendingActionRef.current) {
            void executeConfirmedAction(pendingActionRef.current);
          }
        }}
        onCancelPendingAction={() => void cancelPendingAction()}
        onInterruptSpeech={handleInterruptSpeech}
      />

      {/* Compact Floating Mini Music Player Bar (only when streaming outside Settings Music tab) */}
      {musicSnap.currentTrack && activePanel !== 'settings' && (
        <div className="fixed bottom-24 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-cyan-300/55 bg-[#04184a]/92 px-3 py-2 text-white shadow-[0_8px_28px_rgba(0,180,255,0.22)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              setMyAiSection('music');
              setActivePanel('settings');
            }}
            className="h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-cyan-300/40 bg-[#020b28]"
          >
            {musicSnap.currentTrack.artworkUrl ? (
              <img
                src={musicSnap.currentTrack.artworkUrl}
                alt={musicSnap.currentTrack.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-cyan-300">
                <Music className="h-4 w-4" />
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setMyAiSection('music');
              setActivePanel('settings');
            }}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            <p className="truncate text-xs font-semibold text-white">
              {musicSnap.currentTrack.title}
            </p>
            <p className="truncate text-[10px] text-cyan-200/80">
              {musicSnap.currentTrack.artist}
            </p>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void musicEngine.previous()}
              aria-label="Previous song"
              className="cursor-pointer rounded-lg p-1.5 text-cyan-100 hover:bg-cyan-500/25"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void musicEngine.togglePlayPause()}
              aria-label={musicSnap.isPlaying ? 'Pause song' : 'Play song'}
              className="cursor-pointer rounded-xl border border-cyan-300/60 bg-cyan-500/30 p-1.5 text-white hover:bg-cyan-500/50"
            >
              {musicSnap.isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-white" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-white" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void musicEngine.next()}
              aria-label="Next song"
              className="cursor-pointer rounded-lg p-1.5 text-cyan-100 hover:bg-cyan-500/25"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => musicEngine.stop()}
              aria-label="Stop and close mini player"
              className="cursor-pointer rounded-lg p-1 text-sky-200/75 hover:bg-rose-500/20 hover:text-rose-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom Dock: Exactly Three Buttons (History, Settings, Features) */}
      <BottomNav
        activeTab={activePanel}
        onSelectTab={(tab) => handleSelectNav(tab)}
      />

      {/* Clean Interactive Panels for Navigation & My AI */}
      <PanelModal
        activePanel={activePanel}
        onClose={() => setActivePanel(null)}
        myAiSection={myAiSection}
        onSelectMyAiSection={setMyAiSection}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        historyEntries={historyEntries}
        onClearHistory={() => {
          recentTurnsRef.current = [];
          setHistoryEntries([]);
          if (cloudUserRef.current) {
            void clearCloudConversations(cloudUserRef.current.uid).catch((err) => {
              if (err instanceof Error) setFatalFirestoreError(err);
            });
          }
        }}
        micPermission={micPermission}
        cloudUser={cloudUser}
        driveToken={driveToken}
        isSigningIn={isSigningIn}
        authError={authError}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onDriveTokenInvalid={handleDriveTokenInvalid}
        pinnedFiles={pinnedFiles}
        onPinFile={handlePinFile}
        onUnpinFile={handleUnpinFile}
        driveSearchQuery={driveSearchQuery}
        gmailSearchQuery={gmailSearchQuery}
        onSpeakText={handleSpeakText}
        memories={memories}
        selectedMemoryId={selectedMemoryId}
        onSelectMemory={setSelectedMemoryId}
        onAddMemory={handleAddMemory}
        onUpdateMemory={handleUpdateMemory}
        onDeleteMemory={handleDeleteMemory}
        onClearAllMemories={handleClearAllMemories}
        onSaveConversationToMemory={handleSaveConversationToMemory}
        notificationPermission={notificationPermission}
        onRequestReminderNotifications={handleRequestReminderNotifications}
        onRequestNotificationPermission={handleRequestNotificationPermission}
        batteryState={batteryState}
        selectedBatteryApps={selectedBatteryApps}
        onChangeSelectedBatteryApps={setSelectedBatteryApps}
        musicFavorites={musicFavorites}
        musicPlaylists={musicPlaylists}
        musicSearchQuery={musicSearchQuery}
        onToggleMusicFavorite={handleToggleMusicFavorite}
        onCreateMusicPlaylist={handleCreateMusicPlaylist}
        onDeleteMusicPlaylist={handleDeleteMusicPlaylist}
        onAddTrackToPlaylist={handleAddTrackToPlaylist}
        onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
      />
    </main>
  );
}
