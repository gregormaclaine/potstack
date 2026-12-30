import { useState, type Dispatch, type SetStateAction } from "react";

/**
 * State seeded from a server-rendered prop that the component also edits locally.
 * Unlike plain `useState`, it takes the new value when the server sends one, so
 * `router.refresh()` is not ignored. The prop must keep its identity between
 * server renders: pass it as received, not a fresh object or a default literal.
 */
export function useServerState<T>(serverValue: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState(serverValue);
  const [lastServerValue, setLastServerValue] = useState(serverValue);

  if (!Object.is(serverValue, lastServerValue)) {
    setLastServerValue(serverValue);
    setValue(serverValue);
  }

  return [value, setValue];
}
