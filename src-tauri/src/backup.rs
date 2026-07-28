use serde::Serialize;
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

const MAX_BACKUP_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedBackupFile {
    file_name: String,
    contents: String,
}

fn safe_default_file_name(file_name: &str) -> String {
    let safe_name = file_name
        .chars()
        .filter(|character| !matches!(character, '/' | '\\' | '\0'))
        .collect::<String>();
    let safe_name = safe_name.trim();
    if safe_name.is_empty() {
        return "朝夕备份.json".into();
    }
    if safe_name.to_lowercase().ends_with(".json") {
        safe_name.into()
    } else {
        format!("{safe_name}.json")
    }
}

fn write_text_atomically(path: &Path, contents: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "备份文件缺少有效的保存目录".to_string())?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建备份目录：{error}"))?;

    let temporary_path = path.with_extension("json.tmp");
    let mut file =
        File::create(&temporary_path).map_err(|error| format!("无法创建临时备份文件：{error}"))?;
    file.write_all(contents.as_bytes())
        .map_err(|error| format!("无法写入备份文件：{error}"))?;
    file.sync_all()
        .map_err(|error| format!("无法完成备份写入：{error}"))?;
    fs::rename(&temporary_path, path).map_err(|error| {
        let _ = fs::remove_file(&temporary_path);
        format!("无法保存备份文件：{error}")
    })
}

fn read_backup(path: PathBuf) -> Result<PickedBackupFile, String> {
    let metadata = fs::metadata(&path).map_err(|error| format!("无法读取备份信息：{error}"))?;
    if metadata.len() > MAX_BACKUP_BYTES {
        return Err("备份文件超过 25 MB，无法导入".into());
    }

    let mut file = File::open(&path).map_err(|error| format!("无法打开备份文件：{error}"))?;
    let mut contents = String::new();
    file.read_to_string(&mut contents)
        .map_err(|error| format!("备份文件不是有效的文本文件：{error}"))?;

    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("朝夕备份.json")
        .to_string();
    Ok(PickedBackupFile {
        file_name,
        contents,
    })
}

#[tauri::command]
pub async fn export_backup_file(
    app: AppHandle,
    file_name: String,
    contents: String,
) -> Result<Option<String>, String> {
    if contents.len() as u64 > MAX_BACKUP_BYTES {
        return Err("备份内容超过 25 MB，无法导出".into());
    }

    let selected_path = app
        .dialog()
        .file()
        .set_title("导出朝夕备份")
        .set_file_name(safe_default_file_name(&file_name))
        .add_filter("朝夕备份", &["json"])
        .blocking_save_file();
    let Some(selected_path) = selected_path else {
        return Ok(None);
    };
    let path = selected_path
        .into_path()
        .map_err(|error| format!("无法使用所选保存位置：{error}"))?;
    write_text_atomically(&path, &contents)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn pick_backup_file(app: AppHandle) -> Result<Option<PickedBackupFile>, String> {
    let selected_path = app
        .dialog()
        .file()
        .set_title("选择朝夕备份")
        .add_filter("朝夕备份", &["json"])
        .blocking_pick_file();
    let Some(selected_path) = selected_path else {
        return Ok(None);
    };
    let path = selected_path
        .into_path()
        .map_err(|error| format!("无法读取所选文件：{error}"))?;
    read_backup(path).map(Some)
}

#[tauri::command]
pub fn save_protection_backup(app: AppHandle, contents: String) -> Result<String, String> {
    if contents.len() as u64 > MAX_BACKUP_BYTES {
        return Err("保护备份内容超过 25 MB，无法保存".into());
    }

    let unix_seconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("无法生成备份时间：{error}"))?
        .as_secs();
    let backup_directory = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法获取应用数据目录：{error}"))?
        .join("backups");
    let path = backup_directory.join(format!("导入前备份-{unix_seconds}.json"));
    write_text_atomically(&path, &contents)?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::safe_default_file_name;

    #[test]
    fn backup_file_name_is_safe_and_has_json_extension() {
        assert_eq!(
            safe_default_file_name("../朝夕备份-2026-07-26"),
            "..朝夕备份-2026-07-26.json"
        );
        assert_eq!(safe_default_file_name("计划.JSON"), "计划.JSON");
        assert_eq!(safe_default_file_name(" /\\ "), "朝夕备份.json");
    }
}
