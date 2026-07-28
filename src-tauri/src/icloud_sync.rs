use serde::Serialize;
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

const MAX_SYNC_BYTES: u64 = 25 * 1024 * 1024;
const ICLOUD_FOLDER_NAME: &str = "朝夕";
const ICLOUD_FILE_NAME: &str = "朝夕自动同步.json";
const LOCAL_STATE_FILE_NAME: &str = "icloud-sync-state.json";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ICloudSyncContext {
    available: bool,
    file_exists: bool,
    location: Option<String>,
    remote_contents: Option<String>,
    state_contents: Option<String>,
}

fn icloud_drive_root(home_directory: &Path) -> PathBuf {
    home_directory
        .join("Library")
        .join("Mobile Documents")
        .join("com~apple~CloudDocs")
}

fn sync_file_path(icloud_root: &Path) -> PathBuf {
    icloud_root.join(ICLOUD_FOLDER_NAME).join(ICLOUD_FILE_NAME)
}

fn local_state_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法获取应用数据目录：{error}"))?
        .join("sync")
        .join(LOCAL_STATE_FILE_NAME))
}

#[cfg(target_os = "macos")]
fn available_icloud_root(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    let home_directory = app
        .path()
        .home_dir()
        .map_err(|error| format!("无法获取用户目录：{error}"))?;
    let root = icloud_drive_root(&home_directory);
    Ok(root.is_dir().then_some(root))
}

#[cfg(not(target_os = "macos"))]
fn available_icloud_root(_app: &AppHandle) -> Result<Option<PathBuf>, String> {
    Ok(None)
}

fn read_optional_text(path: &Path, label: &str) -> Result<Option<String>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let metadata = fs::metadata(path).map_err(|error| format!("无法读取{label}信息：{error}"))?;
    if metadata.len() > MAX_SYNC_BYTES {
        return Err(format!("{label}超过 25 MB，无法同步"));
    }
    let mut file = File::open(path).map_err(|error| format!("无法打开{label}：{error}"))?;
    let mut contents = String::new();
    file.read_to_string(&mut contents)
        .map_err(|error| format!("{label}不是有效的文本文件：{error}"))?;
    Ok(Some(contents))
}

fn write_text_atomically(path: &Path, contents: &str, label: &str) -> Result<(), String> {
    if contents.len() as u64 > MAX_SYNC_BYTES {
        return Err(format!("{label}超过 25 MB，无法保存"));
    }
    let parent = path
        .parent()
        .ok_or_else(|| format!("{label}缺少有效的保存目录"))?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建同步目录：{error}"))?;

    let temporary_path = path.with_extension("json.tmp");
    let mut file =
        File::create(&temporary_path).map_err(|error| format!("无法创建临时同步文件：{error}"))?;
    file.write_all(contents.as_bytes())
        .map_err(|error| format!("无法写入{label}：{error}"))?;
    file.sync_all()
        .map_err(|error| format!("无法完成{label}写入：{error}"))?;
    fs::rename(&temporary_path, path).map_err(|error| {
        let _ = fs::remove_file(&temporary_path);
        format!("无法保存{label}：{error}")
    })
}

#[tauri::command]
pub fn load_icloud_sync_context(app: AppHandle) -> Result<ICloudSyncContext, String> {
    let state_contents = read_optional_text(&local_state_path(&app)?, "本机同步状态")?;
    let Some(root) = available_icloud_root(&app)? else {
        return Ok(ICloudSyncContext {
            available: false,
            file_exists: false,
            location: None,
            remote_contents: None,
            state_contents,
        });
    };

    let path = sync_file_path(&root);
    let remote_contents = read_optional_text(&path, "iCloud 同步文件")?;
    Ok(ICloudSyncContext {
        available: true,
        file_exists: remote_contents.is_some(),
        location: Some(format!(
            "iCloud Drive/{ICLOUD_FOLDER_NAME}/{ICLOUD_FILE_NAME}"
        )),
        remote_contents,
        state_contents,
    })
}

#[tauri::command]
pub fn write_icloud_sync_file(app: AppHandle, contents: String) -> Result<String, String> {
    let root =
        available_icloud_root(&app)?.ok_or_else(|| "这台 Mac 尚未启用 iCloud Drive".to_string())?;
    let path = sync_file_path(&root);
    write_text_atomically(&path, &contents, "iCloud 同步文件")?;
    Ok(format!(
        "iCloud Drive/{ICLOUD_FOLDER_NAME}/{ICLOUD_FILE_NAME}"
    ))
}

#[tauri::command]
pub fn write_icloud_sync_state(app: AppHandle, contents: String) -> Result<(), String> {
    write_text_atomically(&local_state_path(&app)?, &contents, "本机同步状态")
}

#[cfg(test)]
mod tests {
    use super::{icloud_drive_root, sync_file_path};
    use std::path::Path;

    #[test]
    fn builds_the_standard_macos_icloud_drive_path() {
        let root = icloud_drive_root(Path::new("/Users/tester"));
        assert_eq!(
            root,
            Path::new("/Users/tester/Library/Mobile Documents/com~apple~CloudDocs")
        );
        assert_eq!(
            sync_file_path(&root),
            root.join("朝夕").join("朝夕自动同步.json")
        );
    }
}
