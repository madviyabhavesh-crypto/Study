import type { NativePhoneBridge } from './androidPhoneControlService';
import {
  getPhoneBridge,
  inspectVisibleUiElements,
  redactSensitiveScreenText,
} from './androidPhoneControlService';

export interface ScreenShareSnapshot {
  isSharing: boolean;
  isStarting: boolean;
  isAnalyzing: boolean;
  source: 'media_projection' | 'display_media' | 'none';
  startedAtMs: number | null;
  lastCapturedAtMs: number | null;
  lastSummary: string | null;
  lastQuestion: string | null;
  privacyWarning: string | null;
  previewDataUrl: string | null;
  error: string | null;
}

export interface ScreenShareSupportStatus {
  supported: boolean;
  mode: 'media_projection' | 'display_media' | 'unsupported';
  reason: string | null;
}

type ScreenShareListener = (snap: ScreenShareSnapshot) => void;

type MediaProjectionBridge = NativePhoneBridge & {
  isMediaProjectionSupported?: () => boolean;
  isMediaProjectionActive?: () => boolean;
  requestMediaProjectionStart?: () => boolean | Promise<boolean> | void;
  stopMediaProjection?: () => boolean;
  captureMediaProjectionFrame?: () => string | Promise<string>;
};

interface WindowWithMediaProjectionHooks extends Window {
  __bhaveshMediaProjectionCallback?: (granted: boolean, error?: string) => void;
  __bhaveshOnMediaProjectionStopped?: () => void;
}

const BANKING_OR_CREDENTIAL_PATTERN =
  /\b(password|passcode|otp|one[-\s]?time\s*password|pin\s*code|upi\s*pin|mpin|cvv|card\s*number|net\s*banking|netbanking|mobile\s*banking|ifsc|account\s*balance|credit\s*card|debit\s*card|secret\s*key|api\s*key|passkey|enter\s*pin|upi\s*id|sbi\s*yono|hdfc|icici|kotak|axis\s*mobile|paytm\s*pin|phonepe\s*pin|gpay\s*pin)\b/i;

class BhaveshScreenShareEngine {
  private stream: MediaStream | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private listeners = new Set<ScreenShareListener>();
  private pendingNativeProjectionResolve:
    | ((result: { granted: boolean; error?: string }) => void)
    | null = null;
  private hooksInstalled = false;

  private state: ScreenShareSnapshot = {
    isSharing: false,
    isStarting: false,
    isAnalyzing: false,
    source: 'none',
    startedAtMs: null,
    lastCapturedAtMs: null,
    lastSummary: null,
    lastQuestion: null,
    privacyWarning: null,
    previewDataUrl: null,
    error: null,
  };

  constructor() {
    this.installNativeProjectionHooks();
  }

  private installNativeProjectionHooks(): void {
    if (this.hooksInstalled || typeof window === 'undefined') return;
    this.hooksInstalled = true;

    const win = window as WindowWithMediaProjectionHooks;

    const resolvePending = (granted: boolean, error?: string) => {
      if (this.pendingNativeProjectionResolve) {
        const resolver = this.pendingNativeProjectionResolve;
        this.pendingNativeProjectionResolve = null;
        resolver({ granted, error });
      }
    };

    win.__bhaveshMediaProjectionCallback = (granted: boolean, error?: string) => {
      resolvePending(Boolean(granted), error);
    };

    win.__bhaveshOnMediaProjectionStopped = () => {
      if (this.state.isSharing && this.state.source === 'media_projection') {
        this.stopSharing();
      }
    };

    window.addEventListener('bhavesh-media-projection-result', (ev: Event) => {
      const detail = (ev as CustomEvent<{ granted?: boolean; error?: string }>)
        ?.detail;
      if (detail) {
        resolvePending(Boolean(detail.granted), detail.error);
      }
    });

    window.addEventListener('bhavesh-media-projection-stopped', () => {
      if (this.state.isSharing && this.state.source === 'media_projection') {
        this.stopSharing();
      }
    });
  }

  getSnapshot(): ScreenShareSnapshot {
    return { ...this.state };
  }

