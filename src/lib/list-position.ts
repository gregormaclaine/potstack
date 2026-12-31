/**
 * Where the user left the sessions list, so that coming back from a Session lands on the same filters and
 * page, at the same scroll offset, with the same Events collapsed. One position is kept per browser tab.
 */
export interface ListPosition {
  /** The sessions page URL, holding the filters and page. */
  href: string;
  scrollY: number;
  collapsedEventIds: number[];
}

/** The part of `sessionStorage` this needs. Either method may throw when storage is blocked. */
export type PositionStorage = Pick<Storage, 'getItem' | 'setItem'>;

interface StoredPosition extends ListPosition {
  /** Set while the user is on their way back to the list, and cleared when the list has taken the position. */
  returning: boolean;
}

/**
 * This tab's storage. It is reached for only inside each call, as a browser that blocks storage throws on
 * the very mention of `sessionStorage`.
 */
export const tabStorage: PositionStorage = {
  getItem: key => window.sessionStorage.getItem(key),
  setItem: (key, value) => window.sessionStorage.setItem(key, value),
};

const STORAGE_KEY = 'sessions_list_position';
const PLAIN_LIST = '/sessions';

/** Only the sessions page itself, with or without a query string. The value is whatever the browser holds. */
function isListHref(value: unknown): value is string {
  return typeof value === 'string' && (value === PLAIN_LIST || value.startsWith(`${PLAIN_LIST}?`));
}

function read(storage: PositionStorage): StoredPosition | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return null;

    const { href, scrollY, collapsedEventIds, returning } = value as Record<string, unknown>;
    if (!isListHref(href)) return null;
    if (typeof scrollY !== 'number' || !Number.isFinite(scrollY) || scrollY < 0) return null;
    if (!Array.isArray(collapsedEventIds) || !collapsedEventIds.every(id => Number.isInteger(id))) return null;

    return { href, scrollY, collapsedEventIds: collapsedEventIds as number[], returning: returning === true };
  } catch {
    return null;
  }
}

function write(storage: PositionStorage, stored: StoredPosition): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Without storage the list simply opens afresh.
  }
}

/** Records the list as the user leaves it for a Session. */
export function saveListPosition(storage: PositionStorage, position: ListPosition): void {
  write(storage, { ...position, returning: false });
}

/**
 * The URL to go to when returning to the list: where it was left, or the plain sessions page. Arriving
 * there after this call restores the position; arriving any other way does not.
 */
export function beginReturn(storage: PositionStorage): string {
  const stored = read(storage);
  if (!stored) return PLAIN_LIST;
  write(storage, { ...stored, returning: true });
  return stored.href;
}

/**
 * The position to restore, when the list at `currentHref` is being shown because of `beginReturn`. A return
 * is used up by the first list shown after it, whether or not that is the list it was heading for.
 */
export function takeReturnedPosition(storage: PositionStorage, currentHref: string): ListPosition | null {
  const stored = read(storage);
  if (!stored?.returning) return null;

  write(storage, { ...stored, returning: false });
  if (stored.href !== currentHref) return null;
  return { href: stored.href, scrollY: stored.scrollY, collapsedEventIds: stored.collapsedEventIds };
}
