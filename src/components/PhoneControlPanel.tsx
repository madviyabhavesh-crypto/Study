import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  BatteryCharging,
  Bluetooth,
  Check,
  Flashlight,
  Globe,
  MapPin,
  MessageSquare,
  Mic,
  Phone,
  PhoneCall,
  PhoneOff,
  Settings,
  ShieldCheck,
  Smartphone,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import {
  executeCallAction,
  executeNativeBluetoothToggle,
  executeNativeWifiToggle,
  executePhoneCall,
  executeSendSms,
  getPhoneCapabilitiesSnapshot,
  openPhoneSettingTarget,
  readNativeDeviceMessages,
  toggleDeviceFlashlight,
  type PhoneSettingTarget,
} from '../services/androidPhoneControlService';
import { launchAppByVoice, resolveAppDescriptor } from '../services/appLauncher';
import type { AssistantSettings, SupportedAppId } from '../types/assistant';

interface PhoneControlPanelProps {
  settings: AssistantSettings;
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  micPermission: 'granted' | 'denied' | 'prompt';
  notificationPermission: NotificationPermission | 'unsupported';
  onOpenSection: (section: 'battery' | 'gmail' | 'accessibility' | 'screen') => void;
  onSpeakText?: (text: string) => void;
}

interface PendingConfirmState {
  title: string;
  detail: string;
  onConfirm: () => Promise<void> | void;
}

const QUICK_LAUNCH_APPS: SupportedAppId[] = [
  'phone',
  'messages',
  'contacts',
  'clock',
  'calculator',
  'files',
  'camera',
  'google_maps',
  'whatsapp',
];

