import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  IconAdjustmentsHorizontal,
  IconArrowBackUp,
  IconArrowsVertical,
  IconBolt,
  IconCalendarEvent,
  IconCalendarMonth,
  IconChartBar,
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconCircle,
  IconCircleFilled,
  IconClock,
  IconCloudCheck,
  IconCloudOff,
  IconCommand,
  IconCornerDownLeft,
  IconDatabaseExport,
  IconDatabaseImport,
  IconDeviceDesktop,
  IconGripVertical,
  IconHistory,
  IconListDetails,
  IconMoon,
  IconPalette,
  IconPlus,
  IconRefresh,
  IconRepeat,
  IconSearch,
  IconSettings,
  IconShieldCheck,
  IconSun,
  IconTag,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  parsePlannerBackup,
  plannerBackupFileName,
  serializePlannerBackup,
  summarizePlannerSnapshot,
} from "./data/backup.js";
import {
  createCategoryRecord,
  deleteCategoryRecord,
  getCategoryReferenceCount,
  renameCategoryRecord,
  setDailyTaskCategory,
} from "./data/categories.js";
import { getCalendarListGroups } from "./data/calendarList.js";
import {
  DEFAULT_SETTINGS,
  initializePlannerData,
  isTauriRuntime,
  loadInitialPlannerData,
  persistPlannerData,
} from "./data/plannerStore.js";
import {
  buildPeriodDefinition,
  currentPeriodLabel,
  shiftPeriodDate,
  startOfWeek,
} from "./data/periods.js";
import {
  getPendingOverdueGroups,
  keepOverdueTask,
  movePendingOverdueTasks,
  rescheduleDailyTask,
  undoPendingOverdueMove,
} from "./data/overdueTasks.js";
import {
  changeLongTermGoalStatus,
  createLongTermGoal,
  reorderLongTermGoals,
  updateLongTermGoal,
} from "./data/goals.js";
import {
  activeTrashRecords,
  createDeletedRecord,
  restoreDeletedRecord,
  upsertDeletedRecord,
} from "./data/deletedRecords.js";
import {
  createInboxTask,
  scheduleAllInboxTasks,
  scheduleInboxTask,
} from "./data/inboxTasks.js";
import {
  addMonthsToDateKey,
  createRecurrenceRule,
  deleteRecurringSeriesFuture,
  materializeRecurrences,
  normalizeRecurrenceRule,
  recurrenceLabel,
  restoreRecurringSeries,
  splitRecurringSeries as splitRecurrenceSeriesPure,
} from "./data/recurrence.js";
import { useTaskNotifications } from "./notifications/useTaskNotifications.js";
import shortcutCatalog from "./data/shortcuts.json";
import {
  getSuggestedTaskTime,
  normalizeTaskTime,
  sortTasksByTime,
  TASK_TIME_OPTIONS,
} from "./data/taskTime.js";
import {
  getLocalDateKey,
  millisecondsUntilNextLocalDay,
} from "./data/currentDate.js";
import { getTaskStatistics } from "./data/statistics.js";
import { SearchOverlay } from "./search/SearchOverlay.jsx";
import { getICloudSyncPresentation } from "./sync/icloudSyncStatus.js";
import { useICloudSync } from "./sync/useICloudSync.js";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const MONTHS = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const CALENDAR_MODES = [
  { key: "week", label: "周" },
  { key: "month", label: "月" },
  { key: "year", label: "年" },
  { key: "list", label: "列表" },
  { key: "organizer", label: "整理" },
];

const initialTasks = {};

const initialPlans = {
  week: {},
  month: {},
  year: {},
};

const SAVE_STATUS_LABELS = {
  loading: "正在读取",
  saving: "正在保存",
  failed: "保存失败",
};

function getErrorMessage(error) {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "本地数据操作失败";
}

function downloadTextFile(fileName, contents) {
  const blob = new Blob([contents], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function pickBrowserBackupFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.oncancel = () => resolve(null);
    input.onerror = () => reject(new Error("无法选择备份文件"));
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (file.size > 25 * 1024 * 1024) {
        reject(new Error("备份文件超过 25 MB，无法导入"));
        return;
      }
      try {
        resolve({ fileName: file.name, contents: await file.text() });
      } catch {
        reject(new Error("无法读取备份文件"));
      }
    };
    input.click();
  });
}

function createTaskId(prefix) {
  const uniquePart = globalThis.crypto?.randomUUID?.() || Date.now();
  return `${prefix}-${uniquePart}`;
}

function reorderTasks(tasks, sourceId, targetId) {
  if (sourceId === targetId) return tasks;
  const sourceIndex = tasks.findIndex((task) => task.id === sourceId);
  const targetIndex = tasks.findIndex((task) => task.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0) return tasks;
  const reordered = [...tasks];
  const [movedTask] = reordered.splice(sourceIndex, 1);
  reordered.splice(targetIndex, 0, movedTask);
  return reordered;
}

function useTheme(theme) {
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const apply = () => {
      const resolved = theme === "auto" ? (media.matches ? "dark" : "light") : theme;
      root.dataset.theme = resolved;
    };

    apply();
    if (theme === "auto") {
      media.addEventListener("change", apply);
      return () => media.removeEventListener("change", apply);
    }
    return undefined;
  }, [theme]);
}

function usePlannerData() {
  const tauriRuntime = isTauriRuntime();
  const fallbackSnapshot = useMemo(() => ({
    categories: [],
    dailyTasks: initialTasks,
    dailyNotes: {},
    periodPlans: initialPlans,
    goals: [],
    recurrenceRules: [],
    inboxTasks: [],
    deletedRecords: [],
    settings: DEFAULT_SETTINGS,
  }), []);
  const initialSnapshot = useMemo(
    () => loadInitialPlannerData(fallbackSnapshot),
    [fallbackSnapshot],
  );
  const [tasksByDate, setTasksByDate] = useState(initialSnapshot.dailyTasks);
  const [categories, setCategories] = useState(initialSnapshot.categories || []);
  const [plans, setPlans] = useState(initialSnapshot.periodPlans);
  const [goals, setGoals] = useState(initialSnapshot.goals || []);
  const [recurrenceRules, setRecurrenceRules] = useState(initialSnapshot.recurrenceRules || []);
  const [inboxTasks, setInboxTasks] = useState(initialSnapshot.inboxTasks || []);
  const [deletedRecords, setDeletedRecords] = useState(initialSnapshot.deletedRecords || []);
  const [weekReviews, setWeekReviews] = useState(initialSnapshot.weekReviews || {});
  const [settings, setSettings] = useState(initialSnapshot.settings);
  const [saveStatus, setSaveStatus] = useState(tauriRuntime ? "loading" : "saved");
  const [saveError, setSaveError] = useState("");
  const [dataReady, setDataReady] = useState(!tauriRuntime);
  const readyRef = useRef(!tauriRuntime);
  const latestSnapshotRef = useRef(initialSnapshot);
  const dailyNotesRef = useRef(initialSnapshot.dailyNotes);
  const dirtyRef = useRef(false);
  const timerRef = useRef(null);
  const savePromiseRef = useRef(null);
  const closingRef = useRef(false);

  const saveNow = useCallback(async (force = false) => {
    if (!readyRef.current) return false;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (savePromiseRef.current) return savePromiseRef.current;

    const savePromise = (async () => {
      let shouldSave = force || dirtyRef.current;
      while (shouldSave) {
        const hadDirtyChanges = dirtyRef.current;
        dirtyRef.current = false;
        setSaveStatus("saving");
        try {
          await persistPlannerData(latestSnapshotRef.current);
          if (hadDirtyChanges) {
            window.dispatchEvent(new CustomEvent("zhaoxi:planner-saved"));
          }
        } catch (error) {
          dirtyRef.current = true;
          setSaveError(getErrorMessage(error));
          setSaveStatus("failed");
          return false;
        }
        shouldSave = dirtyRef.current;
      }
      setSaveError("");
      setSaveStatus("saved");
      return true;
    })();

    savePromiseRef.current = savePromise;
    try {
      return await savePromise;
    } finally {
      savePromiseRef.current = null;
    }
  }, []);

  const getPlannerSnapshot = useCallback(() => latestSnapshotRef.current, []);

  const restorePlannerSnapshot = useCallback(async (snapshot) => {
    if (savePromiseRef.current) await savePromiseRef.current;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    setSaveStatus("saving");
    try {
      await persistPlannerData(snapshot);
    } catch (error) {
      setSaveError(getErrorMessage(error));
      setSaveStatus("failed");
      return false;
    }

    latestSnapshotRef.current = snapshot;
    dailyNotesRef.current = snapshot.dailyNotes;
    dirtyRef.current = false;
    setCategories(snapshot.categories || []);
    setTasksByDate(snapshot.dailyTasks);
    setPlans(snapshot.periodPlans);
    setGoals(snapshot.goals || []);
    setRecurrenceRules(snapshot.recurrenceRules || []);
    setInboxTasks(snapshot.inboxTasks || []);
    setDeletedRecords(snapshot.deletedRecords || []);
    setWeekReviews(snapshot.weekReviews || {});
    setSettings(snapshot.settings);
    setSaveError("");
    setSaveStatus("saved");
    return true;
  }, []);

  useEffect(() => {
    if (!tauriRuntime) return undefined;
    let cancelled = false;

    initializePlannerData(fallbackSnapshot)
      .then((snapshot) => {
        if (cancelled) return;
        setCategories(snapshot.categories || []);
        setTasksByDate(snapshot.dailyTasks);
        dailyNotesRef.current = snapshot.dailyNotes;
        setPlans(snapshot.periodPlans);
        setGoals(snapshot.goals || []);
        setRecurrenceRules(snapshot.recurrenceRules || []);
        setInboxTasks(snapshot.inboxTasks || []);
        setDeletedRecords(snapshot.deletedRecords || []);
        setWeekReviews(snapshot.weekReviews || {});
        setSettings(snapshot.settings);
        readyRef.current = true;
        setDataReady(true);
        setSaveError("");
        setSaveStatus("saved");
      })
      .catch((error) => {
        if (cancelled) return;
        readyRef.current = false;
        setDataReady(false);
        setSaveError(getErrorMessage(error));
        setSaveStatus("failed");
      });

    return () => {
      cancelled = true;
    };
  }, [fallbackSnapshot, tauriRuntime]);

  useEffect(() => {
    latestSnapshotRef.current = {
      categories,
      dailyTasks: tasksByDate,
      dailyNotes: dailyNotesRef.current,
      periodPlans: plans,
      goals,
      recurrenceRules,
      inboxTasks,
      deletedRecords,
      weekReviews,
      settings,
    };
    if (!readyRef.current) return undefined;
    dirtyRef.current = true;
    setSaveStatus("saving");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => saveNow(), 250);

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [
    categories,
    deletedRecords,
    goals,
    inboxTasks,
    plans,
    recurrenceRules,
    saveNow,
    settings,
    tasksByDate,
    weekReviews,
  ]);

  useEffect(() => {
    if (!tauriRuntime) {
      const handleBeforeUnload = () => {
        if (readyRef.current && dirtyRef.current) {
          persistPlannerData(latestSnapshotRef.current);
        }
      };
      window.addEventListener("beforeunload", handleBeforeUnload);
      return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }

    let unlisten;
    let cancelled = false;
    const currentWindow = getCurrentWindow();
    currentWindow.onCloseRequested(async (event) => {
      if (closingRef.current) return;
      event.preventDefault();
      closingRef.current = true;
      try {
        const saved = await saveNow(true);
        if (saved) await currentWindow.hide();
      } finally {
        closingRef.current = false;
      }
    }).then((cleanup) => {
      if (cancelled) cleanup();
      else unlisten = cleanup;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [saveNow, tauriRuntime]);

  return {
    categories,
    getPlannerSnapshot,
    dataReady,
    goals,
    recurrenceRules,
    inboxTasks,
    deletedRecords,
    plans,
    saveError,
    saveStatus,
    settings,
    setGoals,
    setRecurrenceRules,
    setInboxTasks,
    setDeletedRecords,
    setCategories,
    setPlans,
    setSettings,
    setTasksByDate,
    setWeekReviews,
    tasksByDate,
    weekReviews,
    retrySave: () => saveNow(true),
    restorePlannerSnapshot,
    saveNow,
  };
}

function toKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
}

function formatDayLabel(dateKey) {
  const { date, weekday } = formatDay(parseKey(dateKey));
  return `${date} ${weekday}`;
}

function periodKeyToDate(period, periodKey) {
  if (period === "week") {
    const match = /^(\d{4})-W(\d{2})$/.exec(periodKey);
    if (!match) return new Date();
    const year = Number(match[1]);
    const week = Number(match[2]);
    const jan4 = new Date(year, 0, 4, 12);
    const jan4MondayOffset = (jan4.getDay() + 6) % 7;
    const week1Monday = new Date(jan4);
    week1Monday.setDate(jan4.getDate() - jan4MondayOffset);
    const target = new Date(week1Monday);
    target.setDate(week1Monday.getDate() + (week - 1) * 7);
    return target;
  }
  if (period === "month") {
    const [year, month] = periodKey.split("-").map(Number);
    return new Date(year, month - 1, 1, 12);
  }
  return new Date(Number(periodKey), 0, 1, 12);
}

function formatDay(date) {
  const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  return {
    date: `${date.getMonth() + 1}月${date.getDate()}日`,
    weekday: weekdays[date.getDay()],
  };
}

function buildCalendar(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const first = new Date(year, month, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - mondayOffset);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cellCount = mondayOffset + daysInMonth > 35 ? 42 : 35;

  return Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return {
      date,
      key: toKey(date),
      inMonth: date.getMonth() === month,
    };
  });
}

function buildWeek(selectedDate) {
  const mondayOffset = (selectedDate.getDay() + 6) % 7;
  const monday = new Date(selectedDate);
  monday.setDate(selectedDate.getDate() - mondayOffset);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return { date, key: toKey(date), inMonth: true };
  });
}

function formatWeekRange(cells) {
  const start = cells[0].date;
  const end = cells[6].date;
  if (start.getFullYear() !== end.getFullYear()) {
    return `${start.getFullYear()} · ${start.getMonth() + 1}月${start.getDate()}日—${end.getFullYear()} · ${end.getMonth() + 1}月${end.getDate()}日`;
  }
  if (start.getMonth() !== end.getMonth()) {
    return `${start.getFullYear()} · ${start.getMonth() + 1}月${start.getDate()}日—${end.getMonth() + 1}月${end.getDate()}日`;
  }
  return `${start.getFullYear()} · ${start.getMonth() + 1}月${start.getDate()}—${end.getDate()}日`;
}

function buildMiniMonth(year, monthIndex) {
  const first = new Date(year, monthIndex, 1);
  const mondayOffset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  return [
    ...Array.from({ length: mondayOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => new Date(year, monthIndex, index + 1)),
  ];
}

function offsetDateKey(dateKey, dayOffset) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day + dayOffset);
  return toKey(date);
}

function formatOverdueDateLabel(dateKey, todayKey) {
  const date = parseKey(dateKey);
  const dateLabel = `${date.getMonth() + 1}月${date.getDate()}日`;
  if (dateKey === offsetDateKey(todayKey, -1)) return `昨天 · ${dateLabel}`;
  if (dateKey >= offsetDateKey(todayKey, -7)) return `最近 7 天 · ${dateLabel}`;
  return `更早 · ${dateLabel}`;
}

