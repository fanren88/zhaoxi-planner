import { useEffect, useRef, useState } from "react";
import { IconClock, IconX } from "@tabler/icons-react";
import {
  getSuggestedTaskTime,
  normalizeTaskTime,
  TASK_TIME_OPTIONS,
} from "../data/taskTime.js";

function getNearestHalfHour(value, fallbackTime = getSuggestedTaskTime()) {
  const normalizedTime = normalizeTaskTime(value);
  const [hour, minute] = (normalizedTime || fallbackTime).split(":").map(Number);
  const optionIndex = Math.min(
    TASK_TIME_OPTIONS.length - 1,
    Math.max(0, Math.round((hour * 60 + minute) / 30)),
  );
  return TASK_TIME_OPTIONS[optionIndex];
}

export function TaskTimePicker({
  autoFocus = false,
  compact = false,
  inputLabel = "直接输入任务时间",
  onChange,
  onClear,
  options = TASK_TIME_OPTIONS,
  value,
}) {
  const normalizedTime = normalizeTaskTime(value);
  const suggestedTimeRef = useRef(normalizedTime || getSuggestedTaskTime());
  const suggestedTime = suggestedTimeRef.current;
  const [draft, setDraft] = useState(normalizedTime || suggestedTime);
  const inputRef = useRef(null);
  const optionRefs = useRef(new Map());
  const scrollTarget = useRef(getNearestHalfHour(normalizedTime, suggestedTime));

  useEffect(() => {
    setDraft(normalizedTime || suggestedTime);
  }, [normalizedTime, suggestedTime]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      optionRefs.current.get(scrollTarget.current)?.scrollIntoView({
        block: "center",
        behavior: "auto",
      });
      if (autoFocus) inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [autoFocus]);

  function handleDraftChange(event) {
    const nextDraft = event.target.value;
    setDraft(nextDraft);
    const nextTime = normalizeTaskTime(nextDraft);
    if (nextTime) onChange(nextTime);
  }

  return (
    <div className={`time-picker ${compact ? "is-compact" : ""}`}>
      <div className="time-picker__options" role="listbox" aria-label="每 30 分钟的时间选项">
        {options.map((option) => {
          const selected = option === normalizedTime
            || (!normalizedTime && option === suggestedTime);
          return (
            <button
              aria-selected={selected}
              className={`time-picker__option ${selected ? "is-selected" : ""}`}
              key={option}
              onClick={() => onChange(option)}
              ref={(node) => {
                if (node) optionRefs.current.set(option, node);
                else optionRefs.current.delete(option);
              }}
              role="option"
              type="button"
            >
              {option}
            </button>
          );
        })}
      </div>
      <div className="time-picker__editor">
        <IconClock size={17} stroke={1.65} aria-hidden="true" />
        <input
          aria-invalid={Boolean(draft) && !normalizeTaskTime(draft)}
          aria-label={inputLabel}
          autoFocus={autoFocus}
          inputMode="numeric"
          maxLength={5}
          onBlur={() => {
            if (draft && !normalizeTaskTime(draft)) setDraft(normalizedTime);
          }}
          onChange={handleDraftChange}
          pattern="[0-2][0-9]:[0-5][0-9]"
          placeholder="HH:mm"
          ref={inputRef}
          type="text"
          value={draft}
        />
        {normalizedTime || draft ? (
          <button aria-label="清除时间" onClick={onClear} title="清除时间" type="button">
            <IconX size={16} stroke={1.6} aria-hidden="true" />
          </button>
        ) : <span aria-hidden="true" />}
      </div>
    </div>
  );
}