const SYSTEM_SETTINGS_GRID: Array<{
  target: PhoneSettingTarget;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { target: 'wifi', label: 'Wi-Fi', icon: Wifi },
  { target: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
  { target: 'sound', label: 'Sound', icon: Volume2 },
  { target: 'display', label: 'Display', icon: Smartphone },
  { target: 'battery', label: 'Battery', icon: BatteryCharging },
  { target: 'accessibility', label: 'Accessibility', icon: Accessibility },
  { target: 'location', label: 'Location', icon: MapPin },
  { target: 'apps', label: 'Apps', icon: Settings },
  { target: 'general', label: 'All Settings', icon: Globe },
];

export const PhoneControlPanel: React.FC<PhoneControlPanelProps> = ({
  settings,
  onUpdateSettings,
  micPermission,
  notificationPermission,
  onOpenSection,
  onSpeakText,
}) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [callNumber, setCallNumber] = useState('');
  const [smsNumber, setSmsNumber] = useState('');
  const [smsBody, setSmsBody] = useState('');
  const [deviceMessages, setDeviceMessages] = useState<
    Array<{ sender: string; text: string; time?: string }>
  >([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmState | null>(
    null
  );

  const capabilities = useMemo(
    () => getPhoneCapabilitiesSnapshot(micPermission, notificationPermission),
    [micPermission, notificationPermission]
  );

  const runWithOptionalConfirm = (
    title: string,
    detail: string,
    fn: () => Promise<void> | void,
    alwaysConfirm = false
  ) => {
    if (alwaysConfirm || settings.phoneConfirmSensitive) {
      setPendingConfirm({
        title,
        detail,
        onConfirm: async () => {
          setPendingConfirm(null);
          await fn();
        },
      });
    } else {
      void fn();
    }
  };

  const handleToggleFlashlight = () => {
    const next = !flashlightOn;
    runWithOptionalConfirm(
      next ? 'Turn ON Flashlight?' : 'Turn OFF Flashlight?',
      'Uses your rear camera LED torch when exposed by your Android device or native bridge.',
      async () => {
        const res = await toggleDeviceFlashlight(next);
        setFlashlightOn(res.isOn);
        setStatusMessage(res.message);
      }
    );
  };

  const handlePlaceCall = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = callNumber.trim();
    runWithOptionalConfirm(
      clean ? `Place call to ${clean}?` : 'Open Phone Dialer?',
      'Opens your Android Phone dialer or places call via native Telecom bridge.',
      () => {
        const res = executePhoneCall(clean);
        setStatusMessage(res.message);
      },
      true
    );
  };

  const handleSendSmsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = smsNumber.trim();
    const body = smsBody.trim();
    if (!num) {
      setStatusMessage('Enter a phone number to send SMS.');
      return;
    }
    runWithOptionalConfirm(
      `Send SMS to ${num}?`,
      body ? `Message: "${body}"` : 'Opens your Android Messages composer.',
      () => {
        const res = executeSendSms(num, body);
        setStatusMessage(res.message);
      },
      true
    );
  };

  const handleReadMessages = () => {
    runWithOptionalConfirm(
      'Read recent messages?',
      'Requires Android SMS / Notification Listener permission through Bhavesh Phone Bridge.',
      () => {
        const res = readNativeDeviceMessages();
        setDeviceMessages(res.messages);
        setStatusMessage(res.message);
        if (res.ok && res.messages.length > 0 && onSpeakText) {
          const spoken = res.messages
            .slice(0, 3)
            .map((m) => `Message from ${m.sender}: ${m.text}`)
            .join('. ');
          onSpeakText(spoken);
        }
      },
      true
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Header Status Card */}
      <div className="rounded-2xl border border-cyan-300/40 bg-[#072366]/70 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/50 bg-cyan-500/20 text-cyan-200">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                Android Phone Control Center
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-sky-100/80">
                Real Android intents, Phone/SMS actions, Flashlight torch, and native bridge controls. Hardware toggles never fake silent changes when restricted by Android.
              </p>
            </div>
          </div>
          <span
            className={`shrink-0 rounded-lg border px-2 py-0.5 text-[10px] font-semibold ${
              capabilities.hasNativeBridge
                ? 'border-emerald-300/60 bg-emerald-500/20 text-emerald-200'
                : 'border-cyan-300/45 bg-cyan-500/15 text-cyan-200'
            }`}
          >
            {capabilities.hasNativeBridge
              ? 'Native Bridge'
              : capabilities.isAndroid
                ? 'Android Intents'
                : 'Web View'}
          </span>
        </div>
      </div>

      {/* Confirmation Prompt Banner */}
      {pendingConfirm && (
        <div className="space-y-2 rounded-2xl border border-amber-300/70 bg-[#1a1405]/95 p-3">
          <p className="text-xs font-semibold text-amber-200">
            {pendingConfirm.title}
          </p>
          <p className="text-[11px] text-amber-100/85">{pendingConfirm.detail}</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/30 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:text-white"
            >
              <X className="h-3 w-3" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={() => void pendingConfirm.onConfirm()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/70 bg-cyan-500/35 px-3 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/50"
            >
              <Check className="h-3 w-3" />
              <span>Confirm</span>
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-300/45 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="cursor-pointer text-cyan-200/80 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Privacy & Safety Permissions */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
          <ShieldCheck className="h-4 w-4 text-cyan-300" />
          <span>Privacy &amp; Permission Protection</span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white">
              Confirm Sensitive Actions
            </p>
            <p className="text-[11px] text-sky-200/75">
              Always confirm calls, SMS, toggles &amp; screen reads
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.phoneConfirmSensitive}
            onClick={() =>
              onUpdateSettings({
                phoneConfirmSensitive: !settings.phoneConfirmSensitive,
              })
            }
            className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
              settings.phoneConfirmSensitive
                ? 'border-cyan-300 bg-cyan-500/55'
                : 'border-sky-700 bg-slate-900'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.phoneConfirmSensitive ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-cyan-400/15 pt-2.5">
          <div>
            <p className="text-xs font-medium text-white">
              Authorize Screen Understanding
            </p>
            <p className="text-[11px] text-sky-200/75">
              Required before Bhavesh AI reads or analyzes screen text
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

        {/* Genuine Runtime Permission Status */}
        <div className="grid grid-cols-2 gap-1.5 border-t border-cyan-400/15 pt-2.5 text-[11px]">
          <div className="rounded-lg border border-cyan-400/20 bg-[#020b28] px-2.5 py-1.5">
            <span className="text-sky-200/70">Mic: </span>
            <span className="font-semibold text-cyan-200 capitalize">
              {capabilities.micPermission}
            </span>
          </div>
          <div className="rounded-lg border border-cyan-400/20 bg-[#020b28] px-2.5 py-1.5">
            <span className="text-sky-200/70">Accessibility: </span>
            <span
              className={`font-semibold ${
                capabilities.hasAccessibilityService
                  ? 'text-emerald-300'
                  : 'text-amber-200'
              }`}
            >
              {capabilities.hasAccessibilityService ? 'ON' : 'OFF'}
            </span>
          </div>
          <div className="rounded-lg border border-cyan-400/20 bg-[#020b28] px-2.5 py-1.5">
            <span className="text-sky-200/70">SMS/Notif Bridge: </span>
            <span className="font-semibold text-cyan-200">
              {capabilities.hasNotificationBridge ? 'Connected' : 'Not Linked'}
            </span>
          </div>
          <div className="rounded-lg border border-cyan-400/20 bg-[#020b28] px-2.5 py-1.5">
            <span className="text-sky-200/70">Torch Camera API: </span>
            <span className="font-semibold text-cyan-200">
              {capabilities.hasWebTorchSupport ? 'Available' : 'Unavailable'}
            </span>
          </div>
        </div>
      </div>

      {/* Hardware & Android System Settings */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-white">
            Flashlight &amp; Android Settings
          </p>
          <button
            type="button"
            onClick={handleToggleFlashlight}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              flashlightOn
                ? 'border-amber-300 bg-amber-500/30 text-amber-100'
                : 'border-cyan-300/50 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/35'
            }`}
          >
            <Flashlight className="h-3.5 w-3.5" />
            <span>{flashlightOn ? 'Torch ON' : 'Torch OFF'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {SYSTEM_SETTINGS_GRID.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.target}
                type="button"
                onClick={() => {
                  if (item.target === 'wifi') {
                    const res = executeNativeWifiToggle(true);
                    setStatusMessage(res.message);
                  } else if (item.target === 'bluetooth') {
                    const res = executeNativeBluetoothToggle(true);
                    setStatusMessage(res.message);
                  } else {
                    const res = openPhoneSettingTarget(item.target);
                    setStatusMessage(res.message);
                  }
                }}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-[#020b28] px-2.5 py-2 text-left text-[11px] font-medium text-cyan-100 transition-colors hover:border-cyan-300/60 hover:bg-cyan-500/20"
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => onOpenSection('accessibility')}
            className="cursor-pointer rounded-lg border border-cyan-300/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
          >
            Open Accessibility Setup
          </button>
          <button
            type="button"
            onClick={() => onOpenSection('screen')}
            className="cursor-pointer rounded-lg border border-cyan-300/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
          >
            Open Screen Share
          </button>
          <button
            type="button"
            onClick={() => onOpenSection('battery')}
            className="cursor-pointer rounded-lg border border-cyan-300/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
          >
            Battery Status
          </button>
        </div>
      </div>

      {/* Calls & Dialer */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <p className="text-xs font-semibold text-white">Calls &amp; Telecom Actions</p>
        <form onSubmit={handlePlaceCall} className="flex gap-2">
          <input
            type="tel"
            value={callNumber}
            onChange={(e) => setCallNumber(e.target.value)}
            placeholder="Phone number (e.g. +91 98...)"
            className="flex-1 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
          />
          <button
            type="submit"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/60 bg-cyan-500/30 px-3 text-xs font-semibold text-white hover:bg-cyan-500/45"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>Call</span>
          </button>
        </form>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              runWithOptionalConfirm(
                'Answer incoming call?',
                'Uses Android Telecom bridge if granted ANSWER_PHONE_CALLS permission.',
                () => {
                  const res = executeCallAction('answer');
                  setStatusMessage(res.message);
                },
                true
              )
            }
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            <span>Answer Call</span>
          </button>
          <button
            type="button"
            onClick={() =>
              runWithOptionalConfirm(
                'End active call?',
                'Ends current call via Android Telecom bridge when authorized.',
                () => {
                  const res = executeCallAction('end');
                  setStatusMessage(res.message);
                },
                true
              )
            }
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/15 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
          >
            <PhoneOff className="h-3.5 w-3.5" />
            <span>End Call</span>
          </button>
        </div>
      </div>

      {/* SMS & Messages */}
      <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white">Messages (With Permission)</p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReadMessages}
              className="cursor-pointer rounded-lg border border-cyan-300/50 bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/35"
            >
              Read SMS
            </button>
            <button
              type="button"
              onClick={() => onOpenSection('gmail')}
              className="cursor-pointer rounded-lg border border-cyan-400/30 bg-[#020b28] px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:text-white"
            >
              Gmail Inbox
            </button>
          </div>
        </div>

        <form onSubmit={handleSendSmsSubmit} className="space-y-2">
          <input
            type="tel"
            value={smsNumber}
            onChange={(e) => setSmsNumber(e.target.value)}
            placeholder="Recipient number..."
            className="w-full rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={smsBody}
              onChange={(e) => setSmsBody(e.target.value)}
              placeholder="SMS message text..."
              className="flex-1 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs text-white placeholder:text-sky-300/45 focus:outline-2 focus:outline-cyan-400"
            />
            <button
              type="submit"
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/60 bg-cyan-500/30 px-3 text-xs font-semibold text-white hover:bg-cyan-500/45"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </div>
        </form>

        {deviceMessages.length > 0 && (
          <ul className="divide-y divide-cyan-400/15 rounded-xl border border-cyan-400/20 bg-[#020b28]/80 px-3 py-1">
            {deviceMessages.slice(0, 5).map((m, idx) => (
              <li key={idx} className="py-2 text-xs">
                <span className="font-semibold text-cyan-200">{m.sender}: </span>
                <span className="text-sky-100/90">{m.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Quick Launch Installed Apps */}
      <div className="space-y-2 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-3.5">
        <p className="text-xs font-semibold text-white">Launch Android Apps</p>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_LAUNCH_APPS.map((appId) => {
            const desc = resolveAppDescriptor(appId);
            if (!desc) return null;
            return (
              <button
                key={appId}
                type="button"
                onClick={() => {
                  const res = launchAppByVoice(appId);
                  setStatusMessage(
                    res
                      ? `Launching ${res.displayName}...`
                      : `Prepared ${desc.displayName}.`
                  );
                }}
                className="cursor-pointer rounded-xl border border-cyan-400/30 bg-[#020b28] px-2.5 py-1.5 text-[11px] font-medium text-cyan-100 hover:border-cyan-300/65 hover:bg-cyan-500/20"
              >
                {desc.displayName}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-cyan-400/20 bg-[#020b28]/70 px-3 py-2 text-[11px] text-sky-200/80">
        <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
        <span>
          Voice commands: &ldquo;Open Clock&rdquo;, &ldquo;Turn on flashlight / टार्च चालू करो&rdquo;, &ldquo;Open Wi-Fi settings&rdquo;, &ldquo;Battery kitni hai?&rdquo;, &ldquo;Read my messages&rdquo;.
        </span>
      </div>
    </div>
  );
};
