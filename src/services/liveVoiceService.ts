import type {
  AssistantSettings,
  PhoneControlActionPayload,
  QuotaLimitInfo,
  SpeakingSpeed,
  VoiceName,
} from '../types/assistant';
import {
  startNativeVoiceForegroundService,
  stopNativeVoiceForegroundService,
  updateNativeVoiceForegroundService,
} from './androidPhoneControlService';
import { musicEngine } from './musicService';

export type LiveVoicePhase =
  | 'idle'
  | 'connecting'
  | 'reconnecting'
  | 'listening'
  | 'speaking'
  | 'error';

export interface LiveVoiceConnectOptions {
  speakingSpeed: SpeakingSpeed;
  voiceName: VoiceName;
  voiceLanguage: AssistantSettings['voiceLanguage'];
  recentContext?: string;
  getRecentContext?: () => string;
}

export interface LiveVoiceCallbacks {
  onPhaseChange: (phase: LiveVoicePhase) => void;
  onUserLevel: (level: number) => void;
  onAiLevel: (level: number) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onTurnComplete?: () => void;
  onOpenApp?: (appName: string, searchQuery?: string) => void;
  onOpenWorkspace?: (section: string, query?: string) => void;
  onMemoryAction?: (payload: {
    action: string;
    content?: string;
    category?: string;
    reminderAt?: string;
  }) => void;
  onMusicAction?: (payload: {
    action: string;
    query?: string;
    category?: string;
    volumePercent?: number;
  }) => void;
  onPhoneAction?: (payload: PhoneControlActionPayload) => void;
  onError: (message: string, quotaInfo?: QuotaLimitInfo) => void;
}

