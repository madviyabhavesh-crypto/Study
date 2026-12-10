import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Accessibility,
  AudioLines,
  BatteryCharging,
  Bell,
  BellRing,
  BookmarkCheck,
  BookmarkPlus,
  Brain,
  BrainCircuit,
  Cast,
  Check,
  ChevronDown,
  Clock,
  Cloud,
  FolderOpen,
  Globe,
  Mail,
  Mic,
  Music,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type {
  AssistantSettings,
  BatteryLiveState,
  CloudUser,
  ConversationEntry,
  DriveFileItem,
  DriveFilePin,
  MemoryCategory,
  MusicPlaylist,
  MusicTrack,
  NavDestination,
  SmartMemoryItem,
  VoiceName,
} from '../types/assistant';
import { MEMORY_CATEGORY_LABELS } from '../services/memoryService';
import { AccessibilityControlPanel } from './AccessibilityControlPanel';
import { BatteryAssistantPanel } from './BatteryAssistantPanel';
import { GmailWorkspace } from './GmailWorkspace';
import { GoogleDriveWorkspace } from './GoogleDriveWorkspace';
import { LIVE_VOICE_CHOICES } from './LiveVoiceOverlay';
import { MusicWorkspace } from './MusicWorkspace';
import { PhoneControlPanel } from './PhoneControlPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { ScreenSharePanel } from './ScreenSharePanel';
import { SmartMemoryPanel } from './SmartMemoryPanel';

export type MyAiSection =
  | 'memory'
  | 'battery'
  | 'gmail'
  | 'drive'
  | 'music'
  | 'phone'
  | 'accessibility'
  | 'screen';

