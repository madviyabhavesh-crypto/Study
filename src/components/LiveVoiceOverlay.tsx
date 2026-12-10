import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AudioLines,
  ExternalLink,
  Mic,
  MicOff,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { subscribeNativeVoiceForegroundActions } from '../services/androidPhoneControlService';
import { launchAppByVoice } from '../services/appLauncher';
import {
  LiveVoiceSessionClient,
  type LiveVoicePhase,
} from '../services/liveVoiceService';
import type {
  AssistantSettings,
  LaunchedAppInfo,
  QuotaLimitInfo,
  SpeakingSpeed,
  VoiceName,
} from '../types/assistant';

export interface VoiceChoiceItem {
  id: VoiceName;
  label: string;
  shortLabel: string;
  region: 'india' | 'global';
}

export const LIVE_VOICE_CHOICES: VoiceChoiceItem[] = [
  {
    id: 'india-ananya',
    label: 'Ananya · Warm Hindi/English (India)',
    shortLabel: 'Ananya (IN)',
    region: 'india',
  },
  {
    id: 'india-rohan',
    label: 'Rohan · Friendly Hinglish (India)',
    shortLabel: 'Rohan (IN)',
    region: 'india',
  },
  {
    id: 'india-diya',
    label: 'Diya · Expressive Hindi (India)',
    shortLabel: 'Diya (IN)',
    region: 'india',
  },
  {
    id: 'india-aarav',
    label: 'Aarav · Calm & Steady (India)',
    shortLabel: 'Aarav (IN)',
    region: 'india',
  },
  {
    id: 'india-meera',
    label: 'Meera · Clear English/Hindi (India)',
    shortLabel: 'Meera (IN)',
    region: 'india',
  },
  {
    id: 'india-kabir',
    label: 'Kabir · Deep Hindi Voice (India)',
    shortLabel: 'Kabir (IN)',
    region: 'india',
  },
  { id: 'Zephyr', label: 'Zephyr (Warm)', shortLabel: 'Zephyr', region: 'global' },
  { id: 'Puck', label: 'Puck (Friendly)', shortLabel: 'Puck', region: 'global' },
  { id: 'Kore', label: 'Kore (Calm)', shortLabel: 'Kore', region: 'global' },
  { id: 'Aoede', label: 'Aoede (Expressive)', shortLabel: 'Aoede', region: 'global' },
  { id: 'Charon', label: 'Charon (Deep)', shortLabel: 'Charon', region: 'global' },
  { id: 'Fenrir', label: 'Fenrir (Crisp)', shortLabel: 'Fenrir', region: 'global' },
];

export function getVoiceShortLabel(voiceName: VoiceName): string {
  const match = LIVE_VOICE_CHOICES.find((choice) => choice.id === voiceName);
  return match ? match.shortLabel : voiceName;
}

interface LiveVoiceOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  speakingSpeed: SpeakingSpeed;
  voiceName: VoiceName;
  voiceLanguage: AssistantSettings['voiceLanguage'];
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  recentContext?: string;
  onRecordTurn?: (userText: string, replyText: string) => void;
}

