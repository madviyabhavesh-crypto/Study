import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  Check,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LiveVoicePhase } from '../services/liveVoiceService';
import {
  getVoiceShortLabel,
  type VoiceChoiceItem,
} from './LiveVoiceOverlay';
import type {
  AssistantSettings,
  LaunchedAppInfo,
  PendingAppAction,
  QuotaLimitInfo,
  SpeakingSpeed,
  VoiceCaptureStatus,
  VoiceName,
} from '../types/assistant';

interface MicrophoneStageProps {
  voiceStatus: VoiceCaptureStatus;
  audioLevel: number;
  aiAudioLevel?: number;
  ambientMotion: boolean;
  glowIntensity: 'standard' | 'high';
  onToggleVoice: () => void;
  onOpenLiveVoice?: () => void;
  isLiveBaatchitMode?: boolean;
  livePhase?: LiveVoicePhase;
  liveMuted?: boolean;
  onToggleLiveMute?: () => void;
  voiceName?: VoiceName;
  speakingSpeed?: SpeakingSpeed;
  liveVoiceChoices?: VoiceChoiceItem[];
  onUpdateSettings?: (next: Partial<AssistantSettings>) => void;
  liveTranscript: string;
  aiReply: string;
  voiceError: string | null;
  quotaLimit?: QuotaLimitInfo | null;
  launchedApp: LaunchedAppInfo | null;
  pendingAction: PendingAppAction | null;
  onConfirmPendingAction: () => void;
  onCancelPendingAction: () => void;
  onInterruptSpeech: () => void;
}

// Reference 7-bar signature soundwave ratios inside the glowing center orb
const BASE_WAVE_BARS = [0.22, 0.56, 0.34, 0.92, 0.58, 0.38, 0.18];

