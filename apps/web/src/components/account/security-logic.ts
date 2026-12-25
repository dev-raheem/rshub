import type { SessionInfo } from '@rshub/shared';

/** Current session first, then most recently active. */
export function sortSessions(sessions: readonly SessionInfo[]): SessionInfo[] {
  return [...sessions].sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;
    return Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt);
  });
}

/** Filename suggested for the personal data export download. */
export function exportFilename(contentDisposition: string | null, fallbackId: string): string {
  const m = contentDisposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const name = m?.[1]?.trim();
  return name && /^[\w.-]+$/.test(name) ? name : `rshub-data-${fallbackId}.json`;
}
