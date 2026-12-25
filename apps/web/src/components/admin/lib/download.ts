/**
 * File downloads from authenticated API endpoints (CSV exports, invoice PDFs). The session cookie is
 * first-party, so a same-origin fetch works; the blob is saved through a temporary object URL.
 */
export function filenameFromDisposition(header: string | null | undefined, fallback: string): string {
  if (!header) return fallback;
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return sanitize(decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))) || fallback;
    } catch {
      /* fall through */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
  return (plain?.[1] && sanitize(plain[1].trim())) || fallback;
}

function sanitize(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 120);
}

export class DownloadError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Fetch `/api/v1${path}` and save it. Throws DownloadError with the API message on failure. */
export async function downloadFromApi(path: string, fallbackName: string): Promise<string> {
  const res = await fetch(`/api/v1${path}`, { credentials: 'include' });
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) message = body.message;
    } catch {
      /* not JSON */
    }
    throw new DownloadError(res.status, message);
  }
  const blob = await res.blob();
  const name = filenameFromDisposition(res.headers.get('content-disposition'), fallbackName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return name;
}

/** Open an API-served file (e.g. an invoice PDF) in a new tab without downloading. */
export async function openFromApi(path: string): Promise<void> {
  const win = window.open('', '_blank', 'noopener=no');
  const res = await fetch(`/api/v1${path}`, { credentials: 'include' });
  if (!res.ok) {
    win?.close();
    let message = `Could not open the file (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) message = body.message;
    } catch {
      /* not JSON */
    }
    throw new DownloadError(res.status, message);
  }
  const url = URL.createObjectURL(await res.blob());
  if (win) win.location.href = url;
  else window.location.assign(url);
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
