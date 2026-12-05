import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  IconAdjustmentsHorizontal,
  IconArrowsVertical,
  IconCalendarMonth,
  IconBolt,
  IconCheck,
  IconChevronRight,
  IconCloudCheck,
  IconCloudOff,
  IconCommand,
  IconCornerDownLeft,
  IconLayoutGrid,
  IconDatabaseExport,
  IconDatabaseImport,
  IconDeviceDesktop,
  IconMoon,
  IconPalette,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconSun,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import shortcutCatalog from "../data/shortcuts.json";
import { getCategoryReferenceCount } from "../data/categories.js";
import { activeTrashRecords } from "../data/deletedRecords.js";
import { getErrorMessage } from "../utils/errors.js";
import { getICloudSyncPresentation } from "../sync/icloudSyncStatus.js";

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
  "inbox-task": "待办",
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

export function SettingsView({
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
  const skinOptions = [
    { description: "经典的苹果风格界面", id: "default", label: "默认", palette: ["#f5f5f7", "#ffffff", "#1c1c1e"] },
    { description: "冷静的中性灰极简风", id: "graphite", label: "石墨", palette: ["#f3f3f5", "#ffffff", "#0e0e10"] },
    { description: "自然沉稳的绿调界面", id: "pine", label: "墨绿", palette: ["#f1f4ef", "#fbfdfa", "#0c110d"] },
  ];
  const accentOptions = [
    { id: "blue", label: "蓝色" },
    { id: "indigo", label: "靛紫" },
    { id: "purple", label: "紫色" },
    { id: "pink", label: "粉色" },
    { id: "orange", label: "橙色" },
    { id: "green", label: "绿色" },
  ];
  const shortcutIcons = {
    cancel: IconX,
    confirm: IconCornerDownLeft,
    "new-task": IconPlus,
    search: IconSearch,
    "search-navigation": IconArrowsVertical,
    today: IconCalendarMonth,
    "view-switch": IconLayoutGrid,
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
                    <strong>显示农历</strong>
                    <small>在月历和周历的日期旁展示农历日、节气与传统节日。</small>
                  </span>
                  <span className="settings-row__state">
                    {settings.showLunarLabels ? "已开启" : "已关闭"}
                  </span>
                  <input
                    checked={settings.showLunarLabels}
                    onChange={(event) => setSettings((current) => ({
                      ...current,
                      showLunarLabels: event.target.checked,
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
            <div className="settings-appearance-options">
              <section className="settings-group">
                <p className="settings-group__label">皮肤</p>
                <div className="settings-theme-options" role="group" aria-label="皮肤">
                  {skinOptions.map((option) => {
                    const selected = settings.skin === option.id;
                    return (
                      <button
                        aria-pressed={selected}
                        className={`settings-theme-option${selected ? " is-active" : ""}`}
                        key={option.id}
                        onClick={() => setSettings((current) => ({ ...current, skin: option.id }))}
                        type="button"
                      >
                        <span className="settings-skin-option__palette" aria-hidden="true">
                          {option.palette.map((color) => (
                            <i key={color} style={{ background: color }} />
                          ))}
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
              </section>
              <section className="settings-group">
                <p className="settings-group__label">明暗</p>
                <div className="settings-theme-options" role="group" aria-label="主题明暗">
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
              </section>
              <section className="settings-group">
                <p className="settings-group__label">强调色</p>
                <div className="settings-accent-row" role="group" aria-label="强调色">
                  {accentOptions.map((option) => {
                    const selected = settings.accent === option.id;
                    return (
                      <button
                        aria-label={option.label}
                        aria-pressed={selected}
                        className={`settings-accent-dot settings-accent-dot--${option.id}${selected ? " is-active" : ""}`}
                        key={option.id}
                        onClick={() => setSettings((current) => ({ ...current, accent: option.id }))}
                        title={option.label}
                        type="button"
                      >
                        {selected ? <IconCheck size={13} stroke={2.6} aria-hidden="true" /> : null}
                      </button>
                    );
                  })}
                </div>
              </section>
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
                    const ShortcutIcon = shortcut.icon || IconCommand;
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
