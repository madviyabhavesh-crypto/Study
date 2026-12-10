import type {
  AndroidAppBatteryItem,
  AssistantSettings,
  BatteryLiveState,
  BatteryRecommendation,
} from '../types/assistant';

interface BatteryManagerLike extends EventTarget {
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  level: number;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
}

interface NativeBatteryBridgeItem {
  packageName?: string;
  appName?: string;
  foregroundTimeMs?: number;
  backgroundTimeMs?: number;
  batteryPercent?: number;
  isSystemApp?: boolean;
}

interface NativeBatteryBridge {
  getAppBatteryUsage?: () => string | NativeBatteryBridgeItem[];
  getBackgroundDrainApps?: () => string | NativeBatteryBridgeItem[];
  openBatteryUsageSettings?: () => boolean;
  openBatterySaverSettings?: () => boolean;
  openDisplaySettings?: () => boolean;
  openAppOptimizationSettings?: (packageName: string) => boolean;
  speakBatteryAlert?: (message: string, levelPercent: number) => boolean;
  hasBackgroundPermission?: () => boolean;
  openBackgroundOptimizationSettings?: () => boolean;
}

interface NavigatorWithBattery extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
}

interface WindowWithBridge extends Window {
  BhaveshBatteryBridge?: NativeBatteryBridge;
}

const SELECTED_APPS_STORAGE_KEY = 'bhavesh_ai_battery_selected_apps_v1';
const BATTERY_VOICE_THRESHOLDS_STORAGE_KEY = 'bhavesh_ai_battery_voice_thresholds_v1';

export const BATTERY_VOICE_ALERT_THRESHOLDS = [20, 15, 10] as const;
export type BatteryVoiceThreshold = (typeof BATTERY_VOICE_ALERT_THRESHOLDS)[number];

export function buildBatteryVoiceAlertMessage(
  threshold: BatteryVoiceThreshold
): string {
  return `Your phone battery is low. Only ${threshold}% battery remaining. Would you like me to turn on Battery Saver?`;
}

export function loadTriggeredBatteryVoiceThresholds(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BATTERY_VOICE_THRESHOLDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is number =>
        typeof n === 'number' &&
        (BATTERY_VOICE_ALERT_THRESHOLDS as readonly number[]).includes(n)
    );
  } catch {
    return [];
  }
}

