import type {
  MusicCategory,
  PhoneControlActionType,
  PhoneSettingTarget,
  VoiceCommandResponse,
} from '../types/assistant';
import { launchAppByVoice } from './appLauncher';
import { musicEngine, searchOnlineMusic } from './musicService';

export type { PhoneControlActionType, PhoneSettingTarget };

export interface PhoneControlIntent {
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
  summary: string;
  requiresConfirmation: boolean;
  language: 'hi' | 'en';
  replyText: string;
}

export interface AccessibleUiElement {
  id: string;
  label: string;
  role: 'button' | 'input' | 'link' | 'toggle' | 'text';
  clickable: boolean;
  editable: boolean;
  sensitive: boolean;
  elementRef?: HTMLElement;
}

export interface NativePhoneBridge {
  isAccessibilityEnabled?: () => boolean;
  openAccessibilitySettings?: () => boolean;
  getPermissionStatus?: () => string | Record<string, boolean>;
  requestRuntimePermissions?: (permissions: string[]) => boolean;
  launchAppPackage?: (packageName: string) => boolean;
  makeCall?: (phoneNumber: string) => boolean;
  answerCall?: () => boolean;
  endCall?: () => boolean;
  sendSms?: (phoneNumber: string, body: string) => boolean;
  readRecentMessages?: () => string;
  setWifiEnabled?: (enabled: boolean) => boolean;
  setBluetoothEnabled?: (enabled: boolean) => boolean;
  setFlashlight?: (enabled: boolean) => boolean;
  setMediaVolume?: (percent: number) => boolean;
  readScreenContent?: () => string;
  inspectUiElements?: () => string;
  performScroll?: (direction: 'up' | 'down' | 'left' | 'right') => boolean;
  clickElement?: (targetLabel: string) => boolean;
  inputText?: (text: string, targetLabel?: string) => boolean;
  performGlobalAction?: (
    action: 'back' | 'home' | 'recents' | 'notifications'
  ) => boolean;
  isMediaProjectionSupported?: () => boolean;
  isMediaProjectionActive?: () => boolean;
  requestMediaProjectionStart?: () => boolean | Promise<boolean> | void;
  stopMediaProjection?: () => boolean;
  captureMediaProjectionFrame?: () => string | Promise<string>;
  startVoiceForegroundService?: (configJson: string) => boolean | Promise<boolean>;
  updateVoiceForegroundService?: (statusJson: string) => boolean;
  stopVoiceForegroundService?: () => boolean;
  isVoiceForegroundServiceRunning?: () => boolean;
  hasBackgroundMicrophonePermission?: () => boolean;
}

interface WindowWithPhoneBridge extends Window {
  BhaveshPhoneBridge?: NativePhoneBridge;
  BhaveshAndroidBridge?: NativePhoneBridge;
  AndroidBridge?: NativePhoneBridge;
}

export interface PhoneCapabilitiesSnapshot {
  isAndroid: boolean;
  hasNativeBridge: boolean;
  hasAccessibilityService: boolean;
  hasNotificationBridge: boolean;
  canLaunchIntents: boolean;
  hasWebTorchSupport: boolean;
  hasDisplayCaptureSupport: boolean;
  micPermission: 'granted' | 'denied' | 'prompt';
  notificationPermission: NotificationPermission | 'unsupported';
  nativePermissions: Record<string, boolean>;
}

const ANDROID_SETTING_INTENTS: Record<
  PhoneSettingTarget,
  { label: string; intentUrl: string; bridgeOnlyNotice?: string }
> = {
  wifi: {
    label: 'Wi-Fi Settings',
    intentUrl: 'intent:#Intent;action=android.settings.WIFI_SETTINGS;end',
  },
  bluetooth: {
    label: 'Bluetooth Settings',
    intentUrl: 'intent:#Intent;action=android.settings.BLUETOOTH_SETTINGS;end',
  },
  sound: {
    label: 'Sound & Volume Settings',
    intentUrl: 'intent:#Intent;action=android.settings.SOUND_SETTINGS;end',
  },
  display: {
    label: 'Display & Brightness Settings',
    intentUrl: 'intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end',
  },
  battery: {
    label: 'Battery Settings',
    intentUrl: 'intent:#Intent;action=android.intent.action.POWER_USAGE_SUMMARY;end',
  },
  accessibility: {
    label: 'Accessibility Settings',
    intentUrl: 'intent:#Intent;action=android.settings.ACCESSIBILITY_SETTINGS;end',
  },
  location: {
    label: 'Location Settings',
    intentUrl: 'intent:#Intent;action=android.settings.LOCATION_SOURCE_SETTINGS;end',
  },
  apps: {
    label: 'Installed Apps Settings',
    intentUrl: 'intent:#Intent;action=android.settings.APPLICATION_SETTINGS;end',
  },
  general: {
    label: 'Android Phone Settings',
    intentUrl: 'intent:#Intent;action=android.settings.SETTINGS;end',
  },
};

export function getPhoneBridge(): NativePhoneBridge | null {
  if (typeof window === 'undefined') return null;
  const win = window as WindowWithPhoneBridge;
  return (
    win.BhaveshPhoneBridge ??
    win.BhaveshAndroidBridge ??
    win.AndroidBridge ??
    null
  );
}

export function getPhoneCapabilitiesSnapshot(
  micPermission: 'granted' | 'denied' | 'prompt',
  notificationPermission: NotificationPermission | 'unsupported'
): PhoneCapabilitiesSnapshot {
  const bridge = getPhoneBridge();
  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

  let nativePermissions: Record<string, boolean> = {};
  if (bridge?.getPermissionStatus) {
    try {
      const raw = bridge.getPermissionStatus();
      nativePermissions =
        typeof raw === 'string' ? (JSON.parse(raw) as Record<string, boolean>) : raw || {};
    } catch {
      nativePermissions = {};
    }
  }

  let hasAccessibilityService = false;
  if (bridge?.isAccessibilityEnabled) {
    try {
      hasAccessibilityService = Boolean(bridge.isAccessibilityEnabled());
    } catch {
      hasAccessibilityService = false;
    }
  }

  const hasWebTorchSupport =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);

  const hasDisplayCaptureSupport =
    Boolean(bridge?.requestMediaProjectionStart) ||
    (typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getDisplayMedia));

  return {
    isAndroid,
    hasNativeBridge: Boolean(bridge),
    hasAccessibilityService,
    hasNotificationBridge: Boolean(bridge?.readRecentMessages),
    canLaunchIntents: isAndroid,
    hasWebTorchSupport,
    hasDisplayCaptureSupport,
    micPermission,
    notificationPermission,
    nativePermissions,
  };
}

function triggerAndroidLink(url: string): boolean {
  if (typeof document === 'undefined') return false;
  const a = document.createElement('a');
  a.href = url;
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
    return true;
  } catch {
    return false;
  } finally {
    document.body.removeChild(a);
  }
}

