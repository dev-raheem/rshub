import { Prisma } from '../../common/prisma/prisma.service.js';

/**
 * A JS Date as a UTC `timestamp without time zone` SQL expression — the way Prisma stores DateTime
 * columns (TIMESTAMP(3), UTC wall clock) — independent of the database session time zone.
 */
export function utcTs(d: Date): Prisma.Sql {
  return Prisma.sql`(${d.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
}

/** Current time as a UTC `timestamp without time zone` (for "updatedAt" in raw UPDATEs). */
export const UTC_NOW = Prisma.raw(`(now() AT TIME ZONE 'UTC')`);