function downsampleFloat32(
  input: Float32Array,
  inputRate: number,
  targetRate: number
): Float32Array {
  if (inputRate === targetRate || inputRate < targetRate) {
    return input;
  }
  const ratio = inputRate / targetRate;
  const newLength = Math.round(input.length / ratio);
  const output = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < output.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (
      let i = offsetBuffer;
      i < nextOffsetBuffer && i < input.length;
      i++
    ) {
      accum += input[i];
      count++;
    }
    output[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return output;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm24k(base64: string): Float32Array<ArrayBuffer> {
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

/**
 * Dedicated Real-Time Two-Way Live Voice Client (Gemini Live API).
 * - Prevents duplicate microphone sessions via monotonic connectionSeq lock
 * - Captures 16kHz PCM mic stream and streams over /api/live-voice WebSocket
 * - Plays 24kHz PCM audio chunks with gapless nextStartTime scheduling
 * - Handles permissions, barge-in interruption, and safe bounded reconnection
 */
export class LiveVoiceSessionClient {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private nextStartTime = 0;
  private isMuted = false;
  private isDisconnected = true;
  private isOpening = false;
  private connectionSeq = 0;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private keepaliveOsc: OscillatorNode | null = null;
  private keepaliveGain: GainNode | null = null;
  private wakeLockSentinel: { release: () => Promise<void> } | null = null;
  private ownsMediaSession = false;
  private foregroundServiceActive = false;
  private pendingBackgroundRestore = false;
  private receivedQuotaError = false;
  private receivedIdleTimeout = false;
  private hasOpenedOnce = false;
  private cachedSilentBase64: string | null = null;
  private cachedSilentLength = 0;
  private lastVoiceDetectedAt = 0;
  private preRollFrameBase64: string | null = null;
  private currentPhase: LiveVoicePhase = 'idle';
  private callbacks: LiveVoiceCallbacks | null = null;
  private lastOptions: LiveVoiceConnectOptions | null = null;

  isActive(): boolean {
    return !this.isDisconnected;
  }

  private emitPhase(phase: LiveVoicePhase): void {
    this.currentPhase = phase;
    this.callbacks?.onPhaseChange(phase);
    if (
      this.foregroundServiceActive &&
      (phase === 'connecting' ||
        phase === 'reconnecting' ||
        phase === 'listening' ||
        phase === 'speaking')
    ) {
      updateNativeVoiceForegroundService({
        phase: this.isMuted ? 'muted' : phase,
        isMuted: this.isMuted,
      });
    }
  }

  private async requestWakeLock(): Promise<void> {
    if (typeof navigator === 'undefined' || this.isDisconnected) return;
    const nav = navigator as unknown as {
      wakeLock?: {
        request: (type: 'screen') => Promise<{ release: () => Promise<void> }>;
      };
    };
    if (!nav.wakeLock?.request || this.wakeLockSentinel) return;
    try {
      this.wakeLockSentinel = await nav.wakeLock.request('screen');
    } catch {
      // Ignore WakeLock restrictions when backgrounded or unsupported
    }
  }

  private releaseWakeLock(): void {
    if (!this.wakeLockSentinel) return;
    const sentinel = this.wakeLockSentinel;
    this.wakeLockSentinel = null;
    void sentinel.release().catch(() => {});
  }

  private activateBackgroundMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    // Never overwrite active Music Player MediaSession controls
    if (musicEngine.getSnapshot().isPlaying) return;
    try {
      this.ownsMediaSession = true;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'Bhavesh AI Live Voice',
        artist: 'Active Voice Conversation',
        album: 'Background Voice Mode',
      });
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler('play', () => {
        this.setMuted(false);
        this.ensureBackgroundContinuity();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        this.setMuted(true);
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        this.disconnect();
      });
    } catch {
      // Ignore unsupported MediaSession actions
    }
  }

  private clearBackgroundMediaSession(): void {
    if (!this.ownsMediaSession) return;
    this.ownsMediaSession = false;
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (musicEngine.getSnapshot().isPlaying) return;
    try {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('stop', null);
    } catch {
      // Ignore
    }
  }

  async connect(
    callbacks: LiveVoiceCallbacks,
    options: LiveVoiceConnectOptions
  ): Promise<void> {
    this.teardownResourcesOnly();
    const seq = ++this.connectionSeq;
    this.isDisconnected = false;
    this.isOpening = false;
    this.pendingBackgroundRestore = false;
    this.receivedQuotaError = false;
    this.receivedIdleTimeout = false;
    this.hasOpenedOnce = false;
    this.lastVoiceDetectedAt = Date.now();
    this.preRollFrameBase64 = null;
    this.reconnectAttempts = 0;
    this.isMuted = false;
    this.callbacks = callbacks;
    this.lastOptions = options;
    this.emitPhase('connecting');

    const fgRes = await startNativeVoiceForegroundService({
      mode: 'live_voice',
      language: options.voiceLanguage,
      title: 'Bhavesh AI Live Voice',
      body: 'Listening & speaking in background',
    });
    if (this.isDisconnected || seq !== this.connectionSeq) return;
    if (fgRes.permissionBlocked) {
      this.isDisconnected = true;
      this.emitPhase('error');
      this.callbacks?.onError(
        fgRes.message ||
          'Android background microphone permission is denied. Enable microphone permission in Android Settings.'
      );
      return;
    }
    this.foregroundServiceActive = fgRes.started;
    this.activateBackgroundMediaSession();
    void this.requestWakeLock();

    await this.openInternal(seq, options);
  }

  private scheduleRecovery(seq: number, immediate = false): void {
    if (
      this.isDisconnected ||
      seq !== this.connectionSeq ||
      this.receivedQuotaError ||
      this.receivedIdleTimeout ||
      !this.lastOptions
    ) {
      return;
    }
    if (this.reconnectTimer !== null) return;

    const maxAttempts = 3;
    const isHidden =
      typeof document !== 'undefined' && document.visibilityState === 'hidden';

    if (this.hasOpenedOnce && this.reconnectAttempts < maxAttempts) {
      this.reconnectAttempts += 1;
      const attempt = this.reconnectAttempts;
      this.teardownResourcesOnly();
      this.pendingBackgroundRestore = true;
      this.emitPhase('reconnecting');
      const nextOptions = this.lastOptions;
      const backoffMs = immediate ? 350 : 1200 * Math.pow(2, attempt - 1);
      this.reconnectTimer = window.setTimeout(() => {
        this.reconnectTimer = null;
        if (
          !this.isDisconnected &&
          seq === this.connectionSeq &&
          !this.receivedQuotaError &&
          !this.receivedIdleTimeout
        ) {
          void this.openInternal(seq, nextOptions);
        }
      }, backoffMs);
      return;
    }

    // When minimized/screen-locked, keep session alive in restoring state so returning online or unlocking resumes cleanly
    if (this.hasOpenedOnce && isHidden) {
      this.teardownResourcesOnly();
      this.pendingBackgroundRestore = true;
      this.emitPhase('reconnecting');
      return;
    }

    this.isDisconnected = true;
    this.pendingBackgroundRestore = false;
    this.teardownResourcesOnly();
    if (this.foregroundServiceActive) {
      stopNativeVoiceForegroundService();
      this.foregroundServiceActive = false;
    }
    this.clearBackgroundMediaSession();
    this.emitPhase('error');
    this.callbacks?.onError(
      'Live Voice connection interrupted. Tap the microphone button to reconnect.'
    );
  }

  ensureBackgroundContinuity(): void {
    if (this.isDisconnected) return;
    if (this.inputCtx && this.inputCtx.state === 'suspended') {
      void this.inputCtx.resume().catch(() => {});
    }
    if (this.outputCtx && this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }
    void this.requestWakeLock();

    const hasEndedTrack =
      this.stream?.getAudioTracks().some((t) => t.readyState === 'ended') ?? false;
    const socketBroken =
      !this.ws ||
      this.ws.readyState === WebSocket.CLOSED ||
      this.ws.readyState === WebSocket.CLOSING;

    if (
      (this.pendingBackgroundRestore || hasEndedTrack || socketBroken) &&
      !this.isOpening &&
      this.lastOptions
    ) {
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }
      this.reconnectAttempts = 0;
      this.teardownResourcesOnly();
      this.emitPhase('reconnecting');
      void this.openInternal(this.connectionSeq, this.lastOptions);
    }
  }

  private async openInternal(
    seq: number,
    options: LiveVoiceConnectOptions
  ): Promise<void> {
    if (this.isDisconnected || seq !== this.connectionSeq || this.isOpening) return;
    this.isOpening = true;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.isOpening = false;
      this.isDisconnected = true;
      if (this.foregroundServiceActive) {
        stopNativeVoiceForegroundService();
        this.foregroundServiceActive = false;
      }
      this.clearBackgroundMediaSession();
      this.emitPhase('error');
      this.callbacks?.onError('Microphone access is not supported in this browser.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      this.isOpening = false;
      if (this.isDisconnected || seq !== this.connectionSeq) return;
      const domErr = err as { name?: string };
      const isHidden =
        typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const isTransientBusy =
        domErr?.name === 'NotReadableError' || domErr?.name === 'TrackStartError';

      if (this.hasOpenedOnce && (isHidden || isTransientBusy)) {
        this.pendingBackgroundRestore = true;
        this.emitPhase('reconnecting');
        if (!isHidden) {
          this.scheduleRecovery(seq, false);
        }
        return;
      }

      this.isDisconnected = true;
      if (this.foregroundServiceActive) {
        stopNativeVoiceForegroundService();
        this.foregroundServiceActive = false;
      }
      this.clearBackgroundMediaSession();
      this.emitPhase('error');
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        this.callbacks?.onError(
          'Microphone access was blocked by Android/browser policy. Allow microphone permission and tap the microphone button again.'
        );
      } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        this.callbacks?.onError('No microphone detected on this device.');
      } else if (isTransientBusy) {
        this.callbacks?.onError(
          'Microphone is temporarily busy in another app. Close other audio apps and retry.'
        );
      } else {
        this.callbacks?.onError('Unable to open microphone for Live Voice.');
      }
      return;
    }

    if (this.isDisconnected || seq !== this.connectionSeq) {
      this.isOpening = false;
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.stream = stream;
    stream.getAudioTracks().forEach((track) => {
      track.onended = () => {
        if (!this.isDisconnected && seq === this.connectionSeq) {
          this.scheduleRecovery(seq, false);
        }
      };
    });

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;

    try {
      this.inputCtx = new AudioCtx({ sampleRate: 16000 });
    } catch {
      this.inputCtx = new AudioCtx();
    }

    try {
      this.outputCtx = new AudioCtx({ sampleRate: 24000 });
    } catch {
      this.outputCtx = new AudioCtx();
    }

    this.inputCtx.onstatechange = () => {
      if (
        !this.isDisconnected &&
        seq === this.connectionSeq &&
        this.inputCtx?.state === 'suspended'
      ) {
        void this.inputCtx.resume().catch(() => {});
      }
    };
    this.outputCtx.onstatechange = () => {
      if (
        !this.isDisconnected &&
        seq === this.connectionSeq &&
        this.outputCtx?.state === 'suspended'
      ) {
        void this.outputCtx.resume().catch(() => {});
      }
    };

    if (this.inputCtx.state === 'suspended') {
      await this.inputCtx.resume().catch(() => {});
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume().catch(() => {});
    }

    // Near-silent output keepalive prevents Android Chrome from freezing WebAudio when minimized or screen-locked
    try {
      const osc = this.outputCtx.createOscillator();
      const gain = this.outputCtx.createGain();
      osc.frequency.value = 18;
      gain.gain.value = 0.00001;
      osc.connect(gain);
      gain.connect(this.outputCtx.destination);
      osc.start();
      this.keepaliveOsc = osc;
      this.keepaliveGain = gain;
    } catch {
      // Non-fatal if AudioContext oscillator creation fails
    }

    if (this.isDisconnected || seq !== this.connectionSeq) {
      this.isOpening = false;
      this.teardownResourcesOnly();
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const params = new URLSearchParams({
      speed: options.speakingSpeed,
      voice: options.voiceName,
      lang: options.voiceLanguage,
    });
    const freshContext = (options.getRecentContext?.() ?? options.recentContext ?? '').trim();
    if (freshContext) {
      params.set('context', freshContext.slice(0, 550));
    }

    const ws = new WebSocket(
      `${protocol}://${window.location.host}/api/live-voice?${params.toString()}`
    );
    this.ws = ws;
    this.isOpening = false;

    ws.onopen = () => {
      if (this.isDisconnected || seq !== this.connectionSeq) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
        return;
      }
      this.hasOpenedOnce = true;
      this.pendingBackgroundRestore = false;
      this.reconnectAttempts = 0;
      if (this.heartbeatTimer !== null) {
        window.clearInterval(this.heartbeatTimer);
      }
      this.heartbeatTimer = window.setInterval(() => {
        if (
          !this.isDisconnected &&
          seq === this.connectionSeq &&
          this.ws?.readyState === WebSocket.OPEN
        ) {
          try {
            this.ws.send(JSON.stringify({ ping: Date.now() }));
          } catch {
            // Ignore transient send failures
          }
        }
      }, 18000);
      this.startMicStreaming(seq);
    };

    ws.onmessage = (event) => {
      if (this.isDisconnected || seq !== this.connectionSeq) return;
      try {
        const msg = JSON.parse(event.data as string) as {
          pong?: number;
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          openApp?: { appName: string; searchQuery?: string };
          openWorkspace?: { section: string; query?: string };
          memoryAction?: {
            action: string;
            content?: string;
            category?: string;
            reminderAt?: string;
          };
          musicAction?: {
            action: string;
            query?: string;
            category?: string;
            volumePercent?: number;
          };
          phoneAction?: PhoneControlActionPayload;
          interrupted?: boolean;
          turnComplete?: boolean;
          idleTimeout?: boolean;
          error?: string;
          code?: string;
          quotaType?: QuotaLimitInfo['quotaType'];
          quotaLabel?: string;
          retryAfterSeconds?: number;
          retryAt?: number;
        };

        if (typeof msg.pong === 'number') {
          return;
        }

        if (msg.error) {
          let quotaInfo: QuotaLimitInfo | undefined;
          if (msg.code === 'QUOTA_EXCEEDED' && msg.quotaType && msg.retryAt) {
            this.receivedQuotaError = true;
            quotaInfo = {
              quotaType: msg.quotaType,
              quotaLabel: msg.quotaLabel || 'API Quota Limit',
              retryAfterSeconds: msg.retryAfterSeconds || 60,
              retryAt: msg.retryAt,
              message: msg.error,
            };
          }
          if (msg.idleTimeout) {
            this.receivedIdleTimeout = true;
          }
          this.isDisconnected = true;
          this.pendingBackgroundRestore = false;
          this.teardownResourcesOnly();
          if (this.foregroundServiceActive) {
            stopNativeVoiceForegroundService();
            this.foregroundServiceActive = false;
          }
          this.clearBackgroundMediaSession();
          this.emitPhase(msg.idleTimeout ? 'idle' : 'error');
          this.callbacks?.onError(msg.error, quotaInfo);
          return;
        }

        if (msg.ready) {
          this.emitPhase('listening');
        }

        if (msg.inputTranscript) {
          this.callbacks?.onInputTranscript(msg.inputTranscript);
        }

        if (msg.outputTranscript) {
          this.callbacks?.onOutputTranscript(msg.outputTranscript);
        }

        if (msg.openApp?.appName) {
          this.callbacks?.onOpenApp?.(
            msg.openApp.appName,
            msg.openApp.searchQuery
          );
        }

        if (msg.openWorkspace?.section) {
          this.callbacks?.onOpenWorkspace?.(
            msg.openWorkspace.section,
            msg.openWorkspace.query
          );
        }

        if (msg.memoryAction?.action) {
          this.callbacks?.onMemoryAction?.(msg.memoryAction);
        }

        if (msg.musicAction?.action) {
          this.callbacks?.onMusicAction?.(msg.musicAction);
        }

        if (msg.phoneAction?.action) {
          this.callbacks?.onPhoneAction?.(msg.phoneAction);
        }

        if (msg.interrupted) {
          this.clearAudioQueue();
          this.callbacks?.onAiLevel(0);
          this.emitPhase('listening');
        }

        if (msg.audio) {
          this.emitPhase('speaking');
          this.schedulePcmAudioChunk(msg.audio, seq);
        }

        if (msg.turnComplete) {
          this.callbacks?.onTurnComplete?.();
          if (this.activeSources.size === 0) {
            this.callbacks?.onAiLevel(0);
            this.emitPhase('listening');
          }
        }
      } catch {
        // Ignore malformed server message
      }
    };

    ws.onerror = () => {
      if (
        this.isDisconnected ||
        seq !== this.connectionSeq ||
        this.receivedQuotaError ||
        this.receivedIdleTimeout
      ) {
        return;
      }
      // Let onclose handle safe reconnect attempt or error state
    };

    ws.onclose = () => {
      if (
        this.isDisconnected ||
        seq !== this.connectionSeq ||
        this.receivedQuotaError ||
        this.receivedIdleTimeout
      ) {
        return;
      }
      this.scheduleRecovery(seq, false);
    };
  }

  private startMicStreaming(seq: number): void {
    if (!this.stream || !this.inputCtx || !this.ws) return;

    const source = this.inputCtx.createMediaStreamSource(this.stream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);

    // Connect through a zero-gain node to keep onaudioprocess active without local mic echo
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);

    this.sourceNode = source;
    this.processor = processor;

    const inputRate = this.inputCtx.sampleRate;

    processor.onaudioprocess = (ev) => {
      if (
        this.isDisconnected ||
        seq !== this.connectionSeq ||
        !this.ws ||
        this.ws.readyState !== WebSocket.OPEN
      ) {
        return;
      }

      if (this.isMuted) {
        this.callbacks?.onUserLevel(0);
        return;
      }

      const raw = ev.inputBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < raw.length; i++) {
        sumSquares += raw[i] * raw[i];
      }
      const rms = Math.sqrt(sumSquares / raw.length);
      const now = Date.now();
      const SPEECH_THRESHOLD = 0.011;
      const HANGOVER_MS = 1600;

      // Adaptive echo gate while AI audio is actively playing:
      // suppresses loudspeaker bleed while letting real user speech barge-in cleanly
      const isAiSpeaking = this.activeSources.size > 0;
      if (isAiSpeaking && rms < 0.024) {
        this.callbacks?.onUserLevel(0);
        if (now - this.lastVoiceDetectedAt <= HANGOVER_MS) {
          const silentLen = Math.round((raw.length * 16000) / inputRate);
          if (!this.cachedSilentBase64 || this.cachedSilentLength !== silentLen) {
            this.cachedSilentLength = silentLen;
            this.cachedSilentBase64 = float32ToPcm16Base64(new Float32Array(silentLen));
          }
          this.ws.send(JSON.stringify({ audio: this.cachedSilentBase64 }));
        }
        return;
      }

      const pcm16k = downsampleFloat32(raw, inputRate, 16000);
      const base64 = float32ToPcm16Base64(pcm16k);

      if (rms >= SPEECH_THRESHOLD) {
        const wasGated = now - this.lastVoiceDetectedAt > HANGOVER_MS;
        this.lastVoiceDetectedAt = now;
        this.callbacks?.onUserLevel(Math.min(1, rms * 5.5));
        // Flush 1 buffered pre-roll frame on speech onset so first syllable is crisp
        if (wasGated && this.preRollFrameBase64) {
          this.ws.send(JSON.stringify({ audio: this.preRollFrameBase64 }));
          this.preRollFrameBase64 = null;
        }
        this.ws.send(JSON.stringify({ audio: base64 }));
        return;
      }

      this.callbacks?.onUserLevel(0);

      // Keep streaming briefly after speech ends (~1.6s) so Gemini VAD finalizes cleanly,
      // then gate silent frames to conserve Live API quota
      if (now - this.lastVoiceDetectedAt <= HANGOVER_MS) {
        this.ws.send(JSON.stringify({ audio: base64 }));
      } else {
        this.preRollFrameBase64 = base64;
      }
    };
  }

  private schedulePcmAudioChunk(base64Audio: string, seq: number): void {
    if (!this.outputCtx || this.isDisconnected || seq !== this.connectionSeq) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume().catch(() => {});
    }

    const samples = base64ToFloat32Pcm24k(base64Audio);
    if (samples.length === 0) return;

    let sumSquares = 0;
    for (let i = 0; i < samples.length; i += 4) {
      sumSquares += samples[i] * samples[i];
    }
    const aiRms = Math.sqrt(sumSquares / Math.max(1, samples.length / 4));
    this.callbacks?.onAiLevel(Math.min(1, aiRms * 4.5));

    const audioBuffer = this.outputCtx.createBuffer(1, samples.length, 24000);
    audioBuffer.copyToChannel(samples, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startTime = Math.max(now + 0.01, this.nextStartTime);
    this.nextStartTime = startTime + audioBuffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (
        this.activeSources.size === 0 &&
        !this.isDisconnected &&
        seq === this.connectionSeq
      ) {
        this.callbacks?.onAiLevel(0);
        this.emitPhase('listening');
      }
    };

    source.start(startTime);
  }

  private clearAudioQueue(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (muted) {
      this.callbacks?.onUserLevel(0);
    }
    if (this.foregroundServiceActive && !this.isDisconnected) {
      const nextPhase =
        this.currentPhase === 'speaking' ||
        this.currentPhase === 'reconnecting' ||
        this.currentPhase === 'connecting'
          ? this.currentPhase
          : 'listening';
      updateNativeVoiceForegroundService({
        phase: muted ? 'muted' : nextPhase,
        isMuted: muted,
      });
    }
  }

  sendToolResult(callId: string | undefined, result: Record<string, unknown>): void {
    if (!callId || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify({ toolResult: { callId, result } }));
    } catch {
      // Ignore send error on closing socket
    }
  }

  private teardownResourcesOnly(): void {
    this.isOpening = false;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    this.clearAudioQueue();

    if (this.keepaliveOsc) {
      try {
        this.keepaliveOsc.stop();
        this.keepaliveOsc.disconnect();
      } catch {
        // Ignore
      }
      this.keepaliveOsc = null;
    }
    if (this.keepaliveGain) {
      try {
        this.keepaliveGain.disconnect();
      } catch {
        // Ignore
      }
      this.keepaliveGain = null;
    }

    if (this.processor) {
      this.processor.onaudioprocess = null;
      try {
        this.processor.disconnect();
      } catch {
        // Ignore
      }
      this.processor = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }

    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      this.stream = null;
    }

    if (this.inputCtx) {
      this.inputCtx.onstatechange = null;
      void this.inputCtx.close();
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      this.outputCtx.onstatechange = null;
      void this.outputCtx.close();
      this.outputCtx = null;
    }
  }

  disconnect(): void {
    this.connectionSeq += 1;
    this.isDisconnected = true;
    this.pendingBackgroundRestore = false;
    this.teardownResourcesOnly();
    this.releaseWakeLock();
    if (this.foregroundServiceActive) {
      stopNativeVoiceForegroundService();
      this.foregroundServiceActive = false;
    }
    this.clearBackgroundMediaSession();
    this.callbacks?.onUserLevel(0);
    this.callbacks?.onAiLevel(0);
    this.currentPhase = 'idle';
    this.callbacks?.onPhaseChange('idle');
  }
}
