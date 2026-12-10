import React, { useCallback, useEffect, useState } from 'react';
import {
  Accessibility,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bell,
  Check,
  ExternalLink,
  Eye,
  Home,
  Keyboard,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import {
  assistAccessibleTextInput,
  getAccessibilityServiceStatus,
  inspectVisibleUiElements,
  openPhoneSettingTarget,
  performAccessibleScroll,
  performPermittedButtonAction,
  performSystemNavigationAction,
  readScreenTextAloud,
  understandAuthorizedScreenContent,
  type AccessibleUiElement,
} from '../services/androidPhoneControlService';
import type { AssistantSettings } from '../types/assistant';

interface AccessibilityControlPanelProps {
  settings: AssistantSettings;
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  onSpeakText?: (text: string) => void;
}

export const AccessibilityControlPanel: React.FC<
  AccessibilityControlPanelProps
> = ({ settings, onUpdateSettings, onSpeakText }) => {
  const [serviceStatus, setServiceStatus] = useState(() =>
    getAccessibilityServiceStatus()
  );
  const [elements, setElements] = useState<AccessibleUiElement[]>([]);
  const [elementSource, setElementSource] = useState<
    'accessibility' | 'in_app_dom' | null
  >(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [screenReading, setScreenReading] = useState(false);
  const [typeText, setTypeText] = useState('');
  const [typeTargetHint, setTypeTargetHint] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    title: string;
    detail: string;
    run: () => Promise<void> | void;
  } | null>(null);

  const refreshStatus = useCallback(() => {
    setServiceStatus(getAccessibilityServiceStatus());
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handleInspectButtons = () => {
    const res = inspectVisibleUiElements();
    setElements(res.elements);
    setElementSource(res.source);
    setStatusMessage(res.message);
  };

  const handleReadAloud = (lang: 'en' | 'hi') => {
    if (!settings.phoneScreenAccessAuthorized) {
      setStatusMessage(
        lang === 'hi'
          ? 'स्क्रीन पढ़ने से पहले नीचे Screen Access अनुमति चालू करें।'
          : 'Enable Screen Access authorization below before reading screen text.'
      );
      return;
    }

    const executeRead = async () => {
      setScreenReading(true);
      try {
        const res = await readScreenTextAloud(lang);
        setStatusMessage(res.text);
        if (res.ok && onSpeakText) {
          onSpeakText(res.text);
        }
      } finally {
        setScreenReading(false);
      }
    };

    if (settings.phoneConfirmSensitive) {
      setPendingAction({
        title:
          lang === 'hi'
            ? 'स्क्रीन का टेक्स्ट पढ़कर सुनाएँ?'
            : 'Read visible screen text aloud?',
        detail:
          'Sensitive fields like passwords, PINs, OTPs, and card numbers are automatically redacted.',
        run: executeRead,
      });
    } else {
      void executeRead();
    }
  };

  const handleUnderstandScreen = () => {
    if (!settings.phoneScreenAccessAuthorized) {
      setStatusMessage(
        'Authorize Screen Access first so Bhavesh AI can analyze visible content safely.'
      );
      return;
    }
    const runAnalyze = async () => {
      setScreenReading(true);
      try {
        const lang = settings.voiceLanguage === 'Hindi' ? 'hi' : 'en';
        const res = await understandAuthorizedScreenContent(lang);
        setStatusMessage(res.summary);
        if (res.ok && onSpeakText) {
          onSpeakText(res.summary);
        }
      } finally {
        setScreenReading(false);
      }
    };

    if (settings.phoneConfirmSensitive) {
      setPendingAction({
        title: 'Understand visible screen content?',
        detail:
          'Reads Android Accessibility text or requests a single user-authorized screen capture frame while protecting passwords and banking data.',
        run: runAnalyze,
      });
    } else {
      void runAnalyze();
    }
  };

  const handleClickElement = (label: string) => {
    const execClick = () => {
      const res = performPermittedButtonAction(label);
      setStatusMessage(res.message);
    };
    if (settings.phoneConfirmSensitive) {
      setPendingAction({
        title: `Activate "${label}" button?`,
        detail:
          'Confirms before tapping interactive UI controls on screen.',
        run: execClick,
      });
    } else {
      execClick();
    }
  };

  const handleAssistTypeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typeText.trim();
    if (!clean) return;
    const execType = () => {
      const res = assistAccessibleTextInput(clean, typeTargetHint.trim() || undefined);
      setStatusMessage(res.message);
      if (res.ok) setTypeText('');
    };
    if (settings.phoneConfirmSensitive) {
      setPendingAction({
        title: `Enter text "${clean}"?`,
        detail: typeTargetHint.trim()
          ? `Target field: ${typeTargetHint.trim()}`
          : 'Types into the active non-sensitive input box.',
        run: execType,
      });
    } else {
      execType();
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Real Accessibility Service ON/OFF Status */}
      <div className="rounded-2xl border border-cyan-300/40 bg-[#072366]/70 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/50 bg-cyan-500/20 text-cyan-200">
              <Accessibility className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Android Accessibility Service
              </h3>
              <p className="mt-0.5 text-[11px] font-semibold text-cyan-200">
                Status:{' '}
                <span
                  className={
                    serviceStatus.enabled ? 'text-emerald-300' : 'text-amber-200'
                  }
                >
                  {serviceStatus.enabled ? 'ON' : 'OFF'}
                </span>{' '}
                · {serviceStatus.modeLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshStatus}
            aria-label="Refresh accessibility service status"
            className="cursor-pointer rounded-lg border border-cyan-400/35 bg-[#020b28] p-1.5 text-cyan-200 hover:bg-cyan-500/20"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-sky-100/80">
          {serviceStatus.detail}
        </p>

        {/* Manual Android Accessibility Setup */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-cyan-400/20 pt-2.5">
          <button
            type="button"
            onClick={() => {
              const res = openPhoneSettingTarget('accessibility');
              setStatusMessage(res.message);
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/65 bg-cyan-500/30 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500/45"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Open Android Accessibility Settings</span>
          </button>
          <span className="text-[10px] text-sky-200/75">
            Android requires you to manually toggle Accessibility ON in Settings &rarr; Installed Apps &rarr; Bhavesh AI.
          </span>
        </div>
      </div>

      {/* Confirmation Banner */}
      {pendingAction && (
        <div className="space-y-2 rounded-2xl border border-amber-300/70 bg-[#1a1405]/95 p-3">
          <p className="text-xs font-semibold text-amber-200">
            {pendingAction.title}
          </p>
          <p className="text-[11px] text-amber-100/85">{pendingAction.detail}</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/30 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:text-white"
            >
              <X className="h-3 w-3" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const run = pendingAction.run;
                setPendingAction(null);
                void run();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/70 bg-cyan-500/35 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/50"
            >
              <Check className="h-3 w-3" />
              <span>Confirm</span>
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-cyan-300/45 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100">
          <span className="leading-relaxed">{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="shrink-0 cursor-pointer text-cyan-200/80 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Privacy & Authorization Controls */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
          <ShieldCheck className="h-4 w-4 text-cyan-300" />
          <span>Privacy Shield &amp; Consent</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white">
              Authorize Screen Reading &amp; AI Understanding
            </p>
            <p className="text-[11px] text-sky-200/75">
              Passwords, OTPs &amp; payment fields are always redacted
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

      {/* Read Screen Aloud & Understand Content */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <p className="text-xs font-semibold text-white">
          Read &amp; Understand Visible Screen
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={screenReading}
            onClick={() => handleReadAloud('en')}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-300/50 bg-cyan-500/20 py-2 text-[11px] font-semibold text-white hover:bg-cyan-500/35 disabled:opacity-50"
          >
            <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
            <span>Read (EN)</span>
          </button>
          <button
            type="button"
            disabled={screenReading}
            onClick={() => handleReadAloud('hi')}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-300/50 bg-cyan-500/20 py-2 text-[11px] font-semibold text-white hover:bg-cyan-500/35 disabled:opacity-50"
          >
            <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
            <span>पढ़ें (HI)</span>
          </button>
          <button
            type="button"
            disabled={screenReading}
            onClick={handleUnderstandScreen}
            className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-300/60 bg-cyan-500/30 py-2 text-[11px] font-semibold text-white hover:bg-cyan-500/45 disabled:opacity-50"
          >
            <Eye className="h-3.5 w-3.5 text-cyan-200" />
            <span>Understand</span>
          </button>
        </div>
      </div>

      {/* Scroll & System Navigation */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <p className="text-xs font-semibold text-white">
          Scroll &amp; Android Navigation
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { dir: 'up', label: 'Up', icon: ArrowUp },
              { dir: 'down', label: 'Down', icon: ArrowDown },
              { dir: 'left', label: 'Left', icon: ArrowLeft },
              { dir: 'right', label: 'Right', icon: ArrowRight },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.dir}
                type="button"
                onClick={() => {
                  const res = performAccessibleScroll(item.dir);
                  setStatusMessage(res.message);
                }}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-400/30 bg-[#020b28] py-2 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/20"
              >
                <Icon className="h-3.5 w-3.5 text-cyan-300" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-4 gap-1.5 pt-1">
          {(
            [
              { act: 'back', label: 'Back', icon: Undo2 },
              { act: 'home', label: 'Home', icon: Home },
              { act: 'recents', label: 'Recents', icon: Accessibility },
              { act: 'notifications', label: 'Notifs', icon: Bell },
            ] as const
          ).map((nav) => {
            const Icon = nav.icon;
            return (
              <button
                key={nav.act}
                type="button"
                onClick={() => {
                  const res = performSystemNavigationAction(nav.act);
                  setStatusMessage(res.message);
                }}
                className="flex cursor-pointer items-center justify-center gap-1 rounded-xl border border-cyan-400/25 bg-[#041645] py-1.5 text-[11px] font-medium text-sky-100 hover:bg-cyan-500/20"
              >
                <Icon className="h-3 w-3 text-cyan-300" />
                <span>{nav.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Identify Buttons & UI Elements + Text Input Assist */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white">
            Identify UI Buttons &amp; Text Assist
          </p>
          <button
            type="button"
            onClick={handleInspectButtons}
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/60 bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/40"
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            <span>Identify Elements</span>
          </button>
        </div>

        {elements.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-cyan-400/20 bg-[#020b28]/85 p-2.5">
            <p className="text-[10px] font-medium text-cyan-300">
              Source:{' '}
              {elementSource === 'accessibility'
                ? 'Android AccessibilityService'
                : 'Active Bhavesh AI Screen'}
            </p>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {elements.map((el) => (
                <button
                  key={el.id}
                  type="button"
                  disabled={el.sensitive || !el.clickable}
                  onClick={() => handleClickElement(el.label)}
                  className={`rounded-lg border px-2 py-1 text-[11px] transition-colors ${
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
          </div>
        )}

        <form onSubmit={handleAssistTypeSubmit} className="space-y-2 border-t border-cyan-400/15 pt-2.5">
          <div className="flex items-center gap-1.5 text-[11px] text-cyan-200">
            <Keyboard className="h-3.5 w-3.5 text-cyan-300" />
            <span>Voice / Assisted Text Input (Non-Sensitive Fields)</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={typeText}
              onChange={(e) => setTypeText(e.target.value)}
              placeholder="Text to insert..."
              className="flex-1 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-1.5 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
            />
            <input
              type="text"
              value={typeTargetHint}
              onChange={(e) => setTypeTargetHint(e.target.value)}
              placeholder="Field hint (opt)"
              className="w-28 rounded-xl border border-cyan-400/35 bg-[#020b28] px-2.5 py-1.5 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-xl border border-cyan-300/60 bg-cyan-500/30 px-3 text-xs font-semibold text-white hover:bg-cyan-500/45"
            >
              Type
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