export function saveTriggeredBatteryVoiceThresholds(thresholds: number[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BATTERY_VOICE_THRESHOLDS_STORAGE_KEY,
      JSON.stringify(thresholds)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function evaluateBatteryVoiceAlertThreshold(
  battery: BatteryLiveState,
  previouslyTriggered: number[]
): {
  thresholdToSpeak: BatteryVoiceThreshold | null;
  nextTriggered: number[];
} {
  if (!battery.supported || battery.levelPercent === null) {
    return { thresholdToSpeak: null, nextTriggered: previouslyTriggered };
  }

  // Plugging in resets the discharge alert cycle so future cycles alert cleanly
  if (battery.charging === true) {
    return { thresholdToSpeak: null, nextTriggered: [] };
  }

  const level = battery.levelPercent;
  // +3% hysteresis prevents repeated triggers from tiny voltage bounces while discharging
  const retained = previouslyTriggered.filter((t) => level < t + 3);
  const matching = BATTERY_VOICE_ALERT_THRESHOLDS.filter((t) => level <= t);
  const untriggered = matching.filter((t) => !retained.includes(t));

  if (untriggered.length === 0) {
    return { thresholdToSpeak: null, nextTriggered: retained };
  }

  // Pick the most urgent (lowest) newly reached threshold and mark covered ones as handled
  const thresholdToSpeak = untriggered[untriggered.length - 1];
  const nextTriggered = Array.from(new Set([...retained, ...matching]));
  return { thresholdToSpeak, nextTriggered };
}

// Critical Android system packages that must NEVER be restricted or disabled
const PROTECTED_SYSTEM_PACKAGES = new Set([
  'android',
  'com.android.systemui',
  'com.android.phone',
  'com.android.settings',
  'com.android.bluetooth',
  'com.google.android.gms',
  'com.google.android.gsf',
  'com.android.providers.telephony',
  'com.android.providers.contacts',
]);

export const TRACKABLE_ANDROID_APPS: Array<{
  packageName: string;
  appName: string;
  tip: string;
}> = [
  {
    packageName: 'com.whatsapp',
    appName: 'WhatsApp',
    tip: 'Keep notifications on, or use Restricted only if background media sync drains battery.',
  },
  {
    packageName: 'com.google.android.youtube',
    appName: 'YouTube',
    tip: 'Set App Battery Usage to Restricted if background playback is not needed.',
  },
  {
    packageName: 'com.instagram.android',
    appName: 'Instagram',
    tip: 'Set to Restricted in Android Battery settings to curb background preloading.',
  },
  {
    packageName: 'com.google.android.apps.maps',
    appName: 'Google Maps',
    tip: 'Allow background location only while using the app to save GPS power.',
  },
  {
    packageName: 'com.spotify.music',
    appName: 'Spotify',
    tip: 'Use Optimized battery mode unless listening with screen off.',
  },
  {
    packageName: 'com.android.chrome',
    appName: 'Chrome',
    tip: 'Set to Optimized and close unused heavy media tabs.',
  },
  {
    packageName: 'com.facebook.katana',
    appName: 'Facebook',
    tip: 'Set App Battery Usage to Restricted to prevent constant background wakes.',
  },
];

let activeWakeLockSentinel: { release: () => Promise<void> } | null = null;

export function registerWakeLockSentinel(
  sentinel: { release: () => Promise<void> } | null
): void {
  activeWakeLockSentinel = sentinel;
}

export async function releaseActiveWakeLock(): Promise<boolean> {
  if (!activeWakeLockSentinel) return false;
  try {
    await activeWakeLockSentinel.release();
    activeWakeLockSentinel = null;
    return true;
  } catch {
    activeWakeLockSentinel = null;
    return false;
  }
}

export function isSystemProtectedPackage(packageName: string): boolean {
  const clean = packageName.trim().toLowerCase();
  if (PROTECTED_SYSTEM_PACKAGES.has(clean)) return true;
  return clean.startsWith('com.android.providers.') || clean.startsWith('com.android.server');
}

export function loadSelectedBatteryAppPackages(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SELECTED_APPS_STORAGE_KEY);
    if (!raw) return ['com.instagram.android', 'com.google.android.youtube'];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .filter((pkg) => !isSystemProtectedPackage(pkg));
  } catch {
    return [];
  }
}

export function saveSelectedBatteryAppPackages(packages: string[]): void {
  if (typeof window === 'undefined') return;
  const safe = Array.from(
    new Set(packages.filter((pkg) => !isSystemProtectedPackage(pkg)))
  );
  try {
    window.localStorage.setItem(SELECTED_APPS_STORAGE_KEY, JSON.stringify(safe));
  } catch {
    // Ignore storage quota errors
  }
}

function getNativeBridge(): NativeBatteryBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as WindowWithBridge).BhaveshBatteryBridge;
  return bridge && typeof bridge === 'object' ? bridge : null;
}

export function hasNativeBatteryUsageBridge(): boolean {
  const bridge = getNativeBridge();
  return Boolean(
    bridge &&
      (typeof bridge.getAppBatteryUsage === 'function' ||
        typeof bridge.getBackgroundDrainApps === 'function')
  );
}

export function tryNativeBatteryVoiceAlert(
  message: string,
  levelPercent: number
): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.speakBatteryAlert) return false;
  try {
    return Boolean(bridge.speakBatteryAlert(message, levelPercent));
  } catch {
    return false;
  }
}