function useCurrentDateKey() {
  const [todayKey, setTodayKey] = useState(() => getLocalDateKey());

  useEffect(() => {
    let midnightTimer;

    const scheduleMidnightRefresh = () => {
      if (midnightTimer) window.clearTimeout(midnightTimer);
      midnightTimer = window.setTimeout(() => {
        setTodayKey(getLocalDateKey());
        scheduleMidnightRefresh();
      }, millisecondsUntilNextLocalDay());
    };

    const refreshToday = () => {
      setTodayKey(getLocalDateKey());
      scheduleMidnightRefresh();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshToday();
    };

    scheduleMidnightRefresh();
    window.addEventListener("focus", refreshToday);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      if (midnightTimer) window.clearTimeout(midnightTimer);
      window.removeEventListener("focus", refreshToday);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return todayKey;
}

function SaveStatus({ className, error, onRetry, status }) {
  if (status === "saved") return null;

  const commonProps = {
    className,
    "data-state": status,
    title: error || undefined,
  };
  if (status === "failed") {
    return (
      <button {...commonProps} onClick={onRetry} role="alert" type="button">
        保存失败 · 重试
      </button>
    );
  }
  return <span {...commonProps}>{SAVE_STATUS_LABELS[status]}</span>;
}

function NavButton({ active, icon: Icon, label, onClick, hint }) {
  return (
    <button className={`nav-button ${active ? "is-active" : ""}`} onClick={onClick} type="button">
      <Icon size={24} stroke={1.55} aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
    </button>
  );
}

function useDismissiblePopover(open, containerRef, setOpen, layerRef = null) {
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

function useAnchoredPopover(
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

function getNearestHalfHour(value, fallbackTime = getSuggestedTaskTime()) {
  const normalizedTime = normalizeTaskTime(value);
  const [hour, minute] = (normalizedTime || fallbackTime).split(":").map(Number);
  const optionIndex = Math.min(
    TASK_TIME_OPTIONS.length - 1,
    Math.max(0, Math.round((hour * 60 + minute) / 30)),
  );
  return TASK_TIME_OPTIONS[optionIndex];
}

function TaskTimePicker({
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

function AnchoredTaskTimePopover({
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

function CategoryPicker({
  categories,
  label,
  onChange,
  onCreate,
  showLabel = false,
  value = "",
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const selectedCategory = categories.find((category) => category.id === value);

  useDismissiblePopover(open, wrapRef, setOpen);

  useEffect(() => {
    if (!open) {
      setDraft("");
      setError("");
    } else {
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  function chooseCategory(categoryId) {
    onChange(categoryId);
    setOpen(false);
  }

  function createCategory() {
    try {
      const category = onCreate(draft);
      onChange(category.id);
      setOpen(false);
    } catch (createError) {
      setError(getErrorMessage(createError));
      inputRef.current?.focus();
    }
  }

  function handleDraftKeyDown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      createCategory();
    }
  }

  return (
    <div className="category-picker" ref={wrapRef}>
      <button
        aria-expanded={open}
        aria-label={`${selectedCategory ? "修改" : "设置"}任务类别：${label}`}
        className={`category-picker__trigger${selectedCategory ? " has-value" : ""}${showLabel ? " shows-label" : ""}`}
        onClick={() => setOpen((current) => !current)}
        title={selectedCategory ? `类别：${selectedCategory.name}` : "设置类别"}
        type="button"
      >
        <IconTag size={showLabel ? 18 : 16} stroke={1.65} aria-hidden="true" />
        {showLabel ? <span>{selectedCategory?.name || "类别"}</span> : null}
      </button>
      {open ? (
        <div className="category-popover" role="dialog" aria-label={`设置“${label}”的类别`}>
          <div className="category-popover__options" role="listbox" aria-label="已有类别">
            <button
              aria-selected={!value}
              className={!value ? "is-selected" : ""}
              onClick={() => chooseCategory("")}
              role="option"
              type="button"
            >
              <span>无类别</span>
              {!value ? <IconCheck size={15} stroke={2} aria-hidden="true" /> : null}
            </button>
            {categories.map((category) => (
              <button
                aria-selected={category.id === value}
                className={category.id === value ? "is-selected" : ""}
                key={category.id}
                onClick={() => chooseCategory(category.id)}
                role="option"
                type="button"
              >
                <span>{category.name}</span>
                {category.id === value ? <IconCheck size={15} stroke={2} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
          <div className="category-popover__create">
            <input
              aria-invalid={Boolean(error)}
              aria-label="新建任务类别"
              maxLength={20}
              onChange={(event) => {
                setDraft(event.target.value);
                setError("");
              }}
              onKeyDown={handleDraftKeyDown}
              placeholder="新建类别"
              ref={inputRef}
              value={draft}
            />
            <button disabled={!draft.trim()} onClick={createCategory} type="button">新建</button>
          </div>
          {error ? <p className="category-popover__error" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function TaskCheck({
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
  onCreateCategory,
  onKeep,
  onMove,
  onRecurrenceChange,
  onReschedule,
  onTimeChange,
  onToggle,
  recurrence,
  recurrenceRule,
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
      <div className={`task-row ${completed ? "is-complete" : ""} ${normalizedTime ? "has-time-control" : ""} ${selectedCategory ? "has-category" : ""} ${recurrence ? "has-recurrence" : ""}`}>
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

function YearCalendarView({ monthDate, onOpenMonth, onSelectDate, selectedDate, showCompletedTasks, tasksByDate }) {
  const year = monthDate.getFullYear();
  const selectedKey = toKey(selectedDate);

  return (
    <div className="year-calendar-view" aria-label={`${year}年任务概览`}>
      {MONTHS.map((monthLabel, monthIndex) => {
        const prefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}-`;
        const monthTasks = Object.entries(tasksByDate)
          .filter(([dateKey]) => dateKey.startsWith(prefix))
          .flatMap(([, tasks]) => tasks);
        const completedCount = monthTasks.filter((task) => task.completed).length;
        const miniDays = buildMiniMonth(year, monthIndex);

        return (
          <section className="year-month-card" key={monthLabel}>
            <button className="year-month-heading" onClick={() => onOpenMonth(monthIndex)} type="button">
              <strong>{monthLabel}</strong>
              <span>{monthTasks.length ? `${completedCount}/${monthTasks.length} 完成` : "暂无任务"}</span>
            </button>
            <div className="mini-weekdays" aria-hidden="true">
              {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="mini-month-days">
              {miniDays.map((date, index) => {
                if (!date) return <span className="mini-day is-empty" key={`empty-${index}`} />;
                const dateKey = toKey(date);
                const tasks = tasksByDate[dateKey] || [];
                const visibleTasks = showCompletedTasks ? tasks : tasks.filter((task) => !task.completed);
                const allComplete = visibleTasks.length > 0 && visibleTasks.every((task) => task.completed);
                return (
                  <button
                    aria-label={`${year}年${monthIndex + 1}月${date.getDate()}日，${visibleTasks.length}项任务`}
                    className={`${visibleTasks.length ? "has-tasks" : ""} ${allComplete ? "is-complete" : ""} ${dateKey === selectedKey ? "is-selected" : ""}`}
                    key={dateKey}
                    onClick={() => onSelectDate(date)}
                    type="button"
                  >{date.getDate()}</button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function OrganizerView({
  categories,
  inboxTasks,
  onCategoryChangeTask,
  onCreateCategory,
  onDeleteInboxTask,
  onDeleteTask,
  onEditInboxTask,
  onEditTask,
  onKeepOverdue,
  onRecurrenceChange,
  onRescheduleTask,
  onScheduleInboxTask,
  onToggleTask,
  overdueGroups,
  recurrenceRules,
  todayKey,
}) {
  const recurrenceRuleMap = new Map(recurrenceRules.map((rule) => [rule.id, rule]));
  const overdueTotal = overdueGroups.reduce((total, [, tasks]) => total + tasks.length, 0);
  const hasContent = overdueTotal > 0 || inboxTasks.length > 0;

  return (
    <div className="organizer-view" aria-label="待整理任务">
      {!hasContent ? (
        <div className="calendar-list-empty">没有待整理的任务。</div>
      ) : (
        <>
          {overdueGroups.length ? (
            <section className="organizer-section" aria-label="过期未完成">
              <header className="organizer-section-heading">
                <strong>过期未完成</strong>
                <small>{overdueTotal} 项</small>
              </header>
              {overdueGroups.map(([dateKey, tasks]) => (
                <div className="organizer-date-group" key={dateKey}>
                  <span className="organizer-date">{formatOverdueDateLabel(dateKey, todayKey)}</span>
                  {tasks.map((task) => (
                    <TaskCheck
                      categories={categories}
                      categoryId={task.categoryId}
                      completed={false}
                      expandable
                      id={task.id}
                      key={task.id}
                      label={task.title}
                      onCategoryChange={(categoryId) => onCategoryChangeTask(dateKey, task.id, categoryId)}
                      onCreateCategory={onCreateCategory}
                      onDelete={() => onDeleteTask(dateKey, task.id)}
                      onEdit={(title) => onEditTask(dateKey, task.id, title)}
                      onKeep={() => onKeepOverdue(dateKey, task.id)}
                      onRecurrenceChange={(updates) => onRecurrenceChange(dateKey, task.id, updates)}
                      onReschedule={(targetDateKey) => onRescheduleTask(dateKey, task.id, targetDateKey)}
                      onTimeChange={(time) => onTimeChangeTask(dateKey, task.id, time)}
                      onToggle={() => onToggleTask(dateKey, task.id)}
                      recurrence={task.recurrenceId
                        ? recurrenceLabel(recurrenceRuleMap.get(task.recurrenceId))
                        : undefined}
                      recurrenceRule={task.recurrenceId
                        ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || dateKey }
                        : undefined}
                      time={task.time}
                      todayKey={todayKey}
                    />
                  ))}
                </div>
              ))}
            </section>
          ) : null}
          {inboxTasks.length ? (
            <section className="organizer-section" aria-label="待安排">
              <header className="organizer-section-heading">
                <strong>待安排</strong>
                <small>{inboxTasks.length} 项</small>
              </header>
              <div className="organizer-inbox-list">
                {inboxTasks.map((task) => (
                  <InboxTaskRow
                    categories={categories}
                    key={task.id}
                    onDelete={() => onDeleteInboxTask(task.id)}
                    onEdit={(title) => onEditInboxTask(task.id, title)}
                    onSchedule={(targetDateKey) => onScheduleInboxTask(task.id, targetDateKey)}
                    task={task}
                    todayKey={todayKey}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function ListCalendarView({
  categories,
  filter,
  monthDate,
  onCategoryChangeTask,
  onCreateCategory,
  onDeleteTask,
  onEditTask,
  onFilterChange,
  onMoveTask,
  onRecurrenceChange,
  onRescheduleTask,
  onSelectDate,
  onTimeChangeTask,
  onToggleTask,
  selectedDate,
  recurrenceRules,
  tasksByDate,
  todayKey,
}) {
  const groups = getCalendarListGroups({
    filter,
    monthDate,
    tasksByDate,
  });
  const selectedKey = toKey(selectedDate);
  const recurrenceRuleMap = new Map(recurrenceRules.map((rule) => [rule.id, rule]));
  const scopeLabel = `${monthDate.getFullYear()}年${monthDate.getMonth() + 1}月`;

  return (
    <div className="calendar-list-view" aria-label={`${monthDate.getFullYear()}年${monthDate.getMonth() + 1}月任务列表`}>
      <div className="calendar-list-toolbar">
        <p className="calendar-list-scope">
          <strong>{scopeLabel}</strong>
          <span>仅显示有任务的日期</span>
        </p>
        <div className="calendar-list-filter" role="group" aria-label="列表任务范围">
          <button
            aria-pressed={filter === "pending"}
            className={filter === "pending" ? "is-active" : ""}
            onClick={() => onFilterChange("pending")}
            type="button"
          >
            未完成
          </button>
          <button
            aria-pressed={filter === "all"}
            className={filter === "all" ? "is-active" : ""}
            onClick={() => onFilterChange("all")}
            type="button"
          >
            全部
          </button>
        </div>
      </div>

      {groups.length ? groups.map(([dateKey, tasks]) => {
        const [year, month, day] = dateKey.split("-").map(Number);
        const date = new Date(year, month - 1, day);
        const label = formatDay(date);
        return (
          <section className={`list-day-group ${dateKey === selectedKey ? "is-selected" : ""}`} key={dateKey}>
            <button className="list-day-heading" onClick={() => onSelectDate(date)} type="button">
              <strong>{label.date}</strong>
              <span>{label.weekday}</span>
              <small>{tasks.length} 项</small>
            </button>
            <div className="list-day-tasks">
              {tasks.map((task) => (
                <TaskCheck
                  categories={categories}
                  categoryId={task.categoryId}
                  completed={task.completed}
                  id={task.id}
                  key={task.id}
                  label={task.title}
                  onCategoryChange={(categoryId) => onCategoryChangeTask(dateKey, task.id, categoryId)}
                  onCreateCategory={onCreateCategory}
                  onDelete={() => onDeleteTask(dateKey, task.id)}
                  onEdit={(title) => onEditTask(dateKey, task.id, title)}
                  onMove={(sourceId, targetId) => onMoveTask(dateKey, sourceId, targetId)}
                  onRecurrenceChange={(updates) => onRecurrenceChange(dateKey, task.id, updates)}
                  onReschedule={(targetDateKey) => onRescheduleTask(dateKey, task.id, targetDateKey)}
                  onTimeChange={(time) => onTimeChangeTask(dateKey, task.id, time)}
                  onToggle={() => onToggleTask(dateKey, task.id)}
                  recurrence={task.recurrenceId
                    ? recurrenceLabel(recurrenceRuleMap.get(task.recurrenceId))
                    : undefined}
                  recurrenceRule={task.recurrenceId
                    ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || dateKey }
                    : undefined}
                  time={task.time}
                  todayKey={todayKey}
                />
              ))}
            </div>
          </section>
        );
      }) : (
        <div className="calendar-list-empty">
          {filter === "pending" ? "这个月没有未完成任务。" : "这个月还没有任务。"}
        </div>
      )}
    </div>
  );
}

const RECURRENCE_OPTIONS = [
  { id: "", label: "不重复" },
  { id: "daily", label: "每天" },
  { id: "weekdays", label: "每个工作日" },
  { id: "weekly", label: "每周" },
  { id: "monthly", label: "每月同一天" },
  { id: "yearly", label: "每年同一月日" },
];

function RecurrencePicker({ dateKey, onChange, value }) {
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

function RecurrenceRuleEditor({ dateKey, label, onSave, rule }) {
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

function InboxTaskRow({ categories, onDelete, onEdit, onSchedule, task, todayKey }) {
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

function CalendarView({
  categories,
  inboxTasks,
  pendingFocusTaskId,
  recurrenceRules,
  monthDate,
  selectedDate,
  tasksByDate,
  todayKey,
  onSelectDate,
  onMonthChange,
  onWeekChange,
  onJumpToMonth,
  onCategoryChangeTask,
  onClearPendingFocus,
  onCreateCategory,
  onDeleteTask,
  onEditTask,
  onKeepOverdue,
  onMoveTask,
  onMoveAllOverdue,
  onRecurrenceChange,
  onAddInboxTask,
  onDeleteInboxTask,
  onEditInboxTask,
  onScheduleAllInbox,
  onScheduleInboxTask,
  onRescheduleTask,
  onTimeChangeTask,
  onToday,
  onToggleTask,
  onAddTask,
  saveError,
  saveStatus,
  showCompletedTasks,
  onRetrySave,
}) {
  const monthCells = useMemo(() => buildCalendar(monthDate), [monthDate]);
  const weekCells = useMemo(() => buildWeek(selectedDate), [selectedDate]);
  const selectedKey = toKey(selectedDate);
  const selectedTasks = sortTasksByTime((tasksByDate[selectedKey] || []).filter(
    (task) => showCompletedTasks || !task.completed,
  ));
  const overdueGroups = useMemo(
    () => getPendingOverdueGroups(tasksByDate, todayKey)
      .map(([dateKey, tasks]) => [dateKey, sortTasksByTime(tasks)]),
    [tasksByDate, todayKey],
  );
  const overdueCount = overdueGroups.reduce((total, [, tasks]) => total + tasks.length, 0);
  const organizerCount = overdueCount + inboxTasks.length;
  const selectedLabel = formatDay(selectedDate);
  const recurrenceLabels = useMemo(
    () => new Map(recurrenceRules.map((rule) => [rule.id, recurrenceLabel(rule)])),
    [recurrenceRules],
  );
  const recurrenceRuleMap = useMemo(
    () => new Map(recurrenceRules.map((rule) => [rule.id, rule])),
    [recurrenceRules],
  );
  const inputRef = useRef(null);
  const collapsePanelButtonRef = useRef(null);
  const composerTimeButtonRef = useRef(null);
  const composerTimeWrapRef = useRef(null);
  const expandPanelButtonRef = useRef(null);
  const monthPickerWrapRef = useRef(null);
  const [draft, setDraft] = useState("");
  const [taskTime, setTaskTime] = useState("");
  const [taskCategoryId, setTaskCategoryId] = useState("");
  const [taskRecurrence, setTaskRecurrence] = useState({
    frequency: "",
    weekdays: [],
    endsOn: "",
  });
  const [inboxDraft, setInboxDraft] = useState("");
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(monthDate.getFullYear());
  const [calendarMode, setCalendarMode] = useState("month");
  const [listTaskFilter, setListTaskFilter] = useState("pending");
  const [dayPanelCollapsed, setDayPanelCollapsed] = useState(false);
  const [overdueOpen, setOverdueOpen] = useState(false);
  const cells = calendarMode === "week" ? weekCells : monthCells;
  const usesMonthPicker = calendarMode === "month" || calendarMode === "list";
  const viewAriaLabel = { week: "周历", month: "月历", year: "年历", list: "日历列表", organizer: "待整理视图" }[calendarMode];
  const previousLabel = { week: "上一周", month: "上个月", year: "上一年", list: "上个月" }[calendarMode];
  const nextLabel = { week: "下一周", month: "下个月", year: "下一年", list: "下个月" }[calendarMode];

  useDismissiblePopover(pickerOpen, monthPickerWrapRef, setPickerOpen);

  useEffect(() => {
    if (!pendingFocusTaskId) return undefined;
    const timer = window.setTimeout(() => {
      onClearPendingFocus?.();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [pendingFocusTaskId, onClearPendingFocus]);

  function togglePicker() {
    setPickerYear(monthDate.getFullYear());
    setPickerOpen((current) => !current);
  }

  function chooseMonth(monthIndex) {
    onJumpToMonth(pickerYear, monthIndex);
    setPickerOpen(false);
  }

  function changeVisiblePeriod(delta) {
    if (calendarMode === "week") onWeekChange(delta);
    else if (calendarMode === "year") onJumpToMonth(monthDate.getFullYear() + delta, 0);
    else onMonthChange(delta);
    setPickerOpen(false);
  }

  function openMonthFromYear(monthIndex) {
    onJumpToMonth(monthDate.getFullYear(), monthIndex);
    setCalendarMode("month");
  }

  function returnToToday() {
    onToday();
    setPickerOpen(false);
  }

  function collapseDayPanel() {
    setDayPanelCollapsed(true);
    window.requestAnimationFrame(() => expandPanelButtonRef.current?.focus());
  }

  function expandDayPanel() {
    setDayPanelCollapsed(false);
    window.requestAnimationFrame(() => collapsePanelButtonRef.current?.focus());
  }

  function submitTask(event) {
    event?.preventDefault();
    const title = draft.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }
    onAddTask(selectedKey, title, taskTime, taskCategoryId, taskRecurrence);
    setDraft("");
    setTaskTime("");
    setTaskCategoryId("");
    setTaskRecurrence({ frequency: "", weekdays: [], endsOn: "" });
    setTimePickerOpen(false);
    inputRef.current?.focus();
  }

  function submitTaskOnEnter(event) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submitTask();
  }

  return (
    <>
      <section
        className={`calendar-pane is-${calendarMode}-mode ${dayPanelCollapsed ? "is-day-panel-collapsed" : ""}`}
        aria-label={viewAriaLabel}
      >
        <header className="calendar-header">
          <div className="calendar-title-area">
            {usesMonthPicker ? (
              <div className="month-title-wrap" ref={monthPickerWrapRef}>
                <h1>
                  <button
                    aria-expanded={pickerOpen}
                    aria-haspopup="dialog"
                    className="month-title-button"
                    onClick={togglePicker}
                    type="button"
                  >
                    <span>{monthDate.getFullYear()}年{monthDate.getMonth() + 1}月</span>
                    <IconChevronDown size={23} stroke={1.45} aria-hidden="true" />
                  </button>
                </h1>

                {pickerOpen ? (
                  <div className="year-month-picker" role="dialog" aria-label="选择年份和月份">
                    <div className="picker-year-row">
                      <button aria-label="上一年" onClick={() => setPickerYear((year) => year - 1)} type="button">
                        <IconChevronLeft size={20} stroke={1.6} />
                      </button>
                      <label className="picker-year-input">
                        <input
                          aria-label="输入年份"
                          max="2100"
                          min="1900"
                          onChange={(event) => {
                            const nextYear = Number(event.target.value);
                            if (nextYear >= 1900 && nextYear <= 2100) setPickerYear(nextYear);
                          }}
                          type="number"
                          value={pickerYear}
                        />
                        <span>年</span>
                      </label>
                      <button aria-label="下一年" onClick={() => setPickerYear((year) => year + 1)} type="button">
                        <IconChevronRight size={20} stroke={1.6} />
                      </button>
                    </div>
                    <div className="picker-month-grid">
                      {MONTHS.map((label, monthIndex) => {
                        const isCurrent = pickerYear === monthDate.getFullYear() && monthIndex === monthDate.getMonth();
                        return (
                          <button
                            aria-label={`${pickerYear}年${monthIndex + 1}月`}
                            aria-pressed={isCurrent}
                            className={isCurrent ? "is-current" : ""}
                            key={label}
                            onClick={() => chooseMonth(monthIndex)}
                            type="button"
                          >{label}</button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : calendarMode === "organizer" ? (
              <h1>待整理</h1>
            ) : calendarMode === "week" ? (
              <h1 className="week-range-title">{formatWeekRange(weekCells)}</h1>
            ) : <h1>{monthDate.getFullYear()}年</h1>}

          </div>
          <div className="month-actions">
            {calendarMode === "organizer" ? (
              organizerCount ? (
                <button
                  className="today-button organizer-schedule-all"
                  onClick={() => {
                    onScheduleAllInbox();
                    onMoveAllOverdue();
                  }}
                  type="button"
                >全部安排到今天</button>
              ) : null
            ) : (
              <>
                <button className="icon-button" onClick={() => changeVisiblePeriod(-1)} aria-label={previousLabel} type="button">
                  <IconChevronLeft size={19} stroke={1.65} />
                </button>
                <button className="icon-button" onClick={() => changeVisiblePeriod(1)} aria-label={nextLabel} type="button">
                  <IconChevronRight size={19} stroke={1.65} />
                </button>
                <button className="today-button" onClick={returnToToday} type="button">今天</button>
              </>
            )}
            <SaveStatus
              className="save-status"
              error={saveError}
              onRetry={onRetrySave}
              status={saveStatus}
            />
            {dayPanelCollapsed ? (
              <button
                aria-label="展开右侧任务栏"
                className="icon-button day-panel-expand-button"
                onClick={expandDayPanel}
                ref={expandPanelButtonRef}
                title="展开右侧任务栏"
                type="button"
              >
                <IconChevronLeft size={19} stroke={1.65} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </header>

        <div className="calendar-view-toolbar">
          <div className="calendar-mode-switch" role="group" aria-label="日历视图">
            {CALENDAR_MODES.map((mode) => (
              <button
                aria-pressed={calendarMode === mode.key}
                className={calendarMode === mode.key ? "is-active" : ""}
                key={mode.key}
                onClick={() => { setCalendarMode(mode.key); setPickerOpen(false); }}
                type="button"
              >
                {mode.label}
                {mode.key === "organizer" && organizerCount ? (
                  <span className="mode-count" aria-label={`${organizerCount} 项待整理`}>{organizerCount}</span>
                ) : null}
              </button>
            ))}
          </div>
        </div>

        {calendarMode === "month" || calendarMode === "week" ? (
          <>
            <div className="weekday-row" aria-hidden="true">
              {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
            </div>

            <div className={`calendar-grid ${calendarMode === "week" ? "is-week-view" : ""} ${cells.length === 42 ? "is-six-weeks" : ""}`}>
              {cells.map((cell, cellIndex) => {
                const isSelected = cell.key === selectedKey;
                const isToday = cell.key === todayKey;
                const tasks = sortTasksByTime((tasksByDate[cell.key] || []).filter(
                  (task) => showCompletedTasks || !task.completed,
                ));
                return (
                  <button
                    className={`day-cell ${cell.inMonth ? "" : "is-outside"} ${isSelected ? "is-selected" : ""}`}
                    key={cell.key}
                    onClick={() => onSelectDate(cell.date)}
                    type="button"
                    aria-label={`${cell.date.getMonth() + 1}月${cell.date.getDate()}日`}
                  >
                    <span className="day-heading">
                      <span className={`day-number ${isToday ? "is-today" : ""}`}>{cell.date.getDate()}</span>
                      {calendarMode === "week" && (cellIndex === 0 || cell.date.getDate() === 1) ? (
                        <small>{cell.date.getMonth() + 1}月</small>
                      ) : null}
                    </span>
                    <span className="cell-tasks">
                      {(calendarMode === "month" && isSelected ? [] : tasks.slice(0, calendarMode === "week" ? 6 : 2)).map((task) => (
                        <span className={`cell-task ${task.completed ? "is-complete" : ""}`} key={task.id}>
                          <IconCircle size={8} stroke={1.8} aria-hidden="true" />
                          {normalizeTaskTime(task.time) ? (
                            <time className="cell-task__time">{normalizeTaskTime(task.time)}</time>
                          ) : null}
                          <span className="cell-task__title" title={task.title}>{task.title}</span>
                        </span>
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        {calendarMode === "year" ? (
          <YearCalendarView
            monthDate={monthDate}
            onOpenMonth={openMonthFromYear}
            onSelectDate={onSelectDate}
            selectedDate={selectedDate}
            showCompletedTasks={showCompletedTasks}
            tasksByDate={tasksByDate}
          />
        ) : null}

        {calendarMode === "organizer" ? (
          <OrganizerView
            categories={categories}
            inboxTasks={inboxTasks}
            onCategoryChangeTask={onCategoryChangeTask}
            onCreateCategory={onCreateCategory}
            onDeleteInboxTask={onDeleteInboxTask}
            onDeleteTask={onDeleteTask}
            onEditInboxTask={onEditInboxTask}
            onEditTask={onEditTask}
            onKeepOverdue={onKeepOverdue}
            onRecurrenceChange={onRecurrenceChange}
            onRescheduleTask={onRescheduleTask}
            onScheduleInboxTask={onScheduleInboxTask}
            onToggleTask={onToggleTask}
            overdueGroups={overdueGroups}
            recurrenceRules={recurrenceRules}
            todayKey={todayKey}
          />
        ) : null}

        {calendarMode === "list" ? (
          <ListCalendarView
            categories={categories}
            filter={listTaskFilter}
            monthDate={monthDate}
            onCategoryChangeTask={onCategoryChangeTask}
            onCreateCategory={onCreateCategory}
            onDeleteTask={onDeleteTask}
            onEditTask={onEditTask}
            onFilterChange={setListTaskFilter}
            onMoveTask={onMoveTask}
            onRecurrenceChange={onRecurrenceChange}
            onRescheduleTask={onRescheduleTask}
            onSelectDate={onSelectDate}
            onTimeChangeTask={onTimeChangeTask}
            onToggleTask={onToggleTask}
            selectedDate={selectedDate}
            recurrenceRules={recurrenceRules}
            tasksByDate={tasksByDate}
            todayKey={todayKey}
          />
        ) : null}
      </section>

      <aside
        aria-hidden={dayPanelCollapsed}
        aria-label="当日计划"
        className={`day-panel ${dayPanelCollapsed ? "is-collapsed" : ""}`}
      >
        <header className="day-panel-header">
          <h2>{selectedLabel.date}</h2>
          <span>{selectedLabel.weekday}</span>
          <button
            aria-label="折叠右侧任务栏"
            className="day-panel-collapse-button"
            onClick={collapseDayPanel}
            ref={collapsePanelButtonRef}
            title="折叠右侧任务栏"
            type="button"
          >
            <IconChevronRight size={18} stroke={1.65} aria-hidden="true" />
          </button>
        </header>

        {selectedKey === todayKey && organizerCount ? (
          <section className={`overdue-organizer ${overdueOpen ? "is-open" : ""}`}>
            <div className="overdue-heading">
              <button
                aria-expanded={overdueOpen}
                className="overdue-toggle"
                onClick={() => setOverdueOpen((current) => !current)}
                type="button"
              >
                <IconCalendarEvent size={17} stroke={1.5} aria-hidden="true" />
                <span>有 {organizerCount} 项待整理</span>
                <IconChevronDown size={16} stroke={1.5} aria-hidden="true" />
              </button>
              <button
                className="overdue-move-all"
                onClick={() => {
                  onScheduleAllInbox();
                  onMoveAllOverdue();
                }}
                type="button"
              >全部安排到今天</button>
            </div>
            {overdueOpen ? (
              <div className="overdue-groups">
                <div className="overdue-group inbox-group">
                  <div className="overdue-group__heading">
                    <span className="overdue-date">待安排</span>
                    <span>{inboxTasks.length} 项</span>
                  </div>
                  {inboxTasks.map((task) => (
                    <InboxTaskRow
                      categories={categories}
                      key={task.id}
                      onDelete={() => onDeleteInboxTask(task.id)}
                      onEdit={(title) => onEditInboxTask(task.id, title)}
                      onSchedule={(targetDateKey) => onScheduleInboxTask(task.id, targetDateKey)}
                      task={task}
                      todayKey={todayKey}
                    />
                  ))}
                  <form
                    className="inbox-inline-add"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const title = inboxDraft.trim();
                      if (!title) return;
                      onAddInboxTask(title);
                      setInboxDraft("");
                    }}
                  >
                    <IconPlus size={16} stroke={1.65} aria-hidden="true" />
                    <input
                      aria-label="添加待安排任务"
                      onChange={(event) => setInboxDraft(event.target.value)}
                      placeholder="添加待安排任务"
                      value={inboxDraft}
                    />
                  </form>
                </div>
                {overdueGroups.length ? (
                  <div className="overdue-section-label">过期未完成</div>
                ) : null}
                {overdueGroups.map(([dateKey, tasks]) => (
                  <div className="overdue-group" key={dateKey}>
                    <span className="overdue-date">{formatOverdueDateLabel(dateKey, todayKey)}</span>
                    {tasks.map((task) => (
                      <TaskCheck
                        categories={categories}
                        categoryId={task.categoryId}
                        completed={false}
                        expandable
                        id={task.id}
                        key={task.id}
                        label={task.title}
                        onCategoryChange={(categoryId) => onCategoryChangeTask(dateKey, task.id, categoryId)}
                        onCreateCategory={onCreateCategory}
                        onDelete={() => onDeleteTask(dateKey, task.id)}
                        onEdit={(title) => onEditTask(dateKey, task.id, title)}
                        onKeep={() => onKeepOverdue(dateKey, task.id)}
                        onRecurrenceChange={(updates) => onRecurrenceChange(dateKey, task.id, updates)}
                        onReschedule={(targetDateKey) => onRescheduleTask(dateKey, task.id, targetDateKey)}
                        onTimeChange={(time) => onTimeChangeTask(dateKey, task.id, time)}
                        onToggle={() => onToggleTask(dateKey, task.id)}
                        recurrence={recurrenceLabels.get(task.recurrenceId)}
                        recurrenceRule={task.recurrenceId
                          ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || dateKey }
                          : undefined}
                        time={task.time}
                        todayKey={todayKey}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="day-task-list">
          {selectedTasks.length ? selectedTasks.map((task) => (
            <TaskCheck
              categories={categories}
              categoryId={task.categoryId}
              completed={task.completed}
              expandable
              focused={pendingFocusTaskId === task.id}
              id={task.id}
              key={task.id}
              label={task.title}
              onCategoryChange={(categoryId) => onCategoryChangeTask(selectedKey, task.id, categoryId)}
              onCreateCategory={onCreateCategory}
              onDelete={() => onDeleteTask(selectedKey, task.id)}
              onEdit={(title) => onEditTask(selectedKey, task.id, title)}
              onMove={(sourceId, targetId) => onMoveTask(selectedKey, sourceId, targetId)}
              onRecurrenceChange={(updates) => onRecurrenceChange(selectedKey, task.id, updates)}
              onReschedule={(targetDateKey) => onRescheduleTask(selectedKey, task.id, targetDateKey)}
              onTimeChange={(time) => onTimeChangeTask(selectedKey, task.id, time)}
              onToggle={() => onToggleTask(selectedKey, task.id)}
              recurrence={recurrenceLabels.get(task.recurrenceId)}
              recurrenceRule={task.recurrenceId
                ? { ...recurrenceRuleMap.get(task.recurrenceId), occurrenceDate: task.occurrenceDate || selectedKey }
                : undefined}
              time={task.time}
              todayKey={todayKey}
            />
          )) : <p className="empty-copy">这一天还没有安排。</p>}
        </div>

        <form className="add-task-form" onSubmit={submitTask}>
          <button className="task-composer__add" type="submit" aria-label="添加当天任务">
            <IconPlus size={18} stroke={1.65} aria-hidden="true" />
          </button>
          <input
            className="task-composer__title"
            aria-label="新任务标题"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={submitTaskOnEnter}
            placeholder="添加任务"
            ref={inputRef}
            value={draft}
          />
          <div
            className={`task-composer__time-wrap ${taskTime ? "has-time" : ""}`}
            ref={composerTimeWrapRef}
          >
            <button
              aria-expanded={timePickerOpen}
              aria-label={taskTime ? `任务时间 ${taskTime}，点击修改` : "为任务添加具体时间"}
              className="task-composer__time"
              onClick={() => setTimePickerOpen((current) => !current)}
              ref={composerTimeButtonRef}
              title={taskTime ? `任务时间 ${taskTime}` : "添加具体时间"}
              type="button"
            >
              <IconClock size={18} stroke={1.55} aria-hidden="true" />
              <span>{taskTime || "时间"}</span>
            </button>
            <AnchoredTaskTimePopover
              ariaLabel="设置新任务时间"
              containerRef={composerTimeWrapRef}
              inputLabel="直接输入新任务时间"
              onChange={(nextTime) => {
                setTaskTime(nextTime);
                setTimePickerOpen(false);
              }}
              onClear={() => {
                setTaskTime("");
                setTimePickerOpen(false);
              }}
              onClose={setTimePickerOpen}
              open={timePickerOpen}
              triggerRef={composerTimeButtonRef}
              value={taskTime}
            />
          </div>
          <CategoryPicker
            categories={categories}
            label="新任务"
            onChange={setTaskCategoryId}
            onCreate={onCreateCategory}
            showLabel
            value={taskCategoryId}
          />
          <RecurrencePicker
            dateKey={selectedKey}
            onChange={setTaskRecurrence}
            value={taskRecurrence}
          />
        </form>
      </aside>
    </>
  );
}

function LongTermGoalsView({
  focusRequest,
  goals,
  onAdd,
  onDelete,
  onMove,
  onToggle,
  onUpdate,
}) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef(null);

  function submitGoal(event) {
    event.preventDefault();
    const title = draft.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }
    onAdd(title);
    setDraft("");
    inputRef.current?.focus();
  }

  return (
    <div className="long-term-goals">
      <div className="long-term-heading">
        <p className="eyebrow">没有截止日期</p>
        <h1>长期目标</h1>
        <p className="long-term-intro">
          记录未来想实现的事情。它们不会进入日历，也不会参与完成率统计。
        </p>
      </div>
      <form className="goal-add-form" onSubmit={submitGoal}>
        <IconPlus size={18} stroke={1.65} aria-hidden="true" />
        <input
          aria-label="新增长期目标"
          onChange={(event) => setDraft(event.target.value)}
          placeholder="记下一件未来想实现的事"
          ref={inputRef}
          value={draft}
        />
        <button type="submit">记录</button>
      </form>
      <div className="focus-list goal-list">
        {goals.length ? goals.map((goal) => (
          <TaskCheck
            completed={goal.status === "achieved"}
            focused={focusRequest?.goalId === goal.id}
            id={goal.id}
            key={goal.id}
            label={goal.title}
            onDelete={() => onDelete(goal.id)}
            onEdit={(title) => onUpdate(goal.id, { title })}
            onMove={onMove}
            onToggle={() => onToggle(goal.id)}
          />
        )) : (
          <div className="goal-empty">
            <p>还没有长期目标。</p>
            <span>先记录下来，不需要现在就决定什么时候完成。</span>
          </div>
        )}
      </div>
    </div>
  );
}

function planHasContent(storedPlan) {
  return Boolean(
    storedPlan?.note?.trim()
    || storedPlan?.tasks?.length,
  );
}

function PeriodNavigator({
  anchor,
  containerRef,
  currentPeriodKey,
  onClose,
  onSelect,
  open,
  period,
  plans,
  triggerRef,
}) {
  const layerRef = useRef(null);
  const [contentOnly, setContentOnly] = useState(false);
  const [navigatorYear, setNavigatorYear] = useState(anchor.getFullYear());
  const [navigatorMonth, setNavigatorMonth] = useState(anchor.getMonth());
  const position = useAnchoredPopover(
    open,
    triggerRef,
    layerRef,
    "start",
    ".plan-page",
  );

  useDismissiblePopover(open, containerRef, onClose, layerRef);

  useEffect(() => {
    if (!open) return;
    setNavigatorYear(anchor.getFullYear());
    setNavigatorMonth(anchor.getMonth());
  }, [anchor, open, period]);

  if (!open) return null;

  const periodPlans = plans[period] || {};
  const existingEntries = Object.entries(periodPlans)
    .filter(([, storedPlan]) => planHasContent(storedPlan))
    .map(([periodKey, storedPlan]) => {
      const date = periodKeyToDate(period, periodKey);
      return {
        date,
        definition: buildPeriodDefinition(period, date),
        periodKey,
        storedPlan,
      };
    })
    .sort((left, right) => right.date - left.date);

  const dataYears = Object.keys(periodPlans)
    .map((periodKey) => periodKeyToDate(period, periodKey).getFullYear())
    .filter(Number.isFinite);
  const minimumYear = Math.min(new Date().getFullYear() - 8, navigatorYear - 4, ...dataYears);
  const maximumYear = Math.max(new Date().getFullYear() + 8, navigatorYear + 4, ...dataYears);
  const yearOptions = Array.from(
    { length: maximumYear - minimumYear + 1 },
    (_, index) => minimumYear + index,
  );

  const monthDate = new Date(navigatorYear, navigatorMonth, 1, 12);
  const weekRows = buildCalendar(monthDate).reduce((rows, cell, index) => {
    if (index % 7 === 0) rows.push([]);
    rows.at(-1).push(cell);
    return rows;
  }, []);
  const yearGridStart = Math.floor(navigatorYear / 12) * 12;

  function chooseDate(date) {
    onSelect(date);
    onClose(false);
  }

  function changeNavigatorMonth(delta) {
    const next = new Date(navigatorYear, navigatorMonth + delta, 1, 12);
    setNavigatorYear(next.getFullYear());
    setNavigatorMonth(next.getMonth());
  }

  function renderExistingPlans() {
    if (!existingEntries.length) {
      return (
        <div className="period-navigator__empty">
          还没有保存过{period === "week" ? "周" : period === "month" ? "月" : "年"}计划。
        </div>
      );
    }
    return (
      <div className="period-navigator__content-list">
        {existingEntries.map(({ date, definition, periodKey, storedPlan }) => {
          const taskCount = storedPlan.tasks?.length || 0;
          return (
            <button
              className={periodKey === currentPeriodKey ? "is-current" : ""}
              key={periodKey}
              onClick={() => chooseDate(date)}
              type="button"
            >
              <span>
                <strong>{definition.title}</strong>
                <small>{definition.range}</small>
              </span>
              <em>
                {taskCount ? `${taskCount} 项` : "有说明"}
              </em>
            </button>
          );
        })}
      </div>
    );
  }

  function renderWeekPicker() {
    return (
      <>
        <div className="period-navigator__date-controls">
          <button aria-label="上个月" onClick={() => changeNavigatorMonth(-1)} type="button">
            <IconChevronLeft size={16} stroke={1.65} aria-hidden="true" />
          </button>
          <div>
            <select
              aria-label="选择年份"
              onChange={(event) => setNavigatorYear(Number(event.target.value))}
              value={navigatorYear}
            >
              {yearOptions.map((year) => <option key={year} value={year}>{year}年</option>)}
            </select>
            <select
              aria-label="选择月份"
              onChange={(event) => setNavigatorMonth(Number(event.target.value))}
              value={navigatorMonth}
            >
              {MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
            </select>
          </div>
          <button aria-label="下个月" onClick={() => changeNavigatorMonth(1)} type="button">
            <IconChevronRight size={16} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
        <div className="period-week-picker">
          <div className="period-week-picker__weekdays" aria-hidden="true">
            <span>周</span>
            {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
          </div>
          {weekRows.map((cells) => {
            const weekDefinition = buildPeriodDefinition("week", cells[0].date);
            const storedPlan = plans.week?.[weekDefinition.periodKey];
            const isCurrent = weekDefinition.periodKey === currentPeriodKey;
            return (
              <button
                aria-label={`${weekDefinition.title}，${weekDefinition.range}`}
                className={`${isCurrent ? "is-current" : ""}${planHasContent(storedPlan) ? " has-content" : ""}`}
                key={weekDefinition.periodKey}
                onClick={() => chooseDate(cells[0].date)}
                type="button"
              >
                <strong>{weekDefinition.title.replaceAll(" ", "").replace("第", "").replace("周", "")}</strong>
                {cells.map((cell) => (
                  <span className={cell.inMonth ? "" : "is-outside"} key={cell.key}>
                    {cell.date.getDate()}
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  function renderMonthPicker() {
    return (
      <>
        <div className="period-navigator__range-controls">
          <button aria-label="上一年" onClick={() => setNavigatorYear((year) => year - 1)} type="button">
            <IconChevronLeft size={16} stroke={1.65} aria-hidden="true" />
          </button>
          <select
            aria-label="选择年份"
            onChange={(event) => setNavigatorYear(Number(event.target.value))}
            value={navigatorYear}
          >
            {yearOptions.map((year) => <option key={year} value={year}>{year}年</option>)}
          </select>
          <button aria-label="下一年" onClick={() => setNavigatorYear((year) => year + 1)} type="button">
            <IconChevronRight size={16} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
        <div className="period-month-picker">
          {MONTHS.map((month, monthIndex) => {
            const date = new Date(navigatorYear, monthIndex, 1, 12);
            const definition = buildPeriodDefinition("month", date);
            const storedPlan = plans.month?.[definition.periodKey];
            return (
              <button
                className={`${definition.periodKey === currentPeriodKey ? "is-current" : ""}${planHasContent(storedPlan) ? " has-content" : ""}`}
                key={month}
                onClick={() => chooseDate(date)}
                type="button"
              >
                {month}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  function renderYearPicker() {
    return (
      <>
        <div className="period-navigator__range-controls">
          <button aria-label="前十二年" onClick={() => setNavigatorYear((year) => year - 12)} type="button">
            <IconChevronLeft size={16} stroke={1.65} aria-hidden="true" />
          </button>
          <strong>{yearGridStart}—{yearGridStart + 11}</strong>
          <button aria-label="后十二年" onClick={() => setNavigatorYear((year) => year + 12)} type="button">
            <IconChevronRight size={16} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
        <div className="period-year-picker">
          {Array.from({ length: 12 }, (_, index) => yearGridStart + index).map((year) => {
            const date = new Date(year, 0, 1, 12);
            const definition = buildPeriodDefinition("year", date);
            const storedPlan = plans.year?.[definition.periodKey];
            return (
              <button
                className={`${definition.periodKey === currentPeriodKey ? "is-current" : ""}${planHasContent(storedPlan) ? " has-content" : ""}`}
                key={year}
                onClick={() => chooseDate(date)}
                type="button"
              >
                {year}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  return createPortal(
    <div
      aria-label={`选择${period === "week" ? "周" : period === "month" ? "月" : "年"}计划周期`}
      className="period-navigator"
      ref={layerRef}
      role="dialog"
      style={position}
    >
      <div className="period-navigator__modes" role="group" aria-label="周期显示范围">
        <button
          aria-pressed={!contentOnly}
          className={!contentOnly ? "is-active" : ""}
          onClick={() => setContentOnly(false)}
          type="button"
        >
          全部周期
        </button>
        <button
          aria-pressed={contentOnly}
          className={contentOnly ? "is-active" : ""}
          onClick={() => setContentOnly(true)}
          type="button"
        >
          已有计划
        </button>
      </div>
      {contentOnly
        ? renderExistingPlans()
        : period === "week"
          ? renderWeekPicker()
          : period === "month"
            ? renderMonthPicker()
            : renderYearPicker()}
    </div>,
    document.body,
  );
}

function PlanView({
  goals,
  onAddGoal,
  onAddTask,
  onDeleteGoal,
  onDeleteTask,
  onEditGoal,
  onEditTask,
  onMoveGoal,
  onMoveTask,
  onNoteChange,
  onToggleGoal,
  onToggleTask,
  plans,
  onRetrySave,
  saveError,
  saveStatus,
  showCompletedTasks,
  focusRequest,
}) {
  const [period, setPeriod] = useState("week");
  const [anchors, setAnchors] = useState(() => {
    const today = new Date();
    return { week: today, month: today, year: today };
  });
  const [draft, setDraft] = useState("");
  const [periodNavigatorOpen, setPeriodNavigatorOpen] = useState(false);
  const inputRef = useRef(null);
  const periodNavigatorWrapRef = useRef(null);
  const periodTriggerRef = useRef(null);
  const isLongTerm = period === "long-term";
  const definition = isLongTerm ? null : buildPeriodDefinition(period, anchors[period]);
  const storedPlan = definition ? plans[period]?.[definition.periodKey] : null;
  const plan = definition ? {
    ...definition,
    ...storedPlan,
    periodKey: definition.periodKey,
    title: definition.title,
    range: definition.range,
    note: storedPlan?.note || "",
    tasks: storedPlan?.tasks || [],
  } : null;

  useEffect(() => {
    setDraft("");
    setPeriodNavigatorOpen(false);
  }, [period, plan?.periodKey]);

  useEffect(() => {
    if (!focusRequest) return;
    setPeriod(focusRequest.period);
    if (focusRequest.period === "long-term") return;
    setAnchors((current) => ({
      ...current,
      [focusRequest.period]: periodKeyToDate(focusRequest.period, focusRequest.periodKey),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.nonce]);

  function changePeriod(delta) {
    setAnchors((current) => ({
      ...current,
      [period]: shiftPeriodDate(period, current[period], delta),
    }));
  }

  function returnToCurrentPeriod() {
    setAnchors((current) => ({ ...current, [period]: new Date() }));
  }

  function selectPeriod(date) {
    setAnchors((current) => ({ ...current, [period]: date }));
  }

  function submitTask(event) {
    event?.preventDefault();
    const title = draft.trim();
    if (!title) {
      inputRef.current?.focus();
      return;
    }
    onAddTask(period, plan, title);
    setDraft("");
    inputRef.current?.focus();
  }

  function submitTaskOnEnter(event) {
    if (event.key !== "Enter") return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    submitTask();
  }

  return (
    <section className="focus-page plan-page">
      <div className="plan-toolbar">
        <div className="period-tabs" aria-label="计划周期">
          {[{ key: "week", label: "周" }, { key: "month", label: "月" }, { key: "year", label: "年" }, { key: "long-term", label: "长期" }].map((item) => (
            <button
              className={period === item.key ? "is-active" : ""}
              key={item.key}
              onClick={() => setPeriod(item.key)}
              type="button"
            >{item.label}</button>
          ))}
        </div>
        <SaveStatus
          className="plan-save-status"
          error={saveError}
          onRetry={onRetrySave}
          status={saveStatus}
        />
      </div>
      {isLongTerm ? (
        <LongTermGoalsView
          focusRequest={focusRequest}
          goals={goals}
          onAdd={onAddGoal}
          onDelete={onDeleteGoal}
          onMove={onMoveGoal}
          onToggle={onToggleGoal}
          onUpdate={onEditGoal}
        />
      ) : (
        <>
          <div className="plan-heading-row">
            <div className="plan-heading-copy" ref={periodNavigatorWrapRef}>
              <p className="eyebrow">{plan.range}</p>
              <h1>
                <button
                  aria-expanded={periodNavigatorOpen}
                  className="plan-period-trigger"
                  onClick={() => setPeriodNavigatorOpen((current) => !current)}
                  ref={periodTriggerRef}
                  type="button"
                >
                  {plan.title}
                  <IconChevronDown size={22} stroke={1.55} aria-hidden="true" />
                </button>
              </h1>
              <PeriodNavigator
                anchor={anchors[period]}
                containerRef={periodNavigatorWrapRef}
                currentPeriodKey={plan.periodKey}
                onClose={setPeriodNavigatorOpen}
                onSelect={selectPeriod}
                open={periodNavigatorOpen}
                period={period}
                plans={plans}
                triggerRef={periodTriggerRef}
              />
            </div>
            <div className="plan-period-actions">
              <button className="icon-button" onClick={() => changePeriod(-1)} aria-label={`上一个${period === "week" ? "周" : period === "month" ? "月" : "年"}`} type="button">
                <IconChevronLeft size={19} stroke={1.65} />
              </button>
              <button className="icon-button" onClick={() => changePeriod(1)} aria-label={`下一个${period === "week" ? "周" : period === "month" ? "月" : "年"}`} type="button">
                <IconChevronRight size={19} stroke={1.65} />
              </button>
              <button className="today-button" onClick={returnToCurrentPeriod} type="button">
                {currentPeriodLabel(period)}
              </button>
            </div>
          </div>
          <textarea
            className="plan-note"
            onChange={(event) => onNoteChange(period, plan, event.target.value)}
            placeholder="写下这个周期最重要的想法…"
            value={plan.note}
            aria-label={`${plan.title}计划说明`}
          />
          <div className="focus-list plan-list">
            {plan.tasks.filter((task) => showCompletedTasks || !task.completed).length
              ? plan.tasks.filter((task) => showCompletedTasks || !task.completed).map((task) => (
              <TaskCheck
                completed={task.completed}
                id={task.id}
                key={task.id}
                label={task.title}
                onDelete={() => onDeleteTask(period, plan, task.id)}
                onEdit={(title) => onEditTask(period, plan, task.id, title)}
                onMove={(sourceId, targetId) => onMoveTask(period, plan, sourceId, targetId)}
                onToggle={() => onToggleTask(period, plan, task.id)}
              />
            )) : <p className="plan-empty-copy">这个周期还没有要显示的任务。</p>}
          </div>
          <form className="add-task-form plan-add-task" onSubmit={submitTask}>
            <button className="task-composer__add" type="submit" aria-label={`向${plan.title}添加任务`}>
              <IconPlus size={18} stroke={1.65} aria-hidden="true" />
            </button>
            <input
              aria-label={`${plan.title}新任务标题`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={submitTaskOnEnter}
              placeholder="添加任务"
              ref={inputRef}
              value={draft}
            />
          </form>
        </>
      )}
    </section>
  );
}

function ReviewSection({ title, empty, children }) {
  const hasChildren = Array.isArray(children)
    ? children.flat(Infinity).some(Boolean)
    : Boolean(children);
  return (
    <div className="review-section">
      <h2 className="review-section__title">{title}</h2>
      <div className="review-panel">
        {hasChildren ? children : <p className="review-empty">{empty}</p>}
      </div>
    </div>
  );
}

function ReviewView({
  tasksByDate,
  plans,
  weekReviews,
  onUpdateReview,
  saveStatus,
  saveError,
  onRetrySave,
}) {
  const [anchor, setAnchor] = useState(() => new Date());
  const definition = buildPeriodDefinition("week", anchor);
  const periodKey = definition.periodKey;

  const weekTasks = useMemo(() => {
    const start = startOfWeek(anchor);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const key = toKey(d);
      for (const t of tasksByDate[key] || []) {
        out.push({ ...t, dateKey: key, weekday: WEEKDAYS[i] });
      }
    }
    return out;
  }, [anchor, tasksByDate]);

  const planTasks = plans.week?.[periodKey]?.tasks || [];
  const reviewText = weekReviews[periodKey] || "";

  function changeWeek(delta) {
    setAnchor((current) => shiftPeriodDate("week", current, delta));
  }
  function returnToCurrentWeek() {
    setAnchor(new Date());
  }

  const planPendingTasks = planTasks.filter((t) => !t.completed);
  const planDoneTasks = planTasks.filter((t) => t.completed);
  const weekDoneTasks = weekTasks.filter((t) => t.completed);
  const weekPendingTasks = weekTasks.filter((t) => !t.completed);

  return (
    <section className="focus-page review-page">
      <div className="plan-heading-row">
        <div>
          <p className="eyebrow">{definition.range}</p>
          <h1>{definition.title} 回顾</h1>
        </div>
        <div className="plan-period-actions">
          <SaveStatus
            className="plan-save-status"
            error={saveError}
            onRetry={onRetrySave}
            status={saveStatus}
          />
          <button className="icon-button" onClick={() => changeWeek(-1)} aria-label="上一周" type="button">
            <IconChevronLeft size={19} stroke={1.65} />
          </button>
          <button className="icon-button" onClick={() => changeWeek(1)} aria-label="下一周" type="button">
            <IconChevronRight size={19} stroke={1.65} />
          </button>
          <button className="today-button" onClick={returnToCurrentWeek} type="button">
            本周
          </button>
        </div>
      </div>

      <ReviewSection title="周计划完成情况" empty="本周还没有周计划任务。">
        {planPendingTasks.map((task) => (
          <div className="review-task" key={task.id}>
            <IconCircle size={16} stroke={1.5} aria-hidden="true" />
            <span>{task.title}</span>
          </div>
        ))}
        {planDoneTasks.length > 0 && planPendingTasks.length > 0 ? (
          <p className="review-group-label">已完成</p>
        ) : null}
        {planDoneTasks.map((task) => (
          <div className="review-task is-done" key={task.id}>
            <IconCheck size={16} stroke={1.7} aria-hidden="true" />
            <span>{task.title}</span>
          </div>
        ))}
      </ReviewSection>

      <ReviewSection title="本周日任务" empty="本周还没有日任务。">
        {weekDoneTasks.length > 0 ? (
          <>
            <p className="review-group-label">已完成</p>
            {weekDoneTasks.map((task) => (
              <div className="review-task is-done" key={`${task.dateKey}-${task.id}`}>
                <IconCheck size={16} stroke={1.7} aria-hidden="true" />
                <span>{task.title}</span>
                <small>{task.weekday}</small>
              </div>
            ))}
          </>
        ) : null}
        {weekPendingTasks.length > 0 ? (
          <>
            <p className="review-group-label">未完成</p>
            {weekPendingTasks.map((task) => (
              <div className="review-task" key={`${task.dateKey}-${task.id}`}>
                <IconCircle size={16} stroke={1.5} aria-hidden="true" />
                <span>{task.title}</span>
                <small>{task.weekday}</small>
              </div>
            ))}
          </>
        ) : null}
      </ReviewSection>

      <div className="review-section review-summary">
        <label className="review-section__title" htmlFor={`review-${periodKey}`}>本周总结</label>
        <textarea
          id={`review-${periodKey}`}
          className="plan-note"
          onChange={(event) => onUpdateReview(periodKey, event.target.value)}
          placeholder="写几句本周的亮点、反思、下周想做的事…"
          value={reviewText}
        />
      </div>
    </section>
  );
}

function StatisticsView({ categories, tasksByDate }) {
  const [scope, setScope] = useState("month");
  const [anchor, setAnchor] = useState(() => new Date());
  const today = useMemo(() => new Date(), []);
  const statistics = useMemo(
    () => getTaskStatistics({
      anchor,
      categories,
      scope,
      tasksByDate,
      today,
    }),
    [anchor, categories, scope, tasksByDate, today],
  );
  const scopeOptions = [
    { id: "week", label: "本周" },
    { id: "month", label: "本月" },
    { id: "year", label: "今年" },
    { id: "all", label: "全部" },
  ];
  const maximumTrendTotal = Math.max(
    1,
    ...statistics.trend.map((bucket) => bucket.total),
  );
  const maximumCategoryCompleted = Math.max(
    1,
    ...statistics.categories.map((category) => category.completed),
  );

  function changeRange(delta) {
    if (scope === "all") return;
    setAnchor((current) => shiftPeriodDate(scope, current, delta));
  }

  function returnToCurrentRange() {
    setAnchor(new Date());
  }

  return (
    <section className="focus-page statistics-page">
      <div className="statistics-frame">
        <header className="statistics-hero">
          <div>
            <p className="eyebrow">数据概览</p>
            <h1>统计</h1>
            <p className="statistics-hero__copy">
              按每日任务所属日期计算，未来任务不进入结果。
            </p>
          </div>
          <div className="statistics-scope" role="group" aria-label="统计范围">
            {scopeOptions.map((option) => (
              <button
                aria-pressed={scope === option.id}
                className={scope === option.id ? "is-active" : ""}
                key={option.id}
                onClick={() => setScope(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </header>

        <div className="statistics-period">
          <strong>{statistics.range.label}</strong>
          {scope !== "all" ? (
            <div className="plan-period-actions">
              <button
                className="icon-button"
                onClick={() => changeRange(-1)}
                aria-label={`上一个${statistics.range.currentLabel.slice(1)}`}
                type="button"
              >
                <IconChevronLeft size={19} stroke={1.65} />
              </button>
              <button
                className="icon-button"
                onClick={() => changeRange(1)}
                aria-label={`下一个${statistics.range.currentLabel.slice(1)}`}
                type="button"
              >
                <IconChevronRight size={19} stroke={1.65} />
              </button>
              <button className="today-button" onClick={returnToCurrentRange} type="button">
                {statistics.range.currentLabel}
              </button>
            </div>
          ) : (
            <span>截至今天</span>
          )}
        </div>

        <section
          aria-label={`每日任务统计：已完成 ${statistics.summary.completed} 项，未完成 ${statistics.summary.pending} 项，完成率 ${statistics.summary.completionRate}%`}
          className="statistics-overview"
        >
          <div className="statistics-overview__metrics">
            <div className="statistics-metric is-primary">
              <span>已完成</span>
              <p><strong>{statistics.summary.completed}</strong><small>项</small></p>
            </div>
            <div className="statistics-metric">
              <span>未完成</span>
              <p><strong>{statistics.summary.pending}</strong><small>项</small></p>
            </div>
            <div className="statistics-metric">
              <span>完成率</span>
              <p><strong>{statistics.summary.completionRate}</strong><small>%</small></p>
            </div>
          </div>
          <div
            aria-label={`每日任务完成率 ${statistics.summary.completionRate}%`}
            aria-valuemax="100"
            aria-valuemin="0"
            aria-valuenow={statistics.summary.completionRate}
            className="statistics-overview__progress"
            role="progressbar"
          >
            <span style={{ width: `${statistics.summary.completionRate}%` }} />
          </div>
          <p className="statistics-overview__meta">
            共 {statistics.summary.total} 项每日任务
          </p>
        </section>

        <section className="statistics-section">
          <header className="statistics-section__header">
            <div>
              <h2>完成趋势</h2>
              <p>比较每天或每个周期的已完成与未完成任务。</p>
            </div>
            <div className="statistics-legend" aria-label="图表图例">
              <span><i className="is-completed" />已完成</span>
              <span><i />未完成</span>
            </div>
          </header>
          <div className="statistics-panel statistics-trend-panel">
            {statistics.summary.total ? (
              <div
                aria-label={`${statistics.range.label}每日任务完成趋势`}
                className={`statistics-chart is-${scope}`}
                role="img"
                style={{ "--chart-columns": statistics.trend.length }}
              >
                {statistics.trend.map((bucket) => {
                  const height = bucket.total
                    ? Math.max(8, Math.round((bucket.total / maximumTrendTotal) * 100))
                    : 0;
                  const completedShare = bucket.total
                    ? Math.round((bucket.completed / bucket.total) * 100)
                    : 0;
                  return (
                    <div
                      aria-label={`${bucket.label}：已完成 ${bucket.completed} 项，未完成 ${bucket.pending} 项`}
                      className="statistics-chart__column"
                      key={bucket.key}
                      title={`${bucket.label} · 完成 ${bucket.completed} · 未完成 ${bucket.pending}`}
                    >
                      <div className="statistics-chart__bar">
                        {bucket.total ? (
                          <div className="statistics-chart__stack" style={{ height: `${height}%` }}>
                            {bucket.pending ? (
                              <span
                                className="is-pending"
                                style={{ height: `${100 - completedShare}%` }}
                              />
                            ) : null}
                            {bucket.completed ? (
                              <span
                                className="is-completed"
                                style={{ height: `${completedShare}%` }}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <span className="statistics-chart__label">{bucket.shortLabel}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="statistics-empty">这个时间范围还没有可统计的每日任务。</p>
            )}
          </div>
        </section>

        <section className="statistics-section">
          <header className="statistics-section__header">
            <div>
              <h2>类别完成次数</h2>
              <p>按完成次数排序，仅显示至少完成过一次的类别。</p>
            </div>
          </header>
          <div className="statistics-panel statistics-category-panel">
            {statistics.categories.length ? statistics.categories.map((category) => (
              <div className="statistics-category-row" key={category.categoryId}>
                <strong>{category.name}</strong>
                <div
                  aria-label={`${category.name}完成 ${category.completed} 次，共 ${category.total} 项`}
                  aria-valuemax={maximumCategoryCompleted}
                  aria-valuemin="0"
                  aria-valuenow={category.completed}
                  className="statistics-category-row__track"
                  role="meter"
                >
                  <span
                    style={{
                      width: `${Math.max(
                        6,
                        Math.round((category.completed / maximumCategoryCompleted) * 100),
                      )}%`,
                    }}
                  />
                </div>
                <p>
                  <strong>{category.completed}<small>次</small></strong>
                  <span>{category.completed}/{category.total} · {category.completionRate}%</span>
                </p>
              </div>
            )) : (
              <p className="statistics-empty">这个时间范围还没有完成的分类任务。</p>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}

function CategorySettings({
  categories,
  inboxTasks,
  onCreateCategory,
  onDeleteCategory,
  onRenameCategory,
  recurrenceRules,
  tasksByDate,
}) {
  const [managerMounted, setManagerMounted] = useState(false);
  const [managerVisible, setManagerVisible] = useState(false);
  const [draft, setDraft] = useState("");
  const [createError, setCreateError] = useState("");
  const [editingId, setEditingId] = useState("");
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState("");
  const closeTimerRef = useRef(null);
  const dialogRef = useRef(null);
  const draftInputRef = useRef(null);
  const usageCounts = useMemo(
    () => new Map(categories.map((category) => [
      category.id,
      getCategoryReferenceCount(tasksByDate, category.id, recurrenceRules, inboxTasks),
    ])),
    [categories, inboxTasks, recurrenceRules, tasksByDate],
  );

  function openManager() {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setManagerMounted(true);
    window.requestAnimationFrame(() => setManagerVisible(true));
  }

  function closeManager() {
    setManagerVisible(false);
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setManagerMounted(false);
      setEditingId("");
      setRenameDraft("");
      setRenameError("");
      setCreateError("");
    }, 280);
  }

  useEffect(() => () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!managerVisible) return undefined;
    const previousFocus = document.activeElement;
    const focusFrame = window.requestAnimationFrame(() => draftInputRef.current?.focus());

    function handleDialogKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeManager();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) || []);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleDialogKeyDown);
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, [managerVisible]);

  function submitCategory(event) {
    event.preventDefault();
    try {
      onCreateCategory(draft);
      setDraft("");
      setCreateError("");
    } catch (error) {
      setCreateError(getErrorMessage(error));
    }
  }

  function startRename(category) {
    setEditingId(category.id);
    setRenameDraft(category.name);
    setRenameError("");
  }

  function cancelRename() {
    setEditingId("");
    setRenameDraft("");
    setRenameError("");
  }

  function submitRename(categoryId) {
    try {
      onRenameCategory(categoryId, renameDraft);
      cancelRename();
    } catch (error) {
      setRenameError(getErrorMessage(error));
    }
  }

  return (
    <>
      <section className="settings-group category-settings">
        <p className="settings-group__label">任务类别</p>
        <div className="settings-panel">
          <button
            className="settings-row category-settings__summary"
            data-clickable
            onClick={openManager}
            type="button"
          >
            <span className="settings-row__text">
              <strong>任务类别</strong>
              <small>
                {categories.length
                  ? `已创建 ${categories.length} 个类别，可用于每日任务`
                  : "创建类别后，可为每日任务分类"}
              </small>
            </span>
            <span className="settings-row__state">管理</span>
            <IconChevronRight size={17} stroke={1.65} aria-hidden="true" />
          </button>
        </div>
      </section>

      {managerMounted ? createPortal(
        <div
          className={`category-manager-scrim${managerVisible ? " is-open" : ""}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeManager();
          }}
        >
          <div
            aria-describedby="category-manager-description"
            aria-hidden={!managerVisible}
            aria-labelledby="category-manager-title"
            aria-modal="true"
            className={`category-manager${managerVisible ? " is-open" : ""}`}
            ref={dialogRef}
            role="dialog"
          >
            <header className="category-manager__header">
              <div>
                <p className="category-manager__eyebrow">每日任务</p>
                <h2 id="category-manager-title">管理任务类别</h2>
                <p id="category-manager-description">
                  类别用于整理每日任务，并在统计中查看完成次数。
                </p>
              </div>
              <button
                aria-label="关闭任务类别管理"
                className="category-manager__close"
                onClick={closeManager}
                type="button"
              >
                <IconX size={19} stroke={1.7} aria-hidden="true" />
              </button>
            </header>

            <form className="category-manager__create" onSubmit={submitCategory}>
              <label htmlFor="category-manager-new">新建类别</label>
              <div className="category-manager__create-row">
                <input
                  aria-invalid={Boolean(createError)}
                  id="category-manager-new"
                  maxLength={20}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    setCreateError("");
                  }}
                  placeholder="例如：健身"
                  ref={draftInputRef}
                  value={draft}
                />
                <button disabled={!draft.trim()} type="submit">新建</button>
              </div>
              {createError ? (
                <small className="category-settings__error" role="alert">{createError}</small>
              ) : null}
            </form>

            <div className="category-manager__list-heading">
              <span>全部类别</span>
              <span>{categories.length} 个</span>
            </div>
            <div className="category-manager__list">
              {categories.length ? categories.map((category) => {
                const usageCount = usageCounts.get(category.id) || 0;
                const referenced = usageCount > 0;
                const editing = editingId === category.id;
                return (
                  <div className="category-manager__row" key={category.id}>
                    <div className="category-manager__copy">
                      {editing ? (
                        <>
                          <input
                            aria-invalid={Boolean(renameError)}
                            aria-label={`重命名类别：${category.name}`}
                            autoFocus
                            maxLength={20}
                            onChange={(event) => {
                              setRenameDraft(event.target.value);
                              setRenameError("");
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                submitRename(category.id);
                              }
                              if (event.key === "Escape") {
                                event.preventDefault();
                                event.stopPropagation();
                                cancelRename();
                              }
                            }}
                            value={renameDraft}
                          />
                          {renameError ? (
                            <small className="category-settings__error" role="alert">{renameError}</small>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <strong>{category.name}</strong>
                          <small>
                            {referenced ? `已用于 ${usageCount} 个任务` : "尚未用于任务"}
                          </small>
                        </>
                      )}
                    </div>
                    <div className="category-manager__actions">
                      {editing ? (
                        <>
                          <button onClick={cancelRename} type="button">取消</button>
                          <button
                            className="is-primary"
                            disabled={!renameDraft.trim()}
                            onClick={() => submitRename(category.id)}
                            type="button"
                          >保存</button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => startRename(category)} type="button">重命名</button>
                          <button
                            className="is-danger"
                            disabled={referenced}
                            onClick={() => onDeleteCategory(category.id)}
                            title={referenced ? "先从相关任务中移除类别后再删除" : "删除类别"}
                            type="button"
                          >删除</button>
                        </>
                      )}
                    </div>
                  </div>
                );
              }) : (
                <div className="category-manager__empty">
                  <p>还没有任务类别</p>
                  <span>在上方输入名称，先创建第一个类别。</span>
                </div>
              )}
            </div>

            <p className="category-manager__help">
              被任务使用的类别不能删除；重命名不会影响历史统计。
            </p>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

const DELETED_TYPE_LABELS = {
  "daily-task": "每日任务",
  "period-task": "周期计划",
  "long-term-goal": "长期目标",
  "inbox-task": "待安排",
  "recurrence-series": "重复系列",
};

function RecentDeletedSettings({
  deletedRecords,
  onClear,
  onPermanentDelete,
  onRestore,
}) {
  const [open, setOpen] = useState(false);
  const records = activeTrashRecords(deletedRecords);
  return (
    <>
      <div className="settings-panel">
        <button
          className="settings-row recent-deleted-summary"
          data-clickable
          onClick={() => setOpen(true)}
          type="button"
        >
          <span className="settings-data-icon">
            <IconTrash size={20} stroke={1.65} aria-hidden="true" />
          </span>
          <span className="settings-row__text">
            <strong>最近删除</strong>
            <small>删除内容保留 7 天，可恢复任务、周期计划和长期目标。</small>
          </span>
          <span className="settings-row__state">{records.length ? `${records.length} 项` : "无内容"}</span>
          <IconChevronRight size={17} stroke={1.65} aria-hidden="true" />
        </button>
      </div>
      {open ? createPortal(
        <div className="recent-deleted-scrim" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section
            aria-label="最近删除"
            aria-modal="true"
            className="recent-deleted-dialog"
            role="dialog"
          >
            <header>
              <div>
                <p>数据恢复</p>
                <h2>最近删除</h2>
                <span>内容保留 7 天，过期后只保留防止旧设备复活的同步标记。</span>
              </div>
              <button aria-label="关闭最近删除" onClick={() => setOpen(false)} type="button">
                <IconX size={19} stroke={1.7} aria-hidden="true" />
              </button>
            </header>
            <div className="recent-deleted-list">
              {records.length ? records.map((record) => (
                <div className="recent-deleted-row" key={record.id}>
                  <span className="recent-deleted-row__icon">
                    <IconTrash size={17} stroke={1.55} aria-hidden="true" />
                  </span>
                  <span className="recent-deleted-row__copy">
                    <strong>{record.title || "未命名内容"}</strong>
                    <small>
                      {DELETED_TYPE_LABELS[record.entityType] || "任务"}
                      {" · "}
                      {new Date(record.deletedAt).toLocaleString("zh-CN", {
                        month: "numeric",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                  </span>
                  <span className="recent-deleted-row__actions">
                    <button onClick={() => onRestore(record.id)} type="button">恢复</button>
                    <button
                      className="is-danger"
                      onClick={() => onPermanentDelete(record.id)}
                      type="button"
                    >永久删除</button>
                  </span>
                </div>
              )) : (
                <div className="recent-deleted-empty">
                  <IconTrash size={24} stroke={1.35} aria-hidden="true" />
                  <strong>最近没有删除内容</strong>
                  <span>删除任务后，可在这里恢复。</span>
                </div>
              )}
            </div>
            <footer>
              <span>{records.length ? `共 ${records.length} 项可恢复内容` : "最近删除为空"}</span>
              <button disabled={!records.length} onClick={onClear} type="button">清空最近删除</button>
            </footer>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

function SettingsView({
  backupAction,
  categories,
  deletedRecords,
  inboxTasks,
  iCloudSync,
  isTauri,
  onExportBackup,
  onImportBackup,
  onClearTrash,
  onCreateCategory,
  onDeleteCategory,
  onRenameCategory,
  onPermanentDelete,
  onRestoreDeleted,
  notificationPreferences,
  onNotificationToggle,
  recurrenceRules,
  section,
  setSection,
  settings,
  setSettings,
  tasksByDate,
}) {
  const sections = [
    {
      description: "调整任务显示与基础偏好",
      icon: IconAdjustmentsHorizontal,
      id: "general",
      label: "常规",
    },
    {
      description: "选择最舒适的界面明暗",
      icon: IconPalette,
      id: "appearance",
      label: "外观",
    },
    {
      description: "熟悉朝夕的高效操作方式",
      icon: IconCommand,
      id: "shortcuts",
      label: "快捷键",
    },
    {
      description: "备份、迁移和恢复本地数据",
      icon: IconShieldCheck,
      id: "data",
      label: "数据",
    },
  ];
  const activeSection = sections.find((item) => item.id === section) || sections[0];
  const ActiveSectionIcon = activeSection.icon;
  const themeOptions = [
    { description: "随设备自动切换", icon: IconDeviceDesktop, id: "auto", label: "跟随系统" },
    { description: "明亮、清晰的白色界面", icon: IconSun, id: "light", label: "浅色" },
    { description: "适合夜间使用的深色界面", icon: IconMoon, id: "dark", label: "深色" },
  ];
  const shortcutIcons = {
    cancel: IconX,
    confirm: IconCornerDownLeft,
    search: IconSearch,
    "search-navigation": IconArrowsVertical,
  };
  const quickCaptureShortcut = shortcutCatalog.find((shortcut) => shortcut.id === "quick-capture");
  const appShortcuts = shortcutCatalog
    .filter((shortcut) => shortcut.scope === "app")
    .map((shortcut) => ({ ...shortcut, icon: shortcutIcons[shortcut.id] }));
  const syncPresentation = getICloudSyncPresentation({
    enabled: iCloudSync.enabled,
    isTauri,
    status: iCloudSync.status,
  });
  const syncToggleDisabled = !isTauri
    || iCloudSync.status.availability === "checking"
    || (
      !iCloudSync.enabled
      && iCloudSync.status.availability === "unavailable"
    );

  return (
    <section className="settings-page" aria-label="设置">
      <div className="settings-frame">
        <header className="settings-hero">
          <div>
            <p className="settings-eyebrow">偏好设置</p>
            <h1>设置</h1>
            <p className="settings-hero__copy">让朝夕更贴合你的工作节奏。</p>
          </div>
        </header>

        <nav className="settings-nav" aria-label="设置类别">
          {sections.map((item) => {
            const SectionIcon = item.icon;
            return (
              <button
                aria-current={section === item.id}
                className={`settings-nav__item${section === item.id ? " is-active" : ""}`}
                key={item.id}
                onClick={() => setSection(item.id)}
                type="button"
              >
                <SectionIcon size={17} stroke={1.75} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="settings-content" key={section}>
          <header className="settings-section-heading">
            <span className="settings-section-heading__icon">
              <ActiveSectionIcon size={22} stroke={1.65} aria-hidden="true" />
            </span>
            <span>
              <h2>{activeSection.label}</h2>
              <p>{activeSection.description}</p>
            </span>
          </header>

          {section === "general" ? (
            <div className="settings-general">
              <div className="settings-panel">
                <label className="settings-row" data-clickable>
                  <span className="settings-row__text">
                    <strong>显示已完成任务</strong>
                    <small>控制日历格、当天任务与计划中的已完成项目；日历“列表”有独立筛选。</small>
                  </span>
                  <span className="settings-row__state">
                    {settings.showCompletedTasks ? "已开启" : "已关闭"}
                  </span>
                  <input
                    checked={settings.showCompletedTasks}
                    onChange={(event) => setSettings((current) => ({
                      ...current,
                      showCompletedTasks: event.target.checked,
                    }))}
                    type="checkbox"
                  />
                </label>
                <label className="settings-row" data-clickable>
                  <span className="settings-row__text">
                    <strong>任务提醒</strong>
                    <small>
                      未来有具体时间的未完成任务，会在这台 Mac 上准时提醒。
                    </small>
                  </span>
                  <span className="settings-row__state">
                    {notificationPreferences.permission === "granted"
                      ? (notificationPreferences.enabled ? "已开启" : "已关闭")
                      : (notificationPreferences.permission === "denied"
                        ? "系统未授权"
                        : "等待授权")}
                  </span>
                  <input
                    checked={notificationPreferences.enabled}
                    onChange={(event) => onNotificationToggle(event.target.checked)}
                    type="checkbox"
                  />
                </label>
              </div>
              <CategorySettings
                categories={categories}
                inboxTasks={inboxTasks}
                onCreateCategory={onCreateCategory}
                onDeleteCategory={onDeleteCategory}
                onRenameCategory={onRenameCategory}
                recurrenceRules={recurrenceRules}
                tasksByDate={tasksByDate}
              />
            </div>
          ) : null}

          {section === "appearance" ? (
            <div className="settings-theme-options" role="group" aria-label="主题外观">
              {themeOptions.map((option) => {
                const ThemeIcon = option.icon;
                const selected = settings.theme === option.id;
                return (
                  <button
                    aria-pressed={selected}
                    className={`settings-theme-option${selected ? " is-active" : ""}`}
                    key={option.id}
                    onClick={() => setSettings((current) => ({ ...current, theme: option.id }))}
                    type="button"
                  >
                    <span className="settings-theme-option__icon">
                      <ThemeIcon size={22} stroke={1.6} aria-hidden="true" />
                    </span>
                    <span className="settings-theme-option__copy">
                      <strong>{option.label}</strong>
                      <small>{option.description}</small>
                    </span>
                    <span className="settings-theme-option__check" aria-hidden="true">
                      {selected ? <IconCheck size={15} stroke={2.3} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {section === "shortcuts" ? (
            <div className="settings-shortcut-groups">
              <section className="settings-group">
                <p className="settings-group__label">全局</p>
                <div className="settings-panel settings-panel--featured">
                  <div className="settings-row settings-shortcut-row">
                    <span className="settings-shortcut-row__icon">
                      <IconBolt size={18} stroke={1.75} aria-hidden="true" />
                    </span>
                    <span className="settings-row__text">
                      <strong>{quickCaptureShortcut.label}</strong>
                      <small>{quickCaptureShortcut.description}</small>
                    </span>
                    <kbd className="settings-row__kbd">{quickCaptureShortcut.display}</kbd>
                  </div>
                </div>
              </section>

              <section className="settings-group">
                <p className="settings-group__label">应用内</p>
                <div className="settings-panel">
                  {appShortcuts.map((shortcut) => {
                    const ShortcutIcon = shortcut.icon;
                    return (
                      <div className="settings-row settings-shortcut-row" key={shortcut.label}>
                        <span className="settings-shortcut-row__icon">
                          <ShortcutIcon size={18} stroke={1.7} aria-hidden="true" />
                        </span>
                        <span className="settings-row__text">
                          <strong>{shortcut.label}</strong>
                          <small>{shortcut.description}</small>
                        </span>
                        <kbd className="settings-row__kbd">{shortcut.display}</kbd>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : null}

          {section === "data" ? (
            <div className="settings-data">
              <div className="settings-panel settings-panel--featured">
                <label className="settings-row" data-clickable={!syncToggleDisabled || undefined}>
                  <span className="settings-data-icon settings-data-icon--icloud">
                    {iCloudSync.status.phase === "syncing" ? (
                      <IconRefresh
                        className="settings-data-sync-spinner"
                        size={20}
                        stroke={1.7}
                        aria-hidden="true"
                      />
                    ) : (
                      iCloudSync.status.phase === "offline"
                      || iCloudSync.status.phase === "error"
                      || iCloudSync.status.availability === "unavailable"
                    ) ? (
                      <IconCloudOff size={20} stroke={1.65} aria-hidden="true" />
                    ) : (
                      <IconCloudCheck size={20} stroke={1.65} aria-hidden="true" />
                    )}
                  </span>
                  <span className="settings-row__text">
                    <strong>iCloud 自动同步</strong>
                    <small>
                      本机优先保存；连接网络后，自动在使用同一 Apple 账户的 Mac 间合并数据。
                    </small>
                  </span>
                  <span
                    aria-live="polite"
                    className={`settings-row__state is-${syncPresentation.tone}`}
                    role="status"
                  >
                    {syncPresentation.label}
                  </span>
                  <input
                    checked={iCloudSync.enabled}
                    disabled={syncToggleDisabled}
                    onChange={(event) => iCloudSync.setEnabled(event.target.checked)}
                    type="checkbox"
                  />
                </label>
              </div>
              {syncPresentation.tone === "error" ? (
                <p className="settings-data-feedback is-error" role="alert">
                  <IconCloudOff size={16} stroke={1.8} aria-hidden="true" />
                  {syncPresentation.detail}
                  {syncPresentation.canRetry ? (
                    <button
                      className="settings-data-inline-action"
                      onClick={iCloudSync.syncNow}
                      type="button"
                    >
                      <IconRefresh size={13} stroke={2} aria-hidden="true" />
                      重试
                    </button>
                  ) : null}
                </p>
              ) : (
                <p
                  aria-live="polite"
                  className={`settings-data-help is-${syncPresentation.tone}`}
                >
                  {syncPresentation.detail}
                </p>
              )}

              <div className="settings-panel">
                <div className="settings-row">
                  <span className="settings-data-icon">
                    <IconDatabaseExport size={20} stroke={1.65} aria-hidden="true" />
                  </span>
                  <span className="settings-row__text">
                    <strong>导出备份</strong>
                    <small>将所有任务、计划、长期目标和设置保存为一个备份文件。</small>
                  </span>
                  <button
                    className="settings-data-button"
                    disabled={backupAction.status === "working"}
                    onClick={onExportBackup}
                    type="button"
                  >
                    导出
                  </button>
                </div>
                <div className="settings-row">
                  <span className="settings-data-icon">
                    <IconDatabaseImport size={20} stroke={1.65} aria-hidden="true" />
                  </span>
                  <span className="settings-row__text">
                    <strong>从备份恢复</strong>
                    <small>恢复前会自动保留当前数据，确认后立即替换并保存。</small>
                  </span>
                  <button
                    className="settings-data-button"
                    disabled={backupAction.status === "working"}
                    onClick={onImportBackup}
                    type="button"
                  >
                    导入
                  </button>
                </div>
              </div>
              <RecentDeletedSettings
                deletedRecords={deletedRecords}
                onClear={onClearTrash}
                onPermanentDelete={onPermanentDelete}
                onRestore={onRestoreDeleted}
              />
              {backupAction.message ? (
                <p
                  className={`settings-data-feedback is-${backupAction.status}`}
                  role={backupAction.status === "error" ? "alert" : "status"}
                >
                  {backupAction.status === "success" ? (
                    <IconShieldCheck size={16} stroke={1.8} aria-hidden="true" />
                  ) : null}
                  {backupAction.message}
                </p>
              ) : (
                <p className="settings-data-help">
                  备份文件可以保存到 iCloud Drive 或移动硬盘，用于在新电脑上恢复。
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function App() {
  const isTauri = isTauriRuntime();
  const today = useMemo(() => new Date(), []);
  const todayKey = useCurrentDateKey();
  const [activeView, setActiveView] = useState("calendar");
  const [monthDate, setMonthDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDate, setSelectedDate] = useState(today);
  const [settingsSection, setSettingsSection] = useState("general");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchSelected, setSearchSelected] = useState(0);
  const [planFocusRequest, setPlanFocusRequest] = useState(null);
  const [overdueUndo, setOverdueUndo] = useState(null);
  const [deletionUndo, setDeletionUndo] = useState(null);
  const [notificationRationaleOpen, setNotificationRationaleOpen] = useState(false);
  const [pendingFocusTaskId, setPendingFocusTaskId] = useState(null);
  const [scopeRequest, setScopeRequest] = useState(null);
  const scopeResolverRef = useRef(null);
  const [backupAction, setBackupAction] = useState({ status: "idle", message: "" });
  const {
    categories,
    dataReady,
    getPlannerSnapshot,
    goals,
    recurrenceRules,
    inboxTasks,
    deletedRecords,
    plans,
    saveError,
    saveStatus,
    settings,
    setCategories,
    setGoals,
    setRecurrenceRules,
    setInboxTasks,
    setDeletedRecords,
    setPlans,
    setSettings,
    setTasksByDate,
    setWeekReviews,
    tasksByDate,
    weekReviews,
    retrySave,
    restorePlannerSnapshot,
    saveNow,
  } = usePlannerData();
  const iCloudSync = useICloudSync({
    dataReady,
    getPlannerSnapshot,
    isTauri,
    restorePlannerSnapshot,
    saveNow,
  });

  useTheme(settings.theme);

  const handleNotificationClick = useCallback(({ dateKey, taskId }) => {
    const date = parseKey(dateKey);
    setActiveView("calendar");
    setMonthDate(new Date(date.getFullYear(), date.getMonth(), 1));
    setSelectedDate(date);
    setPendingFocusTaskId(taskId);
  }, []);

  const { preferences: notificationPreferences, setPreferences: setNotificationPreferences } = useTaskNotifications({
    dataReady,
    isTauri,
    tasksByDate,
    onNotificationClick: handleNotificationClick,
  });

  useEffect(() => {
    if (!overdueUndo) return undefined;
    const timeout = window.setTimeout(() => setOverdueUndo(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [overdueUndo]);

  useEffect(() => {
    if (!deletionUndo) return undefined;
    const timeout = window.setTimeout(() => setDeletionUndo(null), 6000);
    return () => window.clearTimeout(timeout);
  }, [deletionUndo]);

  useEffect(() => {
    if (!isTauri) return undefined;
    let unlistenFns = [];
    let cancelled = false;
    import("@tauri-apps/api/event").then(({ listen }) => {
      if (cancelled) return;
      Promise.all([
        listen("task-added", (event) => {
          const result = event.payload;
          if (result?.destination === "inbox" && result.inboxTask?.id) {
            setInboxTasks((current) => [...current, result.inboxTask]);
            return;
          }
          const task = result?.dailyTask || result;
          if (!task?.id) return;
          const todayKey = toKey(new Date());
          setTasksByDate((current) => ({
            ...current,
            [todayKey]: [...(current[todayKey] || []), task],
          }));
        }),
        listen("open-search", () => setSearchOpen(true)),
      ]).then((fns) => {
        if (cancelled) fns.forEach((unlisten) => unlisten());
        else unlistenFns = fns;
      });
    });
    return () => {
      cancelled = true;
      unlistenFns.forEach((unlisten) => unlisten());
    };
  }, [isTauri, setInboxTasks, setTasksByDate]);

  useEffect(() => {
    if (!dataReady || recurrenceRules.length === 0) return;
    const visibleMonthEnd = toKey(new Date(
      monthDate.getFullYear(),
      monthDate.getMonth() + 1,
      0,
      12,
    ));
    const throughDate = addMonthsToDateKey(visibleMonthEnd, 12);
    const materialized = materializeRecurrences(
      tasksByDate,
      recurrenceRules,
      throughDate,
      deletedRecords,
    );
    if (JSON.stringify(materialized.tasksByDate) !== JSON.stringify(tasksByDate)) {
      setTasksByDate(materialized.tasksByDate);
    }
    if (JSON.stringify(materialized.recurrenceRules) !== JSON.stringify(recurrenceRules)) {
      setRecurrenceRules(materialized.recurrenceRules);
    }
  }, [
    dataReady,
    deletedRecords,
    monthDate,
    recurrenceRules,
    setRecurrenceRules,
    setTasksByDate,
    tasksByDate,
  ]);

  useEffect(() => {
    const isToggle = (event) =>
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      (event.key === "k" || event.key === "K");
    const handler = (event) => {
      if (!isToggle(event)) return;
      event.preventDefault();
      setSearchOpen((open) => !open);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const out = [];
    for (const [dateKey, tasks] of Object.entries(tasksByDate)) {
      for (const task of tasks) {
        if (task.title.toLowerCase().includes(q)) {
          out.push({
            taskId: task.id,
            title: task.title,
            completed: task.completed,
            source: { kind: "day", dateKey, label: formatDayLabel(dateKey) },
          });
        }
      }
    }
    for (const period of ["week", "month", "year"]) {
      for (const plan of Object.values(plans[period] || {})) {
        for (const task of plan.tasks || []) {
          if (task.title.toLowerCase().includes(q)) {
            out.push({
              taskId: task.id,
              title: task.title,
              completed: task.completed,
              source: {
                kind: "period",
                period,
                periodKey: plan.periodKey,
                label: plan.title || plan.periodKey,
              },
            });
          }
        }
      }
    }
    for (const goal of goals) {
      if (goal.title.toLowerCase().includes(q)) {
        out.push({
          goalId: goal.id,
          resultId: `goal:${goal.id}`,
          title: goal.title,
          completed: goal.status === "achieved",
          source: { kind: "goal", label: "长期目标" },
        });
      }
    }
    out.sort((a, b) => Number(a.completed) - Number(b.completed));
    return out.slice(0, 50);
  }, [goals, searchQuery, tasksByDate, plans]);

  function handleSearchSelect(result) {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchSelected(0);
    if (!result) return;
    if (result.source.kind === "day") {
      const date = parseKey(result.source.dateKey);
      setActiveView("calendar");
      setMonthDate(new Date(date.getFullYear(), date.getMonth(), 1));
      setSelectedDate(date);
    } else if (result.source.kind === "goal") {
      setActiveView("plan");
      setPlanFocusRequest({
        period: "long-term",
        goalId: result.goalId,
        nonce: Date.now(),
      });
    } else {
      setActiveView("plan");
      setPlanFocusRequest({
        period: result.source.period,
        periodKey: result.source.periodKey,
        nonce: Date.now(),
      });
    }
  }

  function changeMonth(delta) {
    setMonthDate((current) => {
      const nextMonth = new Date(current.getFullYear(), current.getMonth() + delta, 1);
      setSelectedDate(nextMonth);
      return nextMonth;
    });
  }

  function changeWeek(delta) {
    const nextDate = new Date(selectedDate);
    nextDate.setDate(selectedDate.getDate() + delta * 7);
    setSelectedDate(nextDate);
    setMonthDate(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
  }

  function goToday() {
    const currentDate = new Date();
    setSelectedDate(currentDate);
    setMonthDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1));
  }

  function jumpToMonth(year, monthIndex) {
    const firstDay = new Date(year, monthIndex, 1);
    setMonthDate(firstDay);
    setSelectedDate(firstDay);
  }

  function toggleTask(dateKey, taskId) {
    setTasksByDate((current) => ({
      ...current,
      [dateKey]: (current[dateKey] || []).map((task) => (
        task.id === taskId ? { ...task, completed: !task.completed } : task
      )),
    }));
  }

  function requestTaskScope(task, verb) {
    if (!task?.recurrenceId) return Promise.resolve("single");
    return new Promise((resolve) => {
      scopeResolverRef.current = resolve;
      setScopeRequest({ title: task.title, verb });
    });
  }

  function resolveTaskScope(scope) {
    scopeResolverRef.current?.(scope);
    scopeResolverRef.current = null;
    setScopeRequest(null);
  }

  function replaceDeletedRecord(record) {
    setDeletedRecords((current) => upsertDeletedRecord(current, record));
    setDeletionUndo({ recordId: record.id, title: record.title });
  }

  function splitRecurringSeries(dateKey, task, updates, targetDateKey = dateKey) {
    const result = splitRecurrenceSeriesPure({
      dateKey,
      task,
      updates,
      targetDateKey,
      recurrenceRules,
      tasksByDate,
      deletedRecords,
      newRuleId: createTaskId("recurrence"),
      now: new Date().toISOString(),
    });
    if (!result) return false;
    setRecurrenceRules(result.recurrenceRules);
    setTasksByDate(result.tasksByDate);
    return true;
  }

  function updateRecurrenceSchedule(dateKey, taskId, updates) {
    const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
    if (!task?.recurrenceId) return;
    splitRecurringSeries(dateKey, task, updates);
  }

  async function deleteTask(dateKey, taskId) {
    const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
    if (!task) return;
    const scope = await requestTaskScope(task, "删除");
    if (!scope) return;
    if (scope === "future") {
      const now = new Date().toISOString();
      const result = deleteRecurringSeriesFuture({
        dateKey,
        task,
        recurrenceRules,
        tasksByDate,
        now,
      });
      if (!result) return;
      const record = createDeletedRecord({
        entityType: "recurrence-series",
        entityId: result.deletedRecordEntityId,
        title: task.title,
        origin: result.deletedRecordOrigin,
        payload: result.deletedRecordPayload,
      }, now);
      setRecurrenceRules(result.recurrenceRules);
      setTasksByDate(result.tasksByDate);
      replaceDeletedRecord(record);
      return;
    }
    const record = createDeletedRecord({
      entityType: "daily-task",
      entityId: task.id,
      title: task.title,
      origin: { dateKey },
      payload: task,
    });
    setTasksByDate((current) => ({
      ...current,
      [dateKey]: (current[dateKey] || []).filter((task) => task.id !== taskId),
    }));
    replaceDeletedRecord(record);
  }

  async function editTask(dateKey, taskId, title) {
    const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
    const scope = await requestTaskScope(task, "修改");
    if (!scope) return;
    if (scope === "future" && splitRecurringSeries(dateKey, task, { title })) return;
    setTasksByDate((current) => ({
      ...current,
      [dateKey]: (current[dateKey] || []).map((task) => (
        task.id === taskId ? { ...task, title } : task
      )),
    }));
  }

  async function updateTaskTime(dateKey, taskId, time) {
    const normalizedTime = normalizeTaskTime(time);
    const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
    const scope = await requestTaskScope(task, "修改时间");
    if (!scope) return;
    if (
      scope === "future"
      && splitRecurringSeries(dateKey, task, { time: normalizedTime || undefined })
    ) return;
    setTasksByDate((current) => ({
      ...current,
      [dateKey]: (current[dateKey] || []).map((task) => {
        if (task.id !== taskId) return task;
        const nextTask = { ...task };
        if (normalizedTime) nextTask.time = normalizedTime;
        else delete nextTask.time;
        return nextTask;
      }),
    }));
  }

  function moveTask(dateKey, sourceId, targetId) {
    setTasksByDate((current) => ({
      ...current,
      [dateKey]: reorderTasks(current[dateKey] || [], sourceId, targetId),
    }));
  }

  async function rescheduleTask(sourceDateKey, taskId, targetDateKey) {
    const task = (tasksByDate[sourceDateKey] || []).find((item) => item.id === taskId);
    const scope = await requestTaskScope(task, "调整日期");
    if (!scope) return;
    if (scope === "future" && splitRecurringSeries(sourceDateKey, task, {}, targetDateKey)) return;
    setTasksByDate((current) => (
      rescheduleDailyTask(current, sourceDateKey, taskId, targetDateKey)
    ));
  }

  function keepTaskOnOriginalDate(dateKey, taskId) {
    setTasksByDate((current) => (
      keepOverdueTask(current, dateKey, taskId, todayKey)
    ));
  }

  function moveAllOverdueToToday() {
    const result = movePendingOverdueTasks(tasksByDate, todayKey);
    if (!result.movedTasks.length) return;
    setTasksByDate(result.tasksByDate);
    setOverdueUndo({
      id: Date.now(),
      movedTasks: result.movedTasks,
      targetDateKey: todayKey,
    });
  }

  function undoMoveAllOverdue() {
    if (!overdueUndo) return;
    setTasksByDate((current) => (
      undoPendingOverdueMove(
        current,
        overdueUndo.targetDateKey,
        overdueUndo.movedTasks,
      )
    ));
    setOverdueUndo(null);
  }

  function addTask(dateKey, title, time, categoryId, recurrence = {}) {
    const normalizedTime = normalizeTaskTime(time);
    if (recurrence.frequency) {
      const rule = createRecurrenceRule({
        id: createTaskId("recurrence"),
        title,
        time: normalizedTime,
        categoryId,
        frequency: recurrence.frequency,
        weekdays: recurrence.weekdays,
        startsOn: dateKey,
        endsOn: recurrence.endsOn,
      });
      const throughDate = addMonthsToDateKey(dateKey, 12);
      const materialized = materializeRecurrences(
        tasksByDate,
        [rule],
        throughDate,
        deletedRecords,
      );
      setRecurrenceRules((current) => [...current, ...materialized.recurrenceRules]);
      setTasksByDate(materialized.tasksByDate);
      if (
        normalizedTime
        && dateKey >= todayKey
        && notificationPreferences.enabled
        && !notificationPreferences.rationaleShown
      ) {
        setNotificationRationaleOpen(true);
      }
      return;
    }
    setTasksByDate((current) => ({
      ...current,
      [dateKey]: [
        ...(current[dateKey] || []),
        {
          id: createTaskId(dateKey),
          title,
          completed: false,
          ...(normalizedTime ? { time: normalizedTime } : {}),
          ...(categoryId ? { categoryId } : {}),
        },
      ],
    }));
    if (
      normalizedTime
      && dateKey >= todayKey
      && notificationPreferences.enabled
      && !notificationPreferences.rationaleShown
    ) {
      setNotificationRationaleOpen(true);
    }
  }

  function addInboxTask(title, categoryId = "") {
    const task = createInboxTask({
      id: createTaskId("inbox"),
      title,
      categoryId,
    });
    setInboxTasks((current) => [...current, task]);
  }

  function editInboxTask(taskId, title) {
    setInboxTasks((current) => current.map((task) => (
      task.id === taskId
        ? { ...task, title: title.trim(), updatedAt: new Date().toISOString() }
        : task
    )));
  }

  function deleteInboxTask(taskId) {
    const task = inboxTasks.find((item) => item.id === taskId);
    if (!task) return;
    const record = createDeletedRecord({
      entityType: "inbox-task",
      entityId: task.id,
      title: task.title,
      origin: { location: "inbox" },
      payload: task,
    });
    setInboxTasks((current) => current.filter((item) => item.id !== taskId));
    replaceDeletedRecord(record);
  }

  function arrangeInboxTask(taskId, dateKey) {
    const result = scheduleInboxTask(
      inboxTasks,
      tasksByDate,
      taskId,
      dateKey,
    );
    setInboxTasks(result.inboxTasks);
    setTasksByDate(result.tasksByDate);
  }

  function arrangeAllInboxToday() {
    const result = scheduleAllInboxTasks(inboxTasks, tasksByDate, todayKey);
    setInboxTasks(result.inboxTasks);
    setTasksByDate(result.tasksByDate);
  }

  function createCategory(name) {
    const category = createCategoryRecord(
      categories,
      name,
      createTaskId("category"),
      new Date().toISOString(),
    );
    setCategories((current) => [...current, category]);
    return category;
  }

  function renameCategory(categoryId, name) {
    const nextCategories = renameCategoryRecord(categories, categoryId, name);
    setCategories(nextCategories);
  }

  function deleteCategory(categoryId) {
    const nextCategories = deleteCategoryRecord(
      categories,
      tasksByDate,
      categoryId,
      recurrenceRules,
      inboxTasks,
    );
    setCategories(nextCategories);
  }

  async function updateTaskCategory(dateKey, taskId, categoryId) {
    const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
    const scope = await requestTaskScope(task, "修改类别");
    if (!scope) return;
    if (scope === "future" && splitRecurringSeries(
      dateKey,
      task,
      { categoryId: categoryId || undefined },
    )) return;
    setTasksByDate((current) => (
      setDailyTaskCategory(current, dateKey, taskId, categoryId, categories)
    ));
  }

  function updateWeekReview(periodKey, value) {
    setWeekReviews((current) => {
      if (!value.trim() && !(periodKey in current)) return current;
      if (!value.trim()) {
        const { [periodKey]: _omit, ...rest } = current;
        return rest;
      }
      return { ...current, [periodKey]: value };
    });
  }

  function updatePeriodPlan(period, plan, update) {
    setPlans((current) => ({
      ...current,
      [period]: {
        ...(current[period] || {}),
        [plan.periodKey]: update(
          current[period]?.[plan.periodKey] || { ...plan, note: "", tasks: [] },
        ),
      },
    }));
  }

  function updatePlanNote(period, plan, value) {
    updatePeriodPlan(period, plan, (current) => ({ ...current, note: value }));
  }

  function addPlanTask(period, plan, title) {
    updatePeriodPlan(period, plan, (current) => ({
      ...current,
      tasks: [
        ...current.tasks,
        { id: createTaskId(`${period}-${plan.periodKey}`), title, completed: false },
      ],
    }));
  }

  function editPlanTask(period, plan, taskId, title) {
    updatePeriodPlan(period, plan, (current) => ({
      ...current,
      tasks: current.tasks.map((task) => (
        task.id === taskId ? { ...task, title } : task
      )),
    }));
  }

  function movePlanTask(period, plan, sourceId, targetId) {
    updatePeriodPlan(period, plan, (current) => ({
      ...current,
      tasks: reorderTasks(current.tasks, sourceId, targetId),
    }));
  }

  function togglePlanTask(period, plan, taskId) {
    updatePeriodPlan(period, plan, (current) => ({
      ...current,
      tasks: current.tasks.map((task) => (
        task.id === taskId ? { ...task, completed: !task.completed } : task
      )),
    }));
  }

  function deletePlanTask(period, plan, taskId) {
    const task = plan.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const record = createDeletedRecord({
      entityType: "period-task",
      entityId: task.id,
      title: task.title,
      origin: { period, periodKey: plan.periodKey },
      payload: task,
    });
    updatePeriodPlan(period, plan, (current) => ({
      ...current,
      tasks: current.tasks.filter((task) => task.id !== taskId),
    }));
    replaceDeletedRecord(record);
  }

  function addGoal(title) {
    const now = new Date().toISOString();
    const goal = createLongTermGoal(title, createTaskId("goal"), now);
    if (goal) setGoals((current) => [...current, goal]);
  }

  function editGoal(goalId, updates) {
    setGoals((current) => (
      updateLongTermGoal(current, goalId, updates, new Date().toISOString())
    ));
  }

  function moveGoal(sourceId, targetId) {
    setGoals((current) => reorderLongTermGoals(current, sourceId, targetId));
  }

  function toggleGoal(goalId) {
    setGoals((current) => (
      changeLongTermGoalStatus(
        current,
        goalId,
        current.find((goal) => goal.id === goalId)?.status === "achieved"
          ? "active"
          : "achieved",
        new Date().toISOString(),
      )
    ));
  }

  function deleteGoal(goalId) {
    const index = goals.findIndex((goal) => goal.id === goalId);
    const goal = goals[index];
    if (!goal) return;
    const record = createDeletedRecord({
      entityType: "long-term-goal",
      entityId: goal.id,
      title: goal.title,
      origin: { index },
      payload: goal,
    });
    setGoals((current) => current.filter((goal) => goal.id !== goalId));
    replaceDeletedRecord(record);
  }

  function restoreFromTrash(recordId) {
    const record = deletedRecords.find((item) => item.id === recordId);
    if (!record?.payload) return;
    const categoryExists = (categoryId) => (
      !categoryId || categories.some((category) => category.id === categoryId)
    );
    if (record.entityType === "daily-task") {
      const payload = { ...record.payload };
      if (!categoryExists(payload.categoryId)) delete payload.categoryId;
      const dateKey = record.origin?.dateKey || todayKey;
      setTasksByDate((current) => ({
        ...current,
        [dateKey]: (current[dateKey] || []).some((task) => task.id === payload.id)
          ? current[dateKey]
          : [...(current[dateKey] || []), payload],
      }));
    } else if (record.entityType === "inbox-task") {
      const payload = { ...record.payload };
      if (!categoryExists(payload.categoryId)) delete payload.categoryId;
      setInboxTasks((current) => (
        current.some((task) => task.id === payload.id) ? current : [...current, payload]
      ));
    } else if (record.entityType === "period-task") {
      const { period, periodKey } = record.origin || {};
      if (period && periodKey) {
        setPlans((current) => {
          const plan = current[period]?.[periodKey] || {
            periodKey,
            note: "",
            tasks: [],
          };
          return {
            ...current,
            [period]: {
              ...(current[period] || {}),
              [periodKey]: {
                ...plan,
                tasks: plan.tasks.some((task) => task.id === record.payload.id)
                  ? plan.tasks
                  : [...plan.tasks, record.payload],
              },
            },
          };
        });
      }
    } else if (record.entityType === "long-term-goal") {
      setGoals((current) => {
        if (current.some((goal) => goal.id === record.payload.id)) return current;
        const next = [...current];
        next.splice(Math.min(record.origin?.index ?? next.length, next.length), 0, record.payload);
        return next;
      });
    } else if (record.entityType === "recurrence-series") {
      const result = restoreRecurringSeries({
        record,
        recurrenceRules,
        tasksByDate,
        deletedRecords,
        categoryIds: categories.map((category) => category.id),
        throughDate: addMonthsToDateKey(todayKey, 12),
      });
      if (!result) return;
      setRecurrenceRules(result.recurrenceRules);
      setTasksByDate(result.tasksByDate);
    }
    setDeletedRecords((current) => restoreDeletedRecord(current, recordId));
    setDeletionUndo(null);
  }

  function permanentlyDeleteRecord(recordId) {
    if (!window.confirm("永久删除后无法恢复，确定继续吗？")) return;
    const now = new Date().toISOString();
    setDeletedRecords((current) => current.map((record) => {
      if (record.id !== recordId) return record;
      const { payload: _payload, ...tombstone } = record;
      return { ...tombstone, visible: false, purgedAt: now };
    }));
  }

  function clearTrash() {
    const records = activeTrashRecords(deletedRecords);
    if (!records.length || !window.confirm(`确定永久删除最近删除中的 ${records.length} 项吗？`)) return;
    const now = new Date().toISOString();
    const ids = new Set(records.map((record) => record.id));
    setDeletedRecords((current) => current.map((record) => {
      if (!ids.has(record.id)) return record;
      const { payload: _payload, ...tombstone } = record;
      return { ...tombstone, visible: false, purgedAt: now };
    }));
  }

  async function requestNotificationPermission() {
    setNotificationRationaleOpen(false);
    setNotificationPreferences((current) => ({ ...current, rationaleShown: true }));
    if (!isTauri) return;
    try {
      const { requestPermission } = await import("@tauri-apps/plugin-notification");
      const permission = await requestPermission();
      setNotificationPreferences((current) => ({
        ...current,
        permission: permission === "granted" ? "granted" : "denied",
      }));
    } catch {
      setNotificationPreferences((current) => ({ ...current, permission: "denied" }));
    }
  }

  async function exportBackup() {
    setBackupAction({ status: "working", message: "正在准备备份…" });
    try {
      const saved = await saveNow(true);
      if (!saved) throw new Error("当前数据尚未保存，暂时无法导出备份");

      const snapshot = getPlannerSnapshot();
      const contents = serializePlannerBackup(snapshot);
      const fileName = plannerBackupFileName();
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        const selectedPath = await invoke("export_backup_file", { fileName, contents });
        if (!selectedPath) {
          setBackupAction({ status: "idle", message: "" });
          return;
        }
      } else {
        downloadTextFile(fileName, contents);
      }
      setBackupAction({ status: "success", message: "备份已导出，可以在其他电脑上恢复。" });
    } catch (error) {
      setBackupAction({ status: "error", message: getErrorMessage(error) });
    }
  }

  async function importBackup() {
    setBackupAction({ status: "working", message: "正在读取备份…" });
    try {
      let selectedFile;
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        selectedFile = await invoke("pick_backup_file");
      } else {
        selectedFile = await pickBrowserBackupFile();
      }
      if (!selectedFile) {
        setBackupAction({ status: "idle", message: "" });
        return;
      }

      const saved = await saveNow(true);
      if (!saved) throw new Error("当前数据尚未保存，暂时无法恢复备份");
      const currentSnapshot = getPlannerSnapshot();
      const { snapshot } = parsePlannerBackup(selectedFile.contents, currentSnapshot);
      const summary = summarizePlannerSnapshot(snapshot);
      const confirmed = window.confirm(
        `确定从“${selectedFile.fileName}”恢复吗？\n\n`
        + `备份包含 ${summary.taskCount} 项任务和 ${summary.goalCount} 个长期目标。`
        + "\n当前数据会先自动备份，然后由所选备份替换。",
      );
      if (!confirmed) {
        setBackupAction({ status: "idle", message: "" });
        return;
      }

      const protectionBackup = serializePlannerBackup(currentSnapshot);
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("save_protection_backup", { contents: protectionBackup });
      } else {
        window.localStorage.setItem("zhaoxi.protection-backup.v1", protectionBackup);
      }

      const restored = await restorePlannerSnapshot(snapshot);
      if (!restored) throw new Error("恢复后的数据无法保存，请重试");
      setBackupAction({
        status: "success",
        message: `恢复完成：${summary.taskCount} 项任务，${summary.goalCount} 个长期目标。`,
      });
    } catch (error) {
      setBackupAction({ status: "error", message: getErrorMessage(error) });
    }
  }

  return (
    <>
    <main className={`app-shell view-${activeView}${isTauri ? " is-native" : ""}`}>
      <aside className="sidebar">
        {isTauri ? (
          <div className="native-titlebar-drag" data-tauri-drag-region aria-hidden="true" />
        ) : (
          <div className="window-controls" aria-hidden="true">
            <span className="window-control close" />
            <span className="window-control minimize" />
            <span className="window-control maximize" />
          </div>
        )}

        <div className="sidebar-brand" aria-label="朝夕">
          <span className="brand-mark" aria-hidden="true">朝</span>
          <span>
            <strong>朝夕</strong>
            <small>把时间留给重要的事</small>
          </span>
        </div>

        <nav className="primary-nav" aria-label="主导航">
          <NavButton
            active={activeView === "calendar"}
            icon={IconCalendarMonth}
            label="日历"
            onClick={() => setActiveView("calendar")}
          />
          <NavButton
            active={activeView === "plan"}
            hint="周期与长期"
            icon={IconListDetails}
            label="计划"
            onClick={() => setActiveView("plan")}
          />
          <NavButton
            active={activeView === "review"}
            hint="本周回顾"
            icon={IconHistory}
            label="回顾"
            onClick={() => setActiveView("review")}
          />
          <NavButton
            active={activeView === "statistics"}
            hint="趋势与类别"
            icon={IconChartBar}
            label="统计"
            onClick={() => setActiveView("statistics")}
          />
        </nav>

        <div className="settings-wrap">
          <button
            aria-current={activeView === "settings"}
            className={`nav-button${activeView === "settings" ? " is-active" : ""}`}
            onClick={() => setActiveView("settings")}
            type="button"
          >
            <IconSettings size={24} stroke={1.55} aria-hidden="true" />
            <span>
              <strong>设置</strong>
              <small>偏好与快捷键</small>
            </span>
          </button>
        </div>
      </aside>

      {activeView === "calendar" ? (
        <CalendarView
          categories={categories}
          inboxTasks={inboxTasks}
          monthDate={monthDate}
          pendingFocusTaskId={pendingFocusTaskId}
          recurrenceRules={recurrenceRules}
          onAddTask={addTask}
          onAddInboxTask={addInboxTask}
          onCategoryChangeTask={updateTaskCategory}
          onClearPendingFocus={() => setPendingFocusTaskId(null)}
          onCreateCategory={createCategory}
          onDeleteTask={deleteTask}
          onEditTask={editTask}
          onKeepOverdue={keepTaskOnOriginalDate}
          onJumpToMonth={jumpToMonth}
          onMonthChange={changeMonth}
          onMoveTask={moveTask}
          onMoveAllOverdue={moveAllOverdueToToday}
          onRecurrenceChange={updateRecurrenceSchedule}
          onDeleteInboxTask={deleteInboxTask}
          onEditInboxTask={editInboxTask}
          onRescheduleTask={rescheduleTask}
          onScheduleAllInbox={arrangeAllInboxToday}
          onScheduleInboxTask={arrangeInboxTask}
          onTimeChangeTask={updateTaskTime}
          onWeekChange={changeWeek}
          onSelectDate={setSelectedDate}
          onToday={goToday}
          onToggleTask={toggleTask}
          selectedDate={selectedDate}
          saveError={saveError}
          saveStatus={saveStatus}
          showCompletedTasks={settings.showCompletedTasks}
          onRetrySave={retrySave}
          tasksByDate={tasksByDate}
          todayKey={todayKey}
        />
      ) : null}

      {activeView === "plan" ? (
        <PlanView
          goals={goals}
          onAddGoal={addGoal}
          onAddTask={addPlanTask}
          onDeleteGoal={deleteGoal}
          onDeleteTask={deletePlanTask}
          onEditGoal={editGoal}
          onEditTask={editPlanTask}
          onMoveGoal={moveGoal}
          onMoveTask={movePlanTask}
          onNoteChange={updatePlanNote}
          onToggleGoal={toggleGoal}
          onToggleTask={togglePlanTask}
          plans={plans}
          onRetrySave={retrySave}
          saveError={saveError}
          saveStatus={saveStatus}
          showCompletedTasks={settings.showCompletedTasks}
          focusRequest={planFocusRequest}
        />
      ) : null}

      {activeView === "review" ? (
        <ReviewView
          tasksByDate={tasksByDate}
          plans={plans}
          weekReviews={weekReviews}
          onUpdateReview={updateWeekReview}
          saveStatus={saveStatus}
          saveError={saveError}
          onRetrySave={retrySave}
        />
      ) : null}

      {activeView === "statistics" ? (
        <StatisticsView categories={categories} tasksByDate={tasksByDate} />
      ) : null}

      {activeView === "settings" ? (
        <SettingsView
          backupAction={backupAction}
          categories={categories}
          deletedRecords={deletedRecords}
          inboxTasks={inboxTasks}
          iCloudSync={iCloudSync}
          isTauri={isTauri}
          onExportBackup={exportBackup}
          onImportBackup={importBackup}
          onClearTrash={clearTrash}
          onCreateCategory={createCategory}
          onDeleteCategory={deleteCategory}
          onRenameCategory={renameCategory}
          onPermanentDelete={permanentlyDeleteRecord}
          onRestoreDeleted={restoreFromTrash}
          notificationPreferences={notificationPreferences}
          onNotificationToggle={(enabled) => {
            setNotificationPreferences((current) => ({ ...current, enabled }));
            if (
              enabled
              && notificationPreferences.permission !== "granted"
              && notificationPreferences.permission !== "denied"
            ) {
              setNotificationRationaleOpen(true);
            }
          }}
          recurrenceRules={recurrenceRules}
          section={settingsSection}
          setSection={setSettingsSection}
          settings={settings}
          setSettings={setSettings}
          tasksByDate={tasksByDate}
        />
      ) : null}
    </main>
      {overdueUndo ? (
        <div className="undo-toast" role="status">
          <span>已将 {overdueUndo.movedTasks.length} 项移到今天</span>
          <button onClick={undoMoveAllOverdue} type="button">
            <IconArrowBackUp size={16} stroke={1.7} aria-hidden="true" />
            撤销
          </button>
        </div>
      ) : null}
      {deletionUndo ? (
        <div className="undo-toast deletion-undo-toast" role="status">
          <span>已删除“{deletionUndo.title}”</span>
          <button onClick={() => restoreFromTrash(deletionUndo.recordId)} type="button">
            <IconArrowBackUp size={16} stroke={1.7} aria-hidden="true" />
            撤销
          </button>
        </div>
      ) : null}
      {scopeRequest ? (
        <div
          className="choice-dialog-scrim"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) resolveTaskScope(null);
          }}
        >
          <section aria-modal="true" className="choice-dialog" role="dialog">
            <span className="choice-dialog__icon">
              <IconRepeat size={22} stroke={1.6} aria-hidden="true" />
            </span>
            <h2>{scopeRequest.verb}重复任务</h2>
            <p>“{scopeRequest.title}”属于一个重复系列。请选择本次操作影响的范围。</p>
            <button onClick={() => resolveTaskScope("single")} type="button">
              仅此任务
              <small>只改变当前这一次，其他日期保持不变</small>
            </button>
            <button className="is-primary" onClick={() => resolveTaskScope("future")} type="button">
              此任务及以后
              <small>保留过去记录，从这一次开始更新后续安排</small>
            </button>
            <button className="choice-dialog__cancel" onClick={() => resolveTaskScope(null)} type="button">
              取消
            </button>
          </section>
        </div>
      ) : null}
      {notificationRationaleOpen ? (
        <div
          className="choice-dialog-scrim"
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            setNotificationRationaleOpen(false);
            setNotificationPreferences((current) => ({ ...current, rationaleShown: true }));
          }}
        >
          <section aria-modal="true" className="choice-dialog notification-rationale" role="dialog">
            <span className="choice-dialog__icon">
              <IconClock size={22} stroke={1.6} aria-hidden="true" />
            </span>
            <h2>在任务时间准时提醒</h2>
            <p>
              朝夕只会为未来、有具体时间且尚未完成的每日任务发送系统通知。
              通知设置只保存在这台 Mac，不会同步。
            </p>
            <button className="is-primary" onClick={requestNotificationPermission} type="button">
              允许任务提醒
            </button>
            <button
              className="choice-dialog__cancel"
              onClick={() => {
                setNotificationRationaleOpen(false);
                setNotificationPreferences((current) => ({
                  ...current,
                  enabled: false,
                  rationaleShown: true,
                }));
              }}
              type="button"
            >暂不使用</button>
          </section>
        </div>
      ) : null}
      {searchOpen ? (
        <SearchOverlay
          query={searchQuery}
          setQuery={setSearchQuery}
          results={searchResults}
          selected={searchSelected}
          setSelected={setSearchSelected}
          onClose={() => setSearchOpen(false)}
          onSelect={handleSearchSelect}
        />
      ) : null}
    </>
  );
}
