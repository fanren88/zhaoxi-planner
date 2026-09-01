export function getErrorMessage(error) {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  return "本地数据操作失败";
}
