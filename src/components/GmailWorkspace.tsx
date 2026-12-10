import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Inbox,
  LogOut,
  Mail,
  MailOpen,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  GmailAuthError,
  getGmailMessageDetail,
  listGmailMessages,
  markGmailRead,
  sendGmailMessage,
  trashGmailMessage,
} from '../services/gmailService';
import type {
  CloudUser,
  GmailMessageDetail,
  GmailMessageSummary,
} from '../types/assistant';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GmailWorkspaceProps {
  cloudUser: CloudUser | null;
  workspaceToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onTokenInvalid: () => void;
  initialSearchQuery?: string;
  onSpeakText?: (text: string) => void;
}

type MailboxFilter = 'INBOX' | 'UNREAD' | 'STARRED' | 'SENT';

type PendingGmailMutation =
  | { type: 'trash'; message: GmailMessageSummary }
  | {
      type: 'send';
      to: string;
      subject: string;
      body: string;
      threadId?: string;
    };

function extractSenderDisplay(fromHeader: string): string {
  const match = fromHeader.match(/^"?([^"<]+)"?\s*<([^>]+)>$/);
  if (match) return match[1].trim() || match[2].trim();
  return fromHeader;
}

function extractEmailAddress(fromHeader: string): string {
  const match = fromHeader.match(/<([^>]+)>/);
  return (match?.[1] || fromHeader).trim();
}