export function openPhoneSettingTarget(target: PhoneSettingTarget): {
  ok: boolean;
  message: string;
} {
  const bridge = getPhoneBridge();
  if (target === 'accessibility' && bridge?.openAccessibilitySettings) {
    const ok = bridge.openAccessibilitySettings();
    if (ok) {
      return { ok: true, message: 'Opened Android Accessibility Settings.' };
    }
  }

  const descriptor = ANDROID_SETTING_INTENTS[target];
  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

  if (!isAndroid) {
    return {
      ok: false,
      message: `${descriptor.label} can only be launched directly on an Android device.`,
    };
  }

  const ok = triggerAndroidLink(descriptor.intentUrl);
  return {
    ok,
    message: ok
      ? `Opened ${descriptor.label} on Android.`
      : `Could not open ${descriptor.label} automatically.`,
  };
}

export function executeNativeWifiToggle(enable: boolean): {
  ok: boolean;
  openedSettings: boolean;
  message: string;
} {
  const bridge = getPhoneBridge();
  if (bridge?.setWifiEnabled) {
    const ok = bridge.setWifiEnabled(enable);
    if (ok) {
      return {
        ok: true,
        openedSettings: false,
        message: enable ? 'Wi-Fi turned on.' : 'Wi-Fi turned off.',
      };
    }
  }
  const settingsRes = openPhoneSettingTarget('wifi');
  return {
    ok: settingsRes.ok,
    openedSettings: settingsRes.ok,
    message: settingsRes.ok
      ? 'Android restricts silent Wi-Fi changes from web apps. Opened Wi-Fi Settings for you.'
      : 'Wi-Fi hardware control requires Android device or native phone bridge.',
  };
}

export function executeNativeBluetoothToggle(enable: boolean): {
  ok: boolean;
  openedSettings: boolean;
  message: string;
} {
  const bridge = getPhoneBridge();
  if (bridge?.setBluetoothEnabled) {
    const ok = bridge.setBluetoothEnabled(enable);
    if (ok) {
      return {
        ok: true,
        openedSettings: false,
        message: enable ? 'Bluetooth turned on.' : 'Bluetooth turned off.',
      };
    }
  }
  const settingsRes = openPhoneSettingTarget('bluetooth');
  return {
    ok: settingsRes.ok,
    openedSettings: settingsRes.ok,
    message: settingsRes.ok
      ? 'Opened Android Bluetooth Settings so you can toggle Bluetooth safely.'
      : 'Bluetooth hardware control requires Android device or native phone bridge.',
  };
}

let activeTorchStream: MediaStream | null = null;

export async function toggleDeviceFlashlight(enable: boolean): Promise<{
  ok: boolean;
  isOn: boolean;
  message: string;
}> {
  const bridge = getPhoneBridge();
  if (bridge?.setFlashlight) {
    try {
      const ok = bridge.setFlashlight(enable);
      if (ok) {
        return {
          ok: true,
          isOn: enable,
          message: enable ? 'Flashlight turned ON.' : 'Flashlight turned OFF.',
        };
      }
    } catch {
      // Fall through to MediaDevices torch check
    }
  }

  if (!enable) {
    if (activeTorchStream) {
      activeTorchStream.getTracks().forEach((t) => t.stop());
      activeTorchStream = null;
      return { ok: true, isOn: false, message: 'Flashlight turned OFF.' };
    }
    return { ok: true, isOn: false, message: 'Flashlight is OFF.' };
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      isOn: false,
      message: 'Flashlight torch API is not supported in this browser.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
    });
    const track = stream.getVideoTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      return {
        ok: false,
        isOn: false,
        message: 'No rear camera detected for flashlight control.',
      };
    }
    const caps = (track.getCapabilities?.() || {}) as { torch?: boolean };
    if (!caps.torch) {
      stream.getTracks().forEach((t) => t.stop());
      return {
        ok: false,
        isOn: false,
        message:
          'This device/browser does not expose rear camera torch control. Use Android Quick Settings or native bridge.',
      };
    }
    await track.applyConstraints({
      advanced: [{ torch: true } as MediaTrackConstraintSet],
    });
    activeTorchStream = stream;
    return { ok: true, isOn: true, message: 'Flashlight turned ON.' };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'NotAllowedError'
        ? 'Camera permission denied. Allow camera permission to use Flashlight.'
        : 'Flashlight hardware is unavailable on this device/browser.';
    return { ok: false, isOn: false, message: msg };
  }
}

export function executePhoneCall(phoneNumber?: string): {
  ok: boolean;
  message: string;
} {
  const cleanNumber = (phoneNumber || '').replace(/[^\d+*#]/g, '');
  const bridge = getPhoneBridge();

  if (cleanNumber && bridge?.makeCall) {
    const ok = bridge.makeCall(cleanNumber);
    if (ok) {
      return { ok: true, message: `Calling ${cleanNumber}...` };
    }
  }

  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const telUrl = cleanNumber ? `tel:${cleanNumber}` : 'tel:';
  if (isAndroid) {
    const triggered = triggerAndroidLink(telUrl);
    return {
      ok: triggered,
      message: cleanNumber
        ? `Opened Android Phone dialer for ${cleanNumber}.`
        : 'Opened Android Phone dialer.',
    };
  }

  return {
    ok: false,
    message: cleanNumber
      ? `Dialer link ready (${telUrl}). Direct calling requires Android device.`
      : 'Phone dialer requires an Android device or native call bridge.',
  };
}

export function executeCallAction(action: 'answer' | 'end'): {
  ok: boolean;
  message: string;
} {
  const bridge = getPhoneBridge();
  if (action === 'answer') {
    if (bridge?.answerCall?.()) {
      return { ok: true, message: 'Answered incoming call.' };
    }
    return {
      ok: false,
      message:
        'Answering calls directly requires the Bhavesh Android Phone Bridge with ANSWER_PHONE_CALLS permission.',
    };
  }
  if (bridge?.endCall?.()) {
    return { ok: true, message: 'Call ended.' };
  }
  return {
    ok: false,
    message:
      'Ending active calls requires the Bhavesh Android Phone Bridge with telecom permission.',
  };
}

export function executeSendSms(
  phoneNumber: string,
  messageBody: string
): {
  ok: boolean;
  message: string;
} {
  const cleanNum = phoneNumber.replace(/[^\d+]/g, '');
  const cleanBody = messageBody.trim();
  const bridge = getPhoneBridge();
  if (cleanNum && cleanBody && bridge?.sendSms) {
    const ok = bridge.sendSms(cleanNum, cleanBody);
    if (ok) {
      return { ok: true, message: `SMS sent to ${cleanNum}.` };
    }
  }

  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  if (!isAndroid) {
    return {
      ok: false,
      message: 'SMS sending requires an Android device or native SMS bridge.',
    };
  }

  const smsUrl = `sms:${cleanNum}?body=${encodeURIComponent(cleanBody)}`;
  const triggered = triggerAndroidLink(smsUrl);
  return {
    ok: triggered,
    message: triggered
      ? `Opened Android Messages composer${cleanNum ? ` for ${cleanNum}` : ''}.`
      : 'Could not launch Android Messages composer.',
  };
}

export function readNativeDeviceMessages(): {
  ok: boolean;
  messages: Array<{ sender: string; text: string; time?: string }>;
  message: string;
} {
  const bridge = getPhoneBridge();
  if (!bridge?.readRecentMessages) {
    return {
      ok: false,
      messages: [],
      message:
        'Reading SMS/device messages requires Android SMS or Notification Listener permission via the native Bhavesh Android bridge. Use the Gmail tab inside Settings to read emails.',
    };
  }
  try {
    const raw = bridge.readRecentMessages();
    const parsed = JSON.parse(raw) as Array<{
      sender?: string;
      text?: string;
      time?: string;
    }>;
    const messages = Array.isArray(parsed)
      ? parsed
          .filter((m) => m && typeof m.text === 'string')
          .map((m) => ({
            sender: m.sender || 'Unknown',
            text: m.text || '',
            time: m.time,
          }))
      : [];
    return {
      ok: true,
      messages,
      message:
        messages.length > 0
          ? `Read ${messages.length} recent messages.`
          : 'No recent unread messages found.',
    };
  } catch {
    return {
      ok: false,
      messages: [],
      message: 'Could not read messages from Android bridge.',
    };
  }
}

export function redactSensitiveScreenText(rawText: string): string {
  return rawText
    .replace(/\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,})\b/g, '[API_KEY_REDACTED]')
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, '[CARD_REDACTED]')
    .replace(
      /(?:password|passcode|pin|otp|cvv|mpin|upi\s*pin)\s*[:=\-]?\s*\S+/gi,
      '[CREDENTIAL_REDACTED]'
    );
}

