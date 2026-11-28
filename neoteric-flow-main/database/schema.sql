-- MySQL 8 / MariaDB 10.4+, InnoDB, utf8mb4. Run with npm run db:setup.
CREATE TABLE IF NOT EXISTS app_state (
 id INT PRIMARY KEY, revision BIGINT NOT NULL DEFAULT 0, browser_imported BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;
INSERT IGNORE INTO app_state (id) VALUES (1);
CREATE TABLE IF NOT EXISTS companies (
 id VARCHAR(200) PRIMARY KEY, code VARCHAR(200) NOT NULL UNIQUE, name VARCHAR(200) NOT NULL, data JSON NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS categories (
 company_id VARCHAR(200) NOT NULL, name VARCHAR(200) NOT NULL,
 PRIMARY KEY(company_id,name), FOREIGN KEY(company_id) REFERENCES companies(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS subcategories (
 company_id VARCHAR(200) NOT NULL, category VARCHAR(200) NOT NULL, name VARCHAR(200) NOT NULL,
 PRIMARY KEY(company_id,category,name), FOREIGN KEY(company_id,category) REFERENCES categories(company_id,name)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS reference_values (
 company_id VARCHAR(200) NOT NULL, kind VARCHAR(30) NOT NULL, name VARCHAR(200) NOT NULL,
 PRIMARY KEY(company_id,kind,name), FOREIGN KEY(company_id) REFERENCES companies(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS suppliers (
 company_id VARCHAR(200) NOT NULL, id VARCHAR(200) NOT NULL, code VARCHAR(200) NOT NULL, name VARCHAR(200) NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,code), FOREIGN KEY(company_id) REFERENCES companies(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS customers (
 company_id VARCHAR(200) NOT NULL, id VARCHAR(200) NOT NULL, code VARCHAR(200) NOT NULL, name VARCHAR(200) NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,code), FOREIGN KEY(company_id) REFERENCES companies(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS items (
 company_id VARCHAR(200) NOT NULL, id VARCHAR(200) NOT NULL, code VARCHAR(200) NOT NULL, name VARCHAR(200) NOT NULL,
 supplier_id VARCHAR(200) NOT NULL, category VARCHAR(200) NOT NULL, barcode VARCHAR(200), sku VARCHAR(200) NOT NULL,
 stock BIGINT NOT NULL, cost DECIMAL(18,2) NOT NULL, price DECIMAL(18,2) NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,code), UNIQUE(company_id,sku), UNIQUE(company_id,barcode),
 FOREIGN KEY(company_id,supplier_id) REFERENCES suppliers(company_id,id), FOREIGN KEY(company_id,category) REFERENCES categories(company_id,name)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS invoices (
 company_id VARCHAR(200) NOT NULL, id VARCHAR(200) NOT NULL, number VARCHAR(200) NOT NULL,
 customer_id VARCHAR(200) NOT NULL, date DATE NOT NULL, status VARCHAR(20) NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,number), FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS invoice_items (
 company_id VARCHAR(200) NOT NULL, document_id VARCHAR(200) NOT NULL, position INT NOT NULL,
 product_id VARCHAR(200) NOT NULL, quantity BIGINT NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,document_id,position), FOREIGN KEY(company_id,document_id) REFERENCES invoices(company_id,id),
 FOREIGN KEY(company_id,product_id) REFERENCES items(company_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS grns (
 company_id VARCHAR(200) NOT NULL, id VARCHAR(200) NOT NULL, number VARCHAR(200) NOT NULL,
 supplier_id VARCHAR(200) NOT NULL, date DATE NOT NULL, status VARCHAR(20) NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,id), UNIQUE(company_id,number), FOREIGN KEY(company_id,supplier_id) REFERENCES suppliers(company_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS grn_items (
 company_id VARCHAR(200) NOT NULL, document_id VARCHAR(200) NOT NULL, position INT NOT NULL,
 product_id VARCHAR(200) NOT NULL, quantity BIGINT NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,document_id,position), FOREIGN KEY(company_id,document_id) REFERENCES grns(company_id,id),
 FOREIGN KEY(company_id,product_id) REFERENCES items(company_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS reminder_logs (
 company_id VARCHAR(200) NOT NULL, id VARCHAR(200) NOT NULL, customer_id VARCHAR(200) NOT NULL, data JSON NOT NULL,
 PRIMARY KEY(company_id,id), FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS payments (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, company_id VARCHAR(200) NOT NULL, invoice_id VARCHAR(200) NOT NULL,
 amount DECIMAL(18,2) NOT NULL, method VARCHAR(30) NOT NULL DEFAULT 'Unspecified', recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(company_id,invoice_id) REFERENCES invoices(company_id,id)
) ENGINE=InnoDB;
CREATE OR REPLACE VIEW stock_balances AS
 SELECT i.company_id,i.id AS item_id,i.code,i.name,i.stock AS received_and_opening,
 COALESCE(s.sold,0) AS sold,i.stock-COALESCE(s.sold,0) AS available,
 (i.stock-COALESCE(s.sold,0))*i.cost AS stock_value
 FROM items i LEFT JOIN (
 SELECT l.company_id,l.product_id,SUM(l.quantity) AS sold FROM invoice_items l
 JOIN invoices h ON h.company_id=l.company_id AND h.id=l.document_id
 WHERE h.status='Confirmed' GROUP BY l.company_id,l.product_id
 ) s ON s.company_id=i.company_id AND s.product_id=i.id;
CREATE TABLE IF NOT EXISTS app_users (
 id INT PRIMARY KEY, username VARCHAR(100) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS app_sessions (
 token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL,
 FOREIGN KEY(user_id) REFERENCES app_users(id), INDEX(expires_at)
) ENGINE=InnoDB;
