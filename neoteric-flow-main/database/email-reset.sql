CREATE TABLE IF NOT EXISTS password_resets (
 token_hash CHAR(64) PRIMARY KEY,
 user_id INT NOT NULL,
 password_fingerprint CHAR(64) NOT NULL,
 expires_at DATETIME NOT NULL,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (user_id) REFERENCES app_users(id),
 INDEX (user_id, created_at), INDEX (expires_at)
) ENGINE=InnoDB;