export const LiveVoiceOverlay: React.FC<LiveVoiceOverlayProps> = ({
  isOpen,
  onClose,
  speakingSpeed,
  voiceName,
  voiceLanguage,
  onUpdateSettings,
  recentContext,
  onRecordTurn,
}) => {
  const [phase, setPhase] = useState<LiveVoicePhase>('idle');
  const [userLevel, setUserLevel] = useState<number>(0);
  const [aiLevel, setAiLevel] = useState<number>(0);
  const [inputTranscript, setInputTranscript] = useState<string>('');
  const [outputTranscript, setOutputTranscript] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quotaLimit, setQuotaLimit] = useState<QuotaLimitInfo | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState<boolean>(false);
  const [launchedApp, setLaunchedApp] = useState<LaunchedAppInfo | null>(null);

  const clientRef = useRef<LiveVoiceSessionClient | null>(null);
  const turnBufferRef = useRef<{ user: string; ai: string; completed: boolean }>({
    user: '',
    ai: '',
    completed: false,
  });
  const onRecordTurnRef = useRef(onRecordTurn);
  onRecordTurnRef.current = onRecordTurn;
  const recentContextRef = useRef(recentContext);
  recentContextRef.current = recentContext;
  const quotaLimitRef = useRef(quotaLimit);
  quotaLimitRef.current = quotaLimit;
  const speakingSpeedRef = useRef(speakingSpeed);
  speakingSpeedRef.current = speakingSpeed;
  const voiceNameRef = useRef(voiceName);
  voiceNameRef.current = voiceName;
  const voiceLanguageRef = useRef(voiceLanguage);
  voiceLanguageRef.current = voiceLanguage;

  const isSessionActive =
    phase === 'connecting' ||
    phase === 'reconnecting' ||
    phase === 'listening' ||
    phase === 'speaking';
  const isSessionActiveRef = useRef(isSessionActive);
  isSessionActiveRef.current = isSessionActive;

  const stopSession = useCallback(() => {
    clientRef.current?.disconnect();
    setUserLevel(0);
    setAiLevel(0);
    setIsMuted(false);
    setPhase('idle');
  }, []);

  const startSession = useCallback(() => {
    const activeQuota = quotaLimitRef.current;
    if (activeQuota && Date.now() < activeQuota.retryAt) {
      return;
    }
    setErrorMsg(null);
    setQuotaLimit(null);
    setInputTranscript('');
    setOutputTranscript('');
    setLaunchedApp(null);
    setUserLevel(0);
    setAiLevel(0);
    setIsMuted(false);
    setPhase('connecting');
    turnBufferRef.current = { user: '', ai: '', completed: false };

    if (!clientRef.current) {
      clientRef.current = new LiveVoiceSessionClient();
    }

    void clientRef.current.connect(
      {
        onPhaseChange: (nextPhase) => setPhase(nextPhase),
        onUserLevel: (lvl) => setUserLevel(lvl),
        onAiLevel: (lvl) => setAiLevel(lvl),
        onInputTranscript: (txt) => {
          if (turnBufferRef.current.completed || turnBufferRef.current.ai) {
            turnBufferRef.current = { user: txt, ai: '', completed: false };
            setInputTranscript(txt);
            setOutputTranscript('');
          } else {
            const combined = turnBufferRef.current.user
              ? `${turnBufferRef.current.user} ${txt}`.trim()
              : txt;
            turnBufferRef.current.user = combined;
            setInputTranscript(combined);
          }
        },
        onOutputTranscript: (txt) => {
          turnBufferRef.current.completed = false;
          const combined = turnBufferRef.current.ai
            ? `${turnBufferRef.current.ai} ${txt}`.trim()
            : txt;
          turnBufferRef.current.ai = combined;
          setOutputTranscript(combined);
        },
        onTurnComplete: () => {
          const { user, ai, completed } = turnBufferRef.current;
          if (!completed && (user.trim() || ai.trim())) {
            turnBufferRef.current.completed = true;
            if (user.trim() && ai.trim()) {
              onRecordTurnRef.current?.(user.trim(), ai.trim());
            }
          }
        },
        onOpenApp: (appName, searchQuery) => {
          const info = launchAppByVoice(appName, searchQuery);
          if (info) {
            setLaunchedApp(info);
          }
        },
        onError: (msg, quotaInfo) => {
          setErrorMsg(msg);
          if (quotaInfo) {
            setQuotaLimit(quotaInfo);
          }
        },
      },
      {
        speakingSpeed: speakingSpeedRef.current,
        voiceName: voiceNameRef.current,
        voiceLanguage: voiceLanguageRef.current,
        recentContext: recentContextRef.current,
        getRecentContext: () => recentContextRef.current || '',
      }
    );
  }, []);

  useEffect(() => {
    if (!quotaLimit) return;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((quotaLimit.retryAt - Date.now()) / 1000);
      if (remaining <= 0) {
        setQuotaLimit(null);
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

  useEffect(() => {
    if (!isOpen) {
      clientRef.current?.disconnect();
      setPhase('idle');
      return;
    }

    startSession();

    return () => {
      clientRef.current?.disconnect();
    };
  }, [isOpen, startSession]);

  // Apply updated voice/speed/locale immediately if session is already running
  const prevVoicePrefsRef = useRef({ speakingSpeed, voiceName, voiceLanguage });
  useEffect(() => {
    const prev = prevVoicePrefsRef.current;
    const changed =
      prev.speakingSpeed !== speakingSpeed ||
      prev.voiceName !== voiceName ||
      prev.voiceLanguage !== voiceLanguage;
    prevVoicePrefsRef.current = { speakingSpeed, voiceName, voiceLanguage };
    if (changed && isOpen && isSessionActiveRef.current) {
      startSession();
    }
  }, [isOpen, speakingSpeed, voiceLanguage, voiceName, startSession]);

  // Keep voice active in background / screen lock; resume or restore safely when app wakes or network recovers
  useEffect(() => {
    const handleResumeCheck = () => {
      if (clientRef.current?.isActive()) {
        clientRef.current.ensureBackgroundContinuity();
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        handleResumeCheck();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleResumeCheck);
    window.addEventListener('online', handleResumeCheck);
    const unsubFg = subscribeNativeVoiceForegroundActions((action) => {
      if (!clientRef.current?.isActive()) return;
      if (action === 'stop') {
        stopSession();
      } else if (action === 'mute') {
        setIsMuted(true);
        clientRef.current?.setMuted(true);
      } else if (action === 'unmute') {
        setIsMuted(false);
        clientRef.current?.setMuted(false);
      } else if (action === 'resume') {
        clientRef.current?.ensureBackgroundContinuity();
      }
    });
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleResumeCheck);
      window.removeEventListener('online', handleResumeCheck);
      unsubFg();
    };
  }, [stopSession]);

  const handleSingleMicToggle = () => {
    if (isSessionActive) {
      stopSession();
    } else {
      startSession();
    }
  };

  const handleToggleMute = () => {
    if (!isSessionActive) return;
    const next = !isMuted;
    setIsMuted(next);
    clientRef.current?.setMuted(next);
  };

  const handleClose = () => {
    stopSession();
    onClose();
  };

  const activeEnergy = phase === 'speaking' ? aiLevel : userLevel;
  const orbScale =
    phase === 'connecting' || phase === 'reconnecting'
      ? 0.96
      : phase === 'idle' || phase === 'error'
        ? 0.94
        : 1 + Math.min(0.24, activeEnergy * 0.32);

  const phaseText = (() => {
    switch (phase) {
      case 'connecting':
        return 'Connecting Live Voice...';
      case 'reconnecting':
        return 'Reconnecting Live Voice...';
      case 'speaking':
        return `${getVoiceShortLabel(voiceName)} Speaking`;
      case 'error':
        return 'Live Voice Disconnected';
      case 'idle':
        return 'Voice Stopped · Tap Mic to Start';
      case 'listening':
      default:
        return isMuted ? 'Microphone Muted' : 'Listening Live (Hindi & English)';
    }
  })();

  const quotaWaitBlocked = Boolean(quotaLimit && quotaLimit.retryAfterSeconds > 0);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="live-voice-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-label="Live Voice Conversation"
          className="fixed inset-0 z-50 flex flex-col justify-between bg-gradient-to-b from-[#020924]/98 via-[#031342]/97 to-[#010618]/99 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] text-white backdrop-blur-xl"
        >
          {/* Top Bar */}
          <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-300/50 bg-cyan-500/20 text-cyan-200">
                <AudioLines className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display truncate text-base font-bold tracking-wide text-white">
                  Live Baatchit
                </h2>
                <p className="truncate text-xs text-cyan-200/80">{phaseText}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setShowVoiceSettings((v) => !v)}
                aria-label="Voice and speed settings"
                aria-expanded={showVoiceSettings}
                className={`flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  showVoiceSettings
                    ? 'border-cyan-300 bg-cyan-500/30 text-white'
                    : 'border-cyan-400/35 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/25'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{getVoiceShortLabel(voiceName)}</span>
              </button>

              <button
                type="button"
                onClick={handleClose}
                aria-label="Close Live Voice"
                className="flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-100 transition-colors hover:bg-cyan-500/25 focus-visible:outline-2 focus-visible:outline-cyan-300"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Inline Voice Selection & Speech Speed Bar */}
          {showVoiceSettings && (
            <div className="mx-auto mt-2 w-full max-w-lg rounded-2xl border border-cyan-300/40 bg-[#051a4e]/90 p-3.5 shadow-lg">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="live-voice-select"
                    className="block text-[11px] font-semibold text-cyan-200"
                  >
                    AI Voice
                  </label>
                  <select
                    id="live-voice-select"
                    value={voiceName}
                    onChange={(e) =>
                      onUpdateSettings({ voiceName: e.target.value as VoiceName })
                    }
                    className="mt-1 w-full rounded-xl border border-cyan-400/35 bg-[#020b28] px-2.5 py-2 text-xs font-medium text-white focus:outline-2 focus:outline-cyan-400"
                  >
                    <optgroup label="India (Hindi & English)">
                      {LIVE_VOICE_CHOICES.filter((v) => v.region === 'india').map(
                        (v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        )
                      )}
                    </optgroup>
                    <optgroup label="Global Voices">
                      {LIVE_VOICE_CHOICES.filter((v) => v.region === 'global').map(
                        (v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        )
                      )}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-cyan-200">
                    Speech Speed
                  </span>
                  <div className="mt-1 grid grid-cols-4 gap-1 rounded-xl border border-cyan-400/30 bg-[#020b28] p-1">
                    {(
                      [
                        { id: 'slow', label: 'Slow' },
                        { id: 'normal', label: '1x' },
                        { id: 'fast', label: 'Fast' },
                        { id: 'very_fast', label: '1.5x' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ speakingSpeed: opt.id })}
                        className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-semibold transition-colors ${
                          speakingSpeed === opt.id
                            ? 'bg-cyan-500/35 text-cyan-100'
                            : 'text-sky-200/70 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Center Dynamic Voice Orb */}
          <div className="mx-auto flex w-full max-w-md flex-col items-center justify-center">
            <div className="relative flex h-56 w-56 items-center justify-center sm:h-68 sm:w-68">
              <div
                className="pointer-events-none absolute inset-0 rounded-full transition-transform duration-100"
                style={{
                  transform: `scale(${1 + activeEnergy * 0.28})`,
                  background:
                    phase === 'speaking'
                      ? 'radial-gradient(circle, rgba(34, 211, 238, 0.38) 0%, rgba(0, 110, 255, 0.16) 55%, transparent 75%)'
                      : 'radial-gradient(circle, rgba(56, 189, 248, 0.28) 0%, rgba(0, 85, 255, 0.12) 55%, transparent 75%)',
                }}
                aria-hidden="true"
              />

              <div
                className="pointer-events-none absolute inset-5 rounded-full border border-cyan-300/40"
                style={{
                  transform: `scale(${1 + activeEnergy * 0.14})`,
                  boxShadow: '0 0 32px rgba(0, 212, 255, 0.28)',
                }}
                aria-hidden="true"
              />

              <div
                style={{
                  transform: `scale(${orbScale})`,
                  background:
                    phase === 'speaking'
                      ? 'radial-gradient(circle at 38% 35%, #a5f3fc 0%, #0ea5e9 35%, #1d4ed8 72%, #091e5e 100%)'
                      : isSessionActive
                        ? 'radial-gradient(circle at 38% 35%, #7dd3fc 0%, #0284c7 40%, #1e3a8a 76%, #05133b 100%)'
                        : 'radial-gradient(circle at 38% 35%, #38bdf8 0%, #0369a1 40%, #172554 78%, #02081f 100%)',
                }}
                className="mic-orb-active-glow relative flex h-40 w-40 items-center justify-center rounded-full border-2 border-cyan-100/80 transition-transform duration-75 sm:h-46 sm:w-46"
              >
                <span
                  className="pointer-events-none absolute inset-3 rounded-full border border-white/25"
                  aria-hidden="true"
                />
                <AudioLines
                  className="h-14 w-14 text-white/95 drop-shadow-[0_0_16px_rgba(255,255,255,0.8)] sm:h-16 sm:w-16"
                  strokeWidth={2}
                />
              </div>
            </div>

            {/* Live Transcripts / Error Feedback */}
            <div className="mt-3 min-h-[76px] w-full space-y-2 text-center">
              {errorMsg ? (
                <div className="space-y-2 rounded-2xl border border-amber-300/40 bg-[#051a4e]/80 px-4 py-3">
                  {quotaLimit && (
                    <p className="text-[11px] font-semibold tracking-wide text-cyan-200 uppercase">
                      Quota Limit Reached: {quotaLimit.quotaLabel}
                    </p>
                  )}
                  <p className="text-xs font-medium text-amber-200 sm:text-sm">
                    {errorMsg}
                  </p>
                </div>
              ) : (
                <>
                  {inputTranscript && (
                    <p className="text-sm font-medium text-cyan-200">
                      “{inputTranscript}”
                    </p>
                  )}
                  {outputTranscript && (
                    <p className="text-sm leading-relaxed text-white/95">
                      {outputTranscript}
                    </p>
                  )}
                  {!inputTranscript && !outputTranscript && (
                    <p className="text-xs text-sky-200/80 sm:text-sm">
                      {phase === 'connecting' || phase === 'reconnecting'
                        ? 'Setting up real-time audio...'
                        : phase === 'idle'
                          ? 'Microphone is off. Tap the microphone button below to talk.'
                          : 'Speak naturally in Hindi or English — tap mic anytime to stop'}
                    </p>
                  )}
                  {launchedApp && (
                    <div className="pt-2">
                      <a
                        href={launchedApp.webUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-cyan-300/60 bg-cyan-500/20 px-3.5 py-1.5 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/35"
                      >
                        <span>Open {launchedApp.displayName}</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Single Primary Start/Stop Microphone Control + Optional Mute */}
          <div className="mx-auto flex w-full max-w-sm flex-col items-center gap-2.5">
            <div className="flex items-center justify-center gap-5">
              {isSessionActive && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-pressed={isMuted}
                  className={`flex min-h-[48px] min-w-[48px] cursor-pointer items-center justify-center rounded-full border transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-300 ${
                    isMuted
                      ? 'border-amber-300/70 bg-amber-500/25 text-amber-100'
                      : 'border-cyan-300/50 bg-[#072160]/80 text-cyan-100 hover:bg-[#0a2b7a]'
                  }`}
                >
                  {isMuted ? (
                    <VolumeX className="h-5 w-5" />
                  ) : (
                    <Volume2 className="h-5 w-5" />
                  )}
                </button>
              )}

              <button
                type="button"
                disabled={!isSessionActive && quotaWaitBlocked}
                onClick={handleSingleMicToggle}
                aria-label={
                  isSessionActive
                    ? 'Stop Live Voice conversation'
                    : 'Start Live Voice conversation'
                }
                aria-pressed={isSessionActive}
                className={`flex min-h-[68px] min-w-[68px] cursor-pointer items-center justify-center rounded-full border-2 text-white transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-55 ${
                  isSessionActive
                    ? 'border-rose-200/85 bg-rose-600/90 shadow-[0_0_26px_rgba(225,29,72,0.55)] hover:bg-rose-500'
                    : 'border-cyan-200/90 bg-gradient-to-b from-cyan-500 to-blue-700 shadow-[0_0_26px_rgba(34,211,238,0.5)] hover:brightness-110'
                }`}
              >
                {isSessionActive ? (
                  <MicOff className="h-7 w-7" />
                ) : (
                  <Mic className="h-7 w-7" />
                )}
              </button>
            </div>

            <span className="text-xs font-medium text-sky-200/80">
              {isSessionActive
                ? 'Tap mic to stop'
                : quotaWaitBlocked && quotaLimit
                  ? `Wait ${quotaLimit.retryAfterSeconds}s`
                  : 'Tap mic to start'}
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
