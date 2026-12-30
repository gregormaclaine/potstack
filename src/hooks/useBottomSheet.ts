import { useEffect, useLayoutEffect, type RefObject } from "react";

/** Tailwind's `sm` breakpoint: from here up, modals are centred and not sheets. */
const DESKTOP_QUERY = "(min-width: 40rem)";

/**
 * Pins the page in place and returns a function that releases it. iOS still
 * scrolls a page whose body is only `overflow: hidden` when the keyboard is
 * open, so the body is taken out of flow instead.
 */
function lockPageScroll(): () => void {
  const { style } = document.body;
  const scrollY = window.scrollY;
  const { position, top, width } = style;
  style.position = "fixed";
  style.top = `-${scrollY}px`;
  style.width = "100%";
  return () => {
    style.position = position;
    style.top = top;
    style.width = width;
    window.scrollTo({ top: scrollY, behavior: "instant" });
  };
}

/**
 * Phone behaviour for an open modal: stops the page behind it scrolling, and
 * publishes the area left visible by the keyboard to the container as
 * `--keyboard-inset` and `--visible-height`. Does nothing on desktop widths.
 */
export function useBottomSheet(open: boolean, containerRef: RefObject<HTMLElement | null>) {
  // A layout effect, so that when a modal closes by navigating away the old
  // scroll position is restored before Next scrolls the new page to the top.
  useLayoutEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia(DESKTOP_QUERY);
    let unlock: (() => void) | null = null;
    const update = () => {
      if (desktop.matches) {
        unlock?.();
        unlock = null;
      } else {
        unlock ??= lockPageScroll();
      }
    };
    update();
    desktop.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      unlock?.();
    };
  }, [open]);

  // iOS lays the keyboard over the page without resizing it; only the visual
  // viewport says how much is still visible.
  useEffect(() => {
    const container = containerRef.current;
    const viewport = window.visualViewport;
    if (!open || !container || !viewport) return;

    const update = () => {
      // Pinch-zooming also shrinks the visual viewport; that isn't a keyboard.
      if (viewport.scale > 1.01) {
        container.style.removeProperty("--keyboard-inset");
        container.style.removeProperty("--visible-height");
        return;
      }
      const inset = container.clientHeight - viewport.offsetTop - viewport.height;
      container.style.setProperty("--keyboard-inset", `${Math.max(0, inset)}px`);
      container.style.setProperty("--visible-height", `${viewport.height}px`);
    };
    const handleResize = () => {
      update();
      const focused = document.activeElement;
      if (
        !window.matchMedia(DESKTOP_QUERY).matches &&
        focused !== container &&
        container.contains(focused)
      ) {
        focused?.scrollIntoView({ block: "nearest" });
      }
    };

    update();
    viewport.addEventListener("resize", handleResize);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", handleResize);
      viewport.removeEventListener("scroll", update);
    };
  }, [open, containerRef]);
}
