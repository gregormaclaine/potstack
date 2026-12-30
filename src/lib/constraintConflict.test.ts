import { describe, expect, it } from 'vitest';
import { retryOnConstraintConflict } from '@/lib/constraintConflict';

/** What Prisma throws when a write breaks a database constraint. */
function constraintError(code: string) {
  return Object.assign(new Error(`constraint failed (${code})`), { code });
}

describe('retryOnConstraintConflict', () => {
  it('returns what the write returns when nothing conflicts', async () => {
    expect(await retryOnConstraintConflict(async () => 'written')).toEqual({ ok: true, value: 'written' });
  });

  it.each([
    ['a unique constraint', 'P2002'],
    ['a foreign key', 'P2003'],
  ])('runs the write again when it fails on %s, so it sees what the other request did', async (_constraint, code) => {
    let attempts = 0;
    const result = await retryOnConstraintConflict(async () => {
      attempts += 1;
      if (attempts === 1) throw constraintError(code);
      return 'written';
    });

    expect(result).toEqual({ ok: true, value: 'written' });
    expect(attempts).toBe(2);
  });

  it('reports a conflict, without throwing, when the second attempt conflicts too', async () => {
    let attempts = 0;
    const result = await retryOnConstraintConflict(async () => {
      attempts += 1;
      throw constraintError('P2002');
    });

    expect(result).toEqual({ ok: false });
    expect(attempts).toBe(2);
  });

  it('lets any other failure through untouched', async () => {
    const failure = new Error('connection lost');

    await expect(retryOnConstraintConflict(async () => { throw failure; })).rejects.toBe(failure);
  });
});