export const GmailWorkspace: React.FC<GmailWorkspaceProps> = ({
  cloudUser,
  workspaceToken,
  isSigningIn,
  authError,
  onSignIn,
  onSignOut,
  onTokenInvalid,
  initialSearchQuery = '',
  onSpeakText,
}) => {
  const [mailboxFilter, setMailboxFilter] = useState<MailboxFilter>('INBOX');
  const [searchQuery, setSearchQuery] = useState<string>(initialSearchQuery);
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [gmailNotice, setGmailNotice] = useState<string | null>(null);

  const [selectedDetail, setSelectedDetail] =
    useState<GmailMessageDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);

  const [isComposing, setIsComposing] = useState<boolean>(false);
  const [composeTo, setComposeTo] = useState<string>('');
  const [composeSubject, setComposeSubject] = useState<string>('');
  const [composeBody, setComposeBody] = useState<string>('');
  const [composeThreadId, setComposeThreadId] = useState<string | undefined>(
    undefined
  );

  const [pendingMutation, setPendingMutation] =
    useState<PendingGmailMutation | null>(null);
  const [isMutating, setIsMutating] = useState<boolean>(false);

  useEffect(() => {
    if (initialSearchQuery) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const loadMessages = useCallback(
    async (queryText = searchQuery, filter = mailboxFilter) => {
      if (!workspaceToken) return;
      setIsLoading(true);
      setGmailError(null);
      try {
        const list = await listGmailMessages(workspaceToken, {
          queryText,
          labelIds: [filter],
          maxResults: 12,
        });
        setMessages(list);
      } catch (err) {
        if (err instanceof GmailAuthError) {
          onTokenInvalid();
          setGmailError(err.message);
        } else {
          setGmailError(
            err instanceof Error ? err.message : 'Unable to load Gmail messages.'
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [mailboxFilter, onTokenInvalid, searchQuery, workspaceToken]
  );

  useEffect(() => {
    if (workspaceToken) {
      void loadMessages(initialSearchQuery || searchQuery, mailboxFilter);
    } else {
      setMessages([]);
      setSelectedDetail(null);
    }
  }, [workspaceToken, mailboxFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenMessage = async (msg: GmailMessageSummary) => {
    if (!workspaceToken) return;
    setIsLoadingDetail(true);
    setGmailError(null);
    try {
      const detail = await getGmailMessageDetail(workspaceToken, msg.id);
      setSelectedDetail(detail);
      if (msg.isUnread) {
        void markGmailRead(workspaceToken, msg.id, true)
          .then(() => {
            setMessages((prev) =>
              prev.map((m) => (m.id === msg.id ? { ...m, isUnread: false } : m))
            );
          })
          .catch(() => {});
      }
    } catch (err) {
      if (err instanceof GmailAuthError) {
        onTokenInvalid();
        setGmailError(err.message);
      } else {
        setGmailError(
          err instanceof Error ? err.message : 'Unable to open email.'
        );
      }
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleStartCompose = (replyTo?: GmailMessageDetail) => {
    if (replyTo) {
      setComposeTo(extractEmailAddress(replyTo.from));
      setComposeSubject(
        replyTo.subject.toLowerCase().startsWith('re:')
          ? replyTo.subject
          : `Re: ${replyTo.subject}`
      );
      setComposeThreadId(replyTo.threadId);
      setComposeBody('');
    } else {
      setComposeTo('');
      setComposeSubject('');
      setComposeThreadId(undefined);
      setComposeBody('');
    }
    setIsComposing(true);
    setGmailNotice(null);
  };

  const handleRequestSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo.trim() || !composeBody.trim()) return;
    setPendingMutation({
      type: 'send',
      to: composeTo.trim(),
      subject: composeSubject.trim() || '(No Subject)',
      body: composeBody.trim(),
      threadId: composeThreadId,
    });
  };

  const handleConfirmMutation = async () => {
    if (!workspaceToken || !pendingMutation) return;
    setIsMutating(true);
    setGmailError(null);
    try {
      if (pendingMutation.type === 'trash') {
        await trashGmailMessage(workspaceToken, pendingMutation.message.id);
        setMessages((prev) =>
          prev.filter((m) => m.id !== pendingMutation.message.id)
        );
        if (selectedDetail?.id === pendingMutation.message.id) {
          setSelectedDetail(null);
        }
        setGmailNotice(
          `Moved "${pendingMutation.message.subject}" to Gmail Trash.`
        );
      } else if (pendingMutation.type === 'send') {
        await sendGmailMessage(workspaceToken, {
          to: pendingMutation.to,
          subject: pendingMutation.subject,
          body: pendingMutation.body,
          threadId: pendingMutation.threadId,
        });
        setIsComposing(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        setComposeThreadId(undefined);
        setGmailNotice(`Email sent to ${pendingMutation.to}.`);
      }
      setPendingMutation(null);
    } catch (err) {
      if (err instanceof GmailAuthError) {
        onTokenInvalid();
        setGmailError(err.message);
      } else {
        setGmailError(
          err instanceof Error ? err.message : 'Gmail action failed.'
        );
      }
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Account Status Card */}
      <div className="rounded-2xl border border-cyan-400/30 bg-[#051b52]/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/45 bg-cyan-500/20 text-cyan-200">
              <Mail className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {cloudUser ? cloudUser.displayName : 'Gmail Assistant'}
              </p>
              <p className="truncate text-xs text-sky-200/75">
                {cloudUser
                  ? cloudUser.email
                  : 'Sign in with Google to read and send Gmail'}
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
          <div className="mt-3.5">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
            />
          </div>
        )}

        {cloudUser && !workspaceToken && (
          <div className="mt-3.5 rounded-xl border border-cyan-400/25 bg-[#031136]/80 p-3">
            <p className="mb-2.5 text-xs text-sky-100/80">
              Reconnect your Google session to read inbox messages and send emails from Bhavesh AI.
            </p>
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Connecting...' : 'Connect Gmail & Workspace'}
            />
          </div>
        )}

        {authError && (
          <p className="mt-2.5 text-xs text-amber-300">{authError}</p>
        )}
      </div>

      {/* Active Gmail Workspace */}
      {workspaceToken && (
        <div className="space-y-3 rounded-2xl border border-cyan-400/30 bg-[#041645]/75 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-cyan-300" />
              <h3 className="font-display text-sm font-semibold text-white">
                Gmail Inbox
              </h3>
            </div>

            <button
              type="button"
              onClick={() => handleStartCompose()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-300/45 bg-cyan-500/20 px-3 py-1.5 text-xs font-medium text-cyan-100 transition-colors hover:bg-cyan-500/35"
            >
              <PenSquare className="h-3.5 w-3.5" />
              <span>Compose</span>
            </button>
          </div>

          {/* Label Tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-cyan-400/25 bg-[#020b28]/70 p-1">
            {(
              [
                { id: 'INBOX', label: 'Inbox' },
                { id: 'UNREAD', label: 'Unread' },
                { id: 'STARRED', label: 'Starred' },
                { id: 'SENT', label: 'Sent' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMailboxFilter(tab.id)}
                className={`cursor-pointer rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                  mailboxFilter === tab.id
                    ? 'bg-cyan-500/30 text-cyan-100'
                    : 'text-sky-200/70 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadMessages(searchQuery, mailboxFilter);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-cyan-300/75" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Gmail..."
                className="w-full rounded-xl border border-cyan-400/35 bg-[#020b28]/85 py-2 pr-3 pl-8 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              aria-label="Search or refresh Gmail"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-200 transition-colors hover:bg-cyan-500/30 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </form>

          {gmailNotice && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
              <span>{gmailNotice}</span>
              <button
                type="button"
                onClick={() => setGmailNotice(null)}
                className="cursor-pointer text-emerald-200/80 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {gmailError && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
              {gmailError}
            </div>
          )}

          {/* Explicit Confirmation Prompt for Send or Trash */}
          {pendingMutation && (
            <div className="rounded-xl border border-amber-300/60 bg-amber-500/15 p-3">
              <p className="text-xs font-semibold text-amber-100">
                {pendingMutation.type === 'trash'
                  ? `Confirm moving "${pendingMutation.message.subject}" to Gmail Trash?`
                  : `Confirm sending email to ${pendingMutation.to} with subject "${pendingMutation.subject}"?`}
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
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300/70 bg-amber-500/35 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-500/50 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isMutating ? 'Working...' : 'Confirm'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Compose Form */}
          {isComposing && (
            <form
              onSubmit={handleRequestSend}
              className="space-y-2.5 rounded-xl border border-cyan-300/45 bg-[#020e30]/90 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-cyan-200">
                  {composeThreadId ? 'Reply to Email' : 'New Email'}
                </span>
                <button
                  type="button"
                  onClick={() => setIsComposing(false)}
                  className="cursor-pointer text-sky-200/70 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                type="email"
                required
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="Recipient email (e.g. name@example.com)"
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
              <input
                type="text"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Subject"
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
              <textarea
                required
                rows={4}
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Write your message..."
                className="w-full rounded-lg border border-cyan-400/35 bg-[#041645] px-2.5 py-1.5 text-xs text-white placeholder-sky-200/50 focus:outline-2 focus:outline-cyan-400"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsComposing(false)}
                  className="cursor-pointer rounded-lg border border-cyan-400/25 px-3 py-1.5 text-xs text-sky-200 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-300/60 bg-cyan-500/30 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500/45"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Review & Send</span>
                </button>
              </div>
            </form>
          )}

          {/* Safe Plain-Text Email Viewer (no dangerouslySetInnerHTML) */}
          {(selectedDetail || isLoadingDetail) && (
            <div className="space-y-2 rounded-xl border border-cyan-300/45 bg-[#020e30]/90 p-3">
              {isLoadingDetail ? (
                <p className="py-3 text-center text-xs text-sky-200/80">
                  Loading message...
                </p>
              ) : (
                selectedDetail && (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-white">
                          {selectedDetail.subject}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-cyan-200/80">
                          From: {selectedDetail.from}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedDetail(null)}
                        aria-label="Close message"
                        className="cursor-pointer text-sky-200/70 hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg bg-[#01071a] p-2.5 font-sans text-xs leading-relaxed text-sky-100/90">
                      {selectedDetail.bodyText}
                    </pre>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {onSpeakText && (
                        <button
                          type="button"
                          onClick={() =>
                            onSpeakText(
                              `${selectedDetail.subject}. ${selectedDetail.bodyText.slice(0, 320)}`
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] text-cyan-100 hover:bg-cyan-500/30"
                        >
                          <Volume2 className="h-3 w-3" />
                          <span>Read Aloud</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStartCompose(selectedDetail)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300/45 bg-cyan-500/20 px-2.5 py-1 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/35"
                      >
                        <Reply className="h-3 w-3" />
                        <span>Reply</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingMutation({
                            type: 'trash',
                            message: selectedDetail,
                          })
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/30"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Trash</span>
                      </button>
                    </div>
                  </>
                )
              )}
            </div>
          )}

          {/* Email List */}
          {isLoading && messages.length === 0 ? (
            <p className="py-4 text-center text-xs text-sky-200/75">
              Loading your Gmail messages...
            </p>
          ) : messages.length === 0 ? (
            <p className="py-4 text-center text-xs text-sky-200/75">
              No matching emails found.
            </p>
          ) : (
            <ul className="divide-y divide-cyan-400/15">
              {messages.map((msg) => (
                <li key={msg.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenMessage(msg)}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`flex items-center gap-1.5 truncate text-xs ${
                            msg.isUnread
                              ? 'font-bold text-cyan-200'
                              : 'font-medium text-white'
                          }`}
                        >
                          {msg.isUnread ? (
                            <Mail className="h-3 w-3 shrink-0 text-cyan-300" />
                          ) : (
                            <MailOpen className="h-3 w-3 shrink-0 text-sky-300/60" />
                          )}
                          <span className="truncate">
                            {extractSenderDisplay(msg.from)}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] text-sky-200/60 tabular-nums">
                          {msg.date}
                        </span>
                      </div>
                      <p
                        className={`mt-0.5 truncate text-xs ${
                          msg.isUnread
                            ? 'font-semibold text-white'
                            : 'text-sky-100/90'
                        }`}
                      >
                        {msg.subject}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-sky-200/65">
                        {msg.snippet}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPendingMutation({ type: 'trash', message: msg })
                      }
                      title="Move to Trash"
                      aria-label={`Move ${msg.subject} to Trash`}
                      className="mt-1 shrink-0 cursor-pointer rounded-lg p-1.5 text-sky-200/60 transition-colors hover:bg-amber-500/20 hover:text-amber-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
