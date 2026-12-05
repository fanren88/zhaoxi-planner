import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  IconCalendarEvent,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconCircleFilled,
  IconClock,
  IconFlagFilled,
  IconGripVertical,
  IconRepeat,
  IconTrash,
} from "@tabler/icons-react";
import { offsetDateKey } from "../data/recurrence.js";
import { normalizeTaskTime } from "../data/taskTime.js";
import { useAnchoredPopover, useDismissiblePopover } from "../hooks/usePopovers.js";
import { AnchoredTaskTimePopover } from "./AnchoredTaskTimePopover.jsx";
import { CategoryPicker } from "./CategoryPicker.jsx";
import { PriorityPicker } from "./PriorityPicker.jsx";
import { TaskTimePicker } from "./TaskTimePicker.jsx";
import { RecurrenceRuleEditor } from "./RecurrenceRuleEditor.jsx";

export function TaskCheck({
  categories = [],
  categoryId,
  completed,
  expandable = false,
  focused = false,
  id,
  label,
  onDelete,
  onEdit,
  onCategoryChange,
  onPriorityChange,
  onCreateCategory,
  onKeep,
  onMove,
  onRecurrenceChange,
  onReschedule,
  onTimeChange,
  onToggle,
  priority,
  recurrence,
  recurrenceRule,
  sourceDateKey,
  time,
  todayKey,
}) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(label);
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [rescheduleTimeOpen, setRescheduleTimeOpen] = useState(false);
  const [timeOpen, setTimeOpen] = useState(false);
  const inputRef = useRef(null);
  const shellRef = useRef(null);
  const rescheduleButtonRef = useRef(null);
  const reschedulePopoverRef = useRef(null);
  const rescheduleWrapRef = useRef(null);
  const timeButtonRef = useRef(null);
  const timeWrapRef = useRef(null);
  const normalizedTime = normalizeTaskTime(time);
  const selectedCategory = categories.find((category) => category.id === categoryId);
  const hasPriority = Boolean(priority);
  const reschedulePosition = useAnchoredPopover(
    rescheduleOpen,
    rescheduleButtonRef,
    reschedulePopoverRef,
  );
  useDismissiblePopover(
    rescheduleOpen,
    rescheduleWrapRef,
    setRescheduleOpen,
    reschedulePopoverRef,
  );

  useEffect(() => {
    if (!rescheduleOpen) setRescheduleTimeOpen(false);
  }, [rescheduleOpen]);

  useEffect(() => {
    if (!editing) setDraft(label);
  }, [editing, label]);

  useEffect(() => {
    if (focused) shellRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focused]);

  function startEditing() {
    if (!onEdit) return;
    setExpanded(false);
    setDraft(label);
    setEditing(true);
    window.requestAnimationFrame(() => inputRef.current?.select());
  }

  function handleTitleClick() {
    if (expandable) {
      setExpanded((current) => !current);
      return;
    }
    startEditing();
  }

  function finishEditing() {
    if (!editing) return;
    const nextLabel = draft.trim();
    setEditing(false);
    if (nextLabel && nextLabel !== label) onEdit(nextLabel);
    else setDraft(label);
  }

  function handleKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      finishEditing();
    }
    if (event.key === "Escape") {
      setDraft(label);
      setEditing(false);
    }
  }

  function handleDragStart(event) {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/zhaoxi-task-id", id);
    if (sourceDateKey) event.dataTransfer.setData("text/zhaoxi-task-date", sourceDateKey);
    event.currentTarget.classList.add("is-dragging");
  }

  function handleDragEnd(event) {
    event.currentTarget.classList.remove("is-dragging");
  }

  function handleDrop(event) {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData("text/zhaoxi-task-id");
    if (sourceId && sourceId !== id) onMove?.(sourceId, id);
  }

  return (
    <div
      className={`task-row-shell${focused ? " is-focused" : ""}`}
      draggable={Boolean(onMove) && !editing}
      onDragEnd={handleDragEnd}
      onDragOver={(event) => event.preventDefault()}
      onDragStart={handleDragStart}
      onDrop={handleDrop}
      ref={shellRef}
    >
      <span className="drag-handle" title={onMove ? "拖动排序" : undefined}>
        {onMove ? <IconGripVertical size={16} stroke={1.5} aria-hidden="true" /> : null}
      </span>
      <div className={`task-row ${completed ? "is-complete" : ""} ${normalizedTime ? "has-time-control" : ""} ${selectedCategory ? "has-category" : ""} ${hasPriority ? "has-priority" : ""} ${recurrence ? "has-recurrence" : ""}`}>
        <button
          aria-label={`${completed ? "标记为未完成" : "标记为已完成"}：${label}`}
          className="task-toggle-button"
          onClick={onToggle}
          type="button"
        >
          <span className="task-check" aria-hidden="true">
            {completed ? <IconCircleFilled size={20} stroke={1.5} /> : <IconCircle size={20} stroke={1.35} />}
            {completed ? <IconCheck className="task-tick" size={12} stroke={2.1} /> : null}
          </span>
        </button>
        {normalizedTime ? (
          <div className="task-time-wrap has-time" ref={timeWrapRef}>
            {onTimeChange ? (
              <button
                aria-expanded={timeOpen}
                aria-label={`${normalizedTime ? "修改" : "添加"}任务时间：${label}`}
                className="task-time-button"
                onClick={() => setTimeOpen((current) => !current)}
                ref={timeButtonRef}
                title={normalizedTime ? `时间 ${normalizedTime}，点击修改` : "添加具体时间"}
                type="button"
              >
                {normalizedTime}
              </button>
            ) : <span className="task-time-label">{normalizedTime}</span>}
            {onTimeChange ? (
              <AnchoredTaskTimePopover
                align="start"
                ariaLabel={`设置“${label}”的时间`}
                containerRef={timeWrapRef}
                inputLabel={`直接输入“${label}”的时间`}
                onChange={(nextTime) => {
                  onTimeChange(nextTime);
                  setTimeOpen(false);
                }}
                onClear={() => {
                  onTimeChange("");
                  setTimeOpen(false);
                }}
                onClose={setTimeOpen}
                open={timeOpen}
                triggerRef={timeButtonRef}
                value={normalizedTime}
              />
            ) : null}
          </div>
        ) : null}
        {editing ? (
          <input
            aria-label={`编辑任务：${label}`}
            className="task-title-input"
            onBlur={finishEditing}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            ref={inputRef}
            value={draft}
          />
        ) : (
          <button
            aria-expanded={expandable ? expanded : undefined}
            className={`task-title-button ${expanded ? "is-expanded" : ""}`}
            onClick={handleTitleClick}
            onDoubleClick={expandable ? startEditing : undefined}
            title={expandable
              ? `${expanded ? "点击收起" : "点击展开"}，双击编辑`
              : (onEdit ? "点击编辑" : undefined)}
            type="button"
          >{label}</button>
        )}
        {selectedCategory && onCategoryChange ? (
          <CategoryPicker
            categories={categories}
            label={label}
            onChange={onCategoryChange}
            onCreate={onCreateCategory}
            showLabel
            value={categoryId}
          />
        ) : null}
        {hasPriority && onPriorityChange ? (
          <PriorityPicker
            label={label}
            onChange={onPriorityChange}
            value={priority}
          />
        ) : hasPriority ? (
          <span className={`task-priority-label priority-${priority}`} title="任务优先级">
            <IconFlagFilled size={14} stroke={1.65} aria-hidden="true" />
          </span>
        ) : null}
        {recurrence && recurrenceRule && onRecurrenceChange ? (
          <RecurrenceRuleEditor
            dateKey={recurrenceRule.occurrenceDate || recurrenceRule.startsOn}
            label={label}
            onSave={onRecurrenceChange}
            rule={recurrenceRule}
          />
        ) : recurrence ? (
          <span className="task-recurrence-label" title={recurrence}>
            <IconRepeat size={14} stroke={1.65} aria-hidden="true" />
            {recurrence}
          </span>
        ) : null}
      </div>
      <div className="task-row-actions">
        {onCategoryChange && !selectedCategory ? (
          <CategoryPicker
            categories={categories}
            label={label}
            onChange={onCategoryChange}
            onCreate={onCreateCategory}
            value={categoryId}
          />
        ) : null}
        {onPriorityChange && !hasPriority ? (
          <PriorityPicker
            label={label}
            onChange={onPriorityChange}
            value=""
          />
        ) : null}
        {onReschedule ? (
          <div className="reschedule-wrap" ref={rescheduleWrapRef}>
            <button
              aria-expanded={rescheduleOpen}
              aria-label={`调整日期和时间：${label}`}
              className="reschedule-task-button"
              onClick={() => setRescheduleOpen((current) => !current)}
              ref={rescheduleButtonRef}
              title="调整日期和时间"
              type="button"
            >
              <IconCalendarEvent size={18} stroke={1.55} aria-hidden="true" />
            </button>
            {rescheduleOpen ? createPortal(
              <div
                className={`reschedule-popover ${onTimeChange ? "has-time-picker" : ""}`}
                ref={reschedulePopoverRef}
                role="dialog"
                aria-label={`调整“${label}”的日期`}
                style={reschedulePosition}
              >
                {onTimeChange && rescheduleTimeOpen ? (
                  <div className="reschedule-time-panel">
                    <button
                      aria-label="返回日期调整"
                      className="reschedule-time-back"
                      onClick={() => setRescheduleTimeOpen(false)}
                      type="button"
                    >
                      <IconChevronLeft size={16} stroke={1.6} aria-hidden="true" />
                      <span>具体时间</span>
                      <small className={normalizedTime ? "has-value" : ""}>
                        {normalizedTime || "未设置"}
                      </small>
                    </button>
                    <TaskTimePicker
                      autoFocus
                      inputLabel={`直接输入“${label}”的时间`}
                      onChange={(nextTime) => {
                        onTimeChange(nextTime);
                        setRescheduleOpen(false);
                      }}
                      onClear={() => {
                        onTimeChange("");
                        setRescheduleOpen(false);
                      }}
                      value={normalizedTime}
                    />
                  </div>
                ) : (
                  <>
                    <button onClick={() => { onReschedule(todayKey); setRescheduleOpen(false); }} type="button">移到今天</button>
                    <button onClick={() => { onReschedule(offsetDateKey(todayKey, 1)); setRescheduleOpen(false); }} type="button">移到明天</button>
                    {onKeep ? (
                      <button onClick={() => { onKeep(); setRescheduleOpen(false); }} type="button">保留原日期</button>
                    ) : null}
                    <label>
                      <span>选择日期</span>
                      <input
                        aria-label="选择新的任务日期"
                        onChange={(event) => {
                          if (!event.target.value) return;
                          onReschedule(event.target.value);
                          setRescheduleOpen(false);
                        }}
                        type="date"
                      />
                    </label>
                    {onTimeChange ? (
                      <button
                        aria-expanded={false}
                        className="reschedule-time-trigger"
                        onClick={() => setRescheduleTimeOpen(true)}
                        type="button"
                      >
                        <span>
                          <IconClock size={16} stroke={1.55} aria-hidden="true" />
                          具体时间
                        </span>
                        <span className={normalizedTime ? "has-value" : ""}>
                          {normalizedTime || "未设置"}
                          <IconChevronRight size={15} stroke={1.55} aria-hidden="true" />
                        </span>
                      </button>
                    ) : null}
                  </>
                )}
              </div>,
              document.body,
            ) : null}
          </div>
        ) : null}
        {onDelete ? (
          <button
            aria-label={`删除任务：${label}`}
            className="delete-task-button"
            onClick={onDelete}
            title="删除任务"
            type="button"
          >
            <IconTrash size={18} stroke={1.55} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
