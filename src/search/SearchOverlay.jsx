import { useEffect, useMemo, useRef } from "react";

const GROUP_LABEL = {
  day: "日任务",
  inbox: "待办",
  week: "周计划",
  month: "月计划",
  year: "年计划",
  "long-term": "长期目标",
};

const GROUP_ORDER = ["day", "inbox", "week", "month", "year", "long-term"];

function groupOf(result) {
  if (result.source.kind === "day") return "day";
  if (result.source.kind === "inbox") return "inbox";
  if (result.source.kind === "goal") return "long-term";
  return result.source.period;
}

function buildGroups(results) {
  const buckets = { day: [], inbox: [], week: [], month: [], year: [], "long-term": [] };
  results.forEach((result, index) => {
    buckets[groupOf(result)].push({ result, flatIndex: index });
  });
  return GROUP_ORDER
    .filter((key) => buckets[key].length)
    .map((key) => ({ key, label: GROUP_LABEL[key], items: buckets[key] }));
}

export function SearchOverlay({
  query,
  setQuery,
  results,
  selected,
  setSelected,
  onClose,
  onSelect,
}) {
  const inputRef = useRef(null);
  const selectedRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const groups = useMemo(() => buildGroups(results), [results]);

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelected((current) => Math.min(current + 1, results.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelected((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const result = results[selected];
      if (result) onSelect(result);
    }
  }

  function handleBackdropMouseDown(event) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <div
      className="search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="搜索"
      onMouseDown={handleBackdropMouseDown}
    >
      <div className="search-overlay__card">
        <div className="search-overlay__input-row">
          <input
            ref={inputRef}
            className="search-overlay__input"
            type="text"
            value={query}
            placeholder="搜索任务或长期目标…"
            autoComplete="off"
            spellCheck={false}
            onKeyDown={handleKeyDown}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelected(0);
            }}
          />
          <span className="search-overlay__hint">↑↓ 选择 · Enter 跳转 · Esc 关闭</span>
        </div>

        <div className="search-overlay__results">
          {!query.trim() ? (
            <div className="search-overlay__empty">输入关键词搜索任务或长期目标</div>
          ) : results.length === 0 ? (
            <div className="search-overlay__empty">没有匹配的内容</div>
          ) : (
            groups.map((group) => (
              <section key={group.key} className="search-overlay__group">
                <h3 className="search-overlay__group-title">{group.label}</h3>
                <ul className="search-overlay__list">
                  {group.items.map(({ result, flatIndex }) => (
                    <li
                      key={result.resultId || result.taskId}
                      ref={flatIndex === selected ? selectedRef : undefined}
                      className={`search-overlay__item${
                        flatIndex === selected ? " is-selected" : ""
                      }${result.completed ? " is-completed" : ""}`}
                      onMouseEnter={() => setSelected(flatIndex)}
                      onClick={() => onSelect(result)}
                    >
                      <span className="search-overlay__item-title">
                        {result.title}
                      </span>
                      <span className="search-overlay__item-source">
                        {result.source.label}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
