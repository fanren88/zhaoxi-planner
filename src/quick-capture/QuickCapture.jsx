import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  DEFAULT_SETTINGS,
  initializePlannerData,
  isTauriRuntime,
} from "../data/plannerStore.js";

function toKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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

export function QuickCapture() {
  const tauriRuntime = isTauriRuntime();
  const [title, setTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [destination, setDestination] = useState("today");
  const [errorMessage, setErrorMessage] = useState("");
  const [theme, setTheme] = useState(DEFAULT_SETTINGS.theme);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!tauriRuntime) return undefined;
    let cancelled = false;
    initializePlannerData({
      dailyTasks: {},
      dailyNotes: {},
      periodPlans: {},
      settings: DEFAULT_SETTINGS,
    })
      .then((snapshot) => {
        if (cancelled) return;
        setTheme(snapshot.settings.theme);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [tauriRuntime]);

  useTheme(theme);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!tauriRuntime) return undefined;
    let unlisten;
    let cancelled = false;
    import("@tauri-apps/api/event").then(({ listen }) => {
      if (cancelled) return;
      listen("quick-capture-shown", () => {
        setTitle("");
        setErrorMessage("");
        setSubmitting(false);
        setDestination("today");
        inputRef.current?.focus();
      }).then((fn) => {
        unlisten = fn;
      });
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [tauriRuntime]);

  const placeholder = useMemo(() => {
    const now = new Date();
    const weekdays = ["日", "一", "二", "三", "四", "五", "六"];
    return `${now.getMonth() + 1}月${now.getDate()}日 周${weekdays[now.getDay()]} · 想到什么？`;
  }, []);

  async function hideWindow() {
    if (!tauriRuntime) return;
    try {
      await getCurrentWindow().hide();
    } catch {
      // ignore
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = title.trim();
    if (!trimmed) {
      await hideWindow();
      return;
    }
    setSubmitting(true);
    setErrorMessage("");
    try {
      const result = await invoke("quick_capture_add_task", {
        title: trimmed,
        dateKey: toKey(new Date()),
        destination,
      });
      await emit("task-added", result);
      setTitle("");
      await hideWindow();
    } catch (error) {
      const message = typeof error === "string" ? error : (error?.message ?? "保存失败");
      setErrorMessage(message);
      setSubmitting(false);
    }
  }

  function handleKeyDown(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    hideWindow();
  }

  return (
    <form className="quick-capture" onSubmit={handleSubmit}>
      <input
        ref={inputRef}
        className="quick-capture__input"
        type="text"
        value={title}
        placeholder={tauriRuntime ? placeholder : "仅桌面版可用"}
        disabled={!tauriRuntime || submitting}
        autoComplete="off"
        spellCheck={false}
        onKeyDown={handleKeyDown}
        onChange={(event) => setTitle(event.target.value)}
      />
      <div className="quick-capture__hint">
        {errorMessage ? (
          <span className="quick-capture__error">{errorMessage}</span>
        ) : (
          <span>回车保存 · Esc 取消</span>
        )}
        <div className="quick-capture__destination" role="group" aria-label="保存位置">
          <button
            aria-pressed={destination === "today"}
            className={destination === "today" ? "is-active" : ""}
            onClick={() => setDestination("today")}
            type="button"
          >今天</button>
          <button
            aria-pressed={destination === "inbox"}
            className={destination === "inbox" ? "is-active" : ""}
            onClick={() => setDestination("inbox")}
            type="button"
          >待安排</button>
        </div>
      </div>
    </form>
  );
}
