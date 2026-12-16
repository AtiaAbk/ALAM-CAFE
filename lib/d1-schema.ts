const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'CUSTOMER',
    "passwordHash" TEXT NOT NULL,
    "alamId" TEXT,
    "refundQrPath" TEXT,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "isBlacklisted" BOOLEAN NOT NULL DEFAULT false,
    "blacklistReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS "MenuItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "basePrice" REAL NOT NULL,
    "imagePath" TEXT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "MenuItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "MenuItemVariant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "menuItemId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "price" REAL NOT NULL,
    CONSTRAINT "MenuItemVariant_menuItemId_fkey" FOREIGN KEY ("menuItemId") REFERENCES "MenuItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "Order" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "customerNameSnapshot" TEXT NOT NULL,
    "alamIdSnapshot" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "customerNote" TEXT,
    "adminNote" TEXT,
    "proposedPickupTime" DATETIME NOT NULL,
    "approvedPickupTime" DATETIME,
    "paymentScreenshotPath" TEXT,
    "total" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "OrderItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "menuItemId" TEXT NOT NULL,
    "variantId" TEXT,
    "quantity" INTEGER NOT NULL,
    "unitPrice" REAL NOT NULL,
    "itemNameSnapshot" TEXT NOT NULL,
    "variantLabelSnapshot" TEXT,
    CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "OrderEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "note" TEXT,
    "actorRole" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "Rating" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "menuItemId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "reviewText" TEXT,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Rating_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Rating_menuItemId_fkey" FOREIGN KEY ("menuItemId") REFERENCES "MenuItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Rating_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "Setting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "Notification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "orderId" TEXT,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "UploadAsset" (
    "filename" TEXT NOT NULL PRIMARY KEY,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "_AppSecret" (
    "id" INTEGER NOT NULL PRIMARY KEY,
    "secret" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "PasswordResetCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordResetCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "CustomerBellRing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT,
    "note" TEXT,
    "acknowledgedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerBellRing_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Rating_orderId_menuItemId_key" ON "Rating"("orderId", "menuItemId")`,
  `CREATE INDEX IF NOT EXISTS "PasswordResetCode_email_createdAt_idx" ON "PasswordResetCode"("email", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "CustomerBellRing_customerId_acknowledgedAt_createdAt_idx" ON "CustomerBellRing"("customerId", "acknowledgedAt", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "User_role_isFavorite_createdAt_idx" ON "User"("role", "isFavorite", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Order_status_createdAt_idx" ON "Order"("status", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "Rating_isHidden_menuItemId_idx" ON "Rating"("isHidden", "menuItemId")`,
];

export async function ensureD1Schema(db: D1Database): Promise<void> {
  // Fast single-query check on warm databases
  try {
    const marker = await db
      .prepare(`SELECT "value" FROM "Setting" WHERE "key" = 'schemaMigrationV5' LIMIT 1`)
      .first<{ value: string }>();
    if (marker?.value === "1") {
      return;
    }
  } catch {
    // "Setting" table may not exist yet on an empty database
  }

  const [bellTable, resetTable, userTable] = await Promise.all([
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'CustomerBellRing'")
      .first<{ name: string }>(),
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'PasswordResetCode'")
      .first<{ name: string }>(),
    db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'User'")
      .first<{ sql: string | null }>(),
  ]);

  const userSql = (userTable?.sql ?? "").toLowerCase();
  const hasRefundQrCol = userSql.includes("refundqrpath");

  if (
    !bellTable?.name ||
    !resetTable?.name ||
    !hasRefundQrCol ||
    !userTable
  ) {
    await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));

    if (userTable && !hasRefundQrCol) {
      try {
        await db.prepare(`ALTER TABLE "User" ADD COLUMN "refundQrPath" TEXT`).run();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.toLowerCase().includes("duplicate column")) {
          throw err;
        }
      }
    }
  } else {
    // Ensure new performance indexes exist even if tables already existed
    const indexStatements = SCHEMA_STATEMENTS.filter((s) =>
      s.startsWith("CREATE INDEX") || s.startsWith("CREATE UNIQUE INDEX")
    );
    await db.batch(indexStatements.map((sql) => db.prepare(sql)));
  }

  await db.batch([
    db.prepare(
      `UPDATE "Setting" SET "value" = '21:20' WHERE "key" = 'pickupHoursEnd' AND "value" = '18:00'`
    ),
    db.prepare(
      `INSERT OR REPLACE INTO "Setting" ("key", "value") VALUES ('schemaMigrationV5', '1')`
    ),
  ]);
}
