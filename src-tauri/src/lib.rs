mod commands;
mod crypto;
mod db;

use commands::{auth, backup, groups, passwords, settings, totp};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Android/iOS 上需要初始化 tao/wry 的移动端运行时
    #[cfg(mobile)]
    {
        // Tauri mobile entry point handles this automatically via the attribute macro
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|_app| {
            // 初始化数据库
            if let Err(e) = db::init_database() {
                eprintln!("Failed to initialize database: {}", e);
                // 不 panic，让应用继续运行（前端会显示错误）
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // 认证
            auth::get_auth_status,
            auth::setup_master_password,
            auth::verify_master_password,
            auth::change_master_password,
            // 分组
            groups::get_all_groups,
            groups::create_group,
            groups::update_group,
            groups::delete_group,
            // 密码
            passwords::get_all_passwords,
            passwords::get_password_by_id,
            passwords::create_password,
            passwords::update_password,
            passwords::delete_password,
            passwords::delete_ungrouped_passwords,
            // 备份
            backup::export_data,
            backup::import_data,
            // 设置
            settings::get_setting,
            settings::set_setting,
            // TOTP
            totp::generate_totp,
            totp::parse_otpauth_uri,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}