  subscribe(listener: ScreenShareListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  private updateState(partial: Partial<ScreenShareSnapshot>): void {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  getSupportStatus(): ScreenShareSupportStatus {
    const bridge = getPhoneBridge() as MediaProjectionBridge | null;
    if (bridge?.requestMediaProjectionStart) {
      let nativeSupported = true;
      if (bridge.isMediaProjectionSupported) {
        try {
          nativeSupported = Boolean(bridge.isMediaProjectionSupported());
        } catch {
          nativeSupported = true;
        }
      }
      if (nativeSupported) {
        return {
          supported: true,
          mode: 'media_projection',
          reason: null,
        };
      }
      return {
        supported: false,
        mode: 'unsupported',
        reason:
          'Android MediaProjection is unsupported on this Android OS version (requires Android 5.0+ with native projection bridge).',
      };
    }

    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      return {
        supported: false,
        mode: 'unsupported',
        reason:
          'Live screen sharing requires a secure HTTPS connection (or localhost).',
      };
    }

    if (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getDisplayMedia)
    ) {
      return {
        supported: true,
        mode: 'display_media',
        reason: null,
      };
    }

    const isAndroid =
      typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

    return {
      supported: false,
      mode: 'unsupported',
      reason: isAndroid
        ? 'Android Chrome and standard mobile WebViews do not support web getDisplayMedia(). Live Android screen sharing requires the Bhavesh native Android MediaProjection bridge (window.BhaveshPhoneBridge.requestMediaProjectionStart).'
        : 'This browser does not support screen sharing (DisplayMedia API unavailable). Try Chrome or Edge on desktop, or the Bhavesh Android app.',
    };
  }

  private waitForNativeProjectionDecision(
    bridge: MediaProjectionBridge
  ): Promise<{ granted: boolean; error?: string }> {
    return new Promise((resolve) => {
      let settled = false;
      let pollId: number | null = null;
      let timeoutId: number | null = null;

      const finish = (res: { granted: boolean; error?: string }) => {
        if (settled) return;
        settled = true;
        if (pollId !== null) window.clearInterval(pollId);
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        if (this.pendingNativeProjectionResolve === finish) {
          this.pendingNativeProjectionResolve = null;
        }
        resolve(res);
      };

      this.pendingNativeProjectionResolve = finish;

      if (bridge.isMediaProjectionActive) {
        pollId = window.setInterval(() => {
          try {
            if (bridge.isMediaProjectionActive?.()) {
              finish({ granted: true });
            }
          } catch {
            // Ignore poll failure
          }
        }, 220);
      }

      timeoutId = window.setTimeout(() => {
        finish({
          granted: false,
          error:
            'Android MediaProjection permission prompt timed out or was cancelled.',
        });
      }, 45000);
    });
  }

