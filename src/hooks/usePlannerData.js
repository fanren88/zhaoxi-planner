import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  DEFAULT_SETTINGS,
  initializePlannerData,
  isTauriRuntime,
  loadInitialPlannerData,
  persistPlannerData,
} from "../data/plannerStore.js";
import { getErrorMessage } from "../utils/errors.js";

const initialTasks = {};

const initialPlans = {
  week: {},
  month: {},
  year: {},
};

export function usePlannerData() {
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
  const lastPersistedRef = useRef(null);

  const saveNow = useCallback(async (force = false) => {
    if (!readyRef.current) return false;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (savePromiseRef.current) return savePromiseRef.current;

    const savePromise = (async () => {
      let shouldSave = force || dirtyRef.current;
      let wroteChanges = false;
      while (shouldSave) {
        dirtyRef.current = false;
        const serialized = JSON.stringify(latestSnapshotRef.current);
        if (serialized !== lastPersistedRef.current) {
          setSaveStatus("saving");
          try {
            await persistPlannerData(latestSnapshotRef.current);
            lastPersistedRef.current = serialized;
            wroteChanges = true;
          } catch (error) {
            dirtyRef.current = true;
            setSaveError(getErrorMessage(error));
            setSaveStatus("failed");
            return false;
          }
        }
        shouldSave = dirtyRef.current;
      }
      if (wroteChanges) {
        window.dispatchEvent(new CustomEvent("zhaoxi:planner-saved"));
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

    // 与持久化 effect 相同的键序构造，保证恢复后的回写可被“内容未变”跳过
    const nextSnapshot = {
      categories: snapshot.categories || [],
      dailyTasks: snapshot.dailyTasks,
      dailyNotes: snapshot.dailyNotes,
      periodPlans: snapshot.periodPlans,
      goals: snapshot.goals || [],
      recurrenceRules: snapshot.recurrenceRules || [],
      inboxTasks: snapshot.inboxTasks || [],
      deletedRecords: snapshot.deletedRecords || [],
      weekReviews: snapshot.weekReviews || {},
      settings: snapshot.settings,
    };
    setSaveStatus("saving");
    try {
      await persistPlannerData(nextSnapshot);
      lastPersistedRef.current = JSON.stringify(nextSnapshot);
    } catch (error) {
      setSaveError(getErrorMessage(error));
      setSaveStatus("failed");
      return false;
    }

    latestSnapshotRef.current = nextSnapshot;
    dailyNotesRef.current = nextSnapshot.dailyNotes;
    dirtyRef.current = false;
    setCategories(nextSnapshot.categories);
    setTasksByDate(nextSnapshot.dailyTasks);
    setPlans(nextSnapshot.periodPlans);
    setGoals(nextSnapshot.goals);
    setRecurrenceRules(nextSnapshot.recurrenceRules);
    setInboxTasks(nextSnapshot.inboxTasks);
    setDeletedRecords(nextSnapshot.deletedRecords);
    setWeekReviews(nextSnapshot.weekReviews);
    setSettings(nextSnapshot.settings);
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
