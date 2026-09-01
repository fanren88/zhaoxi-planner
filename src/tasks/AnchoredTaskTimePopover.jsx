import { useRef } from "react";
import { createPortal } from "react-dom";
import { getSuggestedTaskTime, normalizeTaskTime } from "../data/taskTime.js";
import { useAnchoredPopover, useDismissiblePopover } from "../hooks/usePopovers.js";
import { TaskTimePicker } from "./TaskTimePicker.jsx";

export function AnchoredTaskTimePopover({
  align = "end",
  ariaLabel,
  containerRef,
  inputLabel,
  onChange,
  onClear,
  onClose,
  open,
  triggerRef,
  value,
}) {
  const layerRef = useRef(null);
  const normalizedTime = normalizeTaskTime(value);
  const suggestedTimeRef = useRef(getSuggestedTaskTime());
  const suggestedTime = suggestedTimeRef.current;
  const position = useAnchoredPopover(open, triggerRef, layerRef, align, ".day-panel");

  useDismissiblePopover(open, containerRef, onClose, layerRef);

  if (!open) return null;

  return createPortal(
    <div
      className="task-time-popover is-floating"
      ref={layerRef}
      role="dialog"
      aria-label={ariaLabel}
      style={position}
    >
      <header className="task-time-popover__header">
        <strong>具体时间</strong>
        <span className={normalizedTime ? "has-value" : ""}>
          {normalizedTime || `建议 ${suggestedTime}`}
        </span>
      </header>
      <TaskTimePicker
        autoFocus
        inputLabel={inputLabel}
        onChange={onChange}
        onClear={onClear}
        value={normalizedTime}
      />
    </div>,
    document.body,
  );
}
