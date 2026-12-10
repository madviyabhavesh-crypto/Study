import type {
  GmailMessageDetail,
  GmailMessageSummary,
} from '../types/assistant';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export class GmailAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailAuthError';
  }
}

interface GmailHeader {
  name?: string;
  value?: string;
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string; size?: number };
  parts?: GmailPayloadPart[];
  headers?: GmailHeader[];
}

interface GmailRawMessage {
  id?: string;
  threadId?: string;
  snippet?: string;
  labelIds?: string[];
  payload?: GmailPayloadPart;
}

async function gmailFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${GMAIL_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    const errText = await res.text().catch(() => '');
    throw new GmailAuthError(
      errText.includes('insufficient')
        ? 'Gmail permission was not granted. Please reconnect and allow Gmail access.'
        : 'Gmail session expired. Please reconnect your Google account.'
    );
  }

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      errJson.error?.message || `Gmail request failed (${res.status}).`
    );
  }

  return (await res.json()) as T;
}

function decodeBase64UrlUtf8(data?: string): string {
  if (!data) return '';
  try {
    const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function encodeUtf8Base64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  const found = headers.find((h) => h.name?.toLowerCase() === target);
  return found?.value?.trim() || '';
}

function formatGmailDate(rawDate: string): string {
  if (!rawDate) return '';
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) return rawDate.slice(0, 20);
  const now = new Date();
  const sameDay =
    parsed.getDate() === now.getDate() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getFullYear() === now.getFullYear();
  return sameDay
    ? parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

function extractBodyText(payload?: GmailPayloadPart): string {
  if (!payload) return '';

  const collectParts = (
    part: GmailPayloadPart,
    plainList: string[],
    htmlList: string[]
  ) => {
    if (part.mimeType === 'text/plain' && part.body?.data) {
      const decoded = decodeBase64UrlUtf8(part.body.data).trim();
      if (decoded) plainList.push(decoded);
    } else if (part.mimeType === 'text/html' && part.body?.data) {
      const decoded = decodeBase64UrlUtf8(part.body.data).trim();
      if (decoded) htmlList.push(decoded);
    }
    if (part.parts) {
      for (const child of part.parts) {
        collectParts(child, plainList, htmlList);
      }
    }
  };

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  collectParts(payload, plainParts, htmlParts);

  if (plainParts.length > 0) {
    return plainParts.join('\n\n').trim();
  }
  if (htmlParts.length > 0) {
    return htmlToPlainText(htmlParts.join('\n\n'));
  }
  if (payload.body?.data) {
    const raw = decodeBase64UrlUtf8(payload.body.data).trim();
    return payload.mimeType?.includes('html') ? htmlToPlainText(raw) : raw;
  }
  return '';
}

function toSummary(raw: GmailRawMessage): GmailMessageSummary {
  const headers = raw.payload?.headers;
  const labelIds = Array.isArray(raw.labelIds) ? raw.labelIds : [];
  return {
    id: raw.id || '',
    threadId: raw.threadId || '',
    subject: getHeader(headers, 'Subject') || '(No Subject)',
    from: getHeader(headers, 'From') || 'Unknown Sender',
    to: getHeader(headers, 'To') || undefined,
    date: formatGmailDate(getHeader(headers, 'Date')),
    snippet: decodeBasicEntities(raw.snippet || ''),
    isUnread: labelIds.includes('UNREAD'),
    labelIds,
  };
}

export async function listGmailMessages(
  accessToken: string,
  options: {
    queryText?: string;
    labelIds?: string[];
    maxResults?: number;
  } = {}
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 12));
  if (options.queryText && options.queryText.trim()) {
    params.set('q', options.queryText.trim());
  }
  if (options.labelIds && options.labelIds.length > 0) {
    for (const lbl of options.labelIds) {
      params.append('labelIds', lbl);
    }
  }

  const listData = await gmailFetch<{
    messages?: Array<{ id: string; threadId: string }>;
  }>(`/messages?${params.toString()}`, accessToken);

  const refs = listData.messages || [];
  if (refs.length === 0) return [];

  const details = await Promise.all(
    refs.slice(0, 12).map(async (ref) => {
      const metaParams = new URLSearchParams({
        format: 'metadata',
      });
      metaParams.append('metadataHeaders', 'Subject');
      metaParams.append('metadataHeaders', 'From');
      metaParams.append('metadataHeaders', 'To');
      metaParams.append('metadataHeaders', 'Date');
      const raw = await gmailFetch<GmailRawMessage>(
        `/messages/${encodeURIComponent(ref.id)}?${metaParams.toString()}`,
        accessToken
      );
      return toSummary(raw);
    })
  );

  return details.filter((m) => Boolean(m.id));
}

export async function getGmailMessageDetail(
  accessToken: string,
  messageId: string
): Promise<GmailMessageDetail> {
  const raw = await gmailFetch<GmailRawMessage>(
    `/messages/${encodeURIComponent(messageId)}?format=full`,
    accessToken
  );
  const summary = toSummary(raw);
  const bodyText = extractBodyText(raw.payload) || summary.snippet || '(Empty message)';
  return {
    ...summary,
    bodyText,
  };
}

export async function sendGmailMessage(
  accessToken: string,
  params: {
    to: string;
    subject: string;
    body: string;
    threadId?: string;
  }
): Promise<{ id: string; threadId?: string }> {
  const cleanTo = params.to.trim().replace(/[\r\n]/g, '');
  const cleanSubject = params.subject.trim().replace(/[\r\n]/g, ' ');
  const encodedSubject = /[^\x20-\x7E]/.test(cleanSubject)
    ? `=?UTF-8?B?${btoa(
        Array.from(new TextEncoder().encode(cleanSubject), (b) =>
          String.fromCharCode(b)
        ).join('')
      )}?=`
    : cleanSubject;

  const rfcLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject || '(No Subject)'}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    params.body.trim(),
  ];
  const rawEncoded = encodeUtf8Base64Url(rfcLines.join('\r\n'));

  const payload: Record<string, string> = { raw: rawEncoded };
  if (params.threadId) {
    payload.threadId = params.threadId;
  }

  return gmailFetch<{ id: string; threadId?: string }>(
    '/messages/send',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string
): Promise<void> {
  await gmailFetch(
    `/messages/${encodeURIComponent(messageId)}/trash`,
    accessToken,
    {
      method: 'POST',
    }
  );
}

export async function markGmailRead(
  accessToken: string,
  messageId: string,
  markAsRead: boolean
): Promise<void> {
  await gmailFetch(
    `/messages/${encodeURIComponent(messageId)}/modify`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        markAsRead
          ? { removeLabelIds: ['UNREAD'] }
          : { addLabelIds: ['UNREAD'] }
      ),
    }
  );
}
