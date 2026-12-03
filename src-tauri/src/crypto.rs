use aes_gcm::{
    aead::{Aead, KeyInit, OsRng},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine};
use once_cell::sync::Lazy;
use rand::RngCore;
use ring::{hkdf, pbkdf2};
use std::num::NonZeroU32;
use std::sync::Mutex;

/// 加密结果
pub struct EncryptResult {
    pub encrypted: Vec<u8>,
    pub iv: Vec<u8>,
}

/// 缓存的加密密钥（32 字节）
static CACHED_KEY: Lazy<Mutex<Option<Vec<u8>>>> = Lazy::new(|| Mutex::new(None));

/// PBKDF2 迭代次数
const PBKDF2_ITERATIONS: u32 = 600_000;

/// HKDF info 常量 — 用于从 master secret 派生不同用途的子密钥
const VERIFY_INFO: &[u8] = b"keyvault-verify-v1";
const ENCRYPT_INFO: &[u8] = b"keyvault-encrypt-v1";

/// 从主密码派生 master secret（PBKDF2-SHA256）
fn derive_master_secret(master_password: &str, salt: &[u8]) -> Vec<u8> {
    let mut secret = vec![0u8; 32];
    pbkdf2::derive(
        pbkdf2::PBKDF2_HMAC_SHA256,
        NonZeroU32::new(PBKDF2_ITERATIONS).unwrap(),
        salt,
        master_password.as_bytes(),
        &mut secret,
    );
    secret
}

/// 使用 HKDF-SHA256 从 master secret 派生子密钥
fn hkdf_derive(master_secret: &[u8], info: &[u8]) -> Vec<u8> {
    let salt = hkdf::Salt::new(hkdf::HKDF_SHA256, &[]);
    let prk = salt.extract(master_secret);
    let info_slice = [info];
    let okm = prk.expand(&info_slice, hkdf::HKDF_SHA256).expect("HKDF expand failed");
    let mut key = vec![0u8; 32];
    okm.fill(&mut key).expect("HKDF fill failed");
    key
}

/// 派生验证哈希（用于存储和比对）
pub fn derive_verify_hash(master_password: &str, salt: &str) -> String {
    let salt_bytes = BASE64.decode(salt).unwrap_or_default();
    let master_secret = derive_master_secret(master_password, &salt_bytes);
    let verify_key = hkdf_derive(&master_secret, VERIFY_INFO);
    BASE64.encode(&verify_key)
}

/// 派生加密密钥并缓存到内存
pub fn derive_and_cache_encrypt_key(master_password: &str, salt: &str) -> Vec<u8> {
    let salt_bytes = BASE64.decode(salt).unwrap_or_default();
    let master_secret = derive_master_secret(master_password, &salt_bytes);
    let encrypt_key = hkdf_derive(&master_secret, ENCRYPT_INFO);
    let mut cached = CACHED_KEY.lock().unwrap();
    *cached = Some(encrypt_key.clone());
    encrypt_key
}

/// 仅派生加密密钥（不缓存），用于修改主密码时的旧密钥解密
pub fn derive_encrypt_key(master_password: &str, salt: &str) -> Vec<u8> {
    let salt_bytes = BASE64.decode(salt).unwrap_or_default();
    let master_secret = derive_master_secret(master_password, &salt_bytes);
    hkdf_derive(&master_secret, ENCRYPT_INFO)
}

/// 获取缓存的加密密钥
pub fn get_cached_key() -> Option<Vec<u8>> {
    let cached = CACHED_KEY.lock().unwrap();
    cached.clone()
}

/// 清除缓存密钥
pub fn clear_cached_key() {
    let mut cached = CACHED_KEY.lock().unwrap();
    *cached = None;
}

/// AES-256-GCM 加密
pub fn encrypt(plain_text: &str, key: &[u8]) -> Result<EncryptResult, String> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| format!("Failed to create cipher: {}", e))?;
    let mut iv = vec![0u8; 12];
    OsRng.fill_bytes(&mut iv);
    let nonce = Nonce::from_slice(&iv);
    let encrypted = cipher
        .encrypt(nonce, plain_text.as_bytes())
        .map_err(|e| format!("Encryption failed: {}", e))?;
    Ok(EncryptResult { encrypted, iv })
}

/// AES-256-GCM 解密
pub fn decrypt(encrypted: &[u8], iv: &[u8], key: &[u8]) -> Result<String, String> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| format!("Failed to create cipher: {}", e))?;
    let nonce = Nonce::from_slice(iv);
    let decrypted = cipher
        .decrypt(nonce, encrypted)
        .map_err(|e| format!("Decryption failed: {}", e))?;
    String::from_utf8(decrypted).map_err(|e| format!("UTF-8 decode failed: {}", e))
}

/// 生成随机盐值（16字节，Base64 编码）
pub fn generate_salt() -> String {
    let mut salt = vec![0u8; 16];
    OsRng.fill_bytes(&mut salt);
    BASE64.encode(&salt)
}
