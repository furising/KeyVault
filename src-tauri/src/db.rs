use once_cell::sync::Lazy;
use rusqlite::Connection;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

/// 全局数据库连接
pub static DB: Lazy<Mutex<Connection>> = Lazy::new(|| {
    let db_path = get_db_path();
    // 确保目录存在
    if let Some(parent) = db_path.parent() {
        fs::create_dir_all(parent).expect("Failed to create database directory");
    }
    let conn = Connection::open(&db_path).expect("Failed to open database");
    // 启用 WAL 模式
    conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
        .expect("Failed to set PRAGMA");
    Mutex::new(conn)
});

/// 获取数据库文件路径
fn get_db_path() -> PathBuf {
    #[cfg(target_os = "android")]
    {
        // Android: 使用应用内部存储目录
        // Tauri Android 运行时 HOME 环境变量指向应用数据目录
        let home = std::env::var("HOME")
            .map(PathBuf::from)
            .or_else(|_| dirs::home_dir().ok_or(()))
            .unwrap_or_else(|_| PathBuf::from("/data/data/kv.passwords.app"));
        home.join(".kv").join("data.sqlite")
    }

    #[cfg(not(target_os = "android"))]
    {
        let home = dirs::home_dir().expect("Cannot find home directory");
        home.join(".kv").join("data.sqlite")
    }
}

/// 密码表结构：所有写入/查询命令都依赖 encrypted_password + iv 两列。
/// 注意：0ff7f26（安卓包）曾误把这两列改成 `password TEXT NOT NULL`，
/// 导致新安装的数据库执行 create_password 时报 "no such column: encrypted_password"。
const CREATE_PASSWORDS_SQL: &str = "
    CREATE TABLE IF NOT EXISTS passwords (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        app_name TEXT NOT NULL,
        username TEXT,
        encrypted_password BLOB NOT NULL,
        iv BLOB NOT NULL,
        url TEXT,
        email TEXT,
        description TEXT,
        icon_color TEXT,
        group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
        totp_secret TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
    );
";

/// 读取表的字段名，用于检测历史库结构
fn table_columns(conn: &Connection, table: &str) -> Result<Vec<String>, String> {
    let sql = format!("PRAGMA table_info({})", table);
    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let columns = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string());
    columns
}

/// 初始化数据库表结构
pub fn init_database() -> Result<(), String> {
    let conn = DB.lock().map_err(|e| e.to_string())?;

    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS groups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            is_private INTEGER NOT NULL DEFAULT 0,
            group_password TEXT,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS master_password (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );
        ",
    )
    .map_err(|e| format!("Failed to create tables: {}", e))?;
    conn.execute_batch(CREATE_PASSWORDS_SQL)
        .map_err(|e| format!("Failed to create passwords table: {}", e))?;

    // 修复错误表结构：0ff7f26 之前的错误库无法写入加密数据（添加必然失败），
    // 因此这里只重建空表，不保留无法解密的残留行；正常库不受影响。
    let columns = table_columns(&conn, "passwords")?;
    let has_encrypted = columns.iter().any(|c| c == "encrypted_password");
    let has_iv = columns.iter().any(|c| c == "iv");
    if !has_encrypted || !has_iv {
        let repair_sql = format!(
            "DROP TABLE IF EXISTS passwords_broken_schema;
             ALTER TABLE passwords RENAME TO passwords_broken_schema;
             {};
             DROP TABLE passwords_broken_schema;",
            CREATE_PASSWORDS_SQL
        );
        conn.execute_batch(&repair_sql)
            .map_err(|e| format!("Failed to repair passwords table: {}", e))?;
    }

    // 迁移：添加 group_password 字段
    let _ = conn.execute("ALTER TABLE groups ADD COLUMN group_password TEXT", []);

    // 迁移：添加 is_private 字段
    let _ = conn.execute(
        "ALTER TABLE groups ADD COLUMN is_private INTEGER NOT NULL DEFAULT 0",
        [],
    );

    // 迁移：添加 totp_secret 字段
    let _ = conn.execute(
        "ALTER TABLE passwords ADD COLUMN totp_secret TEXT",
        [],
    );

    Ok(())
}
