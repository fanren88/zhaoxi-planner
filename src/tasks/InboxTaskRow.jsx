import { useState } from "react";
import { IconCalendarEvent, IconCircle, IconTrash } from "@tabler/icons-react";
import { offsetDateKey } from "../data/recurrence.js";

export function InboxTaskRow({ categories, onDelete, onEdit, onSchedule, task, todayKey }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);
  return (
    <div className="inbox-task-row">
      <IconCircle size={18} stroke={1.35} aria-hidden="true" />
      {editing ? (
        <input
          aria-label={`编辑待安排任务：${task.title}`}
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
        <button aria-label={`删除待安排任务：${task.title}`} onClick={onDelete} type="button">
          <IconTrash size={16} stroke={1.55} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
