import { useEffect, useState } from "react";
import { getLocalDateKey, millisecondsUntilNextLocalDay } from "../data/currentDate.js";

export function useCurrentDateKey() {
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
