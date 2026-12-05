use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use tauri::State;

const CURRENT_SCHEMA_VERSION: i64 = 8;
const LEGACY_MIGRATION_KEY: &str = "legacy_local_storage_v1";

#[derive(Debug)]
pub struct DatabaseState {
    path: PathBuf,
}

impl DatabaseState {
    pub fn new(path: PathBuf) -> Self {
        Self { path }
    }
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPayload {
    pub id: String,
    pub title: String,
    pub completed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub overdue_reviewed_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recurrence_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub occurrence_date: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryPayload {
    pub id: String,
    pub name: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodPlanPayload {
    #[serde(default)]
    pub period_key: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub range: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub tasks: Vec<TaskPayload>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoalPayload {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub note: String,
    pub status: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub achieved_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub archived_at: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecurrenceRulePayload {
    pub id: String,
    pub title: String,
    pub frequency: String,
    #[serde(default)]
    pub weekdays: Vec<i64>,
    pub starts_on: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ends_on: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub time: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    pub materialized_through: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InboxTaskPayload {
    pub id: String,
    pub title: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub category_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub target_date: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedRecordPayload {
    pub id: String,
    pub entity_type: String,
    pub entity_id: String,
    #[serde(default)]
    pub title: String,
    pub deleted_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub restored_at: Option<String>,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default)]
    pub origin: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub payload: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub purged_at: Option<String>,
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlannerSnapshot {
    #[serde(default)]
    pub categories: Vec<CategoryPayload>,
    #[serde(default)]
    pub daily_tasks: BTreeMap<String, Vec<TaskPayload>>,
    #[serde(default)]
    pub daily_notes: BTreeMap<String, String>,
    #[serde(default)]
    pub period_plans: BTreeMap<String, BTreeMap<String, PeriodPlanPayload>>,
    #[serde(default)]
    pub goals: Vec<GoalPayload>,
    #[serde(default)]
    pub recurrence_rules: Vec<RecurrenceRulePayload>,
    #[serde(default)]
    pub inbox_tasks: Vec<InboxTaskPayload>,
    #[serde(default)]
    pub deleted_records: Vec<DeletedRecordPayload>,
    #[serde(default)]
    pub week_reviews: BTreeMap<String, String>,
    #[serde(default)]
    pub settings: BTreeMap<String, Value>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseStatus {
    schema_version: i64,
    is_empty: bool,
    database_path: String,
}

pub fn initialize(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("无法创建数据目录：{error}"))?;
    }

    let mut connection = open_connection(path)?;
    migrate_schema(&mut connection)
}

fn open_connection(path: &Path) -> Result<Connection, String> {
    let connection = Connection::open(path).map_err(|error| format!("无法打开数据库：{error}"))?;
    configure_connection(&connection)?;
    Ok(connection)
}

fn configure_connection(connection: &Connection) -> Result<(), String> {
    connection
        .pragma_update(None, "foreign_keys", "ON")
        .map_err(|error| format!("无法启用数据库外键：{error}"))?;
    connection
        .pragma_update(None, "journal_mode", "WAL")
        .map_err(|error| format!("无法启用数据库日志：{error}"))?;
    connection
        .pragma_update(None, "synchronous", "NORMAL")
        .map_err(|error| format!("无法配置数据库同步模式：{error}"))?;
    Ok(())
}

fn migrate_schema(connection: &mut Connection) -> Result<(), String> {
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS schema_migrations (
         version INTEGER PRIMARY KEY,
         applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       );",
        )
        .map_err(|error| format!("无法初始化数据库版本表：{error}"))?;

    let current_version = connection
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|error| format!("无法读取数据库版本：{error}"))?;

    if current_version >= CURRENT_SCHEMA_VERSION {
        return Ok(());
    }

    let transaction = connection
        .transaction()
        .map_err(|error| format!("无法开始数据库升级：{error}"))?;

    if current_version < 1 {
        transaction
            .execute_batch(
                "CREATE TABLE plans (
         id TEXT PRIMARY KEY,
         period_type TEXT NOT NULL CHECK (period_type IN ('day', 'week', 'month', 'year')),
         period_key TEXT NOT NULL,
         note TEXT NOT NULL DEFAULT '',
         created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
         updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
         UNIQUE(period_type, period_key)
       );

       CREATE TABLE tasks (
         id TEXT PRIMARY KEY,
         plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
         title TEXT NOT NULL CHECK (length(trim(title)) > 0),
         completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
         sort_order INTEGER NOT NULL DEFAULT 0,
         created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
         updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
         completed_at TEXT,
         deleted_at TEXT
       );

       CREATE INDEX tasks_plan_sort_idx ON tasks(plan_id, sort_order);

       CREATE TABLE app_settings (
         key TEXT PRIMARY KEY,
         value TEXT NOT NULL,
         updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       );",
            )
            .map_err(|error| format!("无法创建数据库结构：{error}"))?;

        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (1)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 2 {
        transaction
            .execute(
                "ALTER TABLE tasks ADD COLUMN scheduled_time TEXT
                 CHECK (
                   scheduled_time IS NULL OR
                   (
                     length(scheduled_time) = 5 AND
                     substr(scheduled_time, 3, 1) = ':' AND
                     substr(scheduled_time, 1, 2) BETWEEN '00' AND '23' AND
                     substr(scheduled_time, 4, 2) BETWEEN '00' AND '59'
                   )
                 )",
                [],
            )
            .map_err(|error| format!("无法添加任务时间字段：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (2)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 3 {
        transaction
            .execute("ALTER TABLE tasks ADD COLUMN overdue_reviewed_at TEXT", [])
            .map_err(|error| format!("无法添加逾期整理状态：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (3)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 4 {
        transaction
            .execute_batch(
                "CREATE TABLE goals (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL CHECK (length(trim(title)) > 0),
                   note TEXT NOT NULL DEFAULT '',
                   status TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'achieved', 'archived')),
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL,
                   achieved_at TEXT,
                   archived_at TEXT
                 );

                 CREATE INDEX goals_status_sort_idx ON goals(status, sort_order);",
            )
            .map_err(|error| format!("无法创建长期目标数据结构：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (4)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 5 {
        transaction
            .execute_batch(
                "CREATE TABLE categories (
                   id TEXT PRIMARY KEY,
                   name TEXT NOT NULL COLLATE NOCASE UNIQUE
                     CHECK (length(trim(name)) BETWEEN 1 AND 20),
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL
                 );

                 ALTER TABLE tasks ADD COLUMN category_id TEXT
                   REFERENCES categories(id) ON DELETE RESTRICT;

                 CREATE INDEX tasks_category_idx ON tasks(category_id);",
            )
            .map_err(|error| format!("无法创建任务类别数据结构：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (5)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 6 {
        transaction
            .execute_batch(
                "CREATE TABLE recurrence_rules (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL CHECK (length(trim(title)) > 0),
                   frequency TEXT NOT NULL
                     CHECK (frequency IN ('daily', 'weekdays', 'weekly', 'monthly', 'yearly')),
                   weekdays_json TEXT NOT NULL DEFAULT '[]',
                   starts_on TEXT NOT NULL,
                   ends_on TEXT,
                   scheduled_time TEXT,
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
                   materialized_through TEXT NOT NULL,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );

                 CREATE INDEX recurrence_rules_category_idx
                   ON recurrence_rules(category_id);

                 CREATE TABLE inbox_tasks (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL CHECK (length(trim(title)) > 0),
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );

                 CREATE INDEX inbox_tasks_category_idx ON inbox_tasks(category_id);

                 CREATE TABLE deleted_records (
                   id TEXT PRIMARY KEY,
                   entity_type TEXT NOT NULL,
                   entity_id TEXT NOT NULL,
                   title TEXT NOT NULL DEFAULT '',
                   deleted_at TEXT NOT NULL,
                   restored_at TEXT,
                   visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
                   origin_json TEXT NOT NULL DEFAULT '{}',
                   payload_json TEXT,
                   purged_at TEXT
                 );

                 CREATE INDEX deleted_records_deleted_at_idx
                   ON deleted_records(deleted_at DESC);

                 ALTER TABLE tasks ADD COLUMN recurrence_id TEXT
                   REFERENCES recurrence_rules(id) ON DELETE SET NULL;
                 ALTER TABLE tasks ADD COLUMN occurrence_date TEXT;

                 CREATE INDEX tasks_recurrence_occurrence_idx
                   ON tasks(recurrence_id, occurrence_date);",
            )
            .map_err(|error| format!("无法创建重复任务、待办和最近删除结构：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (6)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 7 {
        transaction
            .execute_batch(
                "ALTER TABLE tasks ADD COLUMN priority TEXT
                   CHECK (priority IS NULL OR priority IN ('high', 'medium', 'low'));

                 ALTER TABLE inbox_tasks ADD COLUMN priority TEXT
                   CHECK (priority IS NULL OR priority IN ('high', 'medium', 'low'));

                 ALTER TABLE recurrence_rules ADD COLUMN priority TEXT
                   CHECK (priority IS NULL OR priority IN ('high', 'medium', 'low'));",
            )
            .map_err(|error| format!("无法添加任务优先级字段：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (7)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    if current_version < 8 {
        transaction
            .execute_batch(
                "ALTER TABLE inbox_tasks ADD COLUMN note TEXT;

                 ALTER TABLE inbox_tasks ADD COLUMN target_date TEXT
                   CHECK (target_date IS NULL OR length(target_date) = 10);",
            )
            .map_err(|error| format!("无法添加待办备注与预定日期字段：{error}"))?;
        transaction
            .execute("INSERT INTO schema_migrations(version) VALUES (8)", [])
            .map_err(|error| format!("无法记录数据库版本：{error}"))?;
    }

    transaction
        .commit()
        .map_err(|error| format!("无法完成数据库升级：{error}"))
}

fn schema_version(connection: &Connection) -> Result<i64, String> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
            [],
            |row| row.get(0),
        )
        .map_err(|error| format!("无法读取数据库版本：{error}"))
}

fn database_is_empty(connection: &Connection) -> Result<bool, String> {
    let plan_count = connection
        .query_row("SELECT COUNT(*) FROM plans", [], |row| row.get::<_, i64>(0))
        .map_err(|error| format!("无法检查数据库内容：{error}"))?;
    let goal_count = connection
        .query_row("SELECT COUNT(*) FROM goals", [], |row| row.get::<_, i64>(0))
        .map_err(|error| format!("无法检查长期目标：{error}"))?;
    let category_count = connection
        .query_row("SELECT COUNT(*) FROM categories", [], |row| {
            row.get::<_, i64>(0)
        })
        .map_err(|error| format!("无法检查任务类别：{error}"))?;
    let inbox_count = connection
        .query_row("SELECT COUNT(*) FROM inbox_tasks", [], |row| {
            row.get::<_, i64>(0)
        })
        .map_err(|error| format!("无法检查待办任务：{error}"))?;
    let recurrence_count = connection
        .query_row("SELECT COUNT(*) FROM recurrence_rules", [], |row| {
            row.get::<_, i64>(0)
        })
        .map_err(|error| format!("无法检查重复规则：{error}"))?;
    Ok(plan_count == 0
        && goal_count == 0
        && category_count == 0
        && inbox_count == 0
        && recurrence_count == 0)
}

fn load_snapshot(connection: &Connection) -> Result<PlannerSnapshot, String> {
    let mut plan_statement = connection
        .prepare(
            "SELECT id, period_type, period_key, note
       FROM plans
       ORDER BY period_type, period_key",
        )
        .map_err(|error| format!("无法读取计划：{error}"))?;

    let plan_rows = plan_statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
            ))
        })
        .map_err(|error| format!("无法查询计划：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析计划：{error}"))?;
    drop(plan_statement);

    let mut snapshot = PlannerSnapshot::default();
    let mut category_statement = connection
        .prepare(
            "SELECT id, name, created_at
             FROM categories
             ORDER BY sort_order, created_at, id",
        )
        .map_err(|error| format!("无法读取任务类别：{error}"))?;
    snapshot.categories = category_statement
        .query_map([], |row| {
            Ok(CategoryPayload {
                id: row.get(0)?,
                name: row.get(1)?,
                created_at: row.get(2)?,
            })
        })
        .map_err(|error| format!("无法查询任务类别：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析任务类别：{error}"))?;
    drop(category_statement);

    let mut task_statement = connection
        .prepare(
            "SELECT id, title, completed, scheduled_time, overdue_reviewed_at, category_id,
                    recurrence_id, occurrence_date, priority
   FROM tasks
   WHERE plan_id = ?1 AND deleted_at IS NULL
   ORDER BY sort_order, created_at, id",
        )
        .map_err(|error| format!("无法读取任务：{error}"))?;

    for (plan_id, period_type, period_key, note) in plan_rows {
        let tasks = task_statement
            .query_map([&plan_id], |row| {
                Ok(TaskPayload {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    completed: row.get::<_, i64>(2)? != 0,
                    time: row.get(3)?,
                    overdue_reviewed_at: row.get(4)?,
                    category_id: row.get(5)?,
                    recurrence_id: row.get(6)?,
                    occurrence_date: row.get(7)?,
                    priority: row.get(8)?,
                })
            })
            .map_err(|error| format!("无法查询任务：{error}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("无法解析任务：{error}"))?;

        if period_type == "day" {
            if !tasks.is_empty() {
                snapshot.daily_tasks.insert(period_key.clone(), tasks);
            }
            if !note.is_empty() {
                snapshot.daily_notes.insert(period_key, note);
            }
        } else {
            snapshot
                .period_plans
                .entry(period_type)
                .or_default()
                .insert(
                    period_key.clone(),
                    PeriodPlanPayload {
                        period_key,
                        title: String::new(),
                        range: String::new(),
                        note,
                        tasks,
                    },
                );
        }
    }

    let mut goal_statement = connection
        .prepare(
            "SELECT id, title, note, status, created_at, updated_at, achieved_at, archived_at
             FROM goals
             ORDER BY sort_order, created_at, id",
        )
        .map_err(|error| format!("无法读取长期目标：{error}"))?;
    snapshot.goals = goal_statement
        .query_map([], |row| {
            Ok(GoalPayload {
                id: row.get(0)?,
                title: row.get(1)?,
                note: row.get(2)?,
                status: row.get(3)?,
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
                achieved_at: row.get(6)?,
                archived_at: row.get(7)?,
            })
        })
        .map_err(|error| format!("无法查询长期目标：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析长期目标：{error}"))?;
    drop(goal_statement);

    let mut recurrence_statement = connection
        .prepare(
            "SELECT id, title, frequency, weekdays_json, starts_on, ends_on,
                    scheduled_time, category_id, priority, materialized_through, created_at, updated_at
             FROM recurrence_rules
             ORDER BY created_at, id",
        )
        .map_err(|error| format!("无法读取重复规则：{error}"))?;
    snapshot.recurrence_rules = recurrence_statement
        .query_map([], |row| {
            let weekdays_json = row.get::<_, String>(3)?;
            let weekdays = serde_json::from_str(&weekdays_json).unwrap_or_default();
            Ok(RecurrenceRulePayload {
                id: row.get(0)?,
                title: row.get(1)?,
                frequency: row.get(2)?,
                weekdays,
                starts_on: row.get(4)?,
                ends_on: row.get(5)?,
                time: row.get(6)?,
                category_id: row.get(7)?,
                priority: row.get(8)?,
                materialized_through: row.get(9)?,
                created_at: row.get(10)?,
                updated_at: row.get(11)?,
            })
        })
        .map_err(|error| format!("无法查询重复规则：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析重复规则：{error}"))?;
    drop(recurrence_statement);

    let mut inbox_statement = connection
        .prepare(
            "SELECT id, title, created_at, updated_at, category_id, priority, note, target_date
             FROM inbox_tasks
             ORDER BY sort_order, created_at, id",
        )
        .map_err(|error| format!("无法读取待办任务：{error}"))?;
    snapshot.inbox_tasks = inbox_statement
        .query_map([], |row| {
            Ok(InboxTaskPayload {
                id: row.get(0)?,
                title: row.get(1)?,
                created_at: row.get(2)?,
                updated_at: row.get(3)?,
                category_id: row.get(4)?,
                priority: row.get(5)?,
                note: row.get(6)?,
                target_date: row.get(7)?,
            })
        })
        .map_err(|error| format!("无法查询待办任务：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析待办任务：{error}"))?;
    drop(inbox_statement);

    let mut deleted_statement = connection
        .prepare(
            "SELECT id, entity_type, entity_id, title, deleted_at, restored_at,
                    visible, origin_json, payload_json, purged_at
             FROM deleted_records
             ORDER BY deleted_at DESC, id",
        )
        .map_err(|error| format!("无法读取最近删除：{error}"))?;
    snapshot.deleted_records = deleted_statement
        .query_map([], |row| {
            let origin_json = row.get::<_, String>(7)?;
            let payload_json = row.get::<_, Option<String>>(8)?;
            Ok(DeletedRecordPayload {
                id: row.get(0)?,
                entity_type: row.get(1)?,
                entity_id: row.get(2)?,
                title: row.get(3)?,
                deleted_at: row.get(4)?,
                restored_at: row.get(5)?,
                visible: row.get::<_, i64>(6)? != 0,
                origin: serde_json::from_str(&origin_json).unwrap_or(Value::Null),
                payload: payload_json.and_then(|value| serde_json::from_str(&value).ok()),
                purged_at: row.get(9)?,
            })
        })
        .map_err(|error| format!("无法查询最近删除：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析最近删除：{error}"))?;
    drop(deleted_statement);

    let mut setting_statement = connection
        .prepare("SELECT key, value FROM app_settings WHERE key LIKE 'user.%' ORDER BY key")
        .map_err(|error| format!("无法读取设置：{error}"))?;
    let settings = setting_statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| format!("无法查询设置：{error}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| format!("无法解析设置：{error}"))?;
    for (key, value) in settings {
        let setting_key = key.trim_start_matches("user.").to_string();
        let setting_value = serde_json::from_str(&value)
            .map_err(|error| format!("设置 {setting_key} 格式无效：{error}"))?;
        snapshot.settings.insert(setting_key, setting_value);
    }

    if let Some(week_reviews_json) = connection
        .query_row(
            "SELECT value FROM app_settings WHERE key = 'weekReviews'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| format!("无法读取周回顾：{error}"))?
    {
        snapshot.week_reviews = serde_json::from_str(&week_reviews_json)
            .map_err(|error| format!("周回顾格式无效：{error}"))?;
    }

    Ok(snapshot)
}

fn validate_task(task: &TaskPayload) -> Result<(), String> {
    if task.id.trim().is_empty() {
        return Err("任务缺少唯一标识".into());
    }
    if task.title.trim().is_empty() {
        return Err("空任务不能写入数据库".into());
    }
    if let Some(priority) = &task.priority {
        if !matches!(priority.as_str(), "high" | "medium" | "low") {
            return Err(format!("任务“{}”的优先级无效", task.title));
        }
    }
    if let Some(time) = &task.time {
        let bytes = time.as_bytes();
        let is_valid = bytes.len() == 5
            && bytes[2] == b':'
            && bytes[0].is_ascii_digit()
            && bytes[1].is_ascii_digit()
            && bytes[3].is_ascii_digit()
            && bytes[4].is_ascii_digit()
            && &time[0..2] <= "23"
            && &time[3..5] <= "59";
        if !is_valid {
            return Err(format!("任务“{}”的时间格式无效", task.title));
        }
    }
    Ok(())
}

fn validate_goal(goal: &GoalPayload) -> Result<(), String> {
    if goal.id.trim().is_empty() {
        return Err("长期目标缺少唯一标识".into());
    }
    if goal.title.trim().is_empty() {
        return Err("空的长期目标不能写入数据库".into());
    }
    if !matches!(goal.status.as_str(), "active" | "achieved" | "archived") {
        return Err(format!("长期目标“{}”的状态无效", goal.title));
    }
    if goal.created_at.trim().is_empty() || goal.updated_at.trim().is_empty() {
        return Err(format!("长期目标“{}”缺少记录时间", goal.title));
    }
    Ok(())
}

fn validate_category(category: &CategoryPayload) -> Result<(), String> {
    if category.id.trim().is_empty() {
        return Err("任务类别缺少唯一标识".into());
    }
    let name = category.name.trim();
    if name.is_empty() {
        return Err("任务类别名称不能为空".into());
    }
    if name.chars().count() > 20 {
        return Err(format!("任务类别“{name}”的名称不能超过 20 个字符"));
    }
    if category.created_at.trim().is_empty() {
        return Err(format!("任务类别“{name}”缺少创建时间"));
    }
    Ok(())
}

fn validate_recurrence_rule(rule: &RecurrenceRulePayload) -> Result<(), String> {
    if rule.id.trim().is_empty() || rule.title.trim().is_empty() {
        return Err("重复规则缺少标识或标题".into());
    }
    if !matches!(
        rule.frequency.as_str(),
        "daily" | "weekdays" | "weekly" | "monthly" | "yearly"
    ) {
        return Err(format!("重复规则“{}”的周期无效", rule.title));
    }
    if rule.frequency == "weekly"
        && (rule.weekdays.is_empty() || rule.weekdays.iter().any(|day| !(1..=7).contains(day)))
    {
        return Err(format!("重复规则“{}”缺少有效星期", rule.title));
    }
    if let Some(priority) = &rule.priority {
        if !matches!(priority.as_str(), "high" | "medium" | "low") {
            return Err(format!("重复规则“{}”的优先级无效", rule.title));
        }
    }
    Ok(())
}

fn validate_inbox_task(task: &InboxTaskPayload) -> Result<(), String> {
    if task.id.trim().is_empty() || task.title.trim().is_empty() {
        return Err("待办缺少标识或标题".into());
    }
    if task.created_at.trim().is_empty() || task.updated_at.trim().is_empty() {
        return Err(format!("待办“{}”缺少记录时间", task.title));
    }
    if let Some(priority) = &task.priority {
        if !matches!(priority.as_str(), "high" | "medium" | "low") {
            return Err(format!("待办“{}”的优先级无效", task.title));
        }
    }
    if let Some(target_date) = &task.target_date {
        let bytes = target_date.as_bytes();
        let is_valid = bytes.len() == 10
            && bytes[4] == b'-'
            && bytes[7] == b'-'
            && bytes
                .iter()
                .enumerate()
                .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit());
        if !is_valid {
            return Err(format!("待办“{}”的预定日期格式无效", task.title));
        }
    }
    Ok(())
}

fn insert_plan(
    transaction: &Transaction<'_>,
    period_type: &str,
    period_key: &str,
    note: &str,
    tasks: &[TaskPayload],
) -> Result<(), String> {
    if period_key.trim().is_empty() {
        return Err(format!("{period_type} 计划缺少周期标识"));
    }

    let plan_id = format!("plan:{period_type}:{period_key}");
    transaction
        .execute(
            "INSERT INTO plans(id, period_type, period_key, note) VALUES (?1, ?2, ?3, ?4)",
            params![plan_id, period_type, period_key, note],
        )
        .map_err(|error| format!("无法保存 {period_key} 计划：{error}"))?;

    for (sort_order, task) in tasks.iter().enumerate() {
        validate_task(task)?;
        if period_type != "day" && task.category_id.is_some() {
            return Err(format!("只有每日任务可以设置类别：{}", task.title));
        }
        transaction
            .execute(
                "INSERT INTO tasks(
                   id, plan_id, title, completed, sort_order, scheduled_time,
                   overdue_reviewed_at, category_id, recurrence_id, occurrence_date, priority, completed_at
                 )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11,
           CASE WHEN ?4 = 1 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') ELSE NULL END
         )",
                params![
                    task.id,
                    plan_id,
                    task.title.trim(),
                    i64::from(task.completed),
                    sort_order as i64,
                    task.time,
                    task.overdue_reviewed_at,
                    task.category_id,
                    task.recurrence_id,
                    task.occurrence_date,
                    task.priority
                ],
            )
            .map_err(|error| format!("无法保存任务“{}”：{error}", task.title))?;
    }

    Ok(())
}

fn write_snapshot(transaction: &Transaction<'_>, snapshot: &PlannerSnapshot) -> Result<(), String> {
    transaction
        .execute("DELETE FROM tasks", [])
        .map_err(|error| format!("无法更新任务：{error}"))?;
    transaction
        .execute("DELETE FROM plans", [])
        .map_err(|error| format!("无法更新计划：{error}"))?;
    transaction
        .execute("DELETE FROM inbox_tasks", [])
        .map_err(|error| format!("无法更新待办任务：{error}"))?;
    transaction
        .execute("DELETE FROM recurrence_rules", [])
        .map_err(|error| format!("无法更新重复规则：{error}"))?;
    transaction
        .execute("DELETE FROM categories", [])
        .map_err(|error| format!("无法更新任务类别：{error}"))?;

    for (sort_order, category) in snapshot.categories.iter().enumerate() {
        validate_category(category)?;
        transaction
            .execute(
                "INSERT INTO categories(id, name, sort_order, created_at)
                 VALUES (?1, ?2, ?3, ?4)",
                params![
                    category.id.trim(),
                    category.name.trim(),
                    sort_order as i64,
                    category.created_at
                ],
            )
            .map_err(|error| format!("无法保存任务类别“{}”：{error}", category.name))?;
    }

    for rule in &snapshot.recurrence_rules {
        validate_recurrence_rule(rule)?;
        let weekdays_json = serde_json::to_string(&rule.weekdays)
            .map_err(|error| format!("无法序列化重复星期：{error}"))?;
        transaction
            .execute(
                "INSERT INTO recurrence_rules(
                   id, title, frequency, weekdays_json, starts_on, ends_on,
                   scheduled_time, category_id, priority, materialized_through, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    rule.id,
                    rule.title.trim(),
                    rule.frequency,
                    weekdays_json,
                    rule.starts_on,
                    rule.ends_on,
                    rule.time,
                    rule.category_id,
                    rule.priority,
                    rule.materialized_through,
                    rule.created_at,
                    rule.updated_at,
                ],
            )
            .map_err(|error| format!("无法保存重复规则“{}”：{error}", rule.title))?;
    }

    for (sort_order, task) in snapshot.inbox_tasks.iter().enumerate() {
        validate_inbox_task(task)?;
        transaction
            .execute(
                "INSERT INTO inbox_tasks(
                   id, title, category_id, priority, note, target_date, sort_order, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    task.id,
                    task.title.trim(),
                    task.category_id,
                    task.priority,
                    task.note,
                    task.target_date,
                    sort_order as i64,
                    task.created_at,
                    task.updated_at,
                ],
            )
            .map_err(|error| format!("无法保存待办任务“{}”：{error}", task.title))?;
    }

    transaction
        .execute("DELETE FROM deleted_records", [])
        .map_err(|error| format!("无法更新最近删除：{error}"))?;
    for record in &snapshot.deleted_records {
        let origin_json = serde_json::to_string(&record.origin)
            .map_err(|error| format!("无法序列化删除位置：{error}"))?;
        let payload_json = record
            .payload
            .as_ref()
            .map(serde_json::to_string)
            .transpose()
            .map_err(|error| format!("无法序列化删除内容：{error}"))?;
        transaction
            .execute(
                "INSERT INTO deleted_records(
                   id, entity_type, entity_id, title, deleted_at, restored_at,
                   visible, origin_json, payload_json, purged_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                params![
                    record.id,
                    record.entity_type,
                    record.entity_id,
                    record.title,
                    record.deleted_at,
                    record.restored_at,
                    i64::from(record.visible),
                    origin_json,
                    payload_json,
                    record.purged_at,
                ],
            )
            .map_err(|error| format!("无法保存最近删除记录：{error}"))?;
    }

    let mut day_keys = snapshot
        .daily_tasks
        .keys()
        .chain(snapshot.daily_notes.keys())
        .cloned()
        .collect::<Vec<_>>();
    day_keys.sort();
    day_keys.dedup();

    for date_key in day_keys {
        let tasks = snapshot
            .daily_tasks
            .get(&date_key)
            .map(Vec::as_slice)
            .unwrap_or_default();
        let note = snapshot
            .daily_notes
            .get(&date_key)
            .map(String::as_str)
            .unwrap_or_default();
        if tasks.is_empty() && note.trim().is_empty() {
            continue;
        }
        insert_plan(transaction, "day", &date_key, note, tasks)?;
    }

    for (period_type, period_plans) in &snapshot.period_plans {
        if !matches!(period_type.as_str(), "week" | "month" | "year") {
            return Err(format!("不支持的计划周期：{period_type}"));
        }
        for (period_key, plan) in period_plans {
            if plan.tasks.is_empty() && plan.note.trim().is_empty() {
                continue;
            }
            insert_plan(
                transaction,
                period_type,
                period_key,
                &plan.note,
                &plan.tasks,
            )?;
        }
    }

    transaction
        .execute("DELETE FROM goals", [])
        .map_err(|error| format!("无法更新长期目标：{error}"))?;
    for (sort_order, goal) in snapshot.goals.iter().enumerate() {
        validate_goal(goal)?;
        transaction
            .execute(
                "INSERT INTO goals(
                   id, title, note, status, sort_order, created_at, updated_at,
                   achieved_at, archived_at
                 )
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    goal.id,
                    goal.title.trim(),
                    goal.note,
                    goal.status,
                    sort_order as i64,
                    goal.created_at,
                    goal.updated_at,
                    goal.achieved_at,
                    goal.archived_at
                ],
            )
            .map_err(|error| format!("无法保存长期目标“{}”：{error}", goal.title))?;
    }

    transaction
        .execute("DELETE FROM app_settings WHERE key LIKE 'user.%'", [])
        .map_err(|error| format!("无法更新设置：{error}"))?;
    for (key, value) in &snapshot.settings {
        let stored_key = format!("user.{key}");
        let stored_value = serde_json::to_string(value)
            .map_err(|error| format!("无法序列化设置 {key}：{error}"))?;
        transaction
            .execute(
                "INSERT INTO app_settings(key, value) VALUES (?1, ?2)",
                params![stored_key, stored_value],
            )
            .map_err(|error| format!("无法保存设置 {key}：{error}"))?;
    }

    transaction
        .execute("DELETE FROM app_settings WHERE key = 'weekReviews'", [])
        .map_err(|error| format!("无法更新周回顾：{error}"))?;
    if !snapshot.week_reviews.is_empty() {
        let week_reviews_json = serde_json::to_string(&snapshot.week_reviews)
            .map_err(|error| format!("无法序列化周回顾：{error}"))?;
        transaction
            .execute(
                "INSERT INTO app_settings(key, value) VALUES ('weekReviews', ?1)",
                params![week_reviews_json],
            )
            .map_err(|error| format!("无法保存周回顾：{error}"))?;
    }

    Ok(())
}

fn save_snapshot(connection: &mut Connection, snapshot: &PlannerSnapshot) -> Result<(), String> {
    let transaction = connection
        .transaction()
        .map_err(|error| format!("无法开始保存：{error}"))?;
    write_snapshot(&transaction, snapshot)?;
    transaction
    .execute(
      "INSERT INTO app_settings(key, value, updated_at)
       VALUES ('last_saved_at', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
      [],
    )
    .map_err(|error| format!("无法记录保存时间：{error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("无法完成保存：{error}"))
}

fn migrate_legacy_snapshot(
    connection: &mut Connection,
    snapshot: &PlannerSnapshot,
) -> Result<bool, String> {
    let migration_completed = connection
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            [LEGACY_MIGRATION_KEY],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| format!("无法检查旧数据迁移状态：{error}"))?
        .is_some();

    if migration_completed || !database_is_empty(connection)? {
        return Ok(false);
    }

    let transaction = connection
        .transaction()
        .map_err(|error| format!("无法开始旧数据迁移：{error}"))?;
    write_snapshot(&transaction, snapshot)?;
    transaction
        .execute(
            "INSERT INTO app_settings(key, value) VALUES (?1, 'completed')",
            [LEGACY_MIGRATION_KEY],
        )
        .map_err(|error| format!("无法记录旧数据迁移状态：{error}"))?;
    transaction
        .commit()
        .map_err(|error| format!("无法完成旧数据迁移：{error}"))?;
    Ok(true)
}

#[tauri::command]
pub fn get_database_status(state: State<'_, DatabaseState>) -> Result<DatabaseStatus, String> {
    let connection = open_connection(&state.path)?;
    Ok(DatabaseStatus {
        schema_version: schema_version(&connection)?,
        is_empty: database_is_empty(&connection)?,
        database_path: state.path.to_string_lossy().into_owned(),
    })
}

#[tauri::command]
pub fn load_planner_data(state: State<'_, DatabaseState>) -> Result<PlannerSnapshot, String> {
    let connection = open_connection(&state.path)?;
    load_snapshot(&connection)
}

#[tauri::command]
pub fn save_planner_data(
    state: State<'_, DatabaseState>,
    snapshot: PlannerSnapshot,
) -> Result<(), String> {
    let mut connection = open_connection(&state.path)?;
    save_snapshot(&mut connection, &snapshot)
}

#[tauri::command]
pub fn migrate_legacy_data(
    state: State<'_, DatabaseState>,
    snapshot: PlannerSnapshot,
) -> Result<bool, String> {
    let mut connection = open_connection(&state.path)?;
    migrate_legacy_snapshot(&mut connection, &snapshot)
}

fn append_day_task(
    connection: &mut Connection,
    date_key: &str,
    title: &str,
) -> Result<TaskPayload, String> {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return Err("空任务不能写入数据库".into());
    }
    let date_key = date_key.trim();
    if date_key.is_empty() {
        return Err("日期不能为空".into());
    }

    let transaction = connection
        .transaction()
        .map_err(|error| format!("无法开始保存：{error}"))?;

    let plan_id = format!("plan:day:{date_key}");

    transaction
        .execute(
            "INSERT OR IGNORE INTO plans(id, period_type, period_key, note)
             VALUES (?1, 'day', ?2, '')",
            params![plan_id, date_key],
        )
        .map_err(|error| format!("无法创建日计划：{error}"))?;

    let next_sort_order: i64 = transaction
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1
             FROM tasks WHERE plan_id = ?1 AND deleted_at IS NULL",
            [&plan_id],
            |row| row.get(0),
        )
        .map_err(|error| format!("无法读取任务顺序：{error}"))?;

    let random_suffix: String = transaction
        .query_row("SELECT lower(hex(randomblob(16)))", [], |row| row.get(0))
        .map_err(|error| format!("无法生成任务标识：{error}"))?;
    let task_id = format!("task:{date_key}-{random_suffix}");

    transaction
        .execute(
            "INSERT INTO tasks(id, plan_id, title, completed, sort_order)
             VALUES (?1, ?2, ?3, 0, ?4)",
            params![task_id, plan_id, trimmed, next_sort_order],
        )
        .map_err(|error| format!("无法保存任务“{trimmed}”：{error}"))?;

    transaction
        .commit()
        .map_err(|error| format!("无法完成保存：{error}"))?;

    Ok(TaskPayload {
        id: task_id,
        title: trimmed.to_string(),
        completed: false,
        time: None,
        overdue_reviewed_at: None,
        category_id: None,
        recurrence_id: None,
        occurrence_date: None,
        priority: None,
    })
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickCaptureResult {
    pub destination: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub daily_task: Option<TaskPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub inbox_task: Option<InboxTaskPayload>,
}

#[tauri::command]
pub fn quick_capture_add_task(
    state: State<'_, DatabaseState>,
    title: String,
    date_key: String,
    destination: String,
) -> Result<QuickCaptureResult, String> {
    let mut connection = open_connection(&state.path)?;
    if destination == "inbox" {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err("空任务不能写入数据库".into());
        }
        let random_suffix: String = connection
            .query_row("SELECT lower(hex(randomblob(16)))", [], |row| row.get(0))
            .map_err(|error| format!("无法生成任务标识：{error}"))?;
        let now: String = connection
            .query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now')", [], |row| {
                row.get(0)
            })
            .map_err(|error| format!("无法读取当前时间：{error}"))?;
        let task = InboxTaskPayload {
            id: format!("inbox:{random_suffix}"),
            title: trimmed.to_string(),
            created_at: now.clone(),
            updated_at: now,
            category_id: None,
            priority: None,
            note: None,
            target_date: None,
        };
        let sort_order: i64 = connection
            .query_row(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM inbox_tasks",
                [],
                |row| row.get(0),
            )
            .map_err(|error| format!("无法读取待办任务顺序：{error}"))?;
        connection
            .execute(
                "INSERT INTO inbox_tasks(id, title, sort_order, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    task.id,
                    task.title,
                    sort_order,
                    task.created_at,
                    task.updated_at,
                ],
            )
            .map_err(|error| format!("无法保存待办任务：{error}"))?;
        return Ok(QuickCaptureResult {
            destination,
            daily_task: None,
            inbox_task: Some(task),
        });
    }
    let task = append_day_task(&mut connection, &date_key, &title)?;
    Ok(QuickCaptureResult {
        destination: "today".into(),
        daily_task: Some(task),
        inbox_task: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_connection() -> Connection {
        let mut connection = Connection::open_in_memory().expect("open test database");
        configure_connection(&connection).expect("configure test database");
        migrate_schema(&mut connection).expect("migrate test database");
        connection
    }

    fn sample_snapshot() -> PlannerSnapshot {
        PlannerSnapshot {
            categories: vec![CategoryPayload {
                id: "fitness".into(),
                name: "健身".into(),
                created_at: "2026-07-26T08:00:00.000Z".into(),
            }],
            daily_tasks: BTreeMap::from([(
                "2026-07-20".into(),
                vec![TaskPayload {
                    id: "day-1".into(),
                    title: "整理计划".into(),
                    completed: false,
                    time: Some("09:30".into()),
                    overdue_reviewed_at: Some("2026-07-25".into()),
                    category_id: Some("fitness".into()),
                    recurrence_id: Some("recurrence-1".into()),
                    occurrence_date: Some("2026-07-20".into()),
                    priority: Some("high".into()),
                }],
            )]),
            daily_notes: BTreeMap::from([("2026-07-20".into(), "保持简单。".into())]),
            period_plans: BTreeMap::from([(
                "week".into(),
                BTreeMap::from([
                    (
                        "2026-W29".into(),
                        PeriodPlanPayload {
                            period_key: "2026-W29".into(),
                            title: "第 29 周".into(),
                            range: "7月13日 — 7月19日".into(),
                            note: "上一周。".into(),
                            tasks: vec![],
                        },
                    ),
                    (
                        "2026-W30".into(),
                        PeriodPlanPayload {
                            period_key: "2026-W30".into(),
                            title: "第 30 周".into(),
                            range: "7月20日 — 7月26日".into(),
                            note: "完成数据库接入。".into(),
                            tasks: vec![TaskPayload {
                                id: "week-1".into(),
                                title: "完成迁移测试".into(),
                                completed: true,
                                time: None,
                                overdue_reviewed_at: None,
                                category_id: None,
                                recurrence_id: None,
                                occurrence_date: None,
                                priority: None,
                            }],
                        },
                    ),
                ]),
            )]),
            goals: vec![GoalPayload {
                id: "goal-1".into(),
                title: "写一本自己的书".into(),
                note: "先记录，不设截止日期。".into(),
                status: "active".into(),
                created_at: "2026-07-26T08:00:00.000Z".into(),
                updated_at: "2026-07-26T08:00:00.000Z".into(),
                achieved_at: None,
                archived_at: None,
            }],
            recurrence_rules: vec![RecurrenceRulePayload {
                id: "recurrence-1".into(),
                title: "整理计划".into(),
                frequency: "weekly".into(),
                weekdays: vec![1],
                starts_on: "2026-07-20".into(),
                ends_on: None,
                time: Some("09:30".into()),
                category_id: Some("fitness".into()),
                priority: Some("medium".into()),
                materialized_through: "2027-07-20".into(),
                created_at: "2026-07-20T08:00:00.000Z".into(),
                updated_at: "2026-07-20T08:00:00.000Z".into(),
            }],
            inbox_tasks: vec![InboxTaskPayload {
                id: "inbox-1".into(),
                title: "安排体检".into(),
                created_at: "2026-07-20T08:00:00.000Z".into(),
                updated_at: "2026-07-20T08:00:00.000Z".into(),
                category_id: None,
                priority: Some("low".into()),
                note: Some("三甲医院，需要空腹".into()),
                target_date: Some("2026-08-01".into()),
            }],
            deleted_records: vec![DeletedRecordPayload {
                id: "deleted:daily-task:old".into(),
                entity_type: "daily-task".into(),
                entity_id: "old".into(),
                title: "旧任务".into(),
                deleted_at: "2026-07-19T08:00:00.000Z".into(),
                restored_at: None,
                visible: true,
                origin: serde_json::json!({ "dateKey": "2026-07-19" }),
                payload: Some(serde_json::json!({ "id": "old", "title": "旧任务" })),
                purged_at: None,
            }],
            week_reviews: BTreeMap::from([("2026-W30".into(), "本周完成了迁移测试。".into())]),
            settings: BTreeMap::from([("showCompletedTasks".into(), Value::Bool(false))]),
        }
    }

    #[test]
    fn snapshot_round_trip_preserves_plans_and_task_order() {
        let mut connection = test_connection();
        let snapshot = sample_snapshot();

        save_snapshot(&mut connection, &snapshot).expect("save snapshot");
        let loaded = load_snapshot(&connection).expect("load snapshot");

        assert_eq!(loaded.daily_tasks, snapshot.daily_tasks);
        assert_eq!(loaded.categories, snapshot.categories);
        assert_eq!(loaded.daily_notes, snapshot.daily_notes);
        assert_eq!(loaded.period_plans["week"].len(), 2);
        assert_eq!(
            loaded.period_plans["week"]["2026-W30"].period_key,
            "2026-W30"
        );
        assert_eq!(
            loaded.period_plans["week"]["2026-W30"].note,
            "完成数据库接入。"
        );
        assert_eq!(
            loaded.period_plans["week"]["2026-W30"].tasks,
            snapshot.period_plans["week"]["2026-W30"].tasks
        );
        assert_eq!(loaded.goals, snapshot.goals);
        assert_eq!(loaded.recurrence_rules, snapshot.recurrence_rules);
        assert_eq!(loaded.inbox_tasks, snapshot.inbox_tasks);
        assert_eq!(loaded.deleted_records, snapshot.deleted_records);
        assert_eq!(loaded.settings, snapshot.settings);
    }

    #[test]
    fn schema_migration_creates_categories_and_task_reference() {
        let connection = test_connection();
        assert_eq!(schema_version(&connection).expect("schema version"), 8);
        let categories_table: String = connection
            .query_row(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'categories'",
                [],
                |row| row.get(0),
            )
            .expect("categories table");
        assert_eq!(categories_table, "categories");
        let category_column: String = connection
            .query_row(
                "SELECT name FROM pragma_table_info('tasks') WHERE name = 'category_id'",
                [],
                |row| row.get(0),
            )
            .expect("category column");
        assert_eq!(category_column, "category_id");
        let recurrence_column: String = connection
            .query_row(
                "SELECT name FROM pragma_table_info('tasks') WHERE name = 'recurrence_id'",
                [],
                |row| row.get(0),
            )
            .expect("recurrence column");
        assert_eq!(recurrence_column, "recurrence_id");
        let priority_column: String = connection
            .query_row(
                "SELECT name FROM pragma_table_info('tasks') WHERE name = 'priority'",
                [],
                |row| row.get(0),
            )
            .expect("priority column");
        assert_eq!(priority_column, "priority");
    }

    #[test]
    fn schema_four_upgrades_without_losing_existing_tasks() {
        let mut connection = Connection::open_in_memory().expect("open version 4 database");
        configure_connection(&connection).expect("configure version 4 database");
        connection
            .execute_batch(
                "CREATE TABLE schema_migrations (
                   version INTEGER PRIMARY KEY,
                   applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 );
                 INSERT INTO schema_migrations(version) VALUES (1), (2), (3), (4);
                 CREATE TABLE plans (
                   id TEXT PRIMARY KEY,
                   period_type TEXT NOT NULL,
                   period_key TEXT NOT NULL,
                   note TEXT NOT NULL DEFAULT ''
                 );
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY,
                   plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
                   title TEXT NOT NULL,
                   completed INTEGER NOT NULL DEFAULT 0,
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                   updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                   completed_at TEXT,
                   deleted_at TEXT,
                   scheduled_time TEXT,
                   overdue_reviewed_at TEXT
                 );
                 CREATE TABLE goals (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL,
                   note TEXT NOT NULL DEFAULT '',
                   status TEXT NOT NULL DEFAULT 'active',
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL,
                   achieved_at TEXT,
                   archived_at TEXT
                 );
                 CREATE TABLE app_settings (
                   key TEXT PRIMARY KEY,
                   value TEXT NOT NULL,
                   updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 );
                 INSERT INTO plans(id, period_type, period_key, note)
                   VALUES ('plan:day:2026-07-26', 'day', '2026-07-26', '');
                 INSERT INTO tasks(id, plan_id, title, completed, sort_order)
                   VALUES ('existing', 'plan:day:2026-07-26', '原有任务', 0, 0);",
            )
            .expect("create version 4 schema");

        migrate_schema(&mut connection).expect("upgrade to version 8");

        assert_eq!(schema_version(&connection).expect("schema version"), 8);
        let title: String = connection
            .query_row("SELECT title FROM tasks WHERE id = 'existing'", [], |row| {
                row.get(0)
            })
            .expect("existing task");
        assert_eq!(title, "原有任务");
    }

    #[test]
    fn schema_five_upgrades_to_six_preserves_categories_and_tasks() {
        let mut connection = Connection::open_in_memory().expect("open version 5 database");
        configure_connection(&connection).expect("configure version 5 database");
        connection
            .execute_batch(
                "CREATE TABLE schema_migrations (
                   version INTEGER PRIMARY KEY,
                   applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 );
                 INSERT INTO schema_migrations(version) VALUES (1), (2), (3), (4), (5);
                 CREATE TABLE plans (
                   id TEXT PRIMARY KEY,
                   period_type TEXT NOT NULL,
                   period_key TEXT NOT NULL,
                   note TEXT NOT NULL DEFAULT ''
                 );
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY,
                   plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
                   title TEXT NOT NULL,
                   completed INTEGER NOT NULL DEFAULT 0,
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                   updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                   completed_at TEXT,
                   deleted_at TEXT,
                   scheduled_time TEXT,
                   overdue_reviewed_at TEXT,
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT
                 );
                 CREATE TABLE goals (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL,
                   note TEXT NOT NULL DEFAULT '',
                   status TEXT NOT NULL DEFAULT 'active',
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL,
                   achieved_at TEXT,
                   archived_at TEXT
                 );
                 CREATE TABLE categories (
                   id TEXT PRIMARY KEY,
                   name TEXT NOT NULL COLLATE NOCASE UNIQUE
                     CHECK (length(trim(name)) BETWEEN 1 AND 20),
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL
                 );
                 CREATE TABLE app_settings (
                   key TEXT PRIMARY KEY,
                   value TEXT NOT NULL,
                   updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 );
                 INSERT INTO categories(id, name, sort_order, created_at)
                   VALUES ('fitness', '健身', 0, '2026-07-26T08:00:00.000Z');
                 INSERT INTO plans(id, period_type, period_key, note)
                   VALUES ('plan:day:2026-07-26', 'day', '2026-07-26', '');
                 INSERT INTO tasks(id, plan_id, title, completed, sort_order, scheduled_time, category_id)
                   VALUES ('existing', 'plan:day:2026-07-26', '原有任务', 0, 0, '09:30', 'fitness');",
            )
            .expect("create version 5 schema");

        migrate_schema(&mut connection).expect("upgrade to version 8");

        assert_eq!(schema_version(&connection).expect("schema version"), 8);

        // new stage-one tables exist
        let table_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master
                 WHERE type = 'table'
                 AND name IN ('recurrence_rules', 'inbox_tasks', 'deleted_records')",
                [],
                |row| row.get(0),
            )
            .expect("count stage-one tables");
        assert_eq!(table_count, 3);

        // tasks gained recurrence columns
        let occurrence_column_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM pragma_table_info('tasks')
                 WHERE name IN ('recurrence_id', 'occurrence_date')",
                [],
                |row| row.get(0),
            )
            .expect("count task recurrence columns");
        assert_eq!(occurrence_column_count, 2);

        // Existing data preserved
        let (title, scheduled_time, category_id): (String, String, String) = connection
            .query_row(
                "SELECT title, scheduled_time, category_id FROM tasks WHERE id = 'existing'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .expect("query existing task");
        assert_eq!(title, "原有任务");
        assert_eq!(scheduled_time, "09:30");
        assert_eq!(category_id, "fitness");

        let category_name: String = connection
            .query_row(
                "SELECT name FROM categories WHERE id = 'fitness'",
                [],
                |row| row.get(0),
            )
            .expect("query category");
        assert_eq!(category_name, "健身");
    }

    #[test]
    fn schema_seven_adds_priority_columns_without_losing_data() {
        let mut connection = Connection::open_in_memory().expect("open version 6 database");
        configure_connection(&connection).expect("configure version 6 database");
        connection
            .execute_batch(
                "CREATE TABLE schema_migrations (
                   version INTEGER PRIMARY KEY,
                   applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 );
                 INSERT INTO schema_migrations(version) VALUES (1), (2), (3), (4), (5), (6);
                 CREATE TABLE plans (
                   id TEXT PRIMARY KEY,
                   period_type TEXT NOT NULL,
                   period_key TEXT NOT NULL,
                   note TEXT NOT NULL DEFAULT ''
                 );
                 CREATE TABLE categories (
                   id TEXT PRIMARY KEY,
                   name TEXT NOT NULL COLLATE NOCASE UNIQUE
                     CHECK (length(trim(name)) BETWEEN 1 AND 20),
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL
                 );
                 CREATE TABLE recurrence_rules (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL,
                   frequency TEXT NOT NULL,
                   weekdays_json TEXT NOT NULL DEFAULT '[]',
                   starts_on TEXT NOT NULL,
                   ends_on TEXT,
                   scheduled_time TEXT,
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
                   materialized_through TEXT NOT NULL,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );
                 CREATE TABLE tasks (
                   id TEXT PRIMARY KEY,
                   plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
                   title TEXT NOT NULL,
                   completed INTEGER NOT NULL DEFAULT 0,
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                   updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                   completed_at TEXT,
                   deleted_at TEXT,
                   scheduled_time TEXT,
                   overdue_reviewed_at TEXT,
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
                   recurrence_id TEXT REFERENCES recurrence_rules(id) ON DELETE SET NULL,
                   occurrence_date TEXT
                 );
                 CREATE TABLE inbox_tasks (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL,
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );
                 INSERT INTO plans(id, period_type, period_key, note)
                   VALUES ('plan:day:2026-07-26', 'day', '2026-07-26', '');
                 INSERT INTO tasks(id, plan_id, title, completed, sort_order, scheduled_time)
                   VALUES ('existing', 'plan:day:2026-07-26', '原有任务', 0, 0, '09:30');
                 INSERT INTO recurrence_rules(
                     id, title, frequency, starts_on, materialized_through, created_at, updated_at
                   )
                   VALUES (
                     'rule-1', '原有规则', 'daily', '2026-07-26', '2026-07-25',
                     '2026-07-20T08:00:00.000Z', '2026-07-20T08:00:00.000Z'
                   );
                 INSERT INTO inbox_tasks(id, title, sort_order, created_at, updated_at)
                   VALUES ('inbox-1', '原有待办', 0, '2026-07-20T08:00:00.000Z', '2026-07-20T08:00:00.000Z');",
            )
            .expect("create version 6 schema");

        migrate_schema(&mut connection).expect("upgrade to version 8");

        assert_eq!(schema_version(&connection).expect("schema version"), 8);

        let priority_column_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM (
                   SELECT 1 FROM pragma_table_info('tasks') WHERE name = 'priority'
                   UNION ALL
                   SELECT 1 FROM pragma_table_info('inbox_tasks') WHERE name = 'priority'
                   UNION ALL
                   SELECT 1 FROM pragma_table_info('recurrence_rules') WHERE name = 'priority'
                 )",
                [],
                |row| row.get(0),
            )
            .expect("count priority columns");
        assert_eq!(priority_column_count, 3);

        let (title, scheduled_time): (String, String) = connection
            .query_row(
                "SELECT title, scheduled_time FROM tasks WHERE id = 'existing'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("existing task");
        assert_eq!(title, "原有任务");
        assert_eq!(scheduled_time, "09:30");

        let existing_priority: Option<String> = connection
            .query_row(
                "SELECT priority FROM tasks WHERE id = 'existing'",
                [],
                |row| row.get(0),
            )
            .expect("existing task priority");
        assert_eq!(existing_priority, None);

        let rule_title: String = connection
            .query_row(
                "SELECT title FROM recurrence_rules WHERE id = 'rule-1'",
                [],
                |row| row.get(0),
            )
            .expect("existing rule");
        assert_eq!(rule_title, "原有规则");

        let inbox_title: String = connection
            .query_row(
                "SELECT title FROM inbox_tasks WHERE id = 'inbox-1'",
                [],
                |row| row.get(0),
            )
            .expect("existing inbox task");
        assert_eq!(inbox_title, "原有待办");
    }

    #[test]
    fn schema_eight_adds_backlog_columns_without_losing_data() {
        let mut connection = Connection::open_in_memory().expect("open version 7 database");
        configure_connection(&connection).expect("configure version 7 database");
        connection
            .execute_batch(
                "CREATE TABLE schema_migrations (
                   version INTEGER PRIMARY KEY,
                   applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 );
                 INSERT INTO schema_migrations(version) VALUES (1), (2), (3), (4), (5), (6), (7);
                 CREATE TABLE categories (
                   id TEXT PRIMARY KEY,
                   name TEXT NOT NULL COLLATE NOCASE UNIQUE
                     CHECK (length(trim(name)) BETWEEN 1 AND 20),
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL
                 );
                 CREATE TABLE inbox_tasks (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL,
                   category_id TEXT REFERENCES categories(id) ON DELETE RESTRICT,
                   priority TEXT
                     CHECK (priority IS NULL OR priority IN ('high', 'medium', 'low')),
                   sort_order INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );
                 INSERT INTO inbox_tasks(id, title, priority, sort_order, created_at, updated_at)
                   VALUES (
                     'inbox-1', '换雪胎', 'medium', 0,
                     '2026-07-20T08:00:00.000Z', '2026-07-20T08:00:00.000Z'
                   );",
            )
            .expect("create version 7 schema");

        migrate_schema(&mut connection).expect("upgrade to version 8");

        assert_eq!(schema_version(&connection).expect("schema version"), 8);

        let backlog_column_count: i64 = connection
            .query_row(
                "SELECT COUNT(*) FROM pragma_table_info('inbox_tasks')
                 WHERE name IN ('note', 'target_date')",
                [],
                |row| row.get(0),
            )
            .expect("count backlog columns");
        assert_eq!(backlog_column_count, 2);

        let (title, priority, note, target_date): (String, String, Option<String>, Option<String>) =
            connection
                .query_row(
                    "SELECT title, priority, note, target_date FROM inbox_tasks WHERE id = 'inbox-1'",
                    [],
                    |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
                )
                .expect("existing backlog task");
        assert_eq!(title, "换雪胎");
        assert_eq!(priority, "medium");
        assert_eq!(note, None);
        assert_eq!(target_date, None);
    }

    #[test]
    fn snapshot_rejects_recurrence_rule_with_unknown_category() {
        let mut connection = test_connection();
        let mut snapshot = sample_snapshot();
        snapshot.recurrence_rules[0].category_id = Some("missing-category".into());
        let error = save_snapshot(&mut connection, &snapshot).unwrap_err();
        assert!(error.contains("FOREIGN KEY"));
    }

    #[test]
    fn snapshot_rejects_inbox_task_with_unknown_category() {
        let mut connection = test_connection();
        let mut snapshot = sample_snapshot();
        let mut inbox = snapshot.inbox_tasks[0].clone();
        inbox.category_id = Some("missing-category".into());
        snapshot.inbox_tasks = vec![inbox];
        let error = save_snapshot(&mut connection, &snapshot).unwrap_err();
        assert!(error.contains("FOREIGN KEY"));
    }

    #[test]
    fn snapshot_rejects_task_with_unknown_recurrence_rule() {
        let mut connection = test_connection();
        let mut snapshot = sample_snapshot();
        snapshot.daily_tasks.get_mut("2026-07-20").unwrap()[0].recurrence_id =
            Some("missing-rule".into());
        let error = save_snapshot(&mut connection, &snapshot).unwrap_err();
        assert!(error.contains("FOREIGN KEY"));
    }

    #[test]
    fn snapshot_round_trips_recurrence_inbox_and_deleted_payloads() {
        let mut connection = test_connection();
        let snapshot = sample_snapshot();
        save_snapshot(&mut connection, &snapshot).expect("save snapshot");
        let loaded = load_snapshot(&connection).expect("load snapshot");

        assert_eq!(loaded.recurrence_rules.len(), 1);
        let rule = &loaded.recurrence_rules[0];
        assert_eq!(rule.id, "recurrence-1");
        assert_eq!(rule.frequency, "weekly");
        assert_eq!(rule.weekdays, vec![1]);
        assert_eq!(rule.starts_on, "2026-07-20");
        assert_eq!(rule.time.as_deref(), Some("09:30"));
        assert_eq!(rule.category_id.as_deref(), Some("fitness"));
        assert_eq!(rule.priority.as_deref(), Some("medium"));
        assert_eq!(rule.materialized_through, "2027-07-20");

        assert_eq!(loaded.inbox_tasks.len(), 1);
        assert_eq!(loaded.inbox_tasks[0].id, "inbox-1");
        assert_eq!(loaded.inbox_tasks[0].title, "安排体检");
        assert_eq!(loaded.inbox_tasks[0].priority.as_deref(), Some("low"));
        assert_eq!(loaded.inbox_tasks[0].note.as_deref(), Some("三甲医院，需要空腹"));
        assert_eq!(loaded.inbox_tasks[0].target_date.as_deref(), Some("2026-08-01"));

        assert_eq!(loaded.deleted_records.len(), 1);
        let record = &loaded.deleted_records[0];
        assert_eq!(record.entity_type, "daily-task");
        assert_eq!(record.entity_id, "old");
        assert_eq!(record.visible, true);
        assert!(record.payload.is_some());
    }

    #[test]
    fn snapshot_rejects_a_missing_category_reference() {
        let mut connection = test_connection();
        let mut snapshot = sample_snapshot();
        snapshot.categories.clear();
        let error = save_snapshot(&mut connection, &snapshot).unwrap_err();
        assert!(error.contains("FOREIGN KEY"));
    }

    #[test]
    fn period_tasks_cannot_have_categories() {
        let mut connection = test_connection();
        let mut snapshot = sample_snapshot();
        snapshot
            .period_plans
            .get_mut("week")
            .unwrap()
            .get_mut("2026-W30")
            .unwrap()
            .tasks[0]
            .category_id = Some("fitness".into());
        let error = save_snapshot(&mut connection, &snapshot).unwrap_err();
        assert!(error.contains("只有每日任务"));
    }

    #[test]
    fn legacy_migration_is_transactional_and_runs_once() {
        let mut connection = test_connection();
        let snapshot = sample_snapshot();

        assert!(migrate_legacy_snapshot(&mut connection, &snapshot).expect("first migration"));
        assert!(!migrate_legacy_snapshot(&mut connection, &snapshot).expect("second migration"));
        assert_eq!(
            load_snapshot(&connection)
                .expect("load migrated data")
                .daily_tasks,
            snapshot.daily_tasks
        );
    }

    #[test]
    fn append_day_task_inserts_into_empty_database() {
        let mut connection = test_connection();
        let task =
            append_day_task(&mut connection, "2026-07-21", "买牛奶").expect("append first task");

        assert_eq!(task.title, "买牛奶");
        assert!(!task.id.is_empty());
        assert!(!task.completed);

        let loaded = load_snapshot(&connection).expect("load");
        let today_tasks = loaded.daily_tasks.get("2026-07-21").expect("day exists");
        assert_eq!(today_tasks.len(), 1);
        assert_eq!(today_tasks[0].title, "买牛奶");
    }

    #[test]
    fn append_day_task_grows_sort_order_for_repeated_appends() {
        let mut connection = test_connection();
        append_day_task(&mut connection, "2026-07-21", "第一").expect("first");
        append_day_task(&mut connection, "2026-07-21", "第二").expect("second");
        append_day_task(&mut connection, "2026-07-21", "第三").expect("third");

        let sort_orders: Vec<i64> = connection
            .prepare("SELECT sort_order FROM tasks WHERE plan_id = 'plan:day:2026-07-21' ORDER BY sort_order")
            .expect("prepare")
            .query_map([], |row| row.get(0))
            .expect("query")
            .collect::<Result<Vec<_>, _>>()
            .expect("collect");
        assert_eq!(sort_orders, vec![0, 1, 2]);
    }

    #[test]
    fn append_day_task_rejects_empty_title() {
        let mut connection = test_connection();
        let err = append_day_task(&mut connection, "2026-07-21", "   ").unwrap_err();
        assert!(err.contains("空任务"));
    }

    #[test]
    fn append_day_task_is_independent_across_dates() {
        let mut connection = test_connection();
        append_day_task(&mut connection, "2026-07-21", "今天A").expect("today");
        append_day_task(&mut connection, "2026-07-22", "明天B").expect("tomorrow");

        let loaded = load_snapshot(&connection).expect("load");
        assert_eq!(loaded.daily_tasks.len(), 2);
        assert_eq!(
            loaded.daily_tasks.get("2026-07-21").unwrap()[0].title,
            "今天A"
        );
        assert_eq!(
            loaded.daily_tasks.get("2026-07-22").unwrap()[0].title,
            "明天B"
        );
    }
}
