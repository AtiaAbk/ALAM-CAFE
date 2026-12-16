-- Update pickup hours end from 18:00 to 21:20 (9:20 PM) if still at the old default
UPDATE "Setting"
SET "value" = '21:20'
WHERE "key" = 'pickupHoursEnd' AND "value" = '18:00';

INSERT OR IGNORE INTO "Setting" ("key", "value") VALUES ('schemaMigrationV5', '1');

-- Performance indexes for high-traffic polling and 24/7 operation
CREATE INDEX IF NOT EXISTS "User_role_isFavorite_createdAt_idx" ON "User"("role", "isFavorite", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx" ON "Order"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");
CREATE INDEX IF NOT EXISTS "Rating_isHidden_menuItemId_idx" ON "Rating"("isHidden", "menuItemId");
