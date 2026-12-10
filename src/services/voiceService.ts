import type {
  AssistantSettings,
  MicrophoneAccessResult,
  QuotaLimitInfo,
  SpeakingSpeed,
  VoiceCommandResponse,
  VoiceName,
} from '../types/assistant';
import {
  startNativeVoiceForegroundService,
  stopNativeVoiceForegroundService,
  updateNativeVoiceForegroundService,
} from './androidPhoneControlService';

export class GeminiQuotaError extends Error {
  quotaInfo: QuotaLimitInfo;

  constructor(quotaInfo: QuotaLimitInfo) {
    super(quotaInfo.message);
    this.name = 'GeminiQuotaError';
    this.quotaInfo = quotaInfo;
  }
}

export const SPEAKING_SPEED_RATES: Record<SpeakingSpeed, number> = {
  slow: 0.84,
  normal: 1.0,
  fast: 1.22,
  very_fast: 1.45,
};

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onsoundstart: (() => void) | null;
  onsoundend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function mapVoiceLocaleToSpeechLang(
  voiceLanguage: AssistantSettings['voiceLanguage']
): string {
  switch (voiceLanguage) {
    case 'Hindi':
      return 'hi-IN';
    case 'English (US)':
      return 'en-US';
    case 'English (India)':
    default:
      return 'en-IN';
  }
}

export interface ContinuousVoiceCallbacks {
  onInterimTranscript: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onSpeechActivity: (level: number) => void;
  onAiSpeechActivity?: (level: number) => void;
  onError: (
    message: string,
    reason?: 'permission_denied' | 'no_microphone' | 'mic_busy' | 'unsupported'
  ) => void;
}

/**
 * Unified Voice Engine for Bhavesh AI:
 * - Explicitly requests microphone permission on tap with secure-context & PermissionStatus checks
 * - Uses native browser SpeechRecognition as primary engine in preview & Android Chrome
 *   (avoiding probe stream race conditions so SpeechRecognition has conflict-free mic access)
 * - Supports bilingual Hindi + English with live interim transcripts & silence finalization
 * - Falls back cleanly to MediaRecorder + Gemini transcription when SpeechRecognition is absent
 * - Streams real-time audio energy levels for both Listening and AI Speaking waveform bars
 */
class BhaveshVoiceEngine {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private dataArray: Uint8Array<ArrayBuffer> | null = null;

  private recognition: SpeechRecognitionLike | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private vadIntervalId: number | null = null;

  private latestInterim = '';
  private interimFinalizeTimer: number | null = null;
  private resumeTimerId: number | null = null;
  private lastFinalText = '';
  private lastFinalAt = 0;
  private speechPulseLevel = 0;
  private speechEnergyTimerId: number | null = null;
  private speechActivityBoostUntil = 0;
  private startRetryCount = 0;
  private sessionSeq = 0;

  private shouldListen = false;
  private pausedForSpeech = false;
  private currentAudio: HTMLAudioElement | null = null;
  private outputAudioCtx: AudioContext | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private outputDataArray: Uint8Array<ArrayBuffer> | null = null;
  private aiMeterTimerId: number | null = null;
  private aiSpeechListener: ((level: number) => void) | null = null;
  private activeTtsSources: Set<AudioBufferSourceNode> = new Set();
  private nextTtsStartTime = 0;
  private ttsAbortController: AbortController | null = null;
  private speechCancelled = false;
  private resolveActiveSpeech: (() => void) | null = null;
  private currentLang = 'en-IN';
  private callbacks: ContinuousVoiceCallbacks | null = null;