interface PanelModalProps {
  activePanel: NavDestination | null;
  onClose: () => void;
  myAiSection: MyAiSection;
  onSelectMyAiSection: (section: MyAiSection) => void;
  settings: AssistantSettings;
  onUpdateSettings: (next: Partial<AssistantSettings>) => void;
  historyEntries: ConversationEntry[];
  onClearHistory: () => void;
  micPermission: 'granted' | 'denied' | 'prompt';
  cloudUser: CloudUser | null;
  driveToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onDriveTokenInvalid: () => void;
  pinnedFiles: DriveFilePin[];
  onPinFile: (file: DriveFileItem) => Promise<void>;
  onUnpinFile: (fileId: string) => Promise<void>;
  driveSearchQuery?: string;
  gmailSearchQuery?: string;
  onSpeakText?: (text: string) => void;
  memories: SmartMemoryItem[];
  selectedMemoryId: string | null;
  onSelectMemory: (id: string | null) => void;
  onAddMemory: (input: {
    content: string;
    category: MemoryCategory;
    reminderAt?: string;
    reminderDueAtMs?: number;
    memoryKind?: 'note' | 'conversation';
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateMemory: (
    id: string,
    updates: {
      content: string;
      category: MemoryCategory;
      reminderAt?: string;
      reminderDueAtMs?: number | null;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteMemory: (id: string) => Promise<void>;
  onClearAllMemories: () => Promise<void>;
  onSaveConversationToMemory: (
    entry: ConversationEntry,
    category: MemoryCategory
  ) => Promise<{ ok: boolean; error?: string }>;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestReminderNotifications: () => Promise<
    NotificationPermission | 'unsupported'
  >;
  onRequestNotificationPermission: () => Promise<
    NotificationPermission | 'unsupported'
  >;
  batteryState: BatteryLiveState;
  selectedBatteryApps: string[];
  onChangeSelectedBatteryApps: (packages: string[]) => void;
  musicFavorites: MusicTrack[];
  musicPlaylists: MusicPlaylist[];
  musicSearchQuery?: string;
  onToggleMusicFavorite: (track: MusicTrack) => Promise<void> | void;
  onCreateMusicPlaylist: (name: string) => Promise<MusicPlaylist | null>;
  onDeleteMusicPlaylist: (playlistId: string) => Promise<void> | void;
  onAddTrackToPlaylist: (playlistId: string, track: MusicTrack) => Promise<void> | void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void> | void;
}

export const PanelModal: React.FC<PanelModalProps> = ({
  activePanel,
  onClose,
  myAiSection,
  onSelectMyAiSection,
  settings,
  onUpdateSettings,
  historyEntries,
  onClearHistory,
  micPermission,
  cloudUser,
  driveToken,
  isSigningIn,
  authError,
  onSignIn,
  onSignOut,
  onDriveTokenInvalid,
  pinnedFiles,
  onPinFile,
  onUnpinFile,
  driveSearchQuery,
  gmailSearchQuery,
  onSpeakText,
  memories,
  selectedMemoryId,
  onSelectMemory,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onClearAllMemories,
  onSaveConversationToMemory,
  notificationPermission,
  onRequestReminderNotifications,
  onRequestNotificationPermission,
  batteryState,
  selectedBatteryApps,
  onChangeSelectedBatteryApps,
  musicFavorites,
  musicPlaylists,
  musicSearchQuery,
  onToggleMusicFavorite,
  onCreateMusicPlaylist,
  onDeleteMusicPlaylist,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
}) => {
  const [confirmSaveEntryId, setConfirmSaveEntryId] = React.useState<string | null>(
    null
  );
  const [saveEntryCategory, setSaveEntryCategory] =
    React.useState<MemoryCategory>('notes');
  const [savingEntryId, setSavingEntryId] = React.useState<string | null>(null);
  const [historySaveError, setHistorySaveError] = React.useState<string | null>(
    null
  );
  const [expandedDeviceSection, setExpandedDeviceSection] = React.useState<
    'battery' | 'phone' | 'accessibility' | null
  >(
    myAiSection === 'battery' ||
      myAiSection === 'phone' ||
      myAiSection === 'accessibility'
      ? myAiSection
      : null
  );
  const batteryRowRef = React.useRef<HTMLDivElement | null>(null);
  const phoneRowRef = React.useRef<HTMLDivElement | null>(null);
  const accessRowRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (activePanel !== 'settings') return;
    if (
      myAiSection === 'battery' ||
      myAiSection === 'phone' ||
      myAiSection === 'accessibility'
    ) {
      setExpandedDeviceSection(myAiSection);
      const targetRef =
        myAiSection === 'battery'
          ? batteryRowRef
          : myAiSection === 'phone'
            ? phoneRowRef
            : accessRowRef;
      window.setTimeout(() => {
        targetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    }
  }, [activePanel, myAiSection]);

  const panelTitles: Record<NavDestination, string> = {
    'my-ai': 'My AI',
    history: 'History',
    settings: 'Settings',
    features: 'Features',
  };

  return (
    <AnimatePresence>
      {activePanel && (
        <motion.div
          key="panel-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-40 flex items-end justify-center bg-[#010514]/70 px-3 pb-24 backdrop-blur-sm sm:items-center sm:pb-6"
          onClick={onClose}
        >
          <motion.section
            key={activePanel}
            role="dialog"
            aria-modal="true"
            aria-label={panelTitles[activePanel]}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="neon-box-glow relative flex max-h-[min(74dvh,calc(100dvh-7.5rem))] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-cyan-300/60 bg-gradient-to-b from-[#071f5c]/95 via-[#041442]/96 to-[#020b28]/98 text-white shadow-[0_20px_60px_rgba(0,10,40,0.9)]"
          >
            {/* Top Header */}
            <div className="flex items-center justify-between border-b border-cyan-400/25 px-5 py-4">
              <h2 className="font-display text-lg font-bold tracking-wide text-white">
                {panelTitles[activePanel]}
              </h2>

              <div className="flex items-center gap-2">
                {activePanel === 'history' && historyEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearHistory}
                    aria-label="Clear voice history"
                    className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25 focus-visible:outline-2 focus-visible:outline-cyan-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close panel"
                  className="flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-100 transition-colors hover:bg-cyan-500/25 focus-visible:outline-2 focus-visible:outline-cyan-300"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Body Content */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {activePanel === 'my-ai' && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-cyan-400/30 bg-[#072366]/65 p-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cyan-300/50 bg-cyan-500/20 text-cyan-200">
                        <BrainCircuit className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-base font-semibold text-white">
                          Bhavesh AI Voice Engine
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-sky-100/80">
                          Continuous bilingual Hindi and English voice assistant supporting live speech-to-text, natural AI voice replies, and instant voice app launching.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-cyan-400/15 rounded-2xl border border-cyan-400/25 bg-[#041645]/70">
                    <div className="flex items-center justify-between px-4 py-3">
                      <div className="flex items-center gap-2.5 text-sm text-sky-100">
                        <Mic className="h-4 w-4 text-cyan-300" />
                        <span>Microphone Permission</span>
                      </div>
                      <span className="text-xs font-medium text-cyan-300 capitalize">
                        {micPermission === 'granted'
                          ? 'Allowed'
                          : micPermission === 'denied'
                            ? 'Blocked'
                            : 'Ask on Tap'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3">
                      <div className="flex items-center gap-2.5 text-sm text-sky-100">
                        <Globe className="h-4 w-4 text-cyan-300" />
                        <span>Speech Locale</span>
                      </div>
                      <span className="text-xs font-medium text-sky-200">
                        {settings.voiceLanguage}
                      </span>
                    </div>
                  </div>

                  <PWAInstallButton variant="card" />
                </div>
              )}

              {activePanel === 'history' && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-cyan-400/25 bg-[#020b28]/65 px-3 py-2 text-[11px] leading-relaxed text-sky-100/80">
                    Bhavesh AI only remembers conversations you explicitly choose to save. Tap <strong>Save to Memory</strong> on any entry below.
                  </div>

                  {historySaveError && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
                      <span>{historySaveError}</span>
                      <button
                        type="button"
                        onClick={() => setHistorySaveError(null)}
                        className="cursor-pointer text-amber-200/80 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {historyEntries.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/40 bg-cyan-500/15 text-cyan-200">
                        <Clock className="h-7 w-7" />
                      </div>
                      <h3 className="font-display mt-4 text-base font-semibold text-white">
                        No Voice History Yet
                      </h3>
                      <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-sky-100/75">
                        Tap the microphone and speak in Hindi or English. Your voice commands and AI replies will appear here.
                      </p>
                    </div>
                  ) : (
                    <ul className="divide-y divide-cyan-400/15">
                      {historyEntries.map((entry) => {
                        const isConfirming = confirmSaveEntryId === entry.id;
                        return (
                          <li key={entry.id} className="space-y-2 py-3.5">
                            <div className="flex items-baseline justify-between gap-2 text-xs text-sky-200/75">
                              <span>
                                {entry.language === 'hi' ? 'Hindi' : 'English'}
                                {entry.actionLabel ? ` · ${entry.actionLabel}` : ''}
                              </span>
                              <span className="shrink-0 tabular-nums">
                                {entry.timestamp}
                              </span>
                            </div>
                            <p className="text-sm font-medium text-cyan-200">
                              {entry.userText}
                            </p>
                            <p className="text-xs leading-relaxed text-white/90">
                              {entry.replyText}
                            </p>

                            <div className="pt-1">
                              {entry.savedToMemory ? (
                                <span className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                                  <BookmarkCheck className="h-3.5 w-3.5" />
                                  Saved in Memory
                                </span>
                              ) : isConfirming ? (
                                <div className="space-y-2 rounded-xl border border-cyan-300/45 bg-[#020e30]/90 p-2.5">
                                  <p className="text-[11px] font-medium text-cyan-100">
                                    Save this conversation to Smart Memory?
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <select
                                      value={saveEntryCategory}
                                      onChange={(e) =>
                                        setSaveEntryCategory(
                                          e.target.value as MemoryCategory
                                        )
                                      }
                                      aria-label="Category for saved conversation"
                                      className="rounded-lg border border-cyan-400/35 bg-[#041645] px-2 py-1 text-[11px] text-white"
                                    >
                                      {Object.entries(MEMORY_CATEGORY_LABELS).map(
                                        ([id, label]) => (
                                          <option key={id} value={id}>
                                            {label}
                                          </option>
                                        )
                                      )}
                                    </select>
                                    <div className="ml-auto flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setConfirmSaveEntryId(null)}
                                        className="cursor-pointer rounded-lg border border-cyan-400/25 px-2.5 py-1 text-[11px] text-sky-200 hover:text-white"
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="button"
                                        disabled={savingEntryId === entry.id}
                                        onClick={() => {
                                          setSavingEntryId(entry.id);
                                          setHistorySaveError(null);
                                          void onSaveConversationToMemory(
                                            entry,
                                            saveEntryCategory
                                          ).then((res) => {
                                            setSavingEntryId(null);
                                            if (res.ok) {
                                              setConfirmSaveEntryId(null);
                                            } else {
                                              setHistorySaveError(
                                                res.error ||
                                                  'Could not save conversation.'
                                              );
                                            }
                                          });
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/60 bg-cyan-500/30 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/45 disabled:opacity-50"
                                      >
                                        <Check className="h-3 w-3" />
                                        <span>Confirm Save</span>
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmSaveEntryId(entry.id);
                                    setSaveEntryCategory('notes');
                                    setHistorySaveError(null);
                                  }}
                                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/25"
                                >
                                  <BookmarkPlus className="h-3.5 w-3.5 text-cyan-300" />
                                  <span>Save to Memory</span>
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}

              {activePanel === 'settings' && (
                <div className="space-y-4">
                  {/* Primary Workspace Controls on One Visible Line */}
                  <div className="grid w-full grid-cols-5 gap-1.5">
                    {(
                      [
                        { id: 'memory', label: 'Memory', fullLabel: 'Smart Memory', icon: Brain },
                        { id: 'gmail', label: 'Gmail', fullLabel: 'Gmail', icon: Mail },
                        { id: 'drive', label: 'Drive', fullLabel: 'Google Drive', icon: FolderOpen },
                        { id: 'music', label: 'Music', fullLabel: 'Online Music', icon: Music },
                        { id: 'screen', label: 'Screen', fullLabel: 'Screen Share', icon: Cast },
                      ] as const
                    ).map((tab) => {
                      const TabIcon = tab.icon;
                      const active = myAiSection === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          title={tab.fullLabel}
                          aria-label={tab.fullLabel}
                          onClick={() => onSelectMyAiSection(tab.id)}
                          className={`flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center transition-all ${
                            active
                              ? 'border-cyan-300/80 bg-cyan-500/25 text-white shadow-[0_0_14px_rgba(34,211,238,0.22)]'
                              : 'border-cyan-400/25 bg-[#041645]/80 text-sky-100/85 hover:border-cyan-300/50 hover:bg-cyan-500/15 hover:text-white'
                          }`}
                        >
                          <TabIcon className="h-4 w-4 shrink-0 text-cyan-300" />
                          <span className="w-full truncate text-[10px] font-semibold tracking-tight sm:text-[11px]">
                            {tab.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {myAiSection === 'memory' && (
                    <SmartMemoryPanel
                      memories={memories}
                      selectedMemoryId={selectedMemoryId}
                      onSelectMemory={onSelectMemory}
                      onAddMemory={onAddMemory}
                      onUpdateMemory={onUpdateMemory}
                      onDeleteMemory={onDeleteMemory}
                      onClearAllMemories={onClearAllMemories}
                      isCloudSynced={Boolean(cloudUser)}
                      reminderNotificationsEnabled={settings.reminderNotificationsEnabled}
                      notificationPermission={notificationPermission}
                      onRequestReminderNotifications={onRequestReminderNotifications}
                    />
                  )}

                  {myAiSection === 'gmail' && (
                    <GmailWorkspace
                      cloudUser={cloudUser}
                      workspaceToken={driveToken}
                      isSigningIn={isSigningIn}
                      authError={authError}
                      onSignIn={onSignIn}
                      onSignOut={onSignOut}
                      onTokenInvalid={onDriveTokenInvalid}
                      initialSearchQuery={gmailSearchQuery}
                      onSpeakText={onSpeakText}
                    />
                  )}

                  {myAiSection === 'drive' && (
                    <GoogleDriveWorkspace
                      cloudUser={cloudUser}
                      driveToken={driveToken}
                      isSigningIn={isSigningIn}
                      authError={authError}
                      onSignIn={onSignIn}
                      onSignOut={onSignOut}
                      onDriveTokenInvalid={onDriveTokenInvalid}
                      pinnedFiles={pinnedFiles}
                      onPinFile={onPinFile}
                      onUnpinFile={onUnpinFile}
                      historyEntries={historyEntries}
                      initialSearchQuery={driveSearchQuery}
                      onSpeakText={onSpeakText}
                    />
                  )}

                  {myAiSection === 'music' && (
                    <MusicWorkspace
                      settings={settings}
                      onUpdateSettings={onUpdateSettings}
                      favorites={musicFavorites}
                      playlists={musicPlaylists}
                      onToggleFavorite={onToggleMusicFavorite}
                      onCreatePlaylist={onCreateMusicPlaylist}
                      onDeletePlaylist={onDeleteMusicPlaylist}
                      onAddTrackToPlaylist={onAddTrackToPlaylist}
                      onRemoveTrackFromPlaylist={onRemoveTrackFromPlaylist}
                      initialSearchQuery={musicSearchQuery}
                    />
                  )}

                  {myAiSection === 'screen' && (
                    <ScreenSharePanel
                      settings={settings}
                      onUpdateSettings={onUpdateSettings}
                      onSpeakText={onSpeakText}
                      onOpenAccessibilityPanel={() => {
                        setExpandedDeviceSection('accessibility');
                        window.setTimeout(() => {
                          accessRowRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'nearest',
                          });
                        }, 120);
                      }}
                    />
                  )}

                  {/* Neon Glow Intensity */}
                  <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Sliders className="h-4 w-4 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Blue Neon Intensity
                          </p>
                          <p className="text-xs text-sky-200/75">
                            Adjust backdrop and ring luminescence
                          </p>
                        </div>
                      </div>

                      <div className="flex rounded-xl border border-cyan-400/30 bg-[#020b28] p-1">
                        {(['standard', 'high'] as const).map((level) => (
                          <button
                            key={level}
                            type="button"
                            onClick={() => onUpdateSettings({ glowIntensity: level })}
                            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                              settings.glowIntensity === level
                                ? 'bg-cyan-500/30 text-cyan-100'
                                : 'text-sky-200/70 hover:text-white'
                            }`}
                          >
                            {level}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Ambient City Animations */}
                  <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          Ambient City Motion
                        </p>
                        <p className="text-xs text-sky-200/75">
                          Water reflections, stars, and ring pulse
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.ambientMotion}
                        onClick={() =>
                          onUpdateSettings({ ambientMotion: !settings.ambientMotion })
                        }
                        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
                          settings.ambientMotion
                            ? 'border-cyan-300 bg-cyan-500/55'
                            : 'border-sky-700 bg-slate-900'
                        }`}
                      >
                        <span
                          className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            settings.ambientMotion ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Voice Language Selector */}
                  <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <label
                      htmlFor="voice-lang-select"
                      className="flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <Volume2 className="h-4 w-4 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Voice Recognition Locale
                          </p>
                          <p className="text-xs text-sky-200/75">
                            Supports both Hindi & English commands
                          </p>
                        </div>
                      </div>
                      <select
                        id="voice-lang-select"
                        value={settings.voiceLanguage}
                        onChange={(e) =>
                          onUpdateSettings({
                            voiceLanguage: e.target.value as AssistantSettings['voiceLanguage'],
                          })
                        }
                        className="rounded-xl border border-cyan-400/40 bg-[#020b28] px-3 py-2 text-xs font-medium text-white focus:outline-2 focus:outline-cyan-400"
                      >
                        <option value="English (India)">English (India)</option>
                        <option value="Hindi">Hindi</option>
                        <option value="English (US)">English (US)</option>
                      </select>
                    </label>
                  </div>

                  {/* AI Voice Selection */}
                  <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <label
                      htmlFor="ai-voice-select"
                      className="flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5">
                        <AudioLines className="h-4 w-4 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            AI Assistant Voice
                          </p>
                          <p className="text-xs text-sky-200/75">
                            India (Hindi &amp; English) &amp; Global voices
                          </p>
                        </div>
                      </div>
                      <select
                        id="ai-voice-select"
                        value={settings.voiceName}
                        onChange={(e) =>
                          onUpdateSettings({
                            voiceName: e.target.value as VoiceName,
                          })
                        }
                        className="max-w-[54%] rounded-xl border border-cyan-400/40 bg-[#020b28] px-3 py-2 text-xs font-medium text-white focus:outline-2 focus:outline-cyan-400"
                      >
                        <optgroup label="India (Hindi & English)">
                          {LIVE_VOICE_CHOICES.filter((v) => v.region === 'india').map(
                            (v) => (
                              <option key={v.id} value={v.id}>
                                {v.label}
                              </option>
                            )
                          )}
                        </optgroup>
                        <optgroup label="Global Voices">
                          {LIVE_VOICE_CHOICES.filter((v) => v.region === 'global').map(
                            (v) => (
                              <option key={v.id} value={v.id}>
                                {v.label}
                              </option>
                            )
                          )}
                        </optgroup>
                      </select>
                    </label>
                  </div>

                  {/* AI Speaking Speed */}
                  <div className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        <AudioLines className="h-4 w-4 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            AI Speaking Speed
                          </p>
                          <p className="text-xs text-sky-200/75">
                            Natural voice pace for AI replies
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1 rounded-xl border border-cyan-400/30 bg-[#020b28] p-1">
                        {(
                          [
                            { id: 'slow', label: 'Slow' },
                            { id: 'normal', label: 'Normal' },
                            { id: 'fast', label: 'Fast' },
                            { id: 'very_fast', label: 'Very Fast' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({ speakingSpeed: opt.id })
                            }
                            className={`cursor-pointer rounded-lg px-2 py-2 text-[11px] font-semibold whitespace-nowrap transition-colors sm:text-xs ${
                              settings.speakingSpeed === opt.id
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

                  {/* Smart Battery Assistant (Vertical Line Row in Settings) */}
                  <div
                    ref={batteryRowRef}
                    className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4"
                  >
                    <button
                      type="button"
                      aria-expanded={expandedDeviceSection === 'battery'}
                      onClick={() =>
                        setExpandedDeviceSection((prev) =>
                          prev === 'battery' ? null : 'battery'
                        )
                      }
                      className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <BatteryCharging className="h-4 w-4 shrink-0 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Smart Battery Assistant
                          </p>
                          <p className="text-xs text-sky-200/75">
                            {batteryState.levelPercent !== null
                              ? `${batteryState.levelPercent}% · ${batteryState.charging ? 'Charging' : 'On battery'} & app optimization`
                              : 'Battery status, charging & app optimization'}
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-cyan-300 transition-transform ${
                          expandedDeviceSection === 'battery' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {expandedDeviceSection === 'battery' && (
                      <div className="mt-3 border-t border-cyan-400/15 pt-3">
                        <BatteryAssistantPanel
                          batteryState={batteryState}
                          settings={settings}
                          onUpdateSettings={onUpdateSettings}
                          selectedAppPackages={selectedBatteryApps}
                          onChangeSelectedAppPackages={onChangeSelectedBatteryApps}
                        />
                      </div>
                    )}
                  </div>

                  {/* Android Phone Control (Vertical Line Row in Settings) */}
                  <div
                    ref={phoneRowRef}
                    className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4"
                  >
                    <button
                      type="button"
                      aria-expanded={expandedDeviceSection === 'phone'}
                      onClick={() =>
                        setExpandedDeviceSection((prev) =>
                          prev === 'phone' ? null : 'phone'
                        )
                      }
                      className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <Smartphone className="h-4 w-4 shrink-0 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Android Phone Control
                          </p>
                          <p className="text-xs text-sky-200/75">
                            Calls, SMS, flashlight, intents &amp; privacy
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-cyan-300 transition-transform ${
                          expandedDeviceSection === 'phone' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {expandedDeviceSection === 'phone' && (
                      <div className="mt-3 border-t border-cyan-400/15 pt-3">
                        <PhoneControlPanel
                          settings={settings}
                          onUpdateSettings={onUpdateSettings}
                          micPermission={micPermission}
                          notificationPermission={notificationPermission}
                          onOpenSection={(section) => onSelectMyAiSection(section)}
                          onSpeakText={onSpeakText}
                        />
                      </div>
                    )}
                  </div>

                  {/* Accessibility Control (Vertical Line Row in Settings) */}
                  <div
                    ref={accessRowRef}
                    className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4"
                  >
                    <button
                      type="button"
                      aria-expanded={expandedDeviceSection === 'accessibility'}
                      onClick={() =>
                        setExpandedDeviceSection((prev) =>
                          prev === 'accessibility' ? null : 'accessibility'
                        )
                      }
                      className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        <Accessibility className="h-4 w-4 shrink-0 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Accessibility Control
                          </p>
                          <p className="text-xs text-sky-200/75">
                            Read screen aloud, voice scroll &amp; Android setup
                          </p>
                        </div>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-cyan-300 transition-transform ${
                          expandedDeviceSection === 'accessibility' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {expandedDeviceSection === 'accessibility' && (
                      <div className="mt-3 border-t border-cyan-400/15 pt-3">
                        <AccessibilityControlPanel
                          settings={settings}
                          onUpdateSettings={onUpdateSettings}
                          onSpeakText={onSpeakText}
                        />
                      </div>
                    )}
                  </div>

                  {/* Low Battery Alert Settings */}
                  <div className="space-y-3 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Bell className="h-4 w-4 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Low Battery Alerts
                          </p>
                          <p className="text-xs text-sky-200/75">
                            Notify locally when discharging below {settings.lowBatteryThreshold}%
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

                    <div className="flex items-center justify-between gap-3 border-t border-cyan-400/15 pt-3">
                      <div>
                        <p className="text-sm font-medium text-white">
                          Automatic Voice Battery Alerts
                        </p>
                        <p className="text-xs text-sky-200/75">
                          Speak at 20%, 15% &amp; 10% without mic press
                          {notificationPermission === 'granted'
                            ? ' · Background alerts allowed'
                            : notificationPermission === 'denied'
                              ? ' · Notification permission blocked'
                              : notificationPermission === 'default'
                                ? ' · Tap to allow background alerts'
                                : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label="Automatic Voice Battery Alerts"
                        aria-checked={settings.batteryVoiceAlertsEnabled}
                        onClick={() => {
                          const next = !settings.batteryVoiceAlertsEnabled;
                          onUpdateSettings({ batteryVoiceAlertsEnabled: next });
                          if (next && notificationPermission === 'default') {
                            void onRequestNotificationPermission();
                          }
                        }}
                        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
                          settings.batteryVoiceAlertsEnabled
                            ? 'border-cyan-300 bg-cyan-500/55'
                            : 'border-sky-700 bg-slate-900'
                        }`}
                      >
                        <span
                          className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            settings.batteryVoiceAlertsEnabled
                              ? 'translate-x-6'
                              : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Smart Reminder Notifications */}
                  <div className="space-y-2.5 rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <BellRing className="h-4 w-4 text-cyan-300" />
                        <div>
                          <p className="text-sm font-medium text-white">
                            Smart Reminder Notifications
                          </p>
                          <p className="text-xs text-sky-200/75">
                            {notificationPermission === 'unsupported'
                              ? 'In-app alerts active (browser notifications unavailable)'
                              : notificationPermission === 'denied'
                                ? 'Blocked in browser settings (in-app alerts still work)'
                                : notificationPermission === 'granted'
                                  ? 'Date & time reminder alerts enabled with permission'
                                  : 'Tap switch to grant permission for scheduled reminders'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={
                          settings.reminderNotificationsEnabled &&
                          notificationPermission === 'granted'
                        }
                        onClick={() => {
                          if (
                            settings.reminderNotificationsEnabled &&
                            notificationPermission === 'granted'
                          ) {
                            onUpdateSettings({
                              reminderNotificationsEnabled: false,
                            });
                          } else {
                            void onRequestReminderNotifications();
                          }
                        }}
                        className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full border transition-colors ${
                          settings.reminderNotificationsEnabled &&
                          notificationPermission === 'granted'
                            ? 'border-cyan-300 bg-cyan-500/55'
                            : 'border-sky-700 bg-slate-900'
                        }`}
                      >
                        <span
                          className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                            settings.reminderNotificationsEnabled &&
                            notificationPermission === 'granted'
                              ? 'translate-x-6'
                              : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <PWAInstallButton variant="card" />
                </div>
              )}

              {activePanel === 'features' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    {
                      icon: AudioLines,
                      title: 'Real-Time Live Voice',
                      desc: 'Natural two-way Hindi & English audio calls with voice choice and speed controls.',
                    },
                    {
                      icon: BatteryCharging,
                      title: 'Smart Battery Assistant',
                      desc: 'Monitors charging, low battery alerts, and safe Android app battery optimization.',
                    },
                    {
                      icon: Brain,
                      title: 'Smart Memory',
                      desc: 'Say "Remember this", "Forget this", "Show my memory", or "Delete all memories" anytime.',
                    },
                    {
                      icon: Mail,
                      title: 'Gmail Workspace',
                      desc: 'Read inbox emails, listen aloud, reply, and send messages with confirmation.',
                    },
                    {
                      icon: FolderOpen,
                      title: 'Google Drive Access',
                      desc: 'Browse files, preview Docs, save voice notes, and say "Open Google Drive".',
                    },
                    {
                      icon: Mic,
                      title: 'Hindi & English Voice',
                      desc: 'Understands spoken Hindi, Hinglish, and English commands accurately.',
                    },
                    {
                      icon: Zap,
                      title: 'Voice App Launcher',
                      desc: 'Say "Open WhatsApp", "YouTube chalao", or "Instagram kholo" to launch apps.',
                    },
                    {
                      icon: Sparkles,
                      title: 'Speech-to-Text Log',
                      desc: 'Live speech transcription and automatic saved voice command history.',
                    },
                    {
                      icon: Music,
                      title: 'Online Music Streaming',
                      desc: 'Hindi, Gujarati, Punjabi & English music search, playlists, favorites, and 5-band EQ.',
                    },
                    {
                      icon: Smartphone,
                      title: 'Android Phone Control',
                      desc: 'Launch apps, place calls, send/read SMS with permission, toggle flashlight, and open phone settings.',
                    },
                    {
                      icon: Accessibility,
                      title: 'Accessibility Control',
                      desc: 'Read screen aloud in Hindi/English, scroll by voice, identify buttons, and navigate apps safely.',
                    },
                    {
                      icon: Cast,
                      title: 'AI Screen Sharing',
                      desc: 'Live MediaProjection screen sharing with instant Stop, Privacy Shield, and voice Q&A.',
                    },
                    {
                      icon: Cloud,
                      title: 'Firebase Cloud Sync',
                      desc: 'Syncs your memories, settings, playlists, favorites, and history securely across sessions.',
                    },
                  ].map((feat) => {
                    const FeatIcon = feat.icon;
                    return (
                      <div
                        key={feat.title}
                        className="rounded-2xl border border-cyan-400/25 bg-[#051a4e]/75 p-4"
                      >
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-300/40 bg-cyan-500/20 text-cyan-200">
                          <FeatIcon className="h-4 w-4" />
                        </div>
                        <h3 className="font-display mt-3 text-sm font-semibold text-white">
                          {feat.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-sky-100/75">
                          {feat.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