export function getAccessibilityServiceStatus(): {
  enabled: boolean;
  hasBridge: boolean;
  modeLabel: string;
  detail: string;
} {
  const bridge = getPhoneBridge();
  if (!bridge) {
    return {
      enabled: false,
      hasBridge: false,
      modeLabel: 'OFF (Web / Android Intent Mode)',
      detail:
        'System-wide Android Accessibility Service requires installing/wrapping Bhavesh AI with its Android AccessibilityService bridge and manually turning it ON in Android Accessibility Settings.',
    };
  }
  let enabled = false;
  try {
    enabled = Boolean(bridge.isAccessibilityEnabled?.());
  } catch {
    enabled = false;
  }
  return {
    enabled,
    hasBridge: true,
    modeLabel: enabled
      ? 'ON (Android AccessibilityService Active)'
      : 'OFF (Waiting for Manual Android Setup)',
    detail: enabled
      ? 'Bhavesh AI Accessibility Service is active with user permission. Sensitive password and banking nodes stay redacted.'
      : 'Tap "Open Android Accessibility Settings" and manually turn ON Bhavesh AI Accessibility Service.',
  };
}

const SENSITIVE_ELEMENT_RE =
  /\b(password|passcode|pin|otp|cvv|pay\s*now|transfer\s*money|delete\s*account|uninstall|factory\s*reset|card\s*number)\b/i;

export function inspectVisibleUiElements(): {
  source: 'accessibility' | 'in_app_dom';
  elements: AccessibleUiElement[];
  message: string;
} {
  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.inspectUiElements) {
    try {
      const raw = bridge.inspectUiElements();
      const parsed = JSON.parse(raw) as Array<{
        id?: string;
        label?: string;
        role?: string;
        clickable?: boolean;
        editable?: boolean;
        sensitive?: boolean;
      }>;
      if (Array.isArray(parsed)) {
        const elements: AccessibleUiElement[] = parsed
          .filter((item) => item && typeof item.label === 'string' && item.label.trim())
          .map((item, idx) => {
            const label = item.label!.trim();
            const isSensitive =
              Boolean(item.sensitive) || SENSITIVE_ELEMENT_RE.test(label);
            return {
              id: item.id || `acc_${idx}`,
              label: isSensitive ? '[Protected Private Field]' : label.slice(0, 80),
              role:
                item.role === 'input' ||
                item.role === 'link' ||
                item.role === 'toggle' ||
                item.role === 'text'
                  ? item.role
                  : 'button',
              clickable: Boolean(item.clickable),
              editable: Boolean(item.editable),
              sensitive: isSensitive,
            };
          });
        return {
          source: 'accessibility',
          elements,
          message: `Identified ${elements.length} visible Android UI elements.`,
        };
      }
    } catch {
      // Fall through to in-app DOM inspection
    }
  }

  if (typeof document === 'undefined') {
    return {
      source: 'in_app_dom',
      elements: [],
      message: 'UI inspection is unavailable outside browser.',
    };
  }

  const root =
    (document.querySelector('[role="dialog"]') as HTMLElement | null) ||
    document.body;
  const nodes = root.querySelectorAll(
    'button, a[href], input:not([type="hidden"]), textarea, select, [role="button"], [role="switch"]'
  );
  const elements: AccessibleUiElement[] = [];
  let idx = 0;

  nodes.forEach((node) => {
    const el = node as HTMLElement;
    if (el.offsetParent === null) return;
    const isPassword =
      el instanceof HTMLInputElement && el.type.toLowerCase() === 'password';
    const rawLabel =
      el.getAttribute('aria-label') ||
      (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? el.placeholder || el.name || el.value
        : el.innerText) ||
      '';
    const cleanLabel = rawLabel.replace(/\s+/g, ' ').trim();
    if (!cleanLabel) return;
    const sensitive = isPassword || SENSITIVE_ELEMENT_RE.test(cleanLabel);
    const isInput =
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;
    const isToggle = el.getAttribute('role') === 'switch';
    elements.push({
      id: `dom_${idx++}`,
      label: sensitive ? '[Protected Input]' : cleanLabel.slice(0, 64),
      role: isToggle
        ? 'toggle'
        : isInput
          ? 'input'
          : el.tagName === 'A'
            ? 'link'
            : 'button',
      clickable: !isInput || el.getAttribute('role') === 'button',
      editable: isInput && !isPassword,
      sensitive,
      elementRef: sensitive ? undefined : el,
    });
  });

  return {
    source: 'in_app_dom',
    elements: elements.slice(0, 24),
    message: `Identified ${Math.min(elements.length, 24)} interactive elements on current Bhavesh AI screen. Enable Android Accessibility Service manually for other apps.`,
  };
}

