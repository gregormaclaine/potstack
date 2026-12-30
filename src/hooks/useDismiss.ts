import { useEffect, useEffectEvent, type RefObject } from "react";

/** While open, calls `onDismiss` on Escape and on a press outside all of the given elements. */
export function useDismiss(
  open: boolean,
  onDismiss: () => void,
  ...insideRefs: RefObject<HTMLElement | null>[]
): void {
  const handlePointerDown = useEffectEvent((e: PointerEvent) => {
    const { target } = e;
    if (!(target instanceof Node)) return;
    if (!insideRefs.some((ref) => ref.current?.contains(target))) onDismiss();
  });
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === "Escape") onDismiss();
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => handlePointerDown(e);
    const onKeyDown = (e: KeyboardEvent) => handleKeyDown(e);
    // Captured, so that nothing on the page can stop the press from getting here.
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
}