export const MicrophoneStage: React.FC<MicrophoneStageProps> = ({
  voiceStatus,
  audioLevel,
  aiAudioLevel = 0,
  ambientMotion,
  glowIntensity,
  onToggleVoice,
  onOpenLiveVoice,
  isLiveBaatchitMode = false,
  livePhase = 'idle',
  liveMuted = false,
  onToggleLiveMute,
  voiceName = 'Zephyr',
  speakingSpeed = 'normal',
  liveVoiceChoices = [],
  onUpdateSettings,
  liveTranscript,
  aiReply,
  voiceError,
  quotaLimit,
  launchedApp,
  pendingAction,
  onConfirmPendingAction,
  onCancelPendingAction,
  onInterruptSpeech,
}) => {
  const isListening = voiceStatus === 'listening';
  const isProcessing = voiceStatus === 'processing';
  const isSpeaking = voiceStatus === 'speaking';
  const isRequesting = voiceStatus === 'requesting_permission';
  const isDisconnected = voiceStatus === 'disconnected';
  const isDenied = voiceStatus === 'permission_denied';
  const isError = voiceStatus === 'error';

  const isActive =
    isListening || isProcessing || isSpeaking || isRequesting;

  const [waveTick, setWaveTick] = useState<number>(0);
  const [showLiveSettings, setShowLiveSettings] = useState<boolean>(false);

  // Smooth 60fps animation phase only while voice wave is actively animating
  useEffect(() => {
    if (!isActive) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setWaveTick((now - start) / 1000);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isActive]);

  const activeEnergy = isSpeaking
    ? Math.max(0.22, aiAudioLevel)
    : isListening
      ? Math.max(0.14, audioLevel)
      : isProcessing || isRequesting
        ? 0.32
        : 0;

  const dynamicScale = isListening
    ? 1 + Math.min(0.12, audioLevel * 0.18)
    : isSpeaking
      ? 1 + Math.min(0.11, aiAudioLevel * 0.16)
      : 1;

  // Compute responsive heights (0.14..1.0) for each of the 7 waveform bars inside the orb
  const waveBars = BASE_WAVE_BARS.map((baseHeight, idx) => {
    if (!isActive) {
      return baseHeight;
    }
    const centerWeight = 1 - Math.abs(idx - 3) * 0.14;
    if (isProcessing || isRequesting) {
      const ripple = 0.5 + 0.5 * Math.sin(waveTick * 5.2 - idx * 0.72);
      return Math.min(0.95, Math.max(0.2, 0.24 + ripple * 0.55 * centerWeight));
    }
    const speed = isSpeaking ? 9.5 : 7.8;
    const osc1 = Math.sin(waveTick * speed + idx * 0.95);
    const osc2 = Math.cos(waveTick * (speed * 0.62) - idx * 1.35);
    const waveShape = 0.5 + 0.32 * osc1 + 0.18 * osc2;
    const reactive =
      0.18 + activeEnergy * (0.48 + waveShape * 0.52) * centerWeight;
    return Math.min(1, Math.max(0.16, reactive));
  });

  const statusBadge = (() => {
    if (isLiveBaatchitMode) {
      if (livePhase === 'connecting') {
        return {
          label: 'Live Baatchit · Connecting',
          dotClass: 'bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)] animate-pulse',
          borderClass: 'border-sky-300/70 text-sky-100',
        };
      }
      if (livePhase === 'reconnecting') {
        return {
          label: 'Live Baatchit · Reconnecting',
          dotClass: 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.85)] animate-pulse',
          borderClass: 'border-amber-300/65 text-amber-100',
        };
      }
      if (livePhase === 'speaking') {
        return {
          label: `Live Baatchit · ${getVoiceShortLabel(voiceName)} Speaking`,
          dotClass: 'bg-cyan-200 shadow-[0_0_10px_rgba(165,243,252,0.95)] animate-pulse',
          borderClass: 'border-cyan-200/85 text-white',
        };
      }
      if (liveMuted) {
        return {
          label: 'Live Baatchit · Muted',
          dotClass: 'bg-amber-300',
          borderClass: 'border-amber-300/70 text-amber-100',
        };
      }
      return {
        label: 'Live Baatchit · Listening',
        dotClass: 'bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.95)] animate-pulse',
        borderClass: 'border-cyan-300/75 text-cyan-100',
      };
    }

    switch (voiceStatus) {
      case 'listening':
        return {
          label: 'Listening',
          dotClass: 'bg-emerald-300 shadow-[0_0_10px_rgba(110,231,183,0.95)] animate-pulse',
          borderClass: 'border-cyan-300/75 text-cyan-100',
        };
      case 'speaking':
        return {
          label: 'Speaking',
          dotClass: 'bg-cyan-200 shadow-[0_0_10px_rgba(165,243,252,0.95)] animate-pulse',
          borderClass: 'border-cyan-200/85 text-white',
        };
      case 'processing':
        return {
          label: 'Thinking',
          dotClass: 'bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.85)] animate-pulse',
          borderClass: 'border-sky-300/70 text-sky-100',
        };
      case 'requesting_permission':
        return {
          label: 'Allow Microphone',
          dotClass: 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.85)] animate-pulse',
          borderClass: 'border-amber-300/65 text-amber-100',
        };
      case 'disconnected':
        return {
          label: 'Disconnected',
          dotClass: 'bg-slate-400',
          borderClass: 'border-sky-400/50 text-sky-200',
        };
      case 'permission_denied':
        return {
          label: 'Disconnected · Mic Blocked',
          dotClass: 'bg-amber-400',
          borderClass: 'border-amber-300/70 text-amber-100',
        };
      case 'error':
        return {
          label: 'Disconnected',
          dotClass: 'bg-rose-400',
          borderClass: 'border-rose-300/65 text-rose-100',
        };
      case 'idle':
      default:
        return null;
    }
  })();

  const ctaTitle = (() => {
    if (isLiveBaatchitMode) {
      if (livePhase === 'connecting') return 'Connecting...';
      if (livePhase === 'reconnecting') return 'Reconnecting...';
      if (livePhase === 'speaking') return `${getVoiceShortLabel(voiceName)} Speaking`;
      return liveMuted ? 'Live Muted' : 'Listening...';
    }
    switch (voiceStatus) {
      case 'requesting_permission':
        return 'Allow Microphone...';
      case 'listening':
        return 'Listening...';
      case 'processing':
        return 'Thinking...';
      case 'speaking':
        return 'Speaking...';
      case 'permission_denied':
        return 'Allow Mic Access';
      case 'error':
        return 'Tap to Retry';
      case 'disconnected':
      case 'idle':
      default:
        return 'Live Baatchit';
    }
  })();

  const ctaSubtitle = (() => {
    if (isLiveBaatchitMode) {
      return 'Live Baatchit · Tap orb to stop';
    }
    switch (voiceStatus) {
      case 'requesting_permission':
        return 'Confirm microphone prompt';
      case 'listening':
        return 'Speak now · Tap to stop';
      case 'processing':
        return 'Bhavesh AI · Tap to stop';
      case 'speaking':
        return 'AI speaking · Tap to stop';
      case 'disconnected':
        return 'Disconnected · Tap to reconnect';
      case 'permission_denied':
        return 'Grant mic access & tap retry';
      case 'error':
        return 'Disconnected · Tap to retry';
      case 'idle':
      default:
        return 'Tap mic for two-way live voice';
    }
  })();

  const showFloatingCard =
    isLiveBaatchitMode ||
    Boolean(voiceError) ||
    Boolean(liveTranscript) ||
    Boolean(aiReply) ||
    Boolean(launchedApp) ||
    Boolean(pendingAction) ||
    isListening ||
    isSpeaking ||
    isRequesting;

  return (
    <section
      aria-label="Voice Assistant Microphone"
      className="relative z-10 flex flex-1 flex-col items-center justify-end pb-4 sm:pb-6"
    >
      {/* Floating Live Speech Recognition, Live Baatchit Controls, AI Reply & Confirmations */}
      {showFloatingCard && (
        <div className="mb-3.5 w-full max-w-md px-4 sm:mb-4">
          <div className="neon-box-glow rounded-2xl border border-cyan-300/55 bg-[#041442]/88 px-4 py-2.5 text-center backdrop-blur-md">
            {isLiveBaatchitMode && (
              <div className="mb-2 flex items-center justify-between gap-2 border-b border-cyan-400/20 pb-2">
                <div className="flex items-center gap-2 text-left">
                  <AudioLines className="h-4 w-4 text-cyan-300" />
                  <span className="font-display text-xs font-bold tracking-wide text-cyan-100">
                    Live Baatchit
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {onToggleLiveMute && (
                    <button
                      type="button"
                      onClick={onToggleLiveMute}
                      aria-label={liveMuted ? 'Unmute microphone' : 'Mute microphone'}
                      aria-pressed={liveMuted}
                      className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                        liveMuted
                          ? 'border-amber-300/70 bg-amber-500/25 text-amber-100'
                          : 'border-cyan-400/35 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/30'
                      }`}
                    >
                      {liveMuted ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>{liveMuted ? 'Muted' : 'Mute'}</span>
                    </button>
                  )}
                  {onUpdateSettings && liveVoiceChoices.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowLiveSettings((v) => !v)}
                      aria-label="Live Baatchit voice and speed settings"
                      aria-expanded={showLiveSettings}
                      className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors ${
                        showLiveSettings
                          ? 'border-cyan-300 bg-cyan-500/35 text-white'
                          : 'border-cyan-400/35 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/30'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>{getVoiceShortLabel(voiceName)}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {isLiveBaatchitMode && showLiveSettings && onUpdateSettings && liveVoiceChoices.length > 0 && (
              <div className="mb-2.5 grid grid-cols-1 gap-2 rounded-xl border border-cyan-400/30 bg-[#020b28]/90 p-2.5 text-left sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="home-live-voice-select"
                    className="block text-[10px] font-semibold text-cyan-200"
                  >
                    AI Voice
                  </label>
                  <select
                    id="home-live-voice-select"
                    value={voiceName}
                    onChange={(e) =>
                      onUpdateSettings({ voiceName: e.target.value as VoiceName })
                    }
                    className="mt-1 w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2 py-1.5 text-[11px] font-medium text-white focus:outline-2 focus:outline-cyan-400"
                  >
                    <optgroup label="India (Hindi & English)">
                      {liveVoiceChoices
                        .filter((v) => v.region === 'india')
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Global Voices">
                      {liveVoiceChoices
                        .filter((v) => v.region === 'global')
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                    </optgroup>
                  </select>
                </div>
                <div>
                  <span className="block text-[10px] font-semibold text-cyan-200">
                    Speech Speed
                  </span>
                  <div className="mt-1 grid grid-cols-4 gap-1 rounded-lg border border-cyan-400/30 bg-[#041645] p-0.5">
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
                        className={`cursor-pointer rounded-md py-1 text-[10px] font-semibold transition-colors ${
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
            )}

            {voiceError ? (
              <div className="space-y-1">
                {quotaLimit && (
                  <p className="text-[11px] font-semibold tracking-wide text-cyan-200 uppercase">
                    Quota Limit Reached: {quotaLimit.quotaLabel} · Wait{' '}
                    {quotaLimit.retryAfterSeconds >= 3600
                      ? `${Math.floor(quotaLimit.retryAfterSeconds / 3600)}h ${Math.floor((quotaLimit.retryAfterSeconds % 3600) / 60)}m`
                      : quotaLimit.retryAfterSeconds >= 60
                        ? `${Math.floor(quotaLimit.retryAfterSeconds / 60)}m ${quotaLimit.retryAfterSeconds % 60}s`
                        : `${quotaLimit.retryAfterSeconds}s`}
                  </p>
                )}
                <p className="text-xs font-medium text-amber-200 sm:text-sm">
                  {voiceError}
                </p>
                {isDenied && (
                  <p className="text-[11px] leading-relaxed text-sky-200/85">
                    Enable Microphone access in browser site settings, then tap the center orb.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                {liveTranscript && (
                  <p className="text-xs font-medium text-cyan-200 sm:text-sm">
                    “{liveTranscript}”
                  </p>
                )}
                {aiReply && (
                  <p className="text-xs leading-relaxed font-semibold text-white sm:text-sm">
                    {aiReply}
                  </p>
                )}
                {!liveTranscript && !aiReply && isLiveBaatchitMode && (
                  <p className="text-xs font-medium text-sky-100/90 sm:text-sm">
                    {livePhase === 'connecting' || livePhase === 'reconnecting'
                      ? 'Setting up real-time Hindi & English audio...'
                      : 'Speak naturally in Hindi or English — two-way live voice is active'}
                  </p>
                )}
                {!liveTranscript && !aiReply && !isLiveBaatchitMode && isListening && (
                  <p className="text-xs font-medium text-sky-100/90 sm:text-sm">
                    Listening in Hindi & English... speak naturally
                  </p>
                )}
                {!liveTranscript && !aiReply && isRequesting && (
                  <p className="text-xs font-medium text-sky-100/90 sm:text-sm">
                    Requesting microphone permission...
                  </p>
                )}
                {pendingAction && (
                  <div className="flex items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onConfirmPendingAction}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/80 bg-cyan-500/30 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cyan-500/45 active:scale-95"
                    >
                      <Check className="h-3.5 w-3.5 text-cyan-200" />
                      <span>Confirm</span>
                    </button>
                    <button
                      type="button"
                      onClick={onCancelPendingAction}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-rose-300/50 bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-100 transition-colors hover:bg-rose-500/35 active:scale-95"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  </div>
                )}
                {isSpeaking && !pendingAction && !isLiveBaatchitMode && (
                  <div className="pt-0.5">
                    <button
                      type="button"
                      onClick={onInterruptSpeech}
                      className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/60 bg-cyan-500/20 px-3.5 py-1 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/35 active:scale-95"
                    >
                      <Mic className="h-3.5 w-3.5 text-cyan-200" />
                      <span>Interrupt & Speak</span>
                    </button>
                  </div>
                )}
                {launchedApp && (
                  <div className="pt-0.5">
                    <a
                      href={launchedApp.webUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-cyan-300/60 bg-cyan-500/20 px-3 py-1 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/35"
                    >
                      <span>Open {launchedApp.displayName}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clear Voice State Indicator (Listening / Speaking / Disconnected) */}
      {statusBadge && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-2.5 inline-flex items-center gap-2 rounded-full border bg-[#03133d]/85 px-3.5 py-1 text-xs font-semibold tracking-wide backdrop-blur-md ${statusBadge.borderClass}`}
        >
          <span className={`h-2 w-2 rounded-full ${statusBadge.dotClass}`} />
          <span>{statusBadge.label}</span>
        </div>
      )}

      {/* Center Stage: Single Glowing Waveform Orb + Concentric Rings + Single "Tap to Talk" CTA */}
      <div className="relative flex w-full max-w-[460px] flex-col items-center justify-center px-4">
        {/* 3D Perspective Concentric Neon Rings Beneath Orb */}
        <div
          className="pointer-events-none absolute top-[92px] left-1/2 h-36 w-[92%] -translate-x-1/2 sm:top-[110px] sm:h-40"
          aria-hidden="true"
        >
          {/* Outer Ring 3 */}
          <div
            className="absolute inset-x-0 bottom-0 h-28 rounded-[50%] border border-cyan-400/50"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0, 175, 255, 0.22) 0%, rgba(0, 65, 185, 0.14) 55%, transparent 78%)',
              boxShadow:
                glowIntensity === 'high'
                  ? '0 0 34px rgba(0, 195, 255, 0.48), inset 0 0 28px rgba(0, 210, 255, 0.25)'
                  : '0 0 22px rgba(0, 195, 255, 0.35), inset 0 0 18px rgba(0, 210, 255, 0.18)',
            }}
          />
          {/* Middle Ring 2 */}
          <div
            className="absolute inset-x-[11%] bottom-3 h-20 rounded-[50%] border-[1.5px] border-cyan-300/70"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0, 212, 255, 0.28) 0%, rgba(0, 102, 255, 0.12) 65%, transparent 88%)',
              boxShadow: '0 0 24px rgba(34, 211, 238, 0.48)',
            }}
          />
          {/* Inner Ring 1 */}
          <div
            className="absolute inset-x-[23%] bottom-6 h-12 rounded-[50%] border-2 border-cyan-200/85"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(125, 240, 255, 0.4) 0%, rgba(0, 140, 255, 0.18) 70%, transparent 95%)',
              boxShadow: '0 0 28px rgba(56, 235, 255, 0.72)',
            }}
          />
          {/* Bright Center Reflection Hotspot */}
          <div
            className="absolute bottom-7 left-1/2 h-5 w-28 -translate-x-1/2 rounded-full blur-md"
            style={{
              background: 'rgba(165, 243, 252, 0.78)',
            }}
          />
        </div>

        {/* Single Central Glowing Orb with Integrated Live Voice Waveform */}
        <div className="relative flex items-center justify-center">
          {/* Active Listening / Speaking Expanding Pulse Rings */}
          {(isListening || isSpeaking) && ambientMotion && (
            <>
              <span
                className="animate-ring-expand pointer-events-none absolute -inset-2.5 rounded-full border-2 border-cyan-300/85"
                aria-hidden="true"
              />
              <span
                className="animate-ring-expand pointer-events-none absolute -inset-2.5 rounded-full border border-sky-300/65"
                style={{ animationDelay: '0.85s' }}
                aria-hidden="true"
              />
            </>
          )}

          {/* Main Interactive Glowing Waveform Microphone Button (Direct Live Baatchit) */}
          <button
            type="button"
            onClick={onOpenLiveVoice ?? onToggleVoice}
            aria-label={
              isActive
                ? 'Stop Live Baatchit voice conversation'
                : 'Start Live Baatchit voice conversation'
            }
            aria-pressed={isActive}
            style={{
              transform: `scale(${dynamicScale})`,
              background: isSpeaking
                ? 'radial-gradient(circle at 50% 42%, #38e8ff 0%, #0ea5e9 44%, #0249b5 80%, #01216e 100%)'
                : isActive
                  ? 'radial-gradient(circle at 50% 42%, #2dd4ff 0%, #0284ff 48%, #003cb8 82%, #001a66 100%)'
                  : 'radial-gradient(circle at 50% 42%, #22c8ff 0%, #0077ff 46%, #0039ad 80%, #001863 100%)',
            }}
            className={`group relative flex h-36 w-36 cursor-pointer items-center justify-center rounded-full border-[3.5px] border-[#c8f7ff] transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 sm:h-42 sm:w-42 ${
              isActive ? 'mic-orb-active-glow' : 'mic-orb-glow hover:border-white'
            }`}
          >
            {/* Inner Glass Rim Highlight */}
            <span
              className="pointer-events-none absolute inset-2 rounded-full border border-cyan-100/40"
              aria-hidden="true"
            />
            <span
              className="pointer-events-none absolute inset-x-7 top-2.5 h-6 rounded-full bg-gradient-to-b from-white/30 to-transparent blur-[1px]"
              aria-hidden="true"
            />

            {/* Animated 7-Bar Audio Waveform Inside Center Orb */}
            <div
              className={`relative flex h-16 items-center justify-center gap-1.5 sm:h-20 sm:gap-2 ${
                isDenied || isError ? 'opacity-65' : ''
              }`}
              aria-hidden="true"
            >
              {waveBars.map((ratio, idx) => (
                <span
                  key={idx}
                  className={`w-1.5 rounded-full transition-[height] duration-75 sm:w-2 ${
                    isDenied || isError
                      ? 'bg-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.65)]'
                      : isSpeaking
                        ? 'bg-cyan-50 shadow-[0_0_14px_rgba(165,243,252,0.95)]'
                        : 'bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]'
                  }`}
                  style={{
                    height: `${Math.round(ratio * 100)}%`,
                  }}
                />
              ))}
            </div>
          </button>
        </div>

        {/* Single Unified Live Baatchit CTA Button Below Orb */}
        <div className="relative z-10 mt-6 flex w-full max-w-[270px] justify-center sm:max-w-[290px]">
          <button
            type="button"
            onClick={onOpenLiveVoice ?? onToggleVoice}
            aria-label={
              isActive
                ? 'Stop Live Baatchit voice conversation'
                : 'Start Live Baatchit real-time voice conversation'
            }
            aria-pressed={isActive}
            className={`neon-box-glow flex min-h-[60px] w-full cursor-pointer items-center justify-center gap-3.5 rounded-2xl border px-5 py-2.5 text-left transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 ${
              isActive
                ? 'border-cyan-200/90 bg-[#06246d]/90 shadow-[0_0_26px_rgba(34,211,238,0.55)]'
                : isDisconnected
                  ? 'border-cyan-300/60 bg-[#04174c]/85 hover:border-cyan-200/85'
                  : 'border-cyan-300/75 bg-[#041954]/85 hover:border-cyan-200 hover:bg-[#06226b]/90'
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white">
              {isProcessing || isRequesting ? (
                <Loader2 className="h-6 w-6 animate-spin text-cyan-200" strokeWidth={2.2} />
              ) : isSpeaking ? (
                <Volume2 className="h-6 w-6 text-cyan-100" strokeWidth={2.2} />
              ) : isDenied || isError ? (
                <MicOff className="h-6 w-6 text-amber-200" strokeWidth={2.2} />
              ) : (
                <AudioLines
                  className={`h-6 w-6 ${
                    isListening ? 'animate-pulse text-cyan-200' : 'text-white'
                  }`}
                  strokeWidth={2.2}
                />
              )}
            </span>

            <span className="flex min-w-0 flex-col">
              <span className="font-display truncate text-base leading-tight font-bold tracking-wide text-white sm:text-[1.15rem]">
                {ctaTitle}
              </span>
              <span className="mt-0.5 truncate text-[11px] font-medium text-sky-200/90 sm:text-xs">
                {ctaSubtitle}
              </span>
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
