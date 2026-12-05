import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconFlag, IconFlagFilled } from "@tabler/icons-react";
import { useAnchoredPopover, useDismissiblePopover } from "../hooks/usePopovers.js";
import { PRIORITY_LABELS, PRIORITY_VALUES } from "../data/priority.js";

export function PriorityPicker({ label, onChange, value = "" }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const position = useAnchoredPopover(open, triggerRef, popoverRef, "end", ".day-panel");
  const hasValue = PRIORITY_VALUES.includes(value);

  useDismissiblePopover(open, wrapRef, setOpen, popoverRef);

  function choosePriority(priority) {
    onChange(priority);
    setOpen(false);
  }

  return (
    <div className="priority-picker" ref={wrapRef}>
      <button
        aria-expanded={open}
        aria-label={`${hasValue ? "修改" : "设置"}任务优先级：${label}`}
        className={`priority-picker__trigger${hasValue ? ` has-value priority-${value}` : ""}`}
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        title={hasValue ? `优先级：${PRIORITY_LABELS[value]}` : "设置优先级"}
        type="button"
      >
        {hasValue
          ? <IconFlagFilled size={15} stroke={1.65} aria-hidden="true" />
          : <IconFlag size={15} stroke={1.65} aria-hidden="true" />}
      </button>
      {open ? createPortal(
        <div
          aria-label={`设置“${label}”的优先级`}
          className="priority-popover"
          ref={popoverRef}
          role="dialog"
          style={position}
        >
          <div className="priority-popover__options" role="listbox" aria-label="任务优先级">
            {PRIORITY_VALUES.map((priority) => (
              <button
                aria-selected={priority === value}
                className={priority === value ? "is-selected" : ""}
                key={priority}
                onClick={() => choosePriority(priority)}
                role="option"
                type="button"
              >
                <span className={`priority-option__flag priority-${priority}`}>
                  <IconFlagFilled size={14} stroke={1.65} aria-hidden="true" />
                </span>
                <span className="priority-option__label">{PRIORITY_LABELS[priority]}</span>
                {priority === value ? <IconCheck size={15} stroke={2} aria-hidden="true" /> : null}
              </button>
            ))}
            <button
              aria-selected={!hasValue}
              className={!hasValue ? "is-selected" : ""}
              onClick={() => choosePriority("")}
              role="option"
              type="button"
            >
              <span className="priority-option__flag">
                <IconFlag size={14} stroke={1.65} aria-hidden="true" />
              </span>
              <span className="priority-option__label">无优先级</span>
              {!hasValue ? <IconCheck size={15} stroke={2} aria-hidden="true" /> : null}
            </button>
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
