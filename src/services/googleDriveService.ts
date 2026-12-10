import type { DriveActivityItem, DriveFileItem } from '../types/assistant';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_ACTIVITY_API = 'https://driveactivity.googleapis.com/v2/activity:query';

export class DriveAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function parseDriveError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    return data?.error?.message || `Google Drive request failed (${res.status})`;
  } catch {
    return `Google Drive request failed (${res.status})`;
  }
}

function authHeaders(accessToken: string, extra?: Record<string, string>): HeadersInit {
  return {
    Authorization: `Bearer ${accessToken}`,
    ...extra,
  };
}

export async function listDriveFiles(
  accessToken: string,
  searchTerm = '',
  pageSize = 20
): Promise<DriveFileItem[]> {
  const sanitized = searchTerm.trim().replace(/['\\]/g, '');
  const q = sanitized
    ? `trashed = false and name contains '${sanitized}'`
    : 'trashed = false';

  const params = new URLSearchParams({
    pageSize: String(pageSize),
    orderBy: 'modifiedTime desc',
    q,
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,trashed)',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: authHeaders(accessToken),
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(await parseDriveError(res));
  }
  if (!res.ok) {
    throw new Error(await parseDriveError(res));
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function readDriveFileContent(
  accessToken: string,
  file: DriveFileItem
): Promise<string> {
  if (file.mimeType === 'application/vnd.google-apps.folder') {
    return 'This is a Google Drive folder.';
  }

  let url: string;
  if (file.mimeType === 'application/vnd.google-apps.document') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`;
  } else if (file.mimeType === 'application/vnd.google-apps.spreadsheet') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text/csv`;
  } else if (file.mimeType === 'application/vnd.google-apps.presentation') {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}/export?mimeType=text/plain`;
  } else if (
    file.mimeType.startsWith('text/') ||
    file.mimeType === 'application/json'
  ) {
    url = `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`;
  } else {
    return `Preview is available for Google Docs, Sheets, Slides, and text files (${file.mimeType}). Use "Open in Drive" to view this file.`;
  }

  const res = await fetch(url, {
    headers: authHeaders(accessToken),
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(await parseDriveError(res));
  }
  if (!res.ok) {
    throw new Error(await parseDriveError(res));
  }

  const text = await res.text();
  return text.slice(0, 6000) || '(Empty document)';
}

export async function createDriveTextFile(
  accessToken: string,
  name: string,
  content: string
): Promise<DriveFileItem> {
  const cleanName = name.trim().slice(0, 120) || `Bhavesh-AI-Note-${Date.now()}.txt`;
  const metadata = {
    name: cleanName.endsWith('.txt') ? cleanName : `${cleanName}.txt`,
    mimeType: 'text/plain',
  };

  const boundary = `bhavesh_drive_${Date.now()}`;
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: text/plain; charset=UTF-8\r\n\r\n' +
    `${content}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    {
      method: 'POST',
      headers: authHeaders(accessToken, {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      }),
      body,
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(await parseDriveError(res));
  }
  if (!res.ok) {
    throw new Error(await parseDriveError(res));
  }

  return (await res.json()) as DriveFileItem;
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  newName: string
): Promise<DriveFileItem> {
  const cleanName = newName.trim().slice(0, 200);
  if (!cleanName) {
    throw new Error('File name cannot be empty.');
  }

  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    {
      method: 'PATCH',
      headers: authHeaders(accessToken, {
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify({ name: cleanName }),
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(await parseDriveError(res));
  }
  if (!res.ok) {
    throw new Error(await parseDriveError(res));
  }

  return (await res.json()) as DriveFileItem;
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    headers: authHeaders(accessToken, {
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({ trashed: true }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError(await parseDriveError(res));
  }
  if (!res.ok) {
    throw new Error(await parseDriveError(res));
  }
}

export async function listDriveActivity(
  accessToken: string,
  pageSize = 8
): Promise<DriveActivityItem[]> {
  const res = await fetch(DRIVE_ACTIVITY_API, {
    method: 'POST',
    headers: authHeaders(accessToken, {
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      pageSize,
    }),
  });

  if (!res.ok) {
    return [];
  }

  const data = (await res.json()) as {
    activities?: Array<{
      timestamp?: string;
      primaryActionDetail?: Record<string, unknown>;
      targets?: Array<{
        driveItem?: {
          title?: string;
        };
      }>;
    }>;
  };

  if (!Array.isArray(data.activities)) return [];

  return data.activities.map((act) => {
    const actionKeys = act.primaryActionDetail
      ? Object.keys(act.primaryActionDetail)
      : [];
    const rawAction = actionKeys[0] || 'activity';
    const actionLabel = rawAction.charAt(0).toUpperCase() + rawAction.slice(1);
    const title = act.targets?.[0]?.driveItem?.title || 'Drive item';
    return {
      timestamp: act.timestamp
        ? new Date(act.timestamp).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Recent',
      actionType: actionLabel,
      targetTitle: title,
    };
  });
}
