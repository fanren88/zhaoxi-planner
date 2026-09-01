import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function useDismissiblePopover(open, containerRef, setOpen, layerRef = null) {
  useEffect(() => {
    if (!open) return undefined;

    function handlePointerDown(event) {
      if (
        containerRef.current?.contains(event.target) ||
        layerRef?.current?.contains(event.target)
      ) return;
      setOpen(false);
    }

    function handleKeyDown(event) {
      if (event.key !== "Escape") return;
      const trigger = containerRef.current?.querySelector('[aria-expanded="true"]');
      setOpen(false);
      window.requestAnimationFrame(() => trigger?.focus());
    }

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [containerRef, layerRef, open, setOpen]);
}

export function useAnchoredPopover(
  open,
  triggerRef,
  layerRef,
  align = "end",
  boundarySelector = "",
) {
  const [position, setPosition] = useState({ visibility: "hidden" });

  useLayoutEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const trigger = triggerRef.current;
      const layer = layerRef.current;
      if (!trigger || !layer) return;

      const margin = 8;
      const gap = 5;
      const triggerRect = trigger.getBoundingClientRect();
      const layerRect = layer.getBoundingClientRect();
      const boundaryRect = boundarySelector
        ? trigger.closest(boundarySelector)?.getBoundingClientRect()
        : null;
      const minimumLeft = boundaryRect
        ? Math.max(margin, boundaryRect.left + margin)
        : margin;
      const maximumLeft = boundaryRect
        ? Math.min(
          window.innerWidth - layerRect.width - margin,
          boundaryRect.right - layerRect.width - margin,
        )
        : window.innerWidth - layerRect.width - margin;
      const preferredLeft = align === "start"
        ? triggerRect.left
        : triggerRect.right - layerRect.width;
      const left = Math.min(
        maximumLeft,
        Math.max(minimumLeft, preferredLeft),
      );
      const roomBelow = window.innerHeight - triggerRect.bottom - margin;
      const opensAbove = roomBelow < layerRect.height + gap;
      const top = opensAbove
        ? Math.max(margin, triggerRect.top - layerRect.height - gap)
        : Math.min(
          window.innerHeight - layerRect.height - margin,
          triggerRect.bottom + gap,
        );

      setPosition({
        left,
        top,
        transformOrigin: `${opensAbove ? "bottom" : "top"} ${align === "start" ? "left" : "right"}`,
        visibility: "visible",
      });
    }

    const frame = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [align, boundarySelector, layerRef, open, triggerRef]);

  return position;
}
