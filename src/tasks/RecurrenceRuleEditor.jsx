import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconRepeat, IconX } from "@tabler/icons-react";
import { WEEKDAYS, formatDayLabel, parseKey } from "../data/dates.js";
import { recurrenceLabel } from "../data/recurrence.js";
import { useAnchoredPopover, useDismissiblePopover } from "../hooks/usePopovers.js";
import { RECURRENCE_OPTIONS } from "./recurrenceOptions.js";

export function RecurrenceRuleEditor({ dateKey, label, onSave, rule }) {
  const [open, setOpen] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [draft, setDraft] = useState(() => ({
    frequency: rule.frequency,
    weekdays: rule.weekdays || [],
    endsOn: rule.endsOn || "",
  }));
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const position = useAnchoredPopover(open, triggerRef, popoverRef);
  const currentWeekday = (() => {
    const day = parseKey(dateKey).getDay();
    return day === 0 ? 7 : day;
  })();
  const labelText = recurrenceLabel(rule);

  useDismissiblePopover(open, wrapRef, setOpen, popoverRef);

  useEffect(() => {
    if (open || !rendered) return undefined;
    const timer = window.setTimeout(() => setRendered(false), 280);
    return () => window.clearTimeout(timer);
  }, [open, rendered]);

  useEffect(() => {
    if (open) return;
    setDraft({
      frequency: rule.frequency,
      weekdays: rule.weekdays || [],
      endsOn: rule.endsOn || "",
    });
  }, [open, rule]);

  function showEditor() {
    if (open) {
      setOpen(false);
      return;
    }
    setDraft({
      frequency: rule.frequency,
      weekdays: rule.weekdays || [],
      endsOn: rule.endsOn || "",
    });
    setRendered(true);
    window.requestAnimationFrame(() => setOpen(true));
  }

  function setFrequency(frequency) {
    setDraft((current) => ({
      ...current,
      frequency,
      weekdays: frequency === "weekly" && !current.weekdays.length
        ? [currentWeekday]
        : current.weekdays,
    }));
  }

  function toggleWeekday(day) {
    setDraft((current) => {
      const weekdays = current.weekdays.includes(day)
        ? current.weekdays.filter((item) => item !== day)
        : [...current.weekdays, day].sort((left, right) => left - right);
      return weekdays.length ? { ...current, weekdays } : current;
    });
  }

  function saveChanges() {
    onSave({
      frequency: draft.frequency,
      weekdays: draft.frequency === "weekly" ? draft.weekdays : [],
      endsOn: draft.endsOn || undefined,
    });
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }

  return (
    <div className="recurrence-editor" ref={wrapRef}>
      <button
        aria-expanded={open}
        aria-label={`编辑重复规则：${labelText}`}
        className="task-recurrence-label is-editable"
        onClick={showEditor}
        ref={triggerRef}
        title={`${labelText}，点击编辑`}
        type="button"
      >
        <IconRepeat size={14} stroke={1.65} aria-hidden="true" />
        {labelText}
      </button>
      {rendered ? createPortal(
        <div
          aria-label={`编辑“${label}”的重复规则`}
          aria-modal="false"
          className={`recurrence-popover recurrence-edit-popover${open ? " is-open" : ""}`}
          ref={popoverRef}
          role="dialog"
          style={position}
        >
          <header className="recurrence-edit-popover__header">
            <strong>编辑重复规则</strong>
            <span>从 {formatDayLabel(dateKey)} 起生效，过去记录不变。</span>
          </header>
          <div className="recurrence-popover__options">
            {RECURRENCE_OPTIONS.filter((option) => option.id).map((option) => (
              <button
                aria-pressed={draft.frequency === option.id}
                className={draft.frequency === option.id ? "is-selected" : ""}
                key={option.id}
                onClick={() => setFrequency(option.id)}
                type="button"
              >
                <span>{option.label}</span>
                {draft.frequency === option.id
                  ? <IconCheck size={15} stroke={2} aria-hidden="true" />
                  : null}
              </button>
            ))}
          </div>
          {draft.frequency === "weekly" ? (
            <div className="recurrence-weekdays" role="group" aria-label="每周重复日">
              {WEEKDAYS.map((weekdayLabel, index) => {
                const day = index + 1;
                return (
                  <button
                    aria-label={`星期${weekdayLabel}`}
                    aria-pressed={draft.weekdays.includes(day)}
                    className={draft.weekdays.includes(day) ? "is-selected" : ""}
                    key={weekdayLabel}
                    onClick={() => toggleWeekday(day)}
                    type="button"
                  >{weekdayLabel}</button>
                );
              })}
            </div>
          ) : null}
          <label className="recurrence-end">
            <span>结束日期</span>
            <input
              aria-label="重复结束日期"
              min={dateKey}
              onChange={(event) => setDraft((current) => ({
                ...current,
                endsOn: event.target.value,
              }))}
              type="date"
              value={draft.endsOn}
            />
            {draft.endsOn ? (
              <button
                aria-label="清除结束日期"
                onClick={() => setDraft((current) => ({ ...current, endsOn: "" }))}
                type="button"
              >
                <IconX size={15} stroke={1.8} aria-hidden="true" />
              </button>
            ) : <small>永不结束</small>}
          </label>
          <footer className="recurrence-edit-popover__actions">
            <button className="is-secondary" onClick={() => setOpen(false)} type="button">取消</button>
            <button className="is-primary" onClick={saveChanges} type="button">保存</button>
          </footer>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
