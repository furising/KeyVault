use crate::crypto;
use crate::db::DB;
use serde::Serialize;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{Duration, Instant};
use once_cell::sync::Lazy;
use std::sync::Mutex;

/// 连续失败次数
static FAIL_COUNT: AtomicU32 = AtomicU32::new(0);
/// 最后一次失败的时间戳
static LAST_FAIL_TIME: Lazy<Mutex<Option<Instant>>> = Lazy::new(|| Mutex::new(None));

/// 根据失败次数计算延迟：3次后开始，每次递增，上限30秒
fn get_brute_force_delay() -> Duration {
    let count = FAIL_COUNT.load(Ordering::Relaxed);
    if count < 3 {
        return Duration::ZERO;
    }
    // 3次后: 1s, 2s, 4s, 8s, 16s, 30s(cap)
    let delay_secs = std::cmp::min(1u64 << (count - 3), 30);
    Duration::from_secs(delay_secs)
}

/// 检查是否需要等待（防暴力破解）
fn check_brute_force_delay() -> Result<(), String> {
    let delay = get_brute_force_delay();
    if delay.is_zero() {
        return Ok(());
    }
    let last_fail = LAST_FAIL_TIME.lock().unwrap();
    if let Some(last) = *last_fail {
        let elapsed = last.elapsed();
        if elapsed < delay {
            let remaining = delay - elapsed;
            return Err(format!("操作过于频繁，请等待 {} 秒后重试", remaining.as_secs() + 1));
        }
    }
    Ok(())
}

/// 记录验证失败
fn record_failure() {
    FAIL_COUNT.fetch_add(1, Ordering::Relaxed);
    let mut last_fail = LAST_FAIL_TIME.lock().unwrap();
    *last_fail = Some(Instant::now());
}

/// 重置失败计数（验证成功时调用）
fn reset_failure_count() {
    FAIL_COUNT.store(0, Ordering::Relaxed);
    let mut last_fail = LAST_FAIL_TIME.lock().unwrap();
    *last_fail = None;
}

#[derive(Serialize)]
pub struct AuthStatus {
    #[serde(rename = "hasMasterPassword")]
    pub has_master_password: bool,
}

fn get_setting(key: &str) -> Option<String> {
    let conn = DB.lock().unwrap();
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        [key],
        |row| row.get::<_, String>(0),
    )
    .ok()
}

fn set_setting(key: &str, value: &str) {
    let conn = DB.lock().unwrap();
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2",
        [key, value],
    )
    .ok();
}

#[tauri::command]
pub fn get_auth_status() -> Result<AuthStatus, String> {
    let has = get_setting("master_password_hash").is_some();
    Ok(AuthStatus { has_master_password: has })
}

#[tauri::command]
pub async fn setup_master_password(password: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let salt = crypto::generate_salt();
        // 派生验证哈希（存储）和加密密钥（缓存）— 两者从同一 master secret 通过 HKDF 分离
        let verify_hash = crypto::derive_verify_hash(&password, &salt);
        crypto::derive_and_cache_encrypt_key(&password, &salt);

        set_setting("master_password_hash", &verify_hash);
        set_setting("master_password_salt", &salt);

        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn verify_master_password(password: String) -> Result<bool, String> {
    // 防暴力破解：检查是否需要等待
    check_brute_force_delay()?;

    tauri::async_runtime::spawn_blocking(move || {
        let stored_hash = get_setting("master_password_hash")
            .ok_or_else(|| "主密码未设置".to_string())?;
        let salt = get_setting("master_password_salt")
            .ok_or_else(|| "盐值不存在".to_string())?;

        // 派生验证哈希进行比对
        let input_hash = crypto::derive_verify_hash(&password, &salt);
        if input_hash != stored_hash {
            crypto::clear_cached_key();
            record_failure();
            return Ok(false);
        }

        // 验证通过后派生并缓存加密密钥，重置失败计数
        crypto::derive_and_cache_encrypt_key(&password, &salt);
        reset_failure_count();
        Ok(true)
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn change_master_password(old_password: String, new_password: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let stored_hash = get_setting("master_password_hash")
            .ok_or_else(|| "主密码未设置".to_string())?;
        let old_salt = get_setting("master_password_salt")
            .ok_or_else(|| "盐值不存在".to_string())?;

        // 验证旧密码
        let input_hash = crypto::derive_verify_hash(&old_password, &old_salt);
        if input_hash != stored_hash {
            return Ok(false);
        }

        // 用旧加密密钥解密所有密码
        let old_encrypt_key = crypto::derive_encrypt_key(&old_password, &old_salt);

        // 派生新密钥
        let new_salt = crypto::generate_salt();
        let new_verify_hash = crypto::derive_verify_hash(&new_password, &new_salt);
        let new_encrypt_key = crypto::derive_and_cache_encrypt_key(&new_password, &new_salt);

        let conn = DB.lock().map_err(|e| e.to_string())?;

        // 事务保护：确保重加密过程原子性
        conn.execute_batch("BEGIN TRANSACTION").map_err(|e| e.to_string())?;

        let result = (|| -> Result<(), String> {
            let rows: Vec<(i64, Vec<u8>, Vec<u8>)> = conn.prepare("SELECT id, encrypted_password, iv FROM passwords")
                .map_err(|e| e.to_string())?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
                .map_err(|e| e.to_string())?
                .filter_map(|r| r.ok())
                .collect();

            for (id, encrypted, iv) in rows {
                let plain = crypto::decrypt(&encrypted, &iv, &old_encrypt_key)?;
                let enc_result = crypto::encrypt(&plain, &new_encrypt_key)?;
                conn.execute(
                    "UPDATE passwords SET encrypted_password = ?1, iv = ?2, updated_at = datetime('now') WHERE id = ?3",
                    rusqlite::params![enc_result.encrypted, enc_result.iv, id],
                ).map_err(|e| e.to_string())?;
            }

            set_setting("master_password_hash", &new_verify_hash);
            set_setting("master_password_salt", &new_salt);

            Ok(())
        })();

        match result {
            Ok(()) => {
                conn.execute_batch("COMMIT").map_err(|e| e.to_string())?;
                Ok(true)
            }
            Err(e) => {
                conn.execute_batch("ROLLBACK").map_err(|re| format!("Rollback failed: {}, original error: {}", re, e))?;
                Err(e)
            }
        }
    }).await.map_err(|e| e.to_string())?
}