export function hasAndroidBackgroundBatteryPermission(): boolean {
  const bridge = getNativeBridge();
  if (bridge?.hasBackgroundPermission) {
    try {
      return Boolean(bridge.hasBackgroundPermission());
    } catch {
      return false;
    }
  }
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  );
}

function parseBridgeList(raw: unknown): NativeBatteryBridgeItem[] {
  if (Array.isArray(raw)) return raw as NativeBatteryBridgeItem[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as NativeBatteryBridgeItem[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Reads genuine app battery & background usage ONLY from the native Android
 * WebView/TWA bridge (`window.BhaveshBatteryBridge`) when available.
 * Never fabricates per-app usage percentages when the browser sandbox hides them.
 */
export function getNativeReportedApps(): AndroidAppBatteryItem[] {
  const bridge = getNativeBridge();
  if (!bridge) return [];

  const merged: NativeBatteryBridgeItem[] = [];
  if (typeof bridge.getAppBatteryUsage === 'function') {
    try {
      merged.push(...parseBridgeList(bridge.getAppBatteryUsage()));
    } catch {
      // Ignore native bridge error
    }
  }
  if (typeof bridge.getBackgroundDrainApps === 'function') {
    try {
      merged.push(...parseBridgeList(bridge.getBackgroundDrainApps()));
    } catch {
      // Ignore native bridge error
    }
  }

  const dedup = new Map<string, AndroidAppBatteryItem>();
  for (const item of merged) {
    const pkg = typeof item.packageName === 'string' ? item.packageName.trim() : '';
    const appName = typeof item.appName === 'string' ? item.appName.trim() : pkg;
    if (!pkg || !appName) continue;
    const protectedSys = Boolean(item.isSystemApp) || isSystemProtectedPackage(pkg);
    dedup.set(pkg, {
      packageName: pkg,
      appName,
      foregroundTimeMs:
        typeof item.foregroundTimeMs === 'number' && Number.isFinite(item.foregroundTimeMs)
          ? item.foregroundTimeMs
          : undefined,
      backgroundTimeMs:
        typeof item.backgroundTimeMs === 'number' && Number.isFinite(item.backgroundTimeMs)
          ? item.backgroundTimeMs
          : undefined,
      batteryPercent:
        typeof item.batteryPercent === 'number' && Number.isFinite(item.batteryPercent)
          ? Math.max(0, Math.min(100, Number(item.batteryPercent.toFixed(1))))
          : undefined,
      isSystemProtected: protectedSys,
      source: 'android_native_bridge',
    });
  }

  return Array.from(dedup.values()).sort(
    (a, b) =>
      (b.batteryPercent ?? -1) - (a.batteryPercent ?? -1) ||
      (b.backgroundTimeMs ?? -1) - (a.backgroundTimeMs ?? -1)
  );
}

export function isAndroidEnvironment(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export interface SettingsIntentLaunchResult {
  launched: boolean;
  message: string;
}

function tryAndroidIntentUri(intentUri: string): boolean {
  if (typeof window === 'undefined' || !isAndroidEnvironment()) return false;
  try {
    window.location.href = intentUri;
    return true;
  } catch {
    return false;
  }
}

export function openAndroidBatteryUsageSettings(): SettingsIntentLaunchResult {
  const bridge = getNativeBridge();
  if (bridge?.openBatteryUsageSettings) {
    try {
      if (bridge.openBatteryUsageSettings()) {
        return { launched: true, message: 'Opened Android Battery Usage settings.' };
      }
    } catch {
      // Fall through to intent URI
    }
  }
  const launched = tryAndroidIntentUri(
    'intent:#Intent;action=android.intent.action.POWER_USAGE_SUMMARY;end'
  );
  return launched
    ? {
        launched: true,
        message: 'Opening Android Battery Usage settings to inspect per-app battery drain.',
      }
    : {
        launched: false,
        message:
          'On Android, go to Settings > Battery > Battery usage to view exact per-app and background drain.',
      };
}

export function openAndroidBatterySaverSettings(): SettingsIntentLaunchResult {
  const bridge = getNativeBridge();
  if (bridge?.openBatterySaverSettings) {
    try {
      if (bridge.openBatterySaverSettings()) {
        return { launched: true, message: 'Opened Android Battery Saver settings.' };
      }
    } catch {
      // Fall through
    }
  }
  const launched = tryAndroidIntentUri(
    'intent:#Intent;action=android.settings.BATTERY_SAVER_SETTINGS;end'
  );
  return launched
    ? {
        launched: true,
        message: 'Opening Android Battery Saver settings.',
      }
    : {
        launched: false,
        message:
          'On Android, open Settings > Battery > Battery Saver to enable OS-level power saving.',
      };
}

export function openAndroidDisplaySettings(): SettingsIntentLaunchResult {
  const bridge = getNativeBridge();
  if (bridge?.openDisplaySettings) {
    try {
      if (bridge.openDisplaySettings()) {
        return { launched: true, message: 'Opened Android Display & Brightness settings.' };
      }
    } catch {
      // Fall through
    }
  }
  const launched = tryAndroidIntentUri(
    'intent:#Intent;action=android.settings.DISPLAY_SETTINGS;end'
  );
  return launched
    ? {
        launched: true,
        message: 'Opening Android Display settings so you can lower screen brightness.',
      }
    : {
        launched: false,
        message:
          'Slide down your Quick Settings shade or open Display settings to reduce screen brightness.',
      };
}

export function openAndroidAppOptimizationSettings(
  packageName?: string,
  appName?: string
): SettingsIntentLaunchResult {
  if (packageName && isSystemProtectedPackage(packageName)) {
    return {
      launched: false,
      message: `${appName || packageName} is a protected system service and should not be restricted.`,
    };
  }
  const bridge = getNativeBridge();
  if (packageName && bridge?.openAppOptimizationSettings) {
    try {
      if (bridge.openAppOptimizationSettings(packageName)) {
        return {
          launched: true,
          message: `Opened Android battery settings for ${appName || packageName}.`,
        };
      }
    } catch {
      // Fall through
    }
  }
  const intentUri = packageName
    ? `intent:#Intent;action=android.settings.APPLICATION_DETAILS_SETTINGS;data=package:${encodeURIComponent(packageName)};end`
    : 'intent:#Intent;action=android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS;end';
  const launched = tryAndroidIntentUri(intentUri);
  return launched
    ? {
        launched: true,
        message: appName
          ? `Opening Android App Info for ${appName} > Battery > Restricted/Optimized.`
          : 'Opening Android App Battery Optimization settings.',
      }
    : {
        launched: false,
        message: appName
          ? `On Android, open Settings > Apps > ${appName} > Battery and choose Optimized or Restricted.`
          : 'On Android, open Settings > Battery > App battery usage to optimize background apps.',
      };
}

export function formatBatteryDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0 || seconds === Infinity) {
    return null;
  }
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function formatDurationMs(ms?: number): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  const mins = Math.round(ms / 60000);
  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function subscribeBatteryStatus(
  onUpdate: (state: BatteryLiveState) => void
): () => void {
  if (typeof navigator === 'undefined') {
    onUpdate({
      supported: false,
      levelPercent: null,
      charging: null,
      chargingTimeSeconds: null,
      dischargingTimeSeconds: null,
      drainRatePercentPerHour: null,
      hasNativeUsageBridge: false,
      lastUpdatedMs: Date.now(),
    });
    return () => {};
  }

  const nav = navigator as NavigatorWithBattery;
  if (typeof nav.getBattery !== 'function') {
    onUpdate({
      supported: false,
      levelPercent: null,
      charging: null,
      chargingTimeSeconds: null,
      dischargingTimeSeconds: null,
      drainRatePercentPerHour: null,
      hasNativeUsageBridge: hasNativeBatteryUsageBridge(),
      lastUpdatedMs: Date.now(),
    });
    return () => {};
  }

  let cancelled = false;
  let managerRef: BatteryManagerLike | null = null;
  let baselineDischarge: { levelPercent: number; timestampMs: number } | null = null;
  let observedDrainRate: number | null = null;

  const emitSnapshot = () => {
    if (!managerRef || cancelled) return;
    const rawLevel = Math.round(managerRef.level * 100);
    const levelPercent = Math.max(0, Math.min(100, rawLevel));
    const now = Date.now();

    if (managerRef.charging) {
      baselineDischarge = null;
      observedDrainRate = null;
    } else if (!baselineDischarge) {
      baselineDischarge = { levelPercent, timestampMs: now };
    } else {
      const elapsedHours = (now - baselineDischarge.timestampMs) / 3600000;
      const drop = baselineDischarge.levelPercent - levelPercent;
      if (elapsedHours >= 1 / 60 && drop >= 1) {
        observedDrainRate = Number((drop / elapsedHours).toFixed(1));
      }
    }

    onUpdate({
      supported: true,
      levelPercent,
      charging: Boolean(managerRef.charging),
      chargingTimeSeconds: Number.isFinite(managerRef.chargingTime)
        ? managerRef.chargingTime
        : null,
      dischargingTimeSeconds: Number.isFinite(managerRef.dischargingTime)
        ? managerRef.dischargingTime
        : null,
      drainRatePercentPerHour: observedDrainRate,
      hasNativeUsageBridge: hasNativeBatteryUsageBridge(),
      lastUpdatedMs: now,
    });
  };

  void nav
    .getBattery()
    .then((manager) => {
      if (cancelled) return;
      managerRef = manager;
      emitSnapshot();
      manager.addEventListener('levelchange', emitSnapshot);
      manager.addEventListener('chargingchange', emitSnapshot);
      manager.addEventListener('chargingtimechange', emitSnapshot);
      manager.addEventListener('dischargingtimechange', emitSnapshot);
    })
    .catch(() => {
      if (cancelled) return;
      onUpdate({
        supported: false,
        levelPercent: null,
        charging: null,
        chargingTimeSeconds: null,
        dischargingTimeSeconds: null,
        drainRatePercentPerHour: null,
        hasNativeUsageBridge: hasNativeBatteryUsageBridge(),
        lastUpdatedMs: Date.now(),
      });
    });

  return () => {
    cancelled = true;
    if (managerRef) {
      managerRef.removeEventListener('levelchange', emitSnapshot);
      managerRef.removeEventListener('chargingchange', emitSnapshot);
      managerRef.removeEventListener('chargingtimechange', emitSnapshot);
      managerRef.removeEventListener('dischargingtimechange', emitSnapshot);
    }
  };
}

export function buildBatteryRecommendations(
  battery: BatteryLiveState,
  settings: AssistantSettings,
  selectedPackages: string[],
  nativeApps: AndroidAppBatteryItem[]
): BatteryRecommendation[] {
  const recs: BatteryRecommendation[] = [];
  const level = battery.levelPercent;
  const isDischarging = battery.charging === false;

  if (
    !settings.smartBatterySaverEnabled &&
    ((isDischarging && level !== null && level <= 35) ||
      settings.ambientMotion ||
      settings.glowIntensity === 'high')
  ) {
    recs.push({
      id: 'smart-saver',
      title: 'Enable Smart Battery Saver',
      detail:
        level !== null && level <= 35 && isDischarging
          ? `Battery is at ${level}% and discharging. Turn on Smart Saver to reduce Bhavesh AI animations and neon GPU load.`
          : 'Reduce Bhavesh AI background visual effects and release Wake Lock when battery runs low.',
      actionType: 'enable_smart_saver',
    });
  }

  if (isDischarging && level !== null && level <= 40) {
    recs.push({
      id: 'reduce-brightness',
      title: 'Reduce Screen Brightness',
      detail:
        `Screen backlight is one of the biggest battery consumers at ${level}%. Lowering brightness extends screen-on time.`,
      actionType: 'brightness_settings',
    });
  }

  if (isDischarging && level !== null && level <= settings.lowBatteryThreshold + 5) {
    recs.push({
      id: 'android-saver',
      title: 'Turn on Android Battery Saver',
      detail:
        'Use Android OS Battery Saver to restrict background activity safely without force-closing apps.',
      actionType: 'battery_saver_settings',
    });
  }

  // Recommend optimization for native-reported non-system high-drain apps first
  const highDrainNative = nativeApps.filter(
    (app) =>
      !app.isSystemProtected &&
      ((app.batteryPercent !== undefined && app.batteryPercent >= 5) ||
        (app.backgroundTimeMs !== undefined && app.backgroundTimeMs >= 20 * 60 * 1000))
  );

  for (const app of highDrainNative.slice(0, 3)) {
    recs.push({
      id: `opt-native-${app.packageName}`,
      title: `Optimize ${app.appName}`,
      detail:
        app.batteryPercent !== undefined
          ? `${app.appName} used ${app.batteryPercent}% battery. Set it to Optimized or Restricted in Android Battery settings.`
          : `${app.appName} has notable background activity. Recommend switching it to Optimized battery mode.`,
      actionType: 'app_optimization_settings',
      targetAppName: app.appName,
      targetPackageName: app.packageName,
    });
  }

  // Recommend optimization for user-selected third-party apps
  for (const pkg of selectedPackages) {
    if (highDrainNative.some((n) => n.packageName === pkg)) continue;
    const known = TRACKABLE_ANDROID_APPS.find((a) => a.packageName === pkg);
    if (!known) continue;
    recs.push({
      id: `opt-sel-${known.packageName}`,
      title: `Optimize ${known.appName}`,
      detail: known.tip,
      actionType: 'app_optimization_settings',
      targetAppName: known.appName,
      targetPackageName: known.packageName,
    });
  }

  recs.push({
    id: 'usage-inspect',
    title: 'Inspect Android App Battery Usage',
    detail:
      'Review real per-app foreground and background drain directly in Android system settings.',
    actionType: 'battery_usage_settings',
  });

  return recs;
}

export type BatteryVoiceCommandResult =
  | {
      type: 'status';
      language: 'hi' | 'en';
      replyText: string;
    }
  | {
      type: 'open_panel';
      language: 'hi' | 'en';
      replyText: string;
    }
  | {
      type: 'request_smart_saver';
      enable: boolean;
      language: 'hi' | 'en';
      replyText: string;
      summary: string;
    };

export function parseBatteryVoiceCommand(
  transcript: string,
  battery: BatteryLiveState,
  settings: AssistantSettings
): BatteryVoiceCommandResult | null {
  const clean = transcript.trim();
  const lower = clean.toLowerCase();
  const isHi =
    /[\u0900-\u097F]|\b(kitni|hai|batao|karo|chalu|band|bachao|kholo)\b/i.test(clean);

  // Enable / disable Smart Battery Saver (always asks confirmation first)
  const enableSaverMatch =
    /\b(turn\s+on|enable|start|activate)\s+(smart\s+)?battery\s+saver\b/i.test(lower) ||
    /(?:स्मार्ट\s*)?(?:बैटरी\s*सेवर|battery\s*saver)\s*(?:चालू|ऑन|शुरू|on|chalu|karo)/i.test(
      clean
    );
  if (enableSaverMatch) {
    return {
      type: 'request_smart_saver',
      enable: true,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'क्या मैं स्मार्ट बैटरी सेवर चालू कर दूँ? इससे विज़ुअल इफेक्ट्स कम होकर बैटरी बचेगी। पुष्टि के लिए हाँ बोलें।'
        : 'Shall I turn on Smart Battery Saver to lower animation power use? Say yes to confirm.',
      summary: isHi
        ? 'स्मार्ट बैटरी सेवर चालू करें? (एनिमेशन और हाई ग्लो कम होंगे)'
        : 'Enable Smart Battery Saver? Reduces animations and high glow to save power.',
    };
  }

  const disableSaverMatch =
    /\b(turn\s+off|disable|stop)\s+(smart\s+)?battery\s+saver\b/i.test(lower) ||
    /(?:स्मार्ट\s*)?(?:बैटरी\s*सेवर|battery\s*saver)\s*(?:बंद|ऑफ|off|band)/i.test(
      clean
    );
  if (disableSaverMatch) {
    return {
      type: 'request_smart_saver',
      enable: false,
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? 'क्या आप स्मार्ट बैटरी सेवर बंद करना चाहते हैं? पुष्टि के लिए हाँ बोलें।'
        : 'Turn off Smart Battery Saver and restore normal visual settings? Say yes to confirm.',
      summary: isHi
        ? 'स्मार्ट बैटरी सेवर बंद करें?'
        : 'Disable Smart Battery Saver and restore standard visual settings?',
    };
  }

  // Open Battery Assistant panel
  if (
    /^(?:open|show|check)\s+(?:smart\s+)?battery\s+(?:assistant|panel|optimizer|settings|usage)$/i.test(
      lower.replace(/[.!?]/g, '')
    ) ||
    /(?:बैटरी\s*(?:असिस्टेंट|सेटिंग्स|ऑप्टिमाइज़)|battery\s*assistant)\s*(?:खोलो|दिखाओ|kholo|dikhao)?$/i.test(
      clean.replace(/[.!?।]/g, '')
    )
  ) {
    const levelText =
      battery.levelPercent !== null ? ` (${battery.levelPercent}%)` : '';
    return {
      type: 'open_panel',
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? `स्मार्ट बैटरी असिस्टेंट खोल रही हूँ${levelText}।`
        : `Opening Smart Battery Assistant${levelText}.`,
    };
  }

  // Battery status / percentage inquiry
  if (
    /\b(battery\s+(status|level|percent|percentage|health)|check\s+battery|how\s+much\s+battery)\b/i.test(
      lower
    ) ||
    /(?:बैटरी|battery)\s*(?:कितनी|कितना|क्या\s*हाल|स्टेटस|kitni|kitna|status)/i.test(clean)
  ) {
    if (!battery.supported || battery.levelPercent === null) {
      return {
        type: 'status',
        language: isHi ? 'hi' : 'en',
        replyText: isHi
          ? 'यह ब्राउज़र लाइव बैटरी प्रतिशत उपलब्ध नहीं कराता। आप My AI में स्मार्ट बैटरी असिस्टेंट देख सकते हैं।'
          : 'Live battery level is not exposed by this browser. Open Smart Battery Assistant in My AI for Android tips.',
      };
    }

    const chargingStr = battery.charging
      ? isHi
        ? 'और फोन चार्ज हो रहा है'
        : 'and charging'
      : isHi
        ? 'और चार्जिंग पर नहीं है'
        : 'and on battery power';
    const brightnessHint =
      !battery.charging && battery.levelPercent <= 35 && !settings.smartBatterySaverEnabled
        ? isHi
          ? ' स्क्रीन की ब्राइटनेस कम करने या स्मार्ट बैटरी सेवर चलाने का सुझाव है।'
          : ' I recommend reducing screen brightness or enabling Smart Battery Saver.'
        : '';

    return {
      type: 'status',
      language: isHi ? 'hi' : 'en',
      replyText: isHi
        ? `अभी बैटरी ${battery.levelPercent}% है ${chargingStr}।${brightnessHint}`
        : `Your battery is at ${battery.levelPercent}% ${chargingStr}.${brightnessHint}`,
    };
  }

  return null;
}