export function performAccessibleScroll(
  direction: 'up' | 'down' | 'left' | 'right'
): { ok: boolean; source: 'accessibility' | 'in_app_dom'; message: string } {
  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.performScroll) {
    const ok = bridge.performScroll(direction);
    return {
      ok,
      source: 'accessibility',
      message: ok
        ? `Scrolled ${direction} via Android Accessibility Service.`
        : `Could not scroll ${direction} further on this screen.`,
    };
  }

  if (typeof document !== 'undefined') {
    const scrollContainers = Array.from(
      document.querySelectorAll('.overflow-y-auto, [data-scrollable="true"]')
    ) as HTMLElement[];
    const activeContainer =
      scrollContainers.find((c) => c.scrollHeight > c.clientHeight + 8) || null;
    const deltaY = direction === 'up' ? -280 : direction === 'down' ? 280 : 0;
    const deltaX = direction === 'left' ? -220 : direction === 'right' ? 220 : 0;
    if (activeContainer) {
      activeContainer.scrollBy({ top: deltaY, left: deltaX, behavior: 'smooth' });
      return {
        ok: true,
        source: 'in_app_dom',
        message: `Scrolled active Bhavesh AI view ${direction}. (Enable Android Accessibility Service to scroll other apps.)`,
      };
    }
    window.scrollBy({ top: deltaY, left: deltaX, behavior: 'smooth' });
    return {
      ok: true,
      source: 'in_app_dom',
      message: `Scrolled screen ${direction}. (System-wide scrolling requires Android Accessibility Service ON.)`,
    };
  }

  return {
    ok: false,
    source: 'in_app_dom',
    message: 'Scrolling requires an active Android Accessibility Service or screen view.',
  };
}

export function performPermittedButtonAction(targetLabel: string): {
  ok: boolean;
  blockedReason?: string;
  message: string;
} {
  const cleanTarget = targetLabel.trim();
  if (!cleanTarget) {
    return { ok: false, message: 'Specify a button or element name to activate.' };
  }
  if (SENSITIVE_ELEMENT_RE.test(cleanTarget)) {
    return {
      ok: false,
      blockedReason: 'sensitive_action',
      message: `Blocked automated activation of sensitive control "${cleanTarget}" for your safety.`,
    };
  }

  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.clickElement) {
    const ok = bridge.clickElement(cleanTarget);
    return {
      ok,
      message: ok
        ? `Activated "${cleanTarget}" via Android Accessibility Service.`
        : `Could not find clickable element "${cleanTarget}" on screen.`,
    };
  }

  const { elements } = inspectVisibleUiElements();
  const lower = cleanTarget.toLowerCase();
  const match = elements.find(
    (e) =>
      !e.sensitive &&
      e.clickable &&
      e.elementRef &&
      e.label.toLowerCase().includes(lower)
  );
  if (match?.elementRef) {
    match.elementRef.click();
    return {
      ok: true,
      message: `Clicked "${match.label}" in Bhavesh AI.`,
    };
  }

  return {
    ok: false,
    message: `Button "${cleanTarget}" was not found in the active view. Enable Android Accessibility Service to click buttons inside other apps.`,
  };
}

export function assistAccessibleTextInput(
  text: string,
  targetHint?: string
): { ok: boolean; message: string } {
  const cleanText = text.trim();
  if (!cleanText) {
    return { ok: false, message: 'Please specify what text to type.' };
  }
  if (SENSITIVE_ELEMENT_RE.test(cleanText)) {
    return {
      ok: false,
      message:
        'For security, Bhavesh AI never auto-types passwords, PINs, OTPs, or payment details.',
    };
  }

  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.inputText) {
    const ok = bridge.inputText(cleanText, targetHint);
    return {
      ok,
      message: ok
        ? `Entered text into ${targetHint || 'focused field'} via Android Accessibility Service.`
        : 'Could not find an editable non-sensitive field on Android screen.',
    };
  }

  if (typeof document !== 'undefined') {
    const { elements } = inspectVisibleUiElements();
    const hintLower = (targetHint || '').toLowerCase();
    const activeEl = document.activeElement as HTMLElement | null;
    let targetEl: HTMLInputElement | HTMLTextAreaElement | null = null;

    if (
      activeEl &&
      (activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement) &&
      activeEl.type !== 'password'
    ) {
      targetEl = activeEl;
    } else {
      const candidate = elements.find(
        (e) =>
          e.editable &&
          !e.sensitive &&
          e.elementRef &&
          (!hintLower || e.label.toLowerCase().includes(hintLower))
      );
      if (
        candidate?.elementRef &&
        (candidate.elementRef instanceof HTMLInputElement ||
          candidate.elementRef instanceof HTMLTextAreaElement)
      ) {
        targetEl = candidate.elementRef;
      }
    }

    if (targetEl) {
      const proto =
        targetEl instanceof HTMLTextAreaElement
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor?.set) {
        descriptor.set.call(targetEl, cleanText);
      } else {
        targetEl.value = cleanText;
      }
      targetEl.dispatchEvent(new Event('input', { bubbles: true }));
      targetEl.focus();
      return {
        ok: true,
        message: `Typed "${cleanText}" into the input field.`,
      };
    }
  }

  return {
    ok: false,
    message:
      'No active text box found here. Tap an input field or enable Android Accessibility Service for system-wide typing.',
  };
}

export function performSystemNavigationAction(
  action: 'back' | 'home' | 'recents' | 'notifications'
): { ok: boolean; message: string } {
  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.performGlobalAction) {
    const ok = bridge.performGlobalAction(action);
    return {
      ok,
      message: ok
        ? `Executed Android navigation: ${action.toUpperCase()}.`
        : `Android Accessibility Service could not perform ${action}.`,
    };
  }

  return {
    ok: false,
    message: `Global Android "${action}" navigation requires Android Accessibility Service to be manually enabled in Android Settings.`,
  };
}

export async function readScreenTextAloud(
  language: 'hi' | 'en' = 'en'
): Promise<{ ok: boolean; text: string; source: 'accessibility' | 'in_app_dom' | 'display_capture' }> {
  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.readScreenContent) {
    const rawText = (bridge.readScreenContent() || '').trim();
    if (rawText) {
      const safeText = redactSensitiveScreenText(rawText);
      const res = await fetch('/api/vision/screen-understand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          screenText: safeText.slice(0, 6000),
          mode: 'read_aloud',
          language,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { summary?: string };
        return {
          ok: true,
          text: data.summary || safeText.slice(0, 420),
          source: 'accessibility',
        };
      }
      return {
        ok: true,
        text: safeText.slice(0, 420),
        source: 'accessibility',
      };
    }
  }

  // Fallback to safe non-sensitive visible Bhavesh AI screen text if AccessibilityService isn't connected
  if (typeof document !== 'undefined') {
    const root =
      (document.querySelector('[role="dialog"]') as HTMLElement | null) ||
      document.querySelector('main') ||
      document.body;
    const rawVisible = (root?.innerText || '').replace(/\s+/g, ' ').trim();
    if (rawVisible) {
      const safeVisible = redactSensitiveScreenText(rawVisible).slice(0, 500);
      return {
        ok: true,
        text: safeVisible,
        source: 'in_app_dom',
      };
    }
  }

  return {
    ok: false,
    text:
      language === 'hi'
        ? 'स्क्रीन पढ़ने के लिए Android Accessibility Service या Screen Share अनुमति आवश्यक है।'
        : 'Enable Android Accessibility Service or Screen Sharing to read visible screen text aloud.',
    source: 'display_capture',
  };
}