  private commandCache = new Map<
    string,
    { value: VoiceCommandResponse; expiresAt: number }
  >();
  private inFlightCommandRequests = new Map<
    string,
    Promise<VoiceCommandResponse>
  >();
  private ttsAudioCache = new Map<
    string,
    { audioBase64: string; mimeType: string; expiresAt: number }
  >();
  private commandQuotaLimit: QuotaLimitInfo | null = null;
  private ttsQuotaLimit: QuotaLimitInfo | null = null;
  private transcribeQuotaLimit: QuotaLimitInfo | null = null;
  private lastCommandSentAt = 0;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      // Pre-warm Android/desktop TTS voices lazily
      window.speechSynthesis.getVoices();
    }
  }

  async checkPermissionState(): Promise<'granted' | 'denied' | 'prompt'> {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return 'prompt';
    }
    try {
      const status = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      return status.state;
    } catch {
      return 'prompt';
    }
  }

  subscribePermissionState(
    onChange: (state: 'granted' | 'denied' | 'prompt') => void
  ): () => void {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
      return () => {};
    }
    let cancelled = false;
    let statusRef: PermissionStatus | null = null;
    const handleChange = () => {
      if (!cancelled && statusRef) {
        onChange(statusRef.state);
      }
    };
    void navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((status) => {
        if (cancelled) return;
        statusRef = status;
        onChange(status.state);
        status.addEventListener?.('change', handleChange);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      statusRef?.removeEventListener?.('change', handleChange);
    };
  }

  /**
   * Requests microphone access when the user taps the mic button.
   * Handles secure context checks, PermissionStatus pre-checks, iframe policy blocks,
   * and Android hardware-release timing cleanly without duplicate sessions.
   */
  async requestMicrophoneAccess(): Promise<MicrophoneAccessResult> {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      return {
        ok: false,
        reason: 'unsupported',
        message:
          'Microphone requires HTTPS or localhost. Open Bhavesh AI over a secure connection.',
        hasSpeechRecognition: false,
      };
    }

    const hasSpeechRecognition = Boolean(getSpeechRecognitionCtor());
    const hasMediaDevices =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia);

    if (!hasMediaDevices && !hasSpeechRecognition) {
      return {
        ok: false,
        reason: 'unsupported',
        message:
          'Microphone and speech recognition are not supported in this browser. Try Chrome on Android or desktop.',
        hasSpeechRecognition: false,
      };
    }

    // Pre-warm output AudioContext directly inside the user tap gesture so AI voice playback never stalls
    void this.ensureOutputAudioCtx();

    // If getUserMedia isn't exposed (e.g. certain WebViews), let SpeechRecognition try directly
    if (!hasMediaDevices && hasSpeechRecognition) {
      return { ok: true, hasSpeechRecognition: true };
    }

    // If permission is already granted AND SpeechRecognition exists, avoid opening & closing a probe
    // stream so Android audio hardware never hits an immediate "audio-capture" race condition.
    const permState = await this.checkPermissionState();
    if (permState === 'granted' && hasSpeechRecognition) {
      return { ok: true, hasSpeechRecognition: true };
    }

    let acquiredStream: MediaStream | null = null;
    try {
      acquiredStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const domErr = err as { name?: string; message?: string };
      const errName = domErr?.name || '';

      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError'
      ) {
        return {
          ok: false,
          reason: 'permission_denied',
          message:
            'Microphone access is blocked. Allow microphone permission for this site and tap the orb again.',
          hasSpeechRecognition,
        };
      }

      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        return {
          ok: false,
          reason: 'no_microphone',
          message:
            'No microphone was detected on this device. Connect a microphone and tap to retry.',
          hasSpeechRecognition,
        };
      }

      if (
        errName === 'NotReadableError' ||
        errName === 'TrackStartError' ||
        errName === 'AbortError'
      ) {
        return {
          ok: false,
          reason: 'mic_busy',
          message:
            'Microphone is busy in another application. Close other audio apps and tap to retry.',
          hasSpeechRecognition,
        };
      }

      // If browser SpeechRecognition is available and getUserMedia hit a non-permission constraint quirk, allow SpeechRecognition to try
      if (hasSpeechRecognition) {
        return { ok: true, hasSpeechRecognition: true };
      }

      return {
        ok: false,
        reason: 'unknown',
        message:
          domErr?.message ||
          'Unable to access the microphone right now. Please check your device audio settings.',
        hasSpeechRecognition,
      };
    }

    if (hasSpeechRecognition) {
      // Permission granted! Release temporary probe stream and wait briefly for audio hardware release
      // so browser SpeechRecognition gets conflict-free microphone access (critical on Android Chrome).
      acquiredStream.getTracks().forEach((track) => track.stop());
      await new Promise<void>((resolve) => window.setTimeout(resolve, 110));
      return { ok: true, hasSpeechRecognition: true };
    }

    // Fallback path (no SpeechRecognition): keep stream for MediaRecorder + AudioContext
    this.stream = acquiredStream;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx && !this.audioContext) {
        this.audioContext = new AudioCtx();
        const source = this.audioContext.createMediaStreamSource(this.stream);
        this.analyser = this.audioContext.createAnalyser();
        this.analyser.fftSize = 64;
        source.connect(this.analyser);
        this.dataArray = new Uint8Array(
          new ArrayBuffer(this.analyser.frequencyBinCount)
        );
      } else if (this.audioContext?.state === 'suspended') {
        await this.audioContext.resume();
      }
    } catch {
      // Non-fatal: MediaRecorder still works without AudioContext visualizer
    }

    return { ok: true, hasSpeechRecognition: false };
  }

  getAudioLevel(): number {
    if (this.analyser && this.dataArray) {
      this.analyser.getByteFrequencyData(this.dataArray);
      let sum = 0;
      for (let i = 0; i < this.dataArray.length; i++) {
        sum += this.dataArray[i];
      }
      return Math.min(1, sum / (this.dataArray.length * 130));
    }
    return this.speechPulseLevel;
  }

  private startListeningWaveMeter(): void {
    this.stopListeningWaveMeter();
    this.speechEnergyTimerId = window.setInterval(() => {
      if (!this.shouldListen || this.pausedForSpeech) {
        if (this.speechPulseLevel !== 0) {
          this.speechPulseLevel = 0;
          this.callbacks?.onSpeechActivity(0);
        }
        return;
      }

      const now = Date.now();
      const target =
        now < this.speechActivityBoostUntil
          ? 0.45 + 0.42 * Math.abs(Math.sin(now / 115))
          : 0.14 + 0.08 * Math.sin(now / 260);
      this.speechPulseLevel = this.speechPulseLevel * 0.45 + target * 0.55;
      this.callbacks?.onSpeechActivity(this.speechPulseLevel);
    }, 60);
  }

  private stopListeningWaveMeter(): void {
    if (this.speechEnergyTimerId !== null) {
      window.clearInterval(this.speechEnergyTimerId);
      this.speechEnergyTimerId = null;
    }
    this.speechActivityBoostUntil = 0;
    this.speechPulseLevel = 0;
  }

  startContinuousRecognition(
    voiceLanguage: AssistantSettings['voiceLanguage'],
    callbacks: ContinuousVoiceCallbacks
  ): void {
    this.sessionSeq += 1;
    const seq = this.sessionSeq;
    this.shouldListen = true;
    this.pausedForSpeech = false;
    this.startRetryCount = 0;
    this.latestInterim = '';
    this.currentLang = mapVoiceLocaleToSpeechLang(voiceLanguage);
    this.callbacks = callbacks;
    this.aiSpeechListener = callbacks.onAiSpeechActivity ?? null;
    void this.ensureOutputAudioCtx();
    void startNativeVoiceForegroundService({
      mode: 'voice_command',
      language: voiceLanguage,
      title: 'Bhavesh AI Voice Assistant',
      body: 'Listening in background & across apps',
    });

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      this.startListeningWaveMeter();
      this.startWebSpeechLoop(SpeechCtor, seq);
    } else if (this.stream) {
      this.startRecorderFallbackLoop();
    } else {
      this.shouldListen = false;
      stopNativeVoiceForegroundService();
      this.callbacks.onError(
        'Browser speech recognition is unavailable in this environment.',
        'unsupported'
      );
    }
  }

  updateRecognitionLanguage(
    voiceLanguage: AssistantSettings['voiceLanguage']
  ): void {
    const nextLang = mapVoiceLocaleToSpeechLang(voiceLanguage);
    if (nextLang === this.currentLang) return;
    this.currentLang = nextLang;
    if (this.shouldListen && this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Restart handled in onend
      }
    }
  }

  private clearInterimFinalizeTimer(): void {
    if (this.interimFinalizeTimer !== null) {
      window.clearTimeout(this.interimFinalizeTimer);
      this.interimFinalizeTimer = null;
    }
  }

  private emitFinalTranscript(rawText: string): void {
    const clean = rawText.trim().replace(/\s+/g, ' ');
    // Ignore tiny single-character / meaningless acoustic noise
    if (clean.length < 2) return;
    const now = Date.now();
    // Deduplicate rapid double-final fires common on Android Chrome Web Speech API
    if (
      clean.toLowerCase() === this.lastFinalText.toLowerCase() &&
      now - this.lastFinalAt < 1800
    ) {
      return;
    }
    this.lastFinalText = clean;
    this.lastFinalAt = now;
    this.callbacks?.onFinalTranscript(clean);
  }

  private promotePendingInterim(): void {
    this.clearInterimFinalizeTimer();
    const pending = this.latestInterim.trim();
    if (!pending || !this.shouldListen || this.pausedForSpeech) return;
    this.latestInterim = '';
    this.speechPulseLevel = 0;
    this.callbacks?.onSpeechActivity(0);
    this.emitFinalTranscript(pending);
  }

  private startWebSpeechLoop(SpeechCtor: SpeechRecognitionCtor, seq: number): void {
    if (!this.shouldListen || this.pausedForSpeech || seq !== this.sessionSeq) return;

    this.clearInterimFinalizeTimer();
    this.latestInterim = '';

    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }

    const recognition = new SpeechRecognitionCtorSafe(SpeechCtor).instance;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = this.currentLang;

    recognition.onspeechstart = () => {
      if (seq !== this.sessionSeq) return;
      this.speechActivityBoostUntil = Date.now() + 900;
      this.speechPulseLevel = 0.72;
      this.callbacks?.onSpeechActivity(0.72);
    };

    recognition.onsoundstart = () => {
      if (seq !== this.sessionSeq) return;
      this.speechActivityBoostUntil = Math.max(
        this.speechActivityBoostUntil,
        Date.now() + 550
      );
      if (this.speechPulseLevel < 0.4) {
        this.speechPulseLevel = 0.4;
        this.callbacks?.onSpeechActivity(0.4);
      }
    };

    recognition.onspeechend = () => {
      if (seq !== this.sessionSeq) return;
      this.speechActivityBoostUntil = 0;
      this.speechPulseLevel = 0.14;
      this.callbacks?.onSpeechActivity(0.14);
    };

    recognition.onresult = (event) => {
      if (!this.shouldListen || this.pausedForSpeech || seq !== this.sessionSeq) return;
      this.startRetryCount = 0;

      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const piece = result[0]?.transcript || '';
        if (result.isFinal) {
          finalChunk += `${piece} `;
        } else {
          interim += piece;
        }
      }

      if (finalChunk.trim()) {
        this.clearInterimFinalizeTimer();
        this.latestInterim = '';
        this.speechActivityBoostUntil = 0;
        this.speechPulseLevel = 0;
        this.callbacks?.onSpeechActivity(0);
        this.emitFinalTranscript(finalChunk);
        return;
      }

      if (interim.trim()) {
        this.latestInterim = interim.trim();
        this.speechActivityBoostUntil = Date.now() + 750;
        this.speechPulseLevel = 0.68;
        this.callbacks?.onSpeechActivity(0.68);
        this.callbacks?.onInterimTranscript(this.latestInterim);

        // Wait until user finishes a complete phrase (1.45s pause) before finalizing interim words
        this.clearInterimFinalizeTimer();
        this.interimFinalizeTimer = window.setTimeout(() => {
          if (seq === this.sessionSeq) {
            this.promotePendingInterim();
          }
        }, 1450);
      }
    };

    recognition.onerror = (ev) => {
      if (seq !== this.sessionSeq) return;
      if (ev.error === 'no-speech' || ev.error === 'aborted') {
        return;
      }

      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.shouldListen = false;
        stopNativeVoiceForegroundService();
        this.stopListeningWaveMeter();
        this.clearInterimFinalizeTimer();
        this.callbacks?.onError(
          'Microphone permission is blocked. Allow microphone access in browser settings and tap to retry.',
          'permission_denied'
        );
        return;
      }

      if (ev.error === 'audio-capture') {
        if (this.startRetryCount < 1) {
          this.startRetryCount += 1;
          window.setTimeout(() => {
            if (this.shouldListen && !this.pausedForSpeech && seq === this.sessionSeq) {
              this.startWebSpeechLoop(SpeechCtor, seq);
            }
          }, 260);
          return;
        }
        this.shouldListen = false;
        stopNativeVoiceForegroundService();
        this.stopListeningWaveMeter();
        this.clearInterimFinalizeTimer();
        this.callbacks?.onError(
          'Microphone could not be captured or is busy in another app. Tap the orb to retry.',
          'mic_busy'
        );
        return;
      }

      if (ev.error === 'network') {
        // Attempt MediaRecorder + Gemini transcription fallback if browser speech service is unreachable
        this.recognition = null;
        this.stopListeningWaveMeter();
        void this.ensureStreamAndStartRecorderFallback();
      }
    };

    recognition.onend = () => {
      if (seq !== this.sessionSeq) return;
      this.speechActivityBoostUntil = 0;

      // If browser ended utterance with unfinalized interim words, process them!
      if (this.latestInterim.trim() && this.shouldListen && !this.pausedForSpeech) {
        this.promotePendingInterim();
        return;
      }

      if (this.shouldListen && !this.pausedForSpeech) {
        window.setTimeout(() => {
          if (this.shouldListen && !this.pausedForSpeech && seq === this.sessionSeq) {
            this.startWebSpeechLoop(SpeechCtor, seq);
          }
        }, 90);
      }
    };

    this.recognition = recognition;
    try {
      recognition.start();
      this.startRetryCount = 0;
    } catch (err) {
      const errName = (err as { name?: string })?.name || '';
      if (errName === 'NotAllowedError' || errName === 'SecurityError') {
        this.shouldListen = false;
        stopNativeVoiceForegroundService();
        this.stopListeningWaveMeter();
        this.callbacks?.onError(
          'Microphone permission is blocked. Allow microphone access and tap to retry.',
          'permission_denied'
        );
        return;
      }
      if (this.startRetryCount < 3) {
        this.startRetryCount += 1;
        window.setTimeout(() => {
          if (this.shouldListen && !this.pausedForSpeech && seq === this.sessionSeq) {
            this.startWebSpeechLoop(SpeechCtor, seq);
          }
        }, 240);
      } else {
        this.shouldListen = false;
        stopNativeVoiceForegroundService();
        this.stopListeningWaveMeter();
        this.callbacks?.onError(
          'Unable to start voice recognition right now. Tap the orb to retry.',
          'mic_busy'
        );
      }
    }
  }

  private async ensureStreamAndStartRecorderFallback(): Promise<void> {
    if (!this.shouldListen || this.pausedForSpeech) return;
    try {
      if (!this.stream && navigator.mediaDevices?.getUserMedia) {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      if (this.stream) {
        this.startRecorderFallbackLoop();
      } else {
        this.shouldListen = false;
        stopNativeVoiceForegroundService();
        this.callbacks?.onError(
          'Speech recognition network error and microphone stream is unavailable.',
          'unsupported'
        );
      }
    } catch {
      this.shouldListen = false;
      stopNativeVoiceForegroundService();
      this.callbacks?.onError(
        'Speech recognition service is unavailable right now.',
        'unsupported'
      );
    }
  }

  private startRecorderFallbackLoop(): void {
    if (!this.shouldListen || this.pausedForSpeech || !this.stream) return;
    if (typeof MediaRecorder === 'undefined') {
      this.shouldListen = false;
      this.callbacks?.onError(
        'Audio recording is not supported in this browser.',
        'unsupported'
      );
      return;
    }

    this.stopRecorderOnly();
    this.recordedChunks = [];

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';

    const recorder = new MediaRecorder(this.stream, { mimeType });
    this.mediaRecorder = recorder;

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) {
        this.recordedChunks.push(ev.data);
      }
    };

    let heardSpeech = false;
    let silenceMs = 0;
    const startedAt = Date.now();

    recorder.onstop = async () => {
      if (!this.shouldListen || this.pausedForSpeech) return;
      const blob = new Blob(this.recordedChunks, { type: mimeType });
      this.recordedChunks = [];
      // Do NOT call Gemini /api/voice/transcribe in silent rooms or during 429 cooldown
      if (
        !heardSpeech ||
        blob.size < 1800 ||
        (this.transcribeQuotaLimit && Date.now() < this.transcribeQuotaLimit.retryAt)
      ) {
        this.startRecorderFallbackLoop();
        return;
      }
      try {
        const base64 = await this.blobToBase64(blob);
        const resp = await fetch('/api/voice/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: 'audio/webm',
            preferredLanguage: this.currentLang,
          }),
        });
        if (resp.status === 429) {
          const errJson = (await resp.json().catch(() => ({}))) as Partial<QuotaLimitInfo> & {
            error?: string;
          };
          this.transcribeQuotaLimit = this.buildQuotaInfo(resp.headers.get('Retry-After'), errJson);
        } else if (resp.ok) {
          const data = (await resp.json()) as { transcript?: string };
          if (data.transcript?.trim()) {
            this.callbacks?.onFinalTranscript(data.transcript.trim());
            return;
          }
        }
      } catch {
        // Continue listening
      }
      if (this.shouldListen && !this.pausedForSpeech) {
        this.startRecorderFallbackLoop();
      }
    };

    recorder.start(250);

    this.vadIntervalId = window.setInterval(() => {
      if (!this.shouldListen || this.pausedForSpeech) return;
      const level = this.getAudioLevel();
      this.callbacks?.onSpeechActivity(level);
      if (level > 0.08) {
        heardSpeech = true;
        silenceMs = 0;
        this.callbacks?.onInterimTranscript('Listening...');
      } else if (heardSpeech) {
        silenceMs += 150;
      }

      const elapsed = Date.now() - startedAt;
      if ((heardSpeech && silenceMs >= 1150) || elapsed >= 8000) {
        this.stopRecorderOnly();
      }
    }, 150);
  }

  private stopRecorderOnly(): void {
    if (this.vadIntervalId !== null) {
      window.clearInterval(this.vadIntervalId);
      this.vadIntervalId = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore
      }
    }
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.split(',')[1] || '';
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  pauseRecognitionForAiSpeech(): void {
    this.pausedForSpeech = true;
    updateNativeVoiceForegroundService({ phase: 'speaking', isMuted: false });
    if (this.resumeTimerId !== null) {
      window.clearTimeout(this.resumeTimerId);
      this.resumeTimerId = null;
    }
    this.clearInterimFinalizeTimer();
    this.latestInterim = '';
    this.speechActivityBoostUntil = 0;
    this.speechPulseLevel = 0;
    this.callbacks?.onSpeechActivity(0);
    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
    this.stopRecorderOnly();
  }

  resumeRecognitionAfterAiSpeech(echoCooldownMs = 200): void {
    if (!this.shouldListen) return;
    if (this.resumeTimerId !== null) {
      window.clearTimeout(this.resumeTimerId);
    }
    const seq = this.sessionSeq;
    // Brief acoustic echo guard so loudspeaker tail never re-triggers the mic
    this.resumeTimerId = window.setTimeout(() => {
      this.resumeTimerId = null;
      if (!this.shouldListen || seq !== this.sessionSeq) return;
      this.pausedForSpeech = false;
      this.startRetryCount = 0;
      updateNativeVoiceForegroundService({ phase: 'listening', isMuted: false });
      const SpeechCtor = getSpeechRecognitionCtor();
      if (SpeechCtor) {
        this.startListeningWaveMeter();
        this.startWebSpeechLoop(SpeechCtor, seq);
      } else if (this.stream) {
        this.startRecorderFallbackLoop();
      }
    }, echoCooldownMs);
  }

  ensureRecognitionHealthyOnResume(): void {
    if (!this.shouldListen) return;
    if (this.audioContext && this.audioContext.state === 'suspended') {
      void this.audioContext.resume().catch(() => {});
    }
    if (this.outputAudioCtx && this.outputAudioCtx.state === 'suspended') {
      void this.outputAudioCtx.resume().catch(() => {});
    }
    if (this.pausedForSpeech) return;
    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      if (!this.recognition) {
        this.startRetryCount = 0;
        this.startListeningWaveMeter();
        this.startWebSpeechLoop(SpeechCtor, this.sessionSeq);
      }
      return;
    }
    const hasEnded =
      this.stream?.getAudioTracks().some((t) => t.readyState === 'ended') ?? true;
    if (hasEnded) {
      this.stream = null;
      void this.ensureStreamAndStartRecorderFallback();
    } else if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
      this.startRecorderFallbackLoop();
    }
  }

  interruptSpeakingAndResume(): void {
    this.stopSpeaking();
    this.resumeRecognitionAfterAiSpeech(90);
  }

  private buildQuotaInfo(
    retryHeader: string | null,
    payload: Partial<QuotaLimitInfo> & { error?: string }
  ): QuotaLimitInfo {
    const headerSecs = retryHeader ? Number(retryHeader) : NaN;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil(
        Number.isFinite(headerSecs) && headerSecs > 0
          ? headerSecs
          : payload.retryAfterSeconds || 45
      )
    );
    const retryAt =
      payload.retryAt && payload.retryAt > Date.now()
        ? payload.retryAt
        : Date.now() + retryAfterSeconds * 1000;
    const quotaType = payload.quotaType || 'QUOTA';
    const quotaLabel = payload.quotaLabel || 'API Quota Limit';
    return {
      quotaType,
      quotaLabel,
      retryAfterSeconds,
      retryAt,
      message:
        payload.error ||
        payload.message ||
        `Gemini API limit reached: ${quotaLabel}. Retry in ${retryAfterSeconds}s.`,
    };
  }

  getActiveCommandQuota(): QuotaLimitInfo | null {
    if (!this.commandQuotaLimit) return null;
    if (Date.now() >= this.commandQuotaLimit.retryAt) {
      this.commandQuotaLimit = null;
      return null;
    }
    return {
      ...this.commandQuotaLimit,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((this.commandQuotaLimit.retryAt - Date.now()) / 1000)
      ),
    };
  }

  private isClientCacheable(
    transcript: string,
    history: Array<{ role: 'user' | 'assistant'; text: string }>
  ): boolean {
    const lower = transcript.trim().toLowerCase();
    if (lower.length < 3 || lower.length > 140) return false;
    if (/\b(time|date|today|now|weather|mausam|news|score|price|aaj|abhi|kal|samay)\b/i.test(lower)) {
      return false;
    }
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

  async sendCommandToAI(
    transcript: string,
    history: Array<{ role: 'user' | 'assistant'; text: string }>,
    preferredLanguage: AssistantSettings['voiceLanguage'],
    memoryContext?: string
  ): Promise<VoiceCommandResponse> {
    const cleanTranscript = transcript.trim().replace(/\s+/g, ' ');
    const cleanMemoryContext = (memoryContext || '').trim().slice(0, 240);
    const normalizedForCache = cleanTranscript
      .toLowerCase()
      .replace(/[?.!,।]+$/g, '')
      .trim();
    const cacheKey = `${preferredLanguage}::${cleanMemoryContext}::${normalizedForCache}`;
    const trimmedHistory = history.slice(-4).map((t) => ({
      role: t.role,
      text: t.text.trim().slice(0, 140),
    }));

    const canCache = this.isClientCacheable(cleanTranscript, trimmedHistory);
    if (canCache) {
      const cached = this.commandCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return { ...cached.value, cached: true };
      }
      if (cached) {
        this.commandCache.delete(cacheKey);
      }
    }

    const activeQuota = this.getActiveCommandQuota();
    if (activeQuota) {
      throw new GeminiQuotaError(activeQuota);
    }

    const inflightKey = `${cacheKey}::${trimmedHistory.length}:${trimmedHistory[trimmedHistory.length - 1]?.text || ''}`;
    const existing = this.inFlightCommandRequests.get(inflightKey);
    if (existing) {
      return existing;
    }

    const reqPromise = (async (): Promise<VoiceCommandResponse> => {
      // Client-side minimum request spacing throttle (prevents burst RPM spikes)
      const sinceLast = Date.now() - this.lastCommandSentAt;
      if (sinceLast < 950) {
        await new Promise((r) => window.setTimeout(r, 950 - sinceLast));
      }

      const postWaitQuota = this.getActiveCommandQuota();
      if (postWaitQuota) {
        throw new GeminiQuotaError(postWaitQuota);
      }

      let lastErr: Error | null = null;
      const maxAttempts = 2; // 1 initial + max 1 backoff retry strictly for transient 5xx/network errors

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        this.lastCommandSentAt = Date.now();
        try {
          const response = await fetch('/api/voice/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              transcript: cleanTranscript,
              history: trimmedHistory,
              preferredLanguage,
              memoryContext: cleanMemoryContext || undefined,
            }),
          });

          const data = (await response.json()) as VoiceCommandResponse &
            Partial<QuotaLimitInfo> & { error?: string; code?: string };

          // Immediately stop on HTTP 429 / quota exhaustion — never retry exhausted quota
          if (response.status === 429 || data.code === 'QUOTA_EXCEEDED') {
            const quotaInfo = this.buildQuotaInfo(
              response.headers.get('Retry-After'),
              data
            );
            this.commandQuotaLimit = quotaInfo;
            if (quotaInfo.quotaType === 'RPD' || quotaInfo.quotaType === 'QUOTA') {
              this.ttsQuotaLimit = quotaInfo;
              this.transcribeQuotaLimit = quotaInfo;
            }
            throw new GeminiQuotaError(quotaInfo);
          }

          if (!response.ok) {
            const retryable5xx = response.status >= 500 && response.status < 600;
            if (retryable5xx && attempt < maxAttempts - 1) {
              await new Promise((r) => window.setTimeout(r, 1200 * Math.pow(2, attempt)));
              continue;
            }
            throw new Error(data.error || 'Voice assistant request failed.');
          }

          if (canCache && data.action !== 'stop_listening') {
            if (this.commandCache.size >= 60) {
              const oldest = this.commandCache.keys().next().value;
              if (oldest !== undefined) this.commandCache.delete(oldest);
            }
            this.commandCache.set(cacheKey, {
              value: data,
              expiresAt: Date.now() + 10 * 60 * 1000,
            });
          }

          return data;
        } catch (err) {
          if (err instanceof GeminiQuotaError) {
            throw err;
          }
          lastErr = err instanceof Error ? err : new Error('Voice assistant request failed.');
          if (attempt < maxAttempts - 1) {
            await new Promise((r) => window.setTimeout(r, 1200 * Math.pow(2, attempt)));
            continue;
          }
          throw lastErr;
        }
      }

      throw lastErr || new Error('Voice assistant request failed.');
    })();

    this.inFlightCommandRequests.set(inflightKey, reqPromise);
    try {
      return await reqPromise;
    } finally {
      this.inFlightCommandRequests.delete(inflightKey);
    }
  }

  unlockAudioOutput(): void {
    void this.ensureOutputAudioCtx();
  }

  private async ensureOutputAudioCtx(): Promise<AudioContext | null> {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.outputAudioCtx || this.outputAudioCtx.state === 'closed') {
      try {
        this.outputAudioCtx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        this.outputAudioCtx = new AudioCtx();
      }
      this.outputAnalyser = null;
      this.outputDataArray = null;
    }
    if (this.outputAudioCtx.state === 'suspended') {
      try {
        await Promise.race([
          this.outputAudioCtx.resume().catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 250)),
        ]);
      } catch {
        return null;
      }
      if ((this.outputAudioCtx.state as AudioContextState) !== 'running') {
        return null;
      }
    }
    if (!this.outputAnalyser && this.outputAudioCtx) {
      this.outputAnalyser = this.outputAudioCtx.createAnalyser();
      this.outputAnalyser.fftSize = 64;
      this.outputAnalyser.connect(this.outputAudioCtx.destination);
      this.outputDataArray = new Uint8Array(
        new ArrayBuffer(this.outputAnalyser.frequencyBinCount)
      );
    }
    return this.outputAudioCtx;
  }

  private startAiOutputMeter(useAnalyser: boolean): void {
    this.stopAiOutputMeter();
    let cadencePhase = 0;
    let boundaryBoost = 0.45;
    this.aiMeterTimerId = window.setInterval(() => {
      if (this.speechCancelled) {
        this.stopAiOutputMeter();
        return;
      }
      if (useAnalyser && this.outputAnalyser && this.outputDataArray) {
        this.outputAnalyser.getByteFrequencyData(this.outputDataArray);
        let sum = 0;
        for (let i = 0; i < this.outputDataArray.length; i++) {
          sum += this.outputDataArray[i];
        }
        const level = Math.min(1, sum / (this.outputDataArray.length * 105));
        this.aiSpeechListener?.(level > 0.04 ? level : 0.16);
      } else {
        cadencePhase += 0.42;
        boundaryBoost = Math.max(0.28, boundaryBoost * 0.88);
        const mod =
          boundaryBoost +
          0.26 * Math.abs(Math.sin(cadencePhase)) +
          0.14 * Math.sin(cadencePhase * 2.3);
        this.aiSpeechListener?.(Math.min(1, Math.max(0.18, mod)));
      }
    }, 45);
  }

  private stopAiOutputMeter(): void {
    if (this.aiMeterTimerId !== null) {
      window.clearInterval(this.aiMeterTimerId);
      this.aiMeterTimerId = null;
    }
    this.aiSpeechListener?.(0);
  }

  private pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(new ArrayBuffer(len));
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const view = new DataView(bytes.buffer);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
    for (let i = 0; i < sampleCount; i++) {
      out[i] = view.getInt16(i * 2, true) / 32768;
    }
    return out;
  }

  private async playStreamingTts(
    text: string,
    language: 'hi' | 'en',
    voiceName: VoiceName = 'Zephyr'
  ): Promise<'played' | 'quota_limited' | 'failed'> {
    const ctx = await this.ensureOutputAudioCtx();
    if (!ctx) return 'failed';

    const controller = new AbortController();
    this.ttsAbortController = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 5200);

    try {
      const resp = await fetch('/api/voice/tts-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language, voiceName }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);

      if (resp.status === 429) {
        const errJson = (await resp.json().catch(() => ({}))) as Partial<QuotaLimitInfo> & {
          error?: string;
        };
        this.ttsQuotaLimit = this.buildQuotaInfo(resp.headers.get('Retry-After'), errJson);
        return 'quota_limited';
      }

      if (!resp.ok || !resp.body || this.speechCancelled) {
        return 'failed';
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let scheduledAnyChunk = false;
      this.nextTtsStartTime = 0;

      const schedulePcm = (pcmBase64: string) => {
        if (this.speechCancelled || !this.outputAudioCtx) return;
        const samples = this.pcm16Base64ToFloat32(pcmBase64);
        if (samples.length === 0) return;

        const audioBuffer = this.outputAudioCtx.createBuffer(
          1,
          samples.length,
          24000
        );
        audioBuffer.copyToChannel(samples, 0);

        const src = this.outputAudioCtx.createBufferSource();
        src.buffer = audioBuffer;
        if (this.outputAnalyser) {
          src.connect(this.outputAnalyser);
        } else {
          src.connect(this.outputAudioCtx.destination);
        }

        const now = this.outputAudioCtx.currentTime;
        const startAt = Math.max(now + 0.015, this.nextTtsStartTime);
        this.nextTtsStartTime = startAt + audioBuffer.duration;
        this.activeTtsSources.add(src);
        if (!scheduledAnyChunk) {
          this.startAiOutputMeter(Boolean(this.outputAnalyser));
        }
        scheduledAnyChunk = true;

        src.onended = () => {
          this.activeTtsSources.delete(src);
        };
        src.start(startAt);
      };

      while (true) {
        if (this.speechCancelled) {
          await reader.cancel().catch(() => {});
          break;
        }
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIdx = buffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (line) {
            try {
              const parsed = JSON.parse(line) as { pcmBase64?: string };
              if (parsed.pcmBase64) {
                schedulePcm(parsed.pcmBase64);
              }
            } catch {
              // Ignore partial/malformed chunk line
            }
          }
          newlineIdx = buffer.indexOf('\n');
        }
      }

      if (buffer.trim() && !this.speechCancelled) {
        try {
          const parsed = JSON.parse(buffer.trim()) as { pcmBase64?: string };
          if (parsed.pcmBase64) {
            schedulePcm(parsed.pcmBase64);
          }
        } catch {
          // Ignore trailing malformed chunk
        }
      }

      if (this.ttsAbortController === controller) {
        this.ttsAbortController = null;
      }

      if (!scheduledAnyChunk || this.speechCancelled) {
        return 'failed';
      }

      // Wait for all scheduled PCM chunks to finish playing (or be interrupted)
      await new Promise<void>((resolve) => {
        if (this.speechCancelled || this.activeTtsSources.size === 0) {
          this.stopAiOutputMeter();
          resolve();
          return;
        }

        let settled = false;
        let checkTimer: number | null = null;
        const finish = () => {
          if (settled) return;
          settled = true;
          this.stopAiOutputMeter();
          if (checkTimer !== null) {
            window.clearInterval(checkTimer);
          }
          if (this.resolveActiveSpeech === finish) {
            this.resolveActiveSpeech = null;
          }
          resolve();
        };

        this.resolveActiveSpeech = finish;
        checkTimer = window.setInterval(() => {
          if (this.speechCancelled || this.activeTtsSources.size === 0) {
            finish();
          }
        }, 60);
      });

      return 'played';
    } catch {
      window.clearTimeout(timeoutId);
      if (this.ttsAbortController === controller) {
        this.ttsAbortController = null;
      }
      return 'failed';
    }
  }

  async speakReply(
    text: string,
    language: 'hi' | 'en',
    speakingSpeed: SpeakingSpeed = 'normal',
    voiceName: VoiceName = 'Zephyr',
    preferLocalTts = false
  ): Promise<boolean> {
    this.stopSpeaking();
    this.speechCancelled = false;
    const cleanText = text.trim();
    if (!cleanText) return false;

    const rate = SPEAKING_SPEED_RATES[speakingSpeed] ?? 1.0;
    const ttsCacheKey = `${language}::${voiceName}::${cleanText.toLowerCase()}`;

    // 1. Reuse client-side cached WAV audio immediately (0 Gemini TTS API calls)
    const cachedAudio = this.ttsAudioCache.get(ttsCacheKey);
    if (cachedAudio && cachedAudio.expiresAt > Date.now()) {
      return await this.playBase64Audio(
        cachedAudio.audioBase64,
        cachedAudio.mimeType,
        rate
      );
    }

    // 2. For local device confirmations or active quota cooldowns, use instant browser TTS (0 Gemini calls)
    if (
      preferLocalTts ||
      (this.ttsQuotaLimit && Date.now() < this.ttsQuotaLimit.retryAt) ||
      (this.commandQuotaLimit &&
        Date.now() < this.commandQuotaLimit.retryAt &&
        (this.commandQuotaLimit.quotaType === 'RPD' ||
          this.commandQuotaLimit.quotaType === 'QUOTA'))
    ) {
      return await this.speakWithBrowserSynthesis(cleanText, language, rate);
    }
    this.ttsQuotaLimit = null;

    // 3. For normal speed (1.0x), stream raw 24kHz PCM chunks (never double-call /api/voice/tts if stream fails)
    if (speakingSpeed === 'normal') {
      const streamStatus = await this.playStreamingTts(
        cleanText,
        language,
        voiceName
      );
      if (streamStatus === 'played') {
        return true;
      }
      if (this.speechCancelled) {
        return false;
      }
      return await this.speakWithBrowserSynthesis(cleanText, language, rate);
    }

    try {
      const controller = new AbortController();
      this.ttsAbortController = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 5200);

      const resp = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanText, language, voiceName }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      if (this.ttsAbortController === controller) {
        this.ttsAbortController = null;
      }

      if (this.speechCancelled) return false;

      if (resp.status === 429) {
        const errJson = (await resp.json().catch(() => ({}))) as Partial<QuotaLimitInfo> & {
          error?: string;
        };
        this.ttsQuotaLimit = this.buildQuotaInfo(resp.headers.get('Retry-After'), errJson);
      } else if (resp.ok) {
        const data = (await resp.json()) as {
          audioBase64?: string;
          mimeType?: string;
        };
        if (this.speechCancelled) return false;
        if (data.audioBase64) {
          if (this.ttsAudioCache.size >= 40) {
            const oldest = this.ttsAudioCache.keys().next().value;
            if (oldest !== undefined) this.ttsAudioCache.delete(oldest);
          }
          this.ttsAudioCache.set(ttsCacheKey, {
            audioBase64: data.audioBase64,
            mimeType: data.mimeType || 'audio/wav',
            expiresAt: Date.now() + 45 * 60 * 1000,
          });
          return await this.playBase64Audio(
            data.audioBase64,
            data.mimeType || 'audio/wav',
            rate
          );
        }
      }
    } catch {
      this.ttsAbortController = null;
      if (this.speechCancelled) return false;
    }

    if (this.speechCancelled) return false;
    return await this.speakWithBrowserSynthesis(cleanText, language, rate);
  }

  private playBase64Audio(
    base64: string,
    mimeType: string,
    playbackRate: number
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      audio.playbackRate = playbackRate;
      // Preserve natural vocal pitch at Slow / Fast / Very Fast speeds
      audio.preservesPitch = true;
      (audio as unknown as { webkitPreservesPitch?: boolean }).webkitPreservesPitch = true;

      let settled = false;
      let started = false;
      const finish = (played: boolean) => {
        if (settled) return;
        settled = true;
        this.stopAiOutputMeter();
        this.currentAudio = null;
        if (this.resolveActiveSpeech === cancelFinish) {
          this.resolveActiveSpeech = null;
        }
        resolve(played);
      };
      const cancelFinish = () => finish(started);

      this.resolveActiveSpeech = cancelFinish;
      this.currentAudio = audio;
      audio.onplaying = () => {
        started = true;
        this.startAiOutputMeter(false);
      };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      void audio.play().catch(() => finish(false));
    });
  }

  private speakWithBrowserSynthesis(
    text: string,
    language: 'hi' | 'en',
    rate: number
  ): Promise<boolean> {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        resolve(false);
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      utterance.rate = rate;
      utterance.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const matchingVoice =
        voices.find((v) =>
          v.lang.toLowerCase().startsWith(language === 'hi' ? 'hi' : 'en-in')
        ) || voices.find((v) => v.lang.toLowerCase().startsWith(language));

      if (matchingVoice) {
        utterance.voice = matchingVoice;
      }

      let settled = false;
      let started = false;
      let startWatchdog: number | null = null;
      const finish = (played: boolean) => {
        if (settled) return;
        settled = true;
        if (startWatchdog !== null) {
          window.clearTimeout(startWatchdog);
          startWatchdog = null;
        }
        this.stopAiOutputMeter();
        if (this.resolveActiveSpeech === cancelFinish) {
          this.resolveActiveSpeech = null;
        }
        resolve(played);
      };
      const cancelFinish = () => finish(started);

      this.resolveActiveSpeech = cancelFinish;
      utterance.onstart = () => {
        started = true;
        if (startWatchdog !== null) {
          window.clearTimeout(startWatchdog);
          startWatchdog = null;
        }
        this.startAiOutputMeter(false);
      };
      utterance.onboundary = () => {
        if (!settled && !this.speechCancelled) {
          this.aiSpeechListener?.(0.68 + Math.random() * 0.28);
        }
      };
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);
      startWatchdog = window.setTimeout(() => {
        if (!started && !window.speechSynthesis.speaking) {
          finish(false);
        }
      }, 900);
      window.speechSynthesis.speak(utterance);
    });
  }

  stopSpeaking(): void {
    this.speechCancelled = true;
    this.stopAiOutputMeter();
    if (this.ttsAbortController) {
      this.ttsAbortController.abort();
      this.ttsAbortController = null;
    }
    for (const src of this.activeTtsSources) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
    this.activeTtsSources.clear();
    this.nextTtsStartTime = 0;

    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.src = '';
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (this.resolveActiveSpeech) {
      const done = this.resolveActiveSpeech;
      this.resolveActiveSpeech = null;
      done();
    }
  }

  stopAll(): void {
    this.sessionSeq += 1;
    this.shouldListen = false;
    this.pausedForSpeech = false;
    this.startRetryCount = 0;
    stopNativeVoiceForegroundService();
    if (this.resumeTimerId !== null) {
      window.clearTimeout(this.resumeTimerId);
      this.resumeTimerId = null;
    }
    this.clearInterimFinalizeTimer();
    this.stopListeningWaveMeter();
    this.latestInterim = '';
    this.stopSpeaking();

    if (this.recognition) {
      try {
        this.recognition.onresult = null;
        this.recognition.onerror = null;
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }

    this.stopRecorderOnly();

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.audioContext) {
      void this.audioContext.close();
      this.audioContext = null;
    }
    this.analyser = null;
    this.dataArray = null;
  }
}

class SpeechRecognitionCtorSafe {
  instance: SpeechRecognitionLike;
  constructor(Ctor: SpeechRecognitionCtor) {
    this.instance = new Ctor();
  }
}

export const voiceService = new BhaveshVoiceEngine();
