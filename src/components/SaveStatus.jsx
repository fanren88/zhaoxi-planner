export const SAVE_STATUS_LABELS = {
  loading: "正在读取",
  saving: "正在保存",
  failed: "保存失败",
};

export function SaveStatus({ className, error, onRetry, status }) {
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
