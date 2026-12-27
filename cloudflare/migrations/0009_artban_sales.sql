-- Keep the original totals on quotes issued before the tax breakdown.
CREATE TABLE IF NOT EXISTS artban_quote_totals (
  request_id TEXT PRIMARY KEY REFERENCES custom_requests(id) ON DELETE CASCADE,
  base_cents INTEGER NOT NULL CHECK(base_cents>0),
  iva_cents INTEGER NOT NULL CHECK(iva_cents>=0)
);

-- Capture the first verified approval, including payments for older orders.
-- No backfill, no delivery of historical approvals to new subscribers.
CREATE TABLE IF NOT EXISTS artban_paid_events (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  confirmed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS artban_paid_time ON artban_paid_events(confirmed_at);
CREATE TRIGGER IF NOT EXISTS artban_paid_capture AFTER UPDATE OF state ON orders
WHEN NEW.state='approved' AND OLD.state!='approved' AND NEW.mode='live'
  AND coalesce(json_extract(NEW.customer,'$.method'),'')!='payment_test'
  AND EXISTS (SELECT 1 FROM payments WHERE order_id=NEW.id AND status='approved')
BEGIN
  INSERT OR IGNORE INTO artban_paid_events(order_id,confirmed_at) VALUES(NEW.id,unixepoch());
END;
