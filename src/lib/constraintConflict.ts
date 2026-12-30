/** Prisma's codes for a write that broke a unique constraint or a foreign key. */
const CONSTRAINT_CODES = new Set(['P2002', 'P2003']);

/**
 * Whether a write failed on a database constraint: a unique value already taken or a
 * referenced row gone. Both are what losing a race with another request looks like.
 */
export function isConstraintConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string' &&
    CONSTRAINT_CODES.has(error.code)
  );
}

export type ConstraintRetryResult<T> = { ok: true; value: T } | { ok: false };

/**
 * Runs a write that reads before it writes and so can lose a race with another request.
 * A constraint failure rolls the write back; running it once more makes it read what the
 * other request committed. If that conflicts too it reports a conflict instead of throwing.
 */
export async function retryOnConstraintConflict<T>(write: () => Promise<T>): Promise<ConstraintRetryResult<T>> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return { ok: true, value: await write() };
    } catch (error) {
      if (!isConstraintConflict(error)) throw error;
      if (attempt === 2) return { ok: false };
    }
  }
}
