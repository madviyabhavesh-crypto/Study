import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bookmark,
  BookmarkCheck,
  Check,
  Cloud,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderOpen,
  History,
  LogOut,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  DriveAuthError,
  createDriveTextFile,
  listDriveActivity,
  listDriveFiles,
  readDriveFileContent,
  renameDriveFile,
  trashDriveFile,
} from '../services/googleDriveService';
import type {
  CloudUser,
  ConversationEntry,
  DriveActivityItem,
  DriveFileItem,
  DriveFilePin,
} from '../types/assistant';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleDriveWorkspaceProps {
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
  historyEntries: ConversationEntry[];
  initialSearchQuery?: string;
  onSpeakText?: (text: string) => void;
}

type PendingDriveMutation =
  | {
      type: 'trash';
      file: DriveFileItem;
    }
  | {
      type: 'rename';
      file: DriveFileItem;
      newName: string;
    };

function formatMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Slides';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('text/')) return 'Text';
  if (mimeType.startsWith('image/')) return 'Image';
  return 'File';
}

export const GoogleDriveWorkspace: React.FC<GoogleDriveWorkspaceProps> = ({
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
  historyEntries,
  initialSearchQuery = '',
  onSpeakText,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>(initialSearchQuery);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [activities, setActivities] = useState<DriveActivityItem[]>([]);
  const [showActivity, setShowActivity] = useState<boolean>(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState<boolean>(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<DriveFileItem | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(false);

  const [isCreatingNote, setIsCreatingNote] = useState<boolean>(false);
  const [noteTitle, setNoteTitle] = useState<string>('');
  const [noteContent, setNoteContent] = useState<string>('');
  const [isSavingNote, setIsSavingNote] = useState<boolean>(false);

  const [renameDraftId, setRenameDraftId] = useState<string | null>(null);
  const [renameDraftName, setRenameDraftName] = useState<string>('');
  const [pendingMutation, setPendingMutation] =
    useState<PendingDriveMutation | null>(null);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  useEffect(() => {
    if (initialSearchQuery) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const loadFiles = useCallback(
    async (queryText = '') => {
      if (!driveToken) return;
      setIsLoadingFiles(true);
      setDriveError(null);
      try {
        const items = await listDriveFiles(driveToken, queryText, 15);
        setFiles(items);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          onDriveTokenInvalid();
          setDriveError('Google Drive session expired. Please reconnect Google Drive.');
        } else {
          setDriveError(
            err instanceof Error ? err.message : 'Could not load Google Drive files.'
          );
        }
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [driveToken, onDriveTokenInvalid]
  );

  useEffect(() => {
    if (driveToken) {
      void loadFiles(initialSearchQuery || '');
    } else {
      setFiles([]);
      setSelectedFile(null);
      setPreviewText('');
    }
  }, [driveToken, initialSearchQuery, loadFiles]);

  const handleToggleActivity = async () => {
    if (!driveToken) return;
    const next = !showActivity;
    setShowActivity(next);
    if (next && activities.length === 0) {
      const items = await listDriveActivity(driveToken, 8);
      setActivities(items);
    }
  };

  const handlePreviewFile = async (file: DriveFileItem) => {
    if (!driveToken) return;
    setSelectedFile(file);
    setIsLoadingPreview(true);
    setDriveError(null);
    try {
      const text = await readDriveFileContent(driveToken, file);
      setPreviewText(text);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onDriveTokenInvalid();
        setDriveError('Google Drive session expired. Please reconnect.');
      } else {
        setPreviewText(
          err instanceof Error ? err.message : 'Unable to preview this file.'
        );
      }
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleOpenSaveChat = () => {
    const latest = historyEntries[0];
    setNoteTitle(
      `Bhavesh AI Note ${new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      })}`
    );
    if (latest) {
      const summary = historyEntries
        .slice(0, 5)
        .reverse()
        .map((e) => `[${e.timestamp}]\nYou: ${e.userText}\nBhavesh AI: ${e.replyText}`)
        .join('\n\n');
      setNoteContent(summary);
    } else {
      setNoteContent('');
    }
    setIsCreatingNote(true);
    setDriveNotice(null);
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveToken || !noteTitle.trim() || !noteContent.trim()) return;
    setIsSavingNote(true);
    setDriveError(null);
    try {
      const created = await createDriveTextFile(
        driveToken,
        noteTitle.trim(),
        noteContent.trim()
      );
      setFiles((prev) => [created, ...prev]);
      setIsCreatingNote(false);
      setNoteTitle('');
      setNoteContent('');
      setDriveNotice(`Saved "${created.name}" to Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onDriveTokenInvalid();
        setDriveError('Google Drive session expired. Please reconnect.');
      } else {
        setDriveError(
          err instanceof Error ? err.message : 'Failed to create Google Drive file.'
        );
      }
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleConfirmMutation = async () => {
    if (!driveToken || !pendingMutation) return;
    setIsMutating(true);
    setDriveError(null);
    try {
      if (pendingMutation.type === 'trash') {
        await trashDriveFile(driveToken, pendingMutation.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== pendingMutation.file.id));
        if (selectedFile?.id === pendingMutation.file.id) {
          setSelectedFile(null);
          setPreviewText('');
        }
        setDriveNotice(`Moved "${pendingMutation.file.name}" to Trash.`);
      } else if (pendingMutation.type === 'rename') {
        const updated = await renameDriveFile(
          driveToken,
          pendingMutation.file.id,
          pendingMutation.newName
        );
        setFiles((prev) =>
          prev.map((f) => (f.id === updated.id ? { ...f, ...updated } : f))
        );
        if (selectedFile?.id === updated.id) {
          setSelectedFile((prev) => (prev ? { ...prev, ...updated } : prev));
        }
        setRenameDraftId(null);
        setDriveNotice(`Renamed file to "${updated.name}".`);
      }
      setPendingMutation(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onDriveTokenInvalid();
        setDriveError('Google Drive session expired. Please reconnect.');
      } else {
        setDriveError(
          err instanceof Error ? err.message : 'Drive action failed.'
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  const pinnedIds = new Set(pinnedFiles.map((p) => p.id));

  return (
    <div className="space-y-3.5">
      {/* Firebase Auth & Cloud Sync Status Card */}
      <div className="rounded-2xl border border-cyan-400/30 bg-[#051b52]/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/45 bg-cyan-500/20 text-cyan-200">
              <Cloud className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {cloudUser ? cloudUser.displayName : 'Cloud Sync & Google Drive'}
              </p>
              <p className="truncate text-xs text-sky-200/75">
                {cloudUser
                  ? `${cloudUser.email} · Synced`
                  : 'Sign in with Google to sync history and access Drive'}
              </p>
            </div>
          </div>

          {cloudUser && (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          )}
        </div>

        {!cloudUser && (
          <div className="mt-3.5 flex flex-col items-start gap-2">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
            />
          </div>
        )}

        {cloudUser && !driveToken && (
          <div className="mt-3.5 rounded-xl border border-cyan-400/25 bg-[#031136]/80 p-3">
            <p className="mb-2.5 text-xs text-sky-100/80">
              Connect your Google Drive session to browse, read, and save notes directly from Bhavesh AI.
            </p>
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Connecting...' : 'Connect Google Drive'}
            />
          </div>
        )}

        {authError && (
          <p className="mt-2.5 text-xs text-amber-300">{authError}</p>
        )}
      </div>

      {/* Pinned Files Synced in Firestore */}
      {cloudUser && pinnedFiles.length > 0 && (
        <div className="rounded-2xl border border-cyan-400/25 bg-[#041645]/75 p-3.5">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-cyan-200">
            <BookmarkCheck className="h-3.5 w-3.5" />
            <span>Pinned Drive Files (Synced)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {pinnedFiles.map((pin) => (
              <div
                key={pin.id}
                className="flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-[#072366]/80 px-2.5 py-1 text-xs text-sky-100"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (driveToken) {
                      void handlePreviewFile({
                        id: pin.id,
                        name: pin.name,
                        mimeType: pin.mimeType,
                        webViewLink: pin.webViewLink,
                      });
                    }
                  }}
                  className="max-w-[160px] cursor-pointer truncate text-left hover:text-cyan-200"
                >
                  {pin.name}
                </button>
                <button
                  type="button"
                  aria-label={`Unpin ${pin.name}`}
                  onClick={() => void onUnpinFile(pin.id)}
                  className="cursor-pointer text-sky-300/70 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Google Drive Workspace */}
      {driveToken && (
        <div className="space-y-3 rounded-2xl border border-cyan-400/30 bg-[#041645]/75 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-cyan-300" />
              <h3 className="font-display text-sm font-semibold text-white">
                Google Drive
              </h3>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenSaveChat}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/45 bg-cyan-500/20 px-2.5 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/35"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                <span>New / Save Chat</span>
              </button>
              <button
                type="button"
                onClick={() => void handleToggleActivity()}
                aria-label="Toggle Drive activity"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  showActivity
                    ? 'border-cyan-300 bg-cyan-500/30 text-white'
                    : 'border-cyan-400/30 bg-[#020b28]/60 text-sky-200 hover:text-white'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                <span>Activity</span>
              </button>
            </div>
          </div>

          {/* Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadFiles(searchQuery);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-cyan-300/75" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Drive files..."
                className="w-full rounded-xl border border-cyan-400/35 bg-[#020b28]/85 py-2 pr-3 pl-8 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
            </div>
            <button
              type="submit"
              disabled={isLoadingFiles}
              aria-label="Search or refresh Drive files"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-200 transition-colors hover:bg-cyan-500/30 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
              />
            </button>
          </form>

          {driveNotice && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
              <span>{driveNotice}</span>
              <button
                type="button"
                onClick={() => setDriveNotice(null)}
                className="cursor-pointer text-emerald-200/80 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {driveError && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
              {driveError}
            </div>
          )}

          {/* Create / Save Chat Form */}
          {isCreatingNote && (
            <form
              onSubmit={(e) => void handleCreateNote(e)}
              className="space-y-2.5 rounded-xl border border-cyan-300/45 bg-[#020e30]/90 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-cyan-200">
                  Save Note to Google Drive
                </span>
                <button
                  type="button"
                  onClick={() => setIsCreatingNote(false)}
                  className="cursor-pointer text-sky-200/70 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                type="text"
                required
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="File title"
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
              <textarea
                required
                rows={4}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Write text or save voice transcript..."
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreatingNote(false)}
                  className="cursor-pointer rounded-lg border border-cyan-400/25 px-3 py-1.5 text-xs text-sky-200 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingNote}
                  className="cursor-pointer rounded-lg border border-cyan-300/60 bg-cyan-500/30 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500/45 disabled:opacity-50"
                >
                  {isSavingNote ? 'Saving...' : 'Save to Drive'}
                </button>
              </div>
            </form>
          )}

          {/* Drive Activity View */}
          {showActivity && (
            <div className="rounded-xl border border-cyan-400/25 bg-[#020b28]/75 p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
                <History className="h-3.5 w-3.5" />
                <span>Recent Drive Activity</span>
              </div>
              {activities.length === 0 ? (
                <p className="text-xs text-sky-200/70">No recent Drive activity found.</p>
              ) : (
                <ul className="space-y-1.5">
                  {activities.map((act, idx) => (
                    <li
                      key={`${act.targetTitle}-${idx}`}
                      className="flex items-center justify-between gap-2 text-xs text-sky-100/85"
                    >
                      <span className="truncate">
                        <strong className="text-cyan-200">{act.actionType}:</strong>{' '}
                        {act.targetTitle}
                      </span>
                      <span className="shrink-0 text-[11px] text-sky-200/60">
                        {act.timestamp}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Explicit Confirmation Banner Before Any Rename or Trash Mutation */}
          {pendingMutation && (
            <div className="rounded-xl border border-amber-300/60 bg-amber-500/15 p-3">
              <p className="text-xs font-semibold text-amber-100">
                {pendingMutation.type === 'trash'
                  ? `Confirm moving "${pendingMutation.file.name}" to Google Drive Trash?`
                  : `Confirm renaming "${pendingMutation.file.name}" to "${pendingMutation.newName}"?`}
              </p>
              <div className="mt-2.5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setPendingMutation(null)}
                  className="cursor-pointer rounded-lg border border-cyan-400/30 bg-[#020b28]/70 px-3 py-1 text-xs text-sky-100 hover:bg-[#051a4e]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void handleConfirmMutation()}
                  className="cursor-pointer rounded-lg border border-amber-300/70 bg-amber-500/35 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-500/50 disabled:opacity-50"
                >
                  {isMutating ? 'Working...' : 'Confirm'}
                </button>
              </div>
            </div>
          )}

          {/* File Preview Pane */}
          {selectedFile && (
            <div className="space-y-2 rounded-xl border border-cyan-300/45 bg-[#020e30]/90 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
                  <span className="truncate text-xs font-semibold text-white">
                    {selectedFile.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {onSpeakText && previewText && !isLoadingPreview && (
                    <button
                      type="button"
                      onClick={() => onSpeakText(previewText.slice(0, 400))}
                      aria-label="Read file aloud"
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2 py-1 text-[11px] text-cyan-100 hover:bg-cyan-500/30"
                    >
                      <Volume2 className="h-3 w-3" />
                      <span>Read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewText('');
                    }}
                    className="cursor-pointer text-sky-200/70 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#01071a] p-2.5 font-sans text-xs leading-relaxed text-sky-100/90">
                {isLoadingPreview ? 'Loading content...' : previewText}
              </pre>
            </div>
          )}

          {/* Drive Files List */}
          {isLoadingFiles && files.length === 0 ? (
            <p className="py-4 text-center text-xs text-sky-200/75">
              Loading your Google Drive files...
            </p>
          ) : files.length === 0 ? (
            <p className="py-4 text-center text-xs text-sky-200/75">
              No matching files found in Google Drive.
            </p>
          ) : (
            <ul className="divide-y divide-cyan-400/15">
              {files.map((file) => {
                const isPinned = pinnedIds.has(file.id);
                const isRenamingThis = renameDraftId === file.id;

                return (
                  <li key={file.id} className="py-2.5 first:pt-0 last:pb-0">
                    {isRenamingThis ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={renameDraftName}
                          onChange={(e) => setRenameDraftName(e.target.value)}
                          className="flex-1 rounded-lg border border-cyan-400/45 bg-[#020b28] px-2.5 py-1 text-xs text-white focus:outline-2 focus:outline-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              renameDraftName.trim() &&
                              renameDraftName.trim() !== file.name
                            ) {
                              setPendingMutation({
                                type: 'rename',
                                file,
                                newName: renameDraftName.trim(),
                              });
                            }
                            setRenameDraftId(null);
                          }}
                          aria-label="Apply new name"
                          className="cursor-pointer rounded-lg border border-cyan-300/50 bg-cyan-500/25 p-1.5 text-cyan-100 hover:bg-cyan-500/40"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenameDraftId(null)}
                          aria-label="Cancel rename"
                          className="cursor-pointer rounded-lg border border-cyan-400/25 p-1.5 text-sky-200 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handlePreviewFile(file)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <p className="truncate text-xs font-medium text-white hover:text-cyan-200">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-sky-200/65">
                            {formatMimeLabel(file.mimeType)}
                          </p>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void (isPinned
                                ? onUnpinFile(file.id)
                                : onPinFile(file))
                            }
                            title={isPinned ? 'Unpin file' : 'Pin file'}
                            aria-label={isPinned ? 'Unpin file' : 'Pin file'}
                            className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                              isPinned
                                ? 'text-cyan-300 hover:bg-cyan-500/20'
                                : 'text-sky-200/65 hover:bg-cyan-500/15 hover:text-white'
                            }`}
                          >
                            {isPinned ? (
                              <BookmarkCheck className="h-3.5 w-3.5" />
                            ) : (
                              <Bookmark className="h-3.5 w-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setRenameDraftId(file.id);
                              setRenameDraftName(file.name);
                            }}
                            title="Rename file"
                            aria-label={`Rename ${file.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-sky-200/65 transition-colors hover:bg-cyan-500/15 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setPendingMutation({ type: 'trash', file })
                            }
                            title="Move to Trash"
                            aria-label={`Trash ${file.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-sky-200/65 transition-colors hover:bg-amber-500/20 hover:text-amber-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>

                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open in Google Drive"
                              aria-label={`Open ${file.name} in Google Drive`}
                              className="rounded-lg p-1.5 text-sky-200/65 transition-colors hover:bg-cyan-500/15 hover:text-cyan-200"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
