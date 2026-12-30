"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { clsx } from "clsx";

type Side = "top" | "bottom";

interface TooltipProps {
  /** The text shown in the bubble. Also the trigger's accessible description. */
  content: ReactNode;
  /** The trigger, rendered inside a button, so it can't be interactive itself. */
  children: ReactNode;
  /** Accessible name, for triggers whose children are only an icon or symbol. */
  label?: string;
  /** Preferred side; the other is used when there isn't room. */
  side?: Side;
  /** Styles the trigger button. */
  className?: string;
}

/** Space between the trigger and the bubble. */
const GAP = 6;

/**
 * Puts the bubble next to the trigger, inside the padding of the layer, which
 * covers the viewport and is padded by the safe areas.
 */
function placeBubble(trigger: HTMLElement, layer: HTMLElement, bubble: HTMLElement, side: Side) {
  const anchor = trigger.getBoundingClientRect();
  const bounds = layer.getBoundingClientRect();
  const padding = getComputedStyle(layer);
  const { offsetWidth: width, offsetHeight: height } = bubble;

  const minLeft = parseFloat(padding.paddingLeft);
  const maxLeft = bounds.width - parseFloat(padding.paddingRight) - width;
  const centred = anchor.left - bounds.left + anchor.width / 2 - width / 2;

  const anchorTop = anchor.top - bounds.top;
  const anchorBottom = anchor.bottom - bounds.top;
  const roomAbove = anchorTop - GAP - parseFloat(padding.paddingTop);
  const roomBelow = bounds.height - parseFloat(padding.paddingBottom) - anchorBottom - GAP;
  const preferred = side === "top" ? roomAbove : roomBelow;
  const other = side === "top" ? roomBelow : roomAbove;
  const flip = preferred < height && other > preferred;
  const above = (side === "top") !== flip;

  bubble.style.left = `${Math.max(minLeft, Math.min(centred, maxLeft))}px`;
  bubble.style.top = `${above ? anchorTop - GAP - height : anchorBottom + GAP}px`;
}

/**
 * Opens on hover with a mouse, on tap with a finger and on keyboard focus.
 * Closes on mouse leave, a tap elsewhere, blur or Escape.
 */
export default function Tooltip({ content, children, label, side = "top", className }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const descriptionId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  // How the current press began. The press can itself open the tooltip, by
  // focusing the trigger, so the click has to toggle from the state before it.
  const pressRef = useRef<{ isMouse: boolean; wasOpen: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (triggerRef.current && layerRef.current && bubbleRef.current) {
        placeBubble(triggerRef.current, layerRef.current, bubbleRef.current, side);
      }
    };
    place();
    window.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [open, side, content]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (!(e.target instanceof Node)) return;
      if (triggerRef.current?.contains(e.target) || bubbleRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function handleClick() {
    const press = pressRef.current;
    pressRef.current = null;
    // Hovering already opened it, so a mouse click must not close it.
    if (press?.isMouse) setOpen(true);
    else setOpen(!(press ? press.wasOpen : open));
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-describedby={descriptionId}
        // On touch screens the tappable area is larger than the icon.
        className={clsx(
          "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']",
          className
        )}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setOpen(true); }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(false); }}
        onPointerDown={(e) => { pressRef.current = { isMouse: e.pointerType === "mouse", wasOpen: open }; }}
        onPointerCancel={() => { pressRef.current = null; }}
        onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setOpen(true); }}
        onBlur={() => setOpen(false)}
        onClick={handleClick}
      >
        {children}
      </button>
      <span id={descriptionId} hidden>{content}</span>
      {open && createPortal(
        // In the body, so that no `overflow-hidden` ancestor clips the bubble,
        // and above the bars (z-40), impersonation banner (z-50) and modals (z-60).
        <div ref={layerRef} className="pointer-events-none fixed inset-0 z-70 px-safe-2 pt-safe-2 pb-safe-2">
          <div
            ref={bubbleRef}
            role="tooltip"
            className="pointer-events-auto absolute left-0 top-0 w-max max-w-64 break-words rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-zinc-300 shadow-lg transition-opacity starting:opacity-0"
          >
            {content}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
