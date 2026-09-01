export const DELETED_RECORD_RETENTION_DAYS = 7;

function timestamp(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isDeletedRecordActive(record) {
  return Boolean(
    record?.deletedAt
    && (!record.restoredAt || timestamp(record.deletedAt) >= timestamp(record.restoredAt)),
  );
}

export function deletedRecordId(entityType, entityId) {
  return `deleted:${entityType}:${entityId}`;
}

export function createDeletedRecord({
  entityId,
  entityType,
  origin,
  payload,
  title,
  visible = true,
}, deletedAt = new Date().toISOString()) {
  return {
    id: deletedRecordId(entityType, entityId),
    entityType,
    entityId,
    title: title || "",
    deletedAt,
    visible,
    origin: origin || {},
    ...(payload === undefined ? {} : { payload }),
  };
}

export function upsertDeletedRecord(records, nextRecord) {
  return [
    ...(records || []).filter((record) => record.id !== nextRecord.id),
    nextRecord,
  ];
}

export function restoreDeletedRecord(records, recordId, restoredAt = new Date().toISOString()) {
  return (records || []).map((record) => (
    record.id === recordId ? { ...record, restoredAt } : record
  ));
}

export function purgeExpiredDeletedRecords(
  records,
  now = new Date().toISOString(),
  retentionDays = DELETED_RECORD_RETENTION_DAYS,
) {
  const cutoff = timestamp(now) - retentionDays * 24 * 60 * 60 * 1000;
  return (records || []).map((record) => {
    if (!isDeletedRecordActive(record) || timestamp(record.deletedAt) > cutoff) return record;
    const { payload: _payload, ...tombstone } = record;
    return { ...tombstone, visible: false, purgedAt: record.purgedAt || now };
  });
}

export function activeTrashRecords(records) {
  return (records || [])
    .filter((record) => isDeletedRecordActive(record) && record.visible && record.payload !== undefined)
    .sort((left, right) => timestamp(right.deletedAt) - timestamp(left.deletedAt));
}

export function hasActiveDeletion(records, entityType, entityId) {
  return (records || []).some((record) => (
    record.entityType === entityType
    && record.entityId === entityId
    && isDeletedRecordActive(record)
  ));
}

function removePeriodTask(periodPlans, entityId) {
  return Object.fromEntries(["week", "month", "year"].map((period) => [
    period,
    Object.fromEntries(Object.entries(periodPlans?.[period] || {}).map(([periodKey, plan]) => [
      periodKey,
      {
        ...plan,
        tasks: (plan.tasks || []).filter((task) => task.id !== entityId),
      },
    ])),
  ]));
}

export function applyActiveDeletions(snapshot) {
  const records = snapshot.deletedRecords || [];
  let periodPlans = snapshot.periodPlans;
  let dailyTasks = Object.fromEntries(
    Object.entries(snapshot.dailyTasks || {}).map(([dateKey, tasks]) => [
      dateKey,
      tasks.filter((task) => !hasActiveDeletion(records, "daily-task", task.id)),
    ]),
  );
  let recurrenceRules = snapshot.recurrenceRules || [];
  for (const record of records.filter(isDeletedRecordActive)) {
    if (record.entityType === "period-task") {
      periodPlans = removePeriodTask(periodPlans, record.entityId);
    }
    if (record.entityType === "recurrence-series") {
      const recurrenceId = record.origin?.recurrenceId || record.payload?.rule?.id;
      const boundary = record.origin?.dateKey;
      if (recurrenceId && boundary) {
        dailyTasks = Object.fromEntries(
          Object.entries(dailyTasks).map(([dateKey, tasks]) => [
            dateKey,
            tasks.filter((task) => !(
              task.recurrenceId === recurrenceId
              && (task.occurrenceDate || dateKey) >= boundary
            )),
          ]),
        );
        recurrenceRules = recurrenceRules.map((rule) => (
          rule.id === recurrenceId
            ? {
              ...rule,
              endsOn: rule.endsOn && rule.endsOn < boundary
                ? rule.endsOn
                : previousDateKey(boundary),
            }
            : rule
        ));
      }
    }
  }
  return {
    ...snapshot,
    dailyTasks,
    periodPlans,
    goals: (snapshot.goals || []).filter(
      (goal) => !hasActiveDeletion(records, "long-term-goal", goal.id),
    ),
    inboxTasks: (snapshot.inboxTasks || []).filter(
      (task) => !hasActiveDeletion(records, "inbox-task", task.id),
    ),
    recurrenceRules: recurrenceRules.filter(
      (rule) => !hasActiveDeletion(records, "recurrence-rule", rule.id),
    ),
  };
}

function previousDateKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  date.setDate(date.getDate() - 1);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
