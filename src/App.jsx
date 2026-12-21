import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconArrowBackUp,
  IconCalendarMonth,
  IconChartBar,
  IconClock,
  IconHistory,
  IconListDetails,
  IconRepeat,
  IconSettings,
} from "@tabler/icons-react";
import {
  parsePlannerBackup,
  plannerBackupFileName,
  serializePlannerBackup,
  summarizePlannerSnapshot,
} from "./data/backup.js";
import {
  createCategoryRecord,
  deleteCategoryRecord,
  renameCategoryRecord,
  setDailyTaskCategory,
} from "./data/categories.js";
import { isTauriRuntime } from "./data/plannerStore.js";
import {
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
  setDailyTaskPriority,
} from "./data/priority.js";
import {
  scheduleInboxTask,
} from "./data/inboxTasks.js";
import {
  addMonthsToDateKey,
  createRecurrenceRule,
  deleteRecurringSeriesFuture,
  materializeRecurrences,
  restoreRecurringSeries,
  splitRecurringSeries as splitRecurrenceSeriesPure,
} from "./data/recurrence.js";
import { normalizeTaskTime } from "./data/taskTime.js";
import { parseKey, toKey } from "./data/dates.js";
import { buildPlannerSearchIndex, searchPlanner } from "./data/searchIndex.js";
import { useTaskNotifications } from "./notifications/useTaskNotifications.js";
import { SearchOverlay } from "./search/SearchOverlay.jsx";
import { useICloudSync } from "./sync/useICloudSync.js";
import { useCurrentDateKey } from "./hooks/useCurrentDateKey.js";
import { usePlannerData } from "./hooks/usePlannerData.js";
import { useTheme } from "./hooks/useTheme.js";
import { getErrorMessage } from "./utils/errors.js";
import { CalendarView } from "./calendar/CalendarView.jsx";
import { PlanView } from "./views/PlanView.jsx";
import { ReviewView } from "./views/ReviewView.jsx";
import { StatisticsView } from "./views/StatisticsView.jsx";
import { SettingsView } from "./views/SettingsView.jsx";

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
  const nativeDragRegionRef = useRef(null);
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

  useTheme(settings.theme, settings.accent, settings.skin);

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

  // macOS moves the window itself once it knows where the drag region is, which keeps
  // the system's three-finger trackpad drag working; Tauri's own handler remains the fallback.
  useEffect(() => {
    if (!isTauri) return undefined;
    const sidebar = nativeDragRegionRef.current;
    if (!sidebar) return undefined;
    let frame = 0;
    let cancelled = false;
    const report = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const rect = sidebar.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        // Interactive controls stay clickable: the native layer skips drags that
        // start on them, mirroring Tauri's own drag-region rules.
        const exclusions = [];
        for (const element of sidebar.querySelectorAll("button, a, input, select, textarea, label, summary")) {
          const bounds = element.getBoundingClientRect();
          if (bounds.width > 0 && bounds.height > 0) {
            exclusions.push({ x: bounds.left, y: bounds.top, width: bounds.width, height: bounds.height });
          }
        }
        import("@tauri-apps/api/core").then(({ invoke }) => {
          if (cancelled) return;
          return invoke("set_native_drag_region", {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height,
            exclusions,
          }).catch(() => {});
        });
      });
    };
    report();
    const observer = new ResizeObserver(report);
    observer.observe(sidebar);
    // Buttons resize on their own (badge counts, label swaps) without moving the
    // sidebar, so track them too or the reported exclusion rects go stale.
    for (const element of sidebar.querySelectorAll("button, a, input, select, textarea, label, summary")) {
      observer.observe(element);
    }
    window.addEventListener("resize", report);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", report);
    };
  }, [isTauri]);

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
    if (materialized.changedTasks) {
      setTasksByDate(materialized.tasksByDate);
    }
    if (materialized.changedRules) {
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

  const searchIndex = useMemo(
    () => buildPlannerSearchIndex({ goals, plans, tasksByDate, inboxTasks }),
    [goals, plans, tasksByDate, inboxTasks],
  );
  const searchResults = useMemo(
    () => searchPlanner(searchIndex, searchQuery),
    [searchIndex, searchQuery],
  );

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
    } else if (result.source.kind === "inbox") {
      // 待办已无界面区块，仅关闭搜索，不跳转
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

  // 整理视图批量移动：重复任务按“仅此任务”处理，不逐个弹作用域弹窗
  function batchRescheduleItems(items, targetDateKey) {
    if (!targetDateKey) return;
    let nextTasks = tasksByDate;
    for (const { dateKey, taskId } of items.day || []) {
      nextTasks = rescheduleDailyTask(nextTasks, dateKey, taskId, targetDateKey);
    }
    let nextInbox = inboxTasks;
    for (const taskId of items.inbox || []) {
      const result = scheduleInboxTask(nextInbox, nextTasks, taskId, targetDateKey);
      nextInbox = result.inboxTasks;
      nextTasks = result.tasksByDate;
    }
    if (nextTasks !== tasksByDate) setTasksByDate(nextTasks);
    if (nextInbox !== inboxTasks) setInboxTasks(nextInbox);
  }

  // 整理视图批量完成：把选中的每日任务标记为已完成，保留在原日期
  function batchCompleteItems({ day = [] } = {}) {
    if (!day.length) return;
    const doomed = new Map();
    for (const { dateKey, taskId } of day) {
      if (!doomed.has(dateKey)) doomed.set(dateKey, new Set());
      doomed.get(dateKey).add(taskId);
    }
    setTasksByDate((current) => {
      const next = { ...current };
      for (const [dateKey, ids] of doomed) {
        next[dateKey] = (next[dateKey] || []).map((task) => (
          ids.has(task.id) ? { ...task, completed: true } : task
        ));
      }
      return next;
    });
  }

  // 整理视图批量删除：与单删一样进最近删除；重复任务按“仅此任务”处理
  function batchDeleteItems({ day = [], inbox = [] } = {}) {
    const now = new Date().toISOString();
    const records = [];
    const doomedDates = new Map();
    for (const { dateKey, taskId } of day) {
      const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
      if (!task) continue;
      records.push(createDeletedRecord({
        entityType: "daily-task",
        entityId: task.id,
        title: task.title,
        origin: { dateKey },
        payload: task,
      }, now));
      if (!doomedDates.has(dateKey)) doomedDates.set(dateKey, new Set());
      doomedDates.get(dateKey).add(taskId);
    }
    const doomedInbox = new Set();
    for (const task of inboxTasks) {
      if (!inbox.includes(task.id)) continue;
      records.push(createDeletedRecord({
        entityType: "inbox-task",
        entityId: task.id,
        title: task.title,
        origin: { location: "inbox" },
        payload: task,
      }, now));
      doomedInbox.add(task.id);
    }
    if (!records.length) return;
    if (doomedDates.size) {
      setTasksByDate((current) => {
        const next = { ...current };
        for (const [dateKey, ids] of doomedDates) {
          next[dateKey] = (next[dateKey] || []).filter((item) => !ids.has(item.id));
        }
        return next;
      });
    }
    if (doomedInbox.size) {
      setInboxTasks((current) => current.filter((item) => !doomedInbox.has(item.id)));
    }
    for (const record of records) replaceDeletedRecord(record);
  }

  // 周回顾：把一条待办捞进指定周的周计划（移动语义，同排期一样不留删除记录）
  function moveInboxTaskToWeekPlan(taskId, periodKey) {
    const task = inboxTasks.find((item) => item.id === taskId);
    if (!task) return;
    updatePeriodPlan("week", { periodKey, note: "", tasks: [] }, (current) => ({
      ...current,
      tasks: [
        ...current.tasks,
        { id: createTaskId(`week-${periodKey}`), title: task.title, completed: false },
      ],
    }));
    setInboxTasks((current) => current.filter((item) => item.id !== taskId));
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

  async function updateTaskPriority(dateKey, taskId, priority) {
    const task = (tasksByDate[dateKey] || []).find((item) => item.id === taskId);
    const scope = await requestTaskScope(task, "修改优先级");
    if (!scope) return;
    if (
      scope === "future"
      && splitRecurringSeries(dateKey, task, { priority: priority || undefined })
    ) return;
    setTasksByDate((current) => setDailyTaskPriority(current, dateKey, taskId, priority));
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
      <aside className="sidebar" data-tauri-drag-region="deep" ref={nativeDragRegionRef}>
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
          monthDate={monthDate}
          pendingFocusTaskId={pendingFocusTaskId}
          recurrenceRules={recurrenceRules}
          onAddTask={addTask}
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
          onPriorityChangeTask={updateTaskPriority}
          onRecurrenceChange={updateRecurrenceSchedule}
          onDeleteSelectedItems={batchDeleteItems}
          onRescheduleTask={rescheduleTask}
          onBatchReschedule={batchRescheduleItems}
          onBatchComplete={batchCompleteItems}
          onTimeChangeTask={updateTaskTime}
          onWeekChange={changeWeek}
          onSelectDate={setSelectedDate}
          onToday={goToday}
          onToggleTask={toggleTask}
          selectedDate={selectedDate}
          saveError={saveError}
          saveStatus={saveStatus}
          showCompletedTasks={settings.showCompletedTasks}
          showLunarLabels={settings.showLunarLabels}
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
          inboxTasks={inboxTasks}
          todayKey={todayKey}
          onUpdateReview={updateWeekReview}
          onMoveInboxToWeekPlan={moveInboxTaskToWeekPlan}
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
