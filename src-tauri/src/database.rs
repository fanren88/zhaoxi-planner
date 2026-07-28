use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use tauri::State;

const CURRENT_SCHEMA_VERSION: i64 = 5;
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
    Ok(plan_count == 0 && goal_count == 0 && category_count == 0)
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
            "SELECT id, title, completed, scheduled_time, overdue_reviewed_at, category_id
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
                   overdue_reviewed_at, category_id, completed_at
                 )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8,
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
                    task.category_id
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
    })
}

#[tauri::command]
pub fn quick_capture_add_task(
    state: State<'_, DatabaseState>,
    title: String,
    date_key: String,
) -> Result<TaskPayload, String> {
    let mut connection = open_connection(&state.path)?;
    append_day_task(&mut connection, &date_key, &title)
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
        assert_eq!(loaded.settings, snapshot.settings);
    }

    #[test]
    fn schema_migration_creates_categories_and_task_reference() {
        let connection = test_connection();
        assert_eq!(schema_version(&connection).expect("schema version"), 5);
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

        migrate_schema(&mut connection).expect("upgrade to version 5");

        assert_eq!(schema_version(&connection).expect("schema version"), 5);
        let title: String = connection
            .query_row("SELECT title FROM tasks WHERE id = 'existing'", [], |row| {
                row.get(0)
            })
            .expect("existing task");
        assert_eq!(title, "原有任务");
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
