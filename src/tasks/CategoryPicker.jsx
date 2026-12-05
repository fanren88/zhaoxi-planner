import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconTag } from "@tabler/icons-react";
import { useAnchoredPopover, useDismissiblePopover } from "../hooks/usePopovers.js";
import { getErrorMessage } from "../utils/errors.js";

export function CategoryPicker({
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
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const inputRef = useRef(null);
  const position = useAnchoredPopover(open, triggerRef, popoverRef, "end", ".day-panel");
  const selectedCategory = categories.find((category) => category.id === value);

  useDismissiblePopover(open, wrapRef, setOpen, popoverRef);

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
        ref={triggerRef}
        title={selectedCategory ? `类别：${selectedCategory.name}` : "设置类别"}
        type="button"
      >
        <IconTag size={showLabel ? 18 : 16} stroke={1.65} aria-hidden="true" />
        {showLabel ? <span>{selectedCategory?.name || "类别"}</span> : null}
      </button>
      {open ? createPortal(
        <div
          aria-label={`设置“${label}”的类别`}
          className="category-popover"
          ref={popoverRef}
          role="dialog"
          style={position}
        >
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
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