  private async waitForVideoFrameReady(video: HTMLVideoElement): Promise<void> {
    if (video.readyState >= 2 && video.videoWidth > 0) return;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('loadeddata', onReady);
        window.clearTimeout(timer);
        resolve();
      };
      const onReady = () => {
        if (video.videoWidth > 0) {
          finish();
        }
      };
      const timer = window.setTimeout(finish, 1500);
      video.addEventListener('loadedmetadata', onReady);
      video.addEventListener('loadeddata', onReady);
    });
  }

  /**
   * Starts a live screen-sharing session ONLY after explicit user permission.
   * Calls native Android MediaProjection bridge when wrapped as APK, or DisplayMedia API directly on the user gesture tick.
   */
  async startSharing(): Promise<{ ok: boolean; message: string }> {
    if (this.state.isSharing) {
      return { ok: true, message: 'Live screen sharing is already active.' };
    }

    this.installNativeProjectionHooks();
    const support = this.getSupportStatus();
    if (!support.supported) {
      const msg =
        support.reason || 'Live screen sharing is unsupported on this device.';
      this.updateState({ isStarting: false, isSharing: false, error: msg });
      return { ok: false, message: msg };
    }

    const bridge = getPhoneBridge() as MediaProjectionBridge | null;

    if (support.mode === 'media_projection' && bridge?.requestMediaProjectionStart) {
      this.updateState({
        isStarting: true,
        error: null,
        privacyWarning: null,
      });

      try {
        // Install async callback listener BEFORE triggering native ActivityResultLauncher
        const asyncDecisionPromise = this.waitForNativeProjectionDecision(bridge);
        const rawReturn = bridge.requestMediaProjectionStart();

        let granted = false;
        let nativeError: string | undefined;

        if (rawReturn instanceof Promise) {
          const awaited = await rawReturn;
          granted = Boolean(awaited);
          this.pendingNativeProjectionResolve = null;
        } else if (rawReturn === false) {
          granted = false;
          this.pendingNativeProjectionResolve = null;
        } else if (rawReturn === true && !bridge.isMediaProjectionActive) {
          // Legacy synchronous bridge returning true directly on approval
          granted = true;
          this.pendingNativeProjectionResolve = null;
        } else if (bridge.isMediaProjectionActive?.() === true) {
          granted = true;
          this.pendingNativeProjectionResolve = null;
        } else {
          // Native Android ActivityResultLauncher flow: wait for callback/event/active status
          const decision = await asyncDecisionPromise;
          granted = decision.granted;
          nativeError = decision.error;
        }

        if (granted) {
          this.updateState({
            isSharing: true,
            isStarting: false,
            source: 'media_projection',
            startedAtMs: Date.now(),
            error: null,
          });
          void this.captureCurrentFrame();
          return {
            ok: true,
            message: 'Android MediaProjection screen sharing started with Privacy Shield active.',
          };
        }

        const declinedMsg =
          nativeError ||
          'Android MediaProjection screen capture permission was declined.';
        this.updateState({
          isStarting: false,
          isSharing: false,
          error: declinedMsg,
        });
        return { ok: false, message: declinedMsg };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to start Android MediaProjection.';
        this.updateState({ isStarting: false, isSharing: false, error: msg });
        return { ok: false, message: msg };
      }
    }

    // Browser DisplayMedia path: invoke getDisplayMedia() synchronously before any state emits if needed,
    // preserving browser transient user activation inside the Start Sharing tap.
    let displayPromise: Promise<MediaStream>;
    try {
      displayPromise = navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 2, max: 5 },
        },
        audio: false,
      });
    } catch (syncErr) {
      const msg = this.formatDisplayMediaError(syncErr);
      this.updateState({ isStarting: false, isSharing: false, error: msg });
      return { ok: false, message: msg };
    }

    this.updateState({
      isStarting: true,
      error: null,
      privacyWarning: null,
    });

    try {
      const stream = await displayPromise;
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        stream.getTracks().forEach((t) => t.stop());
        const msg = 'No screen or window video track was selected.';
        this.updateState({ isStarting: false, error: msg });
        return { ok: false, message: msg };
      }

      videoTrack.onended = () => {
        this.stopSharing();
      };

      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play().catch(() => {});
      await this.waitForVideoFrameReady(video);

      this.stream = stream;
      this.videoEl = video;

      this.updateState({
        isSharing: true,
        isStarting: false,
        source: 'display_media',
        startedAtMs: Date.now(),
        error: null,
      });

      void this.captureCurrentFrame();

      return {
        ok: true,
        message: 'Live screen sharing started with Privacy Shield active.',
      };
    } catch (err) {
      const msg = this.formatDisplayMediaError(err);
      this.updateState({ isStarting: false, isSharing: false, error: msg });
      return { ok: false, message: msg };
    }
  }

  private formatDisplayMediaError(err: unknown): string {
    if (!(err instanceof Error)) {
      return 'Screen sharing is unavailable on this browser or device.';
    }
    const raw = err.message || '';
    if (/permission[s]?[-\s]?policy|display-capture/i.test(raw)) {
      return 'Screen capture is blocked by this embedded frame Permissions-Policy (display-capture). Open Bhavesh AI in a standalone browser tab or Android native app.';
    }
    if (err.name === 'NotAllowedError') {
      return 'Screen capture permission was cancelled or denied. Tap Start Sharing and allow screen selection to continue.';
    }
    if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') {
      return 'No shareable screen or window source was found on this device.';
    }
    if (err.name === 'NotReadableError' || err.name === 'AbortError') {
      return 'Your browser or OS could not capture the selected screen source. Check OS screen-recording permission and retry.';
    }
    if (err.name === 'NotSupportedError' || err.name === 'TypeError') {
      return 'Screen sharing (getDisplayMedia) is not supported in this browser. Use Android native MediaProjection or desktop Chrome/Edge.';
    }
    return raw || 'Could not start screen sharing.';
  }

  /**
   * Immediately terminates live screen capture and clears all in-memory frames.
   */
  stopSharing(): void {
    this.pendingNativeProjectionResolve = null;

    const bridge = getPhoneBridge() as MediaProjectionBridge | null;
    try {
      bridge?.stopMediaProjection?.();
    } catch {
      // Ignore bridge teardown errors
    }

    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      this.stream = null;
    }

    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.srcObject = null;
      } catch {
        // Ignore
      }
      this.videoEl = null;
    }

    this.updateState({
      isSharing: false,
      isStarting: false,
      isAnalyzing: false,
      source: 'none',
      startedAtMs: null,
      previewDataUrl: null,
      privacyWarning: null,
      error: null,
    });
  }

  private async captureCurrentFrame(): Promise<{
    base64?: string;
    dataUrl?: string;
    accessibilityText?: string;
    privacyBlockedReason?: string;
    sessionEnded?: boolean;
  }> {
    const bridge = getPhoneBridge() as MediaProjectionBridge | null;

    // Verify native MediaProjection is still alive if active status hook exists
    if (
      this.state.source === 'media_projection' &&
      bridge?.isMediaProjectionActive &&
      bridge.isMediaProjectionActive() === false
    ) {
      this.stopSharing();
      return { sessionEnded: true };
    }

    // Inspect accessibility text for password / banking protection
    let rawAccessibilityText = '';
    if (bridge?.isAccessibilityEnabled?.() && bridge?.readScreenContent) {
      try {
        rawAccessibilityText = (bridge.readScreenContent() || '').trim();
      } catch {
        rawAccessibilityText = '';
      }
    }

    if (
      rawAccessibilityText &&
      BANKING_OR_CREDENTIAL_PATTERN.test(rawAccessibilityText)
    ) {
      return {
        accessibilityText: redactSensitiveScreenText(rawAccessibilityText),
        privacyBlockedReason:
          'Privacy Shield paused screen reading because banking, OTP, PIN, or password fields were detected on screen.',
      };
    }

    // Check active or filled password fields locally
    if (typeof document !== 'undefined') {
      const hasVisiblePassword = Array.from(
        document.querySelectorAll('input[type="password"]')
      ).some((el) => {
        const htmlEl = el as HTMLElement;
        const inputEl = el as HTMLInputElement;
        return (
          htmlEl.offsetParent !== null &&
          (inputEl.value.length > 0 || document.activeElement === inputEl)
        );
      });
      if (hasVisiblePassword) {
        return {
          privacyBlockedReason:
            'Privacy Shield protected an active password input field.',
        };
      }
    }

    if (this.state.source === 'media_projection' && bridge?.captureMediaProjectionFrame) {
      const rawB64 = String(
        (await Promise.resolve(bridge.captureMediaProjectionFrame())) || ''
      ).trim();
      const cleanB64 = rawB64.replace(/^data:image\/\w+;base64,/, '');
      if (cleanB64) {
        const dataUrl = `data:image/jpeg;base64,${cleanB64}`;
        this.updateState({
          lastCapturedAtMs: Date.now(),
          previewDataUrl: dataUrl,
        });
        return {
          base64: cleanB64,
          dataUrl,
          accessibilityText: rawAccessibilityText
            ? redactSensitiveScreenText(rawAccessibilityText)
            : undefined,
        };
      }
    }

    if (this.videoEl && this.stream && this.stream.active) {
      await this.waitForVideoFrameReady(this.videoEl);
      if (this.videoEl.videoWidth > 0 && this.videoEl.videoHeight > 0) {
        const width = Math.min(1280, this.videoEl.videoWidth);
        const height = Math.min(720, this.videoEl.videoHeight);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(this.videoEl, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          const base64 = dataUrl.split(',')[1] || '';
          this.updateState({
            lastCapturedAtMs: Date.now(),
            previewDataUrl: dataUrl,
          });
          return {
            base64,
            dataUrl,
            accessibilityText: rawAccessibilityText
              ? redactSensitiveScreenText(rawAccessibilityText)
              : undefined,
          };
        }
      }
    }

    return {
      accessibilityText: rawAccessibilityText
        ? redactSensitiveScreenText(rawAccessibilityText)
        : undefined,
    };
  }

  async analyzeSharedScreen(options: {
    question?: string;
    mode?: 'summarize' | 'read_aloud' | 'qa';
    language?: 'hi' | 'en';
  }): Promise<{ ok: boolean; summary: string; privacyBlocked?: boolean }> {
    if (!this.state.isSharing) {
      return {
        ok: false,
        summary:
          options.language === 'hi'
            ? 'लाइव स्क्रीन शेयरिंग अभी चालू नहीं है। पहले Start Sharing पर टैप करें।'
            : 'Live screen sharing is not active yet. Tap Start Sharing first.',
      };
    }

    this.updateState({ isAnalyzing: true, error: null, privacyWarning: null });
    try {
      const captured = await this.captureCurrentFrame();
      if (captured.sessionEnded) {
        return {
          ok: false,
          summary:
            options.language === 'hi'
              ? 'स्क्रीन शेयरिंग सेशन समाप्त हो गया है। फिर से Start Sharing करें।'
              : 'Screen sharing session ended on Android. Tap Start Sharing to begin a new session.',
        };
      }

      if (captured.privacyBlockedReason) {
        this.updateState({
          isAnalyzing: false,
          privacyWarning: captured.privacyBlockedReason,
          lastSummary: captured.privacyBlockedReason,
        });
        return {
          ok: true,
          privacyBlocked: true,
          summary:
            options.language === 'hi'
              ? 'प्राइवेसी सुरक्षा सक्रिय है: पासवर्ड, OTP या बैंकिंग जानकारी स्क्रीन पर दिखने के कारण इसे नहीं पढ़ा गया।'
              : captured.privacyBlockedReason,
        };
      }

      if (!captured.base64 && !captured.accessibilityText) {
        const msg =
          options.language === 'hi'
            ? 'शेयर की गई स्क्रीन से फ़्रेम कैप्चर नहीं हो सका। कृपया स्क्रीन शेयरिंग दोबारा शुरू करें।'
            : 'Could not capture a live frame from the shared screen. Please restart screen sharing.';
        this.updateState({
          isAnalyzing: false,
          error: msg,
        });
        return {
          ok: false,
          summary: msg,
        };
      }

      // Add compact UI element context if Accessibility is active
      let combinedText = captured.accessibilityText || '';
      const uiInspection = inspectVisibleUiElements();
      if (uiInspection.source === 'accessibility' && uiInspection.elements.length > 0) {
        const elementList = uiInspection.elements
          .slice(0, 12)
          .map((e) => `[${e.role}] ${e.label}`)
          .join(', ');
        combinedText = `${combinedText}\nVisible interactive controls: ${elementList}`.trim();
      }

      const res = await fetch('/api/vision/screen-understand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: captured.base64,
          mimeType: 'image/jpeg',
          screenText: combinedText ? redactSensitiveScreenText(combinedText) : undefined,
          question: options.question,
          mode: options.mode || (options.question ? 'qa' : 'summarize'),
          language: options.language || 'en',
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          (errBody as { error?: string }).error || 'Unable to understand shared screen.'
        );
      }

      const data = (await res.json()) as { summary?: string };
      const summary =
        (data.summary || '').trim() || 'Shared screen analyzed.';
      this.updateState({
        isAnalyzing: false,
        lastSummary: summary,
        lastQuestion: options.question || null,
      });
      return { ok: true, summary };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Screen understanding failed.';
      this.updateState({ isAnalyzing: false, error: msg });
      return { ok: false, summary: msg };
    }
  }
}

export const screenShareEngine = new BhaveshScreenShareEngine();
