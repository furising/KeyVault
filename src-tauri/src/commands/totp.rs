use data_encoding::BASE32;
use std::time::{SystemTime, UNIX_EPOCH};
use totp_rs::{Algorithm, Secret, TOTP};

/// 生成当前 TOTP 验证码
#[tauri::command]
pub fn generate_totp(secret_b32: String) -> Result<TotpResult, String> {
    // 清理输入：去除空格、转大写
    let cleaned: String = secret_b32
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect::<String>()
        .to_uppercase();

    // 验证 base32 格式
    if BASE32.decode(cleaned.as_bytes()).is_err() {
        return Err("无效的 Base32 密钥".to_string());
    }

    let secret = Secret::Encoded(cleaned.clone());
    let totp = TOTP::new(
        Algorithm::SHA1,
        6,
        1,
        30,
        secret.to_bytes().map_err(|e| format!("TOTP 初始化失败: {}", e))?,
    )
    .map_err(|e| format!("TOTP 配置错误: {}", e))?;

    let code = totp
        .generate_current()
        .map_err(|e| format!("生成验证码失败: {}", e))?;

    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let remaining = 30 - (now % 30);

    Ok(TotpResult {
        code,
        remaining,
        period: 30,
    })
}

/// 解析 otpauth:// URI 提取 secret
#[tauri::command]
pub fn parse_otpauth_uri(uri: String) -> Result<String, String> {
    let uri = uri.trim();
    if !uri.starts_with("otpauth://totp/") {
        return Err("无效的 otpauth URI，必须以 otpauth://totp/ 开头".to_string());
    }

    // 提取 secret 参数
    let query_start = uri.find('?').ok_or("URI 缺少查询参数")?;
    let query = &uri[query_start + 1..];

    for param in query.split('&') {
        let mut parts = param.splitn(2, '=');
        let key = parts.next().unwrap_or("");
        let value = parts.next().unwrap_or("");
        if key.eq_ignore_ascii_case("secret") {
            let decoded = urlencoding_decode(value)?;
            return Ok(decoded);
        }
    }

    Err("URI 中未找到 secret 参数".to_string())
}

fn urlencoding_decode(s: &str) -> Result<String, String> {
    // 简单 URL 解码
    let mut result = String::new();
    let mut chars = s.chars();
    while let Some(c) = chars.next() {
        if c == '%' {
            let hex: String = chars.by_ref().take(2).collect();
            if hex.len() == 2 {
                let byte = u8::from_str_radix(&hex, 16).map_err(|_| "无效 URL 编码")?;
                result.push(byte as char);
            }
        } else if c == '+' {
            result.push(' ');
        } else {
            result.push(c);
        }
    }
    Ok(result)
}

#[derive(serde::Serialize)]
pub struct TotpResult {
    pub code: String,
    pub remaining: u64,
    pub period: u64,
}