export async function understandAuthorizedScreenContent(
  language: 'hi' | 'en' = 'en',
  question?: string
): Promise<{
  ok: boolean;
  summary: string;
  source: 'accessibility' | 'display_capture' | 'unavailable';
}> {
  // 1. Check real Android AccessibilityService bridge first
  const bridge = getPhoneBridge();
  if (bridge?.isAccessibilityEnabled?.() && bridge?.readScreenContent) {
    const rawText = redactSensitiveScreenText(
      (bridge.readScreenContent() || '').trim()
    );
    if (rawText) {
      const res = await fetch('/api/vision/screen-understand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          screenText: rawText.slice(0, 6000),
          question,
          mode: question ? 'qa' : 'summarize',
          language,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { summary?: string };
        return {
          ok: true,
          summary: data.summary || rawText.slice(0, 400),
          source: 'accessibility',
        };
      }
    }
  }

  // 2. Otherwise use explicit user-authorized browser Screen Capture API (single-frame capture, discarded right away)
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return {
      ok: false,
      summary:
        'Screen understanding requires either Android Accessibility Service (Bhavesh Bridge) or a browser supporting DisplayMedia screen capture.',
      source: 'unavailable',
    };
  }

  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1 },
      audio: false,
    });
    const track = stream.getVideoTracks()[0];
    if (!track) {
      return {
        ok: false,
        summary: 'No screen video track was selected.',
        source: 'unavailable',
      };
    }

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();

    await new Promise((resolve) => window.setTimeout(resolve, 180));
    const width = Math.min(1280, video.videoWidth || 960);
    const height = Math.min(720, video.videoHeight || 540);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas unavailable.');
    }
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    const base64 = dataUrl.split(',')[1] || '';

    // Stop screen share immediately for privacy before waiting on network
    stream.getTracks().forEach((t) => t.stop());
    stream = null;

    const res = await fetch('/api/vision/screen-understand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: base64,
        mimeType: 'image/jpeg',
        question,
        mode: question ? 'qa' : 'summarize',
        language,
      }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(
        (errBody as { error?: string }).error || 'Unable to analyze screen frame.'
      );
    }

    const data = (await res.json()) as { summary?: string };
    return {
      ok: true,
      summary: data.summary || 'Screen captured and analyzed.',
      source: 'display_capture',
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'NotAllowedError'
        ? 'Screen capture permission was cancelled by user.'
        : err instanceof Error
          ? err.message
          : 'Could not read screen content.';
    return { ok: false, summary: msg, source: 'unavailable' };
  } finally {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
    }
  }
}

