import React, { useState } from 'react';
import {
  Bell,
  Brain,
  CalendarClock,
  Check,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  MEMORY_CATEGORY_LABELS,
  containsSensitiveCredential,
  parseReminderSchedule,
} from '../services/memoryService';
import type { MemoryCategory, SmartMemoryItem } from '../types/assistant';

interface SmartMemoryPanelProps {
  memories: SmartMemoryItem[];
  selectedMemoryId: string | null;
  onSelectMemory: (id: string | null) => void;
  onAddMemory: (input: {
    content: string;
    category: MemoryCategory;
    reminderAt?: string;
    reminderDueAtMs?: number;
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
  isCloudSynced: boolean;
  reminderNotificationsEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestReminderNotifications: () => Promise<
    NotificationPermission | 'unsupported'
  >;
}

export const SmartMemoryPanel: React.FC<SmartMemoryPanelProps> = ({
  memories,
  onAddMemory,
  onClearAllMemories,
  isCloudSynced,
  reminderNotificationsEnabled,
  notificationPermission,
  onRequestReminderNotifications,
}) => {
  const [isAdding, setIsAdding] = useState<boolean>(false);
  const [newContent, setNewContent] = useState<string>('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('notes');
  const [newReminderDateTime, setNewReminderDateTime] = useState<string>('');
  const [newReminderAt, setNewReminderAt] = useState<string>('');
  const [pendingConfirmCreate, setPendingConfirmCreate] =
    useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const [confirmDeleteAll, setConfirmDeleteAll] = useState<boolean>(false);

  const resolveScheduleInputs = (
    dateTimeLocalValue: string,
    textValue: string,
    contentFallback: string
  ): { reminderAt?: string; reminderDueAtMs?: number } => {
    if (dateTimeLocalValue.trim()) {
      return parseReminderSchedule(dateTimeLocalValue.trim());
    }
    if (textValue.trim()) {
      return parseReminderSchedule(textValue.trim());
    }
    if (contentFallback.trim()) {
      const parsed = parseReminderSchedule(contentFallback.trim());
      if (parsed.reminderDueAtMs) return parsed;
    }
    return {};
  };

  const handleReviewCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newContent.trim();
    if (!clean) return;
    const secretCheck = containsSensitiveCredential(clean);
    if (secretCheck.blocked) {
      setFormError(
        secretCheck.reason ||
          'Passwords, API keys, and sensitive credentials cannot be stored.'
      );
      return;
    }
    setFormError(null);
    setPendingConfirmCreate(true);
  };

  const handleConfirmedCreate = async () => {
    const clean = newContent.trim();
    if (!clean) return;
    const schedule = resolveScheduleInputs(
      newReminderDateTime,
      newReminderAt,
      clean
    );

    setIsSaving(true);
    setFormError(null);
    const result = await onAddMemory({
      content: clean,
      category: newCategory,
      reminderAt: schedule.reminderAt,
      reminderDueAtMs: schedule.reminderDueAtMs,
    });
    setIsSaving(false);

    if (!result.ok) {
      setFormError(result.error || 'Could not save memory.');
      setPendingConfirmCreate(false);
      return;
    }

    setNewContent('');
    setNewReminderDateTime('');
    setNewReminderAt('');
    setNewCategory('notes');
    setPendingConfirmCreate(false);
    setIsAdding(false);
  };

  const showNotifPromptBanner =
    notificationPermission !== 'unsupported' &&
    (!reminderNotificationsEnabled || notificationPermission !== 'granted');

  return (
    <div className="space-y-3.5">
      {/* Header & Privacy Assurance */}
      <div className="rounded-2xl border border-cyan-400/30 bg-[#051b52]/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-300/45 bg-cyan-500/20 text-cyan-200">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-sm font-semibold text-white">
                Smart Memory ({memories.length})
              </h3>
              <p className="text-[11px] text-sky-200/75">
                {isCloudSynced
                  ? 'Saved locally & synced across sessions'
                  : 'Saved privately in local database'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setIsAdding((v) => !v);
                setPendingConfirmCreate(false);
                setFormError(null);
              }}
              className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-cyan-300/50 bg-cyan-500/20 px-2.5 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/35"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>

            {memories.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmDeleteAll(true)}
                aria-label="Delete all memories"
                className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete All</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-cyan-400/20 bg-[#020b28]/65 px-3 py-2 text-[11px] leading-relaxed text-sky-100/80">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span>
            Saves only when you confirm via voice (<strong>“Remember this”</strong> / <strong>“याद रखो”</strong>), manual Add, or <strong>Save to Memory</strong> in History. Passwords and keys are always blocked.
          </span>
        </div>

        {showNotifPromptBanner && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-300/30 bg-sky-500/10 px-3 py-2">
            <div className="flex items-center gap-2 text-[11px] text-sky-100">
              <Bell className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
              <span>
                {notificationPermission === 'denied'
                  ? 'Browser notifications are blocked; in-app reminder alerts remain active.'
                  : 'Enable reminder notifications for scheduled date & time alerts.'}
              </span>
            </div>
            {notificationPermission !== 'denied' && (
              <button
                type="button"
                onClick={() => void onRequestReminderNotifications()}
                className="cursor-pointer rounded-lg border border-cyan-300/60 bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500/40"
              >
                Allow Alerts
              </button>
            )}
          </div>
        )}
      </div>

      {/* Explicit Delete All Confirmation Banner */}
      {confirmDeleteAll && (
        <div className="rounded-xl border border-rose-400/60 bg-rose-500/15 p-3.5">
          <p className="text-xs font-semibold text-rose-100">
            Delete all {memories.length} saved memories permanently? This cannot be undone.
          </p>
          <div className="mt-2.5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDeleteAll(false)}
              className="cursor-pointer rounded-lg border border-cyan-400/30 bg-[#020b28]/70 px-3 py-1.5 text-xs text-sky-100 hover:bg-[#051a4e]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                void onClearAllMemories().then(() => setConfirmDeleteAll(false));
              }}
              className="cursor-pointer rounded-lg border border-rose-300/70 bg-rose-500/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500/55"
            >
              Confirm Delete All
            </button>
          </div>
        </div>
      )}

