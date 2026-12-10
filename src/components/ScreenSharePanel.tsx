import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  ArrowDown,
  ArrowUp,
  Cast,
  Check,
  ExternalLink,
  Loader2,
  MonitorStop,
  MonitorUp,
  MousePointerClick,
  Send,
  ShieldAlert,
  ShieldCheck,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import {
  getAccessibilityServiceStatus,
  inspectVisibleUiElements,
  openPhoneSettingTarget,
  performAccessibleScroll,
  performPermittedButtonAction,
  performSystemNavigationAction,
  type AccessibleUiElement,
} from '../services/androidPhoneControlService';
import {
  screenShareEngine,
  type ScreenShareSnapshot,
} from '../services/screenShareService';
import type { AssistantSettings } from '../types/assistant';

interface ScreenSharePanelProps {
  settings: AssistantSettings;
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  onSpeakText?: (text: string) => void;
  onOpenAccessibilityPanel: () => void;
}

export const ScreenSharePanel: React.FC<ScreenSharePanelProps> = ({
  settings,
  onUpdateSettings,
  onSpeakText,
  onOpenAccessibilityPanel,
}) => {
  const [snap, setSnap] = useState<ScreenShareSnapshot>(() =>
    screenShareEngine.getSnapshot()
  );
  const [supportStatus, setSupportStatus] = useState(() =>
    screenShareEngine.getSupportStatus()
  );
  const [accessibilityStatus, setAccessibilityStatus] = useState(() =>
    getAccessibilityServiceStatus()
  );
  const [question, setQuestion] = useState('');
  const [askConsentModal, setAskConsentModal] = useState(false);
  const [navNotice, setNavNotice] = useState<string | null>(null);
  const [navElements, setNavElements] = useState<AccessibleUiElement[]>([]);
  const [pendingNavClick, setPendingNavClick] = useState<string | null>(null);

  useEffect(() => {
    const unsub = screenShareEngine.subscribe(setSnap);
    const refreshEnv = () => {
      setSupportStatus(screenShareEngine.getSupportStatus());
      setAccessibilityStatus(getAccessibilityServiceStatus());
    };
    refreshEnv();
    window.addEventListener('focus', refreshEnv);
    return () => {
      unsub();
      window.removeEventListener('focus', refreshEnv);
    };
  }, []);

  const handleConfirmStartSharing = async () => {
    setAskConsentModal(false);
    // Start capture immediately in the click handler stack so browser/Android user gesture is preserved
    const startPromise = screenShareEngine.startSharing();
    const res = await startPromise;
    if (res.ok && !settings.phoneScreenAccessAuthorized) {
      onUpdateSettings({ phoneScreenAccessAuthorized: true });
    }
  };

  const handleAnalyze = async (
    mode: 'summarize' | 'read_aloud' | 'qa',
    language: 'hi' | 'en',
    q?: string
  ) => {
    const res = await screenShareEngine.analyzeSharedScreen({
      mode,
      language,
      question: q,
    });
    if (res.summary && onSpeakText) {
      onSpeakText(res.summary);
    }
  };

  const handleAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQ = question.trim();
    if (!cleanQ) return;
    const isHi =
      /[\u0900-\u097F]/.test(cleanQ) || settings.voiceLanguage === 'Hindi';
    void handleAnalyze('qa', isHi ? 'hi' : 'en', cleanQ);
    setQuestion('');
  };

  const handleInspectNavElements = () => {
    setAccessibilityStatus(getAccessibilityServiceStatus());
    const res = inspectVisibleUiElements();
    setNavElements(res.elements);
    setNavNotice(res.message);
  };

  const handleExecuteNavButton = (label: string) => {
    if (settings.phoneConfirmSensitive) {
      setPendingNavClick(label);
      return;
    }
    const res = performPermittedButtonAction(label);
    setNavNotice(res.message);
  };

  return (
    <div className="space-y-3.5">
      {/* Live Screen Sharing Indicator & Start/Stop Controls */}
      <div
        className={`rounded-2xl border p-3.5 transition-colors ${
          snap.isSharing
            ? 'border-emerald-300/75 bg-gradient-to-br from-[#063847]/90 via-[#04244d]/95 to-[#020c2c]'
            : 'border-cyan-300/40 bg-[#072366]/70'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                snap.isSharing
                  ? 'border-emerald-300/70 bg-emerald-500/25 text-emerald-200'
                  : 'border-cyan-300/50 bg-cyan-500/20 text-cyan-200'
              }`}
            >
              <Cast className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white">
                  AI Screen Share &amp; Vision
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                    snap.isSharing
                      ? 'border-emerald-300/80 bg-emerald-500/25 text-emerald-200'
                      : 'border-cyan-400/35 bg-[#020b28] text-sky-200'
                  }`}
                >
                  {snap.isSharing && (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" />
                  )}
                  {snap.isSharing
                    ? snap.source === 'media_projection'
                      ? 'SHARING · MediaProjection'
                      : 'SHARING · Screen Live'
                    : 'Sharing Off'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-sky-100/80">
                Uses Android MediaProjection API or DisplayMedia capture. Always requests permission before every session and protects banking &amp; passwords.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {!snap.isSharing ? (
            <button
              type="button"
              disabled={snap.isStarting}
              onClick={() => {
                setSupportStatus(screenShareEngine.getSupportStatus());
                setAskConsentModal(true);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/70 bg-cyan-500/35 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500/50 disabled:opacity-50"
            >
              {snap.isStarting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MonitorUp className="h-4 w-4" />
              )}
              <span>Start Sharing</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => screenShareEngine.stopSharing()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-300/80 bg-rose-500/35 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500/55"
            >
              <MonitorStop className="h-4 w-4" />
              <span>Stop Sharing Immediately</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAccessibilityPanel}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-500/20"
          >
            <Accessibility className="h-3.5 w-3.5 text-cyan-300" />
            <span>Accessibility Navigation</span>
          </button>
        </div>
      </div>

      {/* Mandatory Per-Session Permission Prompt */}
      {askConsentModal && (
        <div className="space-y-2.5 rounded-2xl border border-amber-300/75 bg-[#1a1405]/95 p-3.5">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div>
              <p className="text-xs font-semibold text-amber-100">
                Allow Screen Sharing Session?
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-amber-100/85">
                Bhavesh AI asks permission before every screen-sharing session. Only the screen/window you select will be inspected when you ask to read or explain it. Passwords, OTPs, PINs, and banking details are automatically shielded. You can stop sharing anytime.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAskConsentModal(false)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/30 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:text-white"
            >
              <X className="h-3 w-3" />
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmStartSharing()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/75 bg-cyan-500/35 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/55"
            >
              <Check className="h-3 w-3" />
              <span>Allow &amp; Choose Screen</span>
            </button>
          </div>
        </div>
      )}

      {snap.privacyWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/60 bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>{snap.privacyWarning}</span>
        </div>
      )}

      {(snap.error || (!snap.isSharing && !supportStatus.supported && supportStatus.reason)) && (
        <div className="rounded-xl border border-rose-400/50 bg-rose-500/15 px-3 py-2 text-xs leading-relaxed text-rose-200">
          {snap.error || supportStatus.reason}
        </div>
      )}

      {/* Live Preview + Explain / Read / Q&A Controls */}
      {snap.isSharing && (
        <div className="space-y-3 rounded-2xl border border-cyan-400/30 bg-[#051a4e]/80 p-3.5">
          {snap.previewDataUrl && (
            <div className="overflow-hidden rounded-xl border border-cyan-400/30 bg-[#020b28]">
              <img
                src={snap.previewDataUrl}
                alt="Shared screen preview"
                className="max-h-40 w-full object-contain"
              />
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={snap.isAnalyzing}
              onClick={() => void handleAnalyze('summarize', 'en')}
              className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-300/60 bg-cyan-500/25 py-2 text-[11px] font-semibold text-white hover:bg-cyan-500/40 disabled:opacity-50"
            >
              <Volume2 className="h-3.5 w-3.5 text-cyan-200" />
              <span>Explain (EN)</span>
            </button>
            <button
              type="button"
              disabled={snap.isAnalyzing}
              onClick={() => void handleAnalyze('summarize', 'hi')}
              className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-300/60 bg-cyan-500/25 py-2 text-[11px] font-semibold text-white hover:bg-cyan-500/40 disabled:opacity-50"
            >
              <Volume2 className="h-3.5 w-3.5 text-cyan-200" />
              <span>समझाएँ (HI)</span>
            </button>
            <button
              type="button"
              disabled={snap.isAnalyzing}
              onClick={() =>
                void handleAnalyze(
                  'read_aloud',
                  settings.voiceLanguage === 'Hindi' ? 'hi' : 'en'
                )
              }
              className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-400/40 bg-[#020b28] py-2 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
              <span>Read Text</span>
            </button>
          </div>

          <form onSubmit={handleAskSubmit} className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything about shared screen (Hindi / English)..."
              className="flex-1 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
            />
            <button
              type="submit"
              disabled={snap.isAnalyzing || !question.trim()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/70 bg-cyan-500/35 px-3 text-xs font-semibold text-white hover:bg-cyan-500/50 disabled:opacity-50"
            >
              {snap.isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>Ask</span>
            </button>
          </form>

          {snap.lastSummary && (
            <div className="rounded-xl border border-cyan-300/30 bg-[#020b28]/90 p-3 text-xs leading-relaxed text-sky-100">
              {snap.lastQuestion && (
                <p className="mb-1 text-[11px] font-semibold text-cyan-300">
                  Q: {snap.lastQuestion}
                </p>
              )}
              <p>{snap.lastSummary}</p>
            </div>
          )}

          {/* Quick Accessibility Navigation During Screen Share */}
          <div className="space-y-2 border-t border-cyan-400/20 pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-cyan-200">
                Navigation Assist (Accessibility Service:{' '}
                <span
                  className={
                    accessibilityStatus.enabled
                      ? 'text-emerald-300'
                      : 'text-amber-200'
                  }
                >
                  {accessibilityStatus.enabled ? 'ON' : 'OFF'}
                </span>
                )
              </p>
              {!accessibilityStatus.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    const res = openPhoneSettingTarget('accessibility');
                    setNavNotice(res.message);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/35 bg-[#020b28] px-2 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  <ExternalLink className="h-2.5 w-2.5" />
                  <span>Enable Service</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => setNavNotice(performAccessibleScroll('up').message)}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/30 bg-[#020b28] py-1.5 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
              >
                <ArrowUp className="h-3 w-3" />
                <span>Up</span>
              </button>
              <button
                type="button"
                onClick={() => setNavNotice(performAccessibleScroll('down').message)}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/30 bg-[#020b28] py-1.5 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
              >
                <ArrowDown className="h-3 w-3" />
                <span>Down</span>
              </button>
              <button
                type="button"
                onClick={handleInspectNavElements}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/30 bg-[#020b28] py-1.5 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
              >
                <MousePointerClick className="h-3 w-3" />
                <span>Buttons</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setNavNotice(performSystemNavigationAction('back').message)
                }
                className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-cyan-400/30 bg-[#020b28] py-1.5 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
              >
                <Undo2 className="h-3 w-3" />
                <span>Back</span>
              </button>
            </div>

            {pendingNavClick && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/65 bg-[#1a1405]/95 px-2.5 py-2 text-[11px] text-amber-100">
                <span>Activate &ldquo;{pendingNavClick}&rdquo;?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPendingNavClick(null)}
                    className="cursor-pointer rounded-lg border border-cyan-400/30 px-2 py-0.5 text-[10px] text-sky-200 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = pendingNavClick;
                      setPendingNavClick(null);
                      const res = performPermittedButtonAction(target);
                      setNavNotice(res.message);
                    }}
                    className="cursor-pointer rounded-lg border border-cyan-300/70 bg-cyan-500/35 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500/50"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            )}

            {navElements.length > 0 && (
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-xl border border-cyan-400/20 bg-[#020b28]/85 p-2">
                {navElements.slice(0, 14).map((el) => (
                  <button
                    key={el.id}
                    type="button"
                    disabled={el.sensitive || !el.clickable}
                    onClick={() => handleExecuteNavButton(el.label)}
                    className={`rounded-lg border px-2 py-1 text-[10px] transition-colors ${
                      el.sensitive
                        ? 'border-amber-400/30 bg-amber-500/10 text-amber-200/80'
                        : el.clickable
                          ? 'cursor-pointer border-cyan-400/35 bg-[#051a4e] text-cyan-100 hover:bg-cyan-500/25'
                          : 'border-cyan-400/20 bg-[#041645] text-sky-200/75'
                    }`}
                  >
                    [{el.role}] {el.label}
                  </button>
                ))}
              </div>
            )}

            {navNotice && (
              <p className="text-[11px] text-sky-200/85">{navNotice}</p>
            )}
          </div>
        </div>
      )}

      {/* Screen Share Settings & Privacy Protection */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
          <ShieldCheck className="h-4 w-4 text-cyan-300" />
          <span>Screen Share Settings &amp; Privacy</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white">
              Privacy Shield Active
            </p>
            <p className="text-[11px] text-sky-200/75">
              Blocks reading passwords, PINs, OTPs, CVVs, and banking apps
            </p>
          </div>
          <span className="rounded-lg border border-emerald-300/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
            Always On
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-cyan-400/15 pt-2.5">
          <div>
            <p className="text-xs font-medium text-white">
              Voice Screen Q&amp;A Authorization
            </p>
            <p className="text-[11px] text-sky-200/75">
              Allow voice questions about the currently shared screen
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.phoneScreenAccessAuthorized}
            onClick={() =>
              onUpdateSettings({
                phoneScreenAccessAuthorized: !settings.phoneScreenAccessAuthorized,
              })
            }
            className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
              settings.phoneScreenAccessAuthorized
                ? 'border-cyan-300 bg-cyan-500/55'
                : 'border-sky-700 bg-slate-900'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.phoneScreenAccessAuthorized
                  ? 'translate-x-6'
                  : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};