export function parsePhoneControlVoiceCommand(
  transcript: string,
  requireConfirmation: boolean,
  isScreenSharingActive = false
): PhoneControlIntent | null {
  const clean = transcript.trim();
  if (!clean) return null;
  const lower = clean.toLowerCase().replace(/[.!?।,]+$/g, '');
  const isHi =
    /[\u0900-\u097F]/.test(clean) ||
    /\b(kholo|karo|chalu|band|bhejo|padho|lagao|dikhao|meri|screen|flashlight|torch|call|wifi|bluetooth)\b/i.test(
      lower
    );

  // 1. Phone Control center open
  if (
    /^(?:open|show)\s+(?:the\s+)?phone\s+control(?:s)?$/i.test(lower) ||
    /^(?:phone\s+control|device\s+control)\s+(?:kholo|dikhao|खोलो|दिखाओ)$/i.test(lower)
  ) {
    return {
      action: 'open_phone_control',
      summary: 'Open Phone Control settings',
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'सेटिंग्स में फोन कंट्रोल सेक्शन खोल रही हूँ।'
        : 'Opening Phone Control in Settings.',
    };
  }

  // 2. Flashlight / Torch
  const torchOn =
    /\b(turn\s+on|enable|switch\s+on|start)\s+(?:the\s+)?(flashlight|torch)\b/i.test(
      lower
    ) ||
    /(flashlight|torch|टॉर्च|फ्लैशलाइट)\s+(?:on\s+karo|chalu\s+karo|jalao|ऑन\s+करो|चालू\s+करो|जलाओ)/i.test(
      lower
    );
  const torchOff =
    /\b(turn\s+off|disable|switch\s+off|stop)\s+(?:the\s+)?(flashlight|torch)\b/i.test(
      lower
    ) ||
    /(flashlight|torch|टॉर्च|फ्लैशलाइट)\s+(?:off\s+karo|band\s+karo|bujhao|ऑफ\s+करो|बंद\s+करो)/i.test(
      lower
    );
  if (torchOn || torchOff) {
    const enable = torchOn && !torchOff;
    return {
      action: 'toggle_flashlight',
      enableState: enable,
      summary: enable ? 'Turn ON Flashlight?' : 'Turn OFF Flashlight?',
      requiresConfirmation: requireConfirmation,
      language: isHi ? 'hi' : 'en',
      replyText: requireConfirmation
        ? isHi
          ? `क्या मैं टॉर्च ${enable ? 'चालू' : 'बंद'} करूँ? हाँ बोलें या Confirm दबाएँ।`
          : `Turn ${enable ? 'on' : 'off'} the flashlight? Say yes or tap Confirm.`
        : isHi
          ? `टॉर्च ${enable ? 'चालू' : 'बंद'} कर रही हूँ।`
          : `Turning ${enable ? 'on' : 'off'} flashlight.`,
    };
  }

  // 3. Wi-Fi & Bluetooth settings navigation
  if (/\b(wi-?fi|वाईफाई)\b/i.test(lower) && /\b(open|settings|turn|enable|disable|on|off|kholo|chalu|band|करो|खोलो)\b/i.test(lower)) {
    const enable = /\b(on|enable|chalu|चालू)\b/i.test(lower);
    return {
      action: 'open_phone_setting',
      settingTarget: 'wifi',
      enableState: /\b(off|disable|band|बंद)\b/i.test(lower) ? false : enable,
      summary: 'Open / toggle Android Wi-Fi Settings?',
      requiresConfirmation: requireConfirmation,
      language: isHi ? 'hi' : 'en',
      replyText: requireConfirmation
        ? isHi
          ? 'क्या मैं Wi-Fi सेटिंग्स खोलूँ? पुष्टि के लिए हाँ बोलें।'
          : 'Open Wi-Fi settings? Say yes to confirm.'
        : isHi
          ? 'Wi-Fi सेटिंग्स खोल रही हूँ।'
          : 'Opening Wi-Fi settings.',
    };
  }

  if (/\b(bluetooth|ब्लूटूथ)\b/i.test(lower) && /\b(open|settings|turn|enable|disable|on|off|kholo|chalu|band|करो|खोलो)\b/i.test(lower)) {
    const enable = /\b(on|enable|chalu|चालू)\b/i.test(lower);
    return {
      action: 'open_phone_setting',
      settingTarget: 'bluetooth',
      enableState: /\b(off|disable|band|बंद)\b/i.test(lower) ? false : enable,
      summary: 'Open / toggle Android Bluetooth Settings?',
      requiresConfirmation: requireConfirmation,
      language: isHi ? 'hi' : 'en',
      replyText: requireConfirmation
        ? isHi
          ? 'क्या मैं Bluetooth सेटिंग्स खोलूँ? पुष्टि के लिए हाँ बोलें।'
          : 'Open Bluetooth settings? Say yes to confirm.'
        : isHi
          ? 'Bluetooth सेटिंग्स खोल रही हूँ।'
          : 'Opening Bluetooth settings.',
    };
  }

  // 4. Other Android settings navigation
  const settingMap: Array<{ re: RegExp; target: PhoneSettingTarget; name: string }> = [
    { re: /\b(accessibility|एक्सेसिबिलिटी)\b/i, target: 'accessibility', name: 'Accessibility' },
    { re: /\b(sound|ringtone|sound settings)\b/i, target: 'sound', name: 'Sound' },
    { re: /\b(display|brightness|screen brightness)\b/i, target: 'display', name: 'Display' },
    { re: /\b(location|gps)\b/i, target: 'location', name: 'Location' },
    { re: /\b(phone settings|android settings|device settings)\b/i, target: 'general', name: 'Phone' },
  ];
  for (const s of settingMap) {
    if (s.re.test(lower) && /\b(open|show|go to|navigate|kholo|dikhao|खोलो)\b/i.test(lower)) {
      return {
        action: 'open_phone_setting',
        settingTarget: s.target,
        summary: `Open Android ${s.name} Settings?`,
        requiresConfirmation: requireConfirmation,
        language: isHi ? 'hi' : 'en',
        replyText: requireConfirmation
          ? isHi
            ? `क्या मैं ${s.name} सेटिंग्स खोलूँ?`
            : `Open Android ${s.name} settings?`
          : isHi
            ? `${s.name} सेटिंग्स खोल रही हूँ।`
            : `Opening ${s.name} settings.`,
      };
    }
  }

  // 5. Make call / Answer / End call
  if (/\b(answer|pick up)\s+(?:the\s+)?call\b/i.test(lower) || /कॉल\s+उठाओ|call\s+uthao/i.test(lower)) {
    return {
      action: 'answer_call',
      summary: 'Answer incoming call?',
      requiresConfirmation: true,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'क्या मैं यह कॉल उठाऊँ? हाँ बोलें या Confirm दबाएँ।'
        : 'Answer the incoming call? Say yes to confirm.',
    };
  }

  if (/\b(end|hang up|cut|disconnect)\s+(?:the\s+)?call\b/i.test(lower) || /कॉल\s+(?:काटो|बंद\s+करो)|call\s+kato/i.test(lower)) {
    return {
      action: 'end_call',
      summary: 'End the current phone call?',
      requiresConfirmation: true,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'क्या मैं चल रही कॉल काट दूँ? Confirm दबाएँ।'
        : 'End the active call? Confirm to proceed.',
    };
  }

  const callNumMatch =
    lower.match(/\b(?:call|dial|phone)\s+([\d+\s-]{3,20})\b/i) ||
    clean.match(/([\d+\s-]{5,20})\s+(?:ko|पर|को)?\s*(?:call|कॉल)\s+(?:करो|लगाओ|karo|lagao)/i);
  if (callNumMatch?.[1]) {
    const num = callNumMatch[1].replace(/[^\d+]/g, '');
    if (num.length >= 3) {
      return {
        action: 'make_call',
        targetNumber: num,
        summary: `Call ${num}?`,
        requiresConfirmation: true,
        language: isHi ? 'hi' : 'en',
        replyText: isHi
          ? `क्या आप ${num} पर कॉल करना चाहते हैं? Confirm दबाएँ या हाँ बोलें।`
          : `Ready to call ${num}. Confirm to place the call.`,
      };
    }
  }

  // 6. Send or read messages
  if (/\b(read|check)\s+(?:my\s+)?(?:sms|text messages?|messages?)\b/i.test(lower) || /(?:sms|मैसेज)\s+(?:पढ़ो|सुनाओ|padho|sunao)/i.test(lower)) {
    return {
      action: 'read_messages',
      summary: 'Read recent device messages with your permission?',
      requiresConfirmation: true,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'क्या मैं आपके हाल के मैसेज पढ़ूँ? Confirm दबाएँ।'
        : 'Allow Bhavesh AI to read your recent messages? Confirm to proceed.',
    };
  }

  const smsMatch = clean.match(
    /^(?:send\s+(?:an?\s+)?sms|text|message)\s+(?:to\s+)?([\d+\s-]{3,18})(?:\s+(?:saying|that|:)\s+(.+))?$/i
  );
  if (smsMatch?.[1]) {
    const num = smsMatch[1].replace(/[^\d+]/g, '');
    const body = (smsMatch[2] || '').trim();
    return {
      action: 'send_sms',
      targetNumber: num,
      messageBody: body,
      summary: body ? `Send SMS to ${num}: "${body}"?` : `Open SMS to ${num}?`,
      requiresConfirmation: true,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? `${num} को SMS भेजने की पुष्टि करें।`
        : `Confirm sending SMS to ${num}.`,
    };
  }

  // 7. Stop / Start Live Screen Sharing
  if (
    /\b(stop|end|close|cancel)\s+(?:the\s+)?screen\s*(?:share|sharing)\b/i.test(lower) ||
    /स्क्रीन\s*(?:शेयर|शेयरिंग)\s*(?:बंद|रोको)|screen\s*share\s*(?:band|roko)/i.test(lower)
  ) {
    return {
      action: 'stop_screen_share',
      summary: 'Stop live screen sharing immediately',
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'स्क्रीन शेयरिंग अभी बंद कर दी गई है।'
        : 'Screen sharing stopped immediately.',
    };
  }

  if (
    /\b(start|begin|enable|turn\s*on)\s+(?:the\s+)?screen\s*(?:share|sharing)\b/i.test(lower) ||
    /^(?:share\s+(?:my\s+)?screen)$/i.test(lower) ||
    /स्क्रीन\s*(?:शेयर|शेयरिंग)\s*(?:शुरू|चालू|करो)|screen\s*share\s*(?:karo|chalu|shuru)/i.test(
      lower
    )
  ) {
    return {
      action: 'start_screen_share',
      summary: 'Start live screen sharing session? (You will be asked permission first)',
      requiresConfirmation: true,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'स्क्रीन शेयरिंग शुरू करने के लिए आपकी अनुमति ज़रूरी है। Confirm दबाएँ।'
        : 'Please confirm to request screen-sharing permission.',
    };
  }

  // 8. Accessibility: Open Accessibility Settings inside Bhavesh AI
  if (
    /^(?:open|show)\s+(?:the\s+)?accessibility\s+(?:settings?|control|panel)$/i.test(
      lower
    ) ||
    /एक्सेसिबिलिटी\s*(?:सेटिंग्स|कंट्रोल)\s*(?:खोलो|दिखाओ)/i.test(lower)
  ) {
    return {
      action: 'open_accessibility_settings',
      summary: 'Open Accessibility Settings inside Bhavesh AI',
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'सेटिंग्स में एक्सेसिबिलिटी कंट्रोल खोल रही हूँ।'
        : 'Opening Accessibility Settings.',
    };
  }

  // 9. Accessibility: Scroll screen by voice
  const scrollMatch =
    lower.match(/\bscroll\s+(up|down|left|right)\b/i) ||
    lower.match(/\b(upar|neeche|niche|baayein|daayein)\s+scroll\b/i) ||
    clean.match(/(ऊपर|नीचे|बाएँ|दाएँ)\s+स्क्रॉल\s+(?:करो)?/i);
  if (scrollMatch) {
    const token = scrollMatch[1].toLowerCase();
    const direction: 'up' | 'down' | 'left' | 'right' =
      token === 'up' || token === 'upar' || token === 'ऊपर'
        ? 'up'
        : token === 'left' || token === 'baayein' || token === 'बाएँ'
          ? 'left'
          : token === 'right' || token === 'daayein' || token === 'दाएँ'
            ? 'right'
            : 'down';
    return {
      action: 'scroll_screen',
      scrollDirection: direction,
      summary: `Scroll screen ${direction}`,
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? `स्क्रीन को ${direction === 'up' ? 'ऊपर' : 'नीचे'} स्क्रॉल कर रही हूँ।`
        : `Scrolling ${direction}.`,
    };
  }

  // 10. Accessibility: Identify buttons & UI elements
  if (
    /\b(identify|find|list|show)\s+(?:the\s+)?(?:buttons?|ui elements?|controls?)\b/i.test(
      lower
    ) ||
    /(?:स्क्रीन\s*के\s*)?बटन\s*(?:बताओ|दिखाओ|पहचानो)|buttons?\s*(?:batao|dikhao)/i.test(
      lower
    )
  ) {
    return {
      action: 'inspect_ui',
      summary: 'Identify visible UI buttons and controls',
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'स्क्रीन पर मौजूद बटन और कंट्रोल देख रही हूँ।'
        : 'Scanning visible UI buttons and controls.',
    };
  }

  // 11. Accessibility: Click / Tap button
  const clickMatch =
    clean.match(/^(?:click|tap|press)\s+(?:on\s+)?(?:the\s+)?(.+?)(?:\s+button)?$/i) ||
    clean.match(/^(.+?)\s+(?:button\s+)?(?:dabao|click karo|tap karo|दबाओ|क्लिक करो)$/i);
  if (clickMatch?.[1]) {
    const label = clickMatch[1].trim();
    return {
      action: 'click_element',
      targetLabel: label,
      summary: `Click UI element "${label}"?`,
      requiresConfirmation: requireConfirmation,
      language: isHi ? 'hi' : 'en',
      replyText: requireConfirmation
        ? isHi
          ? `क्या मैं "${label}" बटन दबाऊँ? हाँ बोलें या Confirm करें।`
          : `Confirm clicking "${label}"?`
        : isHi
          ? `"${label}" बटन दबा रही हूँ।`
          : `Clicking "${label}".`,
    };
  }

  // 12. Accessibility: Assist with text input
  const typeMatch =
    clean.match(/^(?:type|enter|write)\s+(.+?)(?:\s+(?:in|into)\s+(.+))?$/i) ||
    clean.match(/^(.+?)\s+(?:type karo|likho|लिखो|टाइप करो)$/i);
  if (typeMatch?.[1] && !/\bscreen\b/i.test(lower)) {
    const textToType = typeMatch[1].trim();
    const fieldHint = typeMatch[2]?.trim();
    return {
      action: 'input_text',
      inputText: textToType,
      targetLabel: fieldHint,
      summary: `Type "${textToType}"${fieldHint ? ` in ${fieldHint}` : ''}?`,
      requiresConfirmation: requireConfirmation,
      language: isHi ? 'hi' : 'en',
      replyText: requireConfirmation
        ? isHi
          ? `क्या मैं "${textToType}" टाइप करूँ? Confirm दबाएँ।`
          : `Confirm typing "${textToType}"?`
        : isHi
          ? `"${textToType}" लिख रही हूँ।`
          : `Typing "${textToType}".`,
    };
  }

  // 13. Accessibility: Global Android system navigation
  if (
    /^(?:go\s+back|press\s+back|back\s+jao|पीछे\s+जाओ)$/i.test(lower)
  ) {
    return {
      action: 'global_nav',
      globalAction: 'back',
      summary: 'Perform Android Back navigation',
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi ? 'पीछे जा रही हूँ।' : 'Navigating back.',
    };
  }
  if (
    /^(?:open\s+notifications?|show\s+notifications?|नोटिफिकेशन\s+खोलो)$/i.test(lower)
  ) {
    return {
      action: 'global_nav',
      globalAction: 'notifications',
      summary: 'Open Android notification shade',
      requiresConfirmation: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi ? 'नोटिफिकेशन पैनल खोल रही हूँ।' : 'Opening notifications.',
    };
  }

  // 14. Read screen text aloud vs Understand / Q&A on visible screen content
  if (
    /\b(read)\s+(?:the\s+|my\s+)?(?:visible\s+|shared\s+)?(?:screen|page|text)(?:\s+text)?\s*(?:aloud|out loud)?\b/i.test(
      lower
    ) ||
    /(?:मेरी\s+)?स्क्रीन\s+(?:पढ़ो|पढ़कर\s+सुनाओ|पढ़ें)|screen\s+(?:padh\s+kar\s+sunao|padho)|(?:ismein|yahan)\s+kya\s+likha\s+hai/i.test(
      lower
    )
  ) {
    return {
      action: 'read_screen_aloud',
      summary: 'Read visible non-sensitive screen text aloud?',
      requiresConfirmation: !isScreenSharingActive,
      language: isHi ? 'hi' : 'en',
      replyText: isScreenSharingActive
        ? isHi
          ? 'स्क्रीन का टेक्स्ट पढ़ रही हूँ।'
          : 'Reading visible screen text aloud.'
        : isHi
          ? 'स्क्रीन का टेक्स्ट पढ़कर सुनाने की अनुमति दें। Confirm दबाएँ।'
          : 'Confirm to read visible non-sensitive screen text aloud.',
    };
  }

  if (
    /\b(explain|summarize|describe|understand|what(?:'s| is)\s+(?:on|written on|shown on))\s+(?:my\s+|the\s+|this\s+)?(?:shared\s+)?(?:screen|page)\b/i.test(
      lower
    ) ||
    /(?:मेरी\s+)?स्क्रीन\s+(?:समझाओ|बताओ|पर\s+क्या\s+है)|screen\s+(?:batao|samjhao)|(?:yahan|screen\s+par)\s+kya\s+(?:dikh\s+raha|likha)\s+hai/i.test(
      lower
    )
  ) {
    return {
      action: 'understand_screen',
      screenQuestion: clean,
      summary: 'Analyze visible screen content with privacy protection?',
      requiresConfirmation: !isScreenSharingActive,
      language: isHi ? 'hi' : 'en',
      replyText: isScreenSharingActive
        ? isHi
          ? 'स्क्रीन देखकर बताती हूँ।'
          : 'Analyzing the shared screen now.'
        : isHi
          ? 'स्क्रीन समझने के लिए आपकी अनुमति ज़रूरी है। Confirm दबाएँ।'
          : 'Please confirm to analyze your current screen safely.',
    };
  }

  return null;
}

export async function runVoiceMusicAction(intent: {
  action: string;
  query?: string;
  category?: MusicCategory;
  volumePercent?: number;
}): Promise<{
  spokenText: string;
  openMusicPanel: boolean;
}> {
  const act = intent.action;
  if (act === 'open_music') {
    return {
      spokenText: 'Opening Bhavesh AI Music Player in Settings.',
      openMusicPanel: true,
    };
  }
  if (act === 'pause') {
    musicEngine.pause();
    return { spokenText: 'Music paused.', openMusicPanel: false };
  }
  if (act === 'play') {
    await musicEngine.play();
    const cur = musicEngine.getSnapshot().currentTrack;
    return {
      spokenText: cur ? `Resuming ${cur.title}.` : 'Opening Music Player.',
      openMusicPanel: !cur,
    };
  }
  if (act === 'next') {
    await musicEngine.next();
    const cur = musicEngine.getSnapshot().currentTrack;
    return {
      spokenText: cur ? `Playing next: ${cur.title}.` : 'No next track in queue.',
      openMusicPanel: false,
    };
  }
  if (act === 'previous') {
    await musicEngine.previous();
    const cur = musicEngine.getSnapshot().currentTrack;
    return {
      spokenText: cur ? `Playing previous: ${cur.title}.` : 'No previous track.',
      openMusicPanel: false,
    };
  }
  if (act === 'volume') {
    const snap = musicEngine.getSnapshot();
    let nextVol = snap.volume;
    if (intent.volumePercent === -1) {
      nextVol = Math.min(1, snap.volume + 0.15);
    } else if (intent.volumePercent === -2) {
      nextVol = Math.max(0, snap.volume - 0.15);
    } else if (typeof intent.volumePercent === 'number') {
      nextVol = Math.max(0, Math.min(1, intent.volumePercent / 100));
    }
    musicEngine.setVolume(nextVol);
    getPhoneBridge()?.setMediaVolume?.(Math.round(nextVol * 100));
    return {
      spokenText: `Music volume set to ${Math.round(nextVol * 100)}%.`,
      openMusicPanel: false,
    };
  }
  if (act === 'search_play') {
    const query = (intent.query || '').trim();
    const cat = intent.category || 'all';
    const tracks = await searchOnlineMusic(query, cat, 16);
    if (tracks.length > 0) {
      await musicEngine.playTrack(tracks[0], tracks);
      return {
        spokenText: `Playing ${tracks[0].title} by ${tracks[0].artist}.`,
        openMusicPanel: true,
      };
    }
    return {
      spokenText: `No streamable tracks found for ${query || cat}.`,
      openMusicPanel: true,
    };
  }
  return { spokenText: 'Updated music player.', openMusicPanel: false };
}

export type VoiceForegroundMode = 'live_voice' | 'voice_command';
export type VoiceForegroundPhase =
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'muted'
  | 'reconnecting';
export type VoiceForegroundAction = 'stop' | 'mute' | 'unmute' | 'resume';

export async function startNativeVoiceForegroundService(config: {
  mode: VoiceForegroundMode;
  language: string;
  title?: string;
  body?: string;
  privacyNotice?: string;
}): Promise<{
  started: boolean;
  hasNativeBridge: boolean;
  permissionBlocked: boolean;
  message?: string;
}> {
  const bridge = getPhoneBridge();
  if (!bridge) {
    return {
      started: false,
      hasNativeBridge: false,
      permissionBlocked: false,
    };
  }

  if (bridge.hasBackgroundMicrophonePermission) {
    try {
      const allowed = Boolean(bridge.hasBackgroundMicrophonePermission());
      if (!allowed) {
        return {
          started: false,
          hasNativeBridge: true,
          permissionBlocked: true,
          message:
            'Android background microphone permission (RECORD_AUDIO) is required for background voice.',
        };
      }
    } catch {
      // Proceed to startVoiceForegroundService check
    }
  }

  if (!bridge.startVoiceForegroundService) {
    return {
      started: false,
      hasNativeBridge: true,
      permissionBlocked: false,
    };
  }

  try {
    const payload = JSON.stringify({
      foregroundServiceType: 'microphone',
      mode: config.mode,
      language: config.language,
      title: config.title || 'Bhavesh AI Voice Active',
      body:
        config.body ||
        'Two-way voice conversation active in background & screen lock.',
      privacyNotice:
        config.privacyNotice ||
        'Microphone is active. Tap Stop in notification to end immediately.',
      showStopAction: true,
      showMuteAction: true,
    });
    const ok = Boolean(await bridge.startVoiceForegroundService(payload));
    return {
      started: ok,
      hasNativeBridge: true,
      permissionBlocked: false,
    };
  } catch {
    return {
      started: false,
      hasNativeBridge: true,
      permissionBlocked: false,
    };
  }
}

export function updateNativeVoiceForegroundService(status: {
  phase: VoiceForegroundPhase;
  isMuted?: boolean;
  subtitle?: string;
}): boolean {
  const bridge = getPhoneBridge();
  if (!bridge?.updateVoiceForegroundService) return false;
  try {
    return Boolean(bridge.updateVoiceForegroundService(JSON.stringify(status)));
  } catch {
    return false;
  }
}

export function stopNativeVoiceForegroundService(): boolean {
  const bridge = getPhoneBridge();
  if (!bridge?.stopVoiceForegroundService) return false;
  try {
    return Boolean(bridge.stopVoiceForegroundService());
  } catch {
    return false;
  }
}

export function isNativeVoiceForegroundServiceRunning(): boolean {
  const bridge = getPhoneBridge();
  if (!bridge?.isVoiceForegroundServiceRunning) return false;
  try {
    return Boolean(bridge.isVoiceForegroundServiceRunning());
  } catch {
    return false;
  }
}

export function subscribeNativeVoiceForegroundActions(
  handler: (action: VoiceForegroundAction) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const win = window as unknown as {
    __bhaveshOnVoiceForegroundAction?: (action: string) => void;
  };
  const normalize = (raw: unknown): VoiceForegroundAction | null => {
    const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    if (val === 'stop' || val === 'mute' || val === 'unmute' || val === 'resume') {
      return val;
    }
    return null;
  };

  const onEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<{ action?: string } | string>).detail;
    const rawAction = typeof detail === 'string' ? detail : detail?.action;
    const action = normalize(rawAction);
    if (action) handler(action);
  };

  const prevHook = win.__bhaveshOnVoiceForegroundAction;
  win.__bhaveshOnVoiceForegroundAction = (rawAction: string) => {
    const action = normalize(rawAction);
    if (action) handler(action);
    prevHook?.(rawAction);
  };

  window.addEventListener('bhavesh-voice-foreground-action', onEvent);
  return () => {
    window.removeEventListener('bhavesh-voice-foreground-action', onEvent);
    if (win.__bhaveshOnVoiceForegroundAction) {
      win.__bhaveshOnVoiceForegroundAction = prevHook;
    }
  };
}

export { launchAppByVoice };