      {formError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
          <span>{formError}</span>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="cursor-pointer text-amber-200/80 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Manual Add Memory Form with Confirmation */}
      {isAdding && (
        <form
          onSubmit={handleReviewCreate}
          className="space-y-2.5 rounded-2xl border border-cyan-300/45 bg-[#020e30]/90 p-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-cyan-200">
              Save New Memory
            </span>
            <button
              type="button"
              onClick={() => {
                setIsAdding(false);
                setPendingConfirmCreate(false);
              }}
              className="cursor-pointer text-sky-200/70 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <textarea
            required
            rows={2}
            value={newContent}
            onChange={(e) => {
              setNewContent(e.target.value);
              setPendingConfirmCreate(false);
            }}
            placeholder="e.g. Project review meeting or Call Mom at 6 PM"
            className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-2 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-memory-category"
                className="mb-1 block text-[10px] font-semibold text-sky-200/80"
              >
                Category
              </label>
              <select
                id="new-memory-category"
                value={newCategory}
                onChange={(e) => {
                  setNewCategory(e.target.value as MemoryCategory);
                  setPendingConfirmCreate(false);
                }}
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white focus:outline-2 focus:outline-cyan-400"
              >
                {Object.entries(MEMORY_CATEGORY_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-memory-datetime"
                className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-sky-200/80"
              >
                <CalendarClock className="h-3 w-3 text-cyan-300" />
                <span>Reminder Date & Time (optional)</span>
              </label>
              <input
                id="new-memory-datetime"
                type="datetime-local"
                value={newReminderDateTime}
                onChange={(e) => {
                  setNewReminderDateTime(e.target.value);
                  if (e.target.value) {
                    setNewReminderAt('');
                    if (newCategory === 'notes') {
                      setNewCategory('reminders');
                    }
                  }
                  setPendingConfirmCreate(false);
                }}
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:outline-2 focus:outline-cyan-400"
              />
            </div>
          </div>

          {!newReminderDateTime && (
            <input
              type="text"
              value={newReminderAt}
              onChange={(e) => {
                setNewReminderAt(e.target.value);
                setPendingConfirmCreate(false);
              }}
              placeholder="Or type schedule (e.g. Tomorrow 5 PM, in 15 minutes)"
              className="w-full rounded-lg border border-cyan-400/25 bg-[#041645]/75 px-2.5 py-1.5 text-xs text-white placeholder-sky-200/45 focus:outline-2 focus:outline-cyan-400"
            />
          )}

          {pendingConfirmCreate ? (
            <div className="rounded-xl border border-cyan-300/55 bg-cyan-500/15 p-2.5">
              <p className="text-[11px] font-medium text-cyan-100">
                Save to <strong>{MEMORY_CATEGORY_LABELS[newCategory]}</strong>?
              </p>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingConfirmCreate(false)}
                  className="cursor-pointer rounded-lg border border-cyan-400/25 px-2.5 py-1 text-xs text-sky-200 hover:text-white"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleConfirmedCreate()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/70 bg-cyan-500/35 px-3 py-1 text-xs font-semibold text-white hover:bg-cyan-500/50 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isSaving ? 'Saving...' : 'Confirm Save'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="cursor-pointer rounded-lg border border-cyan-400/25 px-3 py-1.5 text-xs text-sky-200 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="cursor-pointer rounded-lg border border-cyan-300/60 bg-cyan-500/30 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500/45 disabled:opacity-50"
              >
                Save Memory
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
