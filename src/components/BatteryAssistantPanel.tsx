import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Battery,
  BatteryCharging,
  BatteryLow,
  Bell,
  Check,
  ExternalLink,
  Plus,
  ShieldCheck,
  Sparkles,
  SunMedium,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  TRACKABLE_ANDROID_APPS,
  buildBatteryRecommendations,
  formatBatteryDuration,
  formatDurationMs,
  getNativeReportedApps,
  openAndroidAppOptimizationSettings,
  openAndroidBatterySaverSettings,
  openAndroidBatteryUsageSettings,
  openAndroidDisplaySettings,
  releaseActiveWakeLock,
  saveSelectedBatteryAppPackages,
} from '../services/batteryService';
import type {
  AssistantSettings,
  BatteryLiveState,
  BatteryRecommendation,
} from '../types/assistant';

interface BatteryAssistantPanelProps {
  batteryState: BatteryLiveState;
  settings: AssistantSettings;
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  selectedAppPackages: string[];
  onChangeSelectedAppPackages: (packages: string[]) => void;
}

interface PendingPermissionPrompt {
  title: string;
  description: string;
  confirmLabel: string;
  onApprove: () => Promise<void> | void;
}

export const BatteryAssistantPanel: React.FC<BatteryAssistantPanelProps> = ({
  batteryState,
  settings,
  onUpdateSettings,
  selectedAppPackages,
  onChangeSelectedAppPackages,
}) => {
  const [permissionPrompt, setPermissionPrompt] =
    useState<PendingPermissionPrompt | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [appToAdd, setAppToAdd] = useState<string>('');

  const nativeApps = useMemo(() => getNativeReportedApps(), [batteryState.lastUpdatedMs]);

  const recommendations = useMemo(
    () =>
      buildBatteryRecommendations(
        batteryState,
        settings,
        selectedAppPackages,
        nativeApps
      ),
    [batteryState, nativeApps, selectedAppPackages, settings]
  );

  const availableAppsToAdd = useMemo(
    () =>
      TRACKABLE_ANDROID_APPS.filter(
        (app) => !selectedAppPackages.includes(app.packageName)
      ),
    [selectedAppPackages]
  );

  const selectedTrackedApps = useMemo(
    () =>
      selectedAppPackages
        .map((pkg) => TRACKABLE_ANDROID_APPS.find((a) => a.packageName === pkg))
        .filter((a): a is (typeof TRACKABLE_ANDROID_APPS)[number] => Boolean(a)),
    [selectedAppPackages]
  );

  const handleToggleSmartSaverRequest = () => {
    const enabling = !settings.smartBatterySaverEnabled;
    setPermissionPrompt({
      title: enabling
        ? 'Allow Smart Battery Saver changes?'
        : 'Turn off Smart Battery Saver?',
      description: enabling
        ? 'Bhavesh AI asks your permission before changing power settings: this will set Blue Neon Glow to Standard, pause Ambient City Motion, and release any active screen Wake Lock.'
        : 'Restores normal visual behavior while keeping your custom voice and notification settings.',
      confirmLabel: enabling ? 'Allow & Enable' : 'Disable Saver',
      onApprove: async () => {
        if (enabling) {
          await releaseActiveWakeLock();
          onUpdateSettings({
            smartBatterySaverEnabled: true,
            ambientMotion: false,
            glowIntensity: 'standard',
          });
          setActionNotice(
            'Smart Battery Saver enabled: ambient motion paused and neon glow lowered to save power.'
          );
        } else {
          onUpdateSettings({
            smartBatterySaverEnabled: false,
            ambientMotion: true,
            glowIntensity: 'high',
          });
          setActionNotice('Smart Battery Saver turned off.');
        }
      },
    });
  };

  const handleRecommendationClick = (rec: BatteryRecommendation) => {
    if (rec.actionType === 'enable_smart_saver') {
      handleToggleSmartSaverRequest();
      return;
    }

    if (rec.actionType === 'brightness_settings') {
      setPermissionPrompt({
        title: 'Open Android Display Settings?',
        description:
          'Bhavesh AI never modifies system brightness silently. Confirm to open your device Display settings so you can lower screen brightness.',
        confirmLabel: 'Open Display Settings',
        onApprove: () => {
          const res = openAndroidDisplaySettings();
          setActionNotice(res.message);
        },
      });
      return;
    }

    if (rec.actionType === 'battery_saver_settings') {
      setPermissionPrompt({
        title: 'Open Android Battery Saver Settings?',
        description:
          'Confirm before Bhavesh AI opens Android Battery Saver settings. No background apps will be force-closed.',
        confirmLabel: 'Open Battery Saver',
        onApprove: () => {
          const res = openAndroidBatterySaverSettings();
          setActionNotice(res.message);
        },
      });
      return;
    }

    if (rec.actionType === 'battery_usage_settings') {
      setPermissionPrompt({
        title: 'Open Android Battery Usage Screen?',
        description:
          'Confirm to view real per-app foreground and background battery stats in Android Settings.',
        confirmLabel: 'Open Battery Usage',
        onApprove: () => {
          const res = openAndroidBatteryUsageSettings();
          setActionNotice(res.message);
        },
      });
      return;
    }

    if (rec.actionType === 'app_optimization_settings') {
      setPermissionPrompt({
        title: `Open Battery Settings for ${rec.targetAppName || 'Selected App'}?`,
        description: `Bhavesh AI recommends choosing "Optimized" or "Restricted" for ${
          rec.targetAppName || 'this app'
        }. Apps are never force-closed and system services stay untouched.`,
        confirmLabel: 'Open App Battery Settings',
        onApprove: () => {
          const res = openAndroidAppOptimizationSettings(
            rec.targetPackageName,
            rec.targetAppName
          );
          setActionNotice(res.message);
        },
      });
    }
  };

  const handleAddSelectedApp = () => {
    if (!appToAdd) return;
    const next = [...selectedAppPackages, appToAdd];
    onChangeSelectedAppPackages(next);
    saveSelectedBatteryAppPackages(next);
    setAppToAdd('');
  };

  const handleRemoveSelectedApp = (pkg: string) => {
    const next = selectedAppPackages.filter((item) => item !== pkg);
    onChangeSelectedAppPackages(next);
    saveSelectedBatteryAppPackages(next);
  };

  const isLow =
    batteryState.supported &&
    batteryState.levelPercent !== null &&
    batteryState.charging === false &&
    batteryState.levelPercent <= settings.lowBatteryThreshold;

  const etaLabel = batteryState.charging
    ? formatBatteryDuration(batteryState.chargingTimeSeconds)
    : formatBatteryDuration(batteryState.dischargingTimeSeconds);

  return (
    <div className="space-y-3.5">
      {/* Live Battery & Charging Monitor */}
      <div className="rounded-2xl border border-cyan-400/35 bg-[#061f5e]/75 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                batteryState.charging
                  ? 'border-emerald-300/60 bg-emerald-500/20 text-emerald-200'
                  : isLow
                    ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
                    : 'border-cyan-300/50 bg-cyan-500/20 text-cyan-200'
              }`}
            >
              {batteryState.charging ? (
                <BatteryCharging className="h-6 w-6" />
              ) : isLow ? (
                <BatteryLow className="h-6 w-6" />
              ) : (
                <Battery className="h-6 w-6" />
              )}
            </div>
            <div>
              <h4 className="font-display text-sm font-semibold text-white">
                Smart Battery Assistant
              </h4>
              <p className="text-xs text-sky-200/80">
                {batteryState.supported && batteryState.levelPercent !== null
                  ? batteryState.charging
                    ? `Charging${etaLabel ? ` · Full in ~${etaLabel}` : ''}`
                    : `On Battery${etaLabel ? ` · ~${etaLabel} left` : ''}`
                  : 'Battery Status API unavailable in this browser'}
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="font-display text-xl font-bold text-cyan-200 tabular-nums">
              {batteryState.supported && batteryState.levelPercent !== null
                ? `${batteryState.levelPercent}%`
                : '--'}
            </span>
            {batteryState.drainRatePercentPerHour !== null && (
              <p className="text-[11px] text-sky-200/75 tabular-nums">
                -{batteryState.drainRatePercentPerHour}%/hr
              </p>
            )}
          </div>
        </div>

        {/* Battery Level Bar */}
        {batteryState.supported && batteryState.levelPercent !== null && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#020b28]">
            <div
              className={`h-full transition-all duration-300 ${
                batteryState.charging
                  ? 'bg-emerald-400'
                  : isLow
                    ? 'bg-amber-400'
                    : 'bg-cyan-400'
              }`}
              style={{ width: `${batteryState.levelPercent}%` }}
            />
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-sky-200/75">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" />
            <span>Zero Gemini calls · Never force-closes apps</span>
          </span>
          <span className="text-cyan-200/90">
            {batteryState.hasNativeUsageBridge
              ? 'Android Usage Bridge Active'
              : 'Web Battery + Android Intents'}
          </span>
        </div>
      </div>

      {/* Explicit Permission Confirmation Prompt */}
      {permissionPrompt && (
        <div
          role="alertdialog"
          aria-label={permissionPrompt.title}
          className="rounded-2xl border border-amber-300/65 bg-amber-500/15 p-3.5 text-xs text-amber-50"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-semibold text-white">{permissionPrompt.title}</p>
              <p className="leading-relaxed text-amber-100/90">
                {permissionPrompt.description}
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const run = permissionPrompt.onApprove;
                    setPermissionPrompt(null);
                    void run();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/70 bg-cyan-500/30 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500/45"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{permissionPrompt.confirmLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPermissionPrompt(null)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-400/40 bg-slate-900/60 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {actionNotice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-300/45 bg-cyan-500/15 px-3 py-2 text-xs text-cyan-100">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            aria-label="Dismiss notice"
            className="cursor-pointer rounded p-1 text-cyan-200 hover:bg-cyan-500/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Smart Battery Saver Control (Permission-Gated) */}
      <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-cyan-300" />
            <div>
              <p className="text-sm font-medium text-white">Smart Battery Saver</p>
              <p className="text-xs text-sky-200/75">
                Lowers neon glow, pauses motion & releases Wake Lock
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.smartBatterySaverEnabled}
            onClick={handleToggleSmartSaverRequest}
            className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
              settings.smartBatterySaverEnabled
                ? 'border-cyan-300 bg-cyan-500/55'
                : 'border-sky-700 bg-slate-900'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.smartBatterySaverEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Configurable Low Battery Alert */}
      <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-cyan-300" />
            <div>
              <p className="text-sm font-medium text-white">Low Battery Alert</p>
              <p className="text-xs text-sky-200/75">
                Warn locally when battery drops to {settings.lowBatteryThreshold}%
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.lowBatteryAlertsEnabled}
            onClick={() =>
              onUpdateSettings({
                lowBatteryAlertsEnabled: !settings.lowBatteryAlertsEnabled,
              })
            }
            className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
              settings.lowBatteryAlertsEnabled
                ? 'border-cyan-300 bg-cyan-500/55'
                : 'border-sky-700 bg-slate-900'
            }`}
          >
            <span
              className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                settings.lowBatteryAlertsEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1 rounded-xl border border-cyan-400/30 bg-[#020b28] p-1">
          {[10, 15, 20, 25, 30].map((pct) => (
            <button
              key={pct}
              type="button"
              disabled={!settings.lowBatteryAlertsEnabled}
              onClick={() => onUpdateSettings({ lowBatteryThreshold: pct })}
              className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                settings.lowBatteryThreshold === pct
                  ? 'bg-cyan-500/35 text-cyan-100'
                  : 'text-sky-200/70 hover:text-white'
              }`}
            >
              {pct}%
            </button>
          ))}
        </div>
      </div>

      {/* High & Background Usage Apps + Android Optimization */}
      <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium text-white">
              App & Background Battery Usage
            </p>
            <p className="text-xs text-sky-200/75">
              {nativeApps.length > 0
                ? 'Reported by Android battery usage bridge'
                : 'Select apps for optimization tips or open Android Battery Usage'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              handleRecommendationClick({
                id: 'usage-top',
                title: 'Inspect Android App Battery Usage',
                detail: '',
                actionType: 'battery_usage_settings',
              })
            }
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/45 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
          >
            <span>System Usage</span>
            <ExternalLink className="h-3 w-3" />
          </button>
        </div>

        {nativeApps.length > 0 && (
          <ul className="divide-y divide-cyan-400/15 rounded-xl border border-cyan-400/20 bg-[#020b28]/70">
            {nativeApps.slice(0, 6).map((app) => {
              const bgTime = formatDurationMs(app.backgroundTimeMs);
              return (
                <li
                  key={app.packageName}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {app.appName}
                      {app.isSystemProtected && (
                        <span className="ml-1.5 text-[10px] font-normal text-cyan-300">
                          (Protected System)
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-sky-200/70">
                      {app.batteryPercent !== undefined ? `${app.batteryPercent}% drain` : 'Active'}
                      {bgTime ? ` · ${bgTime} background` : ''}
                    </p>
                  </div>
                  {!app.isSystemProtected && (
                    <button
                      type="button"
                      onClick={() =>
                        handleRecommendationClick({
                          id: `opt-${app.packageName}`,
                          title: `Optimize ${app.appName}`,
                          detail: '',
                          actionType: 'app_optimization_settings',
                          targetAppName: app.appName,
                          targetPackageName: app.packageName,
                        })
                      }
                      className="shrink-0 cursor-pointer rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                    >
                      Optimize
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {/* User-selected third-party apps to optimize safely */}
        {selectedTrackedApps.length > 0 && (
          <ul className="divide-y divide-cyan-400/15 rounded-xl border border-cyan-400/20 bg-[#020b28]/70">
            {selectedTrackedApps.map((app) => (
              <li
                key={app.packageName}
                className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{app.appName}</p>
                  <p className="text-[11px] leading-snug text-sky-200/75">{app.tip}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleRecommendationClick({
                        id: `opt-${app.packageName}`,
                        title: `Optimize ${app.appName}`,
                        detail: app.tip,
                        actionType: 'app_optimization_settings',
                        targetAppName: app.appName,
                        targetPackageName: app.packageName,
                      })
                    }
                    className="cursor-pointer rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                  >
                    Optimize
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${app.appName}`}
                    onClick={() => handleRemoveSelectedApp(app.packageName)}
                    className="cursor-pointer rounded-lg p-1 text-sky-300/75 hover:bg-rose-500/20 hover:text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {availableAppsToAdd.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              aria-label="Select app to optimize"
              value={appToAdd}
              onChange={(e) => setAppToAdd(e.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-cyan-400/35 bg-[#020b28] px-3 py-2 text-xs text-white focus:outline-2 focus:outline-cyan-400"
            >
              <option value="">Select an app to monitor & optimize...</option>
              {availableAppsToAdd.map((app) => (
                <option key={app.packageName} value={app.packageName}>
                  {app.appName}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!appToAdd}
              onClick={handleAddSelectedApp}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/50 bg-cyan-500/25 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500/40 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>
        )}
      </div>

      {/* Smart Recommendations (Brightness, Battery Saver, App Optimization) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-cyan-200 uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Smart Saver Suggestions</span>
          </span>
          <button
            type="button"
            onClick={() =>
              handleRecommendationClick({
                id: 'brightness-manual',
                title: 'Reduce Screen Brightness',
                detail: '',
                actionType: 'brightness_settings',
              })
            }
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-cyan-200 hover:text-white"
          >
            <SunMedium className="h-3.5 w-3.5" />
            <span>Brightness Settings</span>
          </button>
        </div>

        {recommendations.slice(0, 4).map((rec) => (
          <div
            key={rec.id}
            className="flex items-start justify-between gap-3 rounded-2xl border border-cyan-400/20 bg-[#041645]/75 p-3.5"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white">{rec.title}</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-sky-100/75">
                {rec.detail}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleRecommendationClick(rec)}
              className="shrink-0 cursor-pointer rounded-xl border border-cyan-300/50 bg-cyan-500/20 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/35"
            >
              Review
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
