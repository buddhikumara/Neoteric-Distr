-- Select your existing hosted database in phpMyAdmin before running this file.
-- Recreates only the stock view; does not modify invoice, item or customer records.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW stock_balances AS
SELECT
  i.company_id,
  i.id AS item_id,
  i.code,
  i.name,
  i.stock AS received_and_opening,
  COALESCE(s.sold, 0) AS sold,
  i.stock - COALESCE(s.sold, 0) AS available,
  (i.stock - COALESCE(s.sold, 0)) * i.cost AS stock_value
FROM items AS i
LEFT JOIN (
  SELECT l.company_id, l.product_id, SUM(l.quantity) AS sold
  FROM invoice_items AS l
  JOIN invoices AS h
    ON h.company_id = l.company_id AND h.id = l.document_id
  WHERE h.status = 'Confirmed'
  GROUP BY l.company_id, l.product_id
) AS s ON s.company_id = i.company_id AND s.product_id = i.id;

SELECT * FROM stock_balances LIMIT 10;
