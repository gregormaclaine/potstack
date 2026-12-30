import { useEffect, useLayoutEffect, type RefObject } from "react";

/** Breathing room between the dropdown and whatever bounds the visible area. */
const EDGE_GAP = 8;
/** The dropdown's own margin from its anchor (`mt-1` / `mb-1`). */
const ANCHOR_GAP = 4;
/** Below this, the page is scrolled to make more room rather than squeezing the list. */
const MIN_USEFUL_HEIGHT = 140;

/**
 * The part of the screen nothing covers, in layout-viewport coordinates: inside
 * the visual viewport (so above the keyboard) and between the fixed bars, which
 * mark themselves with `data-viewport-edge="top" | "bottom"`.
 */
function getVisibleBounds(): { top: number; bottom: number } {
  const viewport = window.visualViewport;
  let top = viewport ? viewport.offsetTop : 0;
  let bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;

  for (const bar of document.querySelectorAll<HTMLElement>("[data-viewport-edge]")) {
    const rect = bar.getBoundingClientRect();
    // A bar hidden at this breakpoint has no box.
    if (rect.height === 0) continue;
    if (bar.dataset.viewportEdge === "top") top = Math.max(top, rect.bottom);
    else bottom = Math.min(bottom, rect.top);
  }
  return { top, bottom };
}

/** Room for a dropdown on each side of its anchor. */
function getRoom(anchor: HTMLElement): { below: number; above: number } {
  const bounds = getVisibleBounds();
  const rect = anchor.getBoundingClientRect();
  return {
    below: bounds.bottom - rect.bottom - ANCHOR_GAP - EDGE_GAP,
    above: rect.top - bounds.top - ANCHOR_GAP - EDGE_GAP,
  };
}

/**
 * Opens the list on whichever side of the anchor has room and caps its height
 * to that room, so every option can be scrolled to. Returns the height given.
 */
function fit(anchor: HTMLElement, list: HTMLElement, preferredHeight: number): number {
  const { below, above } = getRoom(anchor);
  const side =
    below >= Math.min(preferredHeight, MIN_USEFUL_HEIGHT) || below >= above
      ? "below"
      : "above";
  const height = Math.max(0, Math.min(preferredHeight, side === "below" ? below : above));
  list.dataset.side = side;
  list.style.maxHeight = `${height}px`;
  return height;
}

/**
 * Keeps an open dropdown inside the visible part of the screen: clear of the
 * top bar, the phone tab bar and the on-screen keyboard. The list is flipped
 * above its anchor when there is more room there (it gets `data-side="above"`
 * or `"below"` to style against) and its `max-height` follows the room left.
 */
export function useDropdownFit(
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  listRef: RefObject<HTMLElement | null>,
  /** The tallest the list should be when there is room to spare, in pixels. */
  preferredHeight: number
): void {
  // The anchor can move without any scroll or resize (a row added above it),
  // so re-fit after every render, before paint.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const list = listRef.current;
    if (open && anchor && list) fit(anchor, list, preferredHeight);
  });

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;

    const update = () => {
      const anchor = anchorRef.current;
      const list = listRef.current;
      return anchor && list ? fit(anchor, list, preferredHeight) : null;
    };
    // With the keyboard up there can be too little room on either side; bring
    // the anchor to the top of the visible area so the list has room below.
    const makeRoom = () => {
      const height = update();
      const anchor = anchorRef.current;
      if (height === null || !anchor || height >= Math.min(preferredHeight, MIN_USEFUL_HEIGHT)) {
        return;
      }
      const offset = anchor.getBoundingClientRect().top - getVisibleBounds().top - EDGE_GAP;
      if (offset > 0) window.scrollBy({ top: offset, behavior: "smooth" });
    };

    makeRoom();
    // Captured, to hear scrolling in any ancestor and not only the page.
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    // Only a change in the visible area (the keyboard) re-scrolls, never the
    // user's own scrolling.
    viewport?.addEventListener("resize", makeRoom);
    viewport?.addEventListener("scroll", update);
    return () => {
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      viewport?.removeEventListener("resize", makeRoom);
      viewport?.removeEventListener("scroll", update);
    };
  }, [open, anchorRef, listRef, preferredHeight]);
}
