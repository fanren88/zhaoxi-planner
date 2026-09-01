import { useRef, useState } from "react";
import { IconCheck, IconRepeat, IconX } from "@tabler/icons-react";
import { WEEKDAYS, parseKey } from "../data/dates.js";
import { useDismissiblePopover } from "../hooks/usePopovers.js";
import { RECURRENCE_OPTIONS } from "./recurrenceOptions.js";

export function RecurrencePicker({ dateKey, onChange, value }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  useDismissiblePopover(open, wrapRef, setOpen);
  const current = value || { frequency: "", weekdays: [], endsOn: "" };
  const selected = RECURRENCE_OPTIONS.find((option) => option.id === current.frequency);
  const initialWeekday = (() => {
    const day = parseKey(dateKey).getDay();
    return day === 0 ? 7 : day;
  })();

  function setFrequency(frequency) {
    onChange({
      ...current,
      frequency,
      weekdays: frequency === "weekly" && !current.weekdays?.length
        ? [initialWeekday]
        : (current.weekdays || []),
    });
  }

  function toggleWeekday(day) {
    const weekdays = current.weekdays?.includes(day)
      ? current.weekdays.filter((item) => item !== day)
      : [...(current.weekdays || []), day].sort((left, right) => left - right);
    if (weekdays.length) onChange({ ...current, weekdays });
  }

  return (
    <div className="recurrence-picker" ref={wrapRef}>
      <button
        aria-expanded={open}
        aria-label={`重复：${selected?.label || "不重复"}`}
        className={`task-composer__repeat${current.frequency ? " has-value" : ""}`}
        onClick={() => setOpen((shown) => !shown)}
        title={selected?.label || "设置重复"}
        type="button"
      >
        <IconRepeat size={18} stroke={1.6} aria-hidden="true" />
        <span>{current.frequency ? selected?.label : "重复"}</span>
      </button>
      {open ? (
        <div className="recurrence-popover" role="dialog" aria-label="设置重复周期">
          <div className="recurrence-popover__options">
            {RECURRENCE_OPTIONS.map((option) => (
              <button
                aria-pressed={current.frequency === option.id}
                className={current.frequency === option.id ? "is-selected" : ""}
                key={option.id || "none"}
                onClick={() => setFrequency(option.id)}
                type="button"
              >
                <span>{option.label}</span>
                {current.frequency === option.id
                  ? <IconCheck size={15} stroke={2} aria-hidden="true" />
                  : null}
              </button>
            ))}
          </div>
          {current.frequency === "weekly" ? (
            <div className="recurrence-weekdays" role="group" aria-label="每周重复日">
              {WEEKDAYS.map((label, index) => {
                const day = index + 1;
                return (
                  <button
                    aria-pressed={current.weekdays?.includes(day)}
                    className={current.weekdays?.includes(day) ? "is-selected" : ""}
                    key={label}
                    onClick={() => toggleWeekday(day)}
                    type="button"
                  >{label}</button>
                );
              })}
            </div>
          ) : null}
          {current.frequency ? (
            <label className="recurrence-end">
              <span>结束日期</span>
              <input
                min={dateKey}
                onChange={(event) => onChange({ ...current, endsOn: event.target.value })}
                type="date"
                value={current.endsOn || ""}
              />
              {current.endsOn ? (
                <button
                  aria-label="清除结束日期"
                  onClick={() => onChange({ ...current, endsOn: "" })}
                  type="button"
                >
                  <IconX size={15} stroke={1.8} aria-hidden="true" />
                </button>
              ) : <small>永不结束</small>}
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
