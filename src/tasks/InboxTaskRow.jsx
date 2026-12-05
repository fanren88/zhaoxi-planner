import { useEffect, useState } from "react";
import {
  IconCalendarEvent,
  IconCircle,
  IconNote,
  IconTrash,
} from "@tabler/icons-react";
import { offsetDateKey } from "../data/recurrence.js";
import { formatTargetDateLabel } from "../data/dates.js";
import { PriorityPicker } from "./PriorityPicker.jsx";

export function InboxTaskRow({
  categories,
  onDelete,
  onEdit,
  onNoteChange,
  onPriorityChange,
  onSchedule,
  onTargetDateChange,
  task,
  todayKey,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);
  const [detailOpen, setDetailOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState(task.note || "");

  useEffect(() => {
    if (!detailOpen) setNoteDraft(task.note || "");
  }, [detailOpen, task.note]);

  const targetDue = Boolean(task.targetDate && task.targetDate <= todayKey);

  function commitNote() {
    const nextNote = noteDraft.trim();
    if (nextNote !== (task.note || "")) onNoteChange?.(nextNote);
  }

  return (
    <div className={`inbox-task-row ${detailOpen ? "is-open" : ""}`}>
      <div className="inbox-task-row__main">
        <IconCircle size={18} stroke={1.35} aria-hidden="true" />
        {editing ? (
          <input
            aria-label={`编辑待办：${task.title}`}
            autoFocus
            onBlur={() => {
              const title = draft.trim();
              setEditing(false);
              if (title && title !== task.title) onEdit(title);
            }}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                setDraft(task.title);
                setEditing(false);
              }
            }}
            value={draft}
          />
        ) : (
          <button className="inbox-task-row__title" onClick={() => setEditing(true)} type="button">
            {task.title}
          </button>
        )}
        {task.note && !detailOpen ? (
          <span className="inbox-task-row__note-hint" title={task.note}>
            <IconNote size={13} stroke={1.6} aria-hidden="true" />
          </span>
        ) : null}
        {task.targetDate && onTargetDateChange ? (
          <button
            aria-label={`预定日期 ${formatTargetDateLabel(task.targetDate, todayKey)}，点击调整：${task.title}`}
            className={`inbox-task-row__target ${targetDue ? "is-due" : ""}`}
            onClick={() => setDetailOpen((current) => !current)}
            title={targetDue
              ? `已到预定日期（${formatTargetDateLabel(task.targetDate, todayKey)}），点击调整`
              : `预定日期 ${formatTargetDateLabel(task.targetDate, todayKey)}`}
            type="button"
          >
            <IconCalendarEvent size={12} stroke={1.7} aria-hidden="true" />
            {formatTargetDateLabel(task.targetDate, todayKey)}
          </button>
        ) : null}
        {onPriorityChange ? (
          <PriorityPicker
            label={task.title}
            onChange={onPriorityChange}
            value={task.priority}
          />
        ) : null}
        {task.categoryId ? (
          <span className="inbox-task-row__category">
            {categories.find((category) => category.id === task.categoryId)?.name}
          </span>
        ) : null}
        <div className="inbox-task-row__actions">
          <button onClick={() => onSchedule(todayKey)} type="button">今天</button>
          <button onClick={() => onSchedule(offsetDateKey(todayKey, 1))} type="button">明天</button>
          <label>
            <span className="sr-only">指定日期</span>
            <input
              aria-label={`安排“${task.title}”到指定日期`}
              onChange={(event) => event.target.value && onSchedule(event.target.value)}
              type="date"
            />
            <IconCalendarEvent size={16} stroke={1.55} aria-hidden="true" />
          </label>
          {onNoteChange ? (
            <button
              aria-expanded={detailOpen}
              aria-label={`备注与预定日期：${task.title}`}
              className={detailOpen ? "is-active" : ""}
              onClick={() => setDetailOpen((current) => !current)}
              title="备注与预定日期"
              type="button"
            >
              <IconNote size={15} stroke={1.6} aria-hidden="true" />
            </button>
          ) : null}
          <button aria-label={`删除待办：${task.title}`} onClick={onDelete} type="button">
            <IconTrash size={16} stroke={1.55} aria-hidden="true" />
          </button>
        </div>
      </div>
      {detailOpen ? (
        <div className="inbox-task-row__detail">
          <textarea
            aria-label={`待办备注：${task.title}`}
            onBlur={commitNote}
            onChange={(event) => setNoteDraft(event.target.value)}
            placeholder="为什么做、做到哪了…"
            rows={2}
            value={noteDraft}
          />
          {onTargetDateChange ? (
            <div className="inbox-task-row__detail-date">
              <label>
                <span>预定日期</span>
                <input
                  aria-label={`设置“${task.title}”的预定日期`}
                  onChange={(event) => {
                    if (!event.target.value) return;
                    onTargetDateChange(event.target.value);
                  }}
                  type="date"
                  value={task.targetDate || ""}
                />
              </label>
              {task.targetDate ? (
                <button
                  onClick={() => onTargetDateChange("")}
                  type="button"
                >清除</button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